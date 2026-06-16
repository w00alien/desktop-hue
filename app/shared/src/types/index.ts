// Shared contract between the Hono server (logic plane) and the React UI.
// The ESP8266 control plane is unaware of any of this.

/** Number of LEDs on the strip (must match the firmware's NUM_LEDS). */
export const NUM_LEDS = 36;

/** A single pixel colour: [r, g, b], each 0..255. */
export type RGB = [number, number, number];

/**
 * A preset is a predefined, code-defined animation effect (running rainbow,
 * breathing, ...). Only its metadata crosses the wire; the render function
 * lives on the server.
 */
export interface Preset {
  id: string;
  name: string;
  description: string;
}

/** A user-defined, named entity that points at a preset. Persisted in SQLite. */
export interface Scene {
  id: string;
  name: string;
  presetId: string;
}

/** Live system status surfaced to the UI. */
export interface Status {
  /** Is the server's WebSocket to the ESP8266 currently open? */
  espConnected: boolean;
  /** ESP master power (last known via REST status). */
  power: boolean;
  /** ESP master brightness 0..255 (last known via REST status). */
  brightness: number;
  /** Currently playing scene, or null if nothing is active. */
  activeSceneId: string | null;
  /** ESP WiFi signal strength, if known. */
  rssi?: number;
  /** ESP free heap, if known. */
  freeHeap?: number;
}

export interface CreateSceneBody {
  name: string;
  presetId: string;
}

export interface SetActiveBody {
  id: string;
}
