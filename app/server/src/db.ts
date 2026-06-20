// SQLite via Bun's built-in driver — no external database server needed.
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config";

mkdirSync(dirname(config.dbFile), { recursive: true });

export const db = new Database(config.dbFile, { create: true });

// Single-file durability. We intentionally do NOT use WAL: this is a tiny,
// low-write table on a Pi, and WAL keeps the live data in a separate
// `-wal` sidecar that the main `.db` lacks until a checkpoint. If a restart
// or deploy ever drops that sidecar (git clean, copying just the `.db`,
// an ephemeral path), every scene would vanish. DELETE mode keeps all data
// inside `desktop-hue.db` at all times; setting it here also checkpoints and
// folds in any pre-existing `-wal` from an earlier WAL run.
db.exec("PRAGMA journal_mode = DELETE;");
db.exec("PRAGMA synchronous = FULL;");

console.log(`[db] ${config.dbFile}`);

db.exec(`
  CREATE TABLE IF NOT EXISTS scenes (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    preset_id  TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

// Small key/value table so app state (e.g. the active scene) survives restart.
db.exec(`
  CREATE TABLE IF NOT EXISTS app_state (
    key   TEXT PRIMARY KEY,
    value TEXT
  );
`);
