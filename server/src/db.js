// SQLite via the built-in node:sqlite driver — zero native dependencies.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const dbPath = process.env.DB_PATH || path.join(process.cwd(), "data", "mythos.db");
if (dbPath !== ":memory:") {
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
}

export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  energy INTEGER NOT NULL DEFAULT 30,
  energy_day TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS worlds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  genre TEXT NOT NULL,
  tone TEXT NOT NULL DEFAULT '',
  seed_prompt TEXT NOT NULL DEFAULT '',
  bible TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0,
  hue INTEGER NOT NULL DEFAULT 280,
  forked_from INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  world_id INTEGER NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hero_name TEXT NOT NULL,
  archetype TEXT NOT NULL,
  state TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  turn_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(world_id, user_id)
);

CREATE TABLE IF NOT EXISTS turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  player_action TEXT NOT NULL,
  roll TEXT,
  narrative TEXT NOT NULL,
  choices TEXT NOT NULL DEFAULT '[]',
  delta TEXT,
  engine TEXT NOT NULL DEFAULT 'llm',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_worlds_owner ON worlds(owner_id);
CREATE INDEX IF NOT EXISTS idx_worlds_published ON worlds(published);
CREATE INDEX IF NOT EXISTS idx_games_user ON games(user_id);
CREATE INDEX IF NOT EXISTS idx_turns_game ON turns(game_id, idx);
`);

/** Small query helpers over prepared statements. */
export const q = {
  get(sql, ...params) {
    return db.prepare(sql).get(...params);
  },
  all(sql, ...params) {
    return db.prepare(sql).all(...params);
  },
  run(sql, ...params) {
    return db.prepare(sql).run(...params);
  },
};

export const nowISO = () => new Date().toISOString();
export const todayKey = () => new Date().toISOString().slice(0, 10);
