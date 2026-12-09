const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("../../utils/database-path");

const db = new Database(resolveDatabasePath());
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

const DEFAULTS = Object.freeze({
  enabled: 1,
  anti_nuke: 1,
  anti_raid: 0,
  anti_link: 0,
  anti_spam: 0,
  bot_protection: 1,
  block_unauthorized_bots: 0,
  mode: "monitor",
  log_channel_id: null,
  security_role_id: null,
  quarantine_role_id: null,
  default_punishment: "remove_roles",
  nuke_window_seconds: 10,
  channel_delete_limit: 3,
  channel_create_limit: 6,
  role_delete_limit: 3,
  role_create_limit: 6,
  ban_limit: 5,
  kick_limit: 5,
  webhook_limit: 4,
  role_update_limit: 5,
  guild_update_limit: 3,
  raid_join_limit: 10,
  raid_window_seconds: 20,
  raid_protection_minutes: 10,
  min_account_age_hours: 24,
  punish_new_accounts_on_raid: 0,
  spam_message_limit: 7,
  spam_window_seconds: 8,
  spam_repeat_limit: 4,
  spam_mention_limit: 6,
  spam_timeout_minutes: 10,
  link_repeat_limit: 3,
  link_timeout_minutes: 15,
  allow_discord_invites: 0,
  block_everyone_mentions: 1,
  delete_suspicious_links: 1,
  warn_suspicious_links: 1,
  auto_warning_links: 0,
  lockdown_enabled: 0,
  updated_at: 0
});

const BOOL_FIELDS = new Set([
  "enabled", "anti_nuke", "anti_raid", "anti_link", "anti_spam",
  "bot_protection", "block_unauthorized_bots", "punish_new_accounts_on_raid",
  "allow_discord_invites", "block_everyone_mentions", "delete_suspicious_links",
  "warn_suspicious_links", "auto_warning_links", "lockdown_enabled"
]);

const INT_FIELDS = new Set([
  "nuke_window_seconds", "channel_delete_limit", "channel_create_limit",
  "role_delete_limit", "role_create_limit", "ban_limit", "kick_limit",
  "webhook_limit", "role_update_limit", "guild_update_limit", "raid_join_limit",
  "raid_window_seconds", "raid_protection_minutes", "min_account_age_hours",
  "spam_message_limit", "spam_window_seconds", "spam_repeat_limit",
  "spam_mention_limit", "spam_timeout_minutes", "link_repeat_limit",
  "link_timeout_minutes"
]);

const TEXT_FIELDS = new Set([
  "mode", "log_channel_id", "security_role_id", "quarantine_role_id", "default_punishment"
]);

const SETTING_FIELDS = new Set([...BOOL_FIELDS, ...INT_FIELDS, ...TEXT_FIELDS]);

// As tabelas são isoladas por guild_id e não removem dados de versões anteriores.
db.exec(`
CREATE TABLE IF NOT EXISTS security_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  anti_nuke INTEGER NOT NULL DEFAULT 1,
  anti_raid INTEGER NOT NULL DEFAULT 0,
  anti_link INTEGER NOT NULL DEFAULT 0,
  anti_spam INTEGER NOT NULL DEFAULT 0,
  bot_protection INTEGER NOT NULL DEFAULT 1,
  block_unauthorized_bots INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'monitor',
  log_channel_id TEXT,
  security_role_id TEXT,
  quarantine_role_id TEXT,
  default_punishment TEXT NOT NULL DEFAULT 'remove_roles',
  nuke_window_seconds INTEGER NOT NULL DEFAULT 10,
  channel_delete_limit INTEGER NOT NULL DEFAULT 3,
  channel_create_limit INTEGER NOT NULL DEFAULT 6,
  role_delete_limit INTEGER NOT NULL DEFAULT 3,
  role_create_limit INTEGER NOT NULL DEFAULT 6,
  ban_limit INTEGER NOT NULL DEFAULT 5,
  kick_limit INTEGER NOT NULL DEFAULT 5,
  webhook_limit INTEGER NOT NULL DEFAULT 4,
  role_update_limit INTEGER NOT NULL DEFAULT 5,
  guild_update_limit INTEGER NOT NULL DEFAULT 3,
  raid_join_limit INTEGER NOT NULL DEFAULT 10,
  raid_window_seconds INTEGER NOT NULL DEFAULT 20,
  raid_protection_minutes INTEGER NOT NULL DEFAULT 10,
  min_account_age_hours INTEGER NOT NULL DEFAULT 24,
  punish_new_accounts_on_raid INTEGER NOT NULL DEFAULT 0,
  spam_message_limit INTEGER NOT NULL DEFAULT 7,
  spam_window_seconds INTEGER NOT NULL DEFAULT 8,
  spam_repeat_limit INTEGER NOT NULL DEFAULT 4,
  spam_mention_limit INTEGER NOT NULL DEFAULT 6,
  spam_timeout_minutes INTEGER NOT NULL DEFAULT 10,
  link_repeat_limit INTEGER NOT NULL DEFAULT 3,
  link_timeout_minutes INTEGER NOT NULL DEFAULT 15,
  allow_discord_invites INTEGER NOT NULL DEFAULT 0,
  block_everyone_mentions INTEGER NOT NULL DEFAULT 1,
  delete_suspicious_links INTEGER NOT NULL DEFAULT 1,
  warn_suspicious_links INTEGER NOT NULL DEFAULT 1,
  auto_warning_links INTEGER NOT NULL DEFAULT 0,
  lockdown_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS security_whitelist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK(target_type IN ('user','role')),
  target_id TEXT NOT NULL,
  added_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(guild_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS security_incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  action TEXT,
  target_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  response TEXT,
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS security_action_counters (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  window_started_at INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id, user_id, action)
);

CREATE TABLE IF NOT EXISTS security_domains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  domain TEXT NOT NULL,
  list_type TEXT NOT NULL CHECK(list_type IN ('allow','block')),
  added_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(guild_id, domain, list_type)
);

CREATE TABLE IF NOT EXISTS security_raid_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  member_id TEXT,
  account_created_at INTEGER,
  suspicious INTEGER NOT NULL DEFAULT 0,
  raid_active INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS security_backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  created_by TEXT,
  snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS security_lockdown_state (
  guild_id TEXT PRIMARY KEY,
  active INTEGER NOT NULL DEFAULT 0,
  actor_id TEXT,
  reason TEXT,
  state_json TEXT NOT NULL DEFAULT '{}',
  started_at INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_incidents_guild_created
ON security_incidents(guild_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_incidents_user_created
ON security_incidents(guild_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_whitelist_guild
ON security_whitelist(guild_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_security_domains_guild
ON security_domains(guild_id, list_type, domain);
CREATE INDEX IF NOT EXISTS idx_security_raid_guild_created
ON security_raid_events(guild_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_backups_guild_created
ON security_backups(guild_id, created_at DESC);
`);


// Central persistente de monitoramento (V6.4+)
db.exec(`
CREATE TABLE IF NOT EXISTS security_monitoring (
  guild_id TEXT PRIMARY KEY,
  category_id TEXT,
  bans_channel_id TEXT,
  bans_panel_message_id TEXT,
  suspicious_channel_id TEXT,
  suspicious_panel_message_id TEXT,
  watch_channel_id TEXT,
  watch_panel_message_id TEXT,
  deleted_channel_id TEXT,
  deleted_panel_message_id TEXT,
  nuke_channel_id TEXT,
  nuke_panel_message_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS security_metrics (
  guild_id TEXT PRIMARY KEY,
  bans INTEGER NOT NULL DEFAULT 0,
  suspicious INTEGER NOT NULL DEFAULT 0,
  deleted_messages INTEGER NOT NULL DEFAULT 0,
  nuke_attempts INTEGER NOT NULL DEFAULT 0,
  nuke_blocked INTEGER NOT NULL DEFAULT 0,
  watch_alerts INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS security_risk (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  last_reason TEXT,
  last_event_at INTEGER NOT NULL DEFAULT 0,
  last_decay_at INTEGER NOT NULL DEFAULT 0,
  last_alert_level INTEGER NOT NULL DEFAULT 0,
  last_alert_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_security_risk_guild_score
ON security_risk(guild_id, score DESC);
`);

// Migração V6.5.4: versões anteriores armazenavam security_metrics no formato
// (guild_id, metric, value). A Central nova usa uma linha por servidor com
// colunas próprias. CREATE TABLE IF NOT EXISTS não altera tabelas antigas, então
// migramos automaticamente e preservamos os contadores existentes.
function migrateLegacySecurityMetrics() {
  const columns = db.prepare(`PRAGMA table_info(security_metrics)`).all();
  const names = new Set(columns.map(column => String(column.name)));
  const legacyShape = names.has("metric") && names.has("value") && !names.has("bans");
  if (!legacyShape) return false;

  const migrate = db.transaction(() => {
    db.exec(`DROP TABLE IF EXISTS security_metrics_v654_new;`);
    db.exec(`
      CREATE TABLE security_metrics_v654_new (
        guild_id TEXT PRIMARY KEY,
        bans INTEGER NOT NULL DEFAULT 0,
        suspicious INTEGER NOT NULL DEFAULT 0,
        deleted_messages INTEGER NOT NULL DEFAULT 0,
        nuke_attempts INTEGER NOT NULL DEFAULT 0,
        nuke_blocked INTEGER NOT NULL DEFAULT 0,
        watch_alerts INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      );

      INSERT INTO security_metrics_v654_new
        (guild_id, bans, suspicious, deleted_messages, nuke_attempts, nuke_blocked, watch_alerts, updated_at)
      SELECT
        guild_id,
        SUM(CASE WHEN metric = 'bans' THEN value ELSE 0 END),
        SUM(CASE WHEN metric = 'suspicious' THEN value ELSE 0 END),
        SUM(CASE WHEN metric = 'deleted_messages' THEN value ELSE 0 END),
        SUM(CASE WHEN metric = 'nuke_attempts' THEN value ELSE 0 END),
        SUM(CASE WHEN metric = 'nuke_blocked' THEN value ELSE 0 END),
        SUM(CASE WHEN metric = 'watch_alerts' THEN value ELSE 0 END),
        MAX(updated_at)
      FROM security_metrics
      GROUP BY guild_id;

      DROP TABLE security_metrics;
      ALTER TABLE security_metrics_v654_new RENAME TO security_metrics;
    `);
  });

  migrate();
  console.log("✅ [security] security_metrics legado migrado para o formato V6.5.4.");
  return true;
}

migrateLegacySecurityMetrics();

const MONITOR_FIELDS = new Set([
  "category_id",
  "bans_channel_id", "bans_panel_message_id",
  "suspicious_channel_id", "suspicious_panel_message_id",
  "watch_channel_id", "watch_panel_message_id",
  "deleted_channel_id", "deleted_panel_message_id",
  "nuke_channel_id", "nuke_panel_message_id"
]);

const METRIC_FIELDS = new Set([
  "bans", "suspicious", "deleted_messages",
  "nuke_attempts", "nuke_blocked", "watch_alerts"
]);

const getSettingsStmt = db.prepare(`SELECT * FROM security_settings WHERE guild_id = ? LIMIT 1`);
const insertSettingsStmt = db.prepare(`
  INSERT INTO security_settings (guild_id, updated_at)
  VALUES (?, ?)
  ON CONFLICT(guild_id) DO NOTHING
`);

function normalizeSettings(row) {
  const merged = { ...DEFAULTS, ...(row || {}) };
  for (const field of BOOL_FIELDS) merged[field] = Number(merged[field]) ? 1 : 0;
  for (const field of INT_FIELDS) {
    const parsed = Number(merged[field]);
    const fallback = Number(DEFAULTS[field]) || 0;
    merged[field] = Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : fallback;
  }
  return merged;
}

function getSettings(guildId) {
  const gid = String(guildId);
  insertSettingsStmt.run(gid, Date.now());
  return normalizeSettings(getSettingsStmt.get(gid));
}

function updateSettings(guildId, patch = {}) {
  const gid = String(guildId);
  getSettings(gid);
  const entries = Object.entries(patch).filter(([key]) => SETTING_FIELDS.has(key));
  if (!entries.length) return getSettings(gid);

  const clean = {};
  for (const [key, value] of entries) {
    if (BOOL_FIELDS.has(key)) clean[key] = value ? 1 : 0;
    else if (INT_FIELDS.has(key)) clean[key] = Math.max(0, Math.trunc(Number(value) || 0));
    else clean[key] = value == null || value === "" ? null : String(value).slice(0, 200);
  }
  clean.updated_at = Date.now();

  const fields = Object.keys(clean);
  db.prepare(`UPDATE security_settings SET ${fields.map(key => `${key} = ?`).join(", ")} WHERE guild_id = ?`)
    .run(...fields.map(key => clean[key]), gid);
  return getSettings(gid);
}

function listWhitelist(guildId) {
  return db.prepare(`SELECT * FROM security_whitelist WHERE guild_id = ? ORDER BY target_type, created_at ASC`)
    .all(String(guildId));
}

function addWhitelist(guildId, type, targetId, actorId) {
  const t = type === "role" ? "role" : "user";
  db.prepare(`
    INSERT INTO security_whitelist (guild_id, target_type, target_id, added_by, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, target_type, target_id) DO UPDATE SET added_by = excluded.added_by
  `).run(String(guildId), t, String(targetId), actorId ? String(actorId) : null, Date.now());
  return true;
}

function removeWhitelist(guildId, type, targetId) {
  return db.prepare(`DELETE FROM security_whitelist WHERE guild_id = ? AND target_type = ? AND target_id = ?`)
    .run(String(guildId), type === "role" ? "role" : "user", String(targetId)).changes > 0;
}

function isWhitelisted(guildId, userId, roleIds = []) {
  const rows = db.prepare(`
    SELECT target_type, target_id FROM security_whitelist
    WHERE guild_id = ? AND (
      (target_type = 'user' AND target_id = ?)
      OR target_type = 'role'
    )
  `).all(String(guildId), String(userId));
  const roles = new Set((roleIds || []).map(String));
  return rows.some(row => row.target_type === "user" || roles.has(String(row.target_id)));
}

function addIncident(data = {}) {
  const info = {
    guildId: String(data.guildId),
    userId: data.userId ? String(data.userId) : null,
    type: String(data.type || "security"),
    severity: String(data.severity || "info"),
    action: data.action ? String(data.action) : null,
    targetId: data.targetId ? String(data.targetId) : null,
    details: data.details && typeof data.details === "object" ? data.details : {},
    response: data.response ? String(data.response) : null,
    blocked: data.blocked ? 1 : 0,
    createdAt: Number(data.createdAt) || Date.now()
  };
  const result = db.prepare(`
    INSERT INTO security_incidents
      (guild_id, user_id, type, severity, action, target_id, details_json, response, blocked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(info.guildId, info.userId, info.type, info.severity, info.action, info.targetId,
    JSON.stringify(info.details), info.response, info.blocked, info.createdAt);
  return Number(result.lastInsertRowid);
}

function listIncidents(guildId, limit = 20) {
  return db.prepare(`SELECT * FROM security_incidents WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?`)
    .all(String(guildId), Math.max(1, Math.min(100, Number(limit) || 20)));
}

function lastIncident(guildId) {
  return db.prepare(`SELECT * FROM security_incidents WHERE guild_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(String(guildId)) || null;
}

function countIncidentsSince(guildId, since, filters = {}) {
  const clauses = ["guild_id = ?", "created_at >= ?"];
  const params = [String(guildId), Number(since) || 0];
  if (filters.type) { clauses.push("type = ?"); params.push(String(filters.type)); }
  if (filters.blocked != null) { clauses.push("blocked = ?"); params.push(filters.blocked ? 1 : 0); }
  return Number(db.prepare(`SELECT COUNT(*) AS total FROM security_incidents WHERE ${clauses.join(" AND ")}`).get(...params)?.total || 0);
}

function touchCounter(guildId, userId, action, windowMs) {
  const gid = String(guildId); const uid = String(userId); const act = String(action); const now = Date.now();
  const existing = db.prepare(`SELECT * FROM security_action_counters WHERE guild_id = ? AND user_id = ? AND action = ?`)
    .get(gid, uid, act);
  if (!existing || now - Number(existing.window_started_at) > Number(windowMs)) {
    db.prepare(`
      INSERT INTO security_action_counters (guild_id, user_id, action, window_started_at, count, updated_at)
      VALUES (?, ?, ?, ?, 1, ?)
      ON CONFLICT(guild_id, user_id, action) DO UPDATE SET window_started_at = excluded.window_started_at, count = 1, updated_at = excluded.updated_at
    `).run(gid, uid, act, now, now);
    return 1;
  }
  db.prepare(`UPDATE security_action_counters SET count = count + 1, updated_at = ? WHERE guild_id = ? AND user_id = ? AND action = ?`)
    .run(now, gid, uid, act);
  return Number(existing.count || 0) + 1;
}

function pruneCounters(before = Date.now() - 86400000) {
  return db.prepare(`DELETE FROM security_action_counters WHERE updated_at < ?`).run(Number(before)).changes;
}

function normalizeDomain(domain) {
  return String(domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0].replace(/^www\./, "").replace(/\.$/, "").slice(0, 253);
}

function addDomain(guildId, domain, listType, actorId) {
  const value = normalizeDomain(domain);
  if (!value || !value.includes(".")) throw new Error("Domínio inválido.");
  const type = listType === "block" ? "block" : "allow";
  db.prepare(`
    INSERT INTO security_domains (guild_id, domain, list_type, added_by, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, domain, list_type) DO UPDATE SET added_by = excluded.added_by
  `).run(String(guildId), value, type, actorId ? String(actorId) : null, Date.now());
  return value;
}

function removeDomain(guildId, domain, listType) {
  return db.prepare(`DELETE FROM security_domains WHERE guild_id = ? AND domain = ? AND list_type = ?`)
    .run(String(guildId), normalizeDomain(domain), listType === "block" ? "block" : "allow").changes > 0;
}

function listDomains(guildId, listType = null) {
  if (listType) {
    return db.prepare(`SELECT * FROM security_domains WHERE guild_id = ? AND list_type = ? ORDER BY domain ASC`)
      .all(String(guildId), listType === "block" ? "block" : "allow");
  }
  return db.prepare(`SELECT * FROM security_domains WHERE guild_id = ? ORDER BY list_type, domain ASC`).all(String(guildId));
}

function recordRaidJoin(guildId, memberId, accountCreatedAt, suspicious, raidActive) {
  db.prepare(`
    INSERT INTO security_raid_events (guild_id, member_id, account_created_at, suspicious, raid_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(String(guildId), String(memberId), Number(accountCreatedAt) || null, suspicious ? 1 : 0, raidActive ? 1 : 0, Date.now());
}

function createBackup(guildId, actorId, snapshot) {
  const result = db.prepare(`INSERT INTO security_backups (guild_id, created_by, snapshot_json, created_at) VALUES (?, ?, ?, ?)`)
    .run(String(guildId), actorId ? String(actorId) : null, JSON.stringify(snapshot || {}), Date.now());
  return Number(result.lastInsertRowid);
}

function getBackup(guildId, backupId = null) {
  if (backupId != null) {
    return db.prepare(`SELECT * FROM security_backups WHERE guild_id = ? AND id = ? LIMIT 1`).get(String(guildId), Number(backupId)) || null;
  }
  return db.prepare(`SELECT * FROM security_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT 1`).get(String(guildId)) || null;
}

function listBackups(guildId, limit = 10) {
  return db.prepare(`SELECT id, guild_id, created_by, created_at FROM security_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?`)
    .all(String(guildId), Math.max(1, Math.min(25, Number(limit) || 10)));
}

function getLockdownState(guildId) {
  return db.prepare(`SELECT * FROM security_lockdown_state WHERE guild_id = ? LIMIT 1`).get(String(guildId)) || null;
}

function setLockdownState(guildId, state = {}) {
  const now = Date.now();
  db.prepare(`
    INSERT INTO security_lockdown_state (guild_id, active, actor_id, reason, state_json, started_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      active = excluded.active, actor_id = excluded.actor_id, reason = excluded.reason,
      state_json = excluded.state_json, started_at = excluded.started_at, updated_at = excluded.updated_at
  `).run(String(guildId), state.active ? 1 : 0, state.actorId ? String(state.actorId) : null,
    state.reason ? String(state.reason).slice(0, 500) : null, JSON.stringify(state.data || {}),
    state.startedAt || (state.active ? now : null), now);
  updateSettings(guildId, { lockdown_enabled: state.active ? 1 : 0 });
  return getLockdownState(guildId);
}


function getMonitoring(guildId) {
  return db.prepare(`SELECT * FROM security_monitoring WHERE guild_id = ? LIMIT 1`)
    .get(String(guildId)) || null;
}

function upsertMonitoring(guildId, patch = {}) {
  const gid = String(guildId);
  const now = Date.now();
  db.prepare(`
    INSERT INTO security_monitoring (guild_id, updated_at)
    VALUES (?, ?)
    ON CONFLICT(guild_id) DO NOTHING
  `).run(gid, now);

  const clean = {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (!MONITOR_FIELDS.has(key)) continue;
    clean[key] = value == null || value === "" ? null : String(value);
  }
  clean.updated_at = now;
  const fields = Object.keys(clean);
  db.prepare(`UPDATE security_monitoring SET ${fields.map(key => `${key} = ?`).join(", ")} WHERE guild_id = ?`)
    .run(...fields.map(key => clean[key]), gid);
  return getMonitoring(gid);
}

function clearMonitoring(guildId) {
  return db.prepare(`DELETE FROM security_monitoring WHERE guild_id = ?`).run(String(guildId)).changes > 0;
}

function ensureMetrics(guildId) {
  const gid = String(guildId);
  db.prepare(`
    INSERT INTO security_metrics (guild_id, updated_at)
    VALUES (?, ?)
    ON CONFLICT(guild_id) DO NOTHING
  `).run(gid, Date.now());
  return gid;
}

function getMetrics(guildId) {
  const gid = ensureMetrics(guildId);
  const row = db.prepare(`SELECT * FROM security_metrics WHERE guild_id = ? LIMIT 1`).get(gid) || {};
  return {
    guild_id: gid,
    bans: Number(row.bans || 0),
    suspicious: Number(row.suspicious || 0),
    deleted_messages: Number(row.deleted_messages || 0),
    nuke_attempts: Number(row.nuke_attempts || 0),
    nuke_blocked: Number(row.nuke_blocked || 0),
    watch_alerts: Number(row.watch_alerts || 0),
    updated_at: Number(row.updated_at || 0)
  };
}

function incrementMetric(guildId, field, amount = 1) {
  if (!METRIC_FIELDS.has(String(field))) return getMetrics(guildId);
  const gid = ensureMetrics(guildId);
  const delta = Math.trunc(Number(amount) || 0);
  db.prepare(`UPDATE security_metrics SET ${field} = MAX(0, ${field} + ?), updated_at = ? WHERE guild_id = ?`)
    .run(delta, Date.now(), gid);
  return getMetrics(gid);
}

function riskBand(score) {
  const value = Math.max(0, Math.min(100, Number(score) || 0));
  if (value >= 90) return 4;
  if (value >= 75) return 3;
  if (value >= 50) return 2;
  if (value >= 25) return 1;
  return 0;
}

function applyRiskDecayRow(row) {
  if (!row) return null;
  const now = Date.now();
  const base = Number(row.last_decay_at || row.last_event_at || row.updated_at || now);
  const steps = Math.max(0, Math.floor((now - base) / (10 * 60 * 1000)));
  if (!steps) return row;

  const nextScore = Math.max(0, Number(row.score || 0) - steps);
  const nextDecayAt = base + (steps * 10 * 60 * 1000);
  const nextLevel = Math.min(Number(row.last_alert_level || 0), riskBand(nextScore));
  db.prepare(`
    UPDATE security_risk
    SET score = ?, last_decay_at = ?, last_alert_level = ?, updated_at = ?
    WHERE guild_id = ? AND user_id = ?
  `).run(nextScore, nextDecayAt, nextLevel, now, String(row.guild_id), String(row.user_id));
  return db.prepare(`SELECT * FROM security_risk WHERE guild_id = ? AND user_id = ? LIMIT 1`)
    .get(String(row.guild_id), String(row.user_id)) || null;
}

function getRisk(guildId, userId) {
  const row = db.prepare(`SELECT * FROM security_risk WHERE guild_id = ? AND user_id = ? LIMIT 1`)
    .get(String(guildId), String(userId));
  return applyRiskDecayRow(row);
}

function addRisk(guildId, userId, points = 0, reason = null) {
  const gid = String(guildId);
  const uid = String(userId);
  const now = Date.now();
  const current = getRisk(gid, uid);
  const nextScore = Math.max(0, Math.min(100, Number(current?.score || 0) + Math.max(0, Number(points) || 0)));
  db.prepare(`
    INSERT INTO security_risk
      (guild_id, user_id, score, last_reason, last_event_at, last_decay_at, last_alert_level, last_alert_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      score = excluded.score,
      last_reason = excluded.last_reason,
      last_event_at = excluded.last_event_at,
      last_decay_at = excluded.last_decay_at,
      updated_at = excluded.updated_at
  `).run(
    gid, uid, nextScore, reason ? String(reason).slice(0, 500) : null, now, now,
    Number(current?.last_alert_level || 0), Number(current?.last_alert_at || 0), now
  );
  return getRisk(gid, uid);
}

function setRiskAlert(guildId, userId, level) {
  const gid = String(guildId);
  const uid = String(userId);
  const existing = getRisk(gid, uid);
  if (!existing) return null;
  db.prepare(`UPDATE security_risk SET last_alert_level = ?, last_alert_at = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?`)
    .run(Math.max(0, Math.min(4, Number(level) || 0)), Date.now(), Date.now(), gid, uid);
  return getRisk(gid, uid);
}

function listWatchlist(guildId, limit = 25, minScore = 25) {
  const gid = String(guildId);
  const all = db.prepare(`SELECT * FROM security_risk WHERE guild_id = ? ORDER BY score DESC, updated_at DESC`)
    .all(gid);
  for (const row of all) applyRiskDecayRow(row);
  return db.prepare(`
    SELECT * FROM security_risk
    WHERE guild_id = ? AND score >= ?
    ORDER BY score DESC, updated_at DESC
    LIMIT ?
  `).all(gid, Math.max(0, Number(minScore) || 0), Math.max(1, Math.min(100, Number(limit) || 25)));
}

function countWatchlist(guildId, minScore = 25) {
  return listWatchlist(guildId, 10000, minScore).length;
}

module.exports = {
  db,
  DEFAULTS,
  getSettings,
  updateSettings,
  listWhitelist,
  addWhitelist,
  removeWhitelist,
  isWhitelisted,
  addIncident,
  listIncidents,
  lastIncident,
  countIncidentsSince,
  touchCounter,
  pruneCounters,
  normalizeDomain,
  addDomain,
  removeDomain,
  listDomains,
  recordRaidJoin,
  createBackup,
  getBackup,
  listBackups,
  getLockdownState,
  setLockdownState,
  getMonitoring,
  upsertMonitoring,
  clearMonitoring,
  getMetrics,
  incrementMetric,
  riskBand,
  getRisk,
  addRisk,
  setRiskAlert,
  listWatchlist,
  countWatchlist,
};
