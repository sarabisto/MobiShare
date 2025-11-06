# agent/agent.py
import os
from agno.agent import Agent
from agno.models.google import Gemini
from .agent_config import AGENT_IDENTITY, RESPONSE_SYSTEM_PROMPT
from agno.db.firestore import FirestoreDb

gemini_llm = Gemini(
    api_key=os.getenv('GEMINI_API_KEY')
)

def get_mobishare_agent(db=None):
    from .tools import ChatbotTools

    firestore_memory = None
    if db is not None:
        if db is not None:
            firestore_memory = FirestoreDb(
                db_client=db,
                project_id=os.getenv('FIREBASE_PROJECT_ID'),
                session_collection="agent_sessions",
                memory_collection="agent_memory"
            )

    MobiShareAgentTemplate = Agent(
        model=gemini_llm,
        instructions=f"""
        {AGENT_IDENTITY}
        {RESPONSE_SYSTEM_PROMPT}
        
        REGOLE DI ACCESSO BASATE SUL RUOLO:
        - Un 'gestore' ha accesso a tutte le informazioni di tutti gli utenti e della piattaforma
        - Un 'user' non può richiedere informazioni su altri utenti, gestire mezzi e parcheggi
        
        Sei autorizzato a usare i tool forniti per rispondere.
        """,
        tools=[ChatbotTools],
        enable_agentic_memory=True,
        db=firestore_memory,
        markdown=True,
    )

    return MobiShareAgentTemplate