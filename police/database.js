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
CREATE TABLE IF NOT EXISTS police_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  suspect_id TEXT NOT NULL,
  victim_id TEXT,
  officer_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity INTEGER NOT NULL DEFAULT 1,
  fine INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  closing_note TEXT,
  closed_by TEXT,
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_police_reports_user
  ON police_reports(guild_id, suspect_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_police_reports_status
  ON police_reports(guild_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS police_arrests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  officer_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  cell TEXT,
  started_at INTEGER NOT NULL,
  expected_release_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  released_at INTEGER,
  released_by TEXT,
  release_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_police_arrests_user
  ON police_arrests(guild_id, user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_police_arrests_active
  ON police_arrests(guild_id, status, expected_release_at);

CREATE TABLE IF NOT EXISTS police_seizures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  officer_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'seized',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  resolution_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_police_seizures_user
  ON police_seizures(guild_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_police_seizures_status
  ON police_seizures(guild_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS police_wanted (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  officer_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL,
  reward INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  resolution_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_police_wanted_user
  ON police_wanted(guild_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_police_wanted_active
  ON police_wanted(guild_id, status, level DESC, created_at DESC);
`);

const q = {
  getActiveArrest: db.prepare(`
    SELECT * FROM police_arrests
    WHERE guild_id = ? AND user_id = ? AND status = 'active'
    ORDER BY started_at DESC LIMIT 1
  `),
  insertArrest: db.prepare(`
    INSERT INTO police_arrests
      (guild_id, user_id, officer_id, reason, duration_minutes, cell, started_at, expected_release_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `),
  releaseArrest: db.prepare(`
    UPDATE police_arrests
    SET status = 'released', released_at = ?, released_by = ?, release_reason = ?
    WHERE id = ? AND status = 'active'
  `),
  expiredArrests: db.prepare(`
    SELECT * FROM police_arrests
    WHERE status = 'active' AND expected_release_at <= ?
    ORDER BY expected_release_at ASC
  `),
  listArrests: db.prepare(`
    SELECT * FROM police_arrests
    WHERE guild_id = ? AND user_id = ?
    ORDER BY started_at DESC LIMIT ?
  `),
  countArrests: db.prepare(`
    SELECT COUNT(*) AS count FROM police_arrests
    WHERE guild_id = ? AND user_id = ?
  `),

  insertReport: db.prepare(`
    INSERT INTO police_reports
      (guild_id, suspect_id, victim_id, officer_id, title, description, severity, fine, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
  `),
  getReport: db.prepare(`SELECT * FROM police_reports WHERE guild_id = ? AND id = ? LIMIT 1`),
  closeReport: db.prepare(`
    UPDATE police_reports
    SET status = 'closed', closing_note = ?, closed_by = ?, closed_at = ?
    WHERE guild_id = ? AND id = ? AND status = 'open'
  `),
  listReports: db.prepare(`
    SELECT * FROM police_reports
    WHERE guild_id = ? AND suspect_id = ?
    ORDER BY created_at DESC LIMIT ?
  `),
  countReports: db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open
    FROM police_reports
    WHERE guild_id = ? AND suspect_id = ?
  `),

  insertSeizure: db.prepare(`
    INSERT INTO police_seizures
      (guild_id, user_id, officer_id, item_name, quantity, notes, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'seized', ?)
  `),
  getSeizure: db.prepare(`SELECT * FROM police_seizures WHERE guild_id = ? AND id = ? LIMIT 1`),
  resolveSeizure: db.prepare(`
    UPDATE police_seizures
    SET status = ?, resolved_at = ?, resolved_by = ?, resolution_note = ?
    WHERE guild_id = ? AND id = ? AND status = 'seized'
  `),
  listSeizures: db.prepare(`
    SELECT * FROM police_seizures
    WHERE guild_id = ? AND user_id = ?
    ORDER BY created_at DESC LIMIT ?
  `),
  listActiveSeizures: db.prepare(`
    SELECT * FROM police_seizures
    WHERE guild_id = ? AND user_id = ? AND status = 'seized'
    ORDER BY created_at DESC LIMIT ?
  `),
  countSeizures: db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'seized' THEN 1 ELSE 0 END) AS active,
      COALESCE(SUM(CASE WHEN status = 'seized' THEN quantity ELSE 0 END), 0) AS active_quantity
    FROM police_seizures
    WHERE guild_id = ? AND user_id = ?
  `),

  deactivateWantedForUser: db.prepare(`
    UPDATE police_wanted
    SET status = 'resolved', resolved_at = ?, resolved_by = ?, resolution_note = ?
    WHERE guild_id = ? AND user_id = ? AND status = 'active'
  `),
  insertWanted: db.prepare(`
    INSERT INTO police_wanted
      (guild_id, user_id, officer_id, level, reason, reward, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
  `),
  getActiveWanted: db.prepare(`
    SELECT * FROM police_wanted
    WHERE guild_id = ? AND user_id = ? AND status = 'active'
    ORDER BY created_at DESC LIMIT 1
  `),
  listWanted: db.prepare(`
    SELECT * FROM police_wanted
    WHERE guild_id = ? AND status = 'active'
    ORDER BY level DESC, created_at DESC LIMIT ?
  `),
  listWantedHistory: db.prepare(`
    SELECT * FROM police_wanted
    WHERE guild_id = ? AND user_id = ?
    ORDER BY created_at DESC LIMIT ?
  `)
};

function now() {
  return Date.now();
}

function createArrest(guildId, userId, officerId, reason, durationMinutes, cell = null) {
  const active = getActiveArrest(guildId, userId);
  if (active) {
    const error = new Error("Este usuário já possui uma prisão ativa.");
    error.code = "ACTIVE_ARREST";
    throw error;
  }

  const startedAt = now();
  const expectedReleaseAt = startedAt + Number(durationMinutes) * 60_000;
  const info = q.insertArrest.run(
    String(guildId), String(userId), String(officerId), String(reason),
    Number(durationMinutes), cell ? String(cell) : null, startedAt, expectedReleaseAt
  );
  return getArrestById(Number(info.lastInsertRowid));
}

const getArrestByIdStmt = db.prepare(`SELECT * FROM police_arrests WHERE id = ? LIMIT 1`);
function getArrestById(id) {
  return getArrestByIdStmt.get(Number(id)) || null;
}

function getActiveArrest(guildId, userId) {
  return q.getActiveArrest.get(String(guildId), String(userId)) || null;
}

function releaseArrestById(id, releasedBy, reason = "Libertado pela polícia") {
  const arrest = getArrestById(id);
  if (!arrest || arrest.status !== "active") return null;
  const releasedAt = now();
  q.releaseArrest.run(releasedAt, String(releasedBy || "system"), String(reason || ""), Number(id));
  return getArrestById(id);
}

function releaseActiveArrest(guildId, userId, releasedBy, reason) {
  const arrest = getActiveArrest(guildId, userId);
  if (!arrest) return null;
  return releaseArrestById(arrest.id, releasedBy, reason);
}

function getExpiredArrests(at = now()) {
  return q.expiredArrests.all(Number(at));
}

function listArrests(guildId, userId, limit = 10) {
  return q.listArrests.all(String(guildId), String(userId), Math.max(1, Math.min(50, Number(limit) || 10)));
}

function createReport({ guildId, suspectId, victimId = null, officerId, title, description, severity = 1, fine = 0 }) {
  const info = q.insertReport.run(
    String(guildId), String(suspectId), victimId ? String(victimId) : null,
    String(officerId), String(title), String(description),
    Math.max(1, Math.min(5, Number(severity) || 1)), Math.max(0, Number(fine) || 0), now()
  );
  return q.getReport.get(String(guildId), Number(info.lastInsertRowid));
}

function getReport(guildId, id) {
  return q.getReport.get(String(guildId), Number(id)) || null;
}

function closeReport(guildId, id, officerId, note = "Ocorrência encerrada") {
  const changed = q.closeReport.run(String(note || ""), String(officerId), now(), String(guildId), Number(id));
  return changed.changes ? getReport(guildId, id) : null;
}

function listReports(guildId, userId, limit = 10) {
  return q.listReports.all(String(guildId), String(userId), Math.max(1, Math.min(50, Number(limit) || 10)));
}

function createSeizure({ guildId, userId, officerId, itemName, quantity = 1, notes = null }) {
  const info = q.insertSeizure.run(
    String(guildId), String(userId), String(officerId), String(itemName),
    Math.max(1, Number(quantity) || 1), notes ? String(notes) : null, now()
  );
  return q.getSeizure.get(String(guildId), Number(info.lastInsertRowid));
}

function getSeizure(guildId, id) {
  return q.getSeizure.get(String(guildId), Number(id)) || null;
}

function resolveSeizure(guildId, id, status, officerId, note = "") {
  if (!["returned", "destroyed"].includes(status)) throw new Error("Status de resolução inválido.");
  const changed = q.resolveSeizure.run(status, now(), String(officerId), String(note || ""), String(guildId), Number(id));
  return changed.changes ? getSeizure(guildId, id) : null;
}

function listSeizures(guildId, userId, limit = 10, activeOnly = false) {
  const stmt = activeOnly ? q.listActiveSeizures : q.listSeizures;
  return stmt.all(String(guildId), String(userId), Math.max(1, Math.min(50, Number(limit) || 10)));
}

function setWanted({ guildId, userId, officerId, level = 1, reason, reward = 0 }) {
  const t = now();
  q.deactivateWantedForUser.run(t, String(officerId), "Mandado substituído por novo registro", String(guildId), String(userId));
  const info = q.insertWanted.run(
    String(guildId), String(userId), String(officerId),
    Math.max(1, Math.min(5, Number(level) || 1)), String(reason), Math.max(0, Number(reward) || 0), t
  );
  return db.prepare(`SELECT * FROM police_wanted WHERE id = ?`).get(Number(info.lastInsertRowid));
}

function resolveWanted(guildId, userId, officerId, note = "Mandado removido") {
  const active = getActiveWanted(guildId, userId);
  if (!active) return null;
  q.deactivateWantedForUser.run(now(), String(officerId), String(note || ""), String(guildId), String(userId));
  return { ...active, status: "resolved" };
}

function getActiveWanted(guildId, userId) {
  return q.getActiveWanted.get(String(guildId), String(userId)) || null;
}

function listWanted(guildId, limit = 25) {
  return q.listWanted.all(String(guildId), Math.max(1, Math.min(50, Number(limit) || 25)));
}

function listWantedHistory(guildId, userId, limit = 10) {
  return q.listWantedHistory.all(String(guildId), String(userId), Math.max(1, Math.min(50, Number(limit) || 10)));
}

function getSummary(guildId, userId) {
  const reports = q.countReports.get(String(guildId), String(userId)) || { total: 0, open: 0 };
  const seizures = q.countSeizures.get(String(guildId), String(userId)) || { total: 0, active: 0, active_quantity: 0 };
  const arrests = q.countArrests.get(String(guildId), String(userId)) || { count: 0 };
  return {
    reportsTotal: Number(reports.total || 0),
    reportsOpen: Number(reports.open || 0),
    arrestsTotal: Number(arrests.count || 0),
    activeArrest: getActiveArrest(guildId, userId),
    seizuresTotal: Number(seizures.total || 0),
    seizuresActive: Number(seizures.active || 0),
    seizedQuantity: Number(seizures.active_quantity || 0),
    wanted: getActiveWanted(guildId, userId)
  };
}

module.exports = {
  db,
  createArrest,
  getArrestById,
  getActiveArrest,
  releaseArrestById,
  releaseActiveArrest,
  getExpiredArrests,
  listArrests,
  createReport,
  getReport,
  closeReport,
  listReports,
  createSeizure,
  getSeizure,
  resolveSeizure,
  listSeizures,
  setWanted,
  resolveWanted,
  getActiveWanted,
  listWanted,
  listWantedHistory,
  getSummary
};
