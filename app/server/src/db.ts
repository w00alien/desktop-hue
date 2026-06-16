// SQLite via Bun's built-in driver — no external database server needed.
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config";

mkdirSync(dirname(config.dbFile), { recursive: true });

export const db = new Database(config.dbFile, { create: true });
db.exec("PRAGMA journal_mode = WAL;");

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
