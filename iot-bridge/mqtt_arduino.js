#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ======= CONFIGURAZIONE =======
const char* ssid = "Asia's Galaxy A53 5G";
const char* password = "qhsv9957";
const char* mqtt_server = "10.68.44.82";
const int   mqtt_port   = 1883;
const char* mqtt_user     = "arduino";
const char* mqtt_password = "arduino123";

WiFiClient espClient;
PubSubClient client(espClient);

unsigned long lastRequest = 0;
const unsigned long REQUEST_INTERVAL = 30000; // 30 secondi
bool listaRicevuta = false;

// ======= CALLBACK MQTT =======
void mqttCallback(char* topic, byte* payload, unsigned int length) {
	Serial.println("\n🎯 ========== MQTT CALLBACK ==========");
	Serial.print("📨 Topic: ");
	Serial.println(topic);
	
	if (length >= 2048) {
		Serial.println("⚠ Payload troppo grande, ignorato");
		return;
	}
	
	char message[length + 1];
	memcpy(message, payload, length);
	message[length] = '\0';
	
	Serial.print("💬 Contenuto: ");
	Serial.println(message);
	
	String t = String(topic);
	
	if (t == "mobishare/mezzi/lista_completa") {
		Serial.println("🚗 Lista completa ricevuta");
		processaListaMezzi(message);
		listaRicevuta = true;
	}
	else if (t == "mobishare/mezzi/stato") {
		Serial.println("🔄 Stato aggiornato");
		processaStatoMezzo(message);
	}
	else if (t == "test/echo") {
		Serial.println("📡 Echo di test ricevuto");
	}
	else {
		Serial.print("📢 Altro topic: ");
		Serial.println(t);
	}
	
	Serial.println("=====================================\n");
}

// ======= ELABORA LA LISTA MEZZI =======
void processaListaMezzi(const char* jsonMessage) {
	StaticJsonDocument<2048> doc;
	DeserializationError error = deserializeJson(doc, jsonMessage);
	
	if (error) {
		Serial.print("❌ Errore parsing JSON: ");
		Serial.println(error.c_str());
		return;
	}
	
	const char* tipo = doc["type"];
	if (!tipo || String(tipo) != "complete_list") {
		Serial.println("❌ Messaggio non riconosciuto come lista completa");
		return;
	}
	
	int count = doc["count"];
	const char* timestamp = doc["timestamp"];
	
	Serial.println("✅ LISTA COMPLETA MEZZI:");
	Serial.printf("📊 Numero mezzi: %d\n", count);
	Serial.printf("🕒 Timestamp: %s\n", timestamp);
	
	JsonArray vehicles = doc["vehicles"];
	for (JsonObject vehicle : vehicles) {
		int id = vehicle["id"];
		const char* stato = vehicle["stato"];
		int batteria = vehicle["batteria"] | -1;
		const char* tipo = vehicle["tipo"];
		bool isElettrico = vehicle["isElettrico"] | false;
		
		Serial.printf("🚗 Mezzo %d: %s", id, stato);
		if (batteria != -1) Serial.printf(" | 🔋 %d%%", batteria);
		Serial.printf(" | Tipo: %s%s\n", tipo, isElettrico ? " ⚡" : "");
	}
	
	Serial.println("====================================\n");
	controllaMezziDisponibili(vehicles);
}

// ======= CONTROLLO DISPONIBILITÀ =======
void controllaMezziDisponibili(JsonArray vehicles) {
	int disponibili = 0, inUso = 0, nonDisp = 0;
	
	for (JsonObject vehicle : vehicles) {
		String stato = vehicle["stato"].as<String>();
		if (stato == "Disponibile") disponibili++;
		else if (stato == "In uso") inUso++;
		else nonDisp++;
	}
	
	Serial.println("📊 RIEPILOGO STATI:");
	Serial.printf("   🟢 Disponibili: %d\n", disponibili);
	Serial.printf("   🔴 In uso: %d\n", inUso);
	Serial.printf("   ⚫ Non disponibili: %d\n\n", nonDisp);
}

// ======= GESTIONE STATO SINGOLO =======
void processaStatoMezzo(const char* jsonMessage) {
	StaticJsonDocument<512> doc;
	if (deserializeJson(doc, jsonMessage)) {
		Serial.println("⚠ Errore parsing stato mezzo");
		return;
	}
	
	int mezzoId = doc["mezzoId"];
	const char* stato = doc["stato"];
	const char* timestamp = doc["timestamp"];
	
	Serial.printf("🔄 Mezzo %d → %s (%s)\n", mezzoId, stato, timestamp);
}

// ======= CONNESSIONE MQTT =======
bool connectMQTT() {
	Serial.println("🔗 Connessione al broker MQTT...");
	
	String clientId = "ESP8266Client-" + String(random(0xffff), HEX);
	
	if (client.connect(clientId.c_str(), mqtt_user, mqtt_password)) {
		Serial.println("✅ MQTT connesso!");
		
		client.subscribe("mobishare/mezzi/lista_completa", 0);
		client.subscribe("mobishare/mezzi/stato", 0);
		client.subscribe("mobishare/mezzi/notifiche", 0);
		client.subscribe("test/echo", 0);
		
		Serial.println("📥 Sottoscrizioni completate");
		
		client.publish("system/request-vehicle-list", "request");
		Serial.println("📤 Lista mezzi richiesta");
		return true;
	}
	
	Serial.printf("❌ Connessione MQTT fallita (stato %d)\n", client.state());
	return false;
}

// ======= CONNESSIONE WiFi =======
void setupWiFi() {
	Serial.printf("🔌 Connessione a WiFi '%s'...\n", ssid);
	WiFi.begin(ssid, password);
	
	int retries = 0;
	while (WiFi.status() != WL_CONNECTED && retries < 40) {
		delay(500);
		Serial.print(".");
		retries++;
	}
	
	if (WiFi.status() == WL_CONNECTED)
		Serial.printf("\n✅ WiFi connesso! IP: %s\n", WiFi.localIP().toString().c_str());
	else
		Serial.println("\n❌ WiFi non connesso, ritento...");
}

// ======= SETUP =======
void setup() {
	Serial.begin(115200);
	delay(1000);
	
	Serial.println("\n🚀 ESP8266 MQTT - GESTIONE MEZZI");
	Serial.println("==========================================");
	
	setupWiFi();
	client.setServer(mqtt_server, mqtt_port);
	client.setCallback(mqttCallback);
	client.setBufferSize(2048);
	client.setKeepAlive(15);
	client.setSocketTimeout(15);
	
	connectMQTT();
}

// ======= LOOP PRINCIPALE =======
void loop() {
	if (WiFi.status() != WL_CONNECTED) {
		setupWiFi();
	}
	
	if (!client.connected()) {
		Serial.println("⚠ Riconnessione MQTT...");
		connectMQTT();
	}
	
	client.loop();
	delay(50);
}