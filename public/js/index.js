'use strict';

/**
 * Script principale per la gestione della ricarica e calcolo tariffe
 * 
 * Questo script gestisce la logica dinamica nella pagina principale (o dashboard utente),
 * in particolare per il calcolo dell'importo di ricarica necessario in base al tipo di mezzo
 * selezionato e al saldo attuale dell'utente.
 */

document.addEventListener('DOMContentLoaded', function() {
	// Recupera il div contenente i dati delle tariffe (passati dal server come attributo data)
	const tariffeDiv = document.getElementById('tariffe-mezzi');
	if (!tariffeDiv) return;

	// Parsing dei dati JSON delle tariffe
	const tariffe = JSON.parse(tariffeDiv.getAttribute('data-parcheggi'));
	
	// Elementi del DOM per l'interazione utente
	const select = document.getElementById('tipoMezzo'); // Dropdown selezione tipo mezzo
	const totaleDiv = document.getElementById('totale-ricarica'); // Div per mostrare il riepilogo
	const btnRicarica = document.getElementById('btnRicarica'); // Pulsante per avviare il pagamento
	const saldoInput = document.getElementById('saldoUtente'); // Input nascosto col saldo attuale
	const saldo = saldoInput ? parseFloat(saldoInput.value) : 0;
	
	if (select && btnRicarica) {
		let importoRicarica = 0;
		btnRicarica.disabled = true; // Disabilitato finché non si seleziona un mezzo
		
		// Event listener per il cambio selezione mezzo
		select.addEventListener('change', function() {
			const mezzoSelezionato = select.value;
			const tariffa = tariffe.find(t => t.mezzo === mezzoSelezionato);
			
			if (tariffa) {
				// Calcolo preventivo: Costo fisso sblocco + 30 minuti di utilizzo stimato
				const costo30Minuti = tariffa.costoFisso + (tariffa.costoMinuto * 30);
				
				// L'importo totale deve coprire il costo stimato PIÙ eventuale saldo negativo pregresso
				importoRicarica = costo30Minuti + Math.abs(saldo);
				
				// Aggiorna l'interfaccia con il dettaglio dei costi
				totaleDiv.innerHTML = `
                    <div class="alert alert-info">
                        <strong>Dettaglio ricarica:</strong><br>
                        - 30 minuti di utilizzo (${tariffa.costoFisso}€ fisso + ${(tariffa.costoMinuto * 30).toFixed(2)}€ variabile): ${costo30Minuti.toFixed(2)} €<br>
                        - Copertura saldo negativo: ${Math.abs(saldo).toFixed(2)} €<br>
                        <strong>Totale da ricaricare: ${importoRicarica.toFixed(2)} €</strong>
                    </div>
                `;
				
				// Abilita il pulsante di ricarica
				btnRicarica.disabled = false;
				btnRicarica.classList.remove('btn-secondary');
				btnRicarica.classList.add('btn-success');
				
			} else {
				// Gestione caso tariffa non trovata
				totaleDiv.innerHTML = '<div class="alert alert-warning">Tariffa non disponibile per questo mezzo.</div>';
				btnRicarica.disabled = true;
				btnRicarica.classList.remove('btn-success');
				btnRicarica.classList.add('btn-secondary');
			}
		});
		
		// Gestione click sul pulsante di ricarica
		btnRicarica.addEventListener('click', function() {
			if (importoRicarica > 0) {
				// Invoca il gestore dei pagamenti Stripe (definito globalmente)
				if (window.stripePaymentManager) {
					window.stripePaymentManager.initializePayment(
						importoRicarica,
						1000, // Timeout o parametro opzionale
						importoRicarica,
						'Ricarica necessaria per coprire il saldo negativo e 30 minuti di utilizzo'
					);
				}
			}
		});
	}
});
