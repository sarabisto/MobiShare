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
	let parcheggioPartenza, mezzo, startTime;
	
	if (i < 30) {
		//  domanda alta nel parcheggio 1
		parcheggioPartenza = 1;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const day = new Date(now.getTime() - Math.random() * 3 * 24 * 60 * 60 * 1000); // ultimi 3 giorni
		day.setHours(8 + Math.floor(Math.random() * 2)); // picco mattina
		startTime = new Date(day);
	} else if (i < 45) {
		// dmanda quasi nulla nel parcheggio 4
		parcheggioPartenza = 4;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const day = new Date(now.getTime() - Math.random() * 10 * 24 * 60 * 60 * 1000);
		day.setHours(14 + Math.floor(Math.random() * 3));
		startTime = new Date(day);
	} else if (i < 55) {
		// domanda alta nel parcheggio 3
		parcheggioPartenza = 3;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const weekend = new Date();
		weekend.setDate(weekend.getDate() - (weekend.getDay() - 6)); // sabato
		weekend.setHours(17 + Math.floor(Math.random() * 3));
		startTime = new Date(weekend);
	} else if (i < 70) {
		// sera intensa nel parcheggio 2
		parcheggioPartenza = 2;
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const evening = new Date();
		evening.setHours(19 + Math.floor(Math.random() * 3)); // tra 19 e 21
		startTime = new Date(evening);
	}
	else {
		parcheggioPartenza = parcheggiPossibili[Math.floor(Math.random() * parcheggiPossibili.length)];
		mezzo = mezziDisponibili[Math.floor(Math.random() * mezziDisponibili.length)];
		const day = new Date(now.getTime() - Math.random() * 30 * 24 * 60 * 60 * 1000);
		startTime = new Date(day);
	}
	
	const durataMinuti = Math.floor(Math.random() * 45) + 5;
	const endTime = new Date(startTime.getTime() + durataMinuti * 60 * 1000);
	const status = statoPossibili[Math.floor(Math.random() * statoPossibili.length)];
	const costo = parseFloat((Math.random() * 6 + 0.5).toFixed(2));
	
	return {
		userId: `user_${Math.ceil(Math.random() * 10)}`,
		mezzoId: Math.ceil(Math.random() * 20),
		mezzoTipo: mezzo.tipo,
		mezzoElettrico: mezzo.elettrico,
		parcheggioPartenza,
		parcheggioArrivo: parcheggiPossibili[Math.floor(Math.random() * parcheggiPossibili.length)],
		startTime,
		endTime,
		durataMinuti,
		costo,
		puntiCorsa: Number((costo * 0.1 + 1).toFixed(2)),
		status
	};
}

async function popolaDb() {
	const numRides = 90; //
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