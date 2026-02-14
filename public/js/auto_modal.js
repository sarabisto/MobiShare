/**
 * Gestione Modali Automatici e Timer Corsa
 * 
 * Questo script gestisce l'apertura automatica dei modali (popup) quando la pagina viene caricata,
 * basandosi su variabili globali impostate dal server (es. window.modalCorsaAttiva).
 * Gestisce anche il timer in tempo reale per la corsa attiva e la logica del form di segnalazione danni.
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Gestione Modal "Corsa in Corso"
  // Se il server segnala che c'è una corsa attiva, apre il modal corrispondente
  if (window.modalCorsaAttiva === 'true') {
    const modal = new bootstrap.Modal(document.getElementById('modalTerminaCorsa'));
    modal.show();

    // Gestione del Timer della corsa
    const durataSpan = document.getElementById('durata-corsa');
    if (durataSpan) {
      let seconds = 0; // Il timer parte sempre da 0 per questa sessione di visualizzazione
      
      function updateTimer() {
        const min = String(Math.floor(seconds / 60)).padStart(2, '0');
        const sec = String(seconds % 60).padStart(2, '0');
        durataSpan.textContent = `${min}:${sec}`;
        seconds++;
      }

      // Avvia il timer e lo aggiorna ogni secondo
      updateTimer();
      setInterval(updateTimer, 1000);
      
      // Intercetta l'invio del form per terminare la corsa
      const form = document.querySelector('form[action="/termina-corsa"]');
      if (form) {
        form.addEventListener('submit', () => {
          // Calcola la durata totale in minuti (arrotondata per eccesso)
          const durata = durataSpan.textContent;
          const [min, sec] = durata.split(':').map(n => parseInt(n));
          const durataTotale = Math.ceil((min * 60 + sec) / 60); 
          
          // Inserisce la durata calcolata in un campo nascosto per inviarla al server
          const hiddenInput = document.getElementById('durataClient');
          if (hiddenInput) hiddenInput.value = durataTotale;
        });
      }
    }
  }

  // 2. Gestione Modal "Riepilogo Corsa"
  // Se la corsa è appena terminata, mostra il riepilogo (costo, durata, ecc.)
  if (typeof modalRiepilogo !== 'undefined' && modalRiepilogo === "true") {
      var riepilogoModal = new bootstrap.Modal(document.getElementById('modalRiepilogo'));
      riepilogoModal.show();
  }
});

// 3. Gestione Form Segnalazione Danni
// Mostra/Nasconde il campo di testo "Altro" se la checkbox corrispondente viene selezionata
document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.getElementById('dannoAltroToggle');
  const input = document.getElementById('dannoAltroInput');
  if (toggle && input) {
    toggle.addEventListener('change', () => {
      input.style.display = toggle.checked ? 'block' : 'none';
    });
  }
});
