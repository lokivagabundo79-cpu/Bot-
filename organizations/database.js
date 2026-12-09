require('dotenv').config({ quiet: true });

const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.join(__dirname, '..', '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, 'pontos.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_organizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'group',
  name TEXT NOT NULL,
  tag TEXT,
  description TEXT NOT NULL DEFAULT '',
  lore TEXT NOT NULL DEFAULT '',
  leader_id TEXT,
  co_leader_id TEXT,
  advisor_id TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  recruitment_status TEXT NOT NULL DEFAULT 'closed',
  capacity INTEGER NOT NULL DEFAULT 0,
  location TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#5865F2',
  secondary_color TEXT NOT NULL DEFAULT '#8C84FF',
  logo_url TEXT,
  banner_url TEXT,
  gif_url TEXT,
  thumbnail_url TEXT,
  discord_member_role_id TEXT,
  discord_leader_role_id TEXT,
  announcement_channel_id TEXT,
  visibility TEXT NOT NULL DEFAULT 'public',
  settings_json TEXT NOT NULL DEFAULT '{}',
  legacy_source TEXT,
  legacy_id TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  archived_at INTEGER,
  UNIQUE(guild_id, name),
  UNIQUE(guild_id, legacy_source, legacy_id)
);
CREATE INDEX IF NOT EXISTS idx_nexora_organizations_guild ON nexora_organizations(guild_id, status, type, name);
CREATE INDEX IF NOT EXISTS idx_nexora_organizations_leader ON nexora_organizations(guild_id, leader_id);

CREATE TABLE IF NOT EXISTS nexora_organization_roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 50,
  color TEXT NOT NULL DEFAULT '#5865F2',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  is_leader INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(guild_id, organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_nexora_org_roles ON nexora_organization_roles(guild_id, organization_id, level DESC);

CREATE TABLE IF NOT EXISTS nexora_organization_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  character_name TEXT NOT NULL DEFAULT '',
  organization_role_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  points INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  added_by TEXT,
  joined_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(guild_id, organization_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_nexora_org_members ON nexora_organization_members(guild_id, organization_id, status, joined_at);
CREATE INDEX IF NOT EXISTS idx_nexora_org_member_user ON nexora_organization_members(guild_id, user_id);

CREATE TABLE IF NOT EXISTS nexora_organization_missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mission_type TEXT NOT NULL DEFAULT 'special',
  difficulty TEXT NOT NULL DEFAULT 'normal',
  reward TEXT NOT NULL DEFAULT '',
  banner_url TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  progress_current INTEGER NOT NULL DEFAULT 0,
  progress_target INTEGER NOT NULL DEFAULT 1,
  starts_at INTEGER,
  deadline_at INTEGER,
  repeat_rule TEXT NOT NULL DEFAULT 'none',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_nexora_org_missions ON nexora_organization_missions(guild_id, organization_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_organization_mission_members (
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  mission_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id, mission_id, user_id)
);

CREATE TABLE IF NOT EXISTS nexora_organization_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'image',
  label TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_org_media ON nexora_organization_media(guild_id, organization_id, position, id);

CREATE TABLE IF NOT EXISTS nexora_organization_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  character_name TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  answers_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_nexora_org_applications ON nexora_organization_applications(guild_id, organization_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_organization_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  organization_id INTEGER,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_user_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_org_logs ON nexora_organization_logs(guild_id, organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_organization_relations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  target_organization_id INTEGER NOT NULL,
  relation_type TEXT NOT NULL DEFAULT 'neutral',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(guild_id, organization_id, target_organization_id)
);

CREATE TABLE IF NOT EXISTS nexora_organization_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  allow_public_catalog INTEGER NOT NULL DEFAULT 1,
  allow_applications INTEGER NOT NULL DEFAULT 1,
  default_capacity INTEGER NOT NULL DEFAULT 0,
  default_visibility TEXT NOT NULL DEFAULT 'public',
  updated_by TEXT,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS nexora_organization_discord_panels (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  auto_sync INTEGER NOT NULL DEFAULT 1,
  channel_id TEXT,
  message_id TEXT,
  last_sync_at INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  updated_by TEXT,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS nexora_organization_discord_cards (
  guild_id TEXT NOT NULL,
  organization_id INTEGER NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(guild_id, organization_id)
);
CREATE INDEX IF NOT EXISTS idx_nexora_org_discord_cards_channel ON nexora_organization_discord_cards(guild_id, channel_id);
`);

const TYPES = Object.freeze(['gang','group','club','race','faction','team','family','guild','custom']);
const STATUSES = Object.freeze(['active','recruiting','paused','suspended','archived']);
const RECRUITMENT = Object.freeze(['open','approval','invite','closed']);
const VISIBILITY = Object.freeze(['public','members','staff']);
const MEMBER_STATUSES = Object.freeze(['active','away','pending','removed']);
const MISSION_STATUSES = Object.freeze(['active','paused','completed','failed','cancelled']);
const MISSION_TYPES = Object.freeze(['daily','weekly','special','story','event','progressive']);
const DIFFICULTIES = Object.freeze(['easy','normal','hard','elite']);
const REPEAT_RULES = Object.freeze(['none','daily','weekly']);
const MEDIA_TYPES = Object.freeze(['image','banner','gif','logo','video']);
const APPLICATION_STATUSES = Object.freeze(['pending','approved','rejected','review']);
const RELATION_TYPES = Object.freeze(['ally','rival','neutral','war','truce']);

function cleanText(value, max = 500) { return String(value ?? '').trim().slice(0, max); }
function nullableText(value, max = 2000) { const v = cleanText(value, max); return v || null; }
function normalizeEnum(value, allowed, fallback) { const v = cleanText(value, 40).toLowerCase(); return allowed.includes(v) ? v : fallback; }
function normalizeHex(value, fallback = '#5865F2') { const v = cleanText(value, 16); return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : fallback; }
function validUrl(value) { if (!value) return null; const v = cleanText(value, 2000); try { const u = new URL(v); return ['http:','https:'].includes(u.protocol) ? u.toString() : null; } catch { return null; } }
function jsonParse(value, fallback) { try { const parsed = JSON.parse(String(value || '')); return parsed ?? fallback; } catch { return fallback; } }
function jsonString(value, fallback) { try { return JSON.stringify(value ?? fallback); } catch { return JSON.stringify(fallback); } }
function asId(value) { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : 0; }
function tableExists(name) { return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(String(name))); }

function hydrateOrganization(row) {
  if (!row) return null;
  return {
    ...row,
    id: Number(row.id), capacity: Math.max(0, Number(row.capacity) || 0),
    settings: jsonParse(row.settings_json, {}),
    created_at: Number(row.created_at) || 0, updated_at: Number(row.updated_at) || 0,
    archived_at: row.archived_at ? Number(row.archived_at) : null
  };
}
function hydrateRole(row) { if (!row) return null; return { ...row, id:Number(row.id), organization_id:Number(row.organization_id), level:Number(row.level)||0, permissions:jsonParse(row.permissions_json,[]), is_leader:Number(row.is_leader)===1, is_default:Number(row.is_default)===1 }; }
function hydrateMember(row) { if (!row) return null; return { ...row, id:Number(row.id), organization_id:Number(row.organization_id), organization_role_id:row.organization_role_id?Number(row.organization_role_id):null, points:Number(row.points)||0, joined_at:Number(row.joined_at)||0, updated_at:Number(row.updated_at)||0 }; }
function hydrateMission(row) { if (!row) return null; return { ...row, id:Number(row.id), organization_id:Number(row.organization_id), progress_current:Number(row.progress_current)||0, progress_target:Math.max(1,Number(row.progress_target)||1), starts_at:row.starts_at?Number(row.starts_at):null, deadline_at:row.deadline_at?Number(row.deadline_at):null, created_at:Number(row.created_at)||0, updated_at:Number(row.updated_at)||0, completed_at:row.completed_at?Number(row.completed_at):null }; }
function hydrateMedia(row) { if (!row) return null; return { ...row, id:Number(row.id), organization_id:Number(row.organization_id), position:Number(row.position)||0, created_at:Number(row.created_at)||0 }; }
function hydrateApplication(row) { if (!row) return null; return { ...row, id:Number(row.id), organization_id:Number(row.organization_id), answers:jsonParse(row.answers_json,{}), created_at:Number(row.created_at)||0, updated_at:Number(row.updated_at)||0, reviewed_at:row.reviewed_at?Number(row.reviewed_at):null }; }
function hydrateLog(row) { if (!row) return null; return { ...row, id:Number(row.id), organization_id:row.organization_id?Number(row.organization_id):null, details:jsonParse(row.details_json,{}), created_at:Number(row.created_at)||0 }; }

function log({ guildId, organizationId = null, actorId = null, action, targetUserId = null, details = {} }) {
  db.prepare(`INSERT INTO nexora_organization_logs(guild_id,organization_id,actor_id,action,target_user_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)`).run(String(guildId), organizationId ? asId(organizationId) : null, actorId ? String(actorId) : null, cleanText(action,80), targetUserId ? String(targetUserId) : null, jsonString(details,{}), Date.now());
}

function getSettings(guildId) {
  let row = db.prepare(`SELECT * FROM nexora_organization_settings WHERE guild_id=?`).get(String(guildId));
  if (!row) {
    db.prepare(`INSERT INTO nexora_organization_settings(guild_id,enabled,allow_public_catalog,allow_applications,default_capacity,default_visibility,updated_at) VALUES(?,1,1,1,0,'public',?)`).run(String(guildId), Date.now());
    row = db.prepare(`SELECT * FROM nexora_organization_settings WHERE guild_id=?`).get(String(guildId));
  }
  return { guildId:String(guildId), enabled:Number(row.enabled)!==0, allowPublicCatalog:Number(row.allow_public_catalog)!==0, allowApplications:Number(row.allow_applications)!==0, defaultCapacity:Math.max(0,Number(row.default_capacity)||0), defaultVisibility:normalizeEnum(row.default_visibility,VISIBILITY,'public'), updatedBy:row.updated_by||null, updatedAt:Number(row.updated_at)||0 };
}
function setSettings(guildId, patch = {}, actorId = null) {
  const current = getSettings(guildId); const next = {
    enabled: patch.enabled === undefined ? current.enabled : Boolean(patch.enabled),
    allowPublicCatalog: patch.allowPublicCatalog === undefined ? current.allowPublicCatalog : Boolean(patch.allowPublicCatalog),
    allowApplications: patch.allowApplications === undefined ? current.allowApplications : Boolean(patch.allowApplications),
    defaultCapacity: patch.defaultCapacity === undefined ? current.defaultCapacity : Math.max(0,Math.min(10000,Number.parseInt(patch.defaultCapacity,10)||0)),
    defaultVisibility: patch.defaultVisibility === undefined ? current.defaultVisibility : normalizeEnum(patch.defaultVisibility,VISIBILITY,'public')
  };
  db.prepare(`INSERT INTO nexora_organization_settings(guild_id,enabled,allow_public_catalog,allow_applications,default_capacity,default_visibility,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET enabled=excluded.enabled,allow_public_catalog=excluded.allow_public_catalog,allow_applications=excluded.allow_applications,default_capacity=excluded.default_capacity,default_visibility=excluded.default_visibility,updated_by=excluded.updated_by,updated_at=excluded.updated_at`).run(String(guildId),next.enabled?1:0,next.allowPublicCatalog?1:0,next.allowApplications?1:0,next.defaultCapacity,next.defaultVisibility,actorId?String(actorId):null,Date.now());
  log({guildId,actorId,action:'settings.update',details:next}); return getSettings(guildId);
}


function getDiscordPanel(guildId) {
  const gid = String(guildId || '');
  let row = db.prepare(`SELECT * FROM nexora_organization_discord_panels WHERE guild_id=? LIMIT 1`).get(gid);
  if (!row) {
    const now = Date.now();
    db.prepare(`INSERT INTO nexora_organization_discord_panels(guild_id,enabled,auto_sync,last_sync_at,last_error,updated_at) VALUES(?,1,1,0,'',?)`).run(gid, now);
    row = db.prepare(`SELECT * FROM nexora_organization_discord_panels WHERE guild_id=? LIMIT 1`).get(gid);
  }
  return {
    guildId: gid,
    enabled: Number(row.enabled) !== 0,
    autoSync: Number(row.auto_sync) !== 0,
    channelId: row.channel_id || null,
    messageId: row.message_id || null,
    lastSyncAt: Number(row.last_sync_at) || 0,
    lastError: String(row.last_error || ''),
    updatedBy: row.updated_by || null,
    updatedAt: Number(row.updated_at) || 0
  };
}

function setDiscordPanel(guildId, patch = {}, actorId = null) {
  const current = getDiscordPanel(guildId);
  const next = {
    enabled: patch.enabled === undefined ? current.enabled : Boolean(patch.enabled),
    autoSync: patch.autoSync === undefined ? current.autoSync : Boolean(patch.autoSync),
    channelId: patch.channelId === undefined ? current.channelId : nullableText(patch.channelId, 32),
    messageId: patch.messageId === undefined ? current.messageId : nullableText(patch.messageId, 32),
    lastSyncAt: patch.lastSyncAt === undefined ? current.lastSyncAt : Math.max(0, Number(patch.lastSyncAt) || 0),
    lastError: patch.lastError === undefined ? current.lastError : cleanText(patch.lastError, 1200)
  };
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_organization_discord_panels(
      guild_id,enabled,auto_sync,channel_id,message_id,last_sync_at,last_error,updated_by,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled=excluded.enabled,
      auto_sync=excluded.auto_sync,
      channel_id=excluded.channel_id,
      message_id=excluded.message_id,
      last_sync_at=excluded.last_sync_at,
      last_error=excluded.last_error,
      updated_by=excluded.updated_by,
      updated_at=excluded.updated_at
  `).run(
    String(guildId), next.enabled ? 1 : 0, next.autoSync ? 1 : 0,
    next.channelId, next.messageId, next.lastSyncAt, next.lastError,
    actorId ? String(actorId) : null, now
  );
  return getDiscordPanel(guildId);
}

function recordDiscordPanelSync(guildId, { channelId = null, messageId = null, error = '' } = {}, actorId = null) {
  return setDiscordPanel(guildId, {
    channelId,
    messageId,
    lastSyncAt: error ? getDiscordPanel(guildId).lastSyncAt : Date.now(),
    lastError: error || ''
  }, actorId);
}


function getDiscordCard(guildId, organizationId) {
  const row = db.prepare(`SELECT * FROM nexora_organization_discord_cards WHERE guild_id=? AND organization_id=? LIMIT 1`).get(String(guildId), asId(organizationId));
  if (!row) return null;
  return { guildId:String(row.guild_id), organizationId:Number(row.organization_id), channelId:String(row.channel_id), messageId:String(row.message_id), updatedAt:Number(row.updated_at)||0 };
}
function listDiscordCards(guildId) {
  return db.prepare(`SELECT * FROM nexora_organization_discord_cards WHERE guild_id=? ORDER BY organization_id`).all(String(guildId)).map(row => ({ guildId:String(row.guild_id), organizationId:Number(row.organization_id), channelId:String(row.channel_id), messageId:String(row.message_id), updatedAt:Number(row.updated_at)||0 }));
}
function setDiscordCard(guildId, organizationId, channelId, messageId) {
  db.prepare(`INSERT INTO nexora_organization_discord_cards(guild_id,organization_id,channel_id,message_id,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(guild_id,organization_id) DO UPDATE SET channel_id=excluded.channel_id,message_id=excluded.message_id,updated_at=excluded.updated_at`).run(String(guildId),asId(organizationId),String(channelId),String(messageId),Date.now());
  return getDiscordCard(guildId,organizationId);
}
function deleteDiscordCard(guildId, organizationId) {
  return db.prepare(`DELETE FROM nexora_organization_discord_cards WHERE guild_id=? AND organization_id=?`).run(String(guildId),asId(organizationId)).changes > 0;
}

function getOrganization(guildId, organizationId) { return hydrateOrganization(db.prepare(`SELECT * FROM nexora_organizations WHERE guild_id=? AND id=? LIMIT 1`).get(String(guildId),asId(organizationId))); }
function listOrganizations(guildId, { type = '', status = '', q = '', includeArchived = false } = {}) {
  const where=['guild_id=?']; const params=[String(guildId)];
  if (type && TYPES.includes(String(type))) { where.push('type=?'); params.push(String(type)); }
  if (status && STATUSES.includes(String(status))) { where.push('status=?'); params.push(String(status)); }
  if (!includeArchived) where.push(`status!='archived'`);
  const query=cleanText(q,100).toLowerCase(); if(query){where.push(`(LOWER(name) LIKE ? OR LOWER(COALESCE(tag,'')) LIKE ? OR LOWER(description) LIKE ?)`); const like=`%${query}%`;params.push(like,like,like);}
  return db.prepare(`SELECT * FROM nexora_organizations WHERE ${where.join(' AND ')} ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'recruiting' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END, name COLLATE NOCASE`).all(...params).map(hydrateOrganization);
}

function listOrganizationsForManager(guildId, userId, { includeArchived = false } = {}) {
  const where = ['guild_id=?', '(leader_id=? OR co_leader_id=?)'];
  const params = [String(guildId), String(userId), String(userId)];
  if (!includeArchived) where.push(`status!='archived'`);
  return db.prepare(`SELECT * FROM nexora_organizations WHERE ${where.join(' AND ')} ORDER BY name COLLATE NOCASE`).all(...params).map(hydrateOrganization);
}


function seedRoles(guildId, organizationId, actorId = null) {
  const now=Date.now();
  const insert=db.prepare(`INSERT OR IGNORE INTO nexora_organization_roles(guild_id,organization_id,name,level,color,permissions_json,is_leader,is_default,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`);
  const rows=[
    ['Líder',100,'#FEE75C',['manage_members','manage_missions','manage_media','manage_recruitment','manage_identity'],1,0],
    ['Vice-líder',90,'#F59E0B',['manage_members','manage_missions','manage_recruitment'],0,0],
    ['Membro',50,'#5865F2',[],0,1],
    ['Recruta',10,'#99AAB5',[],0,0]
  ];
  const tx=db.transaction(()=>{for(const [name,level,color,permissions,isLeader,isDefault] of rows) insert.run(String(guildId),asId(organizationId),name,level,color,jsonString(permissions,[]),isLeader,isDefault,now,now);}); tx();
  log({guildId,organizationId,actorId,action:'roles.seed'});
}

function defaultRole(guildId, organizationId) { return hydrateRole(db.prepare(`SELECT * FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? ORDER BY is_default DESC, level ASC LIMIT 1`).get(String(guildId),asId(organizationId))); }
function leaderRole(guildId, organizationId) { return hydrateRole(db.prepare(`SELECT * FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? ORDER BY is_leader DESC, level DESC LIMIT 1`).get(String(guildId),asId(organizationId))); }
function viceRole(guildId, organizationId) { return hydrateRole(db.prepare(`SELECT * FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? AND is_leader=0 AND is_default=0 ORDER BY level DESC LIMIT 1`).get(String(guildId),asId(organizationId))); }

function createOrganization(input) {
  const guildId=String(input.guildId||''); const name=cleanText(input.name,80); if(!guildId||!name) throw new Error('Informe um nome para a organização.');
  const type=normalizeEnum(input.type,TYPES,'group'); const tag=nullableText(input.tag,16); const now=Date.now();
  const existing=db.prepare(`SELECT id FROM nexora_organizations WHERE guild_id=? AND LOWER(name)=LOWER(?) LIMIT 1`).get(guildId,name); if(existing) throw new Error('Já existe uma organização com esse nome.');
  const settings=getSettings(guildId); const capacity=Math.max(0,Math.min(10000,Number.parseInt(input.capacity,10)||settings.defaultCapacity||0));
  const distinctLeadership = new Set([nullableText(input.leaderId,32), nullableText(input.coLeaderId,32)].filter(Boolean));
  if (capacity > 0 && distinctLeadership.size > capacity) throw new Error(`A capacidade precisa ser pelo menos ${distinctLeadership.size} para comportar líder e vice-líder.`);
  const values={
    description:cleanText(input.description,2200),lore:cleanText(input.lore,6000),leaderId:nullableText(input.leaderId,32),coLeaderId:nullableText(input.coLeaderId,32),advisorId:nullableText(input.advisorId,32),
    status:normalizeEnum(input.status,STATUSES,'active'),recruitmentStatus:normalizeEnum(input.recruitmentStatus,RECRUITMENT,'closed'),capacity,location:cleanText(input.location,240),color:normalizeHex(input.color),secondaryColor:normalizeHex(input.secondaryColor,'#8C84FF'),
    logoUrl:validUrl(input.logoUrl),bannerUrl:validUrl(input.bannerUrl),gifUrl:validUrl(input.gifUrl),thumbnailUrl:validUrl(input.thumbnailUrl),discordMemberRoleId:nullableText(input.discordMemberRoleId,32),discordLeaderRoleId:nullableText(input.discordLeaderRoleId,32),announcementChannelId:nullableText(input.announcementChannelId,32),visibility:normalizeEnum(input.visibility,VISIBILITY,settings.defaultVisibility),settingsJson:jsonString(input.settings||{},{}),createdBy:nullableText(input.createdBy,32)
  };
  const tx=db.transaction(()=>{
    const result=db.prepare(`INSERT INTO nexora_organizations(guild_id,type,name,tag,description,lore,leader_id,co_leader_id,advisor_id,status,recruitment_status,capacity,location,color,secondary_color,logo_url,banner_url,gif_url,thumbnail_url,discord_member_role_id,discord_leader_role_id,announcement_channel_id,visibility,settings_json,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(guildId,type,name,tag,values.description,values.lore,values.leaderId,values.coLeaderId,values.advisorId,values.status,values.recruitmentStatus,values.capacity,values.location,values.color,values.secondaryColor,values.logoUrl,values.bannerUrl,values.gifUrl,values.thumbnailUrl,values.discordMemberRoleId,values.discordLeaderRoleId,values.announcementChannelId,values.visibility,values.settingsJson,values.createdBy,now,now);
    const id=Number(result.lastInsertRowid); seedRoles(guildId,id,input.createdBy||null);
    if(values.leaderId){const role=leaderRole(guildId,id);db.prepare(`INSERT OR IGNORE INTO nexora_organization_members(guild_id,organization_id,user_id,organization_role_id,status,added_by,joined_at,updated_at) VALUES(?,?,?,?,?,?,?,?)`).run(guildId,id,values.leaderId,role?.id||null,'active',values.createdBy||values.leaderId,now,now);}
    if(values.coLeaderId && values.coLeaderId !== values.leaderId){const role=viceRole(guildId,id) || defaultRole(guildId,id);db.prepare(`INSERT OR IGNORE INTO nexora_organization_members(guild_id,organization_id,user_id,organization_role_id,status,added_by,joined_at,updated_at) VALUES(?,?,?,?,?,?,?,?)`).run(guildId,id,values.coLeaderId,role?.id||null,'active',values.createdBy||values.coLeaderId,now,now);}
    log({guildId,organizationId:id,actorId:input.createdBy,action:'organization.create',details:{name,type}}); return id;
  });
  return getOrganization(guildId,tx());
}

function updateOrganization(guildId, organizationId, patch = {}, actorId = null) {
  const current=getOrganization(guildId,organizationId); if(!current) return null;
  const next={
    type: patch.type===undefined?current.type:normalizeEnum(patch.type,TYPES,current.type), name:patch.name===undefined?current.name:cleanText(patch.name,80), tag:patch.tag===undefined?current.tag:nullableText(patch.tag,16),
    description:patch.description===undefined?current.description:cleanText(patch.description,2200), lore:patch.lore===undefined?current.lore:cleanText(patch.lore,6000),
    leader_id:patch.leaderId===undefined?current.leader_id:nullableText(patch.leaderId,32), co_leader_id:patch.coLeaderId===undefined?current.co_leader_id:nullableText(patch.coLeaderId,32), advisor_id:patch.advisorId===undefined?current.advisor_id:nullableText(patch.advisorId,32),
    status:patch.status===undefined?current.status:normalizeEnum(patch.status,STATUSES,current.status), recruitment_status:patch.recruitmentStatus===undefined?current.recruitment_status:normalizeEnum(patch.recruitmentStatus,RECRUITMENT,current.recruitment_status),
    capacity:patch.capacity===undefined?current.capacity:Math.max(0,Math.min(10000,Number.parseInt(patch.capacity,10)||0)), location:patch.location===undefined?current.location:cleanText(patch.location,240),
    color:patch.color===undefined?current.color:normalizeHex(patch.color,current.color), secondary_color:patch.secondaryColor===undefined?current.secondary_color:normalizeHex(patch.secondaryColor,current.secondary_color),
    logo_url:patch.logoUrl===undefined?current.logo_url:validUrl(patch.logoUrl), banner_url:patch.bannerUrl===undefined?current.banner_url:validUrl(patch.bannerUrl), gif_url:patch.gifUrl===undefined?current.gif_url:validUrl(patch.gifUrl), thumbnail_url:patch.thumbnailUrl===undefined?current.thumbnail_url:validUrl(patch.thumbnailUrl),
    discord_member_role_id:patch.discordMemberRoleId===undefined?current.discord_member_role_id:nullableText(patch.discordMemberRoleId,32), discord_leader_role_id:patch.discordLeaderRoleId===undefined?current.discord_leader_role_id:nullableText(patch.discordLeaderRoleId,32), announcement_channel_id:patch.announcementChannelId===undefined?current.announcement_channel_id:nullableText(patch.announcementChannelId,32),
    visibility:patch.visibility===undefined?current.visibility:normalizeEnum(patch.visibility,VISIBILITY,current.visibility), settings_json:patch.settings===undefined?current.settings_json:jsonString(patch.settings,{})
  };
  if(!next.name) throw new Error('O nome não pode ficar vazio.');
  if(next.leader_id && next.co_leader_id && String(next.leader_id)===String(next.co_leader_id)) throw new Error('Líder e vice-líder precisam ser pessoas diferentes.');
  if(['archived','suspended'].includes(next.status)) next.recruitment_status='closed';
  const duplicate=db.prepare(`SELECT id FROM nexora_organizations WHERE guild_id=? AND LOWER(name)=LOWER(?) AND id<>? LIMIT 1`).get(String(guildId),next.name,asId(organizationId)); if(duplicate) throw new Error('Já existe outra organização com esse nome.');
  const currentActive=activeMemberCount(guildId,organizationId);
  const leadershipIds=new Set([next.leader_id,next.co_leader_id].filter(Boolean).map(String));
  let projectedActive=currentActive;
  for(const uid of leadershipIds){const member=getMember(guildId,organizationId,uid);if(!member||member.status!=='active')projectedActive+=1;}
  assertCapacity({...current,capacity:next.capacity},projectedActive,`A capacidade ${next.capacity} é menor que os ${projectedActive} membro(s) que ficarão ativos.`);
  const now=Date.now();
  const tx=db.transaction(()=>{
    db.prepare(`UPDATE nexora_organizations SET type=?,name=?,tag=?,description=?,lore=?,leader_id=?,co_leader_id=?,advisor_id=?,status=?,recruitment_status=?,capacity=?,location=?,color=?,secondary_color=?,logo_url=?,banner_url=?,gif_url=?,thumbnail_url=?,discord_member_role_id=?,discord_leader_role_id=?,announcement_channel_id=?,visibility=?,settings_json=?,updated_at=?,archived_at=? WHERE guild_id=? AND id=?`).run(next.type,next.name,next.tag,next.description,next.lore,next.leader_id,next.co_leader_id,next.advisor_id,next.status,next.recruitment_status,next.capacity,next.location,next.color,next.secondary_color,next.logo_url,next.banner_url,next.gif_url,next.thumbnail_url,next.discord_member_role_id,next.discord_leader_role_id,next.announcement_channel_id,next.visibility,next.settings_json,now,next.status==='archived'?(current.archived_at||now):null,String(guildId),asId(organizationId));
    const leadRole=leaderRole(guildId,organizationId); const fallback=defaultRole(guildId,organizationId); const vice=viceRole(guildId,organizationId)||fallback;
    if(current.leader_id && current.leader_id !== next.leader_id){const replacementRole=(next.co_leader_id===current.leader_id?vice:fallback);db.prepare(`UPDATE nexora_organization_members SET organization_role_id=?,status='active',updated_at=? WHERE guild_id=? AND organization_id=? AND user_id=?`).run(replacementRole?.id||null,now,String(guildId),asId(organizationId),current.leader_id);}
    if(current.co_leader_id && current.co_leader_id !== next.co_leader_id && current.co_leader_id !== next.leader_id){db.prepare(`UPDATE nexora_organization_members SET organization_role_id=?,updated_at=? WHERE guild_id=? AND organization_id=? AND user_id=?`).run(fallback?.id||null,now,String(guildId),asId(organizationId),current.co_leader_id);}
    if(next.leader_id){db.prepare(`INSERT INTO nexora_organization_members(guild_id,organization_id,user_id,organization_role_id,status,added_by,joined_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(guild_id,organization_id,user_id) DO UPDATE SET organization_role_id=excluded.organization_role_id,status='active',updated_at=excluded.updated_at`).run(String(guildId),asId(organizationId),next.leader_id,leadRole?.id||null,'active',actorId||next.leader_id,current.created_at||now,now);}
    if(next.co_leader_id && next.co_leader_id !== next.leader_id){db.prepare(`INSERT INTO nexora_organization_members(guild_id,organization_id,user_id,organization_role_id,status,added_by,joined_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(guild_id,organization_id,user_id) DO UPDATE SET organization_role_id=excluded.organization_role_id,status='active',updated_at=excluded.updated_at`).run(String(guildId),asId(organizationId),next.co_leader_id,vice?.id||null,'active',actorId||next.co_leader_id,current.created_at||now,now);}
    log({guildId,organizationId,actorId,action:'organization.update',details:{before:{name:current.name,type:current.type,status:current.status,leaderId:current.leader_id,coLeaderId:current.co_leader_id},after:{name:next.name,type:next.type,status:next.status,leaderId:next.leader_id,coLeaderId:next.co_leader_id}}});
  }); tx(); return getOrganization(guildId,organizationId);
}
function archiveOrganization(guildId, organizationId, actorId = null) { return updateOrganization(guildId,organizationId,{status:'archived'},actorId); }

function listRoles(guildId, organizationId) { return db.prepare(`SELECT * FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? ORDER BY level DESC,name COLLATE NOCASE`).all(String(guildId),asId(organizationId)).map(hydrateRole); }
function upsertRole({guildId,organizationId,roleId=null,name,level=50,color='#5865F2',permissions=[],isLeader=false,isDefault=false,actorId=null}) {
  if(!getOrganization(guildId,organizationId)) throw new Error('Organização não encontrada.');
  const now=Date.now(); const cleanName=cleanText(name,50); if(!cleanName) throw new Error('Informe o nome do cargo interno.');
  let id=asId(roleId); let current=null;
  if(id){
    current=hydrateRole(db.prepare(`SELECT * FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? AND id=?`).get(String(guildId),asId(organizationId),id));
    if(!current) throw new Error('Cargo interno não encontrado.');
  }
  // Líder e cargo padrão são invariantes do sistema: a API não pode criar um segundo cargo especial
  // nem remover essas flags por uma edição acidental/maliciosa.
  const finalLeader=current?.is_leader===true;
  const finalDefault=current?.is_default===true;
  if(!current && (isLeader || isDefault)) throw new Error('Cargos especiais são gerenciados automaticamente pelo Nexora.');
  const duplicate=db.prepare(`SELECT id FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? AND LOWER(name)=LOWER(?) AND id<>? LIMIT 1`).get(String(guildId),asId(organizationId),cleanName,id||0);
  if(duplicate) throw new Error('Já existe um cargo interno com esse nome.');
  const roleLevel=Math.max(0,Math.min(100,Number(level)||0));
  const rolePermissions=jsonString(Array.isArray(permissions)?permissions:[],[]);
  if(id){
    db.prepare(`UPDATE nexora_organization_roles SET name=?,level=?,color=?,permissions_json=?,is_leader=?,is_default=?,updated_at=? WHERE guild_id=? AND organization_id=? AND id=?`).run(cleanName,roleLevel,normalizeHex(color),rolePermissions,finalLeader?1:0,finalDefault?1:0,now,String(guildId),asId(organizationId),id);
  } else {
    const r=db.prepare(`INSERT INTO nexora_organization_roles(guild_id,organization_id,name,level,color,permissions_json,is_leader,is_default,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).run(String(guildId),asId(organizationId),cleanName,roleLevel,normalizeHex(color),rolePermissions,0,0,now,now);id=Number(r.lastInsertRowid);
  }
  log({guildId,organizationId,actorId,action:'role.upsert',details:{roleId:id,name:cleanName}});
  return hydrateRole(db.prepare(`SELECT * FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? AND id=?`).get(String(guildId),asId(organizationId),id));
}
function deleteRole(guildId, organizationId, roleId, actorId=null) { const id=asId(roleId); const role=hydrateRole(db.prepare(`SELECT * FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? AND id=?`).get(String(guildId),asId(organizationId),id)); if(!role)return false; if(role.is_leader||role.is_default) throw new Error('Os cargos internos Líder e Membro padrão não podem ser excluídos.'); const fallback=defaultRole(guildId,organizationId); const tx=db.transaction(()=>{db.prepare(`UPDATE nexora_organization_members SET organization_role_id=? WHERE guild_id=? AND organization_id=? AND organization_role_id=?`).run(fallback?.id||null,String(guildId),asId(organizationId),id);db.prepare(`DELETE FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? AND id=?`).run(String(guildId),asId(organizationId),id);log({guildId,organizationId,actorId,action:'role.delete',details:{roleId:id,name:role.name}});});tx();return true; }

function listMembers(guildId, organizationId) { return db.prepare(`SELECT m.*,r.name AS role_name,r.level AS role_level,r.color AS role_color FROM nexora_organization_members m LEFT JOIN nexora_organization_roles r ON r.id=m.organization_role_id WHERE m.guild_id=? AND m.organization_id=? ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'away' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END, COALESCE(r.level,0) DESC,m.joined_at ASC`).all(String(guildId),asId(organizationId)).map(hydrateMember); }
function getMember(guildId, organizationId, userId) { return hydrateMember(db.prepare(`SELECT m.*,r.name AS role_name,r.level AS role_level,r.color AS role_color FROM nexora_organization_members m LEFT JOIN nexora_organization_roles r ON r.id=m.organization_role_id WHERE m.guild_id=? AND m.organization_id=? AND m.user_id=? LIMIT 1`).get(String(guildId),asId(organizationId),String(userId))); }
function upsertMember({guildId,organizationId,userId,characterName='',roleId=null,status='active',points=0,notes='',actorId=null}) {
  const org=getOrganization(guildId,organizationId); if(!org) throw new Error('Organização não encontrada.');
  const uid=cleanText(userId,32); if(!/^\d{16,22}$/.test(uid)) throw new Error('Membro do Discord inválido.');
  const finalStatus=normalizeEnum(status,MEMBER_STATUSES,'active');
  const existing=getMember(guildId,organizationId,uid);
  if(finalStatus==='active' && (!existing || existing.status!=='active') && Number(org.capacity)>0){
    const active=activeMemberCount(guildId,organizationId);
    if(active>=Number(org.capacity)) throw new Error(`A organização atingiu o limite de ${Number(org.capacity)} membro(s).`);
  }
  const finalRole=roleId?asId(roleId):defaultRole(guildId,organizationId)?.id||null;
  if(finalRole&&!db.prepare(`SELECT 1 FROM nexora_organization_roles WHERE guild_id=? AND organization_id=? AND id=?`).get(String(guildId),asId(organizationId),finalRole)) throw new Error('Cargo interno inválido.');
  const now=Date.now();
  db.prepare(`INSERT INTO nexora_organization_members(guild_id,organization_id,user_id,character_name,organization_role_id,status,points,notes,added_by,joined_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(guild_id,organization_id,user_id) DO UPDATE SET character_name=excluded.character_name,organization_role_id=excluded.organization_role_id,status=excluded.status,points=excluded.points,notes=excluded.notes,updated_at=excluded.updated_at`).run(String(guildId),asId(organizationId),uid,cleanText(characterName,100),finalRole,finalStatus,Math.max(-999999,Math.min(999999,Number.parseInt(points,10)||0)),cleanText(notes,1200),actorId?String(actorId):null,existing?.joined_at||now,now);
  log({guildId,organizationId,actorId,action:'member.upsert',targetUserId:uid,details:{roleId:finalRole,status:finalStatus}});
  return getMember(guildId,organizationId,uid);
}

function removeMember(guildId, organizationId, userId, actorId=null) {
  const org=getOrganization(guildId,organizationId); if(!org)return false; const uid=String(userId);
  if(org.leader_id===uid) throw new Error('Transfira a liderança antes de remover o líder.');
  const tx=db.transaction(()=>{
    db.prepare(`DELETE FROM nexora_organization_mission_members WHERE guild_id=? AND organization_id=? AND user_id=?`).run(String(guildId),asId(organizationId),uid);
    if (org.co_leader_id===uid || org.advisor_id===uid) {
      db.prepare(`UPDATE nexora_organizations SET co_leader_id=CASE WHEN co_leader_id=? THEN NULL ELSE co_leader_id END, advisor_id=CASE WHEN advisor_id=? THEN NULL ELSE advisor_id END, updated_at=? WHERE guild_id=? AND id=?`).run(uid,uid,Date.now(),String(guildId),asId(organizationId));
    }
    const r=db.prepare(`DELETE FROM nexora_organization_members WHERE guild_id=? AND organization_id=? AND user_id=?`).run(String(guildId),asId(organizationId),uid);
    if(r.changes)log({guildId,organizationId,actorId,action:'member.remove',targetUserId:uid});
    return r.changes>0;
  });
  return tx();
}

function listMissions(guildId, organizationId) { return db.prepare(`SELECT * FROM nexora_organization_missions WHERE guild_id=? AND organization_id=? ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END, created_at DESC`).all(String(guildId),asId(organizationId)).map(hydrateMission); }
function getMission(guildId, organizationId, missionId) { return hydrateMission(db.prepare(`SELECT * FROM nexora_organization_missions WHERE guild_id=? AND organization_id=? AND id=?`).get(String(guildId),asId(organizationId),asId(missionId))); }
function createMission({guildId,organizationId,title,description='',missionType='special',difficulty='normal',reward='',bannerUrl=null,status='active',progressTarget=1,startsAt=null,deadlineAt=null,repeatRule='none',actorId=null}) { if(!getOrganization(guildId,organizationId))throw new Error('Organização não encontrada.');const cleanTitle=cleanText(title,120);if(!cleanTitle)throw new Error('Informe o título da missão.');const now=Date.now();const r=db.prepare(`INSERT INTO nexora_organization_missions(guild_id,organization_id,title,description,mission_type,difficulty,reward,banner_url,status,progress_current,progress_target,starts_at,deadline_at,repeat_rule,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?)`).run(String(guildId),asId(organizationId),cleanTitle,cleanText(description,3000),normalizeEnum(missionType,MISSION_TYPES,'special'),normalizeEnum(difficulty,DIFFICULTIES,'normal'),cleanText(reward,500),validUrl(bannerUrl),normalizeEnum(status,MISSION_STATUSES,'active'),Math.max(1,Math.min(100000,Number.parseInt(progressTarget,10)||1)),startsAt?Number(startsAt):null,deadlineAt?Number(deadlineAt):null,normalizeEnum(repeatRule,REPEAT_RULES,'none'),actorId?String(actorId):null,now,now);const id=Number(r.lastInsertRowid);log({guildId,organizationId,actorId,action:'mission.create',details:{missionId:id,title:cleanTitle}});return getMission(guildId,organizationId,id); }
function updateMission(guildId, organizationId, missionId, patch={}, actorId=null) { const cur=getMission(guildId,organizationId,missionId);if(!cur)return null;const title=patch.title===undefined?cur.title:cleanText(patch.title,120);if(!title)throw new Error('O título não pode ficar vazio.');const status=patch.status===undefined?cur.status:normalizeEnum(patch.status,MISSION_STATUSES,cur.status);const target=patch.progressTarget===undefined?cur.progress_target:Math.max(1,Math.min(100000,Number.parseInt(patch.progressTarget,10)||1));const current=Math.max(0,Math.min(target,patch.progressCurrent===undefined?cur.progress_current:Number.parseInt(patch.progressCurrent,10)||0));const now=Date.now();db.prepare(`UPDATE nexora_organization_missions SET title=?,description=?,mission_type=?,difficulty=?,reward=?,banner_url=?,status=?,progress_current=?,progress_target=?,starts_at=?,deadline_at=?,repeat_rule=?,updated_at=?,completed_at=? WHERE guild_id=? AND organization_id=? AND id=?`).run(title,patch.description===undefined?cur.description:cleanText(patch.description,3000),patch.missionType===undefined?cur.mission_type:normalizeEnum(patch.missionType,MISSION_TYPES,cur.mission_type),patch.difficulty===undefined?cur.difficulty:normalizeEnum(patch.difficulty,DIFFICULTIES,cur.difficulty),patch.reward===undefined?cur.reward:cleanText(patch.reward,500),patch.bannerUrl===undefined?cur.banner_url:validUrl(patch.bannerUrl),status,current,target,patch.startsAt===undefined?cur.starts_at:(patch.startsAt?Number(patch.startsAt):null),patch.deadlineAt===undefined?cur.deadline_at:(patch.deadlineAt?Number(patch.deadlineAt):null),patch.repeatRule===undefined?cur.repeat_rule:normalizeEnum(patch.repeatRule,REPEAT_RULES,cur.repeat_rule),now,status==='completed'?(cur.completed_at||now):null,String(guildId),asId(organizationId),asId(missionId));log({guildId,organizationId,actorId,action:'mission.update',details:{missionId:asId(missionId),status,current,target}});return getMission(guildId,organizationId,missionId); }
function deleteMission(guildId,organizationId,missionId,actorId=null){const m=getMission(guildId,organizationId,missionId);if(!m)return false;const tx=db.transaction(()=>{db.prepare(`DELETE FROM nexora_organization_mission_members WHERE guild_id=? AND mission_id=?`).run(String(guildId),asId(missionId));db.prepare(`DELETE FROM nexora_organization_missions WHERE guild_id=? AND organization_id=? AND id=?`).run(String(guildId),asId(organizationId),asId(missionId));log({guildId,organizationId,actorId,action:'mission.delete',details:{missionId:m.id,title:m.title}});});tx();return true;}
function listMissionParticipants(guildId,missionId){return db.prepare(`SELECT user_id,joined_at FROM nexora_organization_mission_members WHERE guild_id=? AND mission_id=? ORDER BY joined_at`).all(String(guildId),asId(missionId)).map(x=>({...x,joined_at:Number(x.joined_at)||0}));}
function setMissionParticipant(guildId,organizationId,missionId,userId,enabled=true,actorId=null){
  const m=getMission(guildId,organizationId,missionId);if(!m)throw new Error('Missão não encontrada.');
  const uid=cleanText(userId,32);if(!/^\d{16,22}$/.test(uid))throw new Error('Participante do Discord inválido.');
  if(enabled){
    const member=getMember(guildId,organizationId,uid);
    if(!member||member.status!=='active')throw new Error('Apenas membros ativos da organização podem participar de missões.');
    db.prepare(`INSERT OR IGNORE INTO nexora_organization_mission_members(guild_id,organization_id,mission_id,user_id,joined_at) VALUES(?,?,?,?,?)`).run(String(guildId),asId(organizationId),asId(missionId),uid,Date.now());
  }else db.prepare(`DELETE FROM nexora_organization_mission_members WHERE guild_id=? AND organization_id=? AND mission_id=? AND user_id=?`).run(String(guildId),asId(organizationId),asId(missionId),uid);
  log({guildId,organizationId,actorId,action:enabled?'mission.participant.add':'mission.participant.remove',targetUserId:uid,details:{missionId:asId(missionId)}});
  return listMissionParticipants(guildId,missionId);
}

function listMedia(guildId,organizationId){return db.prepare(`SELECT * FROM nexora_organization_media WHERE guild_id=? AND organization_id=? ORDER BY position,id`).all(String(guildId),asId(organizationId)).map(hydrateMedia);}
function addMedia({guildId,organizationId,mediaType='image',label='',url,position=0,actorId=null}){if(!getOrganization(guildId,organizationId))throw new Error('Organização não encontrada.');const cleanUrl=validUrl(url);if(!cleanUrl)throw new Error('Informe uma URL HTTP/HTTPS válida.');const r=db.prepare(`INSERT INTO nexora_organization_media(guild_id,organization_id,media_type,label,url,position,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)`).run(String(guildId),asId(organizationId),normalizeEnum(mediaType,MEDIA_TYPES,'image'),cleanText(label,120),cleanUrl,Math.max(0,Number.parseInt(position,10)||0),actorId?String(actorId):null,Date.now());log({guildId,organizationId,actorId,action:'media.add',details:{mediaId:Number(r.lastInsertRowid),mediaType}});return hydrateMedia(db.prepare(`SELECT * FROM nexora_organization_media WHERE id=?`).get(Number(r.lastInsertRowid)));}
function deleteMedia(guildId,organizationId,mediaId,actorId=null){const row=hydrateMedia(db.prepare(`SELECT * FROM nexora_organization_media WHERE guild_id=? AND organization_id=? AND id=?`).get(String(guildId),asId(organizationId),asId(mediaId)));if(!row)return false;db.prepare(`DELETE FROM nexora_organization_media WHERE guild_id=? AND organization_id=? AND id=?`).run(String(guildId),asId(organizationId),asId(mediaId));log({guildId,organizationId,actorId,action:'media.delete',details:{mediaId:row.id}});return true;}

function listApplications(guildId,organizationId,{status=''}={}){const params=[String(guildId),asId(organizationId)];let sql=`SELECT * FROM nexora_organization_applications WHERE guild_id=? AND organization_id=?`;if(status&&APPLICATION_STATUSES.includes(status)){sql+=' AND status=?';params.push(status);}sql+=' ORDER BY created_at DESC';return db.prepare(sql).all(...params).map(hydrateApplication);}
function createApplication({guildId,organizationId,userId,characterName='',message='',answers={},actorId=null}){
  const org=getOrganization(guildId,organizationId);if(!org)throw new Error('Organização não encontrada.');
  const settings=getSettings(guildId);
  if(!['active','recruiting'].includes(org.status))throw new Error('Esta organização não está disponível para recrutamento.');
  if(!settings.allowApplications||!['open','approval'].includes(org.recruitment_status))throw new Error(org.recruitment_status==='invite'?'Esta organização aceita apenas convites.':'O recrutamento desta organização está fechado.');
  const uid=cleanText(userId,32);if(!/^\d{16,22}$/.test(uid))throw new Error('Usuário inválido.');
  if(getMember(guildId,organizationId,uid)?.status==='active')throw new Error('Este usuário já é membro ativo da organização.');
  const pending=db.prepare(`SELECT id FROM nexora_organization_applications WHERE guild_id=? AND organization_id=? AND user_id=? AND status IN ('pending','review') LIMIT 1`).get(String(guildId),asId(organizationId),uid);if(pending)throw new Error('Já existe uma candidatura pendente deste usuário.');
  const now=Date.now();const r=db.prepare(`INSERT INTO nexora_organization_applications(guild_id,organization_id,user_id,character_name,message,answers_json,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'pending',?,?)`).run(String(guildId),asId(organizationId),uid,cleanText(characterName,100),cleanText(message,2500),jsonString(answers,{}),now,now);
  const id=Number(r.lastInsertRowid);log({guildId,organizationId,actorId:actorId||uid,action:'application.create',targetUserId:uid,details:{applicationId:id}});return hydrateApplication(db.prepare(`SELECT * FROM nexora_organization_applications WHERE id=?`).get(id));
}
function reviewApplication(guildId,organizationId,applicationId,{status,reviewNote='',reviewedBy=null,roleId=null}={}){
  const app=hydrateApplication(db.prepare(`SELECT * FROM nexora_organization_applications WHERE guild_id=? AND organization_id=? AND id=?`).get(String(guildId),asId(organizationId),asId(applicationId)));if(!app)return null;
  if(!['pending','review'].includes(app.status))throw new Error('Esta candidatura já foi finalizada e não pode ser revisada novamente.');
  const finalStatus=normalizeEnum(status,APPLICATION_STATUSES,'review');if(finalStatus==='pending')throw new Error('Use Em análise, Aprovado ou Recusado.');
  const now=Date.now();const tx=db.transaction(()=>{
    if(finalStatus==='approved')upsertMember({guildId,organizationId,userId:app.user_id,characterName:app.character_name,roleId,status:'active',actorId:reviewedBy});
    db.prepare(`UPDATE nexora_organization_applications SET status=?,reviewed_by=?,review_note=?,updated_at=?,reviewed_at=? WHERE id=?`).run(finalStatus,reviewedBy?String(reviewedBy):null,cleanText(reviewNote,1200),now,['approved','rejected'].includes(finalStatus)?now:null,app.id);
    log({guildId,organizationId,actorId:reviewedBy,action:`application.${finalStatus}`,targetUserId:app.user_id,details:{applicationId:app.id}});
  });tx();return hydrateApplication(db.prepare(`SELECT * FROM nexora_organization_applications WHERE id=?`).get(app.id));
}

function listLogs(guildId,organizationId,limit=80){return db.prepare(`SELECT * FROM nexora_organization_logs WHERE guild_id=? AND organization_id=? ORDER BY created_at DESC LIMIT ?`).all(String(guildId),asId(organizationId),Math.max(1,Math.min(250,Number(limit)||80))).map(hydrateLog);}

function stats(guildId){const total=Number(db.prepare(`SELECT COUNT(*) n FROM nexora_organizations WHERE guild_id=? AND status!='archived'`).get(String(guildId))?.n||0);const recruiting=Number(db.prepare(`SELECT COUNT(*) n FROM nexora_organizations WHERE guild_id=? AND status!='archived' AND recruitment_status!='closed'`).get(String(guildId))?.n||0);const members=Number(db.prepare(`SELECT COUNT(*) n FROM nexora_organization_members WHERE guild_id=? AND status='active'`).get(String(guildId))?.n||0);const activeMissions=Number(db.prepare(`SELECT COUNT(*) n FROM nexora_organization_missions WHERE guild_id=? AND status='active'`).get(String(guildId))?.n||0);const pendingApplications=Number(db.prepare(`SELECT COUNT(*) n FROM nexora_organization_applications WHERE guild_id=? AND status IN ('pending','review')`).get(String(guildId))?.n||0);return{total,recruiting,members,activeMissions,pendingApplications};}

function detail(guildId,organizationId){const organization=getOrganization(guildId,organizationId);if(!organization)return null;const roles=listRoles(guildId,organizationId);const members=listMembers(guildId,organizationId);const missions=listMissions(guildId,organizationId).map(m=>({...m,participants:listMissionParticipants(guildId,m.id)}));const media=listMedia(guildId,organizationId);const applications=listApplications(guildId,organizationId);const logs=listLogs(guildId,organizationId,100);return{organization,roles,members,missions,media,applications,logs,stats:{members:members.filter(m=>m.status==='active').length,missionsActive:missions.filter(m=>m.status==='active').length,missionsCompleted:missions.filter(m=>m.status==='completed').length,pendingApplications:applications.filter(a=>['pending','review'].includes(a.status)).length}};}

function legacyPreview(guildId) {
  const result = { gangs: 0, clubs: 0, alreadyImported: 0 };
  if (tableExists('gangs')) {
    result.gangs = Number(db.prepare(`SELECT COUNT(*) n FROM gangs WHERE guild_id=?`).get(String(guildId))?.n || 0);
  }
  if (tableExists('rp_clubs')) {
    result.clubs = Number(db.prepare(`SELECT COUNT(*) n FROM rp_clubs WHERE guild_id=?`).get(String(guildId))?.n || 0);
  }
  result.alreadyImported = Number(db.prepare(`SELECT COUNT(*) n FROM nexora_organizations WHERE guild_id=? AND legacy_source IS NOT NULL`).get(String(guildId))?.n || 0);
  return result;
}

function importLegacy(guildId, actorId = null) {
  const gid = String(guildId);
  const imported = [];
  const now = Date.now();

  const insertLegacy = db.prepare(`
    INSERT INTO nexora_organizations(
      guild_id,type,name,tag,description,lore,leader_id,co_leader_id,advisor_id,
      status,recruitment_status,capacity,location,color,secondary_color,
      logo_url,banner_url,gif_url,thumbnail_url,discord_member_role_id,
      discord_leader_role_id,announcement_channel_id,visibility,settings_json,
      legacy_source,legacy_id,created_by,created_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);

  const tx = db.transaction(() => {
    if (tableExists('gangs')) {
      const rows = db.prepare(`SELECT * FROM gangs WHERE guild_id=?`).all(gid);
      for (const row of rows) {
        const legacyId = String(row.id);
        if (db.prepare(`SELECT id FROM nexora_organizations WHERE guild_id=? AND legacy_source='gangs' AND legacy_id=?`).get(gid, legacyId)) continue;
        const name = cleanText(row.name || `Gangue ${row.id}`, 80);
        if (db.prepare(`SELECT id FROM nexora_organizations WHERE guild_id=? AND LOWER(name)=LOWER(?)`).get(gid, name)) continue;
        const color = `#${(Number(row.color) || 5793266).toString(16).padStart(6, '0').slice(-6)}`.toUpperCase();
        const result = insertLegacy.run(
          gid,'gang',name,nullableText(row.tag,16),cleanText(row.description,2200),'',nullableText(row.leader_id,32),null,null,
          'active','closed',Math.max(0,Number(row.capacity)||0),cleanText(row.location,240),color,'#8C84FF',
          validUrl(row.image_url),null,null,null,null,null,null,'public','{}','gangs',legacyId,
          actorId ? String(actorId) : null,Number(row.created_at)||now,now
        );
        const organizationId = Number(result.lastInsertRowid);
        seedRoles(gid, organizationId, actorId);
        if (row.leader_id) {
          upsertMember({ guildId:gid, organizationId, userId:String(row.leader_id), roleId:leaderRole(gid,organizationId)?.id, actorId });
        }
        if (tableExists('gang_members')) {
          const members = db.prepare(`SELECT * FROM gang_members WHERE guild_id=? AND gang_id=?`).all(gid, Number(row.id));
          for (const member of members) {
            if (!member?.user_id) continue;
            try { upsertMember({ guildId:gid, organizationId, userId:String(member.user_id), actorId }); } catch {}
          }
        }
        imported.push({ source:'gangs', legacyId, organizationId });
      }
    }

    if (tableExists('rp_clubs')) {
      const rows = db.prepare(`SELECT * FROM rp_clubs WHERE guild_id=?`).all(gid);
      for (const row of rows) {
        const legacyId = String(row.id);
        if (db.prepare(`SELECT id FROM nexora_organizations WHERE guild_id=? AND legacy_source='rp_clubs' AND legacy_id=?`).get(gid, legacyId)) continue;
        const name = cleanText(row.name || `Clube ${row.id}`, 80);
        if (db.prepare(`SELECT id FROM nexora_organizations WHERE guild_id=? AND LOWER(name)=LOWER(?)`).get(gid, name)) continue;
        const result = insertLegacy.run(
          gid,'club',name,nullableText(row.slug || row.emoji,16),cleanText(row.description,2200),'',nullableText(row.leader_id,32),null,null,
          'active','closed',Math.max(0,Number(row.capacity)||0),cleanText(row.location,240),'#5865F2','#8C84FF',
          validUrl(row.image_url),null,null,null,nullableText(row.role_id,32),null,nullableText(row.text_channel_id,32),'public','{}','rp_clubs',legacyId,
          actorId ? String(actorId) : null,Number(row.created_at)||now,now
        );
        const organizationId = Number(result.lastInsertRowid);
        seedRoles(gid, organizationId, actorId);
        if (row.leader_id) {
          upsertMember({ guildId:gid, organizationId, userId:String(row.leader_id), roleId:leaderRole(gid,organizationId)?.id, actorId });
        }
        imported.push({ source:'rp_clubs', legacyId, organizationId });
      }
    }

    log({ guildId:gid, actorId, action:'legacy.import', details:{ count:imported.length } });
  });

  tx();
  return { imported, count: imported.length, preview: legacyPreview(gid) };
}

module.exports = {
  TYPES, STATUSES, RECRUITMENT, VISIBILITY, MEMBER_STATUSES, MISSION_STATUSES,
  MISSION_TYPES, DIFFICULTIES, REPEAT_RULES, MEDIA_TYPES, APPLICATION_STATUSES,
  RELATION_TYPES, getSettings, setSettings, getDiscordPanel, setDiscordPanel, recordDiscordPanelSync, getDiscordCard, listDiscordCards, setDiscordCard, deleteDiscordCard, getOrganization, listOrganizations, listOrganizationsForManager,
  createOrganization, updateOrganization, archiveOrganization, listRoles,
  upsertRole, deleteRole, listMembers, getMember, upsertMember, removeMember,
  listMissions, getMission, createMission, updateMission, deleteMission,
  listMissionParticipants, setMissionParticipant, listMedia, addMedia, deleteMedia,
  listApplications, createApplication, reviewApplication, listLogs, stats, detail,
  legacyPreview, importLegacy, log
};
