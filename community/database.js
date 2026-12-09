const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');
const db = new Database(resolveDatabasePath());
db.pragma('journal_mode=WAL');
db.pragma('busy_timeout=5000');

db.exec(`
CREATE TABLE IF NOT EXISTS community_profiles (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 0,
  messages INTEGER NOT NULL DEFAULT 0,
  daily_streak INTEGER NOT NULL DEFAULT 0,
  last_daily_at INTEGER,
  last_xp_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_rank ON community_profiles(guild_id,xp DESC);
CREATE TABLE IF NOT EXISTS community_settings (
  guild_id TEXT PRIMARY KEY,
  xp_enabled INTEGER NOT NULL DEFAULT 1,
  xp_min INTEGER NOT NULL DEFAULT 8,
  xp_max INTEGER NOT NULL DEFAULT 14,
  xp_cooldown_seconds INTEGER NOT NULL DEFAULT 45,
  daily_xp INTEGER NOT NULL DEFAULT 50,
  updated_at INTEGER NOT NULL
);
`);
function settings(guildId){const r=db.prepare('SELECT * FROM community_settings WHERE guild_id=?').get(String(guildId));return r?{xpEnabled:Boolean(r.xp_enabled),xpMin:Number(r.xp_min),xpMax:Number(r.xp_max),xpCooldownSeconds:Number(r.xp_cooldown_seconds),dailyXp:Number(r.daily_xp)}:{xpEnabled:true,xpMin:8,xpMax:14,xpCooldownSeconds:45,dailyXp:50};}
function updateSettings(guildId,p={}){const c=settings(guildId);const n={xpEnabled:p.xpEnabled===undefined?c.xpEnabled:Boolean(p.xpEnabled),xpMin:Math.max(1,Math.min(100,Number(p.xpMin??c.xpMin)||8)),xpMax:Math.max(1,Math.min(200,Number(p.xpMax??c.xpMax)||14)),xpCooldownSeconds:Math.max(5,Math.min(600,Number(p.xpCooldownSeconds??c.xpCooldownSeconds)||45)),dailyXp:Math.max(1,Math.min(5000,Number(p.dailyXp??c.dailyXp)||50))};if(n.xpMax<n.xpMin)n.xpMax=n.xpMin;db.prepare(`INSERT INTO community_settings(guild_id,xp_enabled,xp_min,xp_max,xp_cooldown_seconds,daily_xp,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET xp_enabled=excluded.xp_enabled,xp_min=excluded.xp_min,xp_max=excluded.xp_max,xp_cooldown_seconds=excluded.xp_cooldown_seconds,daily_xp=excluded.daily_xp,updated_at=excluded.updated_at`).run(String(guildId),n.xpEnabled?1:0,n.xpMin,n.xpMax,n.xpCooldownSeconds,n.dailyXp,Date.now());return settings(guildId);}
function levelFromXp(xp){return Math.floor(Math.sqrt(Math.max(0,Number(xp)||0)/100));}
function ensure(guildId,userId){const now=Date.now();db.prepare(`INSERT OR IGNORE INTO community_profiles(guild_id,user_id,created_at,updated_at) VALUES(?,?,?,?)`).run(String(guildId),String(userId),now,now);return getProfile(guildId,userId);}
function getProfile(guildId,userId){ensureRow(guildId,userId);const r=db.prepare('SELECT * FROM community_profiles WHERE guild_id=? AND user_id=?').get(String(guildId),String(userId));return {guildId:r.guild_id,userId:r.user_id,xp:Number(r.xp||0),level:Number(r.level||0),messages:Number(r.messages||0),dailyStreak:Number(r.daily_streak||0),lastDailyAt:r.last_daily_at?Number(r.last_daily_at):null,lastXpAt:r.last_xp_at?Number(r.last_xp_at):null};}
function ensureRow(guildId,userId){const now=Date.now();db.prepare(`INSERT OR IGNORE INTO community_profiles(guild_id,user_id,created_at,updated_at) VALUES(?,?,?,?)`).run(String(guildId),String(userId),now,now);}
function addMessageXp(guildId,userId,amount){ensureRow(guildId,userId);const before=getProfile(guildId,userId);const xp=Math.max(0,before.xp+Math.max(0,Number(amount)||0));const level=levelFromXp(xp);db.prepare('UPDATE community_profiles SET xp=?,level=?,messages=messages+1,last_xp_at=?,updated_at=? WHERE guild_id=? AND user_id=?').run(xp,level,Date.now(),Date.now(),String(guildId),String(userId));return {before,after:getProfile(guildId,userId),leveledUp:level>before.level};}
function claimDaily(guildId,userId){ensureRow(guildId,userId);const s=settings(guildId);const p=getProfile(guildId,userId);const now=Date.now();const day=86400000;if(p.lastDailyAt&&now-p.lastDailyAt<day) return {ok:false,remaining:day-(now-p.lastDailyAt),profile:p};const streak=p.lastDailyAt&&now-p.lastDailyAt<day*2?p.dailyStreak+1:1;const bonus=s.dailyXp+Math.min(100,Math.max(0,streak-1)*5);const xp=p.xp+bonus;const level=levelFromXp(xp);db.prepare('UPDATE community_profiles SET xp=?,level=?,daily_streak=?,last_daily_at=?,updated_at=? WHERE guild_id=? AND user_id=?').run(xp,level,streak,now,now,String(guildId),String(userId));return {ok:true,bonus,profile:getProfile(guildId,userId),leveledUp:level>p.level};}
function ranking(guildId,limit=10){return db.prepare('SELECT * FROM community_profiles WHERE guild_id=? ORDER BY xp DESC,messages DESC LIMIT ?').all(String(guildId),Math.max(1,Math.min(50,Number(limit)||10))).map((r,i)=>({position:i+1,userId:r.user_id,xp:Number(r.xp||0),level:Number(r.level||0),messages:Number(r.messages||0)}));}
function stats(guildId){const r=db.prepare('SELECT COUNT(*) profiles,COALESCE(SUM(messages),0) messages,COALESCE(SUM(xp),0) xp FROM community_profiles WHERE guild_id=?').get(String(guildId));return {profiles:Number(r?.profiles||0),messages:Number(r?.messages||0),xp:Number(r?.xp||0)};}
module.exports={settings,updateSettings,levelFromXp,getProfile,addMessageXp,claimDaily,ranking,stats};
