# tools.py
"""
Questo file definisce il Toolkit
che l'agente AI può utilizzare per interagire con il database Firestore.

Ogni metodo in `ChatbotTools` è una funzione che l'AI può decidere
di chiamare per recuperare dati o eseguire azioni (es. riscattare punti,
sbloccare un utente) per conto dell'utente o del gestore.
"""
import re
from collections import Counter
from datetime import datetime, timedelta
import json
import logging

from agno.tools import Toolkit
from google import genai
from google.cloud import firestore

logger = logging.getLogger(__name__)


class ChatbotTools(Toolkit):
    """
    Toolkit di strumenti a disposizione dell'agente AI.
    L'accesso agli strumenti è contestuale all'utente (user_id, user_role)
    che interagisce con l'agente.
    """

    def __init__(self, db, user_id: str, user_role: str):
        """
        Inizializza il toolkit.
        Args:
            db: L'istanza del client Firestore.
            user_id (str): L'ID dell'utente che sta chattando.
            user_role (str): Il ruolo dell'utente (es. 'user', 'gestore').
        """
        super().__init__()
        self.db = db
        self.user_id = user_id
        self.user_role = user_role

        self.client = genai.Client()
        self.model_name = "gemini-2.0-flash"

        # Registra tutti i metodi come strumenti disponibili per l'agente
        self.register(self.get_user_rides)
        self.register(self.get_payment_history)
        self.register(self.get_available_vehicles)
        self.register(self.analyze_vehicle_positioning)
        self.register(self.check_user_status)
        self.register(self.get_shop_packages)
        self.register(self.redeem_shop_package)
        self.register(self.analyze_ride_patterns)
        self.register(self.get_damages)
        self.register(self.find_and_unblock_user)
        self.register(self.unblock_user)
        self.register(self.get_suspended_users)
        self.register(self.find_users_by_details)
        self.register(self.summarize_ride_feedback)

    def get_user_rides(self):
        """
        Recupera le corse dell'utente con filtri temporali
        Returns:
            list: Una lista di dizionari, ognuno rappresentante una corsa.
        """

        if self.user_role != "utente":
            return {"success": False, "error": "Accesso negato. Funzione riservata agli utenti."}

        try:
            query = self.db.collection('rides').where('userId', '==', self.user_id)

            query = query.order_by('startTime', direction=firestore.Query.DESCENDING).limit(50)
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

    def get_payment_history(self):
        """
        Recupera lo storico dei pagamenti (ricariche)
        dell'utente corrente.
        Returns:
            list: Lista di dizionari rappresentanti i pagamenti.
        """

        if self.user_role != "utente":
            return {"success": False, "error": "Accesso negato. Funzione riservata agli utenti."}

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

    def get_available_vehicles(self, parking_id=None):
        """
        Recupera i mezzi disponibili ('Disponibile')
        Args:
            parking_id (str, optional): ID del parcheggio in cui cercare.
        Returns:
            list: Lista di mezzi disponibili.
        """
        try:
            query = self.db.collection('mezzi').where('stato', '==', 'Disponibile')
            if parking_id:
                query = query.where('id_parcheggio', '==', int(parking_id))

            vehicles_snapshot = query.stream()
            return [{'id': vehicle.id, **vehicle.to_dict()} for vehicle in vehicles_snapshot]
        except Exception as e:
            logger.error(f"Errore recupero mezzi: {e}")
            return []

    def analyze_ride_patterns(self):
        """
        Analizza i pattern di utilizzo dell'utente corrente.
        Recupera le ultime 50 corse dell'utente e delega l'analisi
        all'LLM stesso.
        Returns:
            str: Una stringa di testo con l'analisi dei pattern.
        """

        if self.user_role != "utente":
            return {"success": False, "error": "Accesso negato. Funzione riservata agli utenti."}

        rides = self.get_user_rides()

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
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=analysis_prompt
            )
            return response.text
        except Exception as e:
            logger.error(f"Errore analisi pattern: {e}")
            return "Impossibile analizzare i pattern in questo momento."

    def check_user_status(self):
        """
        Recupera lo stato completo dell'utente corrente:
        saldo, punti, stato profilo ed eventuali corse in sospeso
        (status 'in_riepilogo').
        Returns:
            dict or str: Un dizionario con lo stato dell'utente o un messaggio di errore.
        """

        if self.user_role != "utente":
            return {"success": False, "error": "Accesso negato. Funzione riservata agli utenti."}

        try:
            # recupera dati utente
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
            # recupera pagamenti in sospeso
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

    def get_shop_packages(self):
        """
        Recupera i pacchetti disponibili nello shop
        per il riscatto dei punti fedeltà.

        Returns:
            list or str: Lista dei pacchetti o messaggio di errore.
        """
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

    def redeem_shop_package(self, details: str):
        """
        Riscatta un pacchetto fedeltà per l'utente corrente.
        (sottrazione punti e aggiunta saldo).
        Args:
            details (str): Una stringa che descrive il pacchetto,
                           es. "50 punti" o "5 euro".
        Returns:
            dict: Risultato dell'operazione (successo o errore).
        """

        if self.user_role != "utente":
            return {"success": False, "error": "Accesso negato. Funzione riservata agli utenti."}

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
                user_doc = user_ref_t.get(transaction=trans)
                package_doc_t = package_ref_t.get(transaction=trans)

                if not user_doc.exists:
                    raise Exception("Utente non trovato")
                if not package_doc_t.exists:
                    raise Exception("Pacchetto non trovato")

                user_data = user_doc.to_dict()
                package_data = package_doc_t.to_dict()

                user_points = user_data.get('puntiFedelta', 0)
                package_cost_points = package_data.get('credito', 0)
                package_value_euro = package_data.get('costo', 0)
                # Controllo fondi (punti)
                if user_points < package_cost_points:
                    raise Exception(
                        f"Punti insufficienti. Hai {user_points} punti, ma ne servono {package_cost_points}.")

                new_points = user_points - package_cost_points
                trans.update(user_ref_t, {
                    'puntiFedelta': new_points,
                    'saldo': firestore.Increment(package_value_euro)
                })
                # Aggiorna utente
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

    # --- STRUMENTI RISERVATI AI GESTORI ---

    def get_suspended_users(self):
        """
        Recupera un elenco di tutti gli utenti
        con 'stato_profilo' == 'sospeso'.
        Returns:
            dict: Risultato dell'operazione.
        """
        if self.user_role != 'gestore':
            return {"success": False, "error": "Accesso negato. Funzione riservata solo ai gestori."}

        try:
            query = self.db.collection('users').where('stato_profilo', '==', 'sospeso')
            users_snapshot = query.stream()
            suspended_users = []
            for doc in users_snapshot:
                user_data = doc.to_dict()
                suspended_users.append({
                    "user_id": doc.id,
                    "email": user_data.get('email'),
                    "nome": user_data.get('nome'),
                    "numeroSospensioni": user_data.get('numeroSospensioni'),
                    "saldo": user_data.get('saldo'),
                    "stato_profilo": user_data.get('stato_profilo')
                })

                if not suspended_users:
                    return {"success": True, "message": "Nessun utente sospeso trovato."}

                return {"success": True, "users": suspended_users}
        except Exception as e:
            logger.error(f"Errore recupero utenti sospesi: {e}")
            return {"success": False, "error": "Impossibile recuperare l'elenco degli utenti sospesi."}

    def unblock_user(self, details: str):
        """
        Sblocca un utente specifico (tramite ID)
        impostando 'stato_profilo' = 'attivo'.
        Richiede che l'utente abbia un saldo > 0.

        Args:
            details (str): L'ID dell'utente da sbloccare.
        Returns:
            dict: Risultato dell'operazione.
        """
        if self.user_role != "gestore":
            return {"success": False, "error": "Accesso negato. Funzione riservata agli amministratori."}
        if not details:
            return {"success": False, "error": "ID utente non fornito."}

        try:
            user_ref = self.db.collection('users').document(details)
            transaction = self.db.transaction()

            @firestore.transactional
            def _unblock_transaction(trans, user_ref_t):
                user_doc = user_ref_t.get(transaction=trans)

                if not user_doc.exists:
                    raise Exception(f"Utente con ID {details} non trovato.")

                user_data = user_doc.to_dict()
                current_status = user_data.get('stato_profilo')
                current_balance = user_data.get('saldo', 0)

                if current_status == 'attivo':
                    return {"already_active": True}

                if current_balance <= 0:
                    raise Exception(f"Impossibile sbloccare. Il saldo dell'utente è {current_balance}€.")

                trans.update(user_ref_t, {'stato_profilo': 'attivo'})

                logger.info(f"Admin {self.user_id} ha sbloccato l'utente {details}")
                return {"success": True}

            result = _unblock_transaction(transaction, user_ref)

            if result.get("already_active"):
                return {"success": False, "message": f"L'utente {details} è già attivo."}

            return {
                "success": True,
                "message": f"Utente {details} sbloccato con successo.",
                "saldo_al_momento_sblocco": result.get("saldo_utente")
            }

        except Exception as e:
            logger.error(f"Errore transazionale sblocco utente {details}: {e}")
            return {"success": False, "error": f"Errore durante lo sblocco: {str(e)}"}

    def find_users_by_details(self, email: str = None, nome: str = None):
        """
        rova utenti in base a email o nome.
        Richiede almeno un parametro di ricerca.
        Args:
            email (str, optional): Email esatta da cercare.
            nome (str, optional): Nome esatto da cercare.
        Returns:
            dict: Risultato della ricerca.
        """
        if self.user_role != 'gestore':
            return {"success": False, "error": "Accesso negato. Funzione riservata ai gestori."}

        if not email and not nome:
            return {"success": False, "error": "Devi fornire almeno un criterio di ricerca (email o nome)."}

        try:
            query = self.db.collection('users')

            if email:
                query = query.where('email', '==', email)
            if nome:
                query = query.where('nome', '==', nome)

            users_snapshot = query.stream()
            found_users = []
            for doc in users_snapshot:
                user_data = doc.to_dict()
                found_users.append({
                    "user_id": doc.id,
                    "email": user_data.get('email'),
                    "nome": user_data.get('nome'),
                    "stato_profilo": user_data.get('stato_profilo')
                })

            if not found_users:
                return {"success": True, "users": [], "message": "Nessun utente trovato con questi criteri."}

            return {"success": True, "users": found_users}

        except Exception as e:
            logger.error(f"Errore ricerca utente: {e}")
            if "FAILED_PRECONDITION" in str(e) or "missing an index" in str(e):
                return {"success": False,
                        "error": f"Errore di configurazione database: indice composto mancante per questa query. Cerca usando un solo campo (es. solo email)."}
            return {"success": False, "error": f"Impossibile completare la ricerca: {e}"}

    def find_and_unblock_user(self, email: str = None, nome: str = None):
        """
        Cerca un utente per nome/email e, se ne trova
        ESATTAMENTE uno, tenta di sbloccarlo.
        Args:
            email (str, optional): Email esatta.
            nome (str, optional): Nome esatto.
        Returns:
            dict: Risultato dell'operazione.
        """
        if self.user_role != "gestore":
            return {"success": False, "error": "Accesso negato. Funzione riservata ai gestori."}

        search_result = self.find_users_by_details(email=email, nome=nome)
        if not search_result.get("success"):
            return search_result

        found_users = search_result.get("users", [])
        if len(found_users) == 0:
            return {"success": False,
                    "error": f"Nessun utente trovato con i criteri forniti (Nome: {nome}, Email: {email})."}
        if len(found_users) > 1:
            user_list_str = ", ".join(
                [f"'{u.get('nome')}' (ID: {u.get('user_id')})" for u in found_users])
            return {"success": False,
                    "error": f"Trovati {len(found_users)} utenti. Impossibile procedere. Utenti trovati: {user_list_str}. Si prega di usare l'ID utente."}

        user = found_users[0]
        id_user = user.get("user_id")
        result = self.unblock_user(id_user)

        if result.get("success"):
            result["message"] = f"Utente '{nome}' (ID: {id_user}) sbloccato con successo."
        else:
            result[
                "error"] = f"Impossibile sbloccare '{nome}' (ID: {id_user}). Motivo: {result.get('error', 'Errore sconosciuto')}"

        return result

    def get_damages(self):
        """
        Recupera una lista di tutti i danni segnalati
        Returns:
            dict: Lista dei danni o messaggio di errore.
        """
        if self.user_role != "gestore":
            return {"success": False, "error": "Accesso negato. Funzione riservata ai gestori."}

        try:
            query = self.db.collection('danni')
            damages_snapshot = query.stream()

            damages = []
            for doc in damages_snapshot:
                data = doc.to_dict()
                damages.append({
                    "id_veicolo": data.get("mezzoId"),
                    "parcheggio": data.get("parcheggioId"),
                    "segnalato_da": data.get("segnalatoDa"),
                    "tipo_danno": data.get("tipoDanno"),
                    "data_segnalazione": data.get("dataSegnalazione")
                })
            if len(damages) == 0:
                return {"success": True, "message": "nessun danno al momento segnalato"}

            return {"success": True, "data": damages}
        except Exception as e:
            logger.error(f"Errore recupero danni: {e}")
            return {"success": False, "error": f"Impossibile recuperare l'elenco dei danni: {e}"}

    def analyze_vehicle_positioning(self):
        """
        Analizza i dati storici di TUTTE le corse per suggerire
        il posizionamento ottimale dei mezzi.
        Delega l'analisi vera e propria all'LLM.

        Returns:
            dict: L'analisi testuale prodotta dall'LLM o un errore.
        """

        if self.user_role != 'gestore':
            return {"success": False, "error": "Accesso negato. Funzione riservata ai gestori."}

        try:
            query = self.db.collection('rides')
            query = query.order_by('startTime', direction=firestore.Query.DESCENDING).limit(50)
            rides_snapshot = query.stream()

            start_parking_counts = Counter()
            end_parking_counts = Counter()
            vehicle_type_counts = Counter()
            hour_of_day_counts = Counter()
            count = 0
            for ride in rides_snapshot:
                count += 1
                data = ride.to_dict()
                start_parking = data.get("parcheggioPartenza")
                end_parking = data.get("parcheggioArrivo")
                vehicle_type = data.get("mezzoTipo")
                start_time = data.get("startTime")

                if start_parking:
                    start_parking_counts.update([start_parking])
                if end_parking:
                    end_parking_counts.update([end_parking])
                if vehicle_type:
                    vehicle_type_counts.update([vehicle_type])
                if start_time and hasattr(start_time, 'hour'):
                    hour_of_day_counts.update([start_time.hour])

            if count == 0:
                return {"success": True, "message": "Nessun dato..."}

            data_summary = {
                "total_rides": count,
                "top_start_parkings": start_parking_counts.most_common(10),
                "top_end_parkings": end_parking_counts.most_common(10),
                "top_vehicle_types": vehicle_type_counts.most_common(5),
                "rides_by_hour_of_day": dict(sorted(hour_of_day_counts.items()))
            }

            summary_json = json.dumps(data_summary, default=str, ensure_ascii=False)
            logger.info(f"Analisi di {count} corse in corso...")

            analysis_prompt = f"""
            Sei un analista di dati per MobiShare. Analizza i seguenti dati delle ultime 50 corse fatte.
            NON analizzare l'utente, ma il posizionamento generale dei mezzi.

            Dati Aggregati: {summary_json}

            Obiettivo: Suggerire al gestore dove posizionare i mezzi.

            Rispondi in italiano e identifica:
            1.  **Parcheggi di partenza:** Quali 'startParkingId' sono più popolari? (Alta domanda, qui servono più mezzi).
            2.  **Parcheggi di arrivo:** Quali 'endParkingId' sono più popolari? (I mezzi si accumulano qui e potrebbero dover essere ridistribuiti).
            3.  **Orari di Punta:**Analizza ESPLICITAMENTE il dizionario 'rides_by_hour_of_day'. La chiave è l'ora (0-23), il valore è il numero di corse. Identifica le ore specifiche con il maggior numero di partenze (es. "picco alle 9:00" o "domanda alta tra le 17:00 e le 19:00").
            4.  **Mezzi Preferiti:** I 'vehicleType' più usati in queste zone.
            5.  **Suggerimento Azionabile:** Un breve riepilogo per il gestore che COMBINI i parcheggi (punto 1 e 2) e gli orari (punto 3). (es. "Sposta 5 monopattini dal parcheggio Y [accumulo] al parcheggio X [hotspot] ogni mattina prima delle 9:00 [orario di punta]").

            Fornisci una risposta strutturata ma naturale.
            """

            analysis_result = self._get_llm_analysis(analysis_prompt)

            return {"success": True, "analysis": analysis_result}

        except Exception as e:
            logger.error(f"Errore analisi posizionamento: {e}")
            if "FAILED_PRECONDITION" in str(e) or "missing an index" in str(e):
                return {"success": False,
                        "error": "Errore database: è necessario un indice per questa query. Contatta l'amministratore per creare un indice sulla collezione 'rides' per il campo 'startTime'."}
            return {"success": False, "error": f"Impossibile completare l'analisi: {e}"}

    def _get_sentiment_from_llm(self, comments_batch: dict):
        """
        Helper (privato) per chiamare l'LLM per un BATCH di commenti.
        Input: {"ride_id_1": "commento 1", "ride_id_2": "commento 2"}
        Output: {"ride_id_1": {analisi...}, "ride_id_2": {analisi...}}
        """

        # Se il batch è vuoto, non fare nulla
        if not comments_batch:
            return {}

        comments_json = json.dumps(comments_batch, indent=2, ensure_ascii=False)

        prompt = f"""
        Analizza il sentimento di un batch di commenti.
        L'input è un oggetto JSON dove la chiave è il 'ride_id' e il valore è il 'comment_text'.

        INPUT BATCH:
        {comments_json}

        Restituisci la tua analisi ESCLUSIVAMENTE in formato JSON.
        L'output deve essere un oggetto JSON dove le chiavi sono gli STESSI 'ride_id' dell'input.
        Il valore per ogni chiave deve essere un oggetto JSON con la seguente struttura:
        - "sentiment": (stringa) "Positivo", "Negativo", o "Neutro".
        - "key_topics": (lista di stringhe) 1-3 argomenti chiave.
        - "summary": (stringa) Una breve frase che riassume il commento.

        Se non riesci ad analizzare un commento specifico, usa questo valore per quel 'ride_id':
        {{"sentiment": "Errore", "key_topics": [], "summary": "Analisi fallita"}}

        Assicurati che l'output sia un singolo oggetto JSON valido.
        """

        try:
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=prompt
            )
            json_response_str = response.text.strip().replace("```json", "").replace("```", "")
            analysis_data = json.loads(json_response_str)
            return analysis_data

        except Exception as e:
            logger.error(f"Errore analisi BATCH commenti: {e}")
            error_result = {}
            for ride_id in comments_batch.keys():
                error_result[ride_id] = {"sentiment": "Errore", "key_topics": [], "summary": str(e)}
            return error_result

    def summarize_ride_feedback(self):
        """
        Analizza i feedback (dal campo 'feedback' nella
        collezione 'rides') e restituisce un riepilogo aggregato.
        Usa un'unica chiamata batch all'LLM per efficienza.
        """
        if self.user_role != 'gestore':
            return {"success": False, "error": "Accesso negato. Funzione riservata ai gestori."}

        try:
            analysis_collection_name = "ride_analysis"
            analysis_collection = self.db.collection(analysis_collection_name)

            query = self.db.collection('rides')
            query = query.where('feedback', '!=', "")
            query = query.order_by('startTime', direction=firestore.Query.DESCENDING).limit(50)

            feedback_snapshot = query.stream()

            sentiment_counts = Counter()
            topic_counts = {
                "Positivo": Counter(),
                "Negativo": Counter(),
                "Neutro": Counter(),
                "Errore": Counter()
            }

            rides_to_process = list(feedback_snapshot)
            total_feedback = len(rides_to_process)

            if total_feedback == 0:
                return {"success": True, "message": "Nessun feedback trovato"}

            logger.info(f"Trovati {total_feedback} feedback. Avvio analisi...")

            comments_to_analyze_batch = {}
            all_analyses_for_report = []

            # Separa le analisi esistenti da quelle da generare
            for doc in rides_to_process:
                data = doc.to_dict()
                comment = data.get("feedback")
                ride_id = doc.id

                analysis_doc_ref = analysis_collection.document(ride_id)
                analysis_doc = analysis_doc_ref.get()

                if analysis_doc.exists:
                    # Analisi già presente, la usiamo per il report
                    all_analyses_for_report.append(analysis_doc.to_dict())
                elif comment:
                    # Analisi NON presente, la aggiungiamo al batch
                    comments_to_analyze_batch[ride_id] = comment

            newly_analyzed_count = len(comments_to_analyze_batch)

            #Chiamata Batch
            if newly_analyzed_count > 0:
                logger.info(f"Invio di {newly_analyzed_count} nuovi commenti all'LLM in un unico batch...")

                # Chiama il nuovo helper batch UNA SOLA VOLTA
                new_analyses_results = self._get_sentiment_from_llm(comments_to_analyze_batch)

                #Salva i nuovi risultati
                for ride_id, analysis_data in new_analyses_results.items():
                    try:
                        # Salva la nuova analisi in Firestore
                        analysis_collection.document(ride_id).set(analysis_data)
                        # Aggiungi al report
                        all_analyses_for_report.append(analysis_data)

                    except Exception as e:
                        logger.error(f"Impossibile salvare l'analisi batch per ride {ride_id}: {e}")
                        # Aggiungiamo comunque un'analisi di errore per il conteggio
                        all_analyses_for_report.append({"sentiment": "Errore", "key_topics": [], "summary": str(e)})

            # Questa lista contiene ESATTAMENTE 'total_feedback' (50) elementi
            for final_analysis_data in all_analyses_for_report:
                if final_analysis_data and "sentiment" in final_analysis_data:
                    sentiment = final_analysis_data.get("sentiment")
                    if sentiment in topic_counts:
                        sentiment_counts[sentiment] += 1
                        topics = final_analysis_data.get("key_topics", [])
                        topic_counts[sentiment].update(topics)

            # Prepara il report di riepilogo
            summary_report = {
                "total_feedback_processed": total_feedback,
                "newly_analyzed": newly_analyzed_count,
                "sentiment_breakdown": dict(sentiment_counts),
                "common_topics": {
                    "Positivo": dict(topic_counts["Positivo"].most_common(5)),
                    "Negativo": dict(topic_counts["Negativo"].most_common(5)),
                    "Neutro": dict(topic_counts["Neutro"].most_common(5))
                }
            }

            return {"success": True, "summary": summary_report}

        except Exception as e:
            logger.error(f"Errore riepilogo feedback (rides): {e}")
            if "FAILED_PRECONDITION" in str(e) or "missing an index" in str(e):
                return {"success": False,
                        "error": "Errore DB: Manca un indice. Chiedi all'admin di creare un indice su 'rides' per (startTime [DESC], feedback [ASC])."}
            return {"success": False, "error": f"Impossibile creare il riepilogo: {e}"}

    def _get_llm_analysis(self, prompt: str):
        """
        Helper (privato) per eseguire una chiamata LLM.
        """
        response = self.client.models.generate_content(
            model=self.model_name,
            contents=prompt
        )

        return response.text
