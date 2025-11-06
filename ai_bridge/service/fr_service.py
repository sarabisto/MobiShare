from fastapi import APIRouter, UploadFile, File, HTTPException, Header
from .FR.fr_recognizer import FaceRecognizer

router = APIRouter(tags=["Face recognition"], prefix="/face_recognition")

db = None
recognizer = None

@router.on_event("startup")
async def startup_event():
    global recognizer
    if db:
        recognizer = FaceRecognizer(db)


@router.post("/register")
async def register_face(username: str = Header(), image: UploadFile = File(...)) -> dict:
    if not recognizer:
        raise HTTPException(status_code=500, detail="FaceRecognizer non inizializzato")

    success = await recognizer.save_encoding(username, image)
    if success:
        return {"message": "Face encoding saved successfully", "status": "success"}
    else:
        raise HTTPException(status_code=400, detail="Failed to save face encoding. Please ensure the image contains exactly one face.")


@router.post("/verify")
async def verify_face(username: str = Header(), image: UploadFile = File(...)) -> dict:
    if not recognizer:
        raise HTTPException(status_code=500, detail="FaceRecognizer non inizializzato")

    result = await recognizer.verify_face(username, image)
    if result is True:
        return {"message": "Face recognized", "status": "success", "verified": True}
    elif result is False:
        return {"message": "Face not recognized", "status": "success", "verified": False}
    else:
        raise HTTPException(status_code=400, detail="Please ensure the image contains exactly one face.")
