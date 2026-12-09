const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');
const { MARKETPLACE_MODULES } = require('../../config/modules');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_config_backups (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  actor_id TEXT,
  reason TEXT NOT NULL,
  label TEXT,
  config_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_config_backups_guild_created
  ON nexora_config_backups(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_studio_notifications (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_studio_notifications_guild_created
  ON nexora_studio_notifications(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_metric_events (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  event TEXT NOT NULL,
  value REAL NOT NULL DEFAULT 1,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_metric_events_guild_created
  ON nexora_metric_events(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_sandbox_configs (
  guild_id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_backup_policy (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  interval_hours INTEGER NOT NULL DEFAULT 6,
  last_run_at INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_releases (
  id TEXT PRIMARY KEY,
  version TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
`);

const PRESETS = Object.freeze({
  school: {
    key: 'school', icon: '🎓', name: 'RP Escolar', description: 'Pontos, turmas, fichas, missões, clubes, social, tickets e segurança.',
    modules: ['characters','points','classes','missions','clubs','social','warnings','approvals','tickets','events','activity','security']
  },
  city: {
    key: 'city', icon: '🏙️', name: 'Cidade RP', description: 'Economia, empresas, polícia, territórios, eventos, social e tickets.',
    modules: ['economy','business','police','territories','social','events','tickets','activity','security','characters']
  },
  crime: {
    key: 'crime', icon: '🕶️', name: 'Crime RP', description: 'Gangues, territórios, economia, polícia, missões e reputação.',
    modules: ['gangs','territories','economy','police','missions','reputation','tickets','activity','security','characters']
  },
  fantasy: {
    key: 'fantasy', icon: '✨', name: 'Fantasia', description: 'Fichas, missões, reputação, economia, eventos e comunidades.',
    modules: ['characters','missions','reputation','economy','events','clubs','social','tickets','activity','security']
  },
  community: {
    key: 'community', icon: '💬', name: 'Comunidade', description: 'Níveis, XP, tickets, eventos, sugestões, sorteios, social, automações e segurança.',
    modules: ['community','automations','tickets','events','suggestions','giveaways','social','activity','security']
  },
  store: {
    key: 'store', icon: '🛒', name: 'Loja / Vendas', description: 'Catálogo, estoque, cupons, pedidos, avaliações, tickets e automações.',
    modules: ['commerce','automations','tickets','suggestions','activity','security']
  },
  creator: {
    key: 'creator', icon: '🎥', name: 'Criador / Influencer', description: 'Comunidade, níveis, eventos, sorteios, social, tickets e automações.',
    modules: ['community','automations','events','giveaways','social','tickets','activity','security']
  },
  gaming: {
    key: 'gaming', icon: '🎮', name: 'Gaming / Clã', description: 'Comunidade, times, eventos, ranking social, tickets e automações.',
    modules: ['community','automations','teams','events','giveaways','tickets','activity','security']
  },
  business_server: {
    key: 'business_server', icon: '💼', name: 'Empresa / Equipe', description: 'Tickets, automações, eventos, segurança e gestão comercial.',
    modules: ['automations','tickets','events','commerce','activity','security']
  },
  custom: {
    key: 'custom', icon: '🧩', name: 'Personalizado', description: 'Comece com o núcleo e escolha cada módulo manualmente.',
    modules: ['security']
  }
});

const MARKETPLACE = Object.freeze(MARKETPLACE_MODULES.map(item => ({
  key: item.key,
  icon: item.icon || item.emoji || "🧩",
  name: item.webLabel || item.label,
  category: item.category || "Outros",
  description: item.description || ""
})));

const PLANS = Object.freeze([
  { key:'pro', name:'NEXORA PRO', price:50, cadence:'mês', recommended:true, features:['Todos os módulos','Dashboard completo','Backups automáticos','Analytics','Equipe do servidor','Diagnóstico e CTRL Z'] }
]);

function parseJson(value, fallback = {}) {
  try { return JSON.parse(value || ''); } catch { return fallback; }
}

function snapshotConfig(guildId, config, { actorId = 'system', reason = 'manual', label = '' } = {}) {
  const serialized = JSON.stringify(config || {});
  const last = db.prepare(`SELECT id, config_json, created_at FROM nexora_config_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT 1`).get(String(guildId));
  if (last && last.config_json === serialized && Date.now() - Number(last.created_at || 0) < 60_000) return last.id;
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO nexora_config_backups (id,guild_id,actor_id,reason,label,config_json,created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(id, String(guildId), String(actorId || 'system'), String(reason || 'manual'), String(label || ''), serialized, Date.now());
  db.prepare(`DELETE FROM nexora_config_backups WHERE guild_id = ? AND id NOT IN (SELECT id FROM nexora_config_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT 80)`)
    .run(String(guildId), String(guildId));
  return id;
}

function listBackups(guildId, limit = 30) {
  return db.prepare(`SELECT id,actor_id,reason,label,created_at FROM nexora_config_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?`)
    .all(String(guildId), Math.max(1, Math.min(80, Number(limit) || 30)))
    .map(r => ({ id:r.id, actorId:r.actor_id, reason:r.reason, label:r.label || '', createdAt:Number(r.created_at || 0) }));
}

function getBackup(guildId, backupId) {
  const row = db.prepare(`SELECT * FROM nexora_config_backups WHERE guild_id = ? AND id = ?`).get(String(guildId), String(backupId));
  if (!row) return null;
  return { id:row.id, guildId:row.guild_id, actorId:row.actor_id, reason:row.reason, label:row.label || '', config:parseJson(row.config_json, {}), createdAt:Number(row.created_at || 0) };
}

function addNotification(guildId, { type='info', title, message }) {
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO nexora_studio_notifications (id,guild_id,type,title,message,created_at) VALUES (?,?,?,?,?,?)`)
    .run(id,String(guildId),String(type),String(title || 'Nexora'),String(message || ''),Date.now());
  return id;
}

function listNotifications(guildId, limit=30) {
  return db.prepare(`SELECT * FROM nexora_studio_notifications WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?`)
    .all(String(guildId),Math.max(1,Math.min(100,Number(limit)||30)))
    .map(r => ({id:r.id,type:r.type,title:r.title,message:r.message,readAt:r.read_at?Number(r.read_at):null,createdAt:Number(r.created_at||0)}));
}

function markNotificationRead(guildId,id) {
  return db.prepare(`UPDATE nexora_studio_notifications SET read_at = COALESCE(read_at, ?) WHERE guild_id = ? AND id = ?`)
    .run(Date.now(),String(guildId),String(id)).changes > 0;
}

function recordMetric(guildId,event,value=1,meta={}) {
  db.prepare(`INSERT INTO nexora_metric_events (id,guild_id,event,value,meta_json,created_at) VALUES (?,?,?,?,?,?)`)
    .run(crypto.randomUUID(),String(guildId),String(event),Number(value)||0,JSON.stringify(meta||{}),Date.now());
}

function analytics(guildId, days=30) {
  const safeDays = Math.max(1,Math.min(180,Number(days)||30));
  const since = Date.now() - safeDays*86400000;
  const events = db.prepare(`SELECT event, COUNT(*) count, COALESCE(SUM(value),0) total FROM nexora_metric_events WHERE guild_id = ? AND created_at >= ? GROUP BY event ORDER BY total DESC`)
    .all(String(guildId),since).map(r=>({event:r.event,count:Number(r.count||0),total:Number(r.total||0)}));
  const daily = db.prepare(`SELECT strftime('%Y-%m-%d', created_at/1000, 'unixepoch') day, COUNT(*) actions FROM nexora_guild_audit WHERE guild_id = ? AND created_at >= ? GROUP BY day ORDER BY day ASC`)
    .all(String(guildId),since).map(r=>({day:r.day,actions:Number(r.actions||0)}));
  const actions = db.prepare(`SELECT action, COUNT(*) count FROM nexora_guild_audit WHERE guild_id = ? AND created_at >= ? GROUP BY action ORDER BY count DESC LIMIT 12`)
    .all(String(guildId),since).map(r=>({action:r.action,count:Number(r.count||0)}));
  return { days:safeDays, events, daily, actions, totalActions:daily.reduce((s,x)=>s+x.actions,0) };
}

function getSandbox(guildId) {
  const row = db.prepare(`SELECT * FROM nexora_sandbox_configs WHERE guild_id = ?`).get(String(guildId));
  if (!row) return null;
  return { config:parseJson(row.config_json,{}), updatedBy:row.updated_by || null, updatedAt:Number(row.updated_at||0) };
}

function saveSandbox(guildId,config,actorId) {
  const now=Date.now();
  db.prepare(`INSERT INTO nexora_sandbox_configs (guild_id,config_json,updated_by,updated_at) VALUES (?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET config_json=excluded.config_json,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .run(String(guildId),JSON.stringify(config||{}),String(actorId||'system'),now);
  return {config,updatedBy:String(actorId||'system'),updatedAt:now};
}

function clearSandbox(guildId) { db.prepare(`DELETE FROM nexora_sandbox_configs WHERE guild_id = ?`).run(String(guildId)); }

function getBackupPolicy(guildId) {
  const row = db.prepare(`SELECT * FROM nexora_backup_policy WHERE guild_id = ?`).get(String(guildId));
  if (!row) return {enabled:true,intervalHours:6,lastRunAt:null};
  return {enabled:Boolean(row.enabled),intervalHours:Number(row.interval_hours||6),lastRunAt:row.last_run_at?Number(row.last_run_at):null};
}
function setBackupPolicy(guildId,{enabled=true,intervalHours=6,lastRunAt=null}={}) {
  const hours=Math.max(1,Math.min(168,Number(intervalHours)||6));
  db.prepare(`INSERT INTO nexora_backup_policy (guild_id,enabled,interval_hours,last_run_at,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET enabled=excluded.enabled,interval_hours=excluded.interval_hours,last_run_at=COALESCE(excluded.last_run_at,nexora_backup_policy.last_run_at),updated_at=excluded.updated_at`)
    .run(String(guildId),enabled?1:0,hours,lastRunAt?Number(lastRunAt):null,Date.now());
  return getBackupPolicy(guildId);
}
function markBackupRun(guildId,ts=Date.now()) {
  const p=getBackupPolicy(guildId); return setBackupPolicy(guildId,{...p,lastRunAt:ts});
}

function addRelease({version='',title,body,audience='all',createdBy='system'}) {
  const id=crypto.randomUUID();
  db.prepare(`INSERT INTO nexora_releases (id,version,title,body,audience,created_by,created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(id,String(version||''),String(title||''),String(body||''),String(audience||'all'),String(createdBy||'system'),Date.now());
  return id;
}
function listReleases(limit=20) {
  return db.prepare(`SELECT * FROM nexora_releases ORDER BY created_at DESC LIMIT ?`).all(Math.max(1,Math.min(50,Number(limit)||20)))
    .map(r=>({id:r.id,version:r.version||'',title:r.title,body:r.body,audience:r.audience,createdBy:r.created_by,createdAt:Number(r.created_at||0)}));
}

function marketplace(currentConfig={}) {
  return MARKETPLACE.map(item=>({...item,enabled:item.key==='security'?currentConfig.modules?.security!==false:Boolean(currentConfig.modules?.[item.key]===true&&currentConfig.moduleOptIn?.[item.key]===true)}));
}

function presetPatch(key) {
  const preset=PRESETS[key]; if(!preset) return null;
  const modules={}; const moduleOptIn={};
  for(const item of MARKETPLACE){ const on=preset.modules.includes(item.key); modules[item.key]=on; moduleOptIn[item.key]=on; }
  modules.security=true; moduleOptIn.security=true;
  return { product:{setupCompleted:true,setupPreset:key}, modules, moduleOptIn };
}

function assistantProposal(text,currentConfig={}) {
  const raw=String(text||'').trim(); const q=raw.toLowerCase();
  if(!raw) return {message:'Escreva o que deseja configurar.',actions:[],patch:null};
  for(const preset of Object.values(PRESETS)) {
    if(q.includes('preset') && (q.includes(preset.key) || q.includes(preset.name.toLowerCase().replace('rp ','')))) {
      return {message:`Posso aplicar o preset ${preset.name}.`,actions:[`Aplicar preset ${preset.name}`],patch:presetPatch(preset.key)};
    }
  }
  const aliases={
    tickets:['ticket','tickets'],security:['segurança','seguranca','anti nuke','antinuke'],missions:['missão','missao','missões','missoes'],
    social:['social','kurogram','rede social'],points:['ponto','pontos'],economy:['economia'],business:['empresa','empresas'],
    police:['polícia','policia'],gangs:['gangue','gangues'],territories:['território','territorio','territórios','territorios'],
    vip:['vip'],characters:['ficha','fichas','whitelist'],teams:['time','times','equipe competitiva'],clubs:['clube','clubes'],punishments:['punicao','punição','punicoes','punições','punir'],reports:['denuncia','denúncia','denuncias','denúncias','report'],classes:['turma','turmas'],
    commerce:['loja','venda','vendas','produto','produtos','commerce'],community:['comunidade','xp','nivel','nível','ranking'],automations:['automacao','automação','automacoes','automações','gatilho'],activity:['atividade','inatividade','inativo','ativos','ausencia','ausência']
  };
  const enabling = /(ativ|lig|habilit|instal)/.test(q);
  const disabling = /(desativ|deslig|remov)/.test(q);
  const found=Object.entries(aliases).find(([,terms])=>terms.some(t=>q.includes(t)));
  if(found && (enabling||disabling)){
    const key=found[0], enabled=enabling&&!disabling;
    return {message:`Entendi: ${enabled?'ativar':'desativar'} ${MARKETPLACE.find(x=>x.key===key)?.name||key}.`,actions:[`${enabled?'Ativar':'Desativar'} módulo`],patch:{modules:{[key]:enabled},moduleOptIn:{[key]:enabled}}};
  }
  if(q.includes('backup')) return {message:'Posso criar um backup manual da configuração atual.',actions:['Criar backup'],special:'backup',patch:null};
  if(q.includes('diagn')) return {message:'Posso abrir/executar o diagnóstico do servidor.',actions:['Executar diagnóstico'],special:'diagnostics',patch:null};
  return {message:'Ainda não transformei esse pedido em uma alteração segura. Tente algo como “ativar tickets”, “desativar missões”, “aplicar preset escolar”, “criar backup” ou “executar diagnóstico”.',actions:[],patch:null};
}

module.exports={
  PRESETS, MARKETPLACE, PLANS,
  snapshotConfig,listBackups,getBackup,
  addNotification,listNotifications,markNotificationRead,
  recordMetric,analytics,
  getSandbox,saveSandbox,clearSandbox,
  getBackupPolicy,setBackupPolicy,markBackupRun,
  addRelease,listReleases,
  marketplace,presetPatch,assistantProposal
};
