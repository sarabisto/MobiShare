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
    def __init__(self):
        api_key = os.getenv('GEMINI_API_KEY')
        if not api_key:
            raise ValueError("GEMINI_API_KEY non trovata nelle variabili d'ambiente")

        self.genai = genai
        self.genai.configure(api_key=api_key)
        # Assicurati di usare il modello corretto
        self.model = self.genai.GenerativeModel('gemini-2.5-flash')
        self.conversation_history = []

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

        Operazioni disponibili:
        - get_user_rides: (Accesso: solo 'user') recupera storico corse utente
        - get_payment_history: (Accesso: solo 'user') recupera storico pagamenti
        - get_available_vehicles: (Accesso: solo 'user') recupera mezzi disponibili
        - analyze_patterns: (Accesso: solo 'user') analizza pattern di utilizzo
        - check_user_status: (Accesso: solo 'user') controlla lo stato del profilo, il saldo e i pagamenti in sospeso
        - get_shop_packages: (Accesso: solo 'user') recupera tutti i pacchetti disponibili
        - redeem_shop_package: (Accesso: solo 'user') riscatta un pacchetto punti usando i punti fedeltà. Estrai i dettagli (es. 50 punti o 5 euro) dalla query o dalla cronologia
        
        - get_suspended_users: (Accesso: solo 'gestore') Recupera l'elenco di tutti gli utenti sospesi.
        - find_users_by_details: (Accesso: solo 'gestore') Cerca utenti per email o nome.
          'details' DEVE essere un DIZIONARIO
          Esempio: "cerca Sara Bistoncini" -> {{"name": "find_users_by_details", "details": {{"nome": "Sara Bistoncini"}}}}
          Esempio: "cerca sara@test.it" -> {{"name": "find_users_by_details", "details": {{"email": "sara@test.it"}}}}
          
        - unblock_user: (Accesso: solo 'gestore') Sblocca un utente usando il suo ID.
          'details' DEVE essere una stringa (l'ID).
          Esempio: "sblocca xyz-123" -> {{"name": "unblock_user", "details": "xyz-123"}}
          
        - find_and_unblock_user: (Accesso: solo 'gestore') Cerca e sblocca un utente tramite ricerca con nome o email
          Utilizza la funzione unblock user per eseguire lo sblocco tramite ID
          'details' DEVE essere un DIZIONARIO.
          Esempio 1: "sblocca Sara Bistoncini" -> {{"name": "find_and_unblock_user", "details": {{"nome": "Sara Bistoncini"}}}}
          Esempio 2: "sblocca sara@test.it" -> {{"name": "find_and_unblock_user", "details": {{"email": "sara@test.it"}}}}
          Esempio 3 (Nome parziale): "sblocca Sara" -> {{"name": "find_and_unblock_user", "details": {{"nome": "Sara"}}}}
          
        - get_damages: (Accesso: solo 'gestore') Recupera l'elenco di tutti i danni segnalati dagli utenti nei vari mezzi
        - analyze_vehicle_positioning: (Accesso: solo 'gestore') Analizza i dati globali delle corse per suggerire dove posizionare i mezzi (es. "dove c'è più domanda?", "suggerisci posizionamento mezzi").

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
            # Correzione del parsing JSON per gestire blocchi di codice Markdown
            raw_text = response.text.strip()
            if raw_text.startswith('```json'):
                raw_text = raw_text.replace('```json', '').strip()
            if raw_text.endswith('```'):
                raw_text = raw_text.replace('```', '').strip()

            return json.loads(raw_text)

        except json.JSONDecodeError as e:
            logger.error(f"Errore nel parsing JSON: {e} - Risposta AI grezza: {response.text.strip()}")
            # Fallback per errori di parsing
            return {
                "intent": "assistenza",
                "required_data": [],
                "required_operations": [],
                "complexity": "bassa",
                "needs_reasoning": False
            }
        except Exception as e:
            logger.error(f"Errore nel reasoning generale: {e}")
            # Fallback in caso di errori API (es. 429 Quota Exceeded)
            return {
                "intent": "assistenza",
                "required_data": [],
                "required_operations": [],
                "complexity": "bassa",
                "needs_reasoning": False
            }

    async def generate_contextual_response(self, user_query: str, reasoning_result: dict, operation_results: list,
                                           user_role: str) -> str:
        """
        Genera la risposta finale utilizzando il contesto completo (incluso il reasoning).
        Utilizza le costanti AGENT_IDENTITY e RESPONSE_SYSTEM_PROMPT.
        """

        # 1. Creare l'oggetto contesto completo
        context = {
            "original_query": user_query,
            "user_role": user_role,
            "reasoning_steps": reasoning_result,
            "database_results": operation_results,
            "timestamp": datetime.now().isoformat()
        }

        # 2. Serializzare l'oggetto contesto per l'LLM
        context_string = json.dumps(context, default=str, ensure_ascii=False)

        # 3. Costruire il prompt finale
        response_prompt = f"""
        {AGENT_IDENTITY}

        {RESPONSE_SYSTEM_PROMPT}

        Ecco il contesto completo (query, ruoli, risultati del ragionamento e dati del database) che devi utilizzare:

        --- CONTESTO COMPLETO ---
        {context_string}
        --- FINE CONTESTO COMPLETO ---

        Istruzioni aggiuntive:
        - Sii conciso ma completo, utilizzando in modo specifico i dati trovati in 'database_results' per rispondere alla 'original_query'.
        - Se 'database_results' è vuoto o contiene risultati insufficienti, scusati e suggerisci i prossimi passi.

        Risposta:
        """

        try:
            response = self.model.generate_content(response_prompt)
            return response.text
        except Exception as e:
            logger.error(f"Errore generazione risposta: {e}")
            return "Mi dispiace, al momento non posso elaborare la tua richiesta. Riprova più tardi."