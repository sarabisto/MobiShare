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
	const statoPossibili = ['completata', 'completata_automatica', 'annullata'];
	let parcheggioPartenza, mezzo, startTime;
	
	if (i < 30) {
		//  Caso Domanda ALTISSIMA nel parcheggio 1
		parcheggioPartenza = 1;
		mezzo = mezziDisponibili[0]; // Monopattino Elettrico
		const day = new Date(now.getTime() - Math.random() * 3 * 24 * 60 * 60 * 1000); // ultimi 3 giorni
		day.setHours(8 + Math.floor(Math.random() * 2)); // picco mattina
		startTime = new Date(day);
	} else if (i < 45) {
		//  Caso Domanda quasi nulla nel parcheggio 4
		parcheggioPartenza = 4;
		mezzo = mezziDisponibili[2]; // Bicicletta classica
		const day = new Date(now.getTime() - Math.random() * 10 * 24 * 60 * 60 * 1000);
		day.setHours(14 + Math.floor(Math.random() * 3));
		startTime = new Date(day);
	} else if (i < 55) {
		// Caso Weekend intenso nel parcheggio 3
		parcheggioPartenza = 3;
		mezzo = mezziDisponibili[1]; // Bicicletta Elettrica
		const weekend = new Date();
		weekend.setDate(weekend.getDate() - (weekend.getDay() - 6)); // sabato
		weekend.setHours(17 + Math.floor(Math.random() * 3));
		startTime = new Date(weekend);
	} else {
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
	const numRides = 60; // <-- quante corse creare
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