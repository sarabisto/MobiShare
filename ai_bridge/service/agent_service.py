# service/agent_service.py
import logging
from fastapi import APIRouter, HTTPException, Header
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from typing import Optional

from .agent.tools import ChatbotTools
from .agent.agent import get_mobishare_agent

router = APIRouter(tags=["AI Chatbot"], prefix="/chatbot")
db = None

class ChatQuery(BaseModel):
    query: str
    conversation_id: Optional[str] = None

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
        conversation_id = request_body.conversation_id
        agent = get_mobishare_agent(db=db)
        if conversation_id:
            agent.session_id = conversation_id

        contextual_tools = ChatbotTools(db, user_id, user_role)
        agent.tools = [contextual_tools]
        response = await run_in_threadpool(agent.run, query)

        return {
            "response": response.content,
            "reasoning_steps": getattr(response, 'reasoning', []),
            "data_used": getattr(response, 'tool_calls', []),
            "conversation_id": agent.session_id,
        }

    except Exception as e:
        logging.exception(f"Errore chatbot con Agno: {e}")
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(status_code=500, detail=f"Errore chatbot: {str(e)}")