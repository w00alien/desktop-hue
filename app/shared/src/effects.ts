// Effect math, shared by both planes:
//   * the server streams these frames to the ESP8266,
//   * the React UI uses them to draw a live 36-bar preview.
// Keeping it here means the preview is always exactly what the strip shows.
import { NUM_LEDS, type Preset, type RGB } from "./types";

/** Minimal HSV->RGB helper (h, s, v in 0..1). */
export function hsv(h: number, s: number, v: number): RGB {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const t = v * (1 - s * (1 - f));
  const table: RGB[] = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ];
  const [r, g, b] = table[i % 6]!;
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

const fill = (n: number, c: RGB): RGB[] => Array.from({ length: n }, () => [...c] as RGB);

export interface EffectDef {
  meta: Preset;
  /** render(t, n): colours for n LEDs, t = seconds since the scene started. */
  render: (t: number, n: number) => RGB[];
}

export const effects: Record<string, EffectDef> = {
  off: {
    meta: { id: "off", name: "Off", description: "All LEDs dark." },
    render: (_t, n) => fill(n, [0, 0, 0]),
  },

  "solid-warm": {
    meta: { id: "solid-warm", name: "Warm white", description: "Steady warm white glow." },
    render: (_t, n) => fill(n, [255, 150, 60]),
  },

  "rainbow-cycle": {
    meta: {
      id: "rainbow-cycle",
      name: "Rainbow cycle",
      description: "A full rainbow spread across the strip, slowly rotating.",
    },
    render: (t, n) => {
      const out: RGB[] = [];
      for (let i = 0; i < n; i++) out.push(hsv((i / n + t * 0.1) % 1, 1, 1));
      return out;
    },
  },

  "running-rainbow": {
    meta: {
      id: "running-rainbow",
      name: "Running rainbow",
      description: "A rainbow comet that chases around the strip.",
    },
    render: (t, n) => {
      const out: RGB[] = [];
      for (let i = 0; i < n; i++) {
        const hue = (i / n + t * 0.4) % 1;
        const dist = Math.abs((((i - t * n * 0.5) % n) + n) % n);
        const fall = Math.max(0, 1 - Math.min(dist, n - dist) / 6);
        out.push(hsv(hue, 1, fall));
      }
      return out;
    },
  },

  breathing: {
    meta: {
      id: "breathing",
      name: "Breathing",
      description: "A single colour gently pulsing in and out.",
    },
    render: (t, n) => {
      const v = 0.15 + 0.85 * (0.5 - 0.5 * Math.cos(t * 1.6));
      return fill(n, hsv(0.6, 1, v));
    },
  },

  "theater-chase": {
    meta: {
      id: "theater-chase",
      name: "Theater chase",
      description: "Marching dots, marquee-style.",
    },
    render: (t, n) => {
      const step = Math.floor(t * 8);
      const out: RGB[] = [];
      for (let i = 0; i < n; i++) {
        out.push((i + step) % 3 === 0 ? [255, 255, 255] : [0, 0, 0]);
      }
      return out;
    },
  },
};

/** Metadata list for the UI dropdown. */
export const presetList: Preset[] = Object.values(effects).map((e) => e.meta);

/** Convenience render with the default LED count. */
export function renderPreset(presetId: string, t: number, n: number = NUM_LEDS): RGB[] | null {
  const def = effects[presetId];
  return def ? def.render(t, n) : null;
}
