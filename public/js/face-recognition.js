/**
 * Classe FaceRecognition
 * 
 * Gestisce l'interazione con la webcam e le chiamate API per il riconoscimento facciale.
 * Fornisce metodi per avviare la camera, catturare foto, registrare un nuovo volto
 * e verificare un volto esistente.
 */
class FaceRecognition {
	/**
	 * Inizializza l'istanza con gli ID degli elementi DOM necessari.
	 * @param {string} videoId - ID dell'elemento <video>
	 * @param {string} canvasId - ID dell'elemento <canvas> per catturare il frame
	 * @param {string} instructionsId - ID opzionale del contenitore istruzioni da nascondere
	 */
	constructor(videoId, canvasId, instructionsId = null) {
		this.video = document.getElementById(videoId);
		this.canvas = document.getElementById(canvasId);
		this.context = this.canvas.getContext('2d');
		this.stream = null;
		this.instructionsId = instructionsId;
	}
	
	/**
	 * Richiede l'accesso alla webcam e avvia lo stream video.
	 * @returns {Promise<boolean>} True se l'avvio ha successo
	 */
	async startCamera() {
		try {
			// Richiede accesso alla webcam con risoluzione specifica
			this.stream = await navigator.mediaDevices.getUserMedia({
				video: { width: 400, height: 300 }
			});
			this.video.srcObject = this.stream;
			this.video.classList.remove('d-none');
			
			// Nasconde le istruzioni se presenti
			if (this.instructionsId) {
				document.getElementById(this.instructionsId).classList.add('d-none');
			}
			
			return true;
		} catch (error) {
			console.error('Errore accesso camera:', error);
			throw new Error('Impossibile accedere alla camera. Controlla i permessi.');
		}
	}
	
	/**
	 * Cattura il frame corrente dal video e lo disegna sul canvas.
	 * @returns {Promise<Blob>} Blob dell'immagine JPEG catturata
	 */
	capturePhoto() {
		// Disegna il frame video sul canvas
		this.context.drawImage(this.video, 0, 0, 400, 300);
		this.canvas.classList.remove('d-none');
		this.video.classList.add('d-none'); // Nasconde il video live
		
		// Converte il canvas in un Blob (file immagine)
		return new Promise((resolve) => {
			this.canvas.toBlob(resolve, 'image/jpeg', 0.8);
		});
	}
	
	/**
	 * Invia l'immagine catturata al server per la registrazione del volto.
	 * @returns {Promise<Object>} Risultato della registrazione
	 */
	async registerFace() {
		const blob = await this.capturePhoto();
		console.log('Blob size:', blob.size);
		
		const formData = new FormData();
		formData.append('image', blob, 'face.jpg');
		
		// Chiamata API al backend Node.js (che farà da proxy verso il servizio Python)
		const response = await fetch('/api/face-recognition/register', {
			method: 'POST',
			body: formData
		});
		
		const result = await response.json();
		
		if (!response.ok) {
			throw new Error(result.detail || 'Errore nella registrazione');
		}
		
		return result;
	}
	
	/**
	 * Invia l'immagine catturata al server per la verifica dell'identità.
	 * @returns {Promise<Object>} Risultato della verifica
	 */
	async verifyFace() {
		const blob = await this.capturePhoto();
		
		const formData = new FormData();
		formData.append('image', blob, 'verify_face.jpg');
		
		const response = await fetch('/api/face-recognition/verify', {
			method: 'POST',
			body: formData
		});
		
		const result = await response.json();
		
		if (!response.ok) {
			throw new Error(result.detail || 'Errore nella verifica');
		}
		
		return result;
	}
	
	/**
	 * Permette di riprovare la cattura nascondendo il canvas e riattivando il video.
	 */
	retryCapture() {
		this.canvas.classList.add('d-none');
		this.video.classList.remove('d-none');
	}
	
	/**
	 * Ferma lo stream della webcam e rilascia le risorse.
	 */
	stopCamera() {
		if (this.stream) {
			this.stream.getTracks().forEach(track => track.stop());
		}
		this.video.srcObject = null;
	}
	
	/**
	 * Resetta completamente l'interfaccia e ferma la camera.
	 * Ripristina lo stato iniziale dei pulsanti e delle istruzioni.
	 */
	reset() {
		this.stopCamera();
		
		this.video.classList.add('d-none');
		this.canvas.classList.add('d-none');
		
		// Pulisce il canvas
		const context = this.canvas.getContext('2d');
		context.clearRect(0, 0, this.canvas.width, this.canvas.height);
		
		// Mostra di nuovo le istruzioni
		if (this.instructionsId) {
			document.getElementById(this.instructionsId).classList.remove('d-none');
		}
		
		// Ripristina visibilità pulsanti
		const startBtn = document.getElementById('startFaceVerification');
		const captureBtn = document.getElementById('captureFace');
		const retryBtn = document.getElementById('retryFace');
		
		if (startBtn) startBtn.classList.remove('d-none');
		if (captureBtn) captureBtn.classList.add('d-none');
		if (retryBtn) retryBtn.classList.add('d-none');
	}
}
