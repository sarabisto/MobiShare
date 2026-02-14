/**
 * Gestione Pagamenti Stripe
 * 
 * Questa classe gestisce l'intero flusso di pagamento tramite Stripe Elements.
 * Include:
 * - Inizializzazione e montaggio del form della carta di credito.
 * - Validazione dell'input utente.
 * - Gestione della sicurezza aggiuntiva (verifica password o biometrica prima del pagamento).
 * - Creazione e conferma del PaymentIntent lato server.
 */

class StripePaymentManager {
	/**
	 * Inizializza il gestore dei pagamenti.
	 * @param {string} stripePublishableKey - Chiave pubblica Stripe fornita dal server.
	 */
	constructor(stripePublishableKey) {
		this.stripe = Stripe(stripePublishableKey); // Istanza principale Stripe
		this.card = null;       // Elemento UI per la carta
		this.elements = null;   // Gruppo di elementi Stripe
		this.paymentVerified = false; // Flag per indicare se l'autenticazione utente è avvenuta
		this.cardValid = false;       // Flag validità dati carta
		this.currentAmount = 0;       // Importo della transazione corrente
		this.paymentCallback = null;  // Callback opzionale post-pagamento
		
		this.initializeStripe();
		this.initializeEventListeners();
	}
	
	/**
	 * Configura gli elementi grafici di Stripe (campo carta).
	 */
	initializeStripe() {
		this.elements = this.stripe.elements();
		
		// Stile personalizzato per adattarsi al tema del sito
		const style = {
			base: {
				color: '#32325d',
				fontFamily: '"Inter", sans-serif',
				fontSize: '16px',
				'::placeholder': {
					color: '#aab7c4'
				}
			},
			invalid: {
				color: '#fa755a',
				iconColor: '#fa755a'
			}
		};
		
		this.card = this.elements.create('card', { style });
	}
	
	/**
	 * Imposta i listener per gli eventi del DOM (apertura modali, input, submit).
	 */
	initializeEventListeners() {
		// Monta il form della carta quando il modale si apre
		document.getElementById('stripePaymentModal')?.addEventListener('shown.bs.modal', () => {
			this.mountCardElement();
		});
		
		// Smonta il form e resetta lo stato alla chiusura
		document.getElementById('stripePaymentModal')?.addEventListener('hidden.bs.modal', () => {
			this.unmountCardElement();
			this.resetPaymentForm();
		});
		
		// Aggiorna la visualizzazione dell'importo in tempo reale
		document.getElementById('stripeAmountInput')?.addEventListener('input', (e) => {
			this.updateAmountDisplay(e.target.value);
		});
		
		// Gestione invio form pagamento (primo step)
		document.getElementById('stripePaymentForm')?.addEventListener('submit', (e) => {
			e.preventDefault();
			this.handlePaymentSubmit();
		});
		
		// Reset modale di sicurezza alla chiusura
		document.getElementById('stripeSecurityModal')?.addEventListener('hidden.bs.modal', () => {
			this.resetSecurityModal();
		});
		
		this.initializeSecurityListeners();
	}
	
	/**
	 * Listener specifici per il modale di verifica sicurezza (Password/FaceID).
	 */
	initializeSecurityListeners() {
		// Cambio metodo di verifica (Radio buttons)
		document.querySelectorAll('input[name="verificationMethod"]').forEach(radio => {
			radio.addEventListener('change', (e) => {
				this.handleVerificationMethodChange(e.target.value);
			});
		});
		
		// Pulsante verifica password
		document.getElementById('verifyPasswordBtn')?.addEventListener('click', () => {
			this.verifyPassword();
		});
		
		// Pulsante finale "Procedi con il pagamento" (dopo verifica)
		document.getElementById('proceedPaymentBtn')?.addEventListener('click', () => {
			this.executePaymentAfterVerification();
		});
	}
	
	/**
	 * Inserisce il campo carta nel DOM.
	 */
	mountCardElement() {
		if (this.card && !this.card._element) {
			this.card.mount('#stripeCardElement');
			
			// Ascolta cambiamenti per validazione in tempo reale
			this.card.on('change', (event) => {
				this.handleCardChange(event);
			});
		}
	}
	
	/**
	 * Rimuove il campo carta dal DOM.
	 */
	unmountCardElement() {
		if (this.card && this.card._element) {
			this.card.unmount();
		}
	}
	
	/**
	 * Gestisce la validazione visuale del campo carta.
	 */
	handleCardChange(event) {
		const displayError = document.getElementById('stripeCardErrors');
		
		if (event.error) {
			displayError.textContent = event.error.message;
			this.cardValid = false;
			this.toggleSubmitButton(false);
		} else {
			displayError.textContent = '';
			this.cardValid = event.complete;
			this.toggleSubmitButton(event.complete);
		}
	}
	
	/**
	 * Abilita/Disabilita il pulsante di pagamento in base alla validità del form.
	 */
	toggleSubmitButton(enabled) {
		const submitBtn = document.getElementById('stripeSubmitButton');
		if (!submitBtn) return;
		
		submitBtn.disabled = !enabled;
		if (enabled) {
			submitBtn.classList.remove('btn-secondary');
			submitBtn.classList.add('btn-success');
		} else {
			submitBtn.classList.add('btn-secondary');
			submitBtn.classList.remove('btn-success');
		}
	}
	
	updateAmountDisplay(amount) {
		const display = document.getElementById('stripeAmountDisplay');
		if (display) {
			display.textContent = parseFloat(amount || 0).toFixed(2);
		}
	}
	
	/**
	 * Primo step del pagamento: Validazione importo e creazione metodo di pagamento.
	 * Se tutto ok, apre il modale di sicurezza.
	 */
	async handlePaymentSubmit() {
		if (!this.cardValid) {
			this.showCardError('Completa i dati della carta prima di procedere');
			return;
		}
		
		const amount = parseFloat(document.getElementById('stripeAmountInput').value);
		if (!amount || amount <= 1) {
			this.showCardError('Importo non valido. Deve essere maggiore di 1€');
			return;
		}
		
		this.currentAmount = amount;
		
		// UI Loading state
		const submitBtn = document.getElementById('stripeSubmitButton');
		const btnContent = document.getElementById('stripeButtonContent');
		const btnLoading = document.getElementById('stripeButtonLoading');
		
		if (submitBtn) {
			submitBtn.disabled = true;
			if (btnContent) btnContent.classList.add('d-none');
			if (btnLoading) btnLoading.classList.remove('d-none');
		}
		
		try {
			// Crea il PaymentMethod con Stripe
			const { error, paymentMethod } = await this.stripe.createPaymentMethod({
				type: 'card',
				card: this.card,
			});
			
			if (error) {
				this.showCardError(error.message);
				this.enablePaymentButtons();
				return;
			}
			
			// Se successo, procedi alla verifica di sicurezza
			this.openSecurityModal(amount);
			
			// Ripristina UI
			if (submitBtn) {
				submitBtn.disabled = false;
				if (btnContent) btnContent.classList.remove('d-none');
				if (btnLoading) btnLoading.classList.add('d-none');
			}
			
		} catch (error) {
			console.error('Errore:', error);
			this.showCardError('Errore durante la verifica della carta');
			this.enablePaymentButtons();
		}
	}
	
	openSecurityModal(amount) {
		document.getElementById('securityAmountDisplay').textContent = `€ ${amount.toFixed(2)}`;
		const securityModal = new bootstrap.Modal(document.getElementById('stripeSecurityModal'));
		securityModal.show();
	}
	
	/**
	 * Verifica la password dell'utente tramite API backend.
	 */
	async verifyPassword() {
		const password = document.getElementById('securityPassword').value;
		const verifyBtn = document.getElementById('verifyPasswordBtn');
		
		if (!password) {
			this.showVerificationResult('Inserisci la password', 'danger');
			return;
		}
		
		verifyBtn.disabled = true;
		verifyBtn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status"></span> Verifica in corso...';
		
		try {
			const response = await fetch('/api/verify-password', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ password })
			});
			
			const result = await response.json();
			
			if (result.success) {
				this.showVerificationResult('Password verificata con successo!', 'success');
				this.enablePaymentProceed();
			} else {
				this.showVerificationResult(result.error || 'Password non valida', 'danger');
			}
		} catch (error) {
			this.showVerificationResult('Errore durante la verifica', 'danger');
		} finally {
			verifyBtn.disabled = false;
			verifyBtn.textContent = 'Verifica Password';
		}
	}
	
	/**
	 * Abilita il pulsante finale di pagamento dopo verifica riuscita.
	 */
	enablePaymentProceed() {
		this.paymentVerified = true;
		const proceedBtn = document.getElementById('proceedPaymentBtn');
		if (proceedBtn) {
			proceedBtn.classList.remove('d-none');
			proceedBtn.disabled = false;
		}
	}
	
	/**
	 * Esegue il pagamento effettivo:
	 * 1. Crea PaymentIntent sul server.
	 * 2. Conferma il pagamento con Stripe.
	 * 3. Notifica il server del successo per aggiornare il saldo.
	 */
	async executePaymentAfterVerification() {
		const submitBtn = document.getElementById('stripeSubmitButton');
		const proceedBtn = document.getElementById('proceedPaymentBtn');
		
		// Disabilita pulsanti durante l'elaborazione
		if (submitBtn) {
			submitBtn.disabled = true;
			submitBtn.classList.add('btn-secondary');
			submitBtn.classList.remove('btn-success');
		}
		
		if (proceedBtn) {
			proceedBtn.disabled = true;
			proceedBtn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status"></span> Elaborazione...';
		}
		
		try {
			// 1. Crea Payment Intent
			const response = await fetch('/create-payment-intent', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ amount: this.currentAmount })
			});
			
			if (!response.ok) throw new Error('Errore nella creazione del pagamento');
			
			const { clientSecret, paymentIntentId } = await response.json();
			
			// 2. Conferma con Stripe
			const { error, paymentIntent } = await this.stripe.confirmCardPayment(clientSecret, {
				payment_method: { card: this.card }
			});
			
			if (error) {
				this.showCardError(error.message);
				this.enablePaymentButtons();
			} else if (paymentIntent.status === 'succeeded') {
				// 3. Conferma finale al server
				await this.confirmPaymentOnServer(this.currentAmount, paymentIntentId);
			}
		} catch (error) {
			console.error('Errore:', error);
			this.showVerificationResult('Errore durante il pagamento. Riprova.', 'danger');
			this.enablePaymentButtons();
		}
	}
	
	enablePaymentButtons() {
		const submitBtn = document.getElementById('stripeSubmitButton');
		const proceedBtn = document.getElementById('proceedPaymentBtn');
		const btnContent = document.getElementById('stripeButtonContent');
		const btnLoading = document.getElementById('stripeButtonLoading');
		
		if (submitBtn) {
			submitBtn.disabled = false;
			submitBtn.classList.remove('btn-secondary');
			submitBtn.classList.add('btn-success');
			
			if (btnContent) btnContent.classList.remove('d-none');
			if (btnLoading) btnLoading.classList.add('d-none');
		}
		
		if (proceedBtn) {
			proceedBtn.disabled = false;
			proceedBtn.textContent = 'Procedi con il Pagamento';
		}
	}
	
	async confirmPaymentOnServer(amount, paymentIntentId) {
		const response = await fetch('/conferma-ricarica-stripe', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ amount, paymentIntentId })
		});
		
		if (response.ok) {
			const result = await response.json();
			this.closeModalsAndRedirect(result.message);
		} else {
			throw new Error('Errore nella conferma del pagamento');
		}
	}
	
	closeModalsAndRedirect(successMessage) {
		const securityModal = bootstrap.Modal.getInstance(document.getElementById('stripeSecurityModal'));
		const paymentModal = bootstrap.Modal.getInstance(document.getElementById('stripePaymentModal'));
		
		if (securityModal) securityModal.hide();
		if (paymentModal) paymentModal.hide();
		
		const url = new URL(window.location.href);
		url.searchParams.set('success', encodeURIComponent(successMessage));
		
		window.location.href = url.toString();
	}
	
	showCardError(message) {
		const errorElement = document.getElementById('stripeCardErrors');
		if (errorElement) errorElement.textContent = message;
	}
	
	showVerificationResult(message, type) {
		const resultDiv = document.getElementById('verificationResult');
		if (resultDiv) {
			resultDiv.className = `alert alert-${type} mt-3`;
			resultDiv.textContent = message;
			resultDiv.classList.remove('d-none');
		}
	}
	
	resetPaymentForm() {
		this.cardValid = false;
		this.toggleSubmitButton(false);
		this.showCardError('');
		
		const submitBtn = document.getElementById('stripeSubmitButton');
		const btnContent = document.getElementById('stripeButtonContent');
		const btnLoading = document.getElementById('stripeButtonLoading');
		
		if (submitBtn) {
			submitBtn.disabled = false;
			if (btnContent) btnContent.classList.remove('d-none');
			if (btnLoading) btnLoading.classList.add('d-none');
			
			this.updateAmountDisplay(this.currentAmount || document.getElementById('stripeAmountInput')?.value);
		}
		
		this.paymentVerified = false;
	}
	
	resetSecurityModal() {
		this.paymentVerified = false;
		
		const proceedBtn = document.getElementById('proceedPaymentBtn');
		if (proceedBtn) {
			proceedBtn.classList.add('d-none');
			proceedBtn.disabled = true;
		}
		
		document.getElementById('verificationResult')?.classList.add('d-none');
		document.getElementById('securityPassword').value = '';
		
		if (window.faceVerifier) {
			window.faceVerifier.reset();
		}
	}
	
	handleVerificationMethodChange(method) {
		document.getElementById('passwordSection')?.classList.toggle('d-none', method !== 'password');
		document.getElementById('faceSection')?.classList.toggle('d-none', method !== 'face');
		this.resetSecurityModal();
	}
	
	/**
	 * Metodo pubblico per inizializzare un pagamento con parametri specifici.
	 * Utile per chiamate da altre parti dell'applicazione (es. dashboard).
	 */
	initializePayment(minAmount = 1, maxAmount = 100, defaultAmount = 5.00, infoMessage = '') {
		const amountInput = document.getElementById('stripeAmountInput');
		const helpText = document.getElementById('amountHelpText');
		const infoAlert = document.getElementById('paymentInfoAlert');
		
		if (amountInput) {
			amountInput.min = minAmount;
			amountInput.max = maxAmount;
			amountInput.value = defaultAmount.toFixed(2);
			if (minAmount === maxAmount) {
				amountInput.readOnly = true;
			} else {
				amountInput.readOnly = false;
			}
			
			this.updateAmountDisplay(defaultAmount);
		}
		
		if (helpText) {
			if (minAmount === maxAmount) {
				helpText.textContent = `Importo fisso: € ${minAmount.toFixed(2)}`;
			} else {
				helpText.textContent = `Importo minimo: € ${minAmount.toFixed(2)} | Massimo: € ${maxAmount.toFixed(2)}`;
			}
		}
		if (infoAlert) {
			if (infoMessage) {
				infoAlert.innerHTML = `<span class="material-icons me-2">info</span>${infoMessage}`;
				infoAlert.classList.remove('d-none');
			} else {
				infoAlert.classList.add('d-none');
			}
		}
	}
}

// Variabile globale per l'istanza del manager
let stripePaymentManager;

/**
 * Funzione globale per inizializzare il sistema di pagamento.
 * Viene chiamata dalla pagina HTML principale passando la chiave pubblica.
 */
function initializeStripePayment(stripePublishableKey) {
	if (!stripePaymentManager) {
		stripePaymentManager = new StripePaymentManager(stripePublishableKey);
	}
	
	window.stripePaymentManager = stripePaymentManager;
	
	return stripePaymentManager;
}

// Pulizia modali Bootstrap residui (fix per problemi di scrolling)
document.addEventListener('hidden.bs.modal', function () {
	const openModals = document.querySelectorAll('.modal.show');
	
	if (openModals.length === 0) {
		document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
		document.body.classList.remove('modal-open');
		document.body.style.overflow = '';
		document.body.style.paddingRight = '';
	}
});
