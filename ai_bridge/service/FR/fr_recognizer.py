# fr_recognizer.py
"""
Questo modulo contiene la logica per il Riconoscimento Facciale.

Utilizza `face_recognition` per estrarre gli encoding e `cv2` (OpenCV)
per la manipolazione delle immagini (data augmentation).
"""
import face_recognition as fr
import numpy as np
import cv2
import tempfile
import os
from firebase_admin import firestore
import logging

logger = logging.getLogger(__name__)

class FaceRecognizer:
    """
    Gestisce il salvataggio e la verifica degli encoding facciali
    interagendo con Firestore.
    """
    def __init__(self, db):
        """
        Inizializza il riconoscitore.
        Args:
            db: Istanza del client Firestore.
        """
        self.db = db

    async def save_encoding(self, username: str, image):
        """
        Crea e salva più encoding per un singolo volto (data augmentation)
        per rendere il riconoscimento più robusto.
        Args:
            username (str): ID dell'utente a cui associare gli encoding.
            image (UploadFile): L'immagine del volto fornita dall'utente.
        Returns:
            bool: True se almeno un encoding è stato salvato, False altrimenti.
        """
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix='.jpg') as temp_file:
                img_content = await image.read()
                temp_file.write(img_content)
                temp_path = temp_file.name

            img_cv = cv2.imread(temp_path)
            if img_cv is None:
                raise ValueError("Immagine non valida")

            augmented_images = self._augment_image(img_cv)
            total_encodings = []

            for aug_img in augmented_images:
                rgb_img = cv2.cvtColor(aug_img, cv2.COLOR_BGR2RGB)
                encodings = fr.face_encodings(rgb_img)
                if len(encodings) == 1:
                    total_encodings.append(encodings[0].tolist())

            if not total_encodings:
                logger.warning("Nessun volto valido trovato nelle immagini")
                return False

            for encoding in total_encodings:
                face_data = {
                    'username': username,
                    'encoding': encoding,
                    'created_at': firestore.SERVER_TIMESTAMP,
                    'source': 'augmentation'
                }
                self.db.collection('face_encodings').document().set(face_data)

            logger.info(f"Salvati {len(total_encodings)} encoding per {username}")
            return True

        except Exception as e:
            logger.error(f"Errore durante il salvataggio dell'encoding: {e}")
            return False
        finally:
            if 'temp_path' in locals() and os.path.exists(temp_path):
                os.unlink(temp_path)


    async def verify_face(self, username: str, image):
        """
        Verifica se il volto nell'immagine corrisponde agli encoding
        salvati per un dato username.
        Args:
            username (str): L'ID utente da verificare.
            image (UploadFile): L'immagine del volto da confrontare.
        Returns:
            bool or None:
                - True se il volto corrisponde.
                - False se il volto non corrisponde o l'utente non ha encoding.
                - None se l'immagine fornita non contiene esattamente un volto.
        """
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix='.jpg') as temp_file:
                img_content = await image.read()
                temp_file.write(img_content)
                temp_path = temp_file.name

            img_np = fr.load_image_file(temp_path)
            encodings = fr.face_encodings(img_np)

            if len(encodings) != 1:
                logger.warning("L'immagine deve contenere esattamente un volto per la verifica")
                return None

            target_encoding = encodings[0]
            docs = self.db.collection('face_encodings').where('username', '==', username).stream()
            user_encodings = [np.array(doc.to_dict()['encoding'], dtype=np.float64) for doc in docs]

            if not user_encodings:
                logger.warning(f"Nessun encoding trovato per l'utente {username}")
                return False

            results = fr.compare_faces(user_encodings, target_encoding, tolerance=0.5)
            logger.info(f"Risultati riconoscimento utente {username}: {results}")
            return any(results)

        except Exception as e:
            logger.error(f"Errore nel riconoscimento facciale: {e}")
            return False
        finally:
            if 'temp_path' in locals() and os.path.exists(temp_path):
                os.unlink(temp_path)


    def _augment_image(self, image):
        """
        Applica semplici trasformazioni (data augmentation) a un'immagine
        per creare più campioni di training per il riconoscimento facciale.
        Args:
            image (numpy.ndarray): L'immagine letta da OpenCV (BGR).
        Returns:
            list: Una lista di immagini inclusa l'originale.
        """
        augmented = [image]

        #Mirror orizzontale (per eventuali ftocamera che fanno il mirror)
        flipped = cv2.flip(image, 1)
        augmented.append(flipped)

        # Rotazioni piccole (inclinazione della testa)
        (h, w) = image.shape[:2]
        center = (w // 2, h // 2)
        for angle in [-10, 10]:
            M = cv2.getRotationMatrix2D(center, angle, 1.0)
            rotated = cv2.warpAffine(image, M, (w, h))
            augmented.append(rotated)

        #grigi (per i cambi di luce)
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        gray_3ch = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)
        augmented.append(gray_3ch)

        return augmented