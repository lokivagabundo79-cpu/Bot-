const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode=WAL');
db.pragma('busy_timeout=5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_wrapped_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  period TEXT NOT NULL DEFAULT 'weekly',
  channel_id TEXT,
  auto_publish INTEGER NOT NULL DEFAULT 0,
  schedule_weekday INTEGER NOT NULL DEFAULT 0,
  schedule_hour INTEGER NOT NULL DEFAULT 21,
  schedule_month_day INTEGER NOT NULL DEFAULT 1,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  ignored_roles_json TEXT NOT NULL DEFAULT '[]',
  categories_json TEXT NOT NULL DEFAULT '{}',
  last_auto_key TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_wrapped_member_daily (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  message_count INTEGER NOT NULL DEFAULT 0,
  voice_seconds INTEGER NOT NULL DEFAULT 0,
  reactions_received INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, day_key)
);
CREATE INDEX IF NOT EXISTS idx_wrapped_member_daily_period
ON nexora_wrapped_member_daily(guild_id, day_key);

CREATE TABLE IF NOT EXISTS nexora_wrapped_channel_daily (
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  message_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, channel_id, day_key)
);
CREATE INDEX IF NOT EXISTS idx_wrapped_channel_daily_period
ON nexora_wrapped_channel_daily(guild_id, day_key);

CREATE TABLE IF NOT EXISTS nexora_wrapped_reaction_daily (
  guild_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  channel_id TEXT,
  author_id TEXT,
  content TEXT NOT NULL DEFAULT '',
  message_url TEXT NOT NULL DEFAULT '',
  reaction_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, message_id, day_key)
);
CREATE INDEX IF NOT EXISTS idx_wrapped_reaction_daily_period
ON nexora_wrapped_reaction_daily(guild_id, day_key, reaction_count DESC);

CREATE TABLE IF NOT EXISTS nexora_wrapped_growth_daily (
  guild_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  joins INTEGER NOT NULL DEFAULT 0,
  leaves INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, day_key)
);

CREATE TABLE IF NOT EXISTS nexora_wrapped_voice_sessions (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  channel_id TEXT,
  joined_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS nexora_wrapped_publications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  trigger_type TEXT NOT NULL DEFAULT 'manual',
  channel_id TEXT,
  message_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  published_by TEXT,
  published_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wrapped_publications_guild
ON nexora_wrapped_publications(guild_id, published_at DESC);
`);

const DEFAULT_CATEGORIES = Object.freeze({
  mostActive: true,
  voice: true,
  messages: true,
  missing: true,
  reactions: true,
  channel: true,
  growth: true,
  top5: true
});

function parseJson(value, fallback) {
  try {
    const parsed = JSON.parse(value || '');
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function cleanIds(value, limit = 100) {
  return [...new Set((Array.isArray(value) ? value : []).map(String).filter(id => /^\d{16,22}$/.test(id)))].slice(0, limit);
}

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function settings(guildId) {
  const row = db.prepare('SELECT * FROM nexora_wrapped_settings WHERE guild_id=?').get(String(guildId));
  const categories = { ...DEFAULT_CATEGORIES, ...parseJson(row?.categories_json, {}) };
  return {
    enabled: row ? Boolean(row.enabled) : true,
    period: row && row.period === 'monthly' ? 'monthly' : 'weekly',
    channelId: row?.channel_id || '',
    autoPublish: row ? Boolean(row.auto_publish) : false,
    scheduleWeekday: clampInt(row?.schedule_weekday, 0, 6, 0),
    scheduleHour: clampInt(row?.schedule_hour, 0, 23, 21),
    scheduleMonthDay: clampInt(row?.schedule_month_day, 1, 28, 1),
    timezone: String(row?.timezone || 'America/Sao_Paulo'),
    ignoredRoleIds: cleanIds(parseJson(row?.ignored_roles_json, [])),
    categories,
    lastAutoKey: row?.last_auto_key || ''
  };
}

function updateSettings(guildId, patch = {}) {
  const current = settings(guildId);
  const categories = { ...current.categories };
  if (patch.categories && typeof patch.categories === 'object') {
    for (const key of Object.keys(DEFAULT_CATEGORIES)) {
      if (Object.prototype.hasOwnProperty.call(patch.categories, key)) categories[key] = Boolean(patch.categories[key]);
    }
  }
  const next = {
    enabled: patch.enabled === undefined ? current.enabled : Boolean(patch.enabled),
    period: patch.period === 'monthly' ? 'monthly' : patch.period === 'weekly' ? 'weekly' : current.period,
    channelId: /^\d{16,22}$/.test(String(patch.channelId || '')) ? String(patch.channelId) : (patch.channelId === '' ? '' : current.channelId),
    autoPublish: patch.autoPublish === undefined ? current.autoPublish : Boolean(patch.autoPublish),
    scheduleWeekday: clampInt(patch.scheduleWeekday, 0, 6, current.scheduleWeekday),
    scheduleHour: clampInt(patch.scheduleHour, 0, 23, current.scheduleHour),
    scheduleMonthDay: clampInt(patch.scheduleMonthDay, 1, 28, current.scheduleMonthDay),
    timezone: String(patch.timezone || current.timezone || 'America/Sao_Paulo').slice(0, 64),
    ignoredRoleIds: patch.ignoredRoleIds === undefined ? current.ignoredRoleIds : cleanIds(patch.ignoredRoleIds),
    categories,
    lastAutoKey: current.lastAutoKey
  };
  db.prepare(`
    INSERT INTO nexora_wrapped_settings(
      guild_id,enabled,period,channel_id,auto_publish,schedule_weekday,schedule_hour,
      schedule_month_day,timezone,ignored_roles_json,categories_json,last_auto_key,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled=excluded.enabled,period=excluded.period,channel_id=excluded.channel_id,
      auto_publish=excluded.auto_publish,schedule_weekday=excluded.schedule_weekday,
      schedule_hour=excluded.schedule_hour,schedule_month_day=excluded.schedule_month_day,
      timezone=excluded.timezone,ignored_roles_json=excluded.ignored_roles_json,
      categories_json=excluded.categories_json,updated_at=excluded.updated_at
  `).run(
    String(guildId), next.enabled ? 1 : 0, next.period, next.channelId || null,
    next.autoPublish ? 1 : 0, next.scheduleWeekday, next.scheduleHour, next.scheduleMonthDay,
    next.timezone, JSON.stringify(next.ignoredRoleIds), JSON.stringify(next.categories),
    next.lastAutoKey || null, Date.now()
  );
  return settings(guildId);
}

function setLastAutoKey(guildId, key) {
  const current = settings(guildId);
  updateSettings(guildId, current);
  db.prepare('UPDATE nexora_wrapped_settings SET last_auto_key=?,updated_at=? WHERE guild_id=?')
    .run(String(key || ''), Date.now(), String(guildId));
  return settings(guildId);
}

function bumpMember(guildId, userId, dayKey, column, amount = 1) {
  const allowed = new Set(['message_count', 'voice_seconds', 'reactions_received']);
  if (!allowed.has(column)) return;
  const value = Math.max(0, Number(amount) || 0);
  db.prepare(`
    INSERT INTO nexora_wrapped_member_daily(guild_id,user_id,day_key,${column},updated_at)
    VALUES(?,?,?,?,?)
    ON CONFLICT(guild_id,user_id,day_key) DO UPDATE SET
      ${column}=MAX(0, ${column}+excluded.${column}),updated_at=excluded.updated_at
  `).run(String(guildId), String(userId), String(dayKey), value, Date.now());
}

function bumpChannel(guildId, channelId, dayKey, amount = 1) {
  db.prepare(`
    INSERT INTO nexora_wrapped_channel_daily(guild_id,channel_id,day_key,message_count,updated_at)
    VALUES(?,?,?,?,?)
    ON CONFLICT(guild_id,channel_id,day_key) DO UPDATE SET
      message_count=MAX(0,message_count+excluded.message_count),updated_at=excluded.updated_at
  `).run(String(guildId), String(channelId), String(dayKey), Math.max(0, Number(amount) || 0), Date.now());
}

function bumpReaction({ guildId, messageId, dayKey, channelId = '', authorId = '', content = '', messageUrl = '', amount = 1 }) {
  db.prepare(`
    INSERT INTO nexora_wrapped_reaction_daily(
      guild_id,message_id,day_key,channel_id,author_id,content,message_url,reaction_count,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(guild_id,message_id,day_key) DO UPDATE SET
      channel_id=excluded.channel_id,author_id=excluded.author_id,
      content=CASE WHEN excluded.content<>'' THEN excluded.content ELSE content END,
      message_url=CASE WHEN excluded.message_url<>'' THEN excluded.message_url ELSE message_url END,
      reaction_count=MAX(0,reaction_count+excluded.reaction_count),updated_at=excluded.updated_at
  `).run(
    String(guildId), String(messageId), String(dayKey), String(channelId || '') || null,
    String(authorId || '') || null, String(content || '').slice(0, 500), String(messageUrl || '').slice(0, 500),
    Number(amount) || 0, Date.now()
  );
}

function bumpGrowth(guildId, dayKey, kind, amount = 1) {
  const column = kind === 'leave' ? 'leaves' : 'joins';
  db.prepare(`
    INSERT INTO nexora_wrapped_growth_daily(guild_id,day_key,${column},updated_at)
    VALUES(?,?,?,?)
    ON CONFLICT(guild_id,day_key) DO UPDATE SET
      ${column}=MAX(0,${column}+excluded.${column}),updated_at=excluded.updated_at
  `).run(String(guildId), String(dayKey), Math.max(0, Number(amount) || 0), Date.now());
}

function getVoiceSession(guildId, userId) {
  const row = db.prepare('SELECT * FROM nexora_wrapped_voice_sessions WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  return row ? {
    guildId: row.guild_id,
    userId: row.user_id,
    channelId: row.channel_id || '',
    joinedAt: Number(row.joined_at || 0),
    updatedAt: Number(row.updated_at || 0)
  } : null;
}

function startVoiceSession(guildId, userId, channelId, joinedAt = Date.now(), { preserveExisting = true } = {}) {
  if (preserveExisting) {
    db.prepare(`
      INSERT OR IGNORE INTO nexora_wrapped_voice_sessions(guild_id,user_id,channel_id,joined_at,updated_at)
      VALUES(?,?,?,?,?)
    `).run(String(guildId), String(userId), String(channelId || '') || null, Number(joinedAt) || Date.now(), Date.now());
  } else {
    db.prepare(`
      INSERT INTO nexora_wrapped_voice_sessions(guild_id,user_id,channel_id,joined_at,updated_at)
      VALUES(?,?,?,?,?)
      ON CONFLICT(guild_id,user_id) DO UPDATE SET channel_id=excluded.channel_id,joined_at=excluded.joined_at,updated_at=excluded.updated_at
    `).run(String(guildId), String(userId), String(channelId || '') || null, Number(joinedAt) || Date.now(), Date.now());
  }
  return getVoiceSession(guildId, userId);
}

function deleteVoiceSession(guildId, userId) {
  return db.prepare('DELETE FROM nexora_wrapped_voice_sessions WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId)).changes > 0;
}

function listVoiceSessions(guildId) {
  return db.prepare('SELECT * FROM nexora_wrapped_voice_sessions WHERE guild_id=?').all(String(guildId)).map(row => ({
    guildId: row.guild_id,
    userId: row.user_id,
    channelId: row.channel_id || '',
    joinedAt: Number(row.joined_at || 0)
  }));
}

function memberTotals(guildId, startKey, endKey) {
  return db.prepare(`
    SELECT user_id,
      SUM(message_count) AS messages,
      SUM(voice_seconds) AS voice_seconds,
      SUM(reactions_received) AS reactions_received
    FROM nexora_wrapped_member_daily
    WHERE guild_id=? AND day_key>=? AND day_key<=?
    GROUP BY user_id
  `).all(String(guildId), String(startKey), String(endKey)).map(row => ({
    userId: String(row.user_id),
    messages: Number(row.messages || 0),
    voiceSeconds: Number(row.voice_seconds || 0),
    reactionsReceived: Number(row.reactions_received || 0)
  }));
}

function channelTotals(guildId, startKey, endKey) {
  return db.prepare(`
    SELECT channel_id,SUM(message_count) AS messages
    FROM nexora_wrapped_channel_daily
    WHERE guild_id=? AND day_key>=? AND day_key<=?
    GROUP BY channel_id ORDER BY messages DESC
  `).all(String(guildId), String(startKey), String(endKey)).map(row => ({ channelId: String(row.channel_id), messages: Number(row.messages || 0) }));
}

function topReaction(guildId, startKey, endKey) {
  const row = db.prepare(`
    SELECT message_id,channel_id,author_id,MAX(content) AS content,MAX(message_url) AS message_url,SUM(reaction_count) AS reactions
    FROM nexora_wrapped_reaction_daily
    WHERE guild_id=? AND day_key>=? AND day_key<=?
    GROUP BY message_id,channel_id,author_id
    ORDER BY reactions DESC LIMIT 1
  `).get(String(guildId), String(startKey), String(endKey));
  return row ? {
    messageId: String(row.message_id),
    channelId: row.channel_id ? String(row.channel_id) : '',
    authorId: row.author_id ? String(row.author_id) : '',
    content: String(row.content || ''),
    messageUrl: String(row.message_url || ''),
    reactions: Number(row.reactions || 0)
  } : null;
}

function growthTotals(guildId, startKey, endKey) {
  const row = db.prepare(`
    SELECT SUM(joins) AS joins,SUM(leaves) AS leaves
    FROM nexora_wrapped_growth_daily
    WHERE guild_id=? AND day_key>=? AND day_key<=?
  `).get(String(guildId), String(startKey), String(endKey));
  const joins = Number(row?.joins || 0);
  const leaves = Number(row?.leaves || 0);
  return { joins, leaves, net: joins - leaves };
}

function addPublication({ guildId, periodKey, periodStart, periodEnd, triggerType = 'manual', channelId = '', messageId = '', payload = {}, publishedBy = '' }) {
  const info = db.prepare(`
    INSERT INTO nexora_wrapped_publications(
      guild_id,period_key,period_start,period_end,trigger_type,channel_id,message_id,payload_json,published_by,published_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
  `).run(
    String(guildId), String(periodKey), String(periodStart), String(periodEnd), String(triggerType),
    String(channelId || '') || null, String(messageId || '') || null, JSON.stringify(payload || {}),
    String(publishedBy || '') || null, Date.now()
  );
  return Number(info.lastInsertRowid);
}

function listPublications(guildId, limit = 12) {
  return db.prepare(`SELECT * FROM nexora_wrapped_publications WHERE guild_id=? ORDER BY published_at DESC LIMIT ?`)
    .all(String(guildId), Math.max(1, Math.min(50, Number(limit) || 12)))
    .map(row => ({
      id: Number(row.id), periodKey: row.period_key, periodStart: row.period_start, periodEnd: row.period_end,
      triggerType: row.trigger_type, channelId: row.channel_id || '', messageId: row.message_id || '',
      payload: parseJson(row.payload_json, {}), publishedBy: row.published_by || '', publishedAt: Number(row.published_at || 0)
    }));
}

module.exports = {
  DEFAULT_CATEGORIES,
  settings,
  updateSettings,
  setLastAutoKey,
  bumpMember,
  bumpChannel,
  bumpReaction,
  bumpGrowth,
  getVoiceSession,
  startVoiceSession,
  deleteVoiceSession,
  listVoiceSessions,
  memberTotals,
  channelTotals,
  topReaction,
  growthTotals,
  addPublication,
  listPublications
};
