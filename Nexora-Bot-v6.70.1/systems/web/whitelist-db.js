'use strict';
const Database = require('better-sqlite3');
const crypto = require('node:crypto');
const { resolveDatabasePath } = require('../../utils/database-path');
const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_whitelist_settings (
  guild_id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS nexora_whitelist_applications (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  answers_json TEXT NOT NULL,
  questions_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  decision_reason TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at INTEGER,
  forum_thread_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (guild_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_nexora_whitelist_guild_status
ON nexora_whitelist_applications(guild_id,status,updated_at DESC);
CREATE TABLE IF NOT EXISTS nexora_whitelist_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 guild_id TEXT NOT NULL, user_id TEXT NOT NULL, application_id TEXT NOT NULL,
 event TEXT NOT NULL, status TEXT NOT NULL, actor_id TEXT,
 reason TEXT NOT NULL DEFAULT '', answers_json TEXT NOT NULL DEFAULT '{}',
 questions_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_whitelist_history_member
ON nexora_whitelist_history(guild_id,user_id,id DESC);
`);

const DEFAULT_QUESTIONS = [
  { id: 'name', label: 'Qual o nome do seu personagem?', hint: 'Ex.: Hana Suzuki', type: 'text', required: true, max: 100 },
  { id: 'age', label: 'Qual a idade do personagem?', hint: 'Ex.: 17 anos (é a idade do personagem, não a sua)', type: 'text', required: true, max: 100 },
  { id: 'roblox', label: 'Qual é sua faixa etária no Roblox?', hint: 'Confira no Roblox e informe como aparece: 13+, 17+ ou 18+', type: 'text', required: true, max: 100 },
  { id: 'class', label: 'Qual turma ou categoria?', hint: 'Ex.: Estudante do 1º ano', type: 'text', required: true, max: 140 },
  { id: 'personality', label: 'Como é a personalidade dele?', hint: 'Fale se é tímido ou animado, do que gosta e do que tem medo.', type: 'textarea', required: true, max: 4000 },
  { id: 'lore', label: 'Qual é a história (lore) dele?', hint: 'Conte onde nasceu, o que viveu e por que entrou na escola.', type: 'textarea', required: true, max: 7800 }
];
const DEFAULT_SETTINGS = {
  enabled: true,
  title: 'Whitelist • Entre para o RP',
  introduction: 'Crie seu personagem e envie sua ficha para a equipe analisar. É simples e você pode acompanhar o resultado aqui.',
  instructions: '1. Entre no servidor do Discord. 2. Faça login com Discord. 3. Responda sobre seu personagem. 4. Envie e acompanhe o resultado. Não compartilhe senhas.',
  approvalMessage: 'Sua whitelist foi aprovada! Bem-vindo ao servidor.',
  questions: DEFAULT_QUESTIONS
};
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function sanitizeText(value, max) { return String(value ?? '').trim().slice(0, max); }
function validQuestions(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 12) throw Object.assign(new Error('Escolha de 1 a 12 perguntas.'), { status: 400, expose: true });
  const found = new Set();
  return raw.map((item, i) => {
    const id = String(item?.id || `q${i + 1}`).trim();
    if (!/^[a-zA-Z][\w-]{0,31}$/.test(id) || ['__proto__','constructor','prototype'].includes(id) || found.has(id)) throw Object.assign(new Error('Pergunta repetida ou com identificador inválido.'), { status: 400, expose: true });
    found.add(id);
    const label = sanitizeText(item?.label, 140);
    if (label.length < 4) throw Object.assign(new Error('Preencha o título de cada pergunta.'), { status: 400, expose: true });
    const type = item?.type === 'textarea' ? 'textarea' : 'text';
    const max = Math.max(20, Math.min(type === 'text' ? 300 : 7800, Number(item?.max) || (type === 'text' ? 140 : 4000)));
    return { id, label, hint: sanitizeText(item?.hint, 240), type, required: item?.required !== false, max };
  });
}
function validateSettings(raw, previous = DEFAULT_SETTINGS) {
  const source = { ...previous, ...(raw || {}) };
  return {
    enabled: source.enabled !== false,
    title: sanitizeText(source.title, 100) || DEFAULT_SETTINGS.title,
    introduction: sanitizeText(source.introduction, 1200) || DEFAULT_SETTINGS.introduction,
    instructions: sanitizeText(source.instructions, 1600) || DEFAULT_SETTINGS.instructions,
    approvalMessage: sanitizeText(source.approvalMessage, 500) || DEFAULT_SETTINGS.approvalMessage,
    questions: validQuestions(source.questions)
  };
}
function settings(guildId) {
  const row = db.prepare('SELECT config_json FROM nexora_whitelist_settings WHERE guild_id = ?').get(String(guildId));
  if (!row) return clone(DEFAULT_SETTINGS);
  try { return validateSettings(JSON.parse(row.config_json)); } catch { return clone(DEFAULT_SETTINGS); }
}
function saveSettings(guildId, raw, actorId) {
  const next = validateSettings(raw, settings(guildId));
  db.prepare(`INSERT INTO nexora_whitelist_settings(guild_id,config_json,updated_at,updated_by)
    VALUES(?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
    .run(String(guildId), JSON.stringify(next), Date.now(), String(actorId));
  return next;
}
function validateAnswers(input, questions) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Object.assign(new Error('Respostas inválidas.'), {status:400,expose:true});
  const result = {};
  for (const question of questions) {
    const value = String(input[question.id] ?? '').trim();
    if (value.length > question.max) throw Object.assign(new Error(`Resposta muito longa: ${question.label}`), {status:400,expose:true});
    if (question.required && !value) throw Object.assign(new Error(`Responda: ${question.label}`), {status:400,expose:true});
    result[question.id] = value;
  }
  return result;
}
function read(row) {
  if (!row) return null;
  const { answers_json, questions_json, ...rest } = row;
  return { ...rest, answers: JSON.parse(answers_json), questions: JSON.parse(questions_json) };
}
function get(guildId, userId) {
  return read(db.prepare('SELECT * FROM nexora_whitelist_applications WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId)));
}
const recordHistory=db.prepare(`INSERT INTO nexora_whitelist_history
 (guild_id,user_id,application_id,event,status,actor_id,reason,answers_json,questions_json,created_at)
 VALUES(?,?,?,?,?,?,?,?,?,?)`);
const submitTx=db.transaction(({guildId,userId,username,answers,questions})=>{
 const existing=get(guildId,userId);
 if(existing&&['approved','waiting'].includes(existing.status))throw Object.assign(new Error('Sua ficha já foi enviada ou aprovada. Veja o status antes de tentar novamente.'),{status:409,expose:true});
 if(existing&&Date.now()-existing.updated_at<30_000)throw Object.assign(new Error('Você acabou de enviar uma ficha. Aguarde um instante.'),{status:429,expose:true});
 const cleanAnswers=validateAnswers(answers,questions),now=Date.now(),appId=existing?.id||crypto.randomUUID();
 db.prepare(`INSERT INTO nexora_whitelist_applications
  (id,guild_id,user_id,username,answers_json,questions_json,status,decision_reason,reviewed_by,reviewed_at,forum_thread_id,created_at,updated_at)
  VALUES (?,?,?,?,?,?,'waiting','',NULL,NULL,NULL,?,?)
  ON CONFLICT(guild_id,user_id) DO UPDATE SET username=excluded.username,answers_json=excluded.answers_json,
  questions_json=excluded.questions_json,status='waiting',decision_reason='',reviewed_by=NULL,reviewed_at=NULL,updated_at=excluded.updated_at`)
 .run(appId,String(guildId),String(userId),sanitizeText(username,80),JSON.stringify(cleanAnswers),JSON.stringify(questions),existing?.created_at||now,now);
 recordHistory.run(String(guildId),String(userId),appId,existing?'resubmitted':'submitted','waiting',String(userId),'',JSON.stringify(cleanAnswers),JSON.stringify(questions),now);
 return get(guildId,userId);
});
function submit(args){return submitTx(args)}
function history(guildId,userId,limit=30){return db.prepare(`SELECT event,status,actor_id,reason,answers_json,questions_json,created_at
 FROM nexora_whitelist_history WHERE guild_id=? AND user_id=? ORDER BY id DESC LIMIT ?`)
 .all(String(guildId),String(userId),Math.min(50,Math.max(1,Number(limit)||30)))
 .map(row=>({event:row.event,status:row.status,actorId:row.actor_id,reason:row.reason,
   answers:JSON.parse(row.answers_json),questions:JSON.parse(row.questions_json),createdAt:Number(row.created_at)}));}
function setThread(guildId, userId, threadId) {
  db.prepare('UPDATE nexora_whitelist_applications SET forum_thread_id=? WHERE guild_id=? AND user_id=?').run(String(threadId), String(guildId), String(userId));
}
function list(guildId, status = 'all', limit = 100) {
  const rows = status === 'all'
    ? db.prepare('SELECT * FROM nexora_whitelist_applications WHERE guild_id=? ORDER BY updated_at DESC LIMIT ?').all(String(guildId), Math.min(100, Math.max(1, Number(limit)||50)))
    : db.prepare('SELECT * FROM nexora_whitelist_applications WHERE guild_id=? AND status=? ORDER BY updated_at DESC LIMIT ?').all(String(guildId), String(status), Math.min(100, Math.max(1, Number(limit)||50)));
  return rows.map(read);
}
function stats(guildId) {
  const result = {waiting:0,review:0,approved:0,rejected:0};
  for (const row of db.prepare('SELECT status,COUNT(*) AS total FROM nexora_whitelist_applications WHERE guild_id=? GROUP BY status').all(String(guildId))) result[row.status] = row.total;
  return result;
}
const decideTx=db.transaction((guildId,userId,status,reason,actorId,expectedUpdatedAt)=>{
 if(!['approved','rejected','review'].includes(status))throw Object.assign(new Error('Status inválido.'),{status:400,expose:true});
 const now=Date.now();
 const result=db.prepare(`UPDATE nexora_whitelist_applications SET status=?,decision_reason=?,reviewed_by=?,reviewed_at=?,updated_at=?
 WHERE guild_id=? AND user_id=? AND status='waiting' AND updated_at=?`)
 .run(status,sanitizeText(reason,1200),String(actorId),now,now,String(guildId),String(userId),Number(expectedUpdatedAt));
 if(!result.changes)return null;
 const updated=get(guildId,userId);
 recordHistory.run(String(guildId),String(userId),updated.id,'decided',status,String(actorId),sanitizeText(reason,1200),JSON.stringify(updated.answers),JSON.stringify(updated.questions),now);
 return updated;
});
function decide(...args){return decideTx(...args)}
module.exports = { DEFAULT_QUESTIONS, DEFAULT_SETTINGS, settings, saveSettings, validateSettings, validateAnswers, get, submit, setThread, list, stats, decide, history };
