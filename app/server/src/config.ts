// Server configuration, read from the environment.
// Bun auto-loads `.env` from the current working directory (app/server), so run
// the server with that as the cwd (`cd app/server && bun start`).
//
// See .env.example for the variables.
import { fileURLToPath } from "node:url";

export const config = {
  /** ESP8266 address (DHCP-reserved IP recommended; mDNS is flaky under load). */
  hueHost: process.env.HUE_HOST ?? "desktop-hue.local",
  /** Must match API_TOKEN in the firmware's wifi_config.h. */
  hueToken: process.env.HUE_TOKEN ?? "",
  /** Port for the Hono server (UI + API). */
  port: Number(process.env.PORT ?? 3000),
  /** SQLite file; defaults to ../data/desktop-hue.db relative to this file (cwd-independent). */
  dbFile:
    process.env.DB_FILE ??
    fileURLToPath(new URL("../data/desktop-hue.db", import.meta.url)),
  /** Animation frame rate for the streaming loop. Kept modest to limit
   *  FastLED.show() calls (each one is interrupt-sensitive on the ESP8266
   *  and a flicker risk). Identical frames are skipped regardless. */
  fps: Number(process.env.FPS ?? 30),
};
