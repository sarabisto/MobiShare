const admin = require('firebase-admin');
const serviceAccount = require('./serviceAccountKey.json');

admin.initializeApp({
	credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

function randomRide(i) {
	const parcheggiPossibili = [1, 2, 3, 4];
	const mezziDisponibili = [
		{tipo: 'Monopattino Elettrico', elettrico: true},
		{tipo: 'Bicicletta Elettrica', elettrico: true},
		{tipo: 'Bicicletta', elettrico: false}
	];
	
	const now = new Date();
	const statoPossibili = ['completata', 'completata_automatica'];
	
	const parcheggioPartenza = parcheggiPossibili[i % parcheggiPossibili.length];
	const mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
	
	const day = new Date(now.getTime() - Math.random() * 30 * 24 * 60 * 60 * 1000);
	day.setHours(randomHour());
	const startTime = new Date(day);
	
	const durataMinuti = Math.floor(Math.random() * 45) + 5;
	const endTime = new Date(startTime.getTime() + durataMinuti * 60 * 1000);
	const status = statoPossibili[Math.floor(Math.random() * statoPossibili.length)];
	const costo = parseFloat((Math.random() * 6 + 0.5).toFixed(2));
	
	const parcheggioArrivo = parcheggiPossibili[Math.floor(Math.random() * parcheggiPossibili.length)];
	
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

function randomHour() {
	const r = Math.random();
	if (r < 0.5) return 8 + Math.floor(Math.random() * 6); // 8–13 mattina (50%)
	if (r < 0.85) return 14 + Math.floor(Math.random() * 5); // 14–18 pomeriggio (35%)
	return 19 + Math.floor(Math.random() * 5); // 19–23 sera (15%)
}
async function popolaDb() {
	const numRides = 85;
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