#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <IRremoteESP8266.h>
#include <IRrecv.h>
#include <IRutils.h>

// ======= CONFIGURAZIONE =======
const char* ssid = "Asia's Galaxy A53 5G";
const char* password = "qhsv9957";
const char* mqtt_server = "10.68.44.82";
const int   mqtt_port   = 1883;
const char* mqtt_user     = "arduino";
const char* mqtt_password = "arduino123";

// ======= CONFIGURAZIONE IR =======
const uint16_t RECV_PIN = 4; 
IRrecv irrecv(RECV_PIN);
decode_results results;

// ======= CONFIGURAZIONE LED =======
const int LED_ROSSO = D5;   
const int LED_GIALLO = D6;  
const int LED_VERDE = D7;   

// ======= MAPPING TASTI IR =======
const uint32_t TASTI_IR[] = {
  0xFF30CF, // 1
  0xFF18E7, // 2
  0xFF7A85, // 3
  0xFF10EF, // 4
  0xFF38C7, // 5
  0xFF5AA5, // 6
  0xFF42BD, // 7
  0xFF4AB5, // 8
  0xFF52AD  // 9
};

WiFiClient espClient;
PubSubClient client(espClient);

unsigned long lastRequest = 0;
const unsigned long REQUEST_INTERVAL = 30000; // 30 secondi
bool listaRicevuta = false;
DynamicJsonDocument docLista(2048); // Documento per memorizzare la lista
int mezzoSelezionato = -1; // -1 significa nessun mezzo selezionato

// ======= GESTIONE LED BATTERIA =======
void aggiornaLEDBatteria(int batteria) {
  // Spegni tutti i LED
  digitalWrite(LED_ROSSO, LOW);
  digitalWrite(LED_GIALLO, LOW);
  digitalWrite(LED_VERDE, LOW);
  
  if (batteria < 25) {
    digitalWrite(LED_ROSSO, HIGH);
    Serial.printf("🔴 Batteria: %d%% - LED ROSSO\n", batteria);
  } else if (batteria >= 25 && batteria <= 75) {
    digitalWrite(LED_GIALLO, HIGH);
    Serial.printf("🟡 Batteria: %d%% - LED GIALLO\n", batteria);
  } else if (batteria > 75) {
    digitalWrite(LED_VERDE, HIGH);
    Serial.printf("🟢 Batteria: %d%% - LED VERDE\n", batteria);
  }
}

// ======= LAMPEGGIO LED (batteria non disponibile) =======
void lampeggiaLED() {
  for (int i = 0; i < 3; i++) {
    digitalWrite(LED_ROSSO, HIGH);
    digitalWrite(LED_GIALLO, HIGH);
    digitalWrite(LED_VERDE, HIGH);
    delay(200);
    digitalWrite(LED_ROSSO, LOW);
    digitalWrite(LED_GIALLO, LOW);
    digitalWrite(LED_VERDE, LOW);
    delay(200);
  }
}

// ======= GESTIONE TASTI IR =======
void gestisciTastoIR(uint32_t codice) {
  Serial.printf("\n🎯 Codice IR ricevuto: 0x%X\n", codice);
  
  for (int i = 0; i < 6; i++) { // Solo primi 6 tasti
    if (codice == TASTI_IR[i]) {
      int numeroTasto = i + 1;
      Serial.printf("✅ Tasto %d riconosciuto\n", numeroTasto);
      
      if (!listaRicevuta) {
        Serial.println("❌ Lista mezzi non ancora ricevuta");
        lampeggiaLED();
        return;
      }
      
      if (!docLista.containsKey("vehicles")) {
        Serial.println("❌ Lista mezzi non valida");
        return;
      }
      
      JsonArray vehicles = docLista["vehicles"];
      if (numeroTasto <= vehicles.size()) {
        selezionaMezzo(numeroTasto - 1); // -1 perché l'array parte da 0
      } else {
        Serial.printf("❌ Mezzo %d non presente nella lista (solo %d mezzi)\n", numeroTasto, vehicles.size());
        lampeggiaLED();
      }
      return;
    }
  }
  Serial.printf("❓ Codice IR non riconosciuto: 0x%X\n", codice);
}

// ======= SELEZIONE MEZZO =======
void selezionaMezzo(int indice) {
  JsonArray vehicles = docLista["vehicles"];
  
  if (indice < 0 || indice >= vehicles.size()) {
    Serial.printf("❌ Indice mezzo non valido: %d (max: %d)\n", indice, vehicles.size() - 1);
    return;
  }
  
  JsonObject vehicle = vehicles[indice];
  int id = vehicle["id"];
  const char* stato = vehicle["stato"];
  int batteria = vehicle["batteria"] | -1;
  const char* tipo = vehicle["tipo"];
  bool isElettrico = vehicle["isElettrico"] | false;
  
  mezzoSelezionato = id;
  
  Serial.println("\n✅ MEZZO SELEZIONATO:");
  Serial.printf("   🆔 ID: %d\n", id);
  Serial.printf("   📍 Stato: %s\n", stato);
  Serial.printf("   🔋 Batteria: %d%%\n", batteria);
  Serial.printf("   🚗 Tipo: %s\n", tipo);
  Serial.printf("   ⚡ Elettrico: %s\n", isElettrico ? "Sì" : "No");
  
  // Aggiorna LED in base alla batteria
  if (batteria != -1) {
    aggiornaLEDBatteria(batteria);
  } else {
    // Se batteria non disponibile, lampeggia tutti i LED
    Serial.println("⚠ Batteria non disponibile");
    lampeggiaLED();
  }
}

// ======= CALLBACK MQTT =======
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  Serial.println("\n🎯 ========== MQTT CALLBACK ==========");
  Serial.print("📨 Topic: ");
  Serial.println(topic);

  // Controllo dimensione payload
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
  DeserializationError error = deserializeJson(docLista, jsonMessage);

  if (error) {
    Serial.print("❌ Errore parsing JSON: ");
    Serial.println(error.c_str());
    return;
  }

  const char* tipo = docLista["type"];
  if (!tipo || String(tipo) != "complete_list") {
    Serial.println("❌ Messaggio non riconosciuto come lista completa");
    return;
  }

  int count = docLista["count"];
  const char* timestamp = docLista["timestamp"];

  Serial.println("✅ LISTA COMPLETA MEZZI:");
  Serial.printf("📊 Numero mezzi: %d\n", count);
  Serial.printf("🕒 Timestamp: %s\n", timestamp);

  JsonArray vehicles = docLista["vehicles"];
  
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
// ======= GESTIONE STATO SINGOLO =======
void processaStatoMezzo(const char* jsonMessage) {
  StaticJsonDocument<512> doc;
  if (deserializeJson(doc, jsonMessage)) {
    Serial.println("⚠ Errore parsing stato mezzo");
    return;
  }

  int mezzoId = doc["mezzoId"];
  const char* nuovoStato = doc["stato"];
  const char* timestamp = doc["timestamp"];

  Serial.printf("🔄 Mezzo %d → %s (%s)\n", mezzoId, nuovoStato, timestamp);
  
  // **AGGIORNA LA LISTA LOCALE** con il nuovo stato
  if (listaRicevuta && docLista.containsKey("vehicles")) {
    JsonArray vehicles = docLista["vehicles"];
    bool aggiornato = false;
    
    for (JsonObject vehicle : vehicles) {
      if (vehicle["id"] == mezzoId) {
        const char* vecchioStato = vehicle["stato"];
        
        // Aggiorna lo stato del mezzo nella lista locale
        vehicle["stato"] = nuovoStato;
        aggiornato = true;
        
        Serial.printf("✅ Lista locale aggiornata - Mezzo %d: %s → %s\n", 
                     mezzoId, vecchioStato, nuovoStato);
        
        // Se è il mezzo selezionato, aggiorna anche i LED
        if (mezzoSelezionato == mezzoId) {
          int batteria = vehicle["batteria"] | -1;
          if (batteria != -1) {
            aggiornaLEDBatteria(batteria);
            Serial.printf("🔋 Batteria aggiornata: %d%%\n", batteria);
          }
          
          // Mostra stato aggiornato del mezzo selezionato
          Serial.println("\n📢 MEZZO SELEZIONATO AGGIORNATO:");
          Serial.printf("   🆔 ID: %d\n", mezzoId);
          Serial.printf("   📍 Nuovo Stato: %s\n", nuovoStato);
          Serial.printf("   🔋 Batteria: %d%%\n", batteria);
        }
        break;
      }
    }
    
    if (!aggiornato) {
      Serial.printf("⚠ Mezzo %d non trovato nella lista locale\n", mezzoId);
    }
  } else {
    Serial.println("⚠ Lista locale non disponibile per l'aggiornamento");
  }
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
// ======= SETUP =======
void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println("\n🚀 ESP8266 MQTT - GESTIONE MEZZI CON IR");
  Serial.println("==========================================");

  // Inizializza IR
  irrecv.enableIRIn();
  Serial.println("📟 Ricevitore IR inizializzato");

  // Inizializza LED
  pinMode(LED_ROSSO, OUTPUT);
  pinMode(LED_GIALLO, OUTPUT);
  pinMode(LED_VERDE, OUTPUT);
  digitalWrite(LED_ROSSO, LOW);
  digitalWrite(LED_GIALLO, LOW);
  digitalWrite(LED_VERDE, LOW);
  Serial.println("💡 LED inizializzati");

  // Mostra mappatura tasti
  Serial.println("\n🎮 MAPPATURA TASTI IR:");
  for (int i = 0; i < 6; i++) {
    Serial.printf("   %d → 0x%X\n", i + 1, TASTI_IR[i]);
  }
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

  // Gestione IR
  if (irrecv.decode(&results)) {
    if (!results.repeat && results.value != 0xFFFFFFFF) { // Ignora ripetizioni e codici vuoti
      gestisciTastoIR(results.value);
    }
    irrecv.resume();
  }

  delay(50);
}