# rf_service.py
from fastapi import APIRouter, HTTPException
from .ML.rf_predictor import DistribuzioneOttimale
import logging

router = APIRouter(tags=["ML Predictions"], prefix="/ml-predictions")

db = None
predictor = None


@router.on_event("startup")
async def startup_event():
    global predictor
    if db:
        predictor = DistribuzioneOttimale(db)
        await predictor.load_model()


@router.post("/train")
async def train_model():
    """Addestra il modello Random Forest con dati reali"""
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
    """Fornisce suggerimenti per la distribuzione ottimale dei mezzi."""
    if not predictor:
        raise HTTPException(status_code=500, detail="Predictor non inizializzato")

    try:
        return await predictor.get_optimization_suggestions(hours_ahead=6)
    except Exception as e:
        logging.error(f"Errore generazione suggerimenti: {e}")
        raise HTTPException(status_code=500, detail=f"Errore generazione suggerimenti: {str(e)}")