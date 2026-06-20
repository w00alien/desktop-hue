// desktop-hue logic plane: Hono server.
//
//  * Serves the React management UI (production: from ../client/dist).
//  * Exposes the management API under /api/*.
//  * Runs the animation engine that streams to the ESP8266.
//
// Route surface:
//   GET    /api/presets         -> Preset[]   (UI dropdown)
//   GET    /api/scenes          -> Scene[]    (remote-callable)
//   POST   /api/scenes          -> create a scene            (UI)
//   DELETE /api/scenes/:id      -> delete a scene            (UI)
//   GET    /api/status          -> Status                    (UI)
//   POST   /api/active-scene    -> set the current scene     (remote-callable)
//
import { Hono } from "hono";
import { cors } from "hono/cors";
import { serveStatic } from "hono/bun";
import { presets, presetList } from "./presets";
import * as scenes from "./scenes";
import { engine } from "./engine";
import { config } from "./config";
import type { CreateSceneBody, SetActiveBody } from "shared";

const app = new Hono();

app.use("/api/*", cors());

app.get("/api/presets", (c) => c.json(presetList));

app.get("/api/scenes", (c) => c.json(scenes.list()));

app.post("/api/scenes", async (c) => {
  const body = await c.req.json<CreateSceneBody>().catch(() => null);
  const name = body?.name?.trim();
  const presetId = body?.presetId;
  if (!name || !presetId) return c.json({ error: "name and presetId required" }, 400);
  if (!presets[presetId]) return c.json({ error: "unknown preset" }, 400);
  return c.json(scenes.create({ name, presetId }), 201);
});

app.delete("/api/scenes/:id", (c) => {
  const id = c.req.param("id");
  if (engine.activeId === id) engine.clearActive();
  scenes.remove(id);
  return c.json({ ok: true });
});

app.post("/api/active-scene", async (c) => {
  const body = await c.req.json<SetActiveBody>().catch(() => null);
  const scene = body?.id ? scenes.get(body.id) : null;
  if (!scene) return c.json({ error: "scene not found" }, 404);
  engine.setActive(scene);
  return c.json(scene);
});

app.get("/api/status", (c) => c.json(engine.status()));

// ---- Static UI (production single-process serving) ------------------------
// In dev the UI is served by Vite (see client/vite.config.ts) and talks here
// via CORS. In production, build the client and run this server from app/server
// so "../client/dist" resolves correctly.
app.use("/*", serveStatic({ root: "../client/dist" }));
app.get("/*", serveStatic({ path: "../client/dist/index.html" }));

engine.start();

// Start the HTTP server explicitly with Bun.serve rather than relying on
// `export default { fetch }`. The default-export server only auto-starts when
// this file is Bun's direct entrypoint (e.g. `bun run src/index.ts`); under
// PM2 the entrypoint is PM2's fork container which merely *imports* this
// module, so the default export is ignored and nothing would ever listen.
// Bun.serve() binds regardless of how the module is loaded.
const server = Bun.serve({ port: config.port, fetch: app.fetch });

// Loud, restart-time confirmation: a real bound port + what persistence loaded.
// If this prints 0 scenes after you've created some, the data file isn't the
// one being read.
const loaded = scenes.list();
console.log(
  `[server] listening on :${server.port} — restored ${loaded.length} scene(s)` +
    (loaded.length ? `: ${loaded.map((s) => s.name).join(", ")}` : ""),
);
