// Typed wrappers around the server's /api/* routes.
import type {
  CreateSceneBody,
  Preset,
  Scene,
  SetActiveBody,
  Status,
} from "shared";

// Dev: hit the Hono server on :3000 (CORS-enabled). Prod: same origin.
const BASE =
  import.meta.env.VITE_SERVER_URL ??
  (import.meta.env.PROD ? "" : "http://localhost:3000");

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const jsonHeaders = { "content-type": "application/json" };

export const api = {
  presets: () => fetch(`${BASE}/api/presets`).then(json<Preset[]>),
  scenes: () => fetch(`${BASE}/api/scenes`).then(json<Scene[]>),
  status: () => fetch(`${BASE}/api/status`).then(json<Status>),

  createScene: (body: CreateSceneBody) =>
    fetch(`${BASE}/api/scenes`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify(body),
    }).then(json<Scene>),

  deleteScene: (id: string) =>
    fetch(`${BASE}/api/scenes/${id}`, { method: "DELETE" }).then(
      json<{ ok: boolean }>,
    ),

  setActive: (id: string) =>
    fetch(`${BASE}/api/active-scene`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ id } satisfies SetActiveBody),
    }).then(json<Scene>),
};
