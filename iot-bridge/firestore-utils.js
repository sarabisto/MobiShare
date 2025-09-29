const admin = require('firebase-admin');

/*async function updateVehicleStatus(vehicleId, statusData) {
	try {
		const updateData = {
			...statusData,
			lastUpdated: admin.firestore.FieldValue.serverTimestamp()
		};
		
		await admin.firestore().collection('vehicles')
		.doc(vehicleId)
		.update({
			status: updateData
		});
		
		console.log(`Vehicle ${vehicleId} status updated`);
		return true;
	} catch (error) {
		console.error(`Error updating vehicle ${vehicleId} status:`, error);
		return false;
	}
}*/

async function getVehicleCount() {
	try {
		const snapshot = await admin.firestore().collection('mezzi').get();
		console.log('numeroveicoli',snapshot.size);
		return snapshot.size; // numero di veicoli
	} catch (err) {
		console.error('Errore nel recupero dei veicoli:', err);
		return 0;
	}
}

async function getElectricVehicles() {
	try {
		const snapshot = await admin.firestore().collection('mezzi').get();
		const vehicles = [];
		
		snapshot.forEach(doc => {
			const data = doc.data();
			vehicles.push({
				id: doc.id,
				isElettrico: data.isElettrico || false,
				batteria: data.batteria ?? 0
			});
		});
		
		return vehicles;
	} catch (err) {
		console.error('Errore recupero veicoli:', err);
		return [];
	}
}

module.exports = {
	/*updateVehicleStatus,*/
	getVehicleCount,
	getElectricVehicles
};
