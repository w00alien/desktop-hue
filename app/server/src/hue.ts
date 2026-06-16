// desktop-hue control-plane client.
//
// REST  -> config & discrete commands
// WS    -> real-time per-pixel streaming (the strip is a dumb renderer)
//
// Auth: a shared token is sent as an Authorization: Bearer header on REST and
// as a ?token= query param on the WebSocket handshake. Must match API_TOKEN
// in the firmware's wifi_config.h.
//
// Uses Bun's built-in global WebSocket + fetch (no `ws` dependency).
//
//   const hue = new DesktopHue("192.168.1.50", "my-secret-token");
//   await hue.setBrightness(120);
//   await hue.connect();
//   hue.sendFrame(pixels);          // pixels: RGB[] up to NUM_LEDS
//
import { NUM_LEDS, type RGB } from "shared";

export interface HueStatus {
  power: boolean;
  brightness: number;
  num_leds: number;
  ip: string;
  rssi: number;
  ws_clients: number;
  free_heap: number;
}

export class DesktopHue {
  readonly host: string;
  private readonly token: string;
  private ws?: WebSocket;
  private readyPromise?: Promise<void>;

  /**
   * @param host  IP or hostname, e.g. "192.168.1.50" or "desktop-hue.local"
   * @param token API token matching the firmware (omit if auth disabled)
   */
  constructor(host: string, token = "") {
    this.host = host;
    this.token = token;
  }

  // ---- REST (config / discrete commands) ----------------------------------
  private authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return this.token ? { ...extra, authorization: `Bearer ${this.token}` } : extra;
  }

  private async post(path: string, body: unknown): Promise<HueStatus> {
    const res = await fetch(`http://${this.host}${path}`, {
      method: "POST",
      headers: this.authHeaders({ "content-type": "application/json" }),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`POST ${path} -> ${res.status}`);
    return res.json() as Promise<HueStatus>;
  }

  async status(): Promise<HueStatus> {
    const res = await fetch(`http://${this.host}/status`, { headers: this.authHeaders() });
    if (!res.ok) throw new Error(`GET /status -> ${res.status}`);
    return res.json() as Promise<HueStatus>;
  }
  setPower(on: boolean): Promise<HueStatus> {
    return this.post("/power", { on });
  }
  setBrightness(value: number): Promise<HueStatus> {
    return this.post("/brightness", { value: Math.max(0, Math.min(255, value | 0)) });
  }
  fill(r: number, g: number, b: number): Promise<HueStatus> {
    return this.post("/fill", { r, g, b });
  }

  // ---- WebSocket (real-time streaming) ------------------------------------
  /** True while the streaming socket is open and ready for frames. */
  get isOpen(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  /** Open the streaming socket (token added to the handshake URL). */
  connect(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise((resolve, reject) => {
      const q = this.token ? `?token=${encodeURIComponent(this.token)}` : "";
      const ws = new WebSocket(`ws://${this.host}:81/${q}`);
      ws.binaryType = "arraybuffer";
      ws.onopen = () => resolve();
      ws.onerror = (e) => reject(e);
      ws.onclose = () => {
        this.ws = undefined;
        this.readyPromise = undefined;
      };
      this.ws = ws;
    });
    return this.readyPromise;
  }

  /** Send one full frame. Accepts an RGB tuple array or a raw byte buffer. */
  sendFrame(pixels: RGB[] | Uint8Array): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("not connected - call connect() first");
    }
    this.ws.send(pixels instanceof Uint8Array ? pixels : DesktopHue.pack(pixels));
  }

  /** Send a JSON command over the socket (same schema as POST /command). */
  sendCommand(cmd: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) throw new Error("not connected");
    this.ws.send(JSON.stringify(cmd));
  }

  close(): void {
    this.ws?.close();
  }

  /** Pack an RGB tuple array into the wire format (r,g,b per LED). */
  static pack(pixels: RGB[]): Uint8Array {
    const n = Math.min(pixels.length, NUM_LEDS);
    const buf = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      const px = pixels[i]!;
      buf[i * 3] = px[0] & 0xff;
      buf[i * 3 + 1] = px[1] & 0xff;
      buf[i * 3 + 2] = px[2] & 0xff;
    }
    return buf;
  }
}
