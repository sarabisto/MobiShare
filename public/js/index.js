'use strict';
document.addEventListener('DOMContentLoaded', function() {
	const tariffeDiv = document.getElementById('tariffe-mezzi');
	if (!tariffeDiv) return;

	const tariffe = JSON.parse(tariffeDiv.getAttribute('data-parcheggi'));
	const select = document.getElementById('tipoMezzo');
	const totaleDiv = document.getElementById('totale-ricarica');
	const btnRicarica = document.getElementById('btnRicarica');
	const saldoInput = document.getElementById('saldoUtente');
	const saldo = saldoInput ? parseFloat(saldoInput.value) : 0;
	
	if (select && btnRicarica) {
		let importoRicarica = 0;
		btnRicarica.disabled = true;
		select.addEventListener('change', function() {
			const mezzoSelezionato = select.value;
			const tariffa = tariffe.find(t => t.mezzo === mezzoSelezionato);
			
			if (tariffa) {
				const costo30Minuti = tariffa.costoFisso + (tariffa.costoMinuto * 30);
				importoRicarica = costo30Minuti + Math.abs(saldo);
				
				totaleDiv.innerHTML = `
                    <div class="alert alert-info">
                        <strong>Dettaglio ricarica:</strong><br>
                        - 30 minuti di utilizzo (${tariffa.costoFisso}€ fisso + ${(tariffa.costoMinuto * 30).toFixed(2)}€ variabile): ${costo30Minuti.toFixed(2)} €<br>
                        - Copertura saldo negativo: ${Math.abs(saldo).toFixed(2)} €<br>
                        <strong>Totale da ricaricare: ${importoRicarica.toFixed(2)} €</strong>
                    </div>
                `;
				
				btnRicarica.disabled = false;
				btnRicarica.classList.remove('btn-secondary');
				btnRicarica.classList.add('btn-success');
				
			} else {
				totaleDiv.innerHTML = '<div class="alert alert-warning">Tariffa non disponibile per questo mezzo.</div>';
				btnRicarica.disabled = true;
				btnRicarica.classList.remove('btn-success');
				btnRicarica.classList.add('btn-secondary');
			}
		});
		
		btnRicarica.addEventListener('click', function() {
			if (importoRicarica > 0) {
				if (window.stripePaymentManager) {
					window.stripePaymentManager.initializePayment(
						importoRicarica,
						1000,
						importoRicarica,
						'Ricarica necessaria per coprire il saldo negativo e 30 minuti di utilizzo'
					);
				}
			}
		});
	}
});