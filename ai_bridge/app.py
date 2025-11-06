import os
import aiohttp
import logging
from fastapi import FastAPI
from dotenv import load_dotenv
import firebase_admin
from firebase_admin import credentials, firestore
from service import fr_service, agent_service, rf_service
from contextlib import asynccontextmanager

load_dotenv()
logger = logging.getLogger("uvicorn.error")

# Ping per verificare che MobiShare sia online
async def ping_services():
    results = {}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=5)) as session:
        try:
            async with session.get("http://localhost:3000/") as response:
                results["mobishare_server"] = response.status == 200
        except Exception:
            results["mobishare_server"] = False
    return results

@asynccontextmanager
async def lifespan(app: FastAPI):
    ping_result = await ping_services()
    if not ping_result.get("mobishare_server"):
        raise RuntimeError("MobiShare non raggiungibile, avvio annullato.")

    base_dir = os.path.dirname(os.path.abspath(__file__))
    cred_path = os.path.join(base_dir, "..", "serviceAccountKey.json")

    if not os.path.exists(cred_path):
        raise FileNotFoundError("Firebase credential file not found")

    try:
        if not firebase_admin._apps:
            cred = credentials.Certificate(cred_path)
            firebase_admin.initialize_app(cred, {'storageBucket': 'mobishare-c60c9.firebasestorage.app'})

        app.firestore_db = firestore.client()

        from service import fr_service, agent_service, rf_service
        rf_service.db = app.firestore_db
        fr_service.db = app.firestore_db
        agent_service.db = app.firestore_db

        logger.info("Firebase connected")
    except Exception as e:
        logger.error(f"Firebase connection failed: {e}")
        raise

    yield
    ##terminazione
    logger.info("FastApi shutting down...")
    try:
        firebase_admin.delete_app(firebase_admin.get_app())
    except Exception:
        pass


app = FastAPI(
    title="MobiShare AI",
    summary="AI services for MobiShare core",
    version="1.0.0",
    lifespan=lifespan
)

# Router
app.include_router(fr_service.router, prefix="/api/ai-bridge", tags=["face-recognition"])
app.include_router(agent_service.router, prefix="/api/ai-bridge", tags=["ai-chatbot"])
app.include_router(rf_service.router, prefix="/api/ai-bridge", tags=["ml-predictions"])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8100)
