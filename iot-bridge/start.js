const { startMqttServer } = require('./mqtt-server');

console.log('Starting MQTT server...');
startMqttServer();
console.log('MQTT server started');
