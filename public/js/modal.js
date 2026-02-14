/**
 * Gestione Modale Informativo Veicoli
 * 
 * Questo script gestisce l'aggiornamento dinamico del contenuto di un modale Bootstrap
 * quando l'utente clicca su una card (es. card di un veicolo o di un servizio).
 * Permette di usare un unico modale HTML per mostrare dettagli diversi.
 */

document.addEventListener('DOMContentLoaded', () => {
    // Riferimenti agli elementi interni del modale
    const title = document.getElementById('vehicleModalLabel'); // Titolo del modale
    const body = document.getElementById('vehicleModalBody');   // Corpo del testo
    const button = document.getElementById('vehicleModalBtn');  // Pulsante azione (opzionale)
  
    // Seleziona tutte le card che attivano un modale
    document.querySelectorAll('.card[data-bs-toggle="modal"]').forEach(card => {
      card.addEventListener('click', () => {
        // Al click, recupera i dati dagli attributi 'data-*' della card cliccata
        // e aggiorna il contenuto del modale prima che venga mostrato
        title.textContent = card.getAttribute('data-title');
        body.textContent = card.getAttribute('data-description');
      });
    });
  });
