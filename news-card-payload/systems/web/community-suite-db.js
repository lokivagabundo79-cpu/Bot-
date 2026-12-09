'use strict';
// Nexora Community Suite — every query is scoped to its Discord guild.
const Database = require('better-sqlite3');
const {resolveDatabasePath} = require('../../utils/database-path');
const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.exec(`
CREATE TABLE IF NOT EXISTS nx_club_profiles (
 guild_id TEXT NOT NULL, proposal_id INTEGER NOT NULL, banner_url TEXT NOT NULL DEFAULT '',
 logo_url TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', recruitment TEXT NOT NULL DEFAULT 'closed',
 updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL,
 PRIMARY KEY(guild_id,proposal_id)
);
CREATE TABLE IF NOT EXISTS nx_news_settings (
 guild_id TEXT PRIMARY KEY, channel_id TEXT NOT NULL DEFAULT '', approval_required INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS nx_news_articles (
 id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, author_id TEXT NOT NULL,
 title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, cover_url TEXT NOT NULL DEFAULT '',
 category TEXT NOT NULL DEFAULT 'Notícia', club_proposal_id INTEGER,
 status TEXT NOT NULL DEFAULT 'draft', review_note TEXT NOT NULL DEFAULT '',
 reviewed_by TEXT NOT NULL DEFAULT '', published_channel_id TEXT NOT NULL DEFAULT '',
 published_message_id TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 published_at INTEGER
);
CREATE INDEX IF NOT EXISTS nx_news_guild_date ON nx_news_articles(guild_id,status,updated_at DESC);
CREATE TABLE IF NOT EXISTS nx_news_revisions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, article_id INTEGER NOT NULL,
 actor_id TEXT NOT NULL, event TEXT NOT NULL, before_json TEXT, after_json TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS nx_news_revisions_scope ON nx_news_revisions(guild_id,article_id,id DESC);
CREATE TABLE IF NOT EXISTS nx_sports_seasons (
 id INTEGER PRIMARY KEY AUTOINCREMENT,guild_id TEXT NOT NULL,name TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS nx_sports_seasons_by_guild ON nx_sports_seasons(guild_id,status,id DESC);
CREATE TABLE IF NOT EXISTS nx_athletes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,guild_id TEXT NOT NULL,user_id TEXT NOT NULL,
 display_name TEXT NOT NULL,sport TEXT NOT NULL,team TEXT NOT NULL DEFAULT '',class_name TEXT NOT NULL DEFAULT '',
 avatar_url TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,
 UNIQUE(guild_id,user_id,sport)
);
CREATE INDEX IF NOT EXISTS nx_athletes_guild_sport ON nx_athletes(guild_id,sport);
CREATE TABLE IF NOT EXISTS nx_sports_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, season_id INTEGER NOT NULL,
 sport TEXT NOT NULL, title TEXT NOT NULL, result TEXT NOT NULL DEFAULT '',
 occurred_at INTEGER NOT NULL, registered_by TEXT NOT NULL, created_at INTEGER NOT NULL,
 idempotency_key TEXT NOT NULL, UNIQUE(guild_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS nx_sports_scores (
 guild_id TEXT NOT NULL,event_id INTEGER NOT NULL,athlete_id INTEGER NOT NULL,
 participation INTEGER NOT NULL,win INTEGER NOT NULL,mvp INTEGER NOT NULL,points INTEGER NOT NULL,
 PRIMARY KEY(guild_id,event_id,athlete_id)
);
CREATE INDEX IF NOT EXISTS nx_sports_scores_athlete ON nx_sports_scores(guild_id,athlete_id);
CREATE TABLE IF NOT EXISTS nx_suite_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,guild_id TEXT NOT NULL,actor_id TEXT NOT NULL,
 entity TEXT NOT NULL,entity_id TEXT NOT NULL,action TEXT NOT NULL,created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS nx_suite_audit_guild ON nx_suite_audit(guild_id,id DESC);
`);
// Nexora News Studio: additive migration; never rewrite or drop historical articles.
const newsCols = new Set(db.pragma('table_info(nx_news_articles)').map(c => c.name));
for (const [name, spec] of Object.entries({
  blocks_json:"TEXT NOT NULL DEFAULT '[]'", template_key:"TEXT NOT NULL DEFAULT 'standard'",
  mention_kind:"TEXT NOT NULL DEFAULT 'none'", mention_role_id:"TEXT NOT NULL DEFAULT ''",
  scheduled_at:'INTEGER', featured:'INTEGER NOT NULL DEFAULT 0', archived_from_status:"TEXT NOT NULL DEFAULT ''"
})) {if (!newsCols.has(name)) db.exec(`ALTER TABLE nx_news_articles ADD COLUMN ${name} ${spec}`);}
const newsSettingsColumns=new Set(db.pragma('table_info(nx_news_settings)').map(c=>c.name));
if(!newsSettingsColumns.has('reporters_can_publish')) {
 db.exec('ALTER TABLE nx_news_settings ADD COLUMN reporters_can_publish INTEGER NOT NULL DEFAULT 1');
}
if(!newsCols.has('discord_style')) db.exec("ALTER TABLE nx_news_articles ADD COLUMN discord_style TEXT NOT NULL DEFAULT 'editorial'");
const now=()=>Date.now();
const gid=id=>String(id);
function required(value,max,label,min=1){const s=String(value??'').trim();if(s.length<min||s.length>max)throw Error(`${label}: informe de ${min} a ${max} caracteres.`);return s;}
function optional(value,max,label){return required(value||'',max,label,0);}
function imageUrl(value){const x=optional(value,1500,'Imagem');if(!x)return '';let u;try{u=new URL(x);}catch{throw Error('URL da imagem inválida.');}if(u.protocol!=='https:'||u.username||u.password||!u.hostname)throw Error('Use uma URL HTTPS pública para a imagem.');return x;}
function audit(g,actor,entity,id,action){db.prepare('INSERT INTO nx_suite_audit(guild_id,actor_id,entity,entity_id,action,created_at) VALUES(?,?,?,?,?,?)').run(gid(g),gid(actor),entity,gid(id),action,now());}
function officialClubs(g){return db.prepare(`SELECT p.id,p.club_name,p.author_user_id,p.proposal,p.logo_url AS proposal_logo_url,p.extra_info,
 p.forum_thread_id,p.created_at,COALESCE(c.banner_url,'') AS banner_url,
 COALESCE(NULLIF(c.logo_url,''),p.logo_url,'') AS logo_url,COALESCE(c.summary,'') AS summary,
 COALESCE(c.recruitment,'closed') AS recruitment
 FROM club_proposals p LEFT JOIN nx_club_profiles c ON c.guild_id=p.guild_id AND c.proposal_id=p.id
 WHERE p.guild_id=? AND p.status='APROVADA' ORDER BY p.reviewed_at DESC,p.id DESC LIMIT 150`).all(gid(g));}
function updateClub(g,id,actor,value){
 const proposal=db.prepare("SELECT id FROM club_proposals WHERE guild_id=? AND id=? AND status='APROVADA'").get(gid(g),Number(id));
 if(!proposal)throw Error('Somente clubes oficialmente aprovados podem ser personalizados.');
 const current=db.prepare('SELECT * FROM nx_club_profiles WHERE guild_id=? AND proposal_id=?').get(gid(g),Number(id))||{};
 const v={banner:imageUrl(value.bannerUrl??current.banner_url??''),logo:imageUrl(value.logoUrl??current.logo_url??''),summary:optional(value.summary??current.summary??'',400,'Descrição'),recruitment:value.recruitment??current.recruitment??'closed'};
 if(!['open','closed','invite'].includes(v.recruitment))throw Error('Estado do recrutamento inválido.');
 db.prepare(`INSERT INTO nx_club_profiles(guild_id,proposal_id,banner_url,logo_url,summary,recruitment,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?)
 ON CONFLICT(guild_id,proposal_id) DO UPDATE SET banner_url=excluded.banner_url,logo_url=excluded.logo_url,summary=excluded.summary,recruitment=excluded.recruitment,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
 .run(gid(g),Number(id),v.banner,v.logo,v.summary,v.recruitment,now(),gid(actor));
 audit(g,actor,'club',id,'profile.update');return officialClubs(g).find(p=>Number(p.id)===Number(id));
}
const categories=Object.freeze(['Notícia','Entrevista','Esportes','Evento','Comunicado','Coluna','Opinião','Urgente','Fofoca','Denúncia','Obituário']);
const templates=Object.freeze(['standard','breaking','interview','sports','gossip','investigation','magazine']);
const blockTypes=new Set(['paragraph','heading','image','quote','gallery','info','divider','link','video','timeline']);
function normalizeBlocks(raw,draft=false){
 if(!Array.isArray(raw))return [];
 if(raw.length>35)throw Error('A matéria pode ter até 35 blocos.');
 return raw.map((b)=>{
  if(!b || !blockTypes.has(b.type))throw Error('Tipo de bloco inválido.');
  const type=b.type;
  if(type==='divider')return {type};
  if(type==='image'){const url=imageUrl(b.url);if(!draft&&!url)throw Error('Adicione a foto do bloco de imagem.');return {type,url,caption:optional(b.caption,200,'Legenda')};}
  if(type==='gallery'){
   if(!Array.isArray(b.images)||(!draft && b.images.length<1)||b.images.length>8)throw Error('Galeria: escolha de 1 a 8 imagens.');
   return {type,images:b.images.map(imageUrl)};
  }
  if(type==='link'||type==='video'){const url=imageUrl(b.url);if(!draft&&!url)throw Error('Preencha a URL do bloco de link/vídeo.');return {type,url,text:optional(b.text,150,'Descrição')};}
  if(type==='timeline')return {type,text:(draft?optional(b.text,900,'Linha do tempo'):required(b.text,900,'Linha do tempo'))};
  if(type==='heading')return {type,text:(draft?optional(b.text,150,'Título do bloco'):required(b.text,150,'Título do bloco'))};
  if(type==='quote')return {type,text:(draft?optional(b.text,850,'Citação'):required(b.text,850,'Citação')),author:optional(b.author,100,'Fonte')};
  if(type==='info')return {type,text:(draft?optional(b.text,900,'Informações'):required(b.text,900,'Informações'))};
  return {type,text:(draft?optional(b.text,3000,'Parágrafo'):required(b.text,3000,'Parágrafo'))};
 });
}
function articleInput(v,{draft=false}={}){
 const category=optional(v.category??'Notícia',30,'Categoria')||'Notícia';if(!categories.includes(category))throw Error('Categoria não suportada.');
 const blocks=normalizeBlocks(v.blocks,draft);
 const body=blocks.length ? blocks.filter(b=>['paragraph','heading','quote','info','timeline'].includes(b.type)).map(b=>b.text).join('\n\n') : optional(v.body,12000,'Texto');
 if(!draft&&body.trim().length<30)throw Error('A reportagem precisa de pelo menos 30 caracteres de texto para ser publicada.');
 if(body.length>12000)throw Error('A reportagem excedeu 12.000 caracteres.');
 const template=templates.includes(v.templateKey)?v.templateKey:'standard';
 const discordStyle=['editorial','photo','classic'].includes(v.discordStyle)?v.discordStyle:'editorial';
 return {title:draft?(optional(v.title,160,'Título')||'Sem título'):required(v.title,160,'Título',5),subtitle:optional(v.subtitle,260,'Subtítulo'),body,cover:imageUrl(v.coverUrl),category,clubId:v.clubProposalId?Number(v.clubProposalId):null,
  blocksJson:JSON.stringify(blocks),template,discordStyle,featured:v.featured===true?1:0};
}
function article(g,id){return db.prepare('SELECT * FROM nx_news_articles WHERE guild_id=? AND id=?').get(gid(g),Number(id));}
// Drafts may be incomplete. Sending to review, scheduling or publishing may not.
function assertNewsReady(a){
 if(!a)throw Error('Reportagem não encontrada.');
 if(!String(a.title||'').trim()||String(a.title).trim()==='Sem título'||String(a.title).trim().length<5)
   throw Error('Informe um título de pelo menos 5 caracteres antes de publicar.');
 let raw;try{raw=JSON.parse(a.blocks_json||'[]');}catch{throw Error('Os blocos da reportagem estão corrompidos.');}
 const blocks=normalizeBlocks(raw,false);
 const body=blocks.length?blocks.filter(b=>['paragraph','heading','quote','info','timeline'].includes(b.type)).map(b=>b.text).join('\n\n'):String(a.body||'');
 if(body.trim().length<30)throw Error('Escreva pelo menos 30 caracteres no corpo da reportagem antes de publicar.');
 return true;
}

function articles(g,status='',limit=100){return status?db.prepare('SELECT * FROM nx_news_articles WHERE guild_id=? AND status=? ORDER BY updated_at DESC LIMIT ?').all(gid(g),status,limit):db.prepare('SELECT * FROM nx_news_articles WHERE guild_id=? ORDER BY updated_at DESC LIMIT ?').all(gid(g),limit);}
function settings(g){return db.prepare('SELECT * FROM nx_news_settings WHERE guild_id=?').get(gid(g))||{channel_id:'',approval_required:1,reporters_can_publish:1};}
function setSettings(g,actor,values){
 const before=settings(g);
 const channel=Object.prototype.hasOwnProperty.call(values,'channelId')?optional(values.channelId,32,'Canal'):before.channel_id;
 if(channel&&!/^\d{15,22}$/.test(channel))throw Error('ID do canal inválido.');
 if(Object.prototype.hasOwnProperty.call(values,'reportersCanPublish') && typeof values.reportersCanPublish!=='boolean') throw Error('Permissão de publicação inválida.');
 const allow=Object.prototype.hasOwnProperty.call(values,'reportersCanPublish')?(values.reportersCanPublish?1:0):(Number(before.reporters_can_publish)!==0?1:0);
 db.prepare(`INSERT INTO nx_news_settings(guild_id,channel_id,reporters_can_publish,updated_at) VALUES(?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET channel_id=excluded.channel_id,reporters_can_publish=excluded.reporters_can_publish,updated_at=excluded.updated_at`).run(gid(g),channel,allow,now());
 audit(g,actor,'news-settings',g,'settings.update');return settings(g);
}

function revision(g,id,actor,event,before,after){db.prepare('INSERT INTO nx_news_revisions(guild_id,article_id,actor_id,event,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?)').run(gid(g),Number(id),gid(actor),event,before?JSON.stringify(before):null,after?JSON.stringify(after):null,now());audit(g,actor,'article',id,event);}
function createArticle(g,actor,v){const x=articleInput(v,{draft:true});if(x.clubId&&!officialClubs(g).some(c=>c.id===x.clubId))throw Error('Clube vinculado não está aprovado.');
 const t=now();const r=db.prepare(`INSERT INTO nx_news_articles(guild_id,author_id,title,subtitle,body,cover_url,category,club_proposal_id,created_at,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?)`).run(gid(g),gid(actor),x.title,x.subtitle,x.body,x.cover,x.category,x.clubId,t,t);
 db.prepare('UPDATE nx_news_articles SET blocks_json=?,template_key=?,discord_style=?,featured=? WHERE id=? AND guild_id=?').run(x.blocksJson,x.template,x.discordStyle,x.featured,r.lastInsertRowid,gid(g));const a=article(g,r.lastInsertRowid);revision(g,a.id,actor,'create',null,a);return a;}
function updateArticle(g,id,actor,v){const before=article(g,id);if(!before)throw Error('Matéria não encontrada.');if(!['draft','changes'].includes(before.status))throw Error('Esta matéria precisa voltar a rascunho antes de ser editada.');
 const x=articleInput(v,{draft:true});if(x.clubId&&!officialClubs(g).some(c=>c.id===x.clubId))throw Error('Clube vinculado não está aprovado.');
 db.prepare(`UPDATE nx_news_articles SET title=?,subtitle=?,body=?,cover_url=?,category=?,club_proposal_id=?,updated_at=? WHERE guild_id=? AND id=?`).run(x.title,x.subtitle,x.body,x.cover,x.category,x.clubId,now(),gid(g),Number(id));db.prepare('UPDATE nx_news_articles SET blocks_json=?,template_key=?,discord_style=?,featured=? WHERE id=? AND guild_id=?').run(x.blocksJson,x.template,x.discordStyle,x.featured,Number(id),gid(g));const after=article(g,id);revision(g,id,actor,'edit',before,after);return after;}
// Transição explícita e rastreável: matérias publicadas ou agendadas nunca voltam a rascunho.
function reopenArticle(g,id,actor){
 const before=article(g,id);
 if(!before)throw Error('Matéria não encontrada.');
 if(!['pending','approved'].includes(before.status))
  throw Error('Só é possível reabrir reportagens em revisão ou aprovadas. Para matérias publicadas, duplique a reportagem.');
 const t=db.transaction(()=>{
  const changed=db.prepare("UPDATE nx_news_articles SET status='draft',reviewed_by='',review_note='',updated_at=? WHERE guild_id=? AND id=? AND status=?")
   .run(now(),gid(g),Number(id),before.status);
  if(changed.changes!==1)throw Error('A matéria foi alterada em outra sessão. Atualize antes de editar.');
  const after=article(g,id);revision(g,id,actor,'reopen',before,after);return after;
 });
 return t();
}
function setAudience(g,id,actor,kind='none',roleId=''){
 const before=article(g,id);if(!before||!['draft','changes','pending','approved'].includes(before.status))throw Error('A publicação não permite alterações de público neste status.');
 const selected=String(kind||'none'); if(!['none','everyone','role'].includes(selected))throw Error('Público inválido.');
 const role=selected==='role'?String(roleId||''):'';
 if(selected==='role'&&!/^\d{15,22}$/.test(role))throw Error('Selecione um cargo válido.');
 db.prepare('UPDATE nx_news_articles SET mention_kind=?, mention_role_id=?,updated_at=? WHERE guild_id=? AND id=?').run(selected,role,now(),gid(g),Number(id));
 revision(g,id,actor,'audience.update',before,article(g,id));return article(g,id);
}
function scheduleArticle(g,id,actor,when){
 const value=Number(when);
 if(!Number.isSafeInteger(value)||value < now()+60000 || value > now()+90*86400000)throw Error('Agende entre 1 minuto e 90 dias no futuro.');
 const current=article(g,id);if(!current||current.status!=='approved')throw Error('A matéria precisa estar aprovada para agendar.');assertNewsReady(current);
 const update=db.prepare("UPDATE nx_news_articles SET status='scheduled',scheduled_at=?,updated_at=? WHERE guild_id=? AND id=? AND status='approved'").run(value,now(),gid(g),Number(id));
 if(update.changes!==1)throw Error('A matéria foi alterada. Atualize a página.');
 revision(g,id,actor,'scheduled',current,article(g,id));return article(g,id);
}
function cancelSchedule(g,id,actor){const current=article(g,id);if(!current||current.status!=='scheduled')throw Error('Somente matérias agendadas podem ser canceladas.');const change=db.prepare("UPDATE nx_news_articles SET status='approved',scheduled_at=NULL,updated_at=? WHERE guild_id=? AND id=? AND status='scheduled'").run(now(),gid(g),Number(id));if(!change.changes)throw Error('Agendamento já modificado.');revision(g,id,actor,'schedule.cancel',current,article(g,id));return article(g,id);}
function scheduledDue(limit=10){return db.prepare("SELECT * FROM nx_news_articles WHERE status='scheduled' AND scheduled_at<=? ORDER BY scheduled_at ASC LIMIT ?").all(now(),limit);}
function beginScheduled(g,id){const row=db.prepare("UPDATE nx_news_articles SET status='publishing',updated_at=? WHERE guild_id=? AND id=? AND status='scheduled'").run(now(),gid(g),Number(id));return row.changes===1?article(g,id):null;}
function undoScheduled(g,id,actor){db.prepare("UPDATE nx_news_articles SET status='scheduled',scheduled_at=?,updated_at=? WHERE guild_id=? AND id=? AND status='publishing'").run(now()+5*60*1000,now(),gid(g),Number(id));audit(g,actor,'article',id,'scheduled.retry');}
function published(g,id){const a=article(g,id);return a?.status==='published'?a:null;}
function publicArticles(g,limit=60){return db.prepare("SELECT id,guild_id,author_id,title,subtitle,body,cover_url,category,blocks_json,template_key,published_at,featured FROM nx_news_articles WHERE guild_id=? AND status='published' ORDER BY featured DESC,published_at DESC LIMIT ?").all(gid(g),limit);}
function copyArticle(g,id,actor){
 const original=article(g,id);if(!original)throw Error('Matéria não encontrada.');
 const blocks=JSON.parse(original.blocks_json||'[]');
 return createArticle(g,actor,{title:String(original.title).slice(0,150)+' — cópia',subtitle:original.subtitle,coverUrl:original.cover_url,
  body:original.body,blocks,category:original.category,clubProposalId:original.club_proposal_id,templateKey:original.template_key,discordStyle:original.discord_style,featured:false});
}
// Management operations: scoped by guild; SQL transactions prevent half-deleted batches.
function archiveArticle(g,id,actor){
 const before=article(g,id);
 if(!before)throw Error('Reportagem não encontrada.');
 if(before.status==='publishing')throw Error('Esta reportagem está sendo publicada. Tente novamente depois.');
 if(before.status==='archived')return before;
 return db.transaction(()=>{
  const update=db.prepare("UPDATE nx_news_articles SET status='archived',archived_from_status=?,scheduled_at=NULL,updated_at=? WHERE guild_id=? AND id=? AND status=?")
   .run(before.status,now(),gid(g),Number(id),before.status);
  if(update.changes!==1)throw Error('Reportagem alterada em outra sessão. Atualize e tente novamente.');
  const after=article(g,id);revision(g,id,actor,'archive',before,after);return after;
 })();
}
function restoreArticle(g,id,actor){
 const before=article(g,id);
 if(!before)throw Error('Reportagem não encontrada.');
 if(before.status!=='archived')throw Error('Somente matérias arquivadas podem ser restauradas.');
 // Agendamento é cancelado ao arquivar. Restaurar como aprovada, nunca reagendar silenciosamente.
 const prior=String(before.archived_from_status||'draft');
 const target=prior==='scheduled'?'approved':['draft','changes','pending','approved','published'].includes(prior)?prior:'draft';
 return db.transaction(()=>{
  const update=db.prepare("UPDATE nx_news_articles SET status=?,archived_from_status='',updated_at=? WHERE guild_id=? AND id=? AND status='archived'")
   .run(target,now(),gid(g),Number(id));
  if(update.changes!==1)throw Error('A reportagem mudou de status. Atualize e tente novamente.');
  const after=article(g,id);revision(g,id,actor,'restore',before,after);return after;
 })();
}
function deleteArticles(g,ids,actor){
 if(!Array.isArray(ids)||ids.length<1||ids.length>50)throw Error('Selecione entre 1 e 50 reportagens.');
 const selected=ids.map(x=>Number(x));
 if(selected.some(x=>!Number.isSafeInteger(x)||x<1)||new Set(selected).size!==selected.length)throw Error('IDs de reportagens inválidos ou repetidos.');
 const guildId=gid(g);
 return db.transaction(()=>{
  const found=selected.map(id=>article(guildId,id));
  if(found.some(a=>!a))throw Error('Uma das reportagens não existe mais neste servidor. Atualize a lista.');
  if(found.some(a=>a.status==='publishing'))throw Error('Uma reportagem está sendo publicada. Aguarde a conclusão antes de excluir.');
  const del=db.prepare('DELETE FROM nx_news_articles WHERE guild_id=? AND id=?');
  const delRev=db.prepare('DELETE FROM nx_news_revisions WHERE guild_id=? AND article_id=?');
  for(const id of selected){
    const changed=del.run(guildId,id);
    if(changed.changes!==1)throw Error('Exclusão interrompida: a matéria foi alterada.');
    delRev.run(guildId,id); // Exclusão definitiva também remove versões do texto do histórico de revisões.
    audit(guildId,actor,'article',id,'delete'); // Só metadados, sem preservar conteúdo excluído.
  }
  return {deletedIds:selected,deleted:selected.length};
 })();
}
function articleRevisions(g,id){return db.prepare('SELECT id,actor_id,event,created_at FROM nx_news_revisions WHERE guild_id=? AND article_id=? ORDER BY id DESC LIMIT 40').all(gid(g),Number(id));}
function articleStatus(g,id,actor,status,note=''){
 const before=article(g,id);if(!before)throw Error('Matéria não encontrada.');
 const allowed={submit:['draft','changes'],approve:['pending'],return:['pending','approved'],publish:['approved']};
 if(!allowed[status]||!allowed[status].includes(before.status))throw Error(`Ação não disponível no status atual (${before.status}).`);
 if(['submit','approve','publish'].includes(status))assertNewsReady(before);
 const next={submit:'pending',approve:'approved',return:'changes',publish:'publishing'}[status];
 if(status==='return'&&!String(note||'').trim())throw Error('Explique as correções necessárias.');
 const r=db.prepare(`UPDATE nx_news_articles SET status=?,review_note=?,reviewed_by=?,updated_at=? WHERE guild_id=? AND id=? AND status=?`).run(next,optional(note,800,'Observação'),gid(actor),now(),gid(g),Number(id),before.status);
 if(r.changes!==1)throw Error('A matéria foi alterada por outra pessoa. Atualize a página.');const after=article(g,id);revision(g,id,actor,status,before,after);return after;
}
// Authorized direct publication: managers or the article author when allowed.
function beginOwnerPublication(g,id,actor){
 const before=article(g,id);
 if(!before)throw Error('Matéria não encontrada.');
 if(!['draft','changes','pending','approved'].includes(before.status))throw Error(`Esta matéria não pode ser publicada (${before.status}).`);
 assertNewsReady(before);
 const changed=db.prepare("UPDATE nx_news_articles SET status='publishing',reviewed_by=?,updated_at=? WHERE guild_id=? AND id=? AND status=?")
  .run(gid(actor),now(),gid(g),Number(id),before.status);
 if(changed.changes!==1)throw Error('A reportagem foi alterada em outra sessão. Recarregue a página.');
 const result=article(g,id);revision(g,id,actor,'owner.publish',before,result);return result;
}
function finalizePublication(g,id,actor,channelId,messageId){const r=db.prepare(`UPDATE nx_news_articles SET status='published',published_channel_id=?,published_message_id=?,published_at=?,updated_at=? WHERE guild_id=? AND id=? AND status='publishing'`).run(gid(channelId),gid(messageId),now(),now(),gid(g),Number(id));if(!r.changes)throw Error('Não foi possível registrar publicação.');revision(g,id,actor,'published',null,article(g,id));return article(g,id);}
function undoPublication(g,id,actor,restore='approved'){const original=['draft','changes','pending','approved'].includes(restore)?restore:'approved';db.prepare("UPDATE nx_news_articles SET status=? WHERE guild_id=? AND id=? AND status='publishing'").run(original,gid(g),Number(id));audit(g,actor,'article',id,'publish.error');}
function activeSeason(g){let s=db.prepare("SELECT * FROM nx_sports_seasons WHERE guild_id=? AND status='active' ORDER BY id DESC LIMIT 1").get(gid(g));if(s)return s;
 db.prepare('INSERT INTO nx_sports_seasons(guild_id,name,created_at) VALUES(?,?,?)').run(gid(g),'Temporada 1',now());return db.prepare("SELECT * FROM nx_sports_seasons WHERE guild_id=? AND status='active' ORDER BY id DESC LIMIT 1").get(gid(g));}
function createSeason(g,actor,name){const t=db.transaction(()=>{db.prepare("UPDATE nx_sports_seasons SET status='closed' WHERE guild_id=? AND status='active'").run(gid(g));const id=db.prepare('INSERT INTO nx_sports_seasons(guild_id,name,created_at) VALUES(?,?,?)').run(gid(g),required(name,80,'Temporada',3),now()).lastInsertRowid;audit(g,actor,'season',id,'create');return activeSeason(g);});return t();}
const listAthletes=g=>db.prepare('SELECT * FROM nx_athletes WHERE guild_id=? ORDER BY display_name COLLATE NOCASE LIMIT 300').all(gid(g));
function upsertAthlete(g,actor,v){const userId=required(v.userId,22,'ID Discord',15);if(!/^\d{15,22}$/.test(userId))throw Error('Informe o ID Discord do atleta.');const sport=required(v.sport,50,'Modalidade',2).toLowerCase();const display=required(v.displayName,90,'Atleta',2);
 const avatar=imageUrl(v.avatarUrl),team=optional(v.team,90,'Time'),cls=optional(v.className,50,'Turma');
 db.prepare(`INSERT INTO nx_athletes(guild_id,user_id,display_name,sport,team,class_name,avatar_url,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
 ON CONFLICT(guild_id,user_id,sport) DO UPDATE SET display_name=excluded.display_name,team=excluded.team,class_name=excluded.class_name,avatar_url=excluded.avatar_url,updated_at=excluded.updated_at`).run(gid(g),userId,display,sport,team,cls,avatar,now(),now());
 const athlete=db.prepare('SELECT * FROM nx_athletes WHERE guild_id=? AND user_id=? AND sport=?').get(gid(g),userId,sport);audit(g,actor,'athlete',athlete.id,'upsert');return athlete;}
function registerEvent(g,actor,v){const season=activeSeason(g);const sport=required(v.sport,50,'Modalidade',2).toLowerCase();const title=required(v.title,120,'Evento',4);
 const participants=v.participants;if(!Array.isArray(participants)||participants.length<1||participants.length>40)throw Error('O evento precisa de 1 a 40 atletas.');
 const dedup=new Set();const entries=participants.map(p=>{const id=Number(p.athleteId);if(!Number.isSafeInteger(id)||dedup.has(id))throw Error('Atleta duplicado ou inválido.');dedup.add(id);const a=db.prepare('SELECT id,sport FROM nx_athletes WHERE guild_id=? AND id=?').get(gid(g),id);if(!a||a.sport!==sport)throw Error('Atleta não pertence a esta modalidade/servidor.');return {id,participation:1,win:p.win===true?1:0,mvp:p.mvp===true?1:0};});
 const key=required(v.requestId,100,'ID da operação',8);const happened=Number(v.occurredAt)||now();if(!Number.isFinite(happened)||happened<0||happened>now()+86400000)throw Error('Data do evento inválida.');
 return db.transaction(()=>{const exist=db.prepare('SELECT * FROM nx_sports_events WHERE guild_id=? AND idempotency_key=?').get(gid(g),key);if(exist)return {...exist,alreadyRegistered:true};
 const id=db.prepare('INSERT INTO nx_sports_events(guild_id,season_id,sport,title,result,occurred_at,registered_by,created_at,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?)').run(gid(g),season.id,sport,title,optional(v.result,250,'Resultado'),happened,gid(actor),now(),key).lastInsertRowid;
 for(const p of entries)db.prepare('INSERT INTO nx_sports_scores(guild_id,event_id,athlete_id,participation,win,mvp,points) VALUES(?,?,?,?,?,?,?)').run(gid(g),id,p.id,1,p.win,p.mvp,5+(p.win?15:0)+(p.mvp?12:0));
 audit(g,actor,'sports-event',id,'register');return db.prepare('SELECT * FROM nx_sports_events WHERE guild_id=? AND id=?').get(gid(g),id);})();}
function leaderboard(g,sport='',seasonId=null){const s=seasonId?Number(seasonId):activeSeason(g).id;
 return db.prepare(`SELECT a.id,a.user_id,a.display_name,a.sport,a.team,a.class_name,a.avatar_url,
 COALESCE(SUM(sc.points),0) AS points,COALESCE(SUM(sc.win),0) AS wins,
 COALESCE(SUM(sc.mvp),0) AS mvps,COUNT(sc.event_id) AS events
 FROM nx_athletes a LEFT JOIN nx_sports_scores sc ON sc.guild_id=a.guild_id AND sc.athlete_id=a.id AND sc.event_id IN (SELECT id FROM nx_sports_events WHERE guild_id=a.guild_id AND season_id=?)
 WHERE a.guild_id=? AND (?='' OR a.sport=?)
 GROUP BY a.id ORDER BY points DESC,wins DESC,mvps DESC,a.display_name COLLATE NOCASE ASC LIMIT 200`).all(s,gid(g),sport,sport)
 .map(x=>x);}
function recentEvents(g){return db.prepare('SELECT * FROM nx_sports_events WHERE guild_id=? ORDER BY occurred_at DESC LIMIT 30').all(gid(g));}
module.exports={archiveArticle,restoreArticle,deleteArticles,reopenArticle,beginOwnerPublication,copyArticle,articleRevisions,setAudience,scheduleArticle,cancelSchedule,scheduledDue,beginScheduled,undoScheduled,published,publicArticles,db,officialClubs,updateClub,articles,article,settings,setSettings,createArticle,updateArticle,articleStatus,finalizePublication,undoPublication,categories,activeSeason,createSeason,listAthletes,upsertAthlete,registerEvent,leaderboard,recentEvents,imageUrl};
