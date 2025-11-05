# agent/agent.py
import google.generativeai as genai
import os
from datetime import datetime
import json
import logging
# Importa le costanti di identità e prompt da un file esterno (agent_config.py)
from .agent_config import AGENT_IDENTITY, REASONING_SYSTEM_PROMPT, RESPONSE_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

class MobiShareAgent:
    def __init__(self, user_memory=None):
        api_key = os.getenv('GEMINI_API_KEY')
        if not api_key:
            raise ValueError("GEMINI_API_KEY non trovata nelle variabili d'ambiente")

        self.genai = genai
        self.genai.configure(api_key=api_key)
        self.model = self.genai.GenerativeModel('gemini-2.5-flash')
        self.conversation_history = user_memory if user_memory else []

    def get_memory(self):
        """Restituisce la memoria corrente"""
        return self.conversation_history[-10:]  # solo ultime 10 interazioni

    def update_memory(self, user_query, ai_response):
        """Aggiorna la memoria con l’ultima interazione"""
        self.conversation_history.append({
            "user": user_query,
            "assistant": ai_response,
            "timestamp": datetime.now().isoformat()
        })
        # Mantieni solo le ultime 10 interazioni
        self.conversation_history = self.conversation_history[-10:]

    def _memory_context(self) -> str:
        """Crea un contesto testuale dalla memoria"""
        if not self.conversation_history:
            return "Nessuna conversazione precedente."
        memory_text = "\n".join(
            [f"Utente: {m['user']}\nAssistente: {m['assistant']}" for m in self.conversation_history]
        )
        return f"--- Memoria conversazione ---\n{memory_text}\n--- Fine memoria ---"

    def reason_about_query(self, user_query: str, user_role: str, context: dict) -> dict:
        """
        Passaggio di ragionamento per analizzare la query dell'utente e determinare le azioni da eseguire.
        Utilizza le costanti AGENT_IDENTITY e REASONING_SYSTEM_PROMPT.
        """

        reasoning_prompt = f"""
        {AGENT_IDENTITY}

        {REASONING_SYSTEM_PROMPT}

        Contesto:
        - Ruolo utente: {user_role}
        - Query: "{user_query}"
        - Dati contesto: {context}
        
        REGOLE DI ACCESSO BASATE SUL RUOLO:
        - Un 'gestore' non ha accesso a informazioni inerenti a corse effettuate,saldo,punti,pagamenti,mezzi disponibili
        - Un 'user' non può richiedere info su utenti sospesi, danni mezzi, posizionamento parcheggi e mezzi.

        {self._memory_context()}

        Operazioni disponibili:
        - get_user_rides: (Accesso: solo 'user') recupera storico corse utente
        - get_payment_history: (Accesso: solo 'user') recupera storico pagamenti
        - get_available_vehicles: (Accesso: solo 'user') recupera mezzi disponibili
        - analyze_patterns: (Accesso: solo 'user') analizza pattern di utilizzo
        - check_user_status: (Accesso: solo 'user') controlla lo stato del profilo, il saldo e i pagamenti in sospeso
        - get_shop_packages: (Accesso: solo 'user') recupera tutti i pacchetti disponibili
        - redeem_shop_package: (Accesso: solo 'user') riscatta un pacchetto punti usando i punti fedeltà. Estrai i dettagli (es. 50 punti o 5 euro) dalla query o dalla cronologia

        Rispondi SOLO in formato JSON valido:
        {{
            "intent": "tipo_richiesta",
            "required_data": ["lista", "dati", "necessari"],
            "required_operations": [
                {{"name": "nome_operazione", "details": "dettagli_opzionali_estratti"}}
            ],
            "complexity": "bassa|media|alta",
            "needs_reasoning": true|false
        }}
        """

        try:
            response = self.model.generate_content(reasoning_prompt)
            raw_text = response.text.strip()
            if raw_text.startswith('```json'):
                raw_text = raw_text.replace('```json', '').strip()
            if raw_text.endswith('```'):
                raw_text = raw_text.replace('```', '').strip()

            return json.loads(raw_text)
        except Exception as e:
            logger.error(f"Errore nel reasoning: {e}")
            return {
                "intent": "assistenza",
                "required_data": [],
                "required_operations": [],
                "complexity": "bassa",
                "needs_reasoning": False
            }

    async def generate_contextual_response(self, user_query: str, reasoning_result: dict, operation_results: list, user_role: str) -> str:
        context = {
            "original_query": user_query,
            "user_role": user_role,
            "reasoning_steps": reasoning_result,
            "database_results": operation_results,
            "timestamp": datetime.now().isoformat()
        }

        memory_context = self._memory_context()
        context_string = json.dumps(context, default=str, ensure_ascii=False)

        response_prompt = f"""
        {AGENT_IDENTITY}

        {RESPONSE_SYSTEM_PROMPT}

        {memory_context}

        --- CONTESTO COMPLETO ---
        {context_string}
        --- FINE CONTESTO COMPLETO ---

        Istruzioni:
        - Rispondi in modo coerente con la conversazione precedente.
        - Se mancano dati, chiedi gentilmente chiarimenti all’utente.
        - Sii conciso ma naturale.

        Risposta:
        """

        try:
            response = self.model.generate_content(response_prompt)
            return response.text
        except Exception as e:
            logger.error(f"Errore generazione risposta: {e}")
            return "Mi dispiace, al momento non posso elaborare la tua richiesta. Riprova più tardi."