const crypto=require('node:crypto');
const Database=require('better-sqlite3');
const {resolveDatabasePath}=require('../../utils/database-path');
const db=new Database(resolveDatabasePath());
db.pragma('journal_mode=WAL');db.pragma('busy_timeout=5000');
db.exec(`
CREATE TABLE IF NOT EXISTS nexora_automations (
 id TEXT PRIMARY KEY,guild_id TEXT NOT NULL,name TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,
 trigger_type TEXT NOT NULL,trigger_json TEXT NOT NULL DEFAULT '{}',action_type TEXT NOT NULL,action_json TEXT NOT NULL DEFAULT '{}',
 created_by TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,last_run_at INTEGER,run_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_nexora_automations_guild ON nexora_automations(guild_id,enabled,created_at DESC);
CREATE TABLE IF NOT EXISTS nexora_automation_runs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 guild_id TEXT NOT NULL,
 automation_id TEXT NOT NULL,
 automation_name TEXT NOT NULL,
 ok INTEGER NOT NULL,
 message TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_automation_runs_guild ON nexora_automation_runs(guild_id,id DESC);
`);
function parse(v){try{return JSON.parse(v||'{}')}catch{return {}}}
function clean(v,m=500){return String(v??'').trim().slice(0,m)}
function map(r){return{id:r.id,guildId:r.guild_id,name:r.name,enabled:Boolean(r.enabled),triggerType:r.trigger_type,trigger:parse(r.trigger_json),actionType:r.action_type,action:parse(r.action_json),createdBy:r.created_by||'',createdAt:Number(r.created_at||0),updatedAt:Number(r.updated_at||0),lastRunAt:r.last_run_at?Number(r.last_run_at):null,runCount:Number(r.run_count||0)}}
function list(guildId){return db.prepare('SELECT * FROM nexora_automations WHERE guild_id=? ORDER BY created_at DESC').all(String(guildId)).map(map)}
function get(guildId,id){const r=db.prepare('SELECT * FROM nexora_automations WHERE guild_id=? AND id=?').get(String(guildId),String(id));return r?map(r):null}
function validate(triggerType,trigger,actionType,action){const triggers=new Set(['member_join','message_contains']);const actions=new Set(['send_message','add_role','remove_role']);if(!triggers.has(triggerType))throw new Error('Gatilho inválido.');if(!actions.has(actionType))throw new Error('Ação inválida.');if(triggerType==='message_contains'&&!clean(trigger?.text,120))throw new Error('Informe o texto que dispara a automação.');if(actionType==='send_message'&&!clean(action?.message,1800))throw new Error('Informe a mensagem da ação.');if(actionType==='send_message'&&triggerType==='member_join'&&!clean(action?.channelId,32))throw new Error('Informe o canal que receberá a mensagem de entrada.');if((actionType==='add_role'||actionType==='remove_role')&&!clean(action?.roleId,32))throw new Error('Informe o cargo da ação.');}
function create({guildId,name,triggerType,trigger={},actionType,action={},createdBy=''}){validate(triggerType,trigger,actionType,action);const id=crypto.randomUUID();const now=Date.now();db.prepare('INSERT INTO nexora_automations(id,guild_id,name,enabled,trigger_type,trigger_json,action_type,action_json,created_by,created_at,updated_at) VALUES(?,?,?,1,?,?,?,?,?,?,?)').run(id,String(guildId),clean(name,80)||'Automação',String(triggerType),JSON.stringify(trigger||{}),String(actionType),JSON.stringify(action||{}),clean(createdBy,32)||null,now,now);return get(guildId,id)}
function update(guildId,id,patch={}){const c=get(guildId,id);if(!c)return null;const t=patch.triggerType??c.triggerType,tr=patch.trigger??c.trigger,a=patch.actionType??c.actionType,ac=patch.action??c.action;validate(t,tr,a,ac);db.prepare('UPDATE nexora_automations SET name=?,enabled=?,trigger_type=?,trigger_json=?,action_type=?,action_json=?,updated_at=? WHERE guild_id=? AND id=?').run(clean(patch.name??c.name,80)||c.name,patch.enabled===undefined?(c.enabled?1:0):(patch.enabled?1:0),t,JSON.stringify(tr),a,JSON.stringify(ac),Date.now(),String(guildId),String(id));return get(guildId,id)}
function remove(guildId,id){return db.prepare('DELETE FROM nexora_automations WHERE guild_id=? AND id=?').run(String(guildId),String(id)).changes>0}
function activeByTrigger(guildId,triggerType){return db.prepare('SELECT * FROM nexora_automations WHERE guild_id=? AND enabled=1 AND trigger_type=? ORDER BY created_at ASC').all(String(guildId),String(triggerType)).map(map)}
const recordRunTx=db.transaction((guildId, rule, ok, message='')=>{
 const now=Date.now(), gid=String(guildId);
 db.prepare('INSERT INTO nexora_automation_runs(guild_id,automation_id,automation_name,ok,message,created_at) VALUES(?,?,?,?,?,?)')
   .run(gid,String(rule.id),clean(rule.name,80),ok?1:0,clean(message,240),now);
 if(ok)db.prepare('UPDATE nexora_automations SET last_run_at=?,run_count=run_count+1 WHERE guild_id=? AND id=?').run(now,gid,String(rule.id));
 // Keep only the latest 200 events per server to avoid unbounded logs.
 db.prepare('DELETE FROM nexora_automation_runs WHERE guild_id=? AND id NOT IN (SELECT id FROM nexora_automation_runs WHERE guild_id=? ORDER BY id DESC LIMIT 200)').run(gid,gid);
});
function recordRun(guildId,rule,ok,message=''){recordRunTx(guildId,rule,ok,message)}
function markRun(guildId,id){const rule=get(guildId,id);if(rule)recordRun(guildId,rule,true,'Execução realizada')}
function recentRuns(guildId,limit=20){return db.prepare('SELECT automation_id,automation_name,ok,message,created_at FROM nexora_automation_runs WHERE guild_id=? ORDER BY id DESC LIMIT ?')
  .all(String(guildId),Math.min(50,Math.max(1,Math.trunc(Number(limit)||20))))
  .map(r=>({automationId:r.automation_id,name:r.automation_name,ok:Boolean(r.ok),message:r.message,createdAt:Number(r.created_at)}));}
function stats(guildId){const r=db.prepare('SELECT COUNT(*) total,SUM(CASE WHEN enabled=1 THEN 1 ELSE 0 END) enabled,COALESCE(SUM(run_count),0) runs FROM nexora_automations WHERE guild_id=?').get(String(guildId));const failures=db.prepare('SELECT COUNT(*) total FROM nexora_automation_runs WHERE guild_id=? AND ok=0').get(String(guildId));return{total:Number(r?.total||0),enabled:Number(r?.enabled||0),runs:Number(r?.runs||0),recentFailures:Number(failures?.total||0)}}
const replaceAllTx=db.transaction((guildId,rules=[])=>{db.prepare('DELETE FROM nexora_automations WHERE guild_id=?').run(String(guildId));for(const rule of rules){const id=rule.id||crypto.randomUUID(),now=Date.now();validate(rule.triggerType,rule.trigger||{},rule.actionType,rule.action||{});db.prepare('INSERT INTO nexora_automations(id,guild_id,name,enabled,trigger_type,trigger_json,action_type,action_json,created_by,created_at,updated_at,last_run_at,run_count) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(String(id),String(guildId),clean(rule.name,80)||'Automação',rule.enabled===false?0:1,String(rule.triggerType),JSON.stringify(rule.trigger||{}),String(rule.actionType),JSON.stringify(rule.action||{}),clean(rule.createdBy,32)||null,Number(rule.createdAt)||now,now,rule.lastRunAt?Number(rule.lastRunAt):null,Number(rule.runCount)||0);}});
function replaceAll(guildId,rules=[]){replaceAllTx(String(guildId),Array.isArray(rules)?rules:[]);return list(guildId);}
module.exports={list,get,create,update,remove,activeByTrigger,markRun,recordRun,recentRuns,stats,replaceAll};
