# agent/agent.py
import os
from agno.agent import Agent
from agno.models.google import Gemini
from .agent_config import AGENT_IDENTITY, RESPONSE_SYSTEM_PROMPT

gemini_llm = Gemini(
    api_key=os.getenv('GEMINI_API_KEY')
)

def get_mobishare_agent():
    from .tools import ChatbotTools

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
        markdown=True,
    )

    return MobiShareAgentTemplate