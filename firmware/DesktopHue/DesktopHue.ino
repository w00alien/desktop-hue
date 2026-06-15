// ============================================================================
// desktop-hue  -  ESP8266 WS2812 control plane
//
//   * Dumb renderer: all animation logic lives in the remote TS program.
//   * WebSocket (port 81)  -> real-time per-pixel streaming  (primary path)
//   * REST/HTTP (port 80)  -> config & discrete control commands
//
// Wiring:  WS2812 DIN -> GPIO4 (D2),  VCC -> 5V,  GND -> common GND
// ============================================================================

#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ESP8266mDNS.h>
#include <WebSocketsServer.h>
#include <ArduinoJson.h>
#include <FastLED.h>

#include "wifi_config.h"

// ---- Strip -----------------------------------------------------------------
#define DATA_PIN   4          // GPIO4 = "D2"
#define NUM_LEDS   36
#define LED_TYPE   WS2812B
#define COLOR_ORDER GRB

CRGB    leds[NUM_LEDS];
bool    power      = true;
uint8_t brightness = 64;      // 0..255 master brightness

// ---- Servers ---------------------------------------------------------------
ESP8266WebServer  server(80);
WebSocketsServer  webSocket(81);

// ---- Auth ------------------------------------------------------------------
static const String kToken = API_TOKEN;          // "" disables auth
bool wsAuthed[16] = { false };                   // per-WS-client auth state

// REST: returns true if request carries the right token (Bearer header or
// ?token= query). Sends 401 and returns false otherwise.
bool requireAuth() {
  if (kToken.length() == 0) return true;
  String tok;
  if (server.hasHeader("Authorization")) {
    String h = server.header("Authorization");
    if (h.startsWith("Bearer ")) tok = h.substring(7);
  }
  if (tok.length() == 0 && server.hasArg("token")) tok = server.arg("token");
  if (tok == kToken) return true;
  server.send(401, "application/json", "{\"error\":\"unauthorized\"}");
  return false;
}

// Extract token from a WS handshake URL like "/?token=abc".
bool wsUrlAuthorized(const char* url) {
  if (kToken.length() == 0) return true;
  if (!url) return false;
  String u(url);
  int p = u.indexOf("token=");
  if (p < 0) return false;
  String tok = u.substring(p + 6);
  int amp = tok.indexOf('&');
  if (amp >= 0) tok = tok.substring(0, amp);
  return tok == kToken;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
void render() {
  // Power is implemented as a brightness gate so the pixel buffer is preserved
  // while the strip is "off".
  FastLED.setBrightness(power ? brightness : 0);
  FastLED.show();
}

// Copy a raw RGB byte buffer (r,g,b,r,g,b,...) into the strip and show it.
void applyFrame(const uint8_t* data, size_t len) {
  size_t n = len / 3;
  if (n > NUM_LEDS) n = NUM_LEDS;
  for (size_t i = 0; i < n; i++) {
    leds[i] = CRGB(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
  }
  render();
}

// Apply a JSON command object. Used by both REST and WS text frames.
// Recognised keys: power(bool), brightness(0-255), fill{r,g,b}
void applyCommand(JsonObjectConst cmd) {
  if (cmd["power"].is<bool>())      power = cmd["power"];
  if (cmd["brightness"].is<int>())  brightness = constrain((int)cmd["brightness"], 0, 255);
  if (cmd["fill"].is<JsonObjectConst>()) {
    JsonObjectConst f = cmd["fill"];
    CRGB c(f["r"] | 0, f["g"] | 0, f["b"] | 0);
    fill_solid(leds, NUM_LEDS, c);
  }
  if (cmd["pixels"].is<JsonArrayConst>()) {
    int i = 0;
    for (JsonArrayConst px : cmd["pixels"].as<JsonArrayConst>()) {
      if (i >= NUM_LEDS) break;
      leds[i++] = CRGB(px[0] | 0, px[1] | 0, px[2] | 0);
    }
  }
  render();
}

// ---------------------------------------------------------------------------
// REST handlers
// ---------------------------------------------------------------------------
void sendStatus() {
  JsonDocument doc;
  doc["power"]      = power;
  doc["brightness"] = brightness;
  doc["num_leds"]   = NUM_LEDS;
  doc["ip"]         = WiFi.localIP().toString();
  doc["rssi"]       = WiFi.RSSI();
  doc["ws_clients"] = webSocket.connectedClients();
  doc["free_heap"]  = ESP.getFreeHeap();
  String out;
  serializeJson(doc, out);
  server.send(200, "application/json", out);
}

// Parse the request body as JSON, run it as a command, reply with status.
void handleCommandBody() {
  if (!server.hasArg("plain")) { server.send(400, "application/json", "{\"error\":\"no body\"}"); return; }
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, server.arg("plain"));
  if (err) { server.send(400, "application/json", "{\"error\":\"bad json\"}"); return; }
  applyCommand(doc.as<JsonObjectConst>());
  sendStatus();
}

void setupRoutes() {
  server.enableCORS(true);   // Access-Control-Allow-Origin: *

  server.on("/", HTTP_GET, []() {
    server.send(200, "text/plain",
      "desktop-hue ESP8266\n"
      "Auth: 'Authorization: Bearer <token>' header or ?token=<token> query.\n"
      "GET  /status\n"
      "POST /command   { power, brightness, fill{r,g,b}, pixels[[r,g,b],...] }\n"
      "POST /power     { on:bool }\n"
      "POST /brightness{ value:0-255 }\n"
      "POST /fill      { r,g,b }\n"
      "WebSocket ws://<host>:81/?token=<token>  -> binary frame of NUM_LEDS*3 RGB bytes\n");
  });

  server.on("/status", HTTP_GET, []() { if (!requireAuth()) return; sendStatus(); });

  // Generic command endpoint (mirrors the WS text protocol).
  server.on("/command", HTTP_POST, []() { if (!requireAuth()) return; handleCommandBody(); });

  server.on("/power", HTTP_POST, []() {
    if (!requireAuth()) return;
    JsonDocument doc;
    if (server.hasArg("plain")) deserializeJson(doc, server.arg("plain"));
    power = doc["on"] | true;
    render();
    sendStatus();
  });

  server.on("/brightness", HTTP_POST, []() {
    if (!requireAuth()) return;
    JsonDocument doc;
    if (server.hasArg("plain")) deserializeJson(doc, server.arg("plain"));
    brightness = constrain((int)(doc["value"] | brightness), 0, 255);
    render();
    sendStatus();
  });

  server.on("/fill", HTTP_POST, []() {
    if (!requireAuth()) return;
    JsonDocument doc;
    if (server.hasArg("plain")) deserializeJson(doc, server.arg("plain"));
    fill_solid(leds, NUM_LEDS, CRGB(doc["r"] | 0, doc["g"] | 0, doc["b"] | 0));
    render();
    sendStatus();
  });

  server.onNotFound([]() { server.send(404, "application/json", "{\"error\":\"not found\"}"); });

  // Needed so server.header("Authorization") is populated.
  server.collectHeaders("Authorization");
}

// ---------------------------------------------------------------------------
// WebSocket events
// ---------------------------------------------------------------------------
void onWsEvent(uint8_t num, WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED: {
      IPAddress ip = webSocket.remoteIP(num);
      // payload holds the requested URL, e.g. "/?token=abc"
      bool ok = wsUrlAuthorized((const char*)payload);
      if (num < 16) wsAuthed[num] = ok;
      if (!ok) {
        Serial.printf("[ws] client %u from %s REJECTED (bad token)\n", num, ip.toString().c_str());
        webSocket.disconnect(num);
        break;
      }
      Serial.printf("[ws] client %u connected from %s\n", num, ip.toString().c_str());
      break;
    }
    case WStype_DISCONNECTED:
      if (num < 16) wsAuthed[num] = false;
      Serial.printf("[ws] client %u disconnected\n", num);
      break;

    case WStype_BIN:
      // Real-time frame: raw RGB bytes, one triplet per LED.
      if (num < 16 && wsAuthed[num]) applyFrame(payload, length);
      break;

    case WStype_TEXT: {
      // JSON command (same schema as POST /command).
      if (num >= 16 || !wsAuthed[num]) break;
      JsonDocument doc;
      if (!deserializeJson(doc, payload, length)) applyCommand(doc.as<JsonObjectConst>());
      break;
    }
    default:
      break;
  }
}

// ---------------------------------------------------------------------------
// Setup / loop
// ---------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n\ndesktop-hue booting...");

  FastLED.addLeds<LED_TYPE, DATA_PIN, COLOR_ORDER>(leds, NUM_LEDS);
  FastLED.setBrightness(brightness);
  fill_solid(leds, NUM_LEDS, CRGB::Black);
  FastLED.show();

  WiFi.mode(WIFI_STA);
  WiFi.hostname(WIFI_HOSTNAME);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("connecting to \"%s\"", WIFI_SSID);

  // brief startup pulse while connecting
  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 30000) {
    delay(300);
    Serial.print(".");
    leds[0] = (leds[0] == CRGB(CRGB::Blue)) ? CRGB::Black : CRGB::Blue;
    FastLED.show();
  }
  fill_solid(leds, NUM_LEDS, CRGB::Black);
  FastLED.show();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\nWiFi connected. IP: %s\n", WiFi.localIP().toString().c_str());
    if (MDNS.begin(WIFI_HOSTNAME)) {
      MDNS.addService("http", "tcp", 80);
      MDNS.addService("ws",   "tcp", 81);
      Serial.printf("mDNS: http://%s.local/  ws://%s.local:81\n", WIFI_HOSTNAME, WIFI_HOSTNAME);
    }
    // green flash = success
    fill_solid(leds, NUM_LEDS, CRGB(0, 40, 0)); FastLED.show(); delay(400);
    fill_solid(leds, NUM_LEDS, CRGB::Black);     FastLED.show();
  } else {
    Serial.println("\nWiFi FAILED - check wifi_config.h");
    fill_solid(leds, NUM_LEDS, CRGB(40, 0, 0)); FastLED.show();  // red = no wifi
  }

  setupRoutes();
  server.begin();
  webSocket.begin();
  webSocket.onEvent(onWsEvent);
  Serial.println("HTTP :80  WebSocket :81  ready");
}

void loop() {
  server.handleClient();
  webSocket.loop();
  MDNS.update();
}
