# rf_predictor.py
"""
Questo modulo contiene la logica per il modello di
previsione della domanda (DistribuzioneOttimale).

Gestisce:
1. Preparazione dei dati (feature engineering) da Firestore.
2. Addestramento e salvataggio del modello (RandomForestRegressor).
3. Caricamento del modello da Firebase Storage.
4. Esecuzione di previsioni (forecasting) sulla domanda futura.
5. Generazione di suggerimenti di ottimizzazione.
6. Creazione di grafici di visualizzazione (tramite matplotlib/seaborn).
"""

import pandas as pd
import numpy as np
from google.cloud.firestore_v1 import FieldFilter
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.metrics import mean_absolute_error, mean_squared_error
import joblib
import tempfile
from datetime import datetime, timedelta
import logging
from firebase_admin import firestore, storage
import os
import matplotlib.pyplot as plt
import seaborn as sns

logger = logging.getLogger(__name__)

class DistribuzioneOttimale:
    """
    Classe per la gestione del modello di previsione
    della domanda dei parcheggi.
    """
    def __init__(self, db):
        """
        Inizializza il predittore.
        Args:
            db: Istanza del client Firestore.
        """
        self.db = db
        self.model = None
        self.label_encoders = {}
        self.feature_columns = [
            'parking_id', 'hour', 'fascia_oraria', 'day_of_week', 'month', 'is_weekend',
            'previous_day_demand', 'previous_week_demand', 'mezzo_type_encoded'
        ]
        self.bucket = storage.bucket()
        self.model_path = 'models/rf_parcheggi.pkl'

    def get_fascia_oraria(self, hour: int) -> int:
        """
        Converte un'ora (0-23) in una fascia oraria categorica (int).
        Args:
            hour (int): Ora del giorno.
        Returns:
        0 = Notte (21 - 5)
        1 = Mattina (5 - 12)
        2 = Pomeriggio (12 - 18)
        3 = Sera (18 - 21)
        """
        if 21 <= hour or hour < 5:
            return 0  # Notte
        elif 5 <= hour < 12:
            return 1  # Mattina
        elif 12 <= hour < 18:
            return 2  # Pomeriggio
        else:
            return 3  # Sera

    async def prepare_training_data(self, days_history=90):
        """
        Prepara i dati di training aggregando le corse storiche da Firestore.
        Esegue feature engineering per creare il dataset di addestramento.
        Args:
            days_history (int, optional): Quanti giorni di storico corse usare.
        Returns:
            pd.DataFrame or None: DataFrame pronto per l'addestramento
                                  o None se i dati sono insufficienti.
        """
        try:
            start_date = datetime.now() - timedelta(days=days_history)

            rides_ref = self.db.collection('rides')
            rides_snapshot = rides_ref.where('startTime', '>=', start_date).stream()

            rides_data = []
            for ride in rides_snapshot:
                r = ride.to_dict()
                start_time = r.get('startTime')
                if hasattr(start_time, 'timestamp'):
                    start_time = datetime.fromtimestamp(start_time.timestamp())

                rides_data.append({
                    'ride_id': ride.id,
                    'parking_id': r.get('parcheggioPartenza'),
                    'start_time': start_time,
                    'mezzo_tipo': r.get('mezzoTipo', ''),
                    'status': r.get('status', '')
                })

            df = pd.DataFrame([r for r in rides_data if r['start_time'] is not None])
            df = df[df['status'].isin(['completata', 'annullata', 'completata_automatica'])]

            if df.empty:
                logger.warning("Nessun dato di training valido dopo il filtro")
                return None

            df['hour'] = df['start_time'].dt.hour
            df['day_of_week'] = df['start_time'].dt.dayofweek
            df['month'] = df['start_time'].dt.month
            df['is_weekend'] = df['day_of_week'].isin([5, 6]).astype(int)

            hourly_demand = df.groupby([
                df['start_time'].dt.date.rename('date'),
                'parking_id',
                'hour',
                'mezzo_tipo'
            ]).size().reset_index(name='demand')

            hourly_demand['date'] = pd.to_datetime(hourly_demand['date'], errors='coerce')
            hourly_demand = hourly_demand.dropna(subset=['date'])

            hourly_demand['day_of_week'] = hourly_demand['date'].dt.dayofweek
            hourly_demand['month'] = hourly_demand['date'].dt.month
            hourly_demand['is_weekend'] = hourly_demand['day_of_week'].isin([5, 6]).astype(int)
            hourly_demand['hour'] = hourly_demand['hour']
            hourly_demand['fascia_oraria'] = hourly_demand['hour'].apply(self.get_fascia_oraria)
            hourly_demand['previous_day_demand'] = hourly_demand.groupby(['parking_id', 'hour'])['demand'].shift(1)
            hourly_demand['previous_week_demand'] = hourly_demand.groupby(['parking_id', 'hour'])['demand'].shift(7)
            hourly_demand['mezzo_type_encoded'] = hourly_demand['mezzo_tipo'].map({
                'Bicicletta': 0,
                'Bicicletta Elettrica': 1,
                'Monopattino Elettrico': 2
            }).fillna(0)

            hourly_demand['previous_day_demand'] = hourly_demand['previous_day_demand'].fillna(0)
            hourly_demand['previous_week_demand'] = hourly_demand['previous_week_demand'].fillna(0)
            hourly_demand = hourly_demand.dropna(subset=['demand'])
            return hourly_demand

        except Exception as e:
            logger.error(f"Errore preparazione dati training: {e}")
            return None

    async def train_model(self):
        """
        Addestra il modello Random Forest e lo salva su Firebase Storage.
        Salva anche le metriche di performance su Firestore.
        Returns:
            bool: True se l'addestramento ha avuto successo, False altrimenti.
        """
        try:
            data = await self.prepare_training_data()

            X = data[self.feature_columns]
            y = data['demand']

            for column in ['parking_id']:
                if column not in self.label_encoders:
                    self.label_encoders[column] = LabelEncoder()
                X.loc[:, column] = self.label_encoders[column].fit_transform(X[column])

            X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

            self.model = RandomForestRegressor(n_estimators=250, max_depth=9, min_samples_split=4, random_state=42, n_jobs=-1)
            self.model.fit(X_train, y_train)

            y_pred = self.model.predict(X_test)
            mae = mean_absolute_error(y_test, y_pred)
            rmse = np.sqrt(mean_squared_error(y_test, y_pred))
            # Prepara il file del modello per il salvataggio
            model_data = {
                'model': self.model,
                'encoders': self.label_encoders,
                'feature_columns': self.feature_columns,
                'performance': {'mae': mae, 'rmse': rmse},
                'training_date': datetime.now().isoformat()
            }

            with tempfile.NamedTemporaryFile(delete=False, suffix=".pkl") as tmp:
                joblib.dump(model_data, tmp.name)
                blob = self.bucket.blob(self.model_path)

                logger.info(f"Caricamento modello su Firebase: {self.model_path}")
                try:
                    blob.upload_from_filename(tmp.name)
                except Exception as e:
                    logger.error(f"Errore durante upload su Firebase: {e}")
            # Salva i metadati del modello su Firestore
            self.db.collection('ml_models').document('parking_predictor').set({
                'last_training': firestore.SERVER_TIMESTAMP,
                'performance': model_data['performance'],
                'model_path': self.model_path,
                'feature_columns': self.feature_columns
            })
            # Genera i grafici di performance
            await self.plot_model_performance()

            return True

        except Exception as e:
            logger.error(f"Errore addestramento modello: {e}")
            return False

    async def load_model(self):
        """
        Scarica il modello .pkl da Firebase Storage e lo carica in memoria.
        Returns:
            bool: True se caricato, False altrimenti.
        """
        try:
            blob = self.bucket.blob(self.model_path)
            if not blob.exists():
                logger.error("⚠Modello non trovato su Firebase Storage")
                return False

            with tempfile.NamedTemporaryFile() as tmp:
                blob.download_to_filename(tmp.name)
                model_data = joblib.load(tmp.name)
                self.model = model_data['model']
                self.label_encoders = model_data['encoders']
                logger.info("Modello caricato da Firebase Storage")
                return True
        except Exception as e:
            logger.error(f"Errore caricamento modello: {e}")
            return False

    async def predict_demand(self, parking_id, target_time):
        """
        Esegue una previsione di domanda per un singolo parcheggio
        a un tempo specifico.
        Args:
            parking_id: ID del parcheggio.
            target_time (datetime): Data e ora per cui prevedere la domanda.
        Returns:
            float or None: La domanda prevista (float) o None se errore.
        """
        try:
            if self.model is None:
                loaded = await self.load_model()
                if not loaded:
                    return None

            features = {
                'parking_id': parking_id,
                'hour': target_time.hour,
                'fascia_oraria': self.get_fascia_oraria(target_time.hour),
                'day_of_week': target_time.weekday(),
                'month': target_time.month,
                'is_weekend': 1 if target_time.weekday() in [5, 6] else 0,
                'previous_day_demand': 0,
                'previous_week_demand': 0,
                'mezzo_type_encoded': 0
            }

            df = pd.DataFrame([features])
            df['parking_id'] = self.label_encoders['parking_id'].transform(df['parking_id'])

            prediction = self.model.predict(df)[0]
            return float(prediction)

        except Exception as e:
            logger.error(f"Errore durante predict_demand: {e}")
            return None


    async def forecast(self, hours_ahead: int = 24):
        """
        Prevede la domanda per tutti i parcheggi per le prossime N ore.
        Args:
            hours_ahead (int, optional): Numero di ore future da prevedere.
        Returns:
            dict: Un dizionario strutturato con le previsioni orarie
                  per ogni parcheggio.
        """
        try:
            forecasts = []
            current_time = datetime.now()

            parking_snapshot = self.db.collection('parcheggi').stream()
            parking_list = [parking.to_dict() for parking in parking_snapshot]

            for hour_offset in range(hours_ahead):
                target_time = current_time + timedelta(hours=hour_offset)
                hourly_forecasts = []

                for parking in parking_list:
                    parking_id = parking.get('id')
                    parking_name = parking.get('nome')

                    predicted_demand = await self.predict_demand(parking_id, target_time)
                    if predicted_demand is None:
                        continue

                    recommendation_data = await self.generate_recommendation(predicted_demand, parking_id)

                    hourly_forecasts.append({
                        'parking_id': parking_id,
                        'parking_name': parking_name,
                        'timestamp': target_time.isoformat(),
                        'predicted_demand': round(predicted_demand, 2),
                        **recommendation_data
                    })

                forecasts.append({
                    'timestamp': target_time.isoformat(),
                    'hour': target_time.hour,
                    'fascia_oraria': self.get_fascia_oraria(target_time.hour),
                    'predictions': hourly_forecasts
                })

            return {
                "forecast_hours": hours_ahead,
                "generated_at": current_time.isoformat(),
                "forecasts": forecasts
            }
        except Exception as e:
            logger.error(f"Errore predizione: {e}")
            raise

    async def get_current_vehicles(self, parking_id):
        """
        Recupera il numero attuale di veicoli 'Disponibile'
        in un parcheggio.
        Args:
            parking_id: ID del parcheggio.
        Returns:
            int: Numero di veicoli disponibili.
        """
        try:
            vehicles_snapshot = (
                self.db.collection('mezzi')
                .where(filter=FieldFilter('id_parcheggio', '==', parking_id))
                .where(filter=FieldFilter('stato', '==', 'Disponibile'))
                .stream()
            )

            return len(list(vehicles_snapshot))
        except Exception as e:
            logger.error(f"Errore recupero veicoli: {e}")
            return 0

    async def generate_recommendation(self, predicted_demand, parking_id):
        """
        Confronta la domanda prevista con l'offerta attuale (veicoli)
        e genera un suggerimento testuale.
        Args:
            predicted_demand (float): Domanda prevista dal modello.
            parking_id: ID del parcheggio.
        Returns:
            dict: Dati sulla raccomandazione (veicoli attuali, diff, testo).
        """
        current_vehicles = await self.get_current_vehicles(parking_id)
        recommended_capacity = int(round(predicted_demand))

        if recommended_capacity < 0:
            recommended_capacity = 0

        diff = recommended_capacity - current_vehicles

        if abs(diff) <= 1:
            action = "Distribuzione ottimale - mantenere attuale"
        elif diff > 1:
            action = f"Aumentare a {recommended_capacity} mezzi (+{diff})"
        else:
            action = f"Ridurre a {recommended_capacity} mezzi ({diff})"

        return {
            "current_vehicles": current_vehicles,
            "recommended_capacity": recommended_capacity,
            "vehicles_diff": diff,
            "action_text": action
        }

    async def get_optimization_suggestions(self, hours_ahead: int = 6):
        """"
        Fornisce suggerimenti di ottimizzazione aggregati
        per le prossime N ore.
        Args:
            hours_ahead (int, optional): Ore future da analizzare.
        Returns:
            dict: Suggerimenti aggregati e path ai grafici generati.
        """
        try:
            forecast = await self.forecast(hours_ahead)
            suggestions = []

            for hour_data in forecast['forecasts']:
                for prediction in hour_data['predictions']:
                    diff = prediction['vehicles_diff']

                    if abs(diff) >= 1:
                        suggestions.append({
                            'parking_id': prediction['parking_id'],
                            'parking_name': prediction['parking_name'],
                            'timestamp': prediction['timestamp'],
                            'predicted_demand': prediction['predicted_demand'],
                            'current_vehicles': prediction['current_vehicles'],
                            'recommended_capacity': prediction['recommended_capacity'],
                            'vehicles_to_move': abs(diff),
                            'action': 'ADD' if diff > 0 else 'REMOVE',
                            'suggested_action': prediction['action_text']
                        })

            return {
                "suggestions": suggestions,
                "total_suggestions": len(suggestions),
                "generated_at": datetime.now().isoformat(),
                "plots": {
                    "line": "/images/plots/line_plot.png",
                    "bar": "/images/plots/bar_plot.png",
                    "heatmap": "/images/plots/heatmap_plot.png"
                }
            }

        except Exception as e:
            logger.error(f"Errore generazione suggerimenti: {e}")
            raise

    async def plot_predictions(self, hours_ahead=24):
        """
        Genera e salva i grafici (line, bar, heatmap) della domanda prevista
        per tutti i parcheggi.

        Salva i grafici sia localmente che nella cartella 'public'
        per essere serviti dall'UI.
        """
        current_file_dir = os.path.dirname(os.path.abspath(__file__))
        local_plots_dir = os.path.join(current_file_dir, 'plots')
        project_root = os.path.dirname(os.path.dirname(os.path.dirname(current_file_dir)))
        public_plots_dir = os.path.join(project_root, 'public', 'images', 'plots')

        for save_dir in [local_plots_dir, public_plots_dir]:
            if not os.path.exists(save_dir):
                os.makedirs(save_dir)

        if self.model is None:
            loaded = await self.load_model()
            if not loaded:
                logger.error("Modello non disponibile per la generazione dei plot.")
                return

        fascia_labels = {0: 'Notte', 1: 'Mattina', 2: 'Pomeriggio', 3: 'Sera'}
        fascia_colors = {
            'Notte': '#1f3b73',
            'Mattina': '#f4d03f',
            'Pomeriggio': '#27ae60',
            'Sera': '#d35400'
        }

        # === Recupero parcheggi ===
        parking_snapshot = self.db.collection('parcheggi').stream()
        parking_list = [p.to_dict() for p in parking_snapshot]
        parking_ids = [p['id'] for p in parking_list]
        parking_names = {p['id']: p['nome'] for p in parking_list}

        predictions = []

        # === Predizioni per ogni parcheggio e ora ===
        for pid in parking_ids:
            for h in range(hours_ahead):
                target_time = datetime.now() + timedelta(hours=h)
                demand = await self.predict_demand(pid, target_time)
                fascia_code = self.get_fascia_oraria(target_time.hour)
                predictions.append({
                    'parking_id': pid,
                    'parking_name': parking_names[pid],
                    'hour': target_time.hour,
                    'predicted_demand': demand,
                    'fascia': fascia_labels[fascia_code]
                })

        df_pred = pd.DataFrame(predictions)
        save_dirs = [local_plots_dir, public_plots_dir]

        def save_plot(filename):
            for save_dir in save_dirs:
                plt.savefig(f"{save_dir}/{filename}", bbox_inches='tight')

        # === LINE PLOT ===
        plt.figure(figsize=(12, 6))

        plt.axvspan(0, 5, facecolor=fascia_colors['Notte'], alpha=0.1)
        plt.axvspan(21, 24, facecolor=fascia_colors['Notte'], alpha=0.1)
        plt.axvspan(5, 12, facecolor=fascia_colors['Mattina'], alpha=0.1)
        plt.axvspan(12, 18, facecolor=fascia_colors['Pomeriggio'], alpha=0.1)
        plt.axvspan(18, 21, facecolor=fascia_colors['Sera'], alpha=0.1)

        sns.lineplot(
            data=df_pred,
            x='hour',
            y='predicted_demand',
            hue='parking_name',
            style='parking_name',
            palette='viridis',
            linewidth=2.5,
            marker='o',
            estimator=None,
            errorbar=None
        )
        plt.title("Andamento della domanda prevista per parcheggio con fasce orarie", fontsize=15)
        plt.xlabel("Ora del giorno", fontsize=12)
        plt.ylabel("Domanda prevista (n° mezzi)", fontsize=12)
        plt.xticks(range(0, 24))
        plt.xlim(0, 23)
        plt.grid(True, linestyle='--', alpha=0.5)
        plt.legend(title="Parcheggio", fontsize=10)
        plt.tight_layout()
        save_plot("line_plot.png")
        plt.close()

        # === BAR PLOT ===
        df_mean = df_pred.groupby('parking_name')['predicted_demand'].mean().reset_index()
        plt.figure(figsize=(6, 4))
        sns.barplot(
            data=df_mean,
            x='parking_name',
            y='predicted_demand',
            palette='Blues_d'
        )
        plt.ylabel("Domanda media", fontsize=11)
        plt.xlabel("Parcheggio", fontsize=11)
        plt.title("Domanda media prevista per parcheggio", fontsize=13)
        plt.xticks(rotation=30, ha='right')
        plt.tight_layout()
        save_plot("bar_plot.png")
        plt.close()

        # === HEATMAP ===
        heatmap_data = df_pred.pivot_table(
            index='parking_name',
            columns='fascia',
            values='predicted_demand',
            aggfunc='mean',
            observed=False
        )

        fascia_order = ['Notte', 'Mattina', 'Pomeriggio', 'Sera']
        heatmap_data = heatmap_data[fascia_order]

        plt.figure(figsize=(7, 4))
        sns.heatmap(
            heatmap_data,
            annot=True,
            fmt=".1f",
            cmap=sns.color_palette(list(fascia_colors.values())),
            cbar_kws={'label': 'Domanda media prevista'}
        )
        plt.title("Domanda media prevista per fascia oraria", fontsize=13)
        plt.ylabel("Parcheggio", fontsize=11)
        plt.xlabel("Fascia oraria", fontsize=11)
        plt.tight_layout()
        save_plot("heatmap_plot.png")
        plt.close()


    async def plot_model_performance(self):
        """
        Genera un grafico delle performance del modello (MAE vs RMSE)
        """
        if self.model is None:
            loaded = await self.load_model()
            if not loaded:
                print("Modello non disponibile per le performance")
                return

        perf = None
        blob = self.bucket.blob(self.model_path)
        if blob.exists():
            with tempfile.NamedTemporaryFile() as tmp:
                blob.download_to_filename(tmp.name)
                model_data = joblib.load(tmp.name)
                perf = model_data.get('performance')

        metrics = ['mae', 'rmse']
        values = [perf['mae'], perf['rmse']]

        plt.figure(figsize=(6, 4))
        sns.barplot(x=metrics, y=values, palette='Set2')
        plt.title("Performance RandomForest (Population Sbilanciato)")
        plt.ylabel("Valore")
        plt.tight_layout()

        current_file_dir = os.path.dirname(os.path.abspath(__file__))
        local_plots_dir = os.path.join(current_file_dir, 'plots')
        project_root = os.path.dirname(os.path.dirname(os.path.dirname(current_file_dir)))
        public_plots_dir = os.path.join(project_root, 'public', 'images', 'plots')

        for save_dir in [local_plots_dir, public_plots_dir]:
            if not os.path.exists(save_dir):
                os.makedirs(save_dir)
            plt.savefig(f"{save_dir}/model_performance.png")

        plt.close()
