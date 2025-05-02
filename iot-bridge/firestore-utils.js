const admin = require('firebase-admin');

async function updateVehicleStatus(vehicleId, statusData) {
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
}

module.exports = {
	updateVehicleStatus
};
