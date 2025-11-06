const admin = require('firebase-admin');
const serviceAccount = require('./serviceAccountKey.json');

admin.initializeApp({
	credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();
const parcheggiDisponibili = [1, 2, 3, 4];
const mezziDisponibili = [
	{ tipo: 'Monopattino Elettrico', elettrico: true },
	{ tipo: 'Bicicletta Elettrica', elettrico: true },
	{ tipo: 'Bicicletta', elettrico: false }
];
const stati = ['completata', 'completata_automatica'];

function randomRide() {
	const { startTime, parcheggioPartenza } = randomDateTimeAndParking();
	
	const durataMinuti = Math.floor(Math.random() * 45) + 5;
	const endTime = new Date(startTime.getTime() + durataMinuti * 60 * 1000);
	const status = stati[Math.floor(Math.random() * stati.length)];
	const costo = parseFloat((Math.random() * 6 + 0.5).toFixed(2));
	const parcheggioArrivo = parcheggiDisponibili[Math.floor(Math.random() * parcheggiDisponibili.length)];
	const mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
	
	return {
		userId: `user_${Math.ceil(Math.random() * 10)}`,
		mezzoId: Math.ceil(Math.random() * 20),
		mezzoTipo: mezzo.tipo,
		mezzoElettrico: mezzo.elettrico,
		parcheggioPartenza,
		parcheggioArrivo,
		startTime,
		endTime,
		durataMinuti,
		costo,
		puntiCorsa: Number((costo * 0.1 + 1).toFixed(2)),
		status
	};
}

function randomDateTimeAndParking() {
	const now = new Date();
	const dayOffset = Math.floor(Math.random() * 21);
	const day = new Date(now);
	day.setDate(now.getDate() - dayOffset);
	
	const r = Math.random();
	let hour;
	let hourWeight;
	let parcheggioPartenza;
	
	if (r < 0.35) { // 35% Mattina (7-12)
		hour = 7 + Math.floor(Math.random() * 6); // 7–12
		hourWeight = 'Mattina';
	} else if (r < 0.65) { // 30% Pomeriggio (12-18)
		hour = 12 + Math.floor(Math.random() * 6); // 12–17
		hourWeight = 'Pomeriggio';
	} else if (r < 0.90) { // 25% Sera (18-23)
		hour = 18 + Math.floor(Math.random() * 6); // 18–23
		hourWeight = 'Sera';
	} else { // 10% Notte (0-6)
		hour = Math.floor(Math.random() * 6); // 0–5
		hourWeight = 'Notte';
	}
	
	const p = Math.random();
	
	if (hourWeight === 'Mattina' || hourWeight === 'Pomeriggio') {
		// Parcheggi vicini ad uffici/stazioni (ID 1 e 2) più popolari
		if (p < 0.45) parcheggioPartenza = 1; // Asia (Alto Mattina)
		else if (p < 0.85) parcheggioPartenza = 2; // Giulia (Alto Pomeriggio)
		else if (p < 0.95) parcheggioPartenza = 3; // Magenta
		else parcheggioPartenza = 4; // Matteo
	} else if (hourWeight === 'Sera') {
		// Parcheggi più popolari
		if (p < 0.5) parcheggioPartenza = 3; // Magenta (Molto Alto Sera)
		else if (p < 0.75) parcheggioPartenza = 4; // Matteo
		else if (p < 0.9) parcheggioPartenza = 2; // Giulia
		else parcheggioPartenza = 1; // Asia
	} else { // Notte
		// Domanda distribuita ma bassa in generale
		if (p < 0.35) parcheggioPartenza = 3;
		else if (p < 0.65) parcheggioPartenza = 4;
		else if (p < 0.85) parcheggioPartenza = 1;
		else parcheggioPartenza = 2;
	}
	
	day.setHours(hour);
	day.setMinutes(Math.floor(Math.random() * 60));
	day.setSeconds(Math.floor(Math.random() * 60));
	
	return { startTime: day, parcheggioPartenza };
}

async function popolaDb() {
	const numRides = 1000;
	console.log(`Creazione di ${numRides} corse d'esempio...`);
	
	const batch = db.batch();
	const ridesRef = db.collection('rides');
	
	for (let i = 0; i < numRides; i++) {
		const ride = randomRide(i);
		const docRef = ridesRef.doc();
		batch.set(docRef, ride);
	}
	
	await batch.commit();
	console.log('Popolamento completato con successo!');
	process.exit(0);
}

popolaDb().catch(err => {
	console.error('Errore nella popolazione:', err);
	process.exit(1);
});