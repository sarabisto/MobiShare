'''from fastapi import APIRouter, UploadFile, File, HTTPException, Header
import face_recognition as fr
import numpy as np
import os
import tempfile
from firebase_admin import firestore

router = APIRouter(tags=["Face recognition"], prefix="/face_recognition")

db = None

async def face_encode(username: str, image: UploadFile):
    if db is None:
        raise HTTPException(status_code=500, detail="Firestore non inizializzato")

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix='.jpg') as temp_file:
            img_content = await image.read()
            temp_file.write(img_content)
            temp_file_path = temp_file.name

        image_num = fr.load_image_file(temp_file_path)
        encodings = fr.face_encodings(image_num)

        if len(encodings) == 1:
            encoding = encodings[0].tolist()
            face_data = {
                'username': username,
                'encoding': encoding,
                'created_at': firestore.SERVER_TIMESTAMP,
                'image_size': len(img_content)
            }
            db.collection('face_encodings').document().set(face_data)
            return True
        else:
            return False

    except Exception as e:
        print(f"Error saving encoding: {e}")
        return False
    finally:
        if 'temp_file_path' in locals() and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)


async def face_recognition(image: UploadFile, username: str):
    if db is None:
        raise HTTPException(status_code=500, detail="Firestore non inizializzato")

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix='.jpg') as temp_file:
            img_content = await image.read()
            temp_file.write(img_content)
            temp_file_path = temp_file.name

        image_num = fr.load_image_file(temp_file_path)
        encodings = fr.face_encodings(image_num)

        if len(encodings) != 1:
            return None

        target_encoding = encodings[0]

        docs = db.collection('face_encodings').where('username', '==', username).stream()

        user_encodings = []
        for doc in docs:
            stored_data = doc.to_dict()
            user_encodings.append(np.array(stored_data['encoding'], dtype=np.float64))

        if not user_encodings:
            return False
        results = fr.compare_faces(user_encodings, target_encoding, tolerance=0.5)

        print(f"User {username} has {len(user_encodings)} registered encodings")
        print(f"Face recognition results: {results}")
        return any(results)

    except Exception as e:
        print(f"Error in face recognition: {e}")
        return False
    finally:
        if 'temp_file_path' in locals() and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)


@router.post("/register")
async def register_face(username: str = Header(), image: UploadFile = File(...)) -> dict:
    result = await face_encode(username, image)
    if result:
        return {"message": "Face encoding saved successfully", "status": "success"}
    else:
        raise HTTPException(status_code=400, detail="Failed to save face encoding. Please ensure the image contains exactly one face.")


@router.post("/verify")
async def verify(username: str = Header(), image: UploadFile = File(...)) -> dict:
    result = await face_recognition(image, username)
    if result:
        return {"message": "Face recognized", "status": "success", "verified": True}
    elif result is False:
        return {"message": "Face not recognized", "status": "success", "verified": False}
    else:
        raise HTTPException(status_code=400, detail="Please ensure the image contains exactly one face.")
'''