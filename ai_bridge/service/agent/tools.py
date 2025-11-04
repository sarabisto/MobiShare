from datetime import datetime, timedelta
import json
import logging
from .agent import MobiShareAgent

logger = logging.getLogger(__name__)

class ChatbotTools:
    def __init__(self, db, user_id: str, user_role: str, agent: MobiShareAgent):
        self.db = db
        self.user_id = user_id
        self.user_role = user_role
        self.agent = agent

    async def get_user_rides(self, time_filter=None):
        """Recupera le corse dell'utente con filtri temporali"""
        try:
            query = self.db.collection('rides').where('userId', '==', self.user_id)

            if time_filter:
                if time_filter == 'last_week':
                    start_date = datetime.now() - timedelta(days=7)
                elif time_filter == 'last_month':
                    start_date = datetime.now() - timedelta(days=30)
                elif time_filter == 'today':
                    start_date = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
                else:
                    start_date = None

                if start_date:
                    query = query.where('startTime', '>=', start_date)

            rides_snapshot = query.stream()
            rides = []
            for ride in rides_snapshot:
                ride_data = ride.to_dict()
                if 'startTime' in ride_data:
                    ride_data['startTime'] = ride_data['startTime'].isoformat() if hasattr(ride_data['startTime'], 'isoformat') else str(ride_data['startTime'])
                if 'endTime' in ride_data:
                    ride_data['endTime'] = ride_data['endTime'].isoformat() if hasattr(ride_data['endTime'], 'isoformat') else str(ride_data['endTime'])
                rides.append({'id': ride.id, **ride_data})

            return rides
        except Exception as e:
            logger.error(f"Errore recupero corse: {e}")
            return []

    async def get_payment_history(self):
        """Recupera lo storico pagamenti"""
        try:
            payments_snapshot = self.db.collection('ricariche').where('userId', '==', self.user_id).stream()
            payments = []
            for payment in payments_snapshot:
                payment_data = payment.to_dict()
                if 'data' in payment_data:
                    payment_data['data'] = payment_data['data'].isoformat() if hasattr(payment_data['data'], 'isoformat') else str(payment_data['data'])
                payments.append(payment_data)
            return payments
        except Exception as e:
            logger.error(f"Errore recupero pagamenti: {e}")
            return []

    async def get_available_vehicles(self, parking_id=None):
        """Recupera mezzi disponibili"""
        try:
            query = self.db.collection('mezzi').where('stato', '==', 'Disponibile')
            if parking_id:
                query = query.where('id_parcheggio', '==', int(parking_id))

            vehicles_snapshot = query.stream()
            return [{'id': vehicle.id, **vehicle.to_dict()} for vehicle in vehicles_snapshot]
        except Exception as e:
            logger.error(f"Errore recupero mezzi: {e}")
            return []

    async def analyze_ride_patterns(self):
        """Analizza pattern di utilizzo con reasoning complesso"""
        rides = await self.get_user_rides('last_month')

        if not rides:
            return "Nessun dato sufficiente per l'analisi"

        # Usa l'agente per analisi avanzata
        analysis_prompt = f"""
        Analizza questi dati di corse e fornisci insights in italiano:
        {json.dumps(rides, default=str, ensure_ascii=False)}
        
        Cerca pattern su:
        - Orari preferiti per le corse
        - Tipi di mezzo preferiti
        - Parcheggi più utilizzati
        - Consumo di credito medio
        - Suggerimenti per ottimizzare le spese
        
        Fornisci una risposta strutturata ma naturale.
        """

        try:
            response = self.agent.model.generate_content(analysis_prompt)
            return response.text
        except Exception as e:
            logger.error(f"Errore analisi pattern: {e}")
            return "Impossibile analizzare i pattern in questo momento."

    async def _get_llm_analysis(self, prompt: str) -> str:
        """Helper per analisi LLM"""
        try:
            response = self.agent.model.generate_content(prompt)
            return response.text
        except Exception as e:
            logger.error(f"Errore analisi LLM: {e}")
            return "Analisi non disponibile"