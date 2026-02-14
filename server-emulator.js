/**
 * Server Emulator / Dashboard per Mobishare
 * 
 * Questo file implementa un server Node.js che agisce come emulatore alternativo a quello
 * hue. Si connette al broker MQTT per ricevere aggiornamenti sullo stato dei veicoli e
 * fornisce un'interfaccia web aggiornata in tempo reale tramite Socket.IO.
 */

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mqtt = require('mqtt');
const path = require('path');

// Inizializzazione dell'applicazione Express e del server HTTP
const app = express();
const server = http.createServer(app);
const io = socketIo(server); // Socket.IO per la comunicazione in tempo reale con il frontend

// Configurazione parametri MQTT (host e porta)
const MQTT_HOST = process.env.MQTT_HOST || 'localhost';
const MQTT_PORT = process.env.MQTT_PORT || 1883;

// Mappa per memorizzare lo stato corrente dei veicoli in memoria
const vehicles = new Map();

// Importazione utility per l'integrazione con luci IoT (es. Philips Hue)
const { updateMezzoLight } = require('./iot-bridge/emulator-utils');

// Connessione al broker MQTT
const mqttClient = mqtt.connect(`mqtt://${MQTT_HOST}:${MQTT_PORT}`, {
	username: 'dashboard',
	password: process.env.MQTT_DASHBOARD_PASSWORD || 'dashboard123'
});

// Gestione evento di connessione al broker MQTT
mqttClient.on('connect', () => {
	console.log('✅ Dashboard connessa al broker MQTT');
	
	// Sottoscrizione ai topic rilevanti per il monitoraggio dei mezzi
	mqttClient.subscribe([
		'mobishare/mezzi/stato',        // Cambiamenti di stato (es. disponibile, in uso)
		'mobishare/mezzi/batteria',     // Aggiornamenti livello batteria
		'mobishare/mezzi/comando',      // Comandi inviati ai mezzi
		'mobishare/mezzi/notifiche',    // Notifiche generiche
		'mobishare/mezzi/prenotazione', // Eventi di prenotazione
		'mobishare/mezzi/risposta',     // Risposte dai mezzi
		'mobishare/mezzi/aggiornamenti',// Aggiunta/Rimozione mezzi
		'mobishare/mezzi/lista_completa'// Ricezione lista completa iniziale
	], (err) => {
		if (err) console.error('Errore sottoscrizione:', err);
		else {
			// Una volta connessi, richiediamo la lista completa dei veicoli attivi
			requestCompleteList();
		}
	});
});

/**
 * Invia una richiesta MQTT per ottenere la lista completa dei veicoli.
 * Utile all'avvio per sincronizzare lo stato locale.
 */
function requestCompleteList() {
	const request = {
		type: 'complete_list_request',
		timestamp: new Date().toISOString(),
		source: 'dashboard'
	};
	mqttClient.publish('system/request-vehicle-list', JSON.stringify(request));
}

// Gestione dei messaggi MQTT in arrivo
mqttClient.on('message', (topic, message) => {
	console.log(`MQTT messaggio ricevuto su topic: ${topic}`);
	try {
		const data = JSON.parse(message.toString());
		
		// Smistamento del messaggio in base al topic
		switch (topic) {
			case 'mobishare/mezzi/stato':
				// Aggiornamento stato operativo del veicolo
				updateVehicleState(data);
				break;
			
			case 'mobishare/mezzi/aggiornamenti':
				// Gestione aggiunta o rimozione di un veicolo
				handleVehicleAddRemove(data);
				break;
			
			case 'mobishare/mezzi/lista_completa':
				// Ricezione della lista completa dei veicoli
				handleCompleteVehicleList(data);
				break;
			case 'mobishare/mezzi/batteria':
				// Aggiornamento livello batteria
				updateVehicleBattery(data);
				break;
			
			default:
				console.log(`Messaggio su ${topic}:`, data);
		}
	} catch (error) {
		console.error('Errore elaborazione messaggio:', error);
	}
});

/**
 * Gestisce la ricezione della lista completa dei veicoli.
 * Pulisce la mappa locale e la ripopola con i dati ricevuti.
 * @param {Object} data - Dati contenenti la lista dei veicoli
 */
function handleCompleteVehicleList(data) {
	vehicles.clear();
	
	data.vehicles.forEach(vehicle => {
		vehicles.set(vehicle.id, {
			id: vehicle.id,
			stato: vehicle.stato,
			batteria: vehicle.batteria,
			tipo: vehicle.tipo,
			isElettrico: vehicle.isElettrico,
			luce: { on: false, color: '#000000' }, // Stato luce simulata
			ultimoAggiornamento: new Date()
		});
		// Aggiorna il colore della luce simulata in base allo stato
		updateVehicleLight(vehicle.id, vehicle.stato);
	});
	
	// Invia l'aggiornamento a tutti i client web connessi via Socket.IO
	io.emit('vehicle-update', Array.from(vehicles.values()));
}

/**
 * Aggiorna lo stato di un singolo veicolo (es. da Disponibile a In uso).
 * @param {Object} data - Dati dell'aggiornamento di stato
 */
async function updateVehicleState(data) {
	const { mezzoId, stato, batteria } = data;
	
	// Se il veicolo non è presente, lo aggiunge
	if (!vehicles.has(mezzoId)) {
		vehicles.set(mezzoId, {
			id: mezzoId,
			stato: 'sconosciuto',
			batteria: batteria !== undefined ? batteria : null,
			luce: { on: false, color: '#000000' },
			ultimoAggiornamento: new Date()
		});
	}
	
	const vehicle = vehicles.get(mezzoId);
	const oldState = vehicle.stato;
	
	// Aggiorna le proprietà del veicolo
	vehicle.stato = stato;
	vehicle.batteria = batteria !== undefined ? batteria : vehicle.batteria;
	vehicle.ultimoAggiornamento = new Date();
	
	// Aggiorna la luce simulata
	updateVehicleLight(mezzoId, stato);
	
	// Tenta di aggiornare la luce IoT reale (se configurata)
	updateMezzoLight(mezzoId, stato).catch(err => {
		console.error(`Errore aggiornamento Hue per mezzo ${mezzoId}:`, err.message);
	});
	
	// Notifica i client web
	io.emit('vehicle-update', Array.from(vehicles.values()));
	
	if (oldState !== stato) {
		console.log(`-Veicolo ${mezzoId} cambiato: ${oldState} → ${stato}`);
	}
}

/**
 * Aggiorna il livello della batteria di un veicolo.
 * Gestisce anche il cambio di stato automatico se la batteria è critica.
 * @param {Object} data - Dati della batteria
 */
async function updateVehicleBattery(data) {
	const { mezzoId, batteria, source } = data;
	
	console.log(`Aggiornamento batteria per mezzo ${mezzoId}: ${batteria}% (fonte: ${source || 'sconosciuta'})`);
	
	// Aggiunge il veicolo se non esiste
	if (!vehicles.has(mezzoId)) {
		console.log(`➕ Nuovo veicolo rilevato via aggiornamento batteria: ${mezzoId}`);
		vehicles.set(mezzoId, {
			id: mezzoId,
			stato: 'sconosciuto',
			batteria: batteria,
			tipo: 'Mezzo',
			isElettrico: true,
			luce: { on: false, color: '#000000' },
			ultimoAggiornamento: new Date()
		});
	}
	
	const vehicle = vehicles.get(mezzoId);
	const vecchiaBatteria = vehicle.batteria;

	// Logica di cambio stato in base alla soglia batteria (25%)
	if(batteria < 25)
		vehicle.stato = 'Non disponibile';
	else if(vehicle.stato === 'Non disponibile' && batteria >= 25)
		vehicle.stato = 'Disponibile';

	vehicle.batteria = batteria;
	vehicle.ultimoAggiornamento = new Date();
	
	// Aggiorna il colore della luce in base alla batteria se il mezzo è elettrico
	if (vehicle.isElettrico) {
		updateBatteryLight(mezzoId, batteria);
	}
	
	io.emit('vehicle-update', Array.from(vehicles.values()));
	
	if (vecchiaBatteria !== batteria) {
		console.log(`-Batteria mezzo ${mezzoId} aggiornata: ${vecchiaBatteria}% → ${batteria}%`);
	}
}

/**
 * Aggiorna il colore della luce simulata in base al livello di batteria.
 * @param {number} mezzoId - ID del mezzo
 * @param {number} batteria - Livello batteria (0-100)
 */
function updateBatteryLight(mezzoId, batteria) {
	if (!vehicles.has(mezzoId)) return;
	
	const vehicle = vehicles.get(mezzoId);
	let color = '#000000';
	let on = true;
	
	// Colori in base al livello della batteria
	if (batteria >= 75) {
		color = '#00ff00'; // Verde - Batteria alta
	} else if (batteria >= 25) {
		color = '#ffff00'; // Giallo - Batteria media
	} else {
		color = '#ff0000'; // Rosso - Batteria bassa
	}
	
	vehicle.luce = { on, color };
}

/**
 * Gestisce l'aggiunta o la rimozione dinamica di veicoli dalla flotta.
 * @param {Object} data - Dati dell'evento (type: 'added' | 'removed')
 */
function handleVehicleAddRemove(data) {
	const { type, mezzoId, mezzoData } = data;
	
	switch (type) {
		case 'added':
			if (!vehicles.has(mezzoId)) {
				console.log(`➕ Aggiunto nuovo veicolo via MQTT: ${mezzoId}`);
				vehicles.set(mezzoId, {
					id: mezzoId,
					stato: mezzoData.stato || 'Disponibile',
					batteria: mezzoData.batteria || null,
					luce: { on: false, color: '#000000' },
					ultimoAggiornamento: new Date()
				});
				
				updateVehicleLight(mezzoId, mezzoData.stato || 'Disponibile');
				io.emit('vehicle-update', Array.from(vehicles.values()));
			}
			break;
		
		case 'removed':
			if (vehicles.has(mezzoId)) {
				console.log(`➖ Rimosso veicolo via MQTT: ${mezzoId}`);
				vehicles.delete(mezzoId);
				io.emit('vehicle-update', Array.from(vehicles.values()));
			}
			break;
	}
}

/**
 * Aggiorna il colore della luce simulata in base allo stato del veicolo.
 * @param {number} mezzoId - ID del mezzo
 * @param {string} stato - Stato corrente (es. 'Disponibile', 'In uso')
 */
function updateVehicleLight(mezzoId, stato) {
	if (!vehicles.has(mezzoId)) return;
	
	const vehicle = vehicles.get(mezzoId);
	let color = '#000000';
	let on = true;
	
	switch (stato) {
		case 'Disponibile':
		case 'sbloccato':
			color = '#00ff00'; // Verde
			break;
		case 'Non disponibile':
		case 'bloccato':
			color = '#ff0000'; // Rosso
			break;
		case 'In uso':
			color = '#0000ff'; // Blu
			break;
		default:
			on = false;
			color = '#666666';
	}
	
	vehicle.luce = { on, color };
}

// Configurazione del motore di template EJS e delle cartelle statiche
app.set('view engine', 'ejs');
app.use(express.static(path.join(__dirname, 'public-emulator')));
app.set('views', path.join(__dirname, 'views-emulator'));

// Route principale: renderizza la dashboard
app.get('/', (req, res) => {
	res.render('dashboard', {
		vehicles: Array.from(vehicles.values())
	});
});

// API per bloccare manualmente un mezzo (simulazione comando)
app.post('/mezzo/:id/blocca', (req, res) => {
	const mezzoId = req.params.id;
	const vehicle = vehicles.get(Number(mezzoId));
	
	if (!vehicle) {
		return res.status(404).send('Mezzo non trovato');
	}
	if (vehicle.stato !== 'Disponibile') {
		return res.status(400).send('Il mezzo non è nello stato Disponibile');
	}
	
	const comando = {
		action: 'blocca',
		mezzoId: Number(mezzoId),
		timestamp: new Date().toISOString()
	};
	mqttClient.publish('mobishare/mezzi/comando', JSON.stringify(comando));
	return res.send('Comando blocco inviato');
});

// API per sbloccare manualmente un mezzo (simulazione comando)
app.post('/mezzo/:id/sblocca', (req, res) => {
	const mezzoId = req.params.id;
	const vehicle = vehicles.get(Number(mezzoId));
	
	if (!vehicle) {
		return res.status(404).send('Mezzo non trovato');
	}
	if (vehicle.stato !== 'Non disponibile') {
		return res.status(400).send('Il mezzo non è nello stato Non disponibile');
	}
	
	const comando = {
		action: 'sblocca',
		mezzoId: Number(mezzoId),
		timestamp: new Date().toISOString()
	};
	mqttClient.publish('mobishare/mezzi/comando', JSON.stringify(comando));
	return res.send('Comando sblocco inviato');
});

// Gestione connessioni Socket.IO (client web)
io.on('connection', (socket) => {
	console.log('🌐 Client web connesso');
	
	// Invia lo stato attuale appena un client si connette
	socket.emit('vehicle-update', Array.from(vehicles.values()));
	
	socket.on('disconnect', () => {
		console.log('🌐 Client web disconnesso');
	});
});

// Avvio del server
const PORT = process.env.EMULATOR_PORT || 3001;
server.listen(PORT, () => {
	console.log(`
███╗   ███╗ ██████╗ ██████╗ ██╗    ███████╗███╗   ███╗██╗   ██╗██╗      █████╗ ████████╗ ██████╗ ██████╗
████╗ ████║██╔═══██╗██╔══██╗██║    ██╔════╝████╗ ████║██║   ██║██║     ██╔══██╗╚══██╔══╝██╔═══██╗██╔══██╗
██╔████╔██║██║   ██║██████╔╝██║    █████╗  ██╔████╔██║██║   ██║██║     ███████║   ██║   ██║   ██║██████╔╝
██║╚██╔╝██║██║   ██║██╔══██╗██║    ██╔══╝  ██║╚██╔╝██║██║   ██║██║     ██╔══██║   ██║   ██║   ██║██╔══██╗
██║ ╚═╝ ██║╚██████╔╝██████╗ ██║    ███████╗██║ ╚═╝ ██║╚██████╔╝███████╗██║  ██║   ██║   ╚██████╔╝██║  ██║
╚═╝     ╚═╝ ╚═════╝ ╚═╝ ╚═╝ ╚═╝    ╚══════╝╚═╝     ╚═╝ ╚═════╝ ╚══════╝╚═╝  ╚═╝   ╚═╝    ╚═════╝ ╚═╝  ╚═╝
	`);
	console.log(`Mobishare Web-Emulator running on http://localhost:${PORT}`);
});