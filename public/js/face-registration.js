/**
 * Gestione Registrazione Volto
 * 
 * Questo script gestisce la logica specifica per la registrazione di un nuovo volto utente.
 * Utilizza la classe FaceRecognition (definita in face-recognition.js) per le operazioni di basso livello
 * e gestisce l'interfaccia utente del modale di registrazione.
 */

class FaceRegistration {
	constructor() {
		// Inizializza l'helper FaceRecognition con gli ID degli elementi nel modale di registrazione
		this.faceRecognition = new FaceRecognition('video', 'canvas', 'instructions');
	}
	
	/**
	 * Avvia la fotocamera e aggiorna l'interfaccia utente.
	 * Nasconde le istruzioni e mostra il pulsante di scatto.
	 */
	async startCamera() {
		try {
			await this.faceRecognition.startCamera();
			document.getElementById('instructions').classList.add('d-none');
			document.getElementById('startCamera').classList.add('d-none');
			document.getElementById('capture').classList.remove('d-none');
		} catch (error) {
			console.error('Errore accesso camera:', error);
			alert(error.message);
		}
	}
	
	/**
	 * Cattura la foto e tenta la registrazione del volto.
	 * Se ha successo, ricarica la pagina per aggiornare lo stato utente.
	 * In caso di errore, mostra un alert e permette di riprovare.
	 */
	async capturePhoto() {
		try {
			await this.faceRecognition.registerFace();
			// Ricarica la pagina per mostrare lo stato aggiornato (es. "Volto registrato")
			location.reload();
		} catch (error) {
			console.error('Errore registrazione:', error);
			alert('Errore: ' + error.message);
			this.retryCapture();
		}
	}
	
	/**
	 * Ripristina l'interfaccia per permettere un nuovo tentativo di scatto.
	 */
	retryCapture() {
		this.faceRecognition.retryCapture();
		document.getElementById('capture').classList.remove('d-none');
		document.getElementById('retry').classList.add('d-none');
	}
	
	/**
	 * Ferma la fotocamera (usato quando si chiude il modale).
	 */
	stopCamera() {
		this.faceRecognition.stopCamera();
	}
}

// Istanzia la classe di gestione
const faceReg = new FaceRegistration();

// Event Listeners per i pulsanti del modale

// Avvio camera
document.getElementById('startCamera').addEventListener('click', () => {
	faceReg.startCamera();
});

// Scatto foto
document.getElementById('capture').addEventListener('click', () => {
	faceReg.capturePhoto();
});

// Riprova scatto
document.getElementById('retry').addEventListener('click', () => {
	faceReg.retryCapture();
});

// Gestione chiusura modale: pulizia risorse e reset interfaccia
document.getElementById('faceRegistrationModal').addEventListener('hidden.bs.modal', () => {
	faceReg.stopCamera();
	faceReg.retryCapture();
	// Ripristina stato iniziale per la prossima apertura
	document.getElementById('instructions').classList.remove('d-none');
	document.getElementById('startCamera').classList.remove('d-none');
});
