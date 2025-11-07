# rf_service.py

from fastapi import APIRouter, HTTPException
from .ML.rf_predictor import DistribuzioneOttimale
import logging
"""
Questo modulo definisce gli endpoint API FastAPI per interagire
con il modello di Machine Learning (Random Forest) per le previsioni
della domanda di parcheggio.
"""
router = APIRouter(tags=["ML Predictions"], prefix="/ml-predictions")

db = None
predictor = None


@router.on_event("startup")
async def startup_event():
    """
    Evento di avvio di FastAPI.
    Inizializza l'oggetto DistribuzioneOttimale (il predittore)
    e carica il modello ML pre-addestrato.
    """
    global predictor
    if db:
        predictor = DistribuzioneOttimale(db)
        await predictor.load_model()


@router.post("/train")
async def train_model():
    """
    Endpoint API per avviare l'addestramento (o ri-addestramento)
    del modello Random Forest con i dati più recenti da Firestore.
    Genera anche nuovi plot delle previsioni dopo l'addestramento.
    """
    global predictor
    try:
        if not predictor:
            raise HTTPException(status_code=500, detail="Predictor non inizializzato")

        success = await predictor.train_model()

        if not success:
            raise HTTPException(status_code=400, detail="Addestramento fallito o dati insufficienti")

        await predictor.plot_predictions(hours_ahead=24)
        return {"status": "success", "message": "Modello addestrato correttamente"}
    except Exception as e:
        logging.error(f"Errore addestramento modello: {e}")
        raise HTTPException(status_code=500, detail=f"Errore addestramento modello: {e}")


@router.get("/park_suggestions")
async def get_optimization_suggestions():
    """
    Endpoint API per ottenere suggerimenti di ottimizzazione della flotta.

    Restituisce un'analisi della domanda prevista per le prossime 'hours_ahead'
    e suggerisce azioni (es. "sposta 3 mezzi") per bilanciare la domanda
    e l'offerta nei vari parcheggi.
    """
    if not predictor:
        raise HTTPException(status_code=500, detail="Predictor non inizializzato")

    try:
        return await predictor.get_optimization_suggestions(hours_ahead=6)
    except Exception as e:
        logging.error(f"Errore generazione suggerimenti: {e}")
        raise HTTPException(status_code=500, detail=f"Errore generazione suggerimenti: {str(e)}")