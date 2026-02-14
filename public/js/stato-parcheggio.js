/**
 * Gestione Dinamica Selezione Parcheggio e Mezzi
 * 
 * Questo script gestisce l'interazione tra due menu a tendina (select):
 * 1. Selezione del parcheggio di partenza.
 * 2. Selezione del mezzo disponibile in quel parcheggio.
 * 
 * Quando l'utente seleziona un parcheggio, la lista dei mezzi viene aggiornata automaticamente
 * mostrando solo i veicoli presenti in quella specifica locazione.
 */

document.addEventListener('DOMContentLoaded', function () {
    // Recupera i riferimenti agli elementi del DOM
    const parcheggiDiv = document.getElementById('parcheggi-data'); // Elemento nascosto contenente i dati JSON
    const parcheggioPartenza = document.getElementById('parcheggio_partenza'); // Select parcheggi
    const mezzoSelect = document.getElementById('mezzo_id'); // Select mezzi (inizialmente disabilitato o vuoto)

    // Parsing dei dati dei parcheggi passati dal server
    const parcheggi = JSON.parse(parcheggiDiv.getAttribute('data-parcheggi'));

    if (parcheggioPartenza && mezzoSelect) {
        // Event listener per il cambio selezione parcheggio
        parcheggioPartenza.addEventListener('change', function () {
            const selectedId = this.value;
            console.log('Selected parcheggio ID:', selectedId);
            
            // Reset del menu dei mezzi
            mezzoSelect.innerHTML = '';
            mezzoSelect.disabled = true;

            // Se nessun parcheggio è selezionato, mostra messaggio di default
            if (!selectedId) {
                mezzoSelect.innerHTML = '<option value="">Seleziona un parcheggio</option>';
                return;
            }

            // Trova il parcheggio selezionato nell'array dei dati
            const parcheggio = parcheggi.find(p => String(p.id) === String(selectedId));
            console.log('Selected parcheggio:', parcheggio);
            
            // Se il parcheggio esiste e ha mezzi disponibili, popola la select dei mezzi
            if (parcheggio && parcheggio.mezzi && parcheggio.mezzi.length > 0) {
                mezzoSelect.disabled = false;
                mezzoSelect.innerHTML = '<option value="">Seleziona...</option>';
                
                // Aggiunge un'opzione per ogni mezzo disponibile
                parcheggio.mezzi.forEach(mezzo => {
                    mezzoSelect.innerHTML += `<option value="${mezzo.id}">${mezzo.tipo} #${mezzo.id}</option>`;
                });
            } else {
                // Se non ci sono mezzi, mostra un messaggio informativo
                mezzoSelect.innerHTML = '<option value="">Nessun mezzo disponibile</option>';
            }
        });
    }
});
