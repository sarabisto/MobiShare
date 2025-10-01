const admin = require('firebase-admin');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');
const { verifyMqttAuth } = require('./mqtt-auth');
const { getVehicleCount, getElectricVehicles } = require('./firestore-utils');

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
const axios = require('axios');
const websocketStream = require('websocket-stream');
const HUE_EMULATOR_BASE_URL = 'http://localhost:8300/api';
let HUE_USERNAME = null;

const mqttPort = process.env.MQTT_PORT || 1883;
const wsPort = process.env.MQTT_WS_PORT || 9001;

const tcpServer = net.createServer(aedes.handle);
const httpServer = http.createServer();

async function registerHueUser() {
	try {
		const response = await axios.post(`${HUE_EMULATOR_BASE_URL}`, {
			devicetype: 'mqtt-server#mqtt'
		});
		// La risposta è un array con oggetto success o error
		if (response.data && Array.isArray(response.data)) {
			const result = response.data[0];
			if (result.success && result.success.username) {
				HUE_USERNAME = result.success.username;
				console.log(`Hue Emulator username registrato: ${HUE_USERNAME}`);
				return HUE_USERNAME;
			} else if (result.error && result.error.description) {
				console.error('Errore registrazione Hue user:', result.error.description);
			}
		}
	} catch (err) {
		console.error('Errore durante registrazione Hue user:', err.message);
	}
	return null;
}

aedes.on('client', (client) => {
	console.log('Nuovo client connesso:', {
		id: client.id,
		userId: client.userId || 'non autenticato',
		ruolo: client.ruolo || 'non definito',
		ip: client.conn.remoteAddress
	});
});

aedes.authenticate = async (client, username, password, callback) => {
	try {
		if (!username || !password) {
			console.log('Missing credentials');
			return callback(null, false);
		}
		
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

aedes.authorizePublish = (client, packet, callback) => {
	if (!client.userId) {
		return callback(new Error('Unauthorized'));
	}
	
	const topic = packet.topic;
	
	if (['mobishare/test', 'mobishare/luci', 'mobishare/mezzi/comando'].includes(topic)) {
		if (client.ruolo === 'gestore') {
			return callback(null);
		}
		return callback(new Error('Solo i gestori possono pubblicare su questo topic'));
	}
	
	if (topic === 'mobishare/mezzi/prenotazione') {
		return callback(null);
	}
	
	callback(new Error('Unauthorized topic'));
};

aedes.authorizeSubscribe = (client, sub, callback) => {
	if (!client.userId) {
		return callback(new Error('Unauthorized'));
	}
	
	const topic = sub.topic;
	
	if (['mobishare/mezzi/stato', 'mobishare/mezzi/notifiche'].includes(topic)) {
		return callback(null, sub);
	}
	
	if (['mobishare/mezzi/comando', 'mobishare/luci'].includes(topic)) {
		if (['server', 'gestore'].includes(client.ruolo)) {
			return callback(null, sub);
		}
		return callback(new Error('Unauthorized subscription'));
	}
	
	return callback(new Error('Unauthorized subscription'));
};


aedes.on('publish', async (packet, client) => {
	if (!client) return;
	
	console.log(`Messaggio pubblicato da utente: ${client.userId} con ruolo: ${client.ruolo}`);
	
	try {
		const topic = packet.topic;
		const message = packet.payload.toString();
		
		if (topic === 'mobishare/luci') {
			try {
				const { luceId, stato } = JSON.parse(message);
				
				if (typeof luceId !== 'number' || typeof stato !== 'boolean') {
					throw new Error('Formato payload non valido');
				}
				
				const res = await axios.put(
					`${HUE_EMULATOR_BASE_URL}/${HUE_USERNAME}/lights/${luceId}/state`,
					{ on: stato }
				);
				
				console.log(`Stato luce ${luceId} aggiornato:`, res.data);
			} catch (err) {
				console.error('Errore comando luce:', err.message);
			}
		}
		
		if (topic === 'mobishare/mezzi/comando') {
			try {
				const comando = JSON.parse(message);
				console.log(`Comando ricevuto per mezzo ${comando.mezzoId}:`, comando.action);
				
				// Aggiorna stato nel database
				await updateMezzoStatus(comando.mezzoId, comando.action);
				
				// Invia notifica di stato aggiornato
				const statoMessage = {
					mezzoId: comando.mezzoId,
					stato: comando.action === 'blocca' ? 'bloccato' : 'sbloccato',
					timestamp: new Date().toISOString(),
					userId: client.userId
				};
				
				aedes.publish({
					topic: 'mobishare/mezzi/stato',
					payload: JSON.stringify(statoMessage)
				});
				
			} catch (err) {
				console.error('Errore comando mezzo:', err.message);
			}
		}
		
		if (topic === 'mobishare/mezzi/prenotazione') {
			try {
				const prenotazione = JSON.parse(message);
				console.log(`Prenotazione mezzo ${prenotazione.mezzoId} da utente ${prenotazione.userId}`);
				
				const canUnlock = await verificaPrenotazione(prenotazione.userId, prenotazione.mezzoId);
				
				const response = {
					mezzoId: prenotazione.mezzoId,
					userId: prenotazione.userId,
					autorizzato: canUnlock,
					timestamp: new Date().toISOString()
				};
				
				aedes.publish({
					topic: 'mobishare/mezzi/risposta',
					payload: JSON.stringify(response)
				});
				
				if (canUnlock) {
					await updateMezzoStatus(prenotazione.mezzoId, 'sbloccato');
				}
				
			} catch (err) {
				console.error('Errore prenotazione:', err.message);
			}
		}
		
	} catch (error) {
		console.error('Error processing message:', error);
	}
});

function generateHueLightsJSON(vehicleCount) {
	const filePath = path.join('hue-emulator', 'hue-emulator.json');
	const lights = {};
	
	for (let i = 1; i <= vehicleCount; i++) {
		lights[i] = {
			state: {
				on: true,
				bri: 254,
				hue: 4444 + i * 1000,
				sat: 254,
				xy: [0.0, 0.0],
				ct: 0,
				alert: "none",
				effect: "none",
				colormode: "hs",
				reachable: true
			},
			type: "Extended color light",
			name: `Vehicle ${i}`,
			modelid: "LCT001",
			swversion: "65003148",
			uniqueid: `00:17:88:01:00:d4:12:${8 + i}`,
			pointsymbol: {
				"1":"none","2":"none","3":"none","4":"none",
				"5":"none","6":"none","7":"none","8":"none"
			}
		};
	}
	
	const hueConfig = {
		lights,
		config: {
			name: "Philips hue",
			bridgeid: "000088FFFE00BBEE",
			ipaddress: "192.168.1.11:8300",
			linkbutton: false,
			dhcp: true,
			whitelist: {}
		},
		groups: {},
		scenes: {},
		schedules: {}
	};
	
	fs.writeFileSync(filePath, JSON.stringify(hueConfig, null, 2));
	console.log(`File JSON generato con ${vehicleCount} luci: ${filePath}`);
}

async function updateHueLightsFromBatteries(HUE_USERNAME, HUE_EMULATOR_BASE_URL) {
	try {
		const vehicles = await getElectricVehicles(); // qui la query spostata in firestore-utils.js
		
		for (let i = 0; i < vehicles.length; i++) {
			const vehicle = vehicles[i];
			let on = true;
			let hue = 0;
			let sat = 0;
			
			if (!vehicle.isElettrico || vehicle.batteria === null) {
				on = false;
			} else if (vehicle.batteria < 20) {
				hue = 0;
				sat = 254;
			} else if (vehicle.batteria <= 60) {
				hue = 8000;
				sat = 254;
			} else {
				hue = 25500;
				sat = 254;
			}
			
			await axios.put(`${HUE_EMULATOR_BASE_URL}/${HUE_USERNAME}/lights/${i + 1}/state`, { on });
			
			if (on) {
				await axios.put(`${HUE_EMULATOR_BASE_URL}/${HUE_USERNAME}/lights/${i + 1}/state`, {
					hue,
					sat,
					bri: 254
				});
			}
			
			console.log(`Lampadina ${i + 1} aggiornata: ${vehicle.batteria}%`);
		}
	} catch (err) {
		console.error('Errore aggiornamento lampadine:', err.message);
	}
}

setInterval(() => {
	if (HUE_USERNAME) {
		updateHueLightsFromBatteries(HUE_USERNAME, HUE_EMULATOR_BASE_URL);
	}
}, 10000);

async function waitForHueLinkButton(timeoutMs = 60000, intervalMs = 5000) {
	const start = Date.now();
	while (Date.now() - start < timeoutMs) {
		const registered = await registerHueUser();
		if (registered) return true;
		console.log('Link button non premuto, riprovo tra 5 secondi...');
		await new Promise(r => setTimeout(r, intervalMs));
	}
	return false;
}

async function startMqttServer() {
	await waitForHueLinkButton();
	
	const vehicleCount = await getVehicleCount();
	generateHueLightsJSON(vehicleCount);
	
	tcpServer.listen(mqttPort, () => {
		console.log(`MQTT TCP server listening on port ${mqttPort}`);
	});
	
	websocketStream.createServer({server: httpServer}, aedes.handle);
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

aedes.on('clientDisconnect', (client) => {
	console.log('Client disconnesso:', {
		id: client.id,
		userId: client.userId || 'non autenticato',
		ruolo: client.ruolo || 'non definito',
		ip: client.conn?.remoteAddress || 'indirizzo non disponibile'
	});
});

aedes.on('clientDisconnect', (client) => {
	console.log('Client disconnesso:', {
		id: client.id,
		userId: client.userId || 'non autenticato',
		ruolo: client.ruolo || 'non definito',
		ip: client.conn?.remoteAddress || 'indirizzo non disponibile'
	});
});

module.exports = {
	startMqttServer
};