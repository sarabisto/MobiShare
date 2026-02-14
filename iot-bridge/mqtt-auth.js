/**
 * Modulo di Autenticazione MQTT
 * 
 * Questo modulo gestisce la verifica delle credenziali per i client che si connettono
 * al broker MQTT. Supporta due tipi di autenticazione:
 * 1. Account di sistema statici (dashboard, emulatore, arduino) definiti in SYSTEM_ACCOUNTS.
 * 2. Utenti reali autenticati tramite token Firebase (JWT).
 */

const admin = require('firebase-admin');

// Definizione degli account di sistema predefiniti
// Questi account hanno permessi speciali (ruolo 'server' o 'device')
const SYSTEM_ACCOUNTS = {
	dashboard: {
		username: 'dashboard',
		password: process.env.MQTT_DASHBOARD_PASSWORD || 'dashboard123',
		userId: 'system-dashboard',
		ruolo: 'server'
	},
	emulator: {
		username: 'emulator',
		password: process.env.MQTT_EMULATOR_PASSWORD || 'emulator123',
		userId: 'system-emulator',
		ruolo: 'server'
	},
	arduino: {
		username: 'arduino',
		password: process.env.MQTT_ARDUINO_PASSWORD || 'arduino123',
		userId: 'system-arduino',
		ruolo: 'device'
	}
};

/**
 * Verifica le credenziali di un client MQTT.
 * 
 * @param {string} username - Nome utente fornito dal client.
 * @param {string} password - Password o Token JWT fornito dal client.
 * @returns {Promise<Object>} Oggetto contenente l'esito (success), uid e ruolo.
 */
async function verifyMqttAuth(username, password) {
	try {
		// 1. Controllo Account di Sistema
		// Verifica se le credenziali corrispondono a uno degli account statici
		for (const [key, account] of Object.entries(SYSTEM_ACCOUNTS)) {
			if (username === account.username && password === account.password) {
				console.log(`✅ System account authenticated: ${key}`);
				return {
					success: true,
					uid: account.userId,
					ruolo: account.ruolo
				};
			}
		}
		
		// 2. Controllo Utenti Firebase
		// Se la password sembra un token JWT (inizia con 'eyJ'), tenta la verifica con Firebase Admin
		if (password.startsWith('eyJ')) {
			const decodedToken = await admin.auth().verifyIdToken(password);
			
			// Recupera il ruolo dell'utente dal database Firestore
			const userDoc = await admin.firestore().collection('users').doc(decodedToken.uid).get();
			let ruolo = 'utente'; // Ruolo predefinito se non specificato
			
			if (userDoc.exists) {
				ruolo = userDoc.data().ruolo || 'utente';
			}
			
			console.log(`✅ MQTT Auth: User ${decodedToken.uid}, Ruolo: ${ruolo}`);
			
			return {
				success: true,
				uid: decodedToken.uid,
				ruolo: ruolo
			};
		} else {
			// Credenziali non valide o formato non riconosciuto
			return { success: false, error: 'Invalid credentials format' };
		}
		
	} catch (error) {
		console.error('❌ MQTT Auth error:', error);
		return { success: false, error: error.message };
	}
}

module.exports = { verifyMqttAuth };