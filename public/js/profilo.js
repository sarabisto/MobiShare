/**
 * Gestione Pagina Profilo Utente
 * 
 * Questo script gestisce le interazioni nella pagina del profilo utente,
 * inclusa la validazione del form di modifica password e la gestione
 * della cancellazione dei dati biometrici (volto) previa verifica della password.
 */

document.addEventListener('DOMContentLoaded', function () {
	const form = document.getElementById('formModificaProfilo');
	const password = document.getElementById('password');
	const confirmPassword = document.getElementById('confirmPassword');
	
	// Validazione lato client del form di modifica profilo
	form.addEventListener('submit', function (e) {
		// Controllo lunghezza minima password (se inserita)
		if (password.value && password.value.length < 8) {
			e.preventDefault();
			alert('La password deve contenere almeno 8 caratteri');
			return false;
		}
		
		// Controllo corrispondenza password e conferma
		if (password.value !== confirmPassword.value) {
			e.preventDefault();
			alert('Le password non coincidono');
			return false;
		}
	});
	
	// Mostra un messaggio di successo se presente nell'URL (dopo redirect dal server)
	const urlParams = new URLSearchParams(window.location.search);
	if (urlParams.has('success')) {
		alert('Profilo aggiornato con successo!');
	}
	
	// Gestione click sul pulsante "Elimina Volto"
	// Apre un modale per richiedere la password di conferma
	document.querySelector('.delete-face-btn')?.addEventListener('click', () => {
		const modal = new bootstrap.Modal(document.getElementById('passwordVerificationModal'));
		modal.show();
	});
});

/**
 * Verifica la password dell'utente e, se corretta, elimina i dati del volto registrato.
 * Questa funzione viene chiamata dal modale di conferma eliminazione.
 */
async function verifyAndDeleteFace() {
	const passwordInput = document.getElementById('password');
	const passwordError = document.getElementById('passwordError');
	const password = passwordInput.value.trim();
	
	// Reset messaggi di errore
	passwordError.classList.add('d-none');
	passwordError.textContent = '';
	
	if (!password) {
		passwordError.textContent = 'Inserisci la password.';
		passwordError.classList.remove('d-none');
		return;
	}
	
	try {
		// 1. Verifica la password tramite API
		const verifyResponse = await fetch('/api/verify-password', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password })
		});
		
		const verifyData = await verifyResponse.json();
		
		if (!verifyResponse.ok || !verifyData.success) {
			passwordError.textContent = verifyData.error || 'Password errata.';
			passwordError.classList.remove('d-none');
			return;
		}
		
		// 2. Se la password è corretta, procede con l'eliminazione del volto
		const deleteResponse = await fetch('/api/face-recognition/delete', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' }
		});
		
		const deleteData = await deleteResponse.json();
		
		if (deleteResponse.ok && deleteData.success) {
			// Chiude il modale e ricarica la pagina per aggiornare lo stato
			const modal = bootstrap.Modal.getInstance(document.getElementById('passwordVerificationModal'));
			modal.hide();
			setTimeout(() => location.reload(), 1000);
		} else {
			passwordError.textContent = deleteData.error || 'Errore durante l\'eliminazione.';
			passwordError.classList.remove('d-none');
		}
		
	} catch (error) {
		console.error('Errore durante la verifica/eliminazione:', error);
		passwordError.textContent = 'Errore di connessione.';
		passwordError.classList.remove('d-none');
	}
}
