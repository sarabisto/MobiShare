/**
 * Utility Firestore per Mobishare
 * 
 * Questo modulo gestisce le interazioni dirette con il database Firestore di Firebase.
 * Fornisce funzioni per aggiornare lo stato dei veicoli, verificare le prenotazioni
 * e sincronizzare i dati tra il broker MQTT e il database cloud.
 */

const admin = require('firebase-admin');

/**
 * Aggiorna lo stato di un veicolo nel database Firestore.
 * Invia anche una notifica MQTT per aggiornare i client in tempo reale.
 * 
 * @param {number} mezzoId - ID numerico del veicolo
 * @param {string} status - Nuovo stato (es. 'Disponibile', 'In uso', 'Non disponibile')
 * @returns {Promise<boolean>} True se l'aggiornamento ha avuto successo
 */
async function updateVehicleStatus(mezzoId, status) {
	try {
		// Cerca il documento del mezzo tramite query (l'ID è un campo, non la chiave del documento)
		const mezziSnap = await admin.firestore()
			.collection('mezzi')
			.where('id', '==', Number(mezzoId))
			.limit(1)
			.get();
		
		if (!mezziSnap.empty) {
			// Aggiorna il documento trovato
			await mezziSnap.docs[0].ref.update({
				stato: status,
				ultimoAggiornamento: admin.firestore.FieldValue.serverTimestamp()
			});
			
			// Se il broker MQTT è attivo, pubblica l'aggiornamento
			if (global.aedesInstance) {
				const statoMessage = {
					mezzoId: Number(mezzoId),
					stato: status,
					timestamp: new Date().toISOString(),
					source: 'firestore_sync'
				};
				
				global.aedesInstance.publish({
					topic: 'mobishare/mezzi/stato',
					payload: JSON.stringify(statoMessage)
				});
			}
			
			return true;
		}
		return false; // Mezzo non trovato
	} catch (error) {
		console.error(`Errore aggiornamento mezzo ${mezzoId}:`, error);
		return false;
	}
}

/**
 * Verifica se un utente può prenotare un determinato veicolo.
 * Controlla il saldo utente, lo stato del profilo e la disponibilità del mezzo.
 * 
 * @param {string} userId - ID dell'utente che richiede la prenotazione
 * @param {number} mezzoId - ID del veicolo richiesto
 * @returns {Promise<boolean>} True se la prenotazione è autorizzata
 */
async function verificaPrenotazione(userId, mezzoId) {
	try {
		// 1. Verifica Utente
		const userDoc = await admin.firestore().collection('users').doc(userId).get();
		if (!userDoc.exists) return false;
		
		const userData = userDoc.data();
		// Controlla se l'utente ha credito sufficiente e non è sospeso
		if (userData.saldo <= 0 || userData.stato_profilo === 'sospeso') {
			return false;
		}
		
		// 2. Verifica Mezzo
		const mezziSnap = await admin.firestore()
			.collection('mezzi')
			.where('id', '==', Number(mezzoId))
			.limit(1)
			.get();
		
		if (mezziSnap.empty) return false;
		
		const mezzo = mezziSnap.docs[0].data();
		// Il mezzo deve essere 'Disponibile'
		if (mezzo.stato !== 'Disponibile') return false;
		
		// Se elettrico, la batteria deve essere sufficiente (> 10%)
		return !(mezzo.isElettrico && (mezzo.batteria || 0) < 10);
		
	} catch (error) {
		console.error('Errore verifica prenotazione:', error);
		return false;
	}
}

/**
 * Aggiorna il livello della batteria di un veicolo nel database.
 * Invia anche una notifica MQTT.
 * 
 * @param {number} mezzoId - ID del veicolo
 * @param {number} batteria - Livello batteria (0-100)
 * @returns {Promise<boolean>} True se l'aggiornamento ha avuto successo
 */
async function updateVehicleBattery(mezzoId, batteria) {
	try{
		const mezziSnap = await admin.firestore()
			.collection('mezzi')
			.where('id', '==', Number(mezzoId))
			.limit(1)
			.get()

		if (!mezziSnap.empty) {
			await mezziSnap.docs[0].ref.update({
				batteria: Number(batteria),
				ultimoAggiornamento: admin.firestore.FieldValue.serverTimestamp()
			});
			
			// Notifica MQTT dell'aggiornamento batteria
			if (global.aedesInstance) {
				const statoMessage = {
					mezzoId: Number(mezzoId),
					batteria: Number(batteria),
					timestamp: new Date().toISOString(),
					source: 'firestore_sync'
				};
			
				global.aedesInstance.publish({
					topic: 'mobishare/mezzi/batteria',
					payload: JSON.stringify(statoMessage)
				});
			}
			return true;
		}
		return false;
	} catch (error) {
		console.error(`Errore aggiornamento mezzo ${mezzoId}:`, error);
		return false;
	}
}


module.exports = {
	updateVehicleStatus,
	verificaPrenotazione,
	updateVehicleBattery
};