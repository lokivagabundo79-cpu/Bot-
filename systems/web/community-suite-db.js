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
const categories=Object.freeze(['Notícia','Entrevista','Esportes','Evento','Comunicado','Coluna','Opinião','Urgente']);
function articleInput(v){const category=optional(v.category??'Notícia',30,'Categoria')||'Notícia';if(!categories.includes(category))throw Error('Categoria não suportada.');return {title:required(v.title,160,'Título',5),subtitle:optional(v.subtitle,260,'Subtítulo'),body:required(v.body,12000,'Texto',30),cover:imageUrl(v.coverUrl),category,clubId:v.clubProposalId?Number(v.clubProposalId):null};}
function article(g,id){return db.prepare('SELECT * FROM nx_news_articles WHERE guild_id=? AND id=?').get(gid(g),Number(id));}
function articles(g,status='',limit=100){return status?db.prepare('SELECT * FROM nx_news_articles WHERE guild_id=? AND status=? ORDER BY updated_at DESC LIMIT ?').all(gid(g),status,limit):db.prepare('SELECT * FROM nx_news_articles WHERE guild_id=? ORDER BY updated_at DESC LIMIT ?').all(gid(g),limit);}
function settings(g){return db.prepare('SELECT * FROM nx_news_settings WHERE guild_id=?').get(gid(g))||{channel_id:'',approval_required:1};}
function setSettings(g,actor,values){const channel=optional(values.channelId,32,'Canal'); if(channel && !/^\d{15,22}$/.test(channel))throw Error('ID do canal inválido.'); db.prepare(`INSERT INTO nx_news_settings(guild_id,channel_id,updated_at) VALUES(?,?,?) ON CONFLICT(guild_id) DO UPDATE SET channel_id=excluded.channel_id,updated_at=excluded.updated_at`).run(gid(g),channel,now());audit(g,actor,'news-settings',g,'settings.update');return settings(g);}
function revision(g,id,actor,event,before,after){db.prepare('INSERT INTO nx_news_revisions(guild_id,article_id,actor_id,event,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?)').run(gid(g),Number(id),gid(actor),event,before?JSON.stringify(before):null,after?JSON.stringify(after):null,now());audit(g,actor,'article',id,event);}
function createArticle(g,actor,v){const x=articleInput(v);if(x.clubId&&!officialClubs(g).some(c=>c.id===x.clubId))throw Error('Clube vinculado não está aprovado.');
 const t=now();const r=db.prepare(`INSERT INTO nx_news_articles(guild_id,author_id,title,subtitle,body,cover_url,category,club_proposal_id,created_at,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?)`).run(gid(g),gid(actor),x.title,x.subtitle,x.body,x.cover,x.category,x.clubId,t,t);
 const a=article(g,r.lastInsertRowid);revision(g,a.id,actor,'create',null,a);return a;}
function updateArticle(g,id,actor,v){const before=article(g,id);if(!before)throw Error('Matéria não encontrada.');if(!['draft','changes'].includes(before.status))throw Error('Esta matéria precisa voltar a rascunho antes de ser editada.');
 const x=articleInput(v);if(x.clubId&&!officialClubs(g).some(c=>c.id===x.clubId))throw Error('Clube vinculado não está aprovado.');
 db.prepare(`UPDATE nx_news_articles SET title=?,subtitle=?,body=?,cover_url=?,category=?,club_proposal_id=?,updated_at=? WHERE guild_id=? AND id=?`).run(x.title,x.subtitle,x.body,x.cover,x.category,x.clubId,now(),gid(g),Number(id));const after=article(g,id);revision(g,id,actor,'edit',before,after);return after;}
function articleStatus(g,id,actor,status,note=''){
 const before=article(g,id);if(!before)throw Error('Matéria não encontrada.');
 const allowed={submit:['draft','changes'],approve:['pending'],return:['pending','approved'],publish:['approved']};
 if(!allowed[status]||!allowed[status].includes(before.status))throw Error(`Ação não disponível no status atual (${before.status}).`);
 const next={submit:'pending',approve:'approved',return:'changes',publish:'publishing'}[status];
 if(status==='return'&&!String(note||'').trim())throw Error('Explique as correções necessárias.');
 const r=db.prepare(`UPDATE nx_news_articles SET status=?,review_note=?,reviewed_by=?,updated_at=? WHERE guild_id=? AND id=? AND status=?`).run(next,optional(note,800,'Observação'),gid(actor),now(),gid(g),Number(id),before.status);
 if(r.changes!==1)throw Error('A matéria foi alterada por outra pessoa. Atualize a página.');const after=article(g,id);revision(g,id,actor,status,before,after);return after;
}
function finalizePublication(g,id,actor,channelId,messageId){const r=db.prepare(`UPDATE nx_news_articles SET status='published',published_channel_id=?,published_message_id=?,published_at=?,updated_at=? WHERE guild_id=? AND id=? AND status='publishing'`).run(gid(channelId),gid(messageId),now(),now(),gid(g),Number(id));if(!r.changes)throw Error('Não foi possível registrar publicação.');revision(g,id,actor,'published',null,article(g,id));return article(g,id);}
function undoPublication(g,id,actor){db.prepare("UPDATE nx_news_articles SET status='approved' WHERE guild_id=? AND id=? AND status='publishing'").run(gid(g),Number(id));audit(g,actor,'article',id,'publish.error');}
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
module.exports={db,officialClubs,updateClub,articles,article,settings,setSettings,createArticle,updateArticle,articleStatus,finalizePublication,undoPublication,categories,activeSeason,createSeason,listAthletes,upsertAthlete,registerEvent,leaderboard,recentEvents,imageUrl};
