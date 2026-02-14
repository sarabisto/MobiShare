/**
 * Gestione Reset Password
 * 
 * Questo script gestisce la funzionalità di recupero password tramite Firebase Authentication.
 * Permette all'utente di inserire la propria email e ricevere un link per reimpostare la password.
 */

// Importazione delle funzionalità di Firebase Auth
import { auth } from './firebase-config.js';
import { sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

document.addEventListener('DOMContentLoaded', () => {
    // Riferimenti agli elementi del DOM
    const resetForm = document.getElementById('reset-form');
    const resetEmailInput = document.getElementById('email');
    const alertSuccess = document.getElementById('reset-success'); // Alert per messaggi di successo
    const alertError = document.getElementById('reset-error');     // Alert per messaggi di errore

    // Nasconde gli alert iniziali
    if (alertSuccess) alertSuccess.classList.add('d-none');
    if (alertError) alertError.classList.add('d-none');

    // Gestione invio del form di reset
    resetForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        // Pulisce eventuali messaggi precedenti
        if (alertSuccess) alertSuccess.classList.add('d-none');
        if (alertError) alertError.classList.add('d-none');

        const email = resetEmailInput.value.trim();
        if (!email) {
            showError("Inserisci l'indirizzo email");
            return;
        }

        try {
            // Invia l'email di reset password tramite Firebase
            await sendPasswordResetEmail(auth, email);
            
            // Mostra messaggio di successo
            showSuccess('Email inviata! Controlla la tua casella di posta.');
            resetForm.reset();
        } catch (error) {
            console.error('Error sending password reset email:', error);
            
            // Gestione errori specifici di Firebase Auth
            let errorMessage = '';
            switch (error.code) {
                case 'auth/invalid-email':
                    errorMessage = 'Indirizzo email non valido.';
                    break;
                case 'auth/user-not-found':
                    // Per sicurezza, non riveliamo se l'email esiste o meno
                    // Mostriamo lo stesso messaggio di successo generico
                    showSuccess('Se questa email è registrata, riceverai un link per reimpostare la password.');
                    resetForm.reset();
                    return;
                default:
                    errorMessage = 'Si è verificato un errore. Riprova più tardi.';
            }
            
            showError(errorMessage);
        }
    });

    /**
     * Mostra un messaggio di errore nell'alert dedicato.
     * @param {string} message - Il messaggio da visualizzare
     */
    function showError(message) {
        if (alertError) {
            alertError.textContent = message;
            alertError.classList.remove('d-none');
        }
    }

    /**
     * Mostra un messaggio di successo nell'alert dedicato.
     * @param {string} message - Il messaggio da visualizzare
     */
    function showSuccess(message) {
        if (alertSuccess) {
            alertSuccess.textContent = message;
            alertSuccess.classList.remove('d-none');
        }
    }
});
