const mqtt = require('mqtt');
const admin = require('firebase-admin');
const dotenv = require('dotenv');
const { verifyMqttAuth } = require('./mqtt-auth');
const { updateVehicleStatus } = require('./firestore-utils');

dotenv.config();

let firebaseInitialized = false;
//inizializzazione firebaase
try {
	admin.app();
	firebaseInitialized = true;
	console.log('Using existing Firebase Admin instance');
} catch (e) {
	const serviceAccount = require('../serviceAccountKey.json');
	admin.initializeApp({
		credential: admin.credential.cert(serviceAccount),
		databaseURL: process.env.FIREBASE_DATABASE_URL
	});
	console.log('Firebase Admin initialized in MQTT server');
}

const aedes = require('aedes')();
const server = require('net').createServer(aedes.handle);
const httpServer = require('http').createServer();
const ws = require('websocket-stream');

const mqttPort = process.env.MQTT_PORT || 1883;
const wsPort = process.env.MQTT_WS_PORT || 9001;

// Autenticazione MQTT
aedes.authenticate = async (client, username, password, callback) => {
	if (aedes.clients[username]) {
		return callback(new Error('Client already connected'), false);
	}
	try {
		if (!username || !password) {
			console.log('MQTT authentication failed: missing credentials');
			return callback(null, false);
		}
		
		const passwordStr = password.toString();
		const { success, uid, ruolo } = await verifyMqttAuth(username, passwordStr);
		
		if (success) {
			console.log(`MQTT client authenticated: ${username} (${uid}, ruolo: ${ruolo})`);
			client.userId = uid;
			client.ruolo = ruolo || 'utente'; // Salva il ruolo per le autorizzazioni
			return callback(null, true);
		} else {
			console.log(`MQTT authentication failed for user: ${username}`);
			return callback(null, false);
		}
	} catch (error) {
		console.error('MQTT authentication error:', error);
		return callback(error, false);
	}
};

// Autorizzazione per pubblicare
aedes.authorizePublish = (client, packet, callback) => {
	if (!client.userId) {
		console.log('Unauthorized MQTT publish attempt');
		return callback(new Error('Unauthorized'));
	}
	
	const topic = packet.topic;
	
	if (topic.startsWith('mobishare/vehicles/') && topic.endsWith('/status')) {
		const vehicleId = topic.split('/')[2];
		
		// Solo i gestori possono pubblicare aggiornamenti di stato
		if (client.ruolo === 'gestore') {
			return callback(null);
		} else {
			return callback(new Error('Solo i gestori possono pubblicare status'));
		}
	}
	
	if (topic.startsWith('mobishare/vehicles/') && topic.endsWith('/commands')) {
		const vehicleId = topic.split('/')[2];
		
		checkUserReservation(client.userId, vehicleId)
		.then(hasReservation => {
			if (hasReservation) {
				callback(null);
			} else {
				console.log(`User ${client.userId} not authorized to send commands to vehicle ${vehicleId}`);
				callback(new Error('Not authorized to control this vehicle'));
			}
		})
		.catch(err => {
			console.error('Error checking reservation:', err);
			callback(new Error('Server error'));
		});
		return;
	}
	
	callback(new Error('Unauthorized topic'));
};

aedes.authorizeSubscribe = (client, sub, callback) => {
	if (!client.userId) {
		return callback(new Error('Unauthorized'));
	}
	
	if (sub.topic.startsWith('mobishare/vehicles/') && sub.topic.endsWith('/status')) {
		return callback(null, sub);
	}
	
	if (sub.topic === `mobishare/users/${client.userId}/notifications`) {
		return callback(null, sub);
	}
	
	callback(new Error('Unauthorized subscription'));
};

// Gestione dei messaggi pubblicati
aedes.on('publish', async (packet, client) => {
	if (!client) return;
	
	try {
		if (packet.topic.match(/^mobishare\/vehicles\/(.+)\/status$/)) {
			const vehicleId = packet.topic.split('/')[2];
			const message = packet.payload.toString();
			const statusData = JSON.parse(message);
			
			console.log(`Received status update for vehicle ${vehicleId}: ${message}`);
			await updateVehicleStatus(vehicleId, statusData);
		}
		
		if (packet.topic.match(/^mobishare\/vehicles\/(.+)\/commands$/)) {
			const vehicleId = packet.topic.split('/')[2];
			const message = packet.payload.toString();
			
			console.log(`Received command for vehicle ${vehicleId}: ${message}`);
			
			await admin.firestore().collection('vehicleCommands').add({
				vehicleId,
				userId: client.userId,
				command: JSON.parse(message),
				timestamp: admin.firestore.FieldValue.serverTimestamp()
			});
		}
	} catch (error) {
		console.error('Error processing MQTT message:', error);
	}
});

function startMqttServer() {
	server.listen(mqttPort, function () {
		console.log(`MQTT server listening on port ${mqttPort}`);
	});
	
	ws.createServer({ server: httpServer }, aedes.handle);
	httpServer.listen(wsPort, function () {
		console.log(`MQTT WebSocket server listening on port ${wsPort}`);
	});
	
	return {
		tcpServer: server,
		wsServer: httpServer,
		aedesBroker: aedes
	};
}

aedes.on('clientError', (client, err) => {
	console.log('MQTT client error:', client ? client.id : 'unknown', err.message);
});

aedes.on('connectionError', (client, err) => {
	console.log('MQTT connection error:', client ? client.id : 'unknown', err.message);
});

module.exports = {
	startMqttServer
};