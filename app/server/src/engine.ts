// Animation engine: the heart of the logic plane.
//
//  * Owns the single WebSocket connection to the ESP8266.
//  * Runs ONE animation loop at a time (no timer leaks when switching scenes).
//  * Streams the active preset's frames to the strip.
//  * Reconnects automatically if the ESP drops, and periodically refreshes the
//    ESP's REST status (power/brightness/rssi) for the UI.
//
import { DesktopHue } from "./hue";
import { presets } from "./presets";
import * as scenes from "./scenes";
import { config } from "./config";
import { NUM_LEDS, type Scene, type Status } from "shared";

class Engine {
  private hue = new DesktopHue(config.hueHost, config.hueToken);
  private active: Scene | null = null;
  private t0 = 0;
  private connecting = false;
  private frameTimer?: ReturnType<typeof setInterval>;
  private watchdog?: ReturnType<typeof setInterval>;
  private last = { power: true, brightness: 0, rssi: undefined as number | undefined, freeHeap: undefined as number | undefined };
  /** Last frame actually sent, to suppress redundant refreshes (anti-flicker). */
  private lastSent?: Uint8Array;

  /** Start the loops and restore the persisted active scene. Non-blocking. */
  start(): void {
    if (this.frameTimer) return; // already started

    // Restore whatever was playing before the last restart.
    const id = scenes.getActiveId();
    if (id) {
      const s = scenes.get(id);
      if (s && presets[s.presetId]) {
        this.active = s;
        this.t0 = Date.now();
      } else {
        scenes.setActiveId(null); // stale reference, clear it
      }
    }

    // Single render loop. Created once; never re-created on scene switch.
    this.frameTimer = setInterval(() => this.tick(), 1000 / config.fps);

    // Watchdog: keep the socket alive and refresh ESP status for the UI.
    this.watchdog = setInterval(() => {
      this.ensureConnected();
      this.refreshStatus();
    }, 2000);

    this.ensureConnected();
    console.log(`[engine] started (target ${config.hueHost}, ${config.fps} fps)`);
  }

  /** Switch the active scene; takes effect on the very next frame. */
  setActive(scene: Scene): void {
    this.active = scene;
    this.t0 = Date.now();
    this.lastSent = undefined; // force the first frame of the new scene
    scenes.setActiveId(scene.id);
    console.log(`[engine] active scene -> "${scene.name}" (${scene.presetId})`);
  }

  /** Stop playback and blank the strip. */
  clearActive(): void {
    this.active = null;
    scenes.setActiveId(null);
    this.blackout();
  }

  get activeId(): string | null {
    return this.active?.id ?? null;
  }

  status(): Status {
    return {
      espConnected: this.hue.isOpen,
      power: this.last.power,
      brightness: this.last.brightness,
      activeSceneId: this.active?.id ?? null,
      rssi: this.last.rssi,
      freeHeap: this.last.freeHeap,
    };
  }

  // ---- internals ----------------------------------------------------------
  private tick(): void {
    if (!this.active || !this.hue.isOpen) return;
    const def = presets[this.active.presetId];
    if (!def) return;
    const t = (Date.now() - this.t0) / 1000;
    const frame = DesktopHue.pack(def.render(t, NUM_LEDS));
    // Skip identical frames: re-sending the same colours just gives the
    // WS2812/ESP8266 more chances to glitch (flicker) for no visual gain.
    // Static presets (off, warm white) thus send once and go quiet.
    if (this.lastSent && sameBytes(this.lastSent, frame)) return;
    try {
      this.hue.sendFrame(frame);
      this.lastSent = frame;
    } catch {
      // Socket died mid-send; the watchdog will reconnect.
    }
  }

  private ensureConnected(): void {
    if (this.hue.isOpen || this.connecting) return;
    this.connecting = true;
    this.hue
      .connect()
      .then(() => {
        console.log(`[engine] connected to ${config.hueHost}:81`);
        this.lastSent = undefined; // strip state unknown after (re)connect — resend
        // Make sure the strip isn't gated off after a reconnect.
        this.hue.setPower(true).catch(() => {});
      })
      .catch(() => {
        /* offline; watchdog retries */
      })
      .finally(() => {
        this.connecting = false;
      });
  }

  private async refreshStatus(): Promise<void> {
    try {
      const s = await this.hue.status();
      this.last = {
        power: s.power,
        brightness: s.brightness,
        rssi: s.rssi,
        freeHeap: s.free_heap,
      };
    } catch {
      /* ESP unreachable; keep last-known values */
    }
  }

  private blackout(): void {
    if (!this.hue.isOpen) return;
    try {
      this.hue.sendFrame(presets.off!.render(0, NUM_LEDS));
    } catch {
      /* ignore */
    }
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export const engine = new Engine();
