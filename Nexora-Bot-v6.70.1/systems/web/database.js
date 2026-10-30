const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_web_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  avatar_url TEXT,
  guilds_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_web_sessions_expires
ON nexora_web_sessions(expires_at);

CREATE TABLE IF NOT EXISTS nexora_purchase_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  plan TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  ticket_channel_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  approved_by TEXT,
  approved_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_nexora_purchase_user
ON nexora_purchase_requests(user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_licenses (
  guild_id TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  customer_discord_id TEXT,
  note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_licenses_status_expires
ON nexora_licenses(status, expires_at);

CREATE TABLE IF NOT EXISTS nexora_admin_users (
  user_id TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'admin',
  active INTEGER NOT NULL DEFAULT 1,
  added_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_admin_users_active
ON nexora_admin_users(active, role);

CREATE TABLE IF NOT EXISTS nexora_admin_audit (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  guild_id TEXT,
  target_user_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_admin_audit_created
ON nexora_admin_audit(created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_guild_team (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  added_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_nexora_guild_team_user
ON nexora_guild_team(user_id, active);

CREATE TABLE IF NOT EXISTS nexora_guild_audit (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_user_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_guild_audit_guild_created
ON nexora_guild_audit(guild_id, created_at DESC);
`);

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function createSession({ userId, username, avatarUrl = null, guilds = [], ttlMs = 12 * 60 * 60 * 1000 }) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_web_sessions
      (token_hash, user_id, username, avatar_url, guilds_json, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    hashToken(token),
    String(userId),
    String(username || 'Discord'),
    avatarUrl ? String(avatarUrl) : null,
    JSON.stringify(Array.isArray(guilds) ? guilds : []),
    now,
    now + ttlMs
  );
  return token;
}

function getSession(token) {
  const row = db.prepare(`
    SELECT * FROM nexora_web_sessions
    WHERE token_hash = ? AND expires_at > ?
    LIMIT 1
  `).get(hashToken(token), Date.now());
  if (!row) return null;
  let guilds = [];
  try { guilds = JSON.parse(row.guilds_json || '[]'); } catch { guilds = []; }
  return {
    tokenHash: row.token_hash,
    userId: row.user_id,
    username: row.username,
    avatarUrl: row.avatar_url,
    guilds,
    createdAt: Number(row.created_at || 0),
    expiresAt: Number(row.expires_at || 0)
  };
}

function cleanupSessions() {
  db.prepare('DELETE FROM nexora_web_sessions WHERE expires_at <= ?').run(Date.now());
}

function revokeSession(token) {
  const raw = String(token || '').trim();
  if (!raw) return false;
  return db.prepare('DELETE FROM nexora_web_sessions WHERE token_hash = ?').run(hashToken(raw)).changes > 0;
}

function createPurchase({ userId, username, plan }) {
  const id = crypto.randomUUID();
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_purchase_requests
      (id, user_id, username, plan, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?)
  `).run(id, String(userId), String(username || 'Discord'), String(plan), now, now);
  return getPurchase(id);
}

function getPurchase(id) {
  return db.prepare('SELECT * FROM nexora_purchase_requests WHERE id = ? LIMIT 1').get(String(id || '')) || null;
}

function getOpenPurchaseForUser(userId, plan = null) {
  if (plan) {
    return db.prepare(`
      SELECT * FROM nexora_purchase_requests
      WHERE user_id = ? AND plan = ? AND status = 'pending'
      ORDER BY created_at DESC LIMIT 1
    `).get(String(userId || ''), String(plan)) || null;
  }
  return db.prepare(`
    SELECT * FROM nexora_purchase_requests
    WHERE user_id = ? AND status = 'pending'
    ORDER BY created_at DESC LIMIT 1
  `).get(String(userId || '')) || null;
}

function attachTicket(id, channelId) {
  db.prepare(`
    UPDATE nexora_purchase_requests
    SET ticket_channel_id = ?, updated_at = ?
    WHERE id = ?
  `).run(String(channelId), Date.now(), String(id));
  return getPurchase(id);
}

function setPurchaseStatus(id, status, actorId = null) {
  const approved = status === 'approved';
  db.prepare(`
    UPDATE nexora_purchase_requests
    SET status = ?, updated_at = ?, approved_by = ?, approved_at = ?
    WHERE id = ?
  `).run(
    String(status),
    Date.now(),
    actorId ? String(actorId) : null,
    approved ? Date.now() : null,
    String(id)
  );
  return getPurchase(id);
}

function normalizeLicense(row) {
  if (!row) return null;
  const now = Date.now();
  const startsAt = Number(row.starts_at || 0);
  const expiresAt = Number(row.expires_at || 0);
  const configuredStatus = String(row.status || 'active').toLowerCase();
  const active = configuredStatus === 'active' && startsAt <= now && expiresAt > now;
  return {
    guildId: row.guild_id,
    plan: String(row.plan || 'pro').toLowerCase(),
    status: active ? 'active' : (configuredStatus === 'active' && expiresAt <= now ? 'expired' : configuredStatus),
    active,
    startsAt,
    expiresAt,
    customerDiscordId: row.customer_discord_id || null,
    note: row.note || null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  };
}

function getLicense(guildId) {
  const row = db.prepare('SELECT * FROM nexora_licenses WHERE guild_id = ? LIMIT 1').get(String(guildId || ''));
  return normalizeLicense(row);
}

function upsertLicense({ guildId, plan = 'pro', status = 'active', startsAt, expiresAt, customerDiscordId = null, note = null }) {
  const now = Date.now();
  const existing = db.prepare('SELECT created_at FROM nexora_licenses WHERE guild_id = ? LIMIT 1').get(String(guildId));
  db.prepare(`
    INSERT INTO nexora_licenses
      (guild_id, plan, status, starts_at, expires_at, customer_discord_id, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      plan = excluded.plan,
      status = excluded.status,
      starts_at = excluded.starts_at,
      expires_at = excluded.expires_at,
      customer_discord_id = excluded.customer_discord_id,
      note = excluded.note,
      updated_at = excluded.updated_at
  `).run(
    String(guildId),
    String(plan || 'pro').toLowerCase(),
    String(status || 'active').toLowerCase(),
    Number(startsAt),
    Number(expiresAt),
    customerDiscordId ? String(customerDiscordId) : null,
    note ? String(note) : null,
    Number(existing?.created_at || now),
    now
  );
  return getLicense(guildId);
}

function ensureLegacyLicenses() {
  // Migração opcional para instalações antigas. Nenhum cliente/servidor fica
  // hardcoded no produto comercial. Se necessário, informe um JSON no Railway:
  // NEXORA_LEGACY_LICENSES_JSON=[{"guildId":"...","plan":"pro","startsAt":...,"expiresAt":...}]
  const raw = String(process.env.NEXORA_LEGACY_LICENSES_JSON || '').trim();
  if (!raw) return;
  let seeds = [];
  try { seeds = JSON.parse(raw); } catch { return; }
  if (!Array.isArray(seeds)) return;
  for (const seed of seeds) {
    const guildId = String(seed?.guildId || '').trim();
    const startsAt = Number(seed?.startsAt || 0);
    const expiresAt = Number(seed?.expiresAt || 0);
    if (!/^\d{16,22}$/.test(guildId) || !startsAt || !expiresAt || expiresAt <= startsAt) continue;
    if (!getLicense(guildId)) upsertLicense({
      guildId,
      plan: ['pro','exclusive'].includes(String(seed.plan || '').toLowerCase()) ? String(seed.plan).toLowerCase() : 'pro',
      status: String(seed.status || 'active'),
      startsAt,
      expiresAt,
      customerDiscordId: seed.customerDiscordId || null,
      note: seed.note || 'Licença migrada por variável de ambiente.'
    });
  }
}

function hasActiveLicense(guildId) {
  return Boolean(getLicense(guildId)?.active);
}

function listLicenses() {
  return db.prepare('SELECT * FROM nexora_licenses ORDER BY expires_at ASC, guild_id ASC').all().map(normalizeLicense);
}

function removeLicense(guildId) {
  const id = String(guildId || '').trim();
  if (!id) return false;
  const result = db.prepare('DELETE FROM nexora_licenses WHERE guild_id = ?').run(id);
  return Number(result.changes || 0) > 0;
}

function getAdminUser(userId) {
  const row = db.prepare('SELECT * FROM nexora_admin_users WHERE user_id = ? LIMIT 1').get(String(userId || ''));
  if (!row) return null;
  return {
    userId: row.user_id,
    role: String(row.role || 'admin'),
    active: Boolean(row.active),
    addedBy: row.added_by || null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  };
}

function listAdminUsers() {
  return db.prepare('SELECT * FROM nexora_admin_users ORDER BY role DESC, created_at ASC').all().map(row => ({
    userId: row.user_id,
    role: String(row.role || 'admin'),
    active: Boolean(row.active),
    addedBy: row.added_by || null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  }));
}

function upsertAdminUser({ userId, role = 'admin', active = true, addedBy = null }) {
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_admin_users (user_id, role, active, added_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      role = excluded.role,
      active = excluded.active,
      added_by = COALESCE(excluded.added_by, nexora_admin_users.added_by),
      updated_at = excluded.updated_at
  `).run(String(userId), String(role || 'admin'), active ? 1 : 0, addedBy ? String(addedBy) : null, now, now);
  return getAdminUser(userId);
}

function removeAdminUser(userId) {
  return db.prepare('DELETE FROM nexora_admin_users WHERE user_id = ?').run(String(userId || '')).changes > 0;
}

function addAdminAudit({ actorId, action, guildId = null, targetUserId = null, details = {} }) {
  const id = crypto.randomUUID();
  const createdAt = Date.now();
  db.prepare(`
    INSERT INTO nexora_admin_audit (id, actor_id, action, guild_id, target_user_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(actorId || 'system'),
    String(action || 'unknown'),
    guildId ? String(guildId) : null,
    targetUserId ? String(targetUserId) : null,
    JSON.stringify(details && typeof details === 'object' ? details : {}),
    createdAt
  );
  return id;
}

function listAdminAudit(limit = 100) {
  const safeLimit = Math.max(1, Math.min(250, Number(limit) || 100));
  return db.prepare(`
    SELECT * FROM nexora_admin_audit
    ORDER BY created_at DESC
    LIMIT ?
  `).all(safeLimit).map(row => {
    let details = {};
    try { details = JSON.parse(row.details_json || '{}'); } catch { details = {}; }
    return {
      id: row.id,
      actorId: row.actor_id,
      action: row.action,
      guildId: row.guild_id || null,
      targetUserId: row.target_user_id || null,
      details,
      createdAt: Number(row.created_at || 0)
    };
  });
}

function normalizeGuildTeam(row) {
  if (!row) return null;
  let permissions = [];
  try { permissions = JSON.parse(row.permissions_json || '[]'); } catch { permissions = []; }
  return {
    guildId: row.guild_id,
    userId: row.user_id,
    role: String(row.role || 'viewer'),
    permissions: Array.isArray(permissions) ? permissions.map(String) : [],
    active: Boolean(row.active),
    addedBy: row.added_by || null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  };
}

function getGuildTeamMember(guildId, userId) {
  return normalizeGuildTeam(db.prepare(`
    SELECT * FROM nexora_guild_team WHERE guild_id = ? AND user_id = ? LIMIT 1
  `).get(String(guildId || ''), String(userId || '')));
}

function listGuildTeam(guildId) {
  return db.prepare(`
    SELECT * FROM nexora_guild_team WHERE guild_id = ? ORDER BY created_at ASC
  `).all(String(guildId || '')).map(normalizeGuildTeam);
}

function listGuildsForTeamUser(userId) {
  return db.prepare(`
    SELECT * FROM nexora_guild_team WHERE user_id = ? AND active = 1 ORDER BY updated_at DESC
  `).all(String(userId || '')).map(normalizeGuildTeam);
}

function upsertGuildTeamMember({ guildId, userId, role = 'viewer', permissions = [], active = true, addedBy = null }) {
  const now = Date.now();
  const existing = db.prepare(`SELECT created_at FROM nexora_guild_team WHERE guild_id = ? AND user_id = ? LIMIT 1`).get(String(guildId), String(userId));
  db.prepare(`
    INSERT INTO nexora_guild_team
      (guild_id, user_id, role, permissions_json, active, added_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      role = excluded.role,
      permissions_json = excluded.permissions_json,
      active = excluded.active,
      added_by = COALESCE(excluded.added_by, nexora_guild_team.added_by),
      updated_at = excluded.updated_at
  `).run(
    String(guildId), String(userId), String(role || 'viewer'), JSON.stringify(Array.isArray(permissions) ? permissions : []),
    active ? 1 : 0, addedBy ? String(addedBy) : null, Number(existing?.created_at || now), now
  );
  return getGuildTeamMember(guildId, userId);
}

function removeGuildTeamMember(guildId, userId) {
  return db.prepare(`DELETE FROM nexora_guild_team WHERE guild_id = ? AND user_id = ?`).run(String(guildId || ''), String(userId || '')).changes > 0;
}

function addGuildAudit({ guildId, actorId, action, targetUserId = null, details = {} }) {
  const id = crypto.randomUUID();
  const createdAt = Date.now();
  db.prepare(`
    INSERT INTO nexora_guild_audit (id, guild_id, actor_id, action, target_user_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, String(guildId), String(actorId || 'system'), String(action || 'unknown'),
    targetUserId ? String(targetUserId) : null,
    JSON.stringify(details && typeof details === 'object' ? details : {}), createdAt
  );
  return id;
}

function listGuildAudit(guildId, limit = 100) {
  const safeLimit = Math.max(1, Math.min(250, Number(limit) || 100));
  return db.prepare(`
    SELECT * FROM nexora_guild_audit WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
  `).all(String(guildId || ''), safeLimit).map(row => {
    let details = {};
    try { details = JSON.parse(row.details_json || '{}'); } catch { details = {}; }
    return {
      id: row.id,
      guildId: row.guild_id,
      actorId: row.actor_id,
      action: row.action,
      targetUserId: row.target_user_id || null,
      details,
      createdAt: Number(row.created_at || 0)
    };
  });
}

module.exports = {
  createSession,
  getSession,
  cleanupSessions,
  revokeSession,
  createPurchase,
  getPurchase,
  getOpenPurchaseForUser,
  attachTicket,
  setPurchaseStatus,
  getLicense,
  upsertLicense,
  ensureLegacyLicenses,
  hasActiveLicense,
  listLicenses,
  removeLicense,
  getAdminUser,
  listAdminUsers,
  upsertAdminUser,
  removeAdminUser,
  addAdminAudit,
  listAdminAudit,
  getGuildTeamMember,
  listGuildTeam,
  listGuildsForTeamUser,
  upsertGuildTeamMember,
  removeGuildTeamMember,
  addGuildAudit,
  listGuildAudit
};
