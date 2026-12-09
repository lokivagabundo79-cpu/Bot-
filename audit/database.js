require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, "pontos.db");
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
  CREATE TABLE IF NOT EXISTS staff_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    staff_id TEXT NOT NULL,
    interaction_type TEXT NOT NULL,
    action_name TEXT NOT NULL,
    target_user_id TEXT,
    channel_id TEXT,
    success INTEGER NOT NULL DEFAULT 1,
    details TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_staff_audit_guild
  ON staff_audit_log (guild_id, id DESC);

  CREATE INDEX IF NOT EXISTS idx_staff_audit_staff
  ON staff_audit_log (guild_id, staff_id, id DESC);

  CREATE INDEX IF NOT EXISTS idx_staff_audit_action
  ON staff_audit_log (guild_id, action_name, id DESC);

  CREATE TABLE IF NOT EXISTS guild_config_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    staff_id TEXT NOT NULL,
    action_name TEXT NOT NULL,
    before_json TEXT NOT NULL DEFAULT '{}',
    after_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_guild_config_audit
  ON guild_config_audit (guild_id, id DESC);
`);

function add(entry) {
  const result = db.prepare(`
    INSERT INTO staff_audit_log
      (guild_id, staff_id, interaction_type, action_name, target_user_id, channel_id, success, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(entry.guildId),
    String(entry.staffId),
    String(entry.interactionType || "interaction").slice(0, 30),
    String(entry.actionName || "unknown").slice(0, 180),
    entry.targetUserId ? String(entry.targetUserId) : null,
    entry.channelId ? String(entry.channelId) : null,
    entry.success === false ? 0 : 1,
    String(entry.details || "").slice(0, 3000),
    Date.now()
  );
  return Number(result.lastInsertRowid);
}

function listRecent(guildId, limit = 20, { onlyFailures = false } = {}) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  return onlyFailures
    ? db.prepare(`SELECT * FROM staff_audit_log WHERE guild_id = ? AND success = 0 ORDER BY id DESC LIMIT ?`).all(String(guildId), safeLimit)
    : db.prepare(`SELECT * FROM staff_audit_log WHERE guild_id = ? ORDER BY id DESC LIMIT ?`).all(String(guildId), safeLimit);
}

function listByStaff(guildId, staffId, limit = 30) {
  return db.prepare(`
    SELECT * FROM staff_audit_log
    WHERE guild_id = ? AND staff_id = ?
    ORDER BY id DESC LIMIT ?
  `).all(String(guildId), String(staffId), Math.max(1, Math.min(100, Number(limit) || 30)));
}

function getStats(guildId, sinceMs = 7 * 24 * 60 * 60 * 1000) {
  const since = Date.now() - Math.max(0, Number(sinceMs) || 0);
  const base = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) AS failures,
           COUNT(DISTINCT staff_id) AS staffers
    FROM staff_audit_log
    WHERE guild_id = ? AND created_at >= ?
  `).get(String(guildId), since);

  const actions = db.prepare(`
    SELECT action_name, COUNT(*) AS total
    FROM staff_audit_log
    WHERE guild_id = ? AND created_at >= ?
    GROUP BY action_name
    ORDER BY total DESC, action_name ASC
    LIMIT 8
  `).all(String(guildId), since);

  const staff = db.prepare(`
    SELECT staff_id, COUNT(*) AS total,
           SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) AS failures
    FROM staff_audit_log
    WHERE guild_id = ? AND created_at >= ?
    GROUP BY staff_id
    ORDER BY total DESC
    LIMIT 8
  `).all(String(guildId), since);

  return {
    total: Number(base?.total || 0),
    failures: Number(base?.failures || 0),
    staffers: Number(base?.staffers || 0),
    actions,
    staff
  };
}


function addConfigChange({ guildId, staffId, actionName, before, after }) {
  const result = db.prepare(`
    INSERT INTO guild_config_audit
      (guild_id, staff_id, action_name, before_json, after_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    String(guildId),
    String(staffId),
    String(actionName || "config.update").slice(0, 180),
    JSON.stringify(before || {}),
    JSON.stringify(after || {}),
    Date.now()
  );
  return Number(result.lastInsertRowid);
}

function listConfigChanges(guildId, limit = 30) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  return db.prepare(`
    SELECT id, guild_id, staff_id, action_name, created_at
    FROM guild_config_audit
    WHERE guild_id = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(String(guildId), safeLimit);
}

function countAll(guildId) {
  return Number(db.prepare(`SELECT COUNT(*) AS total FROM staff_audit_log WHERE guild_id = ?`).get(String(guildId))?.total || 0);
}

function cleanupOlderThan(days = 180) {
  const safeDays = Math.max(30, Math.min(3650, Number(days) || 180));
  const cutoff = Date.now() - safeDays * 24 * 60 * 60 * 1000;
  return Number(db.prepare(`DELETE FROM staff_audit_log WHERE created_at < ?`).run(cutoff).changes || 0);
}

module.exports = { add, addConfigChange, listConfigChanges, listRecent, listByStaff, getStats, countAll, cleanupOlderThan };
