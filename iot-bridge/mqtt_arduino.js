#include <ESP8266WiFi.h>
#include <PubSubClient.h>

// Configura WiFi
const char* ssid = "Asia's Galaxy A53 5G";
const char* password = "qhsv9957";

const char* mqtt_server = "192.168.1.100"; 
const int mqtt_port = 3002;

// Configura MQTT
const char* mqtt_server = "10.68.44.82";
const int mqtt_port = 1883;

WiFiClient espClient;
PubSubClient client(espClient);

void setupWiFi() {
  Serial.print("Connessione WiFi...");
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println(" WiFi connesso");
  Serial.print("IP: ");
  Serial.println(WiFi.localIP());
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String message = "";
  for (int i = 0; i < length; i++) {
    message += (char)payload[i];
  }
  Serial.print("Ricevuto [");
  Serial.print(topic);
  Serial.print("]: ");
  Serial.println(message);
}

void connectMQTT() {
  Serial.println("Tentativo connessione MQTT...");
  Serial.print("Server: ");
  Serial.println(mqtt_server);
  Serial.print("Porta: ");
  Serial.println(mqtt_port);
  
  int tentativi = 0;
  while (!client.connected()) {
    tentativi++;
    Serial.print("Tentativo MQTT #");
    Serial.println(tentativi);
    
    if (client.connect("ESP8266Client", mqtt_user, mqtt_password)) {
      Serial.println("✅ MQTT CONNESSO!");
      client.subscribe("mobishare/mezzi/lista_completa");
      Serial.println("✅ Sottoscritto ai topics");
    } else {
      Serial.print("❌ MQTT fallito, codice: ");
      Serial.println(client.state());
      Serial.println("Riprovo in 5 secondi...");
      delay(5000);
    }
    
    if (tentativi > 10) {
      Serial.println("❌ Troppi tentativi MQTT falliti!");
      break;
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("🚀 Avvio ESP8266 MQTT Client");
  
  setupWiFi();
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
}

void loop() {
  if (!client.connected()) {
    Serial.println("MQTT disconnesso!");
    connectMQTT();
  }
  client.loop();
  
  // Invio un ping ogni 30 secondi per testare
  static unsigned long lastPing = 0;
  if (millis() - lastPing > 30000) {
    if (client.connected()) {
      client.publish("mobishare/test", "ping da ESP8266");
      Serial.println("📤 Ping inviato");
    }
    lastPing = millis();
  }
  
  delay(1000);
}