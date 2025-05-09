const admin = require('firebase-admin');
const dotenv = require('dotenv');
const { verifyMqttAuth } = require('./mqtt-auth');

dotenv.config();
try {
	admin.app();
	console.log('Using existing Firebase Admin instance');
} catch {
	const serviceAccount = require('../serviceAccountKey.json');
	admin.initializeApp({
		credential: admin.credential.cert(serviceAccount),
		databaseURL: process.env.FIREBASE_DATABASE_URL
	});
	console.log('Firebase Admin initialized in MQTT server');
}

const aedes = require('aedes')();
const net = require('net');
const http = require('http');
const websocketStream = require('websocket-stream');

const mqttPort = process.env.MQTT_PORT || 1883;
const wsPort = process.env.MQTT_WS_PORT || 9001;

const tcpServer = net.createServer(aedes.handle);
const httpServer = http.createServer();

aedes.authenticate = async (client, username, password, callback) => {
	try {
		if (!username || !password) {
			console.log('Missing credentials');
			return callback(null, false);
		}
		
		if (username === 'server-uid') {
			// Verifica il token personalizzato per il server
			const decodedToken = await admin.auth().verifyIdToken(password.toString());
			if (decodedToken.uid === 'server-uid') {
				console.log('Server autenticato con successo');
				client.userId = username;
				client.ruolo = 'server'; // Ruolo speciale per il server
				return callback(null, true);
			} else {
				console.log('Token non valido per server-uid');
				return callback(null, false);
			}
		}
		
		// Autenticazione per utenti normali (già presente nel tuo codice)
		const { success, uid, ruolo } = await verifyMqttAuth(username, password.toString());
		if (success) {
			console.log(`Authenticated: ${username} (UID: ${uid}, ruolo: ${ruolo})`);
			client.userId = uid;
			client.ruolo = ruolo;
			return callback(null, true);
		} else {
			console.log(`Authentication failed for user: ${username}`);
			return callback(null, false);
		}
	} catch (err) {
		console.error('Authentication error:', err);
		return callback(err, false);
	}
};

// Autorizzazione alla pubblicazione
aedes.authorizePublish = (client, packet, callback) => {
	if (!client.userId) {
		return callback(new Error('Unauthorized'));
	}
	
	const topic = packet.topic;
	
	if (client.ruolo === 'server' && topic === 'mobishare/test') {
		if (client.ruolo === 'gestore') {
			return callback(null);
		}
		return callback(new Error('Solo i gestori possono pubblicare status'));
	}
	
	callback(new Error('Unauthorized topic'));
};

// Autorizzazione alla sottoscrizione
aedes.authorizeSubscribe = (client, sub, callback) => {
	if (!client.userId) {
		return callback(new Error('Unauthorized'));
	}
	
	if (client.ruolo === 'server') {
		return callback(null, sub);
	}
	
	return callback(new Error('Unauthorized subscription'));
};

aedes.on('publish', async (packet, client) => {
	if (!client) return;
	
	try {
		const topic = packet.topic;
		const message = packet.payload.toString();
		
		if (topic === 'mobishare/test') {
			console.log(`Messaggio di test ricevuto: ${message}`);
			return;
		}
		
	} catch (error) {
		console.error('Error processing message:', error);
	}
});

function startMqttServer() {
	tcpServer.listen(mqttPort, () => {
		console.log(`MQTT TCP server listening on port ${mqttPort}`);
	});
	
	websocketStream.createServer({ server: httpServer }, aedes.handle);
	httpServer.listen(wsPort, () => {
		console.log(`MQTT WebSocket server listening on port ${wsPort}`);
	});
	
	return {
		tcpServer,
		wsServer: httpServer,
		aedesBroker: aedes
	};
}

aedes.on('clientError', (client, err) => {
	console.log(`Client error (${client?.id || 'unknown'}):`, err.message);
});

aedes.on('connectionError', (client, err) => {
	console.log(`Connection error (${client?.id || 'unknown'}):`, err.message);
});

module.exports = {
	startMqttServer
};