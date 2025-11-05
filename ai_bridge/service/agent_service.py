import logging  # service/agent_service.py
from fastapi import APIRouter, HTTPException, Header
from datetime import datetime
from pydantic import BaseModel
from typing import Optional
from .agent.agent import MobiShareAgent
from .agent.tools import ChatbotTools

router = APIRouter(tags=["AI Chatbot"], prefix="/chatbot")
db = None

USER_MEMORY = {}

class ChatQuery(BaseModel):
    query: str
    conversation_id: Optional[str] = None

def extract_time_filter(query: str) -> str:
    """Estrae il filtro temporale dalla query dell'utente"""
    query_lower = query.lower()
    if 'oggi' in query_lower:
        return 'today'
    elif 'settimana' in query_lower or 'settimane' in query_lower:
        return 'last_week'
    elif 'mese' in query_lower or 'mensili' in query_lower:
        return 'last_month'
    return None

async def execute_operations(reasoning_result, tools, original_query):
    """Esegue le operazioni identificate nel reasoning step"""
    operations = []

    for op_data in reasoning_result.get('required_operations', []):

        op = op_data.get('name')
        op_details = op_data.get('details')

        if op == 'get_user_rides':
            time_filter = extract_time_filter(original_query)
            rides = await tools.get_user_rides(time_filter)
            operations.append({'operation': 'get_rides', 'data': rides})

        elif op == 'analyze_patterns':
            analysis = await tools.analyze_ride_patterns()
            operations.append({'operation': 'pattern_analysis', 'data': analysis})

        elif op == 'get_payment_history':
            payments = await tools.get_payment_history()
            operations.append({'operation': 'get_payment_history', 'data': payments})

        elif op == 'get_available_vehicles':
            vehicles = await tools.get_available_vehicles()
            operations.append({'operation': 'get_vehicles', 'data': vehicles})

        elif op == 'check_user_status':
            status = await tools.check_user_status()
            operations.append({'operation': 'check_user_status', 'data': status})

        elif op == 'get_shop_packages':
            packages = await tools.get_shop_packages()
            operations.append({'operation': 'get_shop_packages', 'data': packages})

        elif op == 'redeem_shop_package':
            redeem = await tools.redeem_shop_package(details=op_details)
            operations.append({'operation': 'redeem_shop_package', 'data': redeem})


    return operations

@router.post("/query")
async def handle_chatbot_query(
        request_body: ChatQuery,
        user_id: str = Header(..., alias="user-id"),
        user_role: str = Header(..., alias="user-role")
):
    try:
        if db is None:
            raise HTTPException(status_code=500, detail="Database non inizializzato")

        query = request_body.query
        user_memory = USER_MEMORY.get(user_id, [])
        agent = MobiShareAgent(user_memory=user_memory)
        tools = ChatbotTools(db, user_id, user_role, agent)

        reasoning_result = agent.reason_about_query(
            query,
            user_role,
            {"timestamp": datetime.now().isoformat()}
        )

        results = await execute_operations(reasoning_result, tools, query)

        final_response = await agent.generate_contextual_response(
            query,
            reasoning_result,
            results,
            user_role
        )

        agent.update_memory(query, final_response)
        USER_MEMORY[user_id] = agent.get_memory()

        return {
            "response": final_response,
            "reasoning_steps": reasoning_result,
            "data_used": results,
            "memory_used": USER_MEMORY[user_id]
        }

    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(status_code=500, detail=f"Errore chatbot: {str(e)}")