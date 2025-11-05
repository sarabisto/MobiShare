import re
from datetime import datetime, timedelta
import json
import logging
from .agent import MobiShareAgent
from google.cloud import firestore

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
                    ride_data['startTime'] = ride_data['startTime'].isoformat() if hasattr(ride_data['startTime'],
                                                                                           'isoformat') else str(
                        ride_data['startTime'])
                if 'endTime' in ride_data:
                    ride_data['endTime'] = ride_data['endTime'].isoformat() if hasattr(ride_data['endTime'],
                                                                                       'isoformat') else str(
                        ride_data['endTime'])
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
                    payment_data['data'] = payment_data['data'].isoformat() if hasattr(payment_data['data'],
                                                                                       'isoformat') else str(
                        payment_data['data'])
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

    async def check_user_status(self):
        """Recupera lo stato completo dell'utente, incluso saldo e eventuali corse in sospeso"""

        try:
            #recupera dati utente
            user_ref = self.db.collection('users').document(self.user_id)
            user_doc = user_ref.get()
            if not user_doc.exists:
                logger.error(f"Utente non trovato con userId: {self.user_id}")
                return "impossibile analizzare lo stato: utente non trovato"

            user_data = user_doc.to_dict()

            query = (((self.db.collection('rides')
                     .where('userId', '==', self.user_id))
                     .where('status', '==', 'in_riepilogo'))
                     .limit(1))
            #recupera pagamenti in sospeso
            pending_ride_snapshot = query.get()
            pending_ride = None
            if pending_ride_snapshot:
                pending_ride_doc = pending_ride_snapshot[0]
                pending_ride_data = pending_ride_doc.to_dict()
                pending_ride = {
                    "id": pending_ride_data['id'],
                    "costo": pending_ride_data['costo'],
                    "endTime": pending_ride_data.get('endTime').isoformat() if pending_ride_data.get(
                        'endTime') else None
                }

            status_report = {
                "user_id": self.user_id,
                "ruolo": user_data.get('ruolo', 'utente'),
                "stato_profilo": user_data.get('stato_profilo', 'attivo'),
                "saldo": user_data.get('saldo', 0),
                "punti_fedelta": user_data.get('puntiFedelta', 0),
                "has_pending_payment": pending_ride is not None,
                "pending_ride_details": pending_ride
            }

            return status_report
        except Exception as e:
            logger.error(f"Errore analisi stato utente: {e}")
            return "impossibile analizzare lo stato completo"

    async def get_shop_packages(self):
        """Recupera i pacchetti disponibile nello shop per il riscatto punti"""
        try:
            query_shop = self.db.collection('shop').stream()

            packages = []
            for doc in query_shop:
                p_data = doc.to_dict()
                packages.append({
                    "package_id": doc.id,
                    "nome_pacchetto": p_data.get('nome', f"Riscatta {p_data.get('costo')}€ di credito"),
                    "costo_in_punti_fedelta": p_data.get('credito'),
                    "valore_ottenuto_in_euro": p_data.get('costo')
                })
            return packages
        except Exception as e:
            logger.error(f"Errore analisi pacchetti dello shop: {e}")
            return "impossibile ottenere i pacchetti dello shop"

    async def redeem_shop_package(self, details: str):
        """Riscatta un pacchetto fedeltà cercando il pacchetto in base ai dettagli (es. "50 punti" o "5 euro")."""

        if not details:
            return {"success": False, "error": "Non hai specificato quale pacchetto riscattare."}

        if isinstance(details, dict):
            details_str = details.get('text', '') or details.get('input', '') or str(details)
        else:
            details_str = str(details)

        logger.info(f"Tentativo di riscatto con dettagli: {details_str}")
        try:
            match = re.search(r'\d+', details)
            if not match:
                return {"success": False, "error": "Non ho capito quale pacchetto intendi."}

            value = int(match.group(0))

            query = self.db.collection('shop')

            if "punti" in details.lower():
                query = query.where('credito', '==', value)
            elif "euro" in details.lower() or "€" in details:
                query = query.where('costo', '==', value)
            else:
                return {"success": False, "error": f"Non ho capito se intendi {value} punti o {value} euro."}

            packages = query.limit(1).get()
            if not packages:
                return {"success": False, "error": f"Nessun pacchetto trovato corrispondente a '{details}'."}

            package_doc = packages[0]
            package_ref = package_doc.reference
            package_id = package_doc.id

            user_reference = self.db.collection('users').document(self.user_id)
            transaction = self.db.transaction()

            @firestore.transactional
            def redeem(trans, user_ref_t, package_ref_t):
                user_doc = user_ref_t.get(transaction=transaction)
                package_doc_t = package_ref_t.get(transaction=transaction)

                if not user_doc.exists:
                    raise Exception("Utente non trovato")
                if not package_doc_t.exists:
                    raise Exception("Pacchetto non trovato")

                user_data = user_doc.to_dict()
                package_data = package_doc_t.to_dict()

                user_points = user_data.get('puntiFedelta', 0)
                package_cost_points = package_data.get('credito', 0)
                package_value_euro = package_data.get('costo', 0)

                if user_points < package_cost_points:
                    raise Exception(
                        f"Punti insufficienti. Hai {user_points} punti, ma ne servono {package_cost_points}.")

                new_points = user_points - package_cost_points
                trans.update(user_ref_t, {
                    'puntiFedelta': new_points,
                    'saldo': firestore.Increment(package_value_euro)
                })

                redemption_ref = self.db.collection('redemptions').document()
                trans.set(redemption_ref, {
                    'userId': self.user_id,
                    'pacchettoId': package_id,
                    'creditoSpeso': package_cost_points,
                    'valoreCredito': package_value_euro,
                    'data': firestore.SERVER_TIMESTAMP
                })

                new_saldo = user_data.get('saldo', 0) + package_value_euro
                return {
                    "success": True,
                    "nuovo_saldo_punti": new_points,
                    "nuovo_saldo_euro": new_saldo,
                    "nome_pacchetto_riscattato": package_data.get('nome', f"Pacchetto da {package_cost_points} punti")
                }

            result = redeem(transaction, user_reference, package_ref)
            return result

        except Exception as e:
            logger.error(f"Errore riscatto punti per {self.user_id}: {e}")
            return {"success": False, "error": str(e)}

    async def _get_llm_analysis(self, prompt: str) -> str:
        """Helper per analisi LLM"""
        try:
            response = self.agent.model.generate_content(prompt)
            return response.text
        except Exception as e:
            logger.error(f"Errore analisi LLM: {e}")
            return "Analisi non disponibile"
