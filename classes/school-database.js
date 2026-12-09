const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_school_settings (
  guild_id TEXT PRIMARY KEY,
  progression_enabled INTEGER NOT NULL DEFAULT 1,
  reset_points_on_promotion INTEGER NOT NULL DEFAULT 1,
  auto_assign_class INTEGER NOT NULL DEFAULT 1,
  year_1_role_id TEXT,
  year_2_role_id TEXT,
  year_3_role_id TEXT,
  year_1_threshold INTEGER NOT NULL DEFAULT 80,
  year_2_threshold INTEGER NOT NULL DEFAULT 120,
  year_3_threshold INTEGER NOT NULL DEFAULT 180,
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_school_classes (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  year INTEGER NOT NULL,
  room_name TEXT NOT NULL DEFAULT '',
  role_id TEXT,
  capacity INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_school_classes_guild
ON nexora_school_classes(guild_id, year, active, sort_order, created_at);

CREATE TABLE IF NOT EXISTS nexora_school_actions (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  year INTEGER,
  affected_count INTEGER NOT NULL DEFAULT 0,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_school_actions_guild
ON nexora_school_actions(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_school_meta (
  guild_id TEXT PRIMARY KEY,
  classes_initialized INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
`);

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function boolInt(value, fallback = true) {
  if (value === undefined || value === null) return fallback ? 1 : 0;
  return value === true || value === 1 || value === '1' ? 1 : 0;
}

function cleanText(value, max = 100) {
  return String(value ?? '').trim().slice(0, max);
}

function normalizeSettings(row, fallbackRoles = {}) {
  const now = Date.now();
  return {
    guildId: String(row?.guild_id || ''),
    progressionEnabled: row ? Number(row.progression_enabled) === 1 : true,
    resetPointsOnPromotion: row ? Number(row.reset_points_on_promotion) === 1 : true,
    autoAssignClass: row ? Number(row.auto_assign_class) === 1 : true,
    yearRoles: {
      1: String(row?.year_1_role_id || fallbackRoles[1] || ''),
      2: String(row?.year_2_role_id || fallbackRoles[2] || ''),
      3: String(row?.year_3_role_id || fallbackRoles[3] || '')
    },
    thresholds: {
      1: clampInt(row?.year_1_threshold, 1, 1000000, 80),
      2: clampInt(row?.year_2_threshold, 1, 1000000, 120),
      3: clampInt(row?.year_3_threshold, 1, 1000000, 180)
    },
    updatedBy: row?.updated_by || null,
    updatedAt: Number(row?.updated_at || now)
  };
}

function settings(guildId, fallbackRoles = {}) {
  const id = String(guildId || '');
  const row = db.prepare(`SELECT * FROM nexora_school_settings WHERE guild_id = ? LIMIT 1`).get(id);
  const normalized = normalizeSettings(row, fallbackRoles);
  normalized.guildId = id;
  return normalized;
}

function setSettings(guildId, patch = {}, updatedBy = null, fallbackRoles = {}) {
  const current = settings(guildId, fallbackRoles);
  const yearRoles = { ...current.yearRoles };
  const thresholds = { ...current.thresholds };
  for (const year of [1, 2, 3]) {
    if (patch.yearRoles && Object.prototype.hasOwnProperty.call(patch.yearRoles, year)) {
      yearRoles[year] = cleanText(patch.yearRoles[year], 32);
    }
    if (patch.thresholds && Object.prototype.hasOwnProperty.call(patch.thresholds, year)) {
      thresholds[year] = clampInt(patch.thresholds[year], 1, 1000000, current.thresholds[year]);
    }
  }
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_school_settings (
      guild_id, progression_enabled, reset_points_on_promotion, auto_assign_class,
      year_1_role_id, year_2_role_id, year_3_role_id,
      year_1_threshold, year_2_threshold, year_3_threshold,
      updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      progression_enabled = excluded.progression_enabled,
      reset_points_on_promotion = excluded.reset_points_on_promotion,
      auto_assign_class = excluded.auto_assign_class,
      year_1_role_id = excluded.year_1_role_id,
      year_2_role_id = excluded.year_2_role_id,
      year_3_role_id = excluded.year_3_role_id,
      year_1_threshold = excluded.year_1_threshold,
      year_2_threshold = excluded.year_2_threshold,
      year_3_threshold = excluded.year_3_threshold,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `).run(
    String(guildId),
    Object.prototype.hasOwnProperty.call(patch, 'progressionEnabled') ? boolInt(patch.progressionEnabled, current.progressionEnabled) : (current.progressionEnabled ? 1 : 0),
    Object.prototype.hasOwnProperty.call(patch, 'resetPointsOnPromotion') ? boolInt(patch.resetPointsOnPromotion, current.resetPointsOnPromotion) : (current.resetPointsOnPromotion ? 1 : 0),
    Object.prototype.hasOwnProperty.call(patch, 'autoAssignClass') ? boolInt(patch.autoAssignClass, current.autoAssignClass) : (current.autoAssignClass ? 1 : 0),
    yearRoles[1] || null, yearRoles[2] || null, yearRoles[3] || null,
    thresholds[1], thresholds[2], thresholds[3],
    updatedBy ? String(updatedBy) : null,
    now
  );
  return settings(guildId, fallbackRoles);
}

function normalizeClass(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    guildId: String(row.guild_id),
    name: String(row.name),
    year: Number(row.year),
    roomName: String(row.room_name || ''),
    roleId: String(row.role_id || ''),
    capacity: Number(row.capacity || 0),
    sortOrder: Number(row.sort_order || 0),
    active: Number(row.active) === 1,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  };
}

function listClasses(guildId, { activeOnly = true, year = null } = {}) {
  const clauses = ['guild_id = ?'];
  const args = [String(guildId || '')];
  if (activeOnly) clauses.push('active = 1');
  if ([1, 2, 3].includes(Number(year))) {
    clauses.push('year = ?');
    args.push(Number(year));
  }
  return db.prepare(`
    SELECT * FROM nexora_school_classes
    WHERE ${clauses.join(' AND ')}
    ORDER BY year ASC, sort_order ASC, created_at ASC
  `).all(...args).map(normalizeClass);
}

function getClass(guildId, classId) {
  return normalizeClass(db.prepare(`
    SELECT * FROM nexora_school_classes WHERE guild_id = ? AND id = ? LIMIT 1
  `).get(String(guildId || ''), String(classId || '')));
}

function createClass(guildId, input = {}) {
  const year = clampInt(input.year, 1, 3, 1);
  const name = cleanText(input.name, 80);
  if (!name) throw new Error('Informe o nome da turma.');
  const id = crypto.randomUUID();
  const now = Date.now();
  const sortRow = db.prepare(`SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM nexora_school_classes WHERE guild_id = ? AND year = ?`).get(String(guildId), year);
  const sortOrder = Object.prototype.hasOwnProperty.call(input, 'sortOrder')
    ? clampInt(input.sortOrder, 0, 10000, Number(sortRow?.max_order || -1) + 1)
    : Number(sortRow?.max_order || -1) + 1;
  db.prepare(`
    INSERT INTO nexora_school_classes
      (id, guild_id, name, year, room_name, role_id, capacity, sort_order, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    id, String(guildId), name, year, cleanText(input.roomName, 80), cleanText(input.roleId, 32) || null,
    clampInt(input.capacity, 0, 10000, 0), sortOrder, now, now
  );
  return getClass(guildId, id);
}

function updateClass(guildId, classId, patch = {}) {
  const current = getClass(guildId, classId);
  if (!current) return null;
  const next = {
    name: Object.prototype.hasOwnProperty.call(patch, 'name') ? cleanText(patch.name, 80) : current.name,
    year: Object.prototype.hasOwnProperty.call(patch, 'year') ? clampInt(patch.year, 1, 3, current.year) : current.year,
    roomName: Object.prototype.hasOwnProperty.call(patch, 'roomName') ? cleanText(patch.roomName, 80) : current.roomName,
    roleId: Object.prototype.hasOwnProperty.call(patch, 'roleId') ? cleanText(patch.roleId, 32) : current.roleId,
    capacity: Object.prototype.hasOwnProperty.call(patch, 'capacity') ? clampInt(patch.capacity, 0, 10000, current.capacity) : current.capacity,
    sortOrder: Object.prototype.hasOwnProperty.call(patch, 'sortOrder') ? clampInt(patch.sortOrder, 0, 10000, current.sortOrder) : current.sortOrder,
    active: Object.prototype.hasOwnProperty.call(patch, 'active') ? Boolean(patch.active) : current.active
  };
  if (!next.name) throw new Error('Informe o nome da turma.');
  db.prepare(`
    UPDATE nexora_school_classes SET
      name = ?, year = ?, room_name = ?, role_id = ?, capacity = ?, sort_order = ?, active = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(next.name, next.year, next.roomName, next.roleId || null, next.capacity, next.sortOrder, next.active ? 1 : 0, Date.now(), String(guildId), String(classId));
  return getClass(guildId, classId);
}

function removeClass(guildId, classId) {
  return db.prepare(`DELETE FROM nexora_school_classes WHERE guild_id = ? AND id = ?`).run(String(guildId || ''), String(classId || '')).changes > 0;
}

function ensureLegacyClasses(guildId, definitions = []) {
  const id = String(guildId || '');
  const existing = listClasses(id, { activeOnly: false });
  const meta = db.prepare(`SELECT classes_initialized FROM nexora_school_meta WHERE guild_id = ? LIMIT 1`).get(id);
  if (meta && Number(meta.classes_initialized) === 1) return existing;

  // Migração segura: se o servidor já possui registros, apenas marca como
  // inicializado. Se ainda não possui, importa uma única vez as turmas legadas.
  if (!existing.length) {
    for (const item of definitions) createClass(id, item);
  }
  db.prepare(`
    INSERT INTO nexora_school_meta (guild_id, classes_initialized, updated_at)
    VALUES (?, 1, ?)
    ON CONFLICT(guild_id) DO UPDATE SET classes_initialized = 1, updated_at = excluded.updated_at
  `).run(id, Date.now());
  return listClasses(id, { activeOnly: false });
}

function addAction({ guildId, actorId = null, action, year = null, affectedCount = 0, details = {} }) {
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO nexora_school_actions (id, guild_id, actor_id, action, year, affected_count, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, String(guildId), actorId ? String(actorId) : null, String(action), [1,2,3].includes(Number(year)) ? Number(year) : null, Math.max(0, Number(affectedCount || 0)), JSON.stringify(details || {}), Date.now());
  return id;
}

function listActions(guildId, limit = 30) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  return db.prepare(`
    SELECT * FROM nexora_school_actions WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
  `).all(String(guildId || ''), safeLimit).map(row => {
    let details = {};
    try { details = JSON.parse(row.details_json || '{}'); } catch {}
    return {
      id: String(row.id), guildId: String(row.guild_id), actorId: row.actor_id || null,
      action: String(row.action), year: row.year === null ? null : Number(row.year),
      affectedCount: Number(row.affected_count || 0), details, createdAt: Number(row.created_at || 0)
    };
  });
}

module.exports = {
  settings,
  setSettings,
  listClasses,
  getClass,
  createClass,
  updateClass,
  removeClass,
  ensureLegacyClasses,
  addAction,
  listActions
};
