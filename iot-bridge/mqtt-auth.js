const admin = require('firebase-admin');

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
	}
};

async function verifyMqttAuth(username, password) {
	try {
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
		
		if (password.startsWith('eyJ')) { // JWT tokens typically start with 'eyJ'
			const decodedToken = await admin.auth().verifyIdToken(password);
			return {
				success: true,
				uid: decodedToken.uid,
				ruolo: decodedToken.ruolo || 'utente'
			};
		} else {
			return { success: false, error: 'Invalid credentials format' };
		}
		
	} catch (error) {
		return { success: false, error: error.message };
	}
}

module.exports = { verifyMqttAuth };