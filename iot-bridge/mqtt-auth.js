const admin = require('firebase-admin');

async function verifyMqttAuth(username, token) {
	try {
		const decodedToken = await admin.auth().verifyIdToken(token);
		
		return {
			success: true,
			uid: decodedToken.uid,
			ruolo: decodedToken.rolo || 'utente'
		};
	} catch (error) {
		console.error('Token verification failed:', error);
		return { success: false };
	}
}

module.exports = {
	verifyMqttAuth
};
