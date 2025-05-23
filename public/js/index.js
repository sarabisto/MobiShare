'use strict';
document.addEventListener('DOMContentLoaded', function() {
    // Recupera le tariffe dal div nascosto
    const tariffeDiv = document.getElementById('tariffe-mezzi');
    const tariffe = JSON.parse(tariffeDiv.getAttribute('data-parcheggi'));
    const select = document.getElementById('tipoMezzo');
    const totaleDiv = document.getElementById('totale-ricarica');
    const inputImporto = document.getElementById('importoRicarica');


    if (select) {
        console.log('selezione:', select);
        select.addEventListener('change', function() {
            const mezzoSelezionato = select.value;
            const tariffa = tariffe.find(t => t.mezzo === mezzoSelezionato);
            console.log('tariffa:', tariffa);
            if (tariffa) {
                const totale = tariffa.mezzora + tariffa.costoFisso;
                totaleDiv.innerHTML = `Totale da ricaricare per 30 minuti: <strong>${totale.toFixed(2)} €</strong>`;
                if (inputImporto) inputImporto.value = totale.toFixed(2);
            } else {
                totaleDiv.innerHTML = 'Tariffa non disponibile per questo mezzo.';
            }
        });
    }
});