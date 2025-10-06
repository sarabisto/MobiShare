const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mqtt = require('mqtt');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

const MQTT_HOST = process.env.MQTT_HOST || 'localhost';
const MQTT_PORT = process.env.MQTT_PORT || 1883;

const vehicles = new Map();

const { updateMezzoLight } = require('./iot-bridge/emulator-utils');

const mqttClient = mqtt.connect(`mqtt://${MQTT_HOST}:${MQTT_PORT}`, {
	username: 'dashboard',
	password: process.env.MQTT_DASHBOARD_PASSWORD || 'dashboard123'
});

mqttClient.on('connect', () => {
	console.log('✅ Dashboard connessa al broker MQTT');
	
	mqttClient.subscribe([
		'mobishare/mezzi/stato',
		'mobishare/mezzi/comando',
		'mobishare/mezzi/notifiche',
		'mobishare/mezzi/prenotazione',
		'mobishare/mezzi/risposta'
	], (err) => {
		if (err) console.error('Errore sottoscrizione:', err);
		else {
			requestInitialState();
		}
	});
});

function requestInitialState() {
	const request = {
		type: 'initial_state_request',
		timestamp: new Date().toISOString(),
		source: 'dashboard'
	};
	mqttClient.publish('system/request-initial-state', JSON.stringify(request));
}

mqttClient.on('message', (topic, message) => {
	console.log(`MQTT messaggio ricevuto su topic: ${topic}`);
	
	if (topic === 'mobishare/mezzi/stato') {
		try {
			const data = JSON.parse(message.toString());
			console.log(`mobishare/mezzi/stato: Dettagli messaggio:`, data);
			updateVehicleState(data);
		} catch (error) {
			console.error('Errore elaborazione mesaggio:', error);
		}
	}
});

async function updateVehicleState(data) {
	const { mezzoId, stato, batteria} = data;
	
	if (!vehicles.has(mezzoId)) {
		console.log(`➕ Nuovo veicolo rilevato: ${mezzoId}`);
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
	vehicle.stato = stato;
	vehicle.batteria = batteria !== undefined ? batteria : vehicle.batteria;
	vehicle.ultimoAggiornamento = new Date();
	
	updateVehicleLight(mezzoId, stato);
	
	updateMezzoLight(mezzoId, stato).catch(err => {
		console.error(`Errore aggiornamento Hue per mezzo ${mezzoId}:`, err.message);
	});
	
	io.emit('vehicle-update', Array.from(vehicles.values()));
	
	if (oldState !== stato) {
		console.log(`🎨 Veicolo ${mezzoId} cambiato: ${oldState} → ${stato}`);
	}
}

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

app.set('view engine', 'ejs');
app.use(express.static(path.join(__dirname, 'public-emulator')));
app.set('views', path.join(__dirname, 'views-emulator'));

app.get('/', (req, res) => {
	res.render('dashboard', {
		title: 'MobiShare - Vehicle Lights',
		vehicles: Array.from(vehicles.values())
	});
});

app.post('/mezzo/:id/blocca', (req, res) => {
    const mezzoId = req.params.id;
    const vehicle = vehicles.get(Number(mezzoId));

    if (!vehicle) {
        return res.status(404).send('Mezzo non trovato');
    }
    if (vehicle.stato !== 'Disponibile') {
        return res.status(400).send('Il mezzo non è nello stato Disponibile');
    }

    // Pubblica comando blocco su MQTT
    const comando = {
        action: 'blocca',
        mezzoId: Number(mezzoId),
        timestamp: new Date().toISOString()
    };
    mqttClient.publish('mobishare/mezzi/comando', JSON.stringify(comando));
    return res.send('Comando blocco inviato');
});

app.post('/mezzo/:id/sblocca', (req, res) => {
    const mezzoId = req.params.id;
    const vehicle = vehicles.get(Number(mezzoId));

    if (!vehicle) {
        return res.status(404).send('Mezzo non trovato');
    }
    if (vehicle.stato !== 'Non disponibile') {
        return res.status(400).send('Il mezzo non è nello stato Non disponibile');
    }

    // Pubblica comando sblocco su MQTT
    const comando = {
        action: 'sblocca',
        mezzoId: Number(mezzoId),
        timestamp: new Date().toISOString()
    };
    mqttClient.publish('mobishare/mezzi/comando', JSON.stringify(comando));
    return res.send('Comando sblocco inviato');
});

io.on('connection', (socket) => {
	console.log('🌐 Client web connesso');
	
	socket.emit('vehicle-update', Array.from(vehicles.values()));
	
	socket.on('disconnect', () => {
		console.log('🌐 Client web disconnesso');
	});
});

io.on('vehicle-update', (vehicles) => {
	console.log("📥 vehicle-update ricevuto:", vehicles);
});


const PORT = process.env.EMULATOR_PORT || 3001;
server.listen(PORT, () => {
	console.log(`🚀 Vehicle Lights Dashboard: http://localhost:${PORT}`);
});