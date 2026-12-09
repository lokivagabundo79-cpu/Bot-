const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS vip_bonus_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'academic_points',
  base_amount INTEGER NOT NULL DEFAULT 0,
  bonus_amount INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  staff_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_bonus_user
ON vip_bonus_history(guild_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vip_plans (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 30,
  role_id TEXT,
  point_bonus INTEGER,
  perks_text TEXT NOT NULL DEFAULT '',
  benefits_json TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_plans_guild ON vip_plans(guild_id, active DESC, sort_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS vip_purchase_requests (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  plan_id TEXT,
  plan_name TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'open',
  channel_id TEXT,
  reviewed_by TEXT,
  reviewed_at INTEGER,
  staff_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vip_request_code ON vip_purchase_requests(guild_id, code);
CREATE INDEX IF NOT EXISTS idx_vip_requests_guild ON vip_purchase_requests(guild_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vip_requests_user ON vip_purchase_requests(guild_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vip_memberships (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  plan_id TEXT,
  plan_name TEXT NOT NULL DEFAULT 'VIP',
  plan_role_id TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  started_at INTEGER NOT NULL,
  expires_at INTEGER,
  source_request_id TEXT,
  granted_by TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_vip_memberships_expiry ON vip_memberships(guild_id, status, expires_at);

CREATE TABLE IF NOT EXISTS vip_expiry_notices (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  days_before INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, expires_at, days_before)
);
CREATE INDEX IF NOT EXISTS idx_vip_expiry_notices_guild ON vip_expiry_notices(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vip_member_customization (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  custom_role_id TEXT,
  custom_role_name TEXT NOT NULL DEFAULT '',
  custom_role_color TEXT NOT NULL DEFAULT '',
  color_key TEXT NOT NULL DEFAULT '',
  color_role_id TEXT,
  kurogram_banner_url TEXT NOT NULL DEFAULT '',
  kurogram_color TEXT NOT NULL DEFAULT '',
  kurogram_frame TEXT NOT NULL DEFAULT 'sakura',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS vip_benefit_requests (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  plan_id TEXT,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  payload_json TEXT NOT NULL DEFAULT '{}',
  channel_id TEXT,
  reviewed_by TEXT,
  reviewed_at INTEGER,
  staff_note TEXT NOT NULL DEFAULT '',
  period_key TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vip_benefit_request_code ON vip_benefit_requests(guild_id, code);
CREATE INDEX IF NOT EXISTS idx_vip_benefit_request_guild ON vip_benefit_requests(guild_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vip_benefit_request_user ON vip_benefit_requests(guild_id, user_id, type, created_at DESC);

CREATE TABLE IF NOT EXISTS vip_benefit_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  benefit_key TEXT NOT NULL,
  period_key TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 1,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_benefit_usage_user ON vip_benefit_usage(guild_id, user_id, benefit_key, period_key, created_at DESC);

CREATE TABLE IF NOT EXISTS vip_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT,
  action TEXT NOT NULL,
  actor_id TEXT,
  request_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_history_guild ON vip_history(guild_id, created_at DESC);
`);

function tableColumns(table) {
  try { return db.prepare(`PRAGMA table_info(${table})`).all().map(row => String(row.name)); }
  catch { return []; }
}
function ensureColumn(table, name, definition) {
  if (!tableColumns(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
}
ensureColumn('vip_plans', 'benefits_json', `TEXT NOT NULL DEFAULT '{}'`);

const insertBonus = db.prepare(`
  INSERT INTO vip_bonus_history
  (guild_id, user_id, kind, base_amount, bonus_amount, reason, staff_id, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
const statsStmt = db.prepare(`
  SELECT COALESCE(SUM(bonus_amount), 0) AS total_bonus, COUNT(*) AS times_benefited,
         COALESCE(SUM(base_amount), 0) AS total_base
  FROM vip_bonus_history WHERE guild_id = ? AND user_id = ?
`);
const recentStmt = db.prepare(`
  SELECT id, kind, base_amount, bonus_amount, reason, staff_id, created_at
  FROM vip_bonus_history WHERE guild_id = ? AND user_id = ?
  ORDER BY created_at DESC, id DESC LIMIT ?
`);

function now() { return Date.now(); }
function id(prefix) { return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 18)}`; }
function clamp(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}
function bool(value, fallback = false) { return value === undefined ? fallback : Boolean(value); }
function parseJson(value, fallback = {}) { try { return JSON.parse(value || '{}'); } catch { return fallback; } }
function cleanHex(value, fallback = '') {
  const text = String(value || '').trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(text) ? text : fallback;
}
function currentMonthKey(at = now()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit' }).formatToParts(new Date(at));
    const year = parts.find(part => part.type === 'year')?.value;
    const month = parts.find(part => part.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {}
  const d = new Date(at);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const DEFAULT_BENEFITS = Object.freeze({
  customRole: Object.freeze({ enabled:true }),
  expressions: Object.freeze({ enabled:true, emojiLimit:2, stickerLimit:1 }),
  colors: Object.freeze({ enabled:true }),
  monthlyEvent: Object.freeze({ enabled:true, limit:1 }),
  giveawayBoost: Object.freeze({ enabled:true, entries:2, bypassRequirements:true }),
  onRp: Object.freeze({ enabled:true, claimsPerMonth:2 }),
  pointsBonus: Object.freeze({ enabled:true }),
  kurogramCooldown: Object.freeze({ enabled:true, minutes:20 }),
  kurogramBadge: Object.freeze({ enabled:true }),
  kurogramCustomization: Object.freeze({ enabled:true })
});
function normalizeBenefits(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const merged = {};
  for (const [key, defaults] of Object.entries(DEFAULT_BENEFITS)) {
    const value = source[key];
    if (typeof value === 'boolean') merged[key] = { ...defaults, enabled:value };
    else merged[key] = { ...defaults, ...(value && typeof value === 'object' ? value : {}) };
    merged[key].enabled = merged[key].enabled !== false;
  }
  merged.expressions.emojiLimit = clamp(merged.expressions.emojiLimit, 0, 25, DEFAULT_BENEFITS.expressions.emojiLimit);
  merged.expressions.stickerLimit = clamp(merged.expressions.stickerLimit, 0, 15, DEFAULT_BENEFITS.expressions.stickerLimit);
  merged.monthlyEvent.limit = clamp(merged.monthlyEvent.limit, 0, 10, DEFAULT_BENEFITS.monthlyEvent.limit);
  merged.giveawayBoost.entries = clamp(merged.giveawayBoost.entries, 1, 10, DEFAULT_BENEFITS.giveawayBoost.entries);
  merged.giveawayBoost.bypassRequirements = merged.giveawayBoost.bypassRequirements !== false;
  merged.onRp.claimsPerMonth = clamp(merged.onRp.claimsPerMonth, 0, 20, DEFAULT_BENEFITS.onRp.claimsPerMonth);
  merged.kurogramCooldown.minutes = clamp(merged.kurogramCooldown.minutes, 0, 10080, DEFAULT_BENEFITS.kurogramCooldown.minutes);
  return merged;
}

function planRow(row) {
  if (!row) return null;
  return {
    id: row.id, guildId: row.guild_id, name: row.name, description: row.description,
    priceCents: Number(row.price_cents) || 0, durationDays: Number(row.duration_days) || 0,
    roleId: row.role_id || '', pointBonus: row.point_bonus === null || row.point_bonus === undefined ? null : Number(row.point_bonus),
    perksText: row.perks_text || '', benefits: normalizeBenefits(parseJson(row.benefits_json, {})), active: Boolean(row.active), featured: Boolean(row.featured),
    sortOrder: Number(row.sort_order) || 0, createdAt: Number(row.created_at), updatedAt: Number(row.updated_at)
  };
}
function requestRow(row) {
  if (!row) return null;
  return {
    id: row.id, code: row.code, guildId: row.guild_id, userId: row.user_id, planId: row.plan_id || null,
    planName: row.plan_name, priceCents: Number(row.price_cents) || 0, durationDays: Number(row.duration_days) || 0,
    status: row.status, channelId: row.channel_id || null, reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at ? Number(row.reviewed_at) : null, staffNote: row.staff_note || '',
    createdAt: Number(row.created_at), updatedAt: Number(row.updated_at)
  };
}
function membershipRow(row) {
  if (!row) return null;
  return {
    guildId: row.guild_id, userId: row.user_id, planId: row.plan_id || null, planName: row.plan_name || 'VIP',
    planRoleId: row.plan_role_id || null, status: row.status, startedAt: Number(row.started_at),
    expiresAt: row.expires_at ? Number(row.expires_at) : null, sourceRequestId: row.source_request_id || null,
    grantedBy: row.granted_by || null, updatedAt: Number(row.updated_at)
  };
}
function customizationRow(row) {
  if (!row) return null;
  return {
    guildId: row.guild_id, userId: row.user_id,
    customRoleId: row.custom_role_id || null, customRoleName: row.custom_role_name || '', customRoleColor: row.custom_role_color || '',
    colorKey: row.color_key || '', colorRoleId: row.color_role_id || null,
    kurogramBannerUrl: row.kurogram_banner_url || '', kurogramColor: row.kurogram_color || '', kurogramFrame: row.kurogram_frame || 'sakura',
    updatedAt: Number(row.updated_at || 0)
  };
}
function benefitRequestRow(row) {
  if (!row) return null;
  return {
    id: row.id, code: row.code, guildId: row.guild_id, userId: row.user_id, planId: row.plan_id || null,
    type: row.type, status: row.status, payload: parseJson(row.payload_json, {}), channelId: row.channel_id || null,
    reviewedBy: row.reviewed_by || null, reviewedAt: row.reviewed_at ? Number(row.reviewed_at) : null,
    staffNote: row.staff_note || '', periodKey: row.period_key || '', createdAt: Number(row.created_at), updatedAt: Number(row.updated_at)
  };
}
function history(guildId, action, { userId = null, actorId = null, requestId = null, details = {} } = {}) {
  db.prepare(`INSERT INTO vip_history (guild_id,user_id,action,actor_id,request_id,details_json,created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(String(guildId), userId ? String(userId) : null, String(action), actorId ? String(actorId) : null, requestId ? String(requestId) : null, JSON.stringify(details || {}), now());
}

function recordBonus(guildId, userId, data = {}) {
  const bonus = Math.max(0, Number(data.bonusAmount) || 0);
  if (!guildId || !userId || bonus <= 0) return null;
  const result = insertBonus.run(String(guildId), String(userId), String(data.kind || 'academic_points'), Math.max(0, Number(data.baseAmount) || 0), bonus, String(data.reason || '').slice(0, 500), data.staffId ? String(data.staffId) : null, now());
  return result.lastInsertRowid;
}
function getStats(guildId, userId) {
  if (!guildId || !userId) return { totalBonus: 0, timesBenefited: 0, totalBase: 0 };
  const row = statsStmt.get(String(guildId), String(userId)) || {};
  return { totalBonus: Number(row.total_bonus) || 0, timesBenefited: Number(row.times_benefited) || 0, totalBase: Number(row.total_base) || 0 };
}
function getRecent(guildId, userId, limit = 5) { return recentStmt.all(String(guildId), String(userId), Math.max(1, Math.min(20, Number(limit) || 5))); }

function listPlans(guildId, { includeInactive = true } = {}) {
  const where = includeInactive ? '' : ' AND active = 1';
  return db.prepare(`SELECT * FROM vip_plans WHERE guild_id = ?${where} ORDER BY featured DESC, sort_order ASC, created_at ASC`).all(String(guildId)).map(planRow);
}
function getPlan(guildId, planId) { return planRow(db.prepare('SELECT * FROM vip_plans WHERE guild_id=? AND id=?').get(String(guildId), String(planId))); }
function createPlan(guildId, data = {}) {
  const createdAt = now();
  const row = {
    id: id('vp'), guildId: String(guildId), name: String(data.name || 'VIP').trim().slice(0, 80) || 'VIP',
    description: String(data.description || '').trim().slice(0, 1200), priceCents: clamp(data.priceCents, 0, 100000000, 0),
    durationDays: clamp(data.durationDays, 0, 3650, 30), roleId: String(data.roleId || '').trim().slice(0, 32) || null,
    pointBonus: data.pointBonus === null || data.pointBonus === '' || data.pointBonus === undefined ? null : clamp(data.pointBonus, 0, 100, 0),
    perksText: String(data.perksText || '').trim().slice(0, 3000), benefitsJson: JSON.stringify(normalizeBenefits(data.benefits || {})), active: bool(data.active, true) ? 1 : 0,
    featured: bool(data.featured, false) ? 1 : 0, sortOrder: clamp(data.sortOrder, -9999, 9999, 0), createdAt
  };
  db.prepare(`INSERT INTO vip_plans (id,guild_id,name,description,price_cents,duration_days,role_id,point_bonus,perks_text,benefits_json,active,featured,sort_order,created_at,updated_at) VALUES (@id,@guildId,@name,@description,@priceCents,@durationDays,@roleId,@pointBonus,@perksText,@benefitsJson,@active,@featured,@sortOrder,@createdAt,@createdAt)`).run(row);
  history(guildId, 'plan.create', { actorId: data.actorId, details: { planId: row.id, name: row.name } });
  return getPlan(guildId, row.id);
}
function updatePlan(guildId, planId, patch = {}) {
  const current = getPlan(guildId, planId); if (!current) return null;
  const next = {
    name: patch.name === undefined ? current.name : (String(patch.name || '').trim().slice(0, 80) || current.name),
    description: patch.description === undefined ? current.description : String(patch.description || '').trim().slice(0, 1200),
    priceCents: patch.priceCents === undefined ? current.priceCents : clamp(patch.priceCents, 0, 100000000, current.priceCents),
    durationDays: patch.durationDays === undefined ? current.durationDays : clamp(patch.durationDays, 0, 3650, current.durationDays),
    roleId: patch.roleId === undefined ? current.roleId : (String(patch.roleId || '').trim().slice(0, 32) || null),
    pointBonus: patch.pointBonus === undefined ? current.pointBonus : (patch.pointBonus === null || patch.pointBonus === '' ? null : clamp(patch.pointBonus, 0, 100, 0)),
    perksText: patch.perksText === undefined ? current.perksText : String(patch.perksText || '').trim().slice(0, 3000),
    benefitsJson: JSON.stringify(normalizeBenefits(patch.benefits === undefined ? current.benefits : patch.benefits)),
    active: patch.active === undefined ? current.active : bool(patch.active), featured: patch.featured === undefined ? current.featured : bool(patch.featured),
    sortOrder: patch.sortOrder === undefined ? current.sortOrder : clamp(patch.sortOrder, -9999, 9999, current.sortOrder), updatedAt: now()
  };
  db.prepare(`UPDATE vip_plans SET name=@name,description=@description,price_cents=@priceCents,duration_days=@durationDays,role_id=@roleId,point_bonus=@pointBonus,perks_text=@perksText,benefits_json=@benefitsJson,active=@active,featured=@featured,sort_order=@sortOrder,updated_at=@updatedAt WHERE guild_id=@guildId AND id=@planId`)
    .run({ ...next, active: next.active ? 1 : 0, featured: next.featured ? 1 : 0, guildId: String(guildId), planId: String(planId) });
  history(guildId, 'plan.update', { actorId: patch.actorId, details: { planId, fields: Object.keys(patch).filter(k => k !== 'actorId') } });
  return getPlan(guildId, planId);
}
function archivePlan(guildId, planId, actorId = null) { return updatePlan(guildId, planId, { active: false, actorId }); }
function ensureDefaultPlan(guildId, legacy = {}) {
  const existing = listPlans(guildId, { includeInactive: true });
  if (existing.length) return existing[0];
  let priceCents = 0;
  const priceText = String(legacy.price || '');
  const match = priceText.replace(',', '.').match(/(\d+(?:\.\d{1,2})?)/);
  if (match) priceCents = Math.round(Number(match[1]) * 100);
  const durationMatch = String(legacy.duration || '').match(/(\d+)/);
  return createPlan(guildId, {
    name: 'VIP', description: legacy.panelDescription || 'Acesso VIP do servidor.', priceCents,
    durationDays: durationMatch ? clamp(durationMatch[1], 0, 3650, 30) : 30,
    roleId: legacy.roleId || '', pointBonus: legacy.pointBonus ?? 1, perksText: legacy.perksText || '', benefits: DEFAULT_BENEFITS, featured: true, actorId: 'migration'
  });
}

function openRequestForUser(guildId, userId) {
  return requestRow(db.prepare(`SELECT * FROM vip_purchase_requests WHERE guild_id=? AND user_id=? AND status IN ('open','review') ORDER BY created_at DESC LIMIT 1`).get(String(guildId), String(userId)));
}
function createPurchaseRequest(guildId, userId, plan, data = {}) {
  if (!plan) throw new Error('Plano VIP inválido.');
  const createdAt = now();
  const requestId = id('vr');
  const code = `VIP-${createdAt.toString(36).slice(-6).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  db.prepare(`INSERT INTO vip_purchase_requests (id,code,guild_id,user_id,plan_id,plan_name,price_cents,duration_days,status,channel_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(requestId, code, String(guildId), String(userId), plan.id || null, String(plan.name || 'VIP'), Number(plan.priceCents) || 0, Number(plan.durationDays) || 0, 'open', data.channelId ? String(data.channelId) : null, createdAt, createdAt);
  history(guildId, 'request.create', { userId, requestId, details: { planId: plan.id, planName: plan.name, priceCents: plan.priceCents } });
  return getRequest(guildId, requestId);
}
function getRequest(guildId, requestId) { return requestRow(db.prepare('SELECT * FROM vip_purchase_requests WHERE guild_id=? AND id=?').get(String(guildId), String(requestId))); }
function getRequestByChannel(guildId, channelId) { return requestRow(db.prepare('SELECT * FROM vip_purchase_requests WHERE guild_id=? AND channel_id=? ORDER BY created_at DESC LIMIT 1').get(String(guildId), String(channelId))); }
function setRequestChannel(guildId, requestId, channelId) { db.prepare('UPDATE vip_purchase_requests SET channel_id=?, updated_at=? WHERE guild_id=? AND id=?').run(String(channelId), now(), String(guildId), String(requestId)); return getRequest(guildId, requestId); }
function listRequests(guildId, { status = 'all', limit = 100 } = {}) {
  const safe = Math.max(1, Math.min(300, Number(limit) || 100));
  const rows = status && status !== 'all'
    ? db.prepare('SELECT * FROM vip_purchase_requests WHERE guild_id=? AND status=? ORDER BY created_at DESC LIMIT ?').all(String(guildId), String(status), safe)
    : db.prepare('SELECT * FROM vip_purchase_requests WHERE guild_id=? ORDER BY created_at DESC LIMIT ?').all(String(guildId), safe);
  return rows.map(requestRow);
}
function updateRequestStatus(guildId, requestId, status, actorId = null, staffNote = '') {
  const allowed = new Set(['open','review','approved','rejected','cancelled','closed']);
  if (!allowed.has(String(status))) throw new Error('Status de solicitação VIP inválido.');
  const reviewed = ['approved','rejected','cancelled'].includes(String(status));
  db.prepare(`UPDATE vip_purchase_requests SET status=?, reviewed_by=CASE WHEN ? THEN ? ELSE reviewed_by END, reviewed_at=CASE WHEN ? THEN ? ELSE reviewed_at END, staff_note=?, updated_at=? WHERE guild_id=? AND id=?`)
    .run(String(status), reviewed ? 1 : 0, actorId ? String(actorId) : null, reviewed ? 1 : 0, reviewed ? now() : null, String(staffNote || '').slice(0, 1000), now(), String(guildId), String(requestId));
  history(guildId, `request.${status}`, { userId: getRequest(guildId, requestId)?.userId, actorId, requestId, details: { staffNote: String(staffNote || '').slice(0, 300) } });
  return getRequest(guildId, requestId);
}

function getMembership(guildId, userId) { return membershipRow(db.prepare('SELECT * FROM vip_memberships WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))); }
function getActiveMembership(guildId, userId, at = now()) {
  const m = getMembership(guildId, userId); if (!m || m.status !== 'active') return null;
  if (m.expiresAt && m.expiresAt <= at) return null;
  return m;
}
function listMemberships(guildId, { status = 'all', limit = 200 } = {}) {
  const safe = Math.max(1, Math.min(500, Number(limit) || 200));
  const rows = status && status !== 'all'
    ? db.prepare('SELECT * FROM vip_memberships WHERE guild_id=? AND status=? ORDER BY updated_at DESC LIMIT ?').all(String(guildId), String(status), safe)
    : db.prepare('SELECT * FROM vip_memberships WHERE guild_id=? ORDER BY status ASC, updated_at DESC LIMIT ?').all(String(guildId), safe);
  return rows.map(membershipRow);
}
function grantMembership(guildId, userId, plan, { actorId = null, requestId = null, renewalMode = 'extend', nowMs = now() } = {}) {
  if (!plan) throw new Error('Plano VIP inválido.');
  const current = getMembership(guildId, userId);
  const durationDays = Math.max(0, Number(plan.durationDays) || 0);
  let base = nowMs;
  if (renewalMode === 'extend' && current?.status === 'active' && current.expiresAt && current.expiresAt > nowMs) base = current.expiresAt;
  const expiresAt = durationDays > 0 ? base + durationDays * 86400000 : null;
  const startedAt = current?.startedAt && current.status === 'active' ? current.startedAt : nowMs;
  db.prepare(`INSERT INTO vip_memberships (guild_id,user_id,plan_id,plan_name,plan_role_id,status,started_at,expires_at,source_request_id,granted_by,updated_at)
    VALUES (?,?,?,?,?,'active',?,?,?,?,?)
    ON CONFLICT(guild_id,user_id) DO UPDATE SET plan_id=excluded.plan_id,plan_name=excluded.plan_name,plan_role_id=excluded.plan_role_id,status='active',started_at=excluded.started_at,expires_at=excluded.expires_at,source_request_id=excluded.source_request_id,granted_by=excluded.granted_by,updated_at=excluded.updated_at`)
    .run(String(guildId), String(userId), plan.id || null, String(plan.name || 'VIP'), plan.roleId ? String(plan.roleId) : null, startedAt, expiresAt, requestId ? String(requestId) : null, actorId ? String(actorId) : null, nowMs);
  history(guildId, current?.status === 'active' ? 'membership.renew' : 'membership.grant', { userId, actorId, requestId, details: { planId: plan.id, planName: plan.name, expiresAt, renewalMode } });
  return getMembership(guildId, userId);
}
function revokeMembership(guildId, userId, { actorId = null, reason = 'manual' } = {}) {
  const current = getMembership(guildId, userId); if (!current) return null;
  db.prepare(`UPDATE vip_memberships SET status='revoked', updated_at=? WHERE guild_id=? AND user_id=?`).run(now(), String(guildId), String(userId));
  history(guildId, 'membership.revoke', { userId, actorId, details: { reason, previousPlan: current.planName } });
  return getMembership(guildId, userId);
}
function expireMembership(guildId, userId, actorId = 'system') {
  const current = getMembership(guildId, userId); if (!current) return null;
  db.prepare(`UPDATE vip_memberships SET status='expired', updated_at=? WHERE guild_id=? AND user_id=?`).run(now(), String(guildId), String(userId));
  history(guildId, 'membership.expire', { userId, actorId, details: { planName: current.planName, expiresAt: current.expiresAt } });
  return getMembership(guildId, userId);
}
function dueMemberships(guildId, at = now(), limit = 200) {
  return db.prepare(`SELECT * FROM vip_memberships WHERE guild_id=? AND status='active' AND expires_at IS NOT NULL AND expires_at<=? ORDER BY expires_at ASC LIMIT ?`)
    .all(String(guildId), Number(at), Math.max(1, Math.min(500, Number(limit) || 200))).map(membershipRow);
}
function updateMembershipPlanSnapshot(guildId, userId, plan, actorId = 'system') {
  const current = getMembership(guildId, userId);
  if (!current || !plan) return current;
  db.prepare(`UPDATE vip_memberships SET plan_id=?, plan_name=?, plan_role_id=?, updated_at=? WHERE guild_id=? AND user_id=?`)
    .run(plan.id || null, String(plan.name || 'VIP'), plan.roleId ? String(plan.roleId) : null, now(), String(guildId), String(userId));
  history(guildId, 'membership.sync-plan', { userId, actorId, details: { planId: plan.id, planName: plan.name, oldRoleId: current.planRoleId, newRoleId: plan.roleId || null } });
  return getMembership(guildId, userId);
}
function restoreMembershipRecord(guildId, userId, snapshot) {
  if (!snapshot) {
    db.prepare('DELETE FROM vip_memberships WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId));
    return null;
  }
  db.prepare(`INSERT INTO vip_memberships (guild_id,user_id,plan_id,plan_name,plan_role_id,status,started_at,expires_at,source_request_id,granted_by,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(guild_id,user_id) DO UPDATE SET plan_id=excluded.plan_id,plan_name=excluded.plan_name,plan_role_id=excluded.plan_role_id,status=excluded.status,started_at=excluded.started_at,expires_at=excluded.expires_at,source_request_id=excluded.source_request_id,granted_by=excluded.granted_by,updated_at=excluded.updated_at`)
    .run(String(guildId), String(userId), snapshot.planId || null, String(snapshot.planName || 'VIP'), snapshot.planRoleId || null, String(snapshot.status || 'active'), Number(snapshot.startedAt) || now(), snapshot.expiresAt ? Number(snapshot.expiresAt) : null, snapshot.sourceRequestId || null, snapshot.grantedBy || null, now());
  return getMembership(guildId, userId);
}

function getCustomization(guildId, userId) {
  return customizationRow(db.prepare('SELECT * FROM vip_member_customization WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))) || {
    guildId:String(guildId), userId:String(userId), customRoleId:null, customRoleName:'', customRoleColor:'', colorKey:'', colorRoleId:null,
    kurogramBannerUrl:'', kurogramColor:'', kurogramFrame:'sakura', updatedAt:0
  };
}
function updateCustomization(guildId, userId, patch = {}) {
  const current = getCustomization(guildId, userId);
  const next = {
    customRoleId: patch.customRoleId === undefined ? current.customRoleId : (patch.customRoleId ? String(patch.customRoleId).slice(0,32) : null),
    customRoleName: patch.customRoleName === undefined ? current.customRoleName : String(patch.customRoleName || '').trim().slice(0,80),
    customRoleColor: patch.customRoleColor === undefined ? current.customRoleColor : cleanHex(patch.customRoleColor, ''),
    colorKey: patch.colorKey === undefined ? current.colorKey : String(patch.colorKey || '').trim().slice(0,64),
    colorRoleId: patch.colorRoleId === undefined ? current.colorRoleId : (patch.colorRoleId ? String(patch.colorRoleId).slice(0,32) : null),
    kurogramBannerUrl: patch.kurogramBannerUrl === undefined ? current.kurogramBannerUrl : String(patch.kurogramBannerUrl || '').trim().slice(0,2000),
    kurogramColor: patch.kurogramColor === undefined ? current.kurogramColor : cleanHex(patch.kurogramColor, ''),
    kurogramFrame: patch.kurogramFrame === undefined ? current.kurogramFrame : String(patch.kurogramFrame || 'sakura').trim().slice(0,32),
    updatedAt: now()
  };
  db.prepare(`INSERT INTO vip_member_customization (guild_id,user_id,custom_role_id,custom_role_name,custom_role_color,color_key,color_role_id,kurogram_banner_url,kurogram_color,kurogram_frame,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(guild_id,user_id) DO UPDATE SET custom_role_id=excluded.custom_role_id,custom_role_name=excluded.custom_role_name,custom_role_color=excluded.custom_role_color,color_key=excluded.color_key,color_role_id=excluded.color_role_id,kurogram_banner_url=excluded.kurogram_banner_url,kurogram_color=excluded.kurogram_color,kurogram_frame=excluded.kurogram_frame,updated_at=excluded.updated_at`)
    .run(String(guildId), String(userId), next.customRoleId, next.customRoleName, next.customRoleColor, next.colorKey, next.colorRoleId, next.kurogramBannerUrl, next.kurogramColor, next.kurogramFrame, next.updatedAt);
  history(guildId, 'benefit.customization.update', { userId, actorId:patch.actorId || userId, details:{ fields:Object.keys(patch).filter(key=>key!=='actorId') } });
  return getCustomization(guildId, userId);
}
function listCustomizations(guildId, limit = 500) {
  return db.prepare('SELECT * FROM vip_member_customization WHERE guild_id=? ORDER BY updated_at DESC LIMIT ?').all(String(guildId), Math.max(1,Math.min(1000,Number(limit)||500))).map(customizationRow);
}

function createBenefitRequest(guildId, userId, planId, type, payload = {}, options = {}) {
  const createdAt = now();
  const requestId = id('vbr');
  const code = `VBF-${createdAt.toString(36).slice(-6).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const periodKey = String(options.periodKey || currentMonthKey(createdAt));
  db.prepare(`INSERT INTO vip_benefit_requests (id,code,guild_id,user_id,plan_id,type,status,payload_json,channel_id,period_key,created_at,updated_at) VALUES (?,?,?,?,?,?,'open',?,?,?,?,?)`)
    .run(requestId, code, String(guildId), String(userId), planId ? String(planId) : null, String(type), JSON.stringify(payload || {}), options.channelId ? String(options.channelId) : null, periodKey, createdAt, createdAt);
  history(guildId, 'benefit.request.create', { userId, requestId, details:{ type, planId, periodKey } });
  return getBenefitRequest(guildId, requestId);
}
function getBenefitRequest(guildId, requestId) { return benefitRequestRow(db.prepare('SELECT * FROM vip_benefit_requests WHERE guild_id=? AND id=?').get(String(guildId),String(requestId))); }
function getBenefitRequestByChannel(guildId, channelId) { return benefitRequestRow(db.prepare('SELECT * FROM vip_benefit_requests WHERE guild_id=? AND channel_id=? ORDER BY created_at DESC LIMIT 1').get(String(guildId),String(channelId))); }
function setBenefitRequestChannel(guildId, requestId, channelId) { db.prepare('UPDATE vip_benefit_requests SET channel_id=?,updated_at=? WHERE guild_id=? AND id=?').run(String(channelId),now(),String(guildId),String(requestId)); return getBenefitRequest(guildId,requestId); }
function listBenefitRequests(guildId, { status='all', userId=null, type=null, limit=150 } = {}) {
  const conditions=['guild_id=?']; const args=[String(guildId)];
  if(status&&status!=='all'){conditions.push('status=?');args.push(String(status));}
  if(userId){conditions.push('user_id=?');args.push(String(userId));}
  if(type){conditions.push('type=?');args.push(String(type));}
  const safe=Math.max(1,Math.min(500,Number(limit)||150)); args.push(safe);
  return db.prepare(`SELECT * FROM vip_benefit_requests WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT ?`).all(...args).map(benefitRequestRow);
}
function openBenefitRequest(guildId, userId, type) {
  return benefitRequestRow(db.prepare(`SELECT * FROM vip_benefit_requests WHERE guild_id=? AND user_id=? AND type=? AND status IN ('open','review') ORDER BY created_at DESC LIMIT 1`).get(String(guildId),String(userId),String(type)));
}
function updateBenefitRequestStatus(guildId, requestId, status, actorId = null, staffNote = '') {
  const allowed=new Set(['open','review','approved','rejected','cancelled','closed']);
  if(!allowed.has(String(status))) throw new Error('Status de benefício VIP inválido.');
  const reviewed=['approved','rejected','cancelled'].includes(String(status));
  db.prepare(`UPDATE vip_benefit_requests SET status=?,reviewed_by=CASE WHEN ? THEN ? ELSE reviewed_by END,reviewed_at=CASE WHEN ? THEN ? ELSE reviewed_at END,staff_note=?,updated_at=? WHERE guild_id=? AND id=?`)
    .run(String(status),reviewed?1:0,actorId?String(actorId):null,reviewed?1:0,reviewed?now():null,String(staffNote||'').slice(0,1000),now(),String(guildId),String(requestId));
  const row=getBenefitRequest(guildId,requestId);
  history(guildId,`benefit.request.${status}`,{userId:row?.userId,actorId,requestId,details:{type:row?.type,staffNote:String(staffNote||'').slice(0,300)}});
  return row;
}
function usageTotal(guildId, userId, benefitKey, periodKey = currentMonthKey()) {
  return Number(db.prepare(`SELECT COALESCE(SUM(amount),0) total FROM vip_benefit_usage WHERE guild_id=? AND user_id=? AND benefit_key=? AND period_key=?`).get(String(guildId),String(userId),String(benefitKey),String(periodKey))?.total || 0);
}
function recordUsage(guildId, userId, benefitKey, { periodKey=currentMonthKey(), amount=1, details={} } = {}) {
  const result=db.prepare(`INSERT INTO vip_benefit_usage (guild_id,user_id,benefit_key,period_key,amount,details_json,created_at) VALUES (?,?,?,?,?,?,?)`).run(String(guildId),String(userId),String(benefitKey),String(periodKey),Math.max(1,Number(amount)||1),JSON.stringify(details||{}),now());
  history(guildId,'benefit.usage',{userId,details:{benefitKey,periodKey,amount, ...details}});
  return Number(result.lastInsertRowid);
}
function listUsage(guildId, { userId=null, periodKey=null, limit=300 } = {}) {
  const conditions=['guild_id=?']; const args=[String(guildId)];
  if(userId){conditions.push('user_id=?');args.push(String(userId));}
  if(periodKey){conditions.push('period_key=?');args.push(String(periodKey));}
  args.push(Math.max(1,Math.min(1000,Number(limit)||300)));
  return db.prepare(`SELECT * FROM vip_benefit_usage WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC,id DESC LIMIT ?`).all(...args).map(row=>({
    id:Number(row.id),guildId:row.guild_id,userId:row.user_id,benefitKey:row.benefit_key,periodKey:row.period_key,amount:Number(row.amount)||1,details:parseJson(row.details_json,{}),createdAt:Number(row.created_at)
  }));
}

function replacePlans(guildId, plans = [], actorId = 'snapshot') {
  const guild = String(guildId);
  const rows = Array.isArray(plans) ? plans.slice(0, 250) : [];
  const insert = db.prepare(`INSERT INTO vip_plans (id,guild_id,name,description,price_cents,duration_days,role_id,point_bonus,perks_text,benefits_json,active,featured,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(() => {
    db.prepare('DELETE FROM vip_plans WHERE guild_id=?').run(guild);
    for (const plan of rows) {
      const createdAt = Number(plan.createdAt) || now();
      insert.run(String(plan.id || id('vp')), guild, String(plan.name || 'VIP').slice(0,80), String(plan.description || '').slice(0,1200), clamp(plan.priceCents,0,100000000,0), clamp(plan.durationDays,0,3650,30), plan.roleId ? String(plan.roleId).slice(0,32) : null, plan.pointBonus === null || plan.pointBonus === undefined || plan.pointBonus === '' ? null : clamp(plan.pointBonus,0,100,0), String(plan.perksText || '').slice(0,3000), JSON.stringify(normalizeBenefits(plan.benefits || {})), plan.active === false ? 0 : 1, plan.featured ? 1 : 0, clamp(plan.sortOrder,-9999,9999,0), createdAt, Number(plan.updatedAt) || createdAt);
    }
  })();
  history(guild, 'plan.restore', { actorId, details: { count: rows.length } });
  return listPlans(guild, { includeInactive:true });
}
function expiringMemberships(guildId, at = now(), horizonDays = 7, limit = 500) {
  const maxAt = Number(at) + Math.max(1, Number(horizonDays) || 7) * 86400000;
  return db.prepare(`SELECT * FROM vip_memberships WHERE guild_id=? AND status='active' AND expires_at IS NOT NULL AND expires_at>? AND expires_at<=? ORDER BY expires_at ASC LIMIT ?`)
    .all(String(guildId), Number(at), maxAt, Math.max(1, Math.min(1000, Number(limit) || 500))).map(membershipRow);
}
function hasExpiryNotice(guildId, userId, expiresAt, daysBefore) {
  return Boolean(db.prepare(`SELECT 1 ok FROM vip_expiry_notices WHERE guild_id=? AND user_id=? AND expires_at=? AND days_before=? LIMIT 1`).get(String(guildId), String(userId), Number(expiresAt), Number(daysBefore)));
}
function markExpiryNotice(guildId, userId, expiresAt, daysBefore) {
  db.prepare(`INSERT OR IGNORE INTO vip_expiry_notices (guild_id,user_id,expires_at,days_before,created_at) VALUES (?,?,?,?,?)`)
    .run(String(guildId), String(userId), Number(expiresAt), Number(daysBefore), now());
  return true;
}

function listHistory(guildId, limit = 100) {
  return db.prepare('SELECT * FROM vip_history WHERE guild_id=? ORDER BY created_at DESC,id DESC LIMIT ?').all(String(guildId), Math.max(1, Math.min(300, Number(limit) || 100))).map(row => ({
    id: row.id, guildId: row.guild_id, userId: row.user_id || null, action: row.action, actorId: row.actor_id || null,
    requestId: row.request_id || null, details: parseJson(row.details_json, {}), createdAt: Number(row.created_at)
  }));
}
function metrics(guildId) {
  const active = db.prepare(`SELECT COUNT(*) n FROM vip_memberships WHERE guild_id=? AND status='active' AND (expires_at IS NULL OR expires_at>?)`).get(String(guildId), now())?.n || 0;
  const expiring = db.prepare(`SELECT COUNT(*) n FROM vip_memberships WHERE guild_id=? AND status='active' AND expires_at>? AND expires_at<=?`).get(String(guildId), now(), now()+7*86400000)?.n || 0;
  const pending = db.prepare(`SELECT COUNT(*) n FROM vip_purchase_requests WHERE guild_id=? AND status IN ('open','review')`).get(String(guildId))?.n || 0;
  const benefitPending = db.prepare(`SELECT COUNT(*) n FROM vip_benefit_requests WHERE guild_id=? AND status IN ('open','review')`).get(String(guildId))?.n || 0;
  const approved = db.prepare(`SELECT COUNT(*) n FROM vip_purchase_requests WHERE guild_id=? AND status='approved'`).get(String(guildId))?.n || 0;
  return { active: Number(active), expiringSoon: Number(expiring), pendingRequests: Number(pending), pendingBenefitRequests:Number(benefitPending), approvedRequests: Number(approved) };
}

module.exports = {
  DEFAULT_BENEFITS, normalizeBenefits, currentMonthKey,
  recordBonus, getStats, getRecent,
  listPlans, getPlan, createPlan, updatePlan, archivePlan, ensureDefaultPlan,
  createPurchaseRequest, getRequest, getRequestByChannel, setRequestChannel, openRequestForUser, listRequests, updateRequestStatus,
  getMembership, getActiveMembership, listMemberships, grantMembership, revokeMembership, expireMembership, dueMemberships, expiringMemberships, hasExpiryNotice, markExpiryNotice, updateMembershipPlanSnapshot, restoreMembershipRecord,
  getCustomization, updateCustomization, listCustomizations,
  createBenefitRequest, getBenefitRequest, getBenefitRequestByChannel, setBenefitRequestChannel, listBenefitRequests, openBenefitRequest, updateBenefitRequestStatus,
  usageTotal, recordUsage, listUsage,
  replacePlans, listHistory, metrics, history
};
