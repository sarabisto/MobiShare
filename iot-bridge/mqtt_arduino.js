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

// ======= CALLBACK PER LA LISTA MEZZI =======
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  Serial.println("\n🎯 ========== MQTT CALLBACK ATTIVATA! ==========");
  Serial.print("📨 Topic: ");
  Serial.println(topic);
  
  // Crea buffer per il payload
  char message[length + 1];
  memcpy(message, payload, length);
  message[length] = '\0';
  
  Serial.print("💬 Contenuto: ");
  Serial.println(message);
  
  // **GESTIONE LISTA COMPLETA MEZZI**
  if (String(topic) == "mobishare/mezzi/lista_completa") {
    Serial.println("🚗 ========== LISTA MEZZI RICEVUTA! ==========");
    processaListaMezzi(message);
    listaRicevuta = true;
  }
  
  // **GESTIONE ALTRI TOPIC**
  else if (String(topic) == "test/echo") {
    Serial.println("📡 Messaggio di test ricevuto");
  }
  
  else if (String(topic) == "mobishare/mezzi/stato") {
    Serial.println("🔄 Stato mezzo aggiornato");
    processaStatoMezzo(message);
  }
  
  else {
    Serial.print("📢 Altro topic: ");
    Serial.println(topic);
  }
  
  Serial.println("=============================================\n");
}

// ======= ELABORA LA LISTA MEZZI =======
void processaListaMezzi(const char* jsonMessage) {
  Serial.println("📋 Elaborazione lista mezzi...");
  
  // Parsing del JSON
  StaticJsonDocument<2048> doc;
  DeserializationError error = deserializeJson(doc, jsonMessage);
  
  if (error) {
    Serial.print("❌ Errore parsing JSON: ");
    Serial.println(error.c_str());
    return;
  }
  
  // Verifica il tipo di messaggio
  const char* tipo = doc["type"];
  if (tipo && String(tipo) == "complete_list") {
    int count = doc["count"];
    const char* timestamp = doc["timestamp"];
    
    Serial.println("✅ LISTA COMPLETA MEZZI:");
    Serial.print("📊 Numero mezzi: ");
    Serial.println(count);
    Serial.print("🕒 Timestamp: ");
    Serial.println(timestamp);
    Serial.println("----------------------------------------");
    
    // Elabora ogni veicolo
    JsonArray vehicles = doc["vehicles"];
    for (JsonObject vehicle : vehicles) {
      int id = vehicle["id"];
      const char* stato = vehicle["stato"];
      int batteria = vehicle["batteria"] | -1;
      const char* tipo = vehicle["tipo"];
      bool isElettrico = vehicle["isElettrico"] | false;
      
      Serial.print("🚗 Mezzo ");
      Serial.print(id);
      Serial.print(": ");
      Serial.print(stato);
      
      if (batteria != -1) {
        Serial.print(" | Batteria: ");
        Serial.print(batteria);
        Serial.print("%");
      }
      
      Serial.print(" | Tipo: ");
      Serial.print(tipo);
      
      if (isElettrico) {
        Serial.print(" ⚡");
      }
      
      Serial.println();
    }
    Serial.println("========================================\n");
    
    // **Fai qualcosa con la lista (es. controlla disponibilità)**
    controllaMezziDisponibili(vehicles);
    
  } else {
    Serial.println("❌ Messaggio non riconosciuto come lista completa");
  }
}

// ======= CONTROLLA MEZZI DISPONIBILI =======
void controllaMezziDisponibili(JsonArray vehicles) {
  Serial.println("🔍 Controllo mezzi disponibili...");
  int disponibili = 0;
  int inUso = 0;
  int nonDisponibili = 0;
  
  for (JsonObject vehicle : vehicles) {
    const char* stato = vehicle["stato"];
    
    if (String(stato) == "Disponibile") {
      disponibili++;
      int id = vehicle["id"];
      Serial.print("   ✅ Mezzo ");
      Serial.print(id);
      Serial.println(" è DISPONIBILE");
    }
    else if (String(stato) == "In uso") {
      inUso++;
    }
    else if (String(stato) == "Non disponibile") {
      nonDisponibili++;
    }
  }
  
  Serial.println("📊 RIEPILOGO STATI:");
  Serial.print("   🟢 Disponibili: ");
  Serial.println(disponibili);
  Serial.print("   🔴 In uso: ");
  Serial.println(inUso);
  Serial.print("   ⚫ Non disponibili: ");
  Serial.println(nonDisponibili);
  Serial.println();
}

// ======= GESTIONE STATO SINGOLO MEZZO =======
void processaStatoMezzo(const char* jsonMessage) {
  StaticJsonDocument<512> doc;
  DeserializationError error = deserializeJson(doc, jsonMessage);
  
  if (!error) {
    int mezzoId = doc["mezzoId"];
    const char* stato = doc["stato"];
    const char* timestamp = doc["timestamp"];
    
    Serial.print("🔄 Aggiornamento mezzo ");
    Serial.print(mezzoId);
    Serial.print(" -> ");
    Serial.println(stato);
  }
}

// ======= CONNESSIONE MQTT =======
bool connectMQTT() {
  Serial.println("🔗 Connessione MQTT...");
  
  String clientId = "ESP8266Client-";
  clientId += String(random(0xffff), HEX);
  
  if (client.connect(clientId.c_str(), mqtt_user, mqtt_password)) {
    Serial.println("✅ CONNESSO AL BROKER");
    
    // **SOTTOSCRIZIONE TOPIC ESSENZIALI**
    client.subscribe("mobishare/mezzi/lista_completa");
    client.subscribe("mobishare/mezzi/stato");
    client.subscribe("mobishare/mezzi/notifiche");
    client.subscribe("test/echo");
    
    Serial.println("📥 Sottoscritto a:");
    Serial.println("   - mobishare/mezzi/lista_completa");
    Serial.println("   - mobishare/mezzi/stato");
    Serial.println("   - mobishare/mezzi/notifiche");
    
    // **RICHEDI IMMEDIATAMENTE LA LISTA**
    client.publish("system/request-vehicle-list", "request");
    Serial.println("📤 Richiesta lista inviata a system/request-vehicle-list");
    
    return true;
  } else {
    Serial.print("❌ Connessione fallita: ");
    Serial.println(client.state());
    return false;
  }
}

void setupWiFi() {
  Serial.println("🔌 Connessione WiFi...");
  WiFi.begin(ssid, password);
  
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\n✅ WiFi connesso");
}

void setup() {
  Serial.begin(115200);
  delay(1000);
  
  Serial.println("\n🚀 ESP8266 MQTT - GESTIONE MEZZI");
  Serial.println("==========================================");
  
  setupWiFi();
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
  client.setBufferSize(2048); // Buffer più grande per JSON
  
  connectMQTT();
}

void loop() {
  if (!client.connected()) {
    Serial.println("⚠ Riconnessione MQTT...");
    connectMQTT();
  }
  client.loop();

  // **RICHEDI LISTA OGNI 30 SECONDI**
  if (millis() - lastRequest > REQUEST_INTERVAL) {
    if (client.connected()) {
      client.publish("system/request-vehicle-list", "request");
      Serial.println("📤 [AUTO-REQUEST] Richiesta lista mezzi");
      lastRequest = millis();
    }
  }
  
  delay(100);
}