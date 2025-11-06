import os
import asyncio
import aiohttp
import logging
from fastapi import FastAPI
from dotenv import load_dotenv
import firebase_admin
from firebase_admin import credentials, firestore

# ======================
# Configurazione
# ======================
load_dotenv()
logger = logging.getLogger("uvicorn.error")

app = FastAPI(
    title="MobiShare AI",
    summary="AI services for MobiShare core",
    version="1.0.0"
)

# ======================
# Funzione di ping
# ======================
async def ping_services():
    results = {}

    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=5)) as session:
        try:
            async with session.get("http://localhost:3000/") as response:
                results["mobishare_server"] = response.status == 200
        except Exception:
            results["mobishare_server"] = False

    return results

# ======================
# Startup event
# ======================
# In app.py, modifica la sezione startup:
@app.on_event("startup")
async def startup():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    cred_path = os.path.join(base_dir, "..", "serviceAccountKey.json")

    if not os.path.exists(cred_path):
        logger.error(f"Firebase credential file not found at {cred_path}")
        raise FileNotFoundError(f"Credential file not found at {cred_path}")

    try:
        if not firebase_admin._apps:
            cred = credentials.Certificate(cred_path)
            firebase_admin.initialize_app(cred)

        app.firestore_db = firestore.client()

        from service import fr_service, agent_service
        fr_service.db = app.firestore_db
        agent_service.db = app.firestore_db

        logger.info("Firebase connected successfully")
    except Exception as e:
        logger.error(f"Firebase connection failed: {e}")
        raise

# ======================
# Shutdown event
# ======================
@app.on_event("shutdown")
async def shutdown():
    try:
        firebase_admin.delete_app(firebase_admin.get_app())
        logger.info("Firebase disconnected")
    except Exception:
        pass

# ======================
# Router inclusion (commented)
# ======================
from service import fr_service, agent_service

#app.include_router(fr_service.router, prefix="/api/ai-bridge", tags=["face-recognition"])
app.include_router(agent_service.router, prefix="/api/ai-bridge", tags=["ai-chatbot"])

# ======================
# Run app
# ======================
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8100)
