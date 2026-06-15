// ----------------------------------------------------------------------------
// WiFi configuration for desktop-hue  —  TEMPLATE
//
// Copy this file to `wifi_config.h` (same directory) and fill in your values.
// `wifi_config.h` is gitignored because it holds secrets — never commit it.
// ----------------------------------------------------------------------------

#ifndef WIFI_CONFIG_H
#define WIFI_CONFIG_H

#define WIFI_SSID     "your-wifi-ssid"       // <-- your WiFi network name
#define WIFI_PASSWORD "your-wifi-password"   // <-- your WiFi password

// Optional: give the device a fixed hostname on the network.
#define WIFI_HOSTNAME "desktop-hue"

// API access token. Required (as a Bearer header or ?token= query) on every
// REST request and on the WebSocket handshake. Set to "" to disable auth.
// Use a long random string and keep it secret.
#define API_TOKEN "change-me-to-a-long-random-string"

#endif // WIFI_CONFIG_H
