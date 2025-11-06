const admin = require('firebase-admin');
const serviceAccount = require('./serviceAccountKey.json');

admin.initializeApp({
	credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

function randomRide(i) {
	const parcheggiDisponibili = [1, 2, 3, 4];
	const mezziDisponibili = [
		{ tipo: 'Monopattino Elettrico', elettrico: true },
		{ tipo: 'Bicicletta Elettrica', elettrico: true },
		{ tipo: 'Bicicletta', elettrico: false }
	];
	const statiPossibili = ['completata', 'completata_automatica'];
	const now = new Date();
	const threeWeeksAgo = new Date(now.getTime() - 21 * 24 * 60 * 60 * 1000);
	
	let parcheggioPartenza, mezzo, startTime;
	
	if (i < 25) {
		//domanda alta nel parcheggio 1 (mattina)
		parcheggioPartenza = 1;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const dayTime = threeWeeksAgo.getTime() + Math.random() * (now.getTime() - threeWeeksAgo.getTime());
		startTime = new Date(dayTime);
		startTime.setHours(7 + Math.floor(Math.random() * 3)); // 7–10
	} else if (i < 35) {
		//domanda quasi nulla nel parcheggio 4 (pomeriggio)
		parcheggioPartenza = 4;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const dayTime = threeWeeksAgo.getTime() + Math.random() * (now.getTime() - threeWeeksAgo.getTime());
		startTime = new Date(dayTime);
		startTime.setHours(13 + Math.floor(Math.random() * 4)); // 13–17
	} else if (i < 45) {
		//domanda alta nel parcheggio 3 (weekend pomeriggio-sera)
		parcheggioPartenza = 3;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const dayTime = threeWeeksAgo.getTime() + Math.random() * (now.getTime() - threeWeeksAgo.getTime());
		startTime = new Date(dayTime);
		startTime.setHours(17 + Math.floor(Math.random() * 4)); // 17–21
	} else if (i < 70) {
		// Sera intensa nel parcheggio 2
		parcheggioPartenza = 2;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const dayTime = threeWeeksAgo.getTime() + Math.random() * (now.getTime() - threeWeeksAgo.getTime());
		startTime = new Date(dayTime);
		startTime.setHours(19 + Math.floor(Math.random() * 3)); // 19–22
	} else if (i < 85) {
		// Corse notturne occasionali
		parcheggioPartenza = parcheggiDisponibili[Math.floor(Math.random() * parcheggiDisponibili.length)];
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const dayTime = threeWeeksAgo.getTime() + Math.random() * (now.getTime() - threeWeeksAgo.getTime());
		startTime = new Date(dayTime);
		startTime.setHours(Math.floor(Math.random() * 5)); // 0–4
	} else {
		// Corse casuali
		parcheggioPartenza = parcheggiDisponibili[Math.floor(Math.random() * parcheggiDisponibili.length)];
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const dayTime = threeWeeksAgo.getTime() + Math.random() * (now.getTime() - threeWeeksAgo.getTime());
		startTime = new Date(dayTime);
		startTime.setHours(Math.floor(Math.random() * 24)); // 0–23
	}
	
	const durataMinuti = Math.floor(Math.random() * 45) + 5;
	const endTime = new Date(startTime.getTime() + durataMinuti * 60 * 1000);
	const status = statiPossibili[Math.floor(Math.random() * statiPossibili.length)];
	const costo = parseFloat((Math.random() * 6 + 0.5).toFixed(2));
	
	return {
		userId: `user_${Math.ceil(Math.random() * 10)}`,
		mezzoId: Math.ceil(Math.random() * 20),
		mezzoTipo: mezzo.tipo,
		mezzoElettrico: mezzo.elettrico,
		parcheggioPartenza,
		parcheggioArrivo: parcheggiDisponibili[Math.floor(Math.random() * parcheggiDisponibili.length)],
		startTime,
		endTime,
		durataMinuti,
		costo,
		puntiCorsa: Number((costo * 0.1 + 1).toFixed(2)),
		status
	};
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