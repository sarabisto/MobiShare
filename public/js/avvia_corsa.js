"use strict";

/**
 * Script per la pagina "Avvia Corsa"
 * 
 * Gestisce l'interfaccia utente per la selezione di un veicolo da prenotare.
 * Include il filtraggio dei veicoli in base al parcheggio selezionato e la validazione
 * del form prima dell'invio.
 */

document.addEventListener('DOMContentLoaded', () => {
	// Riferimenti agli elementi del DOM
	const select = document.getElementById('parcheggio'); // Dropdown selezione parcheggio
	const mezziCards = document.querySelectorAll('.mezzo-card'); // Card dei singoli veicoli
	const noMezziText = document.getElementById('no-mezzi'); // Messaggio "Nessun mezzo disponibile"
	const form = document.querySelector('form'); // Form di prenotazione
	const erroreBox = document.getElementById('errore-corsa'); // Box per messaggi di errore
	const submitBtn = form.querySelector('button[type="submit"]'); // Pulsante di invio
	
	/**
	 * Filtra le card dei veicoli in base al parcheggio selezionato nel dropdown.
	 * Mostra solo i veicoli che appartengono al parcheggio scelto.
	 */
	function filterMezzi() {
		const selectedId = select.value;
		let mezziVisibili = 0;
		
		mezziCards.forEach(card => {
			// Controlla l'attributo data-parcheggio della card
			if(card.dataset.parcheggio === selectedId) {
				card.style.display = 'block';
				mezziVisibili++;
			}
			else {
				card.style.display = 'none';
			}
		});
		
		// Mostra un messaggio se non ci sono veicoli nel parcheggio selezionato
		noMezziText.style.display = mezziVisibili === 0 ? 'block' : 'none';
	}
	
	// Attiva il filtro al cambio della selezione e all'avvio
	select.addEventListener('change', filterMezzi);
	filterMezzi();
	
	// Gestione invio del form
	form.addEventListener('submit', (e) => {
		// Verifica che un veicolo sia stato selezionato (radio button)
		const selected = document.querySelector('input[name="mezzoId"]:checked');
		
		if (!selected) {
			// Blocca l'invio e mostra errore se nessun mezzo è selezionato
			e.preventDefault();
			erroreBox.style.display = 'block';
		} else {
			// Nasconde errori e disabilita il pulsante per evitare doppi invii
			erroreBox.style.display = 'none';
			submitBtn.disabled = true;
		}
	});
	
	// Nasconde il messaggio di errore quando l'utente seleziona un veicolo
	document.querySelectorAll('input[name="mezzoId"]').forEach(radio => {
		radio.addEventListener('change', () => {
			if (submitBtn.disabled) {
				submitBtn.disabled = false;
			}
			erroreBox.style.display = 'none';
		});
	});
	
	// Resetta lo stato di errore se cambia il parcheggio
	select.addEventListener('change', () => {
		if (submitBtn.disabled) {
			submitBtn.disabled = false;
		}
		erroreBox.style.display = 'none';
	});
});
