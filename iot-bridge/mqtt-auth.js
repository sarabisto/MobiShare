const admin = require('firebase-admin');

async function verifyMqttAuth(username, idToken) {
	try {
		const decodedToken = await admin.auth().verifyIdToken(idToken);
		
		if (!decodedToken || username !== decodedToken.uid) {
			console.error('UID mismatch or invalid token');
			return { success: false };
		}
		
		const userRef = admin.firestore().collection('users').doc(decodedToken.uid);
		const userDoc = await userRef.get();
		
		if (!userDoc.exists) {
			console.error('User document not found');
			return { success: false };
		}
		
		const userData = userDoc.data();
		
		return {
			success: true,
			uid: decodedToken.uid,
			ruolo: userData.ruolo || 'utente'
		};
	} catch (error) {
		console.error('Authentication failed:', error.message);
		return { success: false };
	}
}

module.exports = {
	verifyMqttAuth
};