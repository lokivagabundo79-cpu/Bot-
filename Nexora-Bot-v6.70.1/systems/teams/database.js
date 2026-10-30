const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("../../utils/database-path");

const db = new Database(resolveDatabasePath());
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");
db.pragma("foreign_keys = ON");

const DEFAULT_SETTINGS = Object.freeze({
  enabled: 1,
  staff_role_id: null,
  registration_channel_id: null,
  logs_channel_id: null,
  approval_channel_id: null,
  teams_channel_id: null,
  default_max_members: 10,
  require_approval: 1,
  allow_multiple_teams: 0,
  create_team_role: 0,
  create_team_channel: 0,
  allow_name_change: 1,
  allow_logo_change: 1,
  allow_color_change: 1
});

const STATUS = Object.freeze({
  ACTIVE: "active",
  PENDING: "pending",
  SUSPENDED: "suspended",
  CLOSED: "closed"
});

const MEMBER_ROLE = Object.freeze({
  CAPTAIN: "captain",
  VICE_CAPTAIN: "vice_captain",
  MEMBER: "member"
});

db.exec(`
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  tag TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  color INTEGER NOT NULL DEFAULT 5793266,
  category TEXT NOT NULL DEFAULT 'Geral',
  captain_id TEXT NOT NULL,
  vice_captain_id TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  max_members INTEGER NOT NULL DEFAULT 10,
  role_id TEXT,
  channel_id TEXT,
  created_by TEXT,
  approved_by TEXT,
  approved_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(guild_id, name),
  UNIQUE(guild_id, tag)
);

CREATE TABLE IF NOT EXISTS team_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  team_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at INTEGER NOT NULL,
  UNIQUE(guild_id, team_id, user_id),
  FOREIGN KEY(team_id) REFERENCES teams(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS team_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  team_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  invited_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(team_id) REFERENCES teams(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS team_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  staff_role_id TEXT,
  registration_channel_id TEXT,
  logs_channel_id TEXT,
  approval_channel_id TEXT,
  teams_channel_id TEXT,
  default_max_members INTEGER NOT NULL DEFAULT 10,
  require_approval INTEGER NOT NULL DEFAULT 1,
  allow_multiple_teams INTEGER NOT NULL DEFAULT 0,
  create_team_role INTEGER NOT NULL DEFAULT 0,
  create_team_channel INTEGER NOT NULL DEFAULT 0,
  allow_name_change INTEGER NOT NULL DEFAULT 1,
  allow_logo_change INTEGER NOT NULL DEFAULT 1,
  allow_color_change INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS team_bans (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  banned_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS team_drafts (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS team_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  team_id INTEGER,
  actor_id TEXT,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  details TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teams_guild_status
ON teams(guild_id, status, name COLLATE NOCASE);

CREATE INDEX IF NOT EXISTS idx_team_members_user
ON team_members(guild_id, user_id, joined_at DESC);

CREATE INDEX IF NOT EXISTS idx_team_members_team
ON team_members(guild_id, team_id, joined_at ASC);

CREATE INDEX IF NOT EXISTS idx_team_invites_user
ON team_invites(guild_id, user_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_team_audit_team
ON team_audit_logs(guild_id, team_id, created_at DESC);
`);

function cleanText(value, max = 100) {
  return String(value ?? "").trim().slice(0, max);
}

function nullableText(value, max = 1000) {
  const text = cleanText(value, max);
  return text || null;
}

function boolInt(value) {
  return value ? 1 : 0;
}

function normalizeSettings(row = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...row };
  for (const key of [
    "enabled",
    "require_approval",
    "allow_multiple_teams",
    "create_team_role",
    "create_team_channel",
    "allow_name_change",
    "allow_logo_change",
    "allow_color_change"
  ]) {
    settings[key] = Number(settings[key]) ? 1 : 0;
  }
  settings.default_max_members = Math.max(2, Math.min(100, Number(settings.default_max_members) || 10));
  return settings;
}

function hydrateTeam(row) {
  if (!row) return null;
  return {
    ...row,
    id: Number(row.id),
    color: Math.max(0, Math.min(0xFFFFFF, Number(row.color) || 0x5865F2)),
    max_members: Math.max(2, Math.min(100, Number(row.max_members) || 10)),
    created_at: Number(row.created_at) || 0,
    updated_at: Number(row.updated_at) || 0,
    approved_at: row.approved_at ? Number(row.approved_at) : null
  };
}

function ensureSettings(guildId) {
  const id = String(guildId);
  db.prepare(`
    INSERT OR IGNORE INTO team_settings (guild_id, updated_at)
    VALUES (?, ?)
  `).run(id, Date.now());
  return getSettings(id);
}

function getSettings(guildId) {
  const id = String(guildId);
  const row = db.prepare(`SELECT * FROM team_settings WHERE guild_id = ? LIMIT 1`).get(id);
  if (!row) {
    db.prepare(`INSERT INTO team_settings (guild_id, updated_at) VALUES (?, ?)`).run(id, Date.now());
    return normalizeSettings(db.prepare(`SELECT * FROM team_settings WHERE guild_id = ? LIMIT 1`).get(id));
  }
  return normalizeSettings(row);
}

const SETTING_KEYS = new Set([
  "enabled",
  "staff_role_id",
  "registration_channel_id",
  "logs_channel_id",
  "approval_channel_id",
  "teams_channel_id",
  "default_max_members",
  "require_approval",
  "allow_multiple_teams",
  "create_team_role",
  "create_team_channel",
  "allow_name_change",
  "allow_logo_change",
  "allow_color_change"
]);

function updateSettings(guildId, patch = {}) {
  const current = getSettings(guildId);
  const next = { ...current };

  for (const [key, value] of Object.entries(patch)) {
    if (!SETTING_KEYS.has(key)) continue;
    if (["enabled", "require_approval", "allow_multiple_teams", "create_team_role", "create_team_channel", "allow_name_change", "allow_logo_change", "allow_color_change"].includes(key)) {
      next[key] = boolInt(value);
    } else if (key === "default_max_members") {
      next[key] = Math.max(2, Math.min(100, Number(value) || 10));
    } else {
      next[key] = nullableText(value, 30);
    }
  }

  db.prepare(`
    UPDATE team_settings SET
      enabled = ?,
      staff_role_id = ?,
      registration_channel_id = ?,
      logs_channel_id = ?,
      approval_channel_id = ?,
      teams_channel_id = ?,
      default_max_members = ?,
      require_approval = ?,
      allow_multiple_teams = ?,
      create_team_role = ?,
      create_team_channel = ?,
      allow_name_change = ?,
      allow_logo_change = ?,
      allow_color_change = ?,
      updated_at = ?
    WHERE guild_id = ?
  `).run(
    next.enabled,
    next.staff_role_id,
    next.registration_channel_id,
    next.logs_channel_id,
    next.approval_channel_id,
    next.teams_channel_id,
    next.default_max_members,
    next.require_approval,
    next.allow_multiple_teams,
    next.create_team_role,
    next.create_team_channel,
    next.allow_name_change,
    next.allow_logo_change,
    next.allow_color_change,
    Date.now(),
    String(guildId)
  );

  return getSettings(guildId);
}

function getTeamById(guildId, teamId) {
  return hydrateTeam(db.prepare(`
    SELECT * FROM teams WHERE guild_id = ? AND id = ? LIMIT 1
  `).get(String(guildId), Number(teamId)));
}

function findTeam(guildId, value) {
  const raw = cleanText(value, 100);
  if (!raw) return null;
  const numericId = /^#?\d+$/.test(raw) ? Number(raw.replace(/^#/, "")) : -1;
  return hydrateTeam(db.prepare(`
    SELECT * FROM teams
    WHERE guild_id = ?
      AND (
        id = ? OR LOWER(name) = LOWER(?) OR LOWER(tag) = LOWER(?)
      )
    LIMIT 1
  `).get(String(guildId), numericId, raw, raw));
}

function listTeams(guildId, options = {}) {
  const statuses = Array.isArray(options.statuses) && options.statuses.length
    ? options.statuses.map(String)
    : null;

  if (!statuses) {
    return db.prepare(`
      SELECT * FROM teams WHERE guild_id = ? ORDER BY name COLLATE NOCASE ASC, id ASC
    `).all(String(guildId)).map(hydrateTeam);
  }

  const marks = statuses.map(() => "?").join(", ");
  return db.prepare(`
    SELECT * FROM teams
    WHERE guild_id = ? AND status IN (${marks})
    ORDER BY name COLLATE NOCASE ASC, id ASC
  `).all(String(guildId), ...statuses).map(hydrateTeam);
}

function listUserTeams(guildId, userId) {
  return db.prepare(`
    SELECT t.*, tm.role AS member_role, tm.joined_at AS member_joined_at
    FROM team_members tm
    INNER JOIN teams t ON t.id = tm.team_id AND t.guild_id = tm.guild_id
    WHERE tm.guild_id = ? AND tm.user_id = ? AND t.status != 'closed'
    ORDER BY
      CASE tm.role WHEN 'captain' THEN 0 WHEN 'vice_captain' THEN 1 ELSE 2 END,
      tm.joined_at ASC
  `).all(String(guildId), String(userId)).map(row => ({ ...hydrateTeam(row), member_role: row.member_role }));
}

function getTeamForUser(guildId, userId) {
  return listUserTeams(guildId, userId)[0] || null;
}

function listMembers(guildId, teamId) {
  return db.prepare(`
    SELECT * FROM team_members
    WHERE guild_id = ? AND team_id = ?
    ORDER BY
      CASE role WHEN 'captain' THEN 0 WHEN 'vice_captain' THEN 1 ELSE 2 END,
      joined_at ASC,
      id ASC
  `).all(String(guildId), Number(teamId));
}

function getMember(guildId, teamId, userId) {
  return db.prepare(`
    SELECT * FROM team_members
    WHERE guild_id = ? AND team_id = ? AND user_id = ? LIMIT 1
  `).get(String(guildId), Number(teamId), String(userId)) || null;
}

function countMembers(guildId, teamId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS total FROM team_members WHERE guild_id = ? AND team_id = ?
  `).get(String(guildId), Number(teamId));
  return Number(row?.total || 0);
}

const createTeamTx = db.transaction(data => {
  const now = Date.now();
  const result = db.prepare(`
    INSERT INTO teams (
      guild_id, name, tag, description, logo_url, color, category,
      captain_id, vice_captain_id, status, max_members,
      created_by, approved_by, approved_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(data.guildId),
    cleanText(data.name, 80),
    cleanText(data.tag, 12).toUpperCase(),
    cleanText(data.description, 1000),
    nullableText(data.logoUrl, 500),
    Math.max(0, Math.min(0xFFFFFF, Number(data.color) || 0x5865F2)),
    cleanText(data.category || "Geral", 60),
    String(data.captainId),
    String(data.status || STATUS.ACTIVE),
    Math.max(2, Math.min(100, Number(data.maxMembers) || 10)),
    String(data.createdBy || data.captainId),
    data.approvedBy ? String(data.approvedBy) : null,
    data.approvedAt ? Number(data.approvedAt) : null,
    now,
    now
  );

  const teamId = Number(result.lastInsertRowid);
  db.prepare(`
    INSERT INTO team_members (guild_id, team_id, user_id, role, joined_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(String(data.guildId), teamId, String(data.captainId), MEMBER_ROLE.CAPTAIN, now);

  return getTeamById(data.guildId, teamId);
});

function createTeam(data) {
  if (!cleanText(data?.name, 80)) throw new Error("Nome do time é obrigatório.");
  if (!cleanText(data?.tag, 12)) throw new Error("Sigla do time é obrigatória.");
  if (!data?.guildId || !data?.captainId) throw new Error("guildId e captainId são obrigatórios.");
  return createTeamTx(data);
}

function updateTeam(guildId, teamId, patch = {}) {
  const current = getTeamById(guildId, teamId);
  if (!current) return null;
  const next = { ...current };

  if (Object.prototype.hasOwnProperty.call(patch, "name")) next.name = cleanText(patch.name, 80);
  if (Object.prototype.hasOwnProperty.call(patch, "tag")) next.tag = cleanText(patch.tag, 12).toUpperCase();
  if (Object.prototype.hasOwnProperty.call(patch, "description")) next.description = cleanText(patch.description, 1000);
  if (Object.prototype.hasOwnProperty.call(patch, "logo_url") || Object.prototype.hasOwnProperty.call(patch, "logoUrl")) next.logo_url = nullableText(patch.logo_url ?? patch.logoUrl, 500);
  if (Object.prototype.hasOwnProperty.call(patch, "color")) next.color = Math.max(0, Math.min(0xFFFFFF, Number(patch.color) || 0x5865F2));
  if (Object.prototype.hasOwnProperty.call(patch, "category")) next.category = cleanText(patch.category || "Geral", 60);
  if (Object.prototype.hasOwnProperty.call(patch, "status")) next.status = cleanText(patch.status, 20);
  if (Object.prototype.hasOwnProperty.call(patch, "max_members") || Object.prototype.hasOwnProperty.call(patch, "maxMembers")) next.max_members = Math.max(2, Math.min(100, Number(patch.max_members ?? patch.maxMembers) || current.max_members));
  if (Object.prototype.hasOwnProperty.call(patch, "role_id")) next.role_id = nullableText(patch.role_id, 30);
  if (Object.prototype.hasOwnProperty.call(patch, "channel_id")) next.channel_id = nullableText(patch.channel_id, 30);
  if (Object.prototype.hasOwnProperty.call(patch, "approved_by")) next.approved_by = nullableText(patch.approved_by, 30);
  if (Object.prototype.hasOwnProperty.call(patch, "approved_at")) next.approved_at = patch.approved_at ? Number(patch.approved_at) : null;

  if (!next.name || !next.tag) throw new Error("Nome e sigla não podem ficar vazios.");

  db.prepare(`
    UPDATE teams SET
      name = ?, tag = ?, description = ?, logo_url = ?, color = ?, category = ?,
      status = ?, max_members = ?, role_id = ?, channel_id = ?,
      approved_by = ?, approved_at = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    next.name, next.tag, next.description, next.logo_url, next.color, next.category,
    next.status, next.max_members, next.role_id, next.channel_id,
    next.approved_by, next.approved_at, Date.now(), String(guildId), Number(teamId)
  );

  return getTeamById(guildId, teamId);
}

function addMember(guildId, teamId, userId, role = MEMBER_ROLE.MEMBER) {
  const team = getTeamById(guildId, teamId);
  if (!team) throw new Error("Time não encontrado.");
  if (countMembers(guildId, teamId) >= team.max_members) throw new Error("O time atingiu o limite de membros.");

  db.prepare(`
    INSERT INTO team_members (guild_id, team_id, user_id, role, joined_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(String(guildId), Number(teamId), String(userId), String(role), Date.now());

  return getMember(guildId, teamId, userId);
}

function removeMember(guildId, teamId, userId) {
  const result = db.prepare(`
    DELETE FROM team_members WHERE guild_id = ? AND team_id = ? AND user_id = ?
  `).run(String(guildId), Number(teamId), String(userId));
  return result.changes > 0;
}

function setViceCaptain(guildId, teamId, userId = null) {
  const team = getTeamById(guildId, teamId);
  if (!team) throw new Error("Time não encontrado.");
  if (userId && String(userId) === String(team.captain_id)) throw new Error("O capitão não pode ser vice-capitão.");
  if (userId && !getMember(guildId, teamId, userId)) throw new Error("O vice-capitão precisa ser membro do time.");

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE team_members SET role = 'member'
      WHERE guild_id = ? AND team_id = ? AND role = 'vice_captain'
    `).run(String(guildId), Number(teamId));

    if (userId) {
      db.prepare(`
        UPDATE team_members SET role = 'vice_captain'
        WHERE guild_id = ? AND team_id = ? AND user_id = ?
      `).run(String(guildId), Number(teamId), String(userId));
    }

    db.prepare(`
      UPDATE teams SET vice_captain_id = ?, updated_at = ?
      WHERE guild_id = ? AND id = ?
    `).run(userId ? String(userId) : null, Date.now(), String(guildId), Number(teamId));
  });

  tx();
  return getTeamById(guildId, teamId);
}

function transferCaptain(guildId, teamId, newCaptainId) {
  const team = getTeamById(guildId, teamId);
  if (!team) throw new Error("Time não encontrado.");
  if (!getMember(guildId, teamId, newCaptainId)) throw new Error("O novo capitão precisa ser membro do time.");

  const oldCaptain = String(team.captain_id);
  const newCaptain = String(newCaptainId);

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE team_members SET role = 'member'
      WHERE guild_id = ? AND team_id = ? AND user_id = ?
    `).run(String(guildId), Number(teamId), oldCaptain);

    db.prepare(`
      UPDATE team_members SET role = 'captain'
      WHERE guild_id = ? AND team_id = ? AND user_id = ?
    `).run(String(guildId), Number(teamId), newCaptain);

    let viceId = team.vice_captain_id;
    if (String(viceId || "") === newCaptain) viceId = null;

    db.prepare(`
      UPDATE teams SET captain_id = ?, vice_captain_id = ?, updated_at = ?
      WHERE guild_id = ? AND id = ?
    `).run(newCaptain, viceId, Date.now(), String(guildId), Number(teamId));
  });

  tx();
  return getTeamById(guildId, teamId);
}

function deleteTeam(guildId, teamId) {
  const result = db.prepare(`DELETE FROM teams WHERE guild_id = ? AND id = ?`).run(String(guildId), Number(teamId));
  return result.changes > 0;
}

function createInvite(guildId, teamId, userId, invitedBy, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  const now = Date.now();
  db.prepare(`
    UPDATE team_invites SET status = 'cancelled', updated_at = ?
    WHERE guild_id = ? AND team_id = ? AND user_id = ? AND status = 'pending'
  `).run(now, String(guildId), Number(teamId), String(userId));

  const result = db.prepare(`
    INSERT INTO team_invites (guild_id, team_id, user_id, invited_by, status, expires_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
  `).run(String(guildId), Number(teamId), String(userId), String(invitedBy), now + Math.max(60_000, Number(ttlMs) || 0), now, now);

  return getInvite(guildId, result.lastInsertRowid);
}

function getInvite(guildId, inviteId) {
  const row = db.prepare(`
    SELECT * FROM team_invites WHERE guild_id = ? AND id = ? LIMIT 1
  `).get(String(guildId), Number(inviteId));
  if (!row) return null;
  return { ...row, id: Number(row.id), team_id: Number(row.team_id), expires_at: Number(row.expires_at), created_at: Number(row.created_at) };
}

function listPendingInvites(guildId, userId) {
  return db.prepare(`
    SELECT i.*, t.name AS team_name, t.tag AS team_tag, t.captain_id, t.status AS team_status
    FROM team_invites i
    INNER JOIN teams t ON t.id = i.team_id AND t.guild_id = i.guild_id
    WHERE i.guild_id = ? AND i.user_id = ? AND i.status = 'pending' AND i.expires_at > ?
    ORDER BY i.created_at DESC
  `).all(String(guildId), String(userId), Date.now());
}

function updateInviteStatus(guildId, inviteId, status) {
  const result = db.prepare(`
    UPDATE team_invites SET status = ?, updated_at = ? WHERE guild_id = ? AND id = ?
  `).run(cleanText(status, 20), Date.now(), String(guildId), Number(inviteId));
  return result.changes > 0;
}

function isBanned(guildId, userId) {
  return Boolean(db.prepare(`SELECT 1 FROM team_bans WHERE guild_id = ? AND user_id = ? LIMIT 1`).get(String(guildId), String(userId)));
}

function getBan(guildId, userId) {
  return db.prepare(`SELECT * FROM team_bans WHERE guild_id = ? AND user_id = ? LIMIT 1`).get(String(guildId), String(userId)) || null;
}

function setBan(guildId, userId, bannedBy, reason = "") {
  db.prepare(`
    INSERT INTO team_bans (guild_id, user_id, reason, banned_by, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      reason = excluded.reason,
      banned_by = excluded.banned_by,
      created_at = excluded.created_at
  `).run(String(guildId), String(userId), cleanText(reason, 500), bannedBy ? String(bannedBy) : null, Date.now());
  return getBan(guildId, userId);
}

function removeBan(guildId, userId) {
  return db.prepare(`DELETE FROM team_bans WHERE guild_id = ? AND user_id = ?`).run(String(guildId), String(userId)).changes > 0;
}

function listBans(guildId, limit = 50) {
  return db.prepare(`
    SELECT * FROM team_bans WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
  `).all(String(guildId), Math.max(1, Math.min(100, Number(limit) || 50)));
}

function saveDraft(guildId, userId, patch = {}, ttlMs = 30 * 60 * 1000) {
  const current = getDraft(guildId, userId, { includeExpired: true }) || {};
  const data = { ...current, ...patch };
  const now = Date.now();
  db.prepare(`
    INSERT INTO team_drafts (guild_id, user_id, data_json, expires_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      data_json = excluded.data_json,
      expires_at = excluded.expires_at,
      updated_at = excluded.updated_at
  `).run(String(guildId), String(userId), JSON.stringify(data), now + ttlMs, now);
  return data;
}

function getDraft(guildId, userId, options = {}) {
  const row = db.prepare(`SELECT * FROM team_drafts WHERE guild_id = ? AND user_id = ? LIMIT 1`).get(String(guildId), String(userId));
  if (!row) return null;
  if (!options.includeExpired && Number(row.expires_at) <= Date.now()) {
    deleteDraft(guildId, userId);
    return null;
  }
  try {
    return JSON.parse(row.data_json || "{}");
  } catch {
    return {};
  }
}

function deleteDraft(guildId, userId) {
  return db.prepare(`DELETE FROM team_drafts WHERE guild_id = ? AND user_id = ?`).run(String(guildId), String(userId)).changes > 0;
}

function addAudit(guildId, teamId, actorId, action, before = null, after = null, details = "") {
  const result = db.prepare(`
    INSERT INTO team_audit_logs (guild_id, team_id, actor_id, action, before_json, after_json, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(guildId),
    teamId == null ? null : Number(teamId),
    actorId ? String(actorId) : null,
    cleanText(action, 80),
    before == null ? null : JSON.stringify(before),
    after == null ? null : JSON.stringify(after),
    cleanText(details, 1000),
    Date.now()
  );
  return Number(result.lastInsertRowid);
}

function listAudit(guildId, teamId = null, limit = 25) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
  if (teamId == null) {
    return db.prepare(`SELECT * FROM team_audit_logs WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), safeLimit);
  }
  return db.prepare(`SELECT * FROM team_audit_logs WHERE guild_id = ? AND team_id = ? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), Number(teamId), safeLimit);
}

module.exports = {
  STATUS,
  MEMBER_ROLE,
  DEFAULT_SETTINGS,
  ensureSettings,
  getSettings,
  updateSettings,
  getTeamById,
  findTeam,
  listTeams,
  listUserTeams,
  getTeamForUser,
  listMembers,
  getMember,
  countMembers,
  createTeam,
  updateTeam,
  addMember,
  removeMember,
  setViceCaptain,
  transferCaptain,
  deleteTeam,
  createInvite,
  getInvite,
  listPendingInvites,
  updateInviteStatus,
  isBanned,
  getBan,
  setBan,
  removeBan,
  listBans,
  saveDraft,
  getDraft,
  deleteDraft,
  addAudit,
  listAudit
};
