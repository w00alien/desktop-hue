// Scene store backed by SQLite. Maps snake_case rows <-> camelCase DTOs.
import { db } from "./db";
import type { CreateSceneBody, Scene } from "shared";

interface SceneRow {
  id: string;
  name: string;
  preset_id: string;
  created_at: number;
}

const toScene = (r: SceneRow): Scene => ({ id: r.id, name: r.name, presetId: r.preset_id });

const ACTIVE_KEY = "active_scene_id";

export function list(): Scene[] {
  const rows = db.query("SELECT * FROM scenes ORDER BY created_at ASC").all() as SceneRow[];
  return rows.map(toScene);
}

export function get(id: string): Scene | null {
  const row = db.query("SELECT * FROM scenes WHERE id = ?").get(id) as SceneRow | null;
  return row ? toScene(row) : null;
}

export function create(body: CreateSceneBody): Scene {
  const id = crypto.randomUUID();
  db.query("INSERT INTO scenes (id, name, preset_id, created_at) VALUES (?, ?, ?, ?)").run(
    id,
    body.name,
    body.presetId,
    Date.now(),
  );
  return { id, name: body.name, presetId: body.presetId };
}

export function remove(id: string): void {
  db.query("DELETE FROM scenes WHERE id = ?").run(id);
}

export function getActiveId(): string | null {
  const row = db.query("SELECT value FROM app_state WHERE key = ?").get(ACTIVE_KEY) as
    | { value: string }
    | null;
  return row?.value ?? null;
}

export function setActiveId(id: string | null): void {
  if (id === null) {
    db.query("DELETE FROM app_state WHERE key = ?").run(ACTIVE_KEY);
    return;
  }
  db.query(
    "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(ACTIVE_KEY, id);
}
