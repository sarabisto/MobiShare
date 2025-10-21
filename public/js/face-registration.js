class FaceRegistration {
	constructor() {
		this.faceRecognition = new FaceRecognition('video', 'canvas', 'instructions');
	}
	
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
	
	async capturePhoto() {
		try {
			const result = await this.faceRecognition.registerFace();
			alert('Volto registrato con successo!');
			location.reload();
		} catch (error) {
			console.error('Errore registrazione:', error);
			alert('Errore: ' + error.message);
			this.retryCapture();
		}
	}
	
	async deleteRegistration() {
		if (!confirm('Sei sicuro di voler eliminare la registrazione del volto?')) {
			return;
		}
		
		try {
			const response = await fetch('/api/face-recognition/delete', {
				method: 'DELETE'
			});
			
			const result = await response.json();
			
			if (response.ok) {
				alert('Registrazione eliminata con successo!');
				location.reload();
			} else {
				throw new Error(result.error || 'Errore nell\'eliminazione');
			}
		} catch (error) {
			console.error('Errore eliminazione:', error);
			alert('Errore nell\'eliminazione della registrazione: ' + error.message);
		}
	}
	
	retryCapture() {
		this.faceRecognition.retryCapture();
		document.getElementById('capture').classList.remove('d-none');
		document.getElementById('retry').classList.add('d-none');
	}
	
	stopCamera() {
		this.faceRecognition.stopCamera();
	}
}

const faceReg = new FaceRegistration();

document.getElementById('startCamera').addEventListener('click', () => {
	faceReg.startCamera();
});

document.getElementById('capture').addEventListener('click', () => {
	faceReg.capturePhoto();
});

document.getElementById('retry').addEventListener('click', () => {
	faceReg.retryCapture();
});

document.getElementById('faceRegistrationModal').addEventListener('hidden.bs.modal', () => {
	faceReg.stopCamera();
	faceReg.retryCapture();
	document.getElementById('instructions').classList.remove('d-none');
	document.getElementById('startCamera').classList.remove('d-none');
});

function deleteFaceRegistration() {
	faceReg.deleteRegistration();
}