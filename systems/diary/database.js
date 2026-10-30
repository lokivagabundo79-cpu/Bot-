require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, "pontos.db");

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS character_diary_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  character_name TEXT NOT NULL DEFAULT '',
  entry_number INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  mood TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  header_message_id TEXT NOT NULL DEFAULT '',
  body_message_ids_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  UNIQUE(guild_id, thread_id, entry_number)
);

CREATE INDEX IF NOT EXISTS idx_character_diary_thread
ON character_diary_entries(guild_id, thread_id, entry_number DESC);

CREATE INDEX IF NOT EXISTS idx_character_diary_user
ON character_diary_entries(guild_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_character_diary_header
ON character_diary_entries(guild_id, header_message_id);
`);

function clean(value, max = null) {
  const text = String(value ?? "").trim();
  return max == null ? text : text.slice(0, max);
}

function parseIds(value) {
  try {
    const parsed = JSON.parse(String(value || "[]"));
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function hydrate(row) {
  if (!row) return null;
  return {
    ...row,
    body_message_ids: parseIds(row.body_message_ids_json)
  };
}

function nextEntryNumber(guildId, threadId) {
  const row = db.prepare(`
    SELECT COALESCE(MAX(entry_number), 0) AS max_number
    FROM character_diary_entries
    WHERE guild_id = ? AND thread_id = ?
  `).get(String(guildId), String(threadId));
  return Number(row?.max_number || 0) + 1;
}

function createEntry(data) {
  const now = Date.now();
  const entryNumber = nextEntryNumber(data.guildId, data.threadId);

  const result = db.prepare(`
    INSERT INTO character_diary_entries (
      guild_id, thread_id, user_id, character_name,
      entry_number, title, mood, location, body,
      header_message_id, body_message_ids_json,
      created_at, updated_at, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '[]', ?, ?, NULL)
  `).run(
    String(data.guildId),
    String(data.threadId),
    String(data.userId),
    clean(data.characterName, 120),
    entryNumber,
    clean(data.title, 100),
    clean(data.mood, 80),
    clean(data.location, 100),
    clean(data.body, 7900),
    now,
    now
  );

  return getEntry(data.guildId, result.lastInsertRowid);
}

function getEntry(guildId, entryId) {
  const row = db.prepare(`
    SELECT * FROM character_diary_entries
    WHERE guild_id = ? AND id = ?
    LIMIT 1
  `).get(String(guildId), Number(entryId));
  return hydrate(row);
}

function getByHeaderMessage(guildId, messageId) {
  const row = db.prepare(`
    SELECT * FROM character_diary_entries
    WHERE guild_id = ? AND header_message_id = ? AND deleted_at IS NULL
    LIMIT 1
  `).get(String(guildId), String(messageId));
  return hydrate(row);
}

function setMessageIds(guildId, entryId, headerMessageId, bodyMessageIds = []) {
  db.prepare(`
    UPDATE character_diary_entries
    SET header_message_id = ?, body_message_ids_json = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    clean(headerMessageId, 40),
    JSON.stringify(bodyMessageIds.map(String).filter(Boolean)),
    Date.now(),
    String(guildId),
    Number(entryId)
  );
  return getEntry(guildId, entryId);
}

function updateEntry(guildId, entryId, patch = {}) {
  const current = getEntry(guildId, entryId);
  if (!current || current.deleted_at) return null;

  db.prepare(`
    UPDATE character_diary_entries
    SET title = ?, mood = ?, location = ?, body = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    clean(patch.title ?? current.title, 100),
    clean(patch.mood ?? current.mood, 80),
    clean(patch.location ?? current.location, 100),
    clean(patch.body ?? current.body, 7900),
    Date.now(),
    String(guildId),
    Number(entryId)
  );

  return getEntry(guildId, entryId);
}

function markDeleted(guildId, entryId) {
  const result = db.prepare(`
    UPDATE character_diary_entries
    SET deleted_at = ?, updated_at = ?
    WHERE guild_id = ? AND id = ? AND deleted_at IS NULL
  `).run(Date.now(), Date.now(), String(guildId), Number(entryId));
  return result.changes > 0;
}

function countActive(guildId, threadId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS total
    FROM character_diary_entries
    WHERE guild_id = ? AND thread_id = ? AND deleted_at IS NULL
  `).get(String(guildId), String(threadId));
  return Number(row?.total || 0);
}

module.exports = {
  createEntry,
  getEntry,
  getByHeaderMessage,
  setMessageIds,
  updateEntry,
  markDeleted,
  countActive
};
