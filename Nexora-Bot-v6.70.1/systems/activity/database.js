const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode=WAL');
db.pragma('busy_timeout=5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_activity_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  status_basis TEXT NOT NULL DEFAULT 'message',
  track_messages INTEGER NOT NULL DEFAULT 1,
  track_commands INTEGER NOT NULL DEFAULT 1,
  track_voice INTEGER NOT NULL DEFAULT 1,
  attention_days INTEGER NOT NULL DEFAULT 2,
  inactive_days INTEGER NOT NULL DEFAULT 3,
  critical_days INTEGER NOT NULL DEFAULT 7,
  removal_days INTEGER NOT NULL DEFAULT 30,
  notify_inactive INTEGER NOT NULL DEFAULT 0,
  notify_channel_id TEXT,
  monitored_roles_json TEXT NOT NULL DEFAULT '[]',
  ignored_roles_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_member_activity (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  last_message_at INTEGER,
  last_command_at INTEGER,
  last_voice_at INTEGER,
  last_activity_at INTEGER NOT NULL,
  last_rp_activity_at INTEGER,
  inactive_alerted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_nexora_member_activity_guild_last
  ON nexora_member_activity(guild_id,last_activity_at);
CREATE INDEX IF NOT EXISTS idx_nexora_member_activity_guild_message
  ON nexora_member_activity(guild_id,last_message_at);

CREATE TABLE IF NOT EXISTS nexora_activity_absences (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  until_at INTEGER NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_nexora_activity_absences_guild_until
  ON nexora_activity_absences(guild_id,until_at);
`);

function parseJson(value, fallback = []) {
  try {
    const parsed = JSON.parse(value || '');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function cleanIds(input, limit = 100) {
  return [...new Set((Array.isArray(input) ? input : []).map(String).filter(id => /^\d{16,22}$/.test(id)))].slice(0, limit);
}

function settings(guildId) {
  const row = db.prepare('SELECT * FROM nexora_activity_settings WHERE guild_id=?').get(String(guildId));
  if (!row) return {
    enabled: true,
    statusBasis: 'message',
    trackMessages: true,
    trackCommands: true,
    trackVoice: true,
    attentionDays: 2,
    inactiveDays: 3,
    criticalDays: 7,
    removalDays: 30,
    notifyInactive: false,
    notifyChannelId: '',
    monitoredRoleIds: [],
    ignoredRoleIds: []
  };
  return {
    enabled: Boolean(row.enabled),
    statusBasis: ['message','any'].includes(String(row.status_basis)) ? String(row.status_basis) : 'message',
    trackMessages: Boolean(row.track_messages),
    trackCommands: Boolean(row.track_commands),
    trackVoice: Boolean(row.track_voice),
    attentionDays: Number(row.attention_days || 2),
    inactiveDays: Number(row.inactive_days || 3),
    criticalDays: Number(row.critical_days || 7),
    removalDays: Number(row.removal_days || 30),
    notifyInactive: Boolean(row.notify_inactive),
    notifyChannelId: row.notify_channel_id || '',
    monitoredRoleIds: cleanIds(parseJson(row.monitored_roles_json, [])),
    ignoredRoleIds: cleanIds(parseJson(row.ignored_roles_json, []))
  };
}

function clampDay(value, fallback, min = 1, max = 365) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function updateSettings(guildId, patch = {}) {
  const current = settings(guildId);
  const next = {
    enabled: patch.enabled === undefined ? current.enabled : Boolean(patch.enabled),
    statusBasis: ['message','any'].includes(String(patch.statusBasis || '')) ? String(patch.statusBasis) : current.statusBasis,
    trackMessages: patch.trackMessages === undefined ? current.trackMessages : Boolean(patch.trackMessages),
    trackCommands: patch.trackCommands === undefined ? current.trackCommands : Boolean(patch.trackCommands),
    trackVoice: patch.trackVoice === undefined ? current.trackVoice : Boolean(patch.trackVoice),
    attentionDays: clampDay(patch.attentionDays, current.attentionDays),
    inactiveDays: clampDay(patch.inactiveDays, current.inactiveDays),
    criticalDays: clampDay(patch.criticalDays, current.criticalDays),
    removalDays: clampDay(patch.removalDays, current.removalDays),
    notifyInactive: patch.notifyInactive === undefined ? current.notifyInactive : Boolean(patch.notifyInactive),
    notifyChannelId: /^\d{16,22}$/.test(String(patch.notifyChannelId || '')) ? String(patch.notifyChannelId) : (patch.notifyChannelId === '' ? '' : current.notifyChannelId),
    monitoredRoleIds: patch.monitoredRoleIds === undefined ? current.monitoredRoleIds : cleanIds(patch.monitoredRoleIds),
    ignoredRoleIds: patch.ignoredRoleIds === undefined ? current.ignoredRoleIds : cleanIds(patch.ignoredRoleIds)
  };
  if (!next.trackMessages && !next.trackCommands && !next.trackVoice) next.trackMessages = true;
  if (next.statusBasis === 'message' && !next.trackMessages) next.statusBasis = 'any';
  if (next.inactiveDays <= next.attentionDays) next.inactiveDays = Math.min(365, next.attentionDays + 1);
  if (next.criticalDays <= next.inactiveDays) next.criticalDays = Math.min(365, next.inactiveDays + 1);
  if (next.removalDays <= next.criticalDays) next.removalDays = Math.min(365, next.criticalDays + 1);

  db.prepare(`
    INSERT INTO nexora_activity_settings(
      guild_id,enabled,status_basis,track_messages,track_commands,track_voice,
      attention_days,inactive_days,critical_days,removal_days,notify_inactive,
      notify_channel_id,monitored_roles_json,ignored_roles_json,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled=excluded.enabled,status_basis=excluded.status_basis,track_messages=excluded.track_messages,
      track_commands=excluded.track_commands,track_voice=excluded.track_voice,attention_days=excluded.attention_days,
      inactive_days=excluded.inactive_days,critical_days=excluded.critical_days,removal_days=excluded.removal_days,
      notify_inactive=excluded.notify_inactive,notify_channel_id=excluded.notify_channel_id,
      monitored_roles_json=excluded.monitored_roles_json,ignored_roles_json=excluded.ignored_roles_json,
      updated_at=excluded.updated_at
  `).run(
    String(guildId), next.enabled ? 1 : 0, next.statusBasis, next.trackMessages ? 1 : 0,
    next.trackCommands ? 1 : 0, next.trackVoice ? 1 : 0, next.attentionDays, next.inactiveDays,
    next.criticalDays, next.removalDays, next.notifyInactive ? 1 : 0, next.notifyChannelId || null,
    JSON.stringify(next.monitoredRoleIds), JSON.stringify(next.ignoredRoleIds), Date.now()
  );
  return settings(guildId);
}

function ensureMember(guildId, userId, seedAt = Date.now()) {
  const now = Date.now();
  const seed = Number(seedAt) || now;
  db.prepare(`
    INSERT OR IGNORE INTO nexora_member_activity(
      guild_id,user_id,first_seen_at,last_activity_at,created_at,updated_at
    ) VALUES(?,?,?,?,?,?)
  `).run(String(guildId), String(userId), seed, seed, now, now);
  return getMember(guildId, userId);
}

function getMember(guildId, userId) {
  const row = db.prepare('SELECT * FROM nexora_member_activity WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  return row ? mapMember(row) : null;
}

function mapMember(row) {
  return {
    guildId: row.guild_id,
    userId: row.user_id,
    firstSeenAt: Number(row.first_seen_at || 0),
    lastMessageAt: row.last_message_at ? Number(row.last_message_at) : null,
    lastCommandAt: row.last_command_at ? Number(row.last_command_at) : null,
    lastVoiceAt: row.last_voice_at ? Number(row.last_voice_at) : null,
    lastActivityAt: Number(row.last_activity_at || row.first_seen_at || 0),
    lastRpActivityAt: row.last_rp_activity_at ? Number(row.last_rp_activity_at) : null,
    inactiveAlertedAt: row.inactive_alerted_at ? Number(row.inactive_alerted_at) : null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  };
}

function record(guildId, userId, kind = 'message', timestamp = Date.now()) {
  ensureMember(guildId, userId, timestamp);
  const now = Number(timestamp) || Date.now();
  const column = kind === 'command' ? 'last_command_at' : kind === 'voice' ? 'last_voice_at' : kind === 'rp' ? 'last_rp_activity_at' : 'last_message_at';
  db.prepare(`UPDATE nexora_member_activity SET ${column}=?, last_activity_at=?, inactive_alerted_at=NULL, updated_at=? WHERE guild_id=? AND user_id=?`)
    .run(now, now, Date.now(), String(guildId), String(userId));
  return getMember(guildId, userId);
}

function listMembers(guildId) {
  return db.prepare('SELECT * FROM nexora_member_activity WHERE guild_id=? ORDER BY last_activity_at ASC').all(String(guildId)).map(mapMember);
}

function markInactiveAlerted(guildId, userId, timestamp = Date.now()) {
  return db.prepare('UPDATE nexora_member_activity SET inactive_alerted_at=?,updated_at=? WHERE guild_id=? AND user_id=?')
    .run(Number(timestamp) || Date.now(), Date.now(), String(guildId), String(userId)).changes > 0;
}

function setAbsence(guildId, userId, { reason = '', untilAt, createdBy = '' } = {}) {
  const until = Number(untilAt);
  if (!Number.isFinite(until) || until <= Date.now()) throw new Error('A ausência precisa terminar em uma data futura.');
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_activity_absences(guild_id,user_id,reason,until_at,created_by,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(guild_id,user_id) DO UPDATE SET reason=excluded.reason,until_at=excluded.until_at,created_by=excluded.created_by,updated_at=excluded.updated_at
  `).run(String(guildId), String(userId), String(reason || '').trim().slice(0,300), until, String(createdBy || '').slice(0,32) || null, now, now);
  return getAbsence(guildId, userId);
}

function getAbsence(guildId, userId) {
  const row = db.prepare('SELECT * FROM nexora_activity_absences WHERE guild_id=? AND user_id=? LIMIT 1').get(String(guildId), String(userId));
  if (!row) return null;
  return { guildId: row.guild_id, userId: row.user_id, reason: row.reason || '', untilAt: Number(row.until_at), createdBy: row.created_by || '', createdAt: Number(row.created_at), updatedAt: Number(row.updated_at) };
}

function listAbsences(guildId, includeExpired = false) {
  const rows = includeExpired
    ? db.prepare('SELECT * FROM nexora_activity_absences WHERE guild_id=? ORDER BY until_at ASC').all(String(guildId))
    : db.prepare('SELECT * FROM nexora_activity_absences WHERE guild_id=? AND until_at>? ORDER BY until_at ASC').all(String(guildId), Date.now());
  return rows.map(row => ({ guildId: row.guild_id, userId: row.user_id, reason: row.reason || '', untilAt: Number(row.until_at), createdBy: row.created_by || '', createdAt: Number(row.created_at), updatedAt: Number(row.updated_at) }));
}

function clearAbsence(guildId, userId) {
  return db.prepare('DELETE FROM nexora_activity_absences WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId)).changes > 0;
}

function cleanupExpiredAbsences(guildId = null) {
  if (guildId) return db.prepare('DELETE FROM nexora_activity_absences WHERE guild_id=? AND until_at<=?').run(String(guildId), Date.now()).changes;
  return db.prepare('DELETE FROM nexora_activity_absences WHERE until_at<=?').run(Date.now()).changes;
}

function statusFor(memberActivity, cfg = settings(memberActivity?.guildId || ''), absence = null, now = Date.now()) {
  if (absence && Number(absence.untilAt) > now) return { key: 'excused', label: 'Ausência justificada', emoji: '🏖️', inactiveForMs: 0, baseAt: null };
  const basis = cfg.statusBasis === 'any' ? 'any' : 'message';
  const baseAt = basis === 'any'
    ? Number(memberActivity?.lastActivityAt || memberActivity?.firstSeenAt || now)
    : Number(memberActivity?.lastMessageAt || memberActivity?.firstSeenAt || now);
  const diff = Math.max(0, now - baseAt);
  const days = diff / 86400000;
  if (days >= cfg.removalDays) return { key: 'removal', label: 'Revisar remoção', emoji: '⚫', inactiveForMs: diff, baseAt };
  if (days >= cfg.criticalDays) return { key: 'critical', label: 'Crítico', emoji: '🔴', inactiveForMs: diff, baseAt };
  if (days >= cfg.inactiveDays) return { key: 'inactive', label: 'Inativo', emoji: '🟠', inactiveForMs: diff, baseAt };
  if (days >= cfg.attentionDays) return { key: 'attention', label: 'Atenção', emoji: '🟡', inactiveForMs: diff, baseAt };
  return { key: 'active', label: 'Ativo', emoji: '🟢', inactiveForMs: diff, baseAt };
}

function stats(guildId, members = []) {
  const cfg = settings(guildId);
  const absences = new Map(listAbsences(guildId).map(a => [a.userId, a]));
  const counts = { active: 0, attention: 0, inactive: 0, critical: 0, removal: 0, excused: 0, total: 0 };
  for (const item of members) {
    const status = statusFor(item, cfg, absences.get(item.userId));
    counts[status.key] = (counts[status.key] || 0) + 1;
    counts.total += 1;
  }
  return counts;
}

module.exports = {
  settings,
  updateSettings,
  ensureMember,
  getMember,
  record,
  listMembers,
  markInactiveAlerted,
  setAbsence,
  getAbsence,
  listAbsences,
  clearAbsence,
  cleanupExpiredAbsences,
  statusFor,
  stats
};
