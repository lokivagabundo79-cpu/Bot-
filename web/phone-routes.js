'use strict';
// Nexora Phone - Discord Activity API. Only the OAuth authenticated user can access data.
const crypto = require('node:crypto');
const core = require('../../database');
const social = require('../kurogram-next/database');
const db = social.db;
const kurogram = require('../../commands/kurogram');
const organizationDb = require('../organizations/database');
const eventDb = require('../events/database');
const games = require('./phone-games');
const sessions = new Map();
const messageCooldown = new Map();

// Only additive tables; never modifies existing Kurogram records.
db.exec(`
CREATE TABLE IF NOT EXISTS nexora_phone_users (
  guild_id TEXT NOT NULL, user_id TEXT NOT NULL,
  phone_number TEXT NOT NULL, theme TEXT NOT NULL DEFAULT 'violet',
  created_at INTEGER NOT NULL, PRIMARY KEY (guild_id, user_id),
  UNIQUE (guild_id, phone_number)
);
CREATE TABLE IF NOT EXISTS nexora_phone_contacts (
  guild_id TEXT NOT NULL, user_id TEXT NOT NULL, contact_id TEXT NOT NULL,
  added_at INTEGER NOT NULL, PRIMARY KEY (guild_id,user_id,contact_id)
);
CREATE INDEX IF NOT EXISTS idx_phone_contacts_user ON nexora_phone_contacts(guild_id,user_id);
CREATE TABLE IF NOT EXISTS nexora_phone_notes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL,
 title TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_phone_notes_owner ON nexora_phone_notes(guild_id,user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS nexora_phone_share_rooms (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL, owner_id TEXT NOT NULL, title TEXT NOT NULL,
  meeting_url TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  closed_at INTEGER DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_phone_share_active ON nexora_phone_share_rooms(guild_id, owner_id, expires_at);
CREATE TABLE IF NOT EXISTS nexora_phone_share_invites (
  room_id TEXT NOT NULL, guild_id TEXT NOT NULL, invitee_id TEXT NOT NULL,
  invited_at INTEGER NOT NULL, PRIMARY KEY(room_id,invitee_id)
);
CREATE INDEX IF NOT EXISTS idx_phone_share_invited ON nexora_phone_share_invites(guild_id, invitee_id);

CREATE TABLE IF NOT EXISTS nexora_phone_appointments (
 id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL,
 title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', scheduled_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nexora_phone_appointments_owner ON nexora_phone_appointments(guild_id,user_id,scheduled_at);
CREATE TABLE IF NOT EXISTS nexora_phone_saved_posts (
 guild_id TEXT NOT NULL, user_id TEXT NOT NULL, post_id INTEGER NOT NULL, saved_at INTEGER NOT NULL,
 PRIMARY KEY (guild_id,user_id,post_id)
);
`);

const ID = /^\d{15,22}$/;
const THEMES = new Set(['violet','sakura','midnight']);
// Nexora Phone organizes external meeting invitations. Video is never captured,
// routed, embedded or relayed by this bot or the Discord Activity.
const SHARE_ENABLED = process.env.NEXORA_SHARE_ENABLED !== 'false';
function shareProvider() {
  try {
    const provider = new URL(process.env.NEXORA_SHARE_PROVIDER || 'https://meet.jit.si');
    if(provider.protocol !== 'https:' || provider.username || provider.password || provider.search || provider.hash) return null;
    return provider.origin + provider.pathname.replace(/\/+$/, '');
  } catch { return null; }
}
function shareRow(row, ownerId) {
  return {
    id:row.id, title:row.title, link:row.meeting_url,
    createdAt:row.created_at, expiresAt:row.expires_at,
    mine:row.owner_id===ownerId, owner:row.owner_id,
  };
}

const now = () => Date.now();
const bad = (res, json, status, error) => json(res,status,{ok:false,error});
const clean = (value, max=80) => String(value||'').trim().slice(0,max);

function sessionFor(req) {
  const bearer = String(req.headers.authorization||'').match(/^Bearer\s+(\S+)$/i)?.[1] || '';
  if (!bearer) return null;
  const session = sessions.get(bearer);
  if (!session || session.expires <= now()) { sessions.delete(bearer); return null; }
  return session;
}
function sweep() {
  for (const [key, session] of sessions) if (session.expires <= now()) sessions.delete(key);
  while (sessions.size > 15000) sessions.delete(sessions.keys().next().value);
}
function getOrCreatePhone(guildId,userId) {
  let existing = db.prepare('SELECT * FROM nexora_phone_users WHERE guild_id=? AND user_id=?').get(guildId,userId);
  if (existing) return existing;
  for (let i=0;i<12;i++) {
    const number='09'+String(crypto.randomInt(0,100_000_000)).padStart(8,'0');
    try { db.prepare('INSERT INTO nexora_phone_users(guild_id,user_id,phone_number,theme,created_at) VALUES(?,?,?,?,?)').run(guildId,userId,number,'violet',now()); break; }
    catch(e) { if (!String(e?.code||'').includes('SQLITE_CONSTRAINT')) throw e; }
  }
  existing=db.prepare('SELECT * FROM nexora_phone_users WHERE guild_id=? AND user_id=?').get(guildId,userId);
  if(!existing) throw new Error('Não foi possível gerar número de telefone.');
  return existing;
}
function profile(guildId, userId) {
  const p = core.kurogramGetProfile(guildId,userId);
  if (!p) return {userId,username:'sem-perfil',displayName:'Sem perfil Kurogram',avatarUrl:null,bio:''};
  return {userId,username:p.username,displayName:p.display_name||p.username,avatarUrl:p.avatar_url||null,bio:p.bio||''};
}
function phoneContact(guildId,userId) {
  const p=profile(guildId,userId);
  const number=db.prepare('SELECT phone_number FROM nexora_phone_users WHERE guild_id=? AND user_id=?').get(guildId,userId)?.phone_number || null;
  return {...p,number};
}
function decoratePost(guildId,viewerId,p) {
  const owner=profile(guildId,p.user_id);
  const media=social.getPostMedia(guildId,p.id);
  const imgs=media.length?media.map(m=>({url:m.media_url,type:m.media_type||'image'})):[{url:p.image_url,type:p.media_type||'image'}];
  return {id:p.id,owner,caption:p.caption||'',createdAt:p.created_at,media:imgs,location:social.getPostLocation(guildId,p.id),likes:core.kurogramCountDisplayedLikes(guildId,p.id),liked:core.kurogramHasLiked(guildId,p.id,viewerId),saved:!!db.prepare('SELECT 1 FROM nexora_phone_saved_posts WHERE guild_id=? AND user_id=? AND post_id=?').get(guildId,viewerId,p.id),channelId:p.channel_id,messageId:p.message_id};
}
async function readJson(req,max=16000) {
  return await new Promise((resolve,reject)=>{
    let text='',size=0;
    req.on('data',chunk=>{size+=chunk.length;if(size>max){reject(Object.assign(new Error('Dados muito grandes.'),{status:413}));req.destroy();return;}text+=chunk;});
    req.on('end',()=>{try{resolve(text?JSON.parse(text):{});}catch{reject(Object.assign(new Error('JSON inválido.'),{status:400}));}});
    req.on('error',reject);
  });
}
async function handle(req,res,client,pathname,url,{json}) {
  if (!pathname.startsWith('/api/phone/')) return false;
  if (pathname === '/api/phone/config') return false; // Public client ID only; auth stays required for other endpoints.
  const send=(status,payload)=>json(res,status,payload);
  if (req.method==='POST' && pathname==='/api/phone/token') {
    // Exchange Discord's single-use OAuth code server-side. Never trust a user ID from the browser.
    if(!process.env.CLIENT_ID||!process.env.DISCORD_CLIENT_SECRET) return bad(res,json,503,'Configure CLIENT_ID e DISCORD_CLIENT_SECRET nas variáveis da hospedagem.');
    const body=await readJson(req,2048);
    const code=clean(body.code,250);
    if(!code) return bad(res,json,400,'Código de autorização ausente.');
    const tokenResponse=await fetch('https://discord.com/api/v10/oauth2/token', {
      method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:process.env.CLIENT_ID,client_secret:process.env.DISCORD_CLIENT_SECRET,grant_type:'authorization_code',code}),
      signal:AbortSignal.timeout(9000)
    });
    if(!tokenResponse.ok) return bad(res,json,401,'Código OAuth inválido ou expirado.');
    const token=await tokenResponse.json();
    const userResponse=await fetch('https://discord.com/api/v10/users/@me', {headers:{authorization:`Bearer ${token.access_token}`},signal:AbortSignal.timeout(9000)});
    if(!userResponse.ok) return bad(res,json,401,'Não foi possível validar a identidade no Discord.');
    const user=await userResponse.json();
    if(!ID.test(String(user.id||''))) return bad(res,json,401,'Identidade inválida.');
    sweep();
    const session=crypto.randomBytes(32).toString('base64url');
    const expires=now()+Math.min(3600,Math.max(120,Number(token.expires_in)||1800))*1000;
    sessions.set(session,{userId:String(user.id),expires});
    return send(200,{ok:true,access_token:token.access_token,session,expiresAt:expires,user:{id:user.id,username:user.global_name||user.username}});
  }
  const session=sessionFor(req);
  if(!session) return bad(res,json,401,'Sessão do celular expirada. Abra o celular novamente.');
  const guildId=clean(url.searchParams.get('guildId'),32);
  let body={};
  if(['POST','PATCH','DELETE'].includes(req.method)) body=await readJson(req);
  const targetGuild=ID.test(String(guildId||body.guildId||''))?String(guildId||body.guildId):null;
  if(!targetGuild) return bad(res,json,400,'Abra o celular dentro de um servidor Discord.');
  const guild=client.guilds.cache.get(targetGuild);
  if(!guild) return bad(res,json,404,'O Nexora não está neste servidor.');
  // On every API request, verify the user is a current member of this guild.
  const member=await guild.members.fetch(session.userId).catch(()=>null);
  if(!member) return bad(res,json,403,'Você não faz parte deste servidor.');
  const uid=session.userId;
  const method=req.method;
  try {

    // An independent HTTPS meeting provider is opened outside the Discord Activity.
    // The Nexora Phone does not provide Discord screen sharing or live video.
    if (pathname.startsWith('/api/phone/share')) {
      if(!SHARE_ENABLED || !shareProvider())return bad(res,json,503,'Salas externas desativadas ou sem provedor HTTPS configurado.');
      if(method==='GET' && pathname==='/api/phone/share') {
        const owned=db.prepare(`SELECT * FROM nexora_phone_share_rooms WHERE guild_id=? AND owner_id=? AND closed_at IS NULL AND expires_at>? ORDER BY created_at DESC LIMIT 10`).all(targetGuild,uid,now());
        const invited=db.prepare(`SELECT r.* FROM nexora_phone_share_rooms r INNER JOIN nexora_phone_share_invites i ON i.room_id=r.id WHERE r.guild_id=? AND i.guild_id=? AND i.invitee_id=? AND r.closed_at IS NULL AND r.expires_at>? ORDER BY i.invited_at DESC LIMIT 20`).all(targetGuild,targetGuild,uid,now());
        return send(200,{ok:true,owned:owned.map(r=>({...shareRow(r,uid),invitedCount:db.prepare('SELECT COUNT(*) AS n FROM nexora_phone_share_invites WHERE room_id=?').get(r.id).n})),invited:invited.filter(r=>!social.isBlocked(targetGuild,uid,r.owner_id)).map(r=>({...shareRow(r,uid),host:phoneContact(targetGuild,r.owner_id)}))});
      }
      if(method==='POST' && pathname==='/api/phone/share') {
        const title=clean(body.title,75)||'Compartilhar tela';
        const count=db.prepare('SELECT COUNT(*) AS n FROM nexora_phone_share_rooms WHERE guild_id=? AND owner_id=? AND closed_at IS NULL AND expires_at>?').get(targetGuild,uid,now()).n;
        if(count>=2)return bad(res,json,429,'Limite de 2 salas simultâneas por pessoa.');
        const dayCount=db.prepare('SELECT COUNT(*) AS n FROM nexora_phone_share_rooms WHERE guild_id=? AND owner_id=? AND created_at>?').get(targetGuild,uid,now()-86400000).n;
        if(dayCount>=5)return bad(res,json,429,'Limite de 5 salas criadas em 24 horas.');
        const roomId=crypto.randomUUID();
        // 192 bits of entropy: invite URLs are hard to guess but are NOT an access-control system.
        const roomName='Nexora'+crypto.randomBytes(24).toString('hex');
        const link=shareProvider()+'/'+roomName;
        const created=now(),expiry=created+24*60*60*1000;
        db.prepare('INSERT INTO nexora_phone_share_rooms(id,guild_id,owner_id,title,meeting_url,created_at,expires_at) VALUES(?,?,?,?,?,?,?)').run(roomId,targetGuild,uid,title,link,created,expiry);
        return send(201,{ok:true,room:{id:roomId,title,link,createdAt:created,expiresAt:expiry,mine:true,owner:uid,invitedCount:0}});
      }
      const invite=pathname.match(/^\/api\/phone\/share\/([a-f0-9-]{36})\/invite$/);
      if(method==='POST'&&invite){
        const room=db.prepare('SELECT * FROM nexora_phone_share_rooms WHERE id=? AND guild_id=? AND owner_id=? AND closed_at IS NULL AND expires_at>?').get(invite[1],targetGuild,uid,now());
        if(!room)return bad(res,json,404,'Sala encerrada ou indisponível.');
        const recipientId=clean(body.targetId,32);
        if(!ID.test(recipientId)||recipientId===uid)return bad(res,json,400,'Escolha um contato válido.');
        if(social.isBlocked(targetGuild,uid,recipientId))return bad(res,json,403,'Contato bloqueado.');
        if(!db.prepare('SELECT 1 FROM nexora_phone_contacts WHERE guild_id=? AND user_id=? AND contact_id=?').get(targetGuild,uid,recipientId))return bad(res,json,403,'Convide apenas contatos salvos.');
        if(!await guild.members.fetch(recipientId).catch(()=>null))return bad(res,json,404,'Esse contato saiu do servidor.');
        if(!core.kurogramGetProfile(targetGuild,recipientId))return bad(res,json,404,'Perfil do contato indisponível.');
        const n=db.prepare('SELECT COUNT(*) AS n FROM nexora_phone_share_invites WHERE room_id=?').get(room.id).n;
        if(n>=10)return bad(res,json,429,'Limite de 10 convites por sala.');
        const result=db.prepare('INSERT OR IGNORE INTO nexora_phone_share_invites(room_id,guild_id,invitee_id,invited_at) VALUES(?,?,?,?)').run(room.id,targetGuild,recipientId,now());
        if(result.changes)core.kurogramCreateNotification(targetGuild,recipientId,'share',uid,null,`Convite para a sala ${room.title}. Abra Tela no /celular.`);
        return send(200,{ok:true,invited:result.changes>0});
      }
      const close=pathname.match(/^\/api\/phone\/share\/([a-f0-9-]{36})$/);
      if(method==='DELETE'&&close){
        const result=db.prepare('UPDATE nexora_phone_share_rooms SET closed_at=? WHERE id=? AND guild_id=? AND owner_id=? AND closed_at IS NULL').run(now(),close[1],targetGuild,uid);
        if(!result.changes)return bad(res,json,404,'Sala indisponível.');
        // This only removes the Nexora invitation; the external organizer must end the meeting separately.
        return send(200,{ok:true});
      }
      return bad(res,json,404,'Ação de sala desconhecida.');
    }
    if(pathname.startsWith('/api/phone/games/')) { const result=games.handle(targetGuild,uid,method,pathname,body); if(result) return send(200,result); return bad(res,json,404,'Jogo não encontrado.'); }
    // Read Kurogram notifications from the existing database; no invented alerts.
    if(method==='GET'&&pathname==='/api/phone/notifications') {
      const rows=core.kurogramGetNotifications(targetGuild,uid,50);
      return send(200,{ok:true,notifications:rows.map(n=>({id:n.id,type:n.type,content:n.content,actor:n.actor_id?phoneContact(targetGuild,n.actor_id):null,postId:n.post_id,read:!!n.read,createdAt:n.created_at})),unread:rows.filter(n=>!n.read).length});
    }
    if(method==='POST'&&pathname==='/api/phone/notifications/read') {
      const id=Number(body.id);
      if(body.all===true)core.kurogramMarkAllNotificationsRead(targetGuild,uid);
      else if(Number.isSafeInteger(id)&&id>0)core.kurogramMarkNotificationRead(targetGuild,id,uid);
      else return bad(res,json,400,'Notificação inválida.');
      return send(200,{ok:true});
    }
    const userProfileRoute=pathname.match(/^\/api\/phone\/profile\/(\d{15,22})$/);
    if(method==='GET'&&userProfileRoute){
      const target=userProfileRoute[1],p=core.kurogramGetProfile(targetGuild,target);
      if(!p||social.isBlocked(targetGuild,uid,target))return bad(res,json,404,'Perfil indisponível.');
      const canView=social.canViewProfile(targetGuild,uid,target),user=phoneContact(targetGuild,target);
      if(!canView){user.bio='';user.avatarUrl=null;}
      return send(200,{ok:true,user,private:!canView,following:core.kurogramIsFollowing(targetGuild,uid,target),followers:core.kurogramCountDisplayedFollowers(targetGuild,target),followingCount:core.kurogramCountFollowing(targetGuild,target),posts:canView?core.kurogramGetUserPosts(targetGuild,target,30).filter(x=>social.isPostVisible(targetGuild,x.id)).map(x=>decoratePost(targetGuild,uid,x)):[]});
    }
    const followRoute=pathname.match(/^\/api\/phone\/profile\/(\d{15,22})\/follow$/);
    if(followRoute&&['POST','DELETE'].includes(method)){
      const target=followRoute[1];
      if(target===uid)return bad(res,json,400,'Não é possível seguir a si mesmo.');
      if(!core.kurogramGetProfile(targetGuild,target)||social.isBlocked(targetGuild,uid,target))return bad(res,json,404,'Perfil indisponível.');
      if(method==='DELETE'){
        core.kurogramUnfollow(targetGuild,uid,target);
        db.prepare('DELETE FROM kurogram_follow_requests WHERE guild_id=? AND requester_id=? AND target_id=?').run(targetGuild,uid,target);
        return send(200,{ok:true,following:false});
      }
      const request=social.requestFollow(targetGuild,uid,target);
      if(request.blocked)return bad(res,json,403,'Não é possível seguir esse perfil.');
      if(request.private)return send(200,{ok:true,requested:true,following:false});
      const created=core.kurogramFollow(targetGuild,uid,target);
      if(created)core.kurogramCreateNotification(targetGuild,target,'follow',uid,null,'Começou a seguir você.');
      return send(200,{ok:true,following:true});
    }
    // Post detail and comments respect the same social visibility rules as the public feed.
    const commentsRoute=pathname.match(/^\/api\/phone\/posts\/(\d+)\/comments$/);
    if(commentsRoute && ['GET','POST'].includes(method)) {
      const id=Number(commentsRoute[1]);
      const post=core.kurogramGetPost(targetGuild,id);
      if(!post||!social.isPostVisible(targetGuild,id)||!social.canViewProfile(targetGuild,uid,post.user_id))return bad(res,json,404,'Publicação indisponível.');
      if(method==='POST') {
        const content=clean(body.content,500);
        if(!content)return bad(res,json,400,'Escreva um comentário.');
        const review=social.moderateText(targetGuild,uid,content);
        if(!review.ok)return bad(res,json,403,review.reason||'Comentário recusado.');
        const latest=db.prepare('SELECT created_at FROM kurogram_comments WHERE guild_id=? AND post_id=? AND user_id=? ORDER BY created_at DESC LIMIT 1').get(targetGuild,id,uid);
        if(latest && now()-Number(latest.created_at)<2500)return bad(res,json,429,'Aguarde antes de comentar novamente.');
        core.kurogramAddComment(targetGuild,id,uid,content);
        if(post.user_id!==uid)core.kurogramCreateNotification(targetGuild,post.user_id,'comment',uid,id,content.slice(0,160));
      }
      const comments=core.kurogramGetComments(targetGuild,id,60).map(c=>({id:c.id,content:c.content,createdAt:c.created_at,owner:phoneContact(targetGuild,c.user_id),own:c.user_id===uid}));
      return send(200,{ok:true,comments});
    }
    const recovery=pathname.match(/^\/api\/phone\/posts\/(\d+)\/recover-media$/);
    if(method==='POST'&&recovery) {
      const id=Number(recovery[1]), post=core.kurogramGetPost(targetGuild,id);
      if(!post||!social.isPostVisible(targetGuild,id)||!social.canViewProfile(targetGuild,uid,post.user_id))return bad(res,json,404,'Publicação indisponível.');
      if(!ID.test(String(post.channel_id||''))||!ID.test(String(post.message_id||'')))return bad(res,json,404,'Mídia original não localizada.');
      const channel=await guild.channels.fetch(post.channel_id).catch(()=>null);
      const message=channel?.messages?.fetch?await channel.messages.fetch(post.message_id).catch(()=>null):null;
      if(!message)return bad(res,json,404,'Publicação original indisponível no Discord.');
      const attached=[...message.attachments.values()]
        .filter(a=>a.contentType?.startsWith('image/')||a.contentType?.startsWith('video/'))
        .slice(0,10).map(a=>({url:a.url,type:a.contentType.startsWith('video/')?'video':'image'}));
      const embeds=message.embeds.flatMap(e=>[
        e.image?.proxyURL||e.image?.url?{url:e.image?.proxyURL||e.image?.url,type:'image'}:null,
        e.video?.proxyURL||e.video?.url?{url:e.video?.proxyURL||e.video?.url,type:'video'}:null
      ]).filter(Boolean);
      const repaired=[...attached,...embeds].filter(m=>/^https:\/\//i.test(m.url||'')).slice(0,10);
      if(!repaired.length)return bad(res,json,404,'A publicação original não contém mídia recuperável.');
      return send(200,{ok:true,media:repaired});
    }
    if(method==='GET'&&pathname==='/api/phone/saved') {
      const rows=db.prepare(`SELECT p.* FROM nexora_phone_saved_posts s JOIN kurogram_posts p ON p.guild_id=s.guild_id AND p.id=s.post_id WHERE s.guild_id=? AND s.user_id=? ORDER BY s.saved_at DESC LIMIT 50`).all(targetGuild,uid);
      return send(200,{ok:true,posts:rows.filter(p=>social.isPostVisible(targetGuild,p.id)&&social.canViewProfile(targetGuild,uid,p.user_id)).map(p=>decoratePost(targetGuild,uid,p))});
    }
    const savedRoute=pathname.match(/^\/api\/phone\/saved\/(\d+)$/);
    if(savedRoute&&['POST','DELETE'].includes(method)){
      const id=Number(savedRoute[1]),post=core.kurogramGetPost(targetGuild,id);
      if(!post||!social.isPostVisible(targetGuild,id)||!social.canViewProfile(targetGuild,uid,post.user_id))return bad(res,json,404,'Publicação indisponível.');
      if(method==='POST')db.prepare('INSERT OR IGNORE INTO nexora_phone_saved_posts(guild_id,user_id,post_id,saved_at) VALUES(?,?,?,?)').run(targetGuild,uid,id,now());
      else db.prepare('DELETE FROM nexora_phone_saved_posts WHERE guild_id=? AND user_id=? AND post_id=?').run(targetGuild,uid,id);
      return send(200,{ok:true,saved:method==='POST'});
    }
    if(method==='GET'&&pathname==='/api/phone/notes'){
      const notes=db.prepare('SELECT id,title,content,pinned,created_at AS createdAt,updated_at AS updatedAt FROM nexora_phone_notes WHERE guild_id=? AND user_id=? ORDER BY pinned DESC,updated_at DESC LIMIT 100').all(targetGuild,uid);
      return send(200,{ok:true,notes});
    }
    if(method==='POST'&&pathname==='/api/phone/notes'){
      const title=clean(body.title,80),content=clean(body.content,5000);
      if(!title)return bad(res,json,400,'Dê um título à nota.');
      const count=db.prepare('SELECT COUNT(*) n FROM nexora_phone_notes WHERE guild_id=? AND user_id=?').get(targetGuild,uid).n;
      if(count>=100)return bad(res,json,400,'Limite de 100 notas.');
      const id=db.prepare('INSERT INTO nexora_phone_notes(guild_id,user_id,title,content,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(targetGuild,uid,title,content,now(),now()).lastInsertRowid;
      return send(201,{ok:true,id:Number(id)});
    }
    const noteRoute=pathname.match(/^\/api\/phone\/notes\/(\d+)$/);
    if(noteRoute&&['PATCH','DELETE'].includes(method)){
      const id=Number(noteRoute[1]);
      if(method==='DELETE')db.prepare('DELETE FROM nexora_phone_notes WHERE id=? AND guild_id=? AND user_id=?').run(id,targetGuild,uid);
      else {
        const note=db.prepare('SELECT * FROM nexora_phone_notes WHERE id=? AND guild_id=? AND user_id=?').get(id,targetGuild,uid);
        if(!note)return bad(res,json,404,'Nota não encontrada.');
        const title=clean(body.title??note.title,80),content=clean(body.content??note.content,5000);
        if(!title)return bad(res,json,400,'Título obrigatório.');
        db.prepare('UPDATE nexora_phone_notes SET title=?,content=?,pinned=?,updated_at=? WHERE id=? AND guild_id=? AND user_id=?').run(title,content,body.pinned===undefined?note.pinned:(body.pinned?1:0),now(),id,targetGuild,uid);
      }
      return send(200,{ok:true});
    }
    // Public RP events are the same records already used by the Discord bot.
    if(method==='GET'&&pathname==='/api/phone/agenda'){
      const events=eventDb.listEvents(targetGuild,60).filter(e=>Number(e.scheduled_at)>=now()-86400000).map(e=>({id:e.id,title:e.title,details:e.description,at:e.scheduled_at,source:'server'}));
      const personal=db.prepare('SELECT id,title,details,scheduled_at AS at FROM nexora_phone_appointments WHERE guild_id=? AND user_id=? AND scheduled_at>=? ORDER BY scheduled_at ASC LIMIT 100').all(targetGuild,uid,now()-86400000).map(e=>({...e,source:'personal'}));
      return send(200,{ok:true,events:[...events,...personal].sort((a,b)=>a.at-b.at)});
    }
    if(method==='POST'&&pathname==='/api/phone/agenda'){
      const title=clean(body.title,100),details=clean(body.details,600),at=Number(body.at);
      if(!title||!Number.isSafeInteger(at)||at<now()-60000||at>now()+366*86400000)return bad(res,json,400,'Preencha título e data válida, até um ano à frente.');
      const count=db.prepare('SELECT COUNT(*) n FROM nexora_phone_appointments WHERE guild_id=? AND user_id=?').get(targetGuild,uid).n;
      if(count>=100)return bad(res,json,400,'Limite de 100 compromissos.');
      const id=db.prepare('INSERT INTO nexora_phone_appointments(guild_id,user_id,title,details,scheduled_at,created_at) VALUES(?,?,?,?,?,?)').run(targetGuild,uid,title,details,at,now()).lastInsertRowid;
      return send(201,{ok:true,id:Number(id)});
    }
    const personalAgenda=pathname.match(/^\/api\/phone\/agenda\/(\d+)$/);
    if(method==='DELETE'&&personalAgenda){db.prepare('DELETE FROM nexora_phone_appointments WHERE id=? AND guild_id=? AND user_id=?').run(Number(personalAgenda[1]),targetGuild,uid);return send(200,{ok:true});}
    if(method==='GET'&&pathname==='/api/phone/organizations'){
      const isStaff=member.permissions?.has?.('ManageGuild')||false;
      const organizations=organizationDb.listOrganizations(targetGuild).filter(o=>o.visibility==='public'||isStaff||o.leader_id===uid||o.co_leader_id===uid||['active','away'].includes(organizationDb.getMember(targetGuild,o.id,uid)?.status));
      return send(200,{ok:true,organizations:organizations.slice(0,80).map(o=>({id:o.id,name:o.name,type:o.type,description:o.description,status:o.status,logoUrl:o.logo_url,bannerUrl:o.banner_url,recruitment:o.recruitment_status,location:o.location,leaderId:o.leader_id,visibility:o.visibility}))});
    }
    if(method==='GET'&&pathname==='/api/phone/me') {
      const p=getOrCreatePhone(targetGuild,uid);
      return send(200,{ok:true,phone:{number:p.phone_number,theme:p.theme},user:{...phoneContact(targetGuild,uid),discordName:member.displayName},guild:{id:guild.id,name:guild.name}});
    }
    if(method==='GET'&&pathname==='/api/phone/feed') {
      const mode=['recent','trending','following'].includes(url.searchParams.get('mode'))?url.searchParams.get('mode'):'recent';
      const posts=social.feed(targetGuild,uid,mode,30).map(p=>decoratePost(targetGuild,uid,p));
      return send(200,{ok:true,posts});
    }
    if(method==='GET'&&pathname==='/api/phone/gallery') {
      const rows=core.kurogramGetUserPosts(targetGuild,uid,50).filter(p=>social.isPostVisible(targetGuild,p.id));
      return send(200,{ok:true,posts:rows.map(p=>decoratePost(targetGuild,uid,p))});
    }
    if(method==='POST'&&pathname.match(/^\/api\/phone\/like\/\d+$/)) {
      const id=Number(pathname.split('/').at(-1));
      const p=core.kurogramGetPost(targetGuild,id);
      if(!p||!social.isPostVisible(targetGuild,id)||!social.canViewProfile(targetGuild,uid,p.user_id))return bad(res,json,404,'Publicação não encontrada.');
      const liked=core.kurogramHasLiked(targetGuild,id,uid);
      if(liked) core.kurogramUnlikePost(targetGuild,id,uid); else { const added=core.kurogramLikePost(targetGuild,id,uid); if(added&&p.user_id!==uid)core.kurogramCreateNotification(targetGuild,p.user_id,'like',uid,id,'Curtiu sua publicação.'); }
      // Synchronize the public Discord post; failure is non-fatal (e.g. post deleted).
      await kurogram.helpers.refreshPostById(client,targetGuild,id).catch(()=>false);
      return send(200,{ok:true,liked:!liked,likes:core.kurogramCountDisplayedLikes(targetGuild,id)});
    }
    if(method==='GET'&&pathname==='/api/phone/contacts') {
      const rows=db.prepare('SELECT contact_id FROM nexora_phone_contacts WHERE guild_id=? AND user_id=? ORDER BY added_at DESC LIMIT 150').all(targetGuild,uid);
      return send(200,{ok:true,contacts:rows.map(x=>phoneContact(targetGuild,x.contact_id)).filter(x=>!social.isBlocked(targetGuild,uid,x.userId))});
    }
    if(method==='GET'&&pathname==='/api/phone/directory') {
      const q=clean(url.searchParams.get('q'),50);
      const profiles=q?core.kurogramListProfiles(targetGuild,{query:q,limit:25}):[];
      return send(200,{ok:true,profiles:profiles.filter(p=>p.user_id!==uid&&!social.isBlocked(targetGuild,uid,p.user_id)).map(p=>phoneContact(targetGuild,p.user_id))});
    }
    if(method==='POST'&&pathname==='/api/phone/contacts') {
      const targetId=clean(body.targetId,32);
      if(!ID.test(targetId)||targetId===uid)return bad(res,json,400,'Contato inválido.');
      if(!core.kurogramGetProfile(targetGuild,targetId)||social.isBlocked(targetGuild,uid,targetId))return bad(res,json,404,'Esse perfil não está disponível.');
      if(!await guild.members.fetch(targetId).catch(()=>null))return bad(res,json,404,'A pessoa não está neste servidor.');
      const count=db.prepare('SELECT COUNT(*) AS n FROM nexora_phone_contacts WHERE guild_id=? AND user_id=?').get(targetGuild,uid)?.n||0;
      if(count>=150)return bad(res,json,400,'Limite de 150 contatos atingido.');
      db.prepare('INSERT OR IGNORE INTO nexora_phone_contacts(guild_id,user_id,contact_id,added_at) VALUES(?,?,?,?)').run(targetGuild,uid,targetId,now());
      return send(200,{ok:true,contact:phoneContact(targetGuild,targetId)});
    }
    if(method==='DELETE'&&/^\/api\/phone\/contacts\/\d{15,22}$/.test(pathname)) {
      const target=pathname.split('/').at(-1);
      db.prepare('DELETE FROM nexora_phone_contacts WHERE guild_id=? AND user_id=? AND contact_id=?').run(targetGuild,uid,target);
      return send(200,{ok:true});
    }
    if(method==='GET'&&pathname==='/api/phone/inbox') {
      // Use both incoming and outgoing Kurogram messages so new chats appear immediately.
      const rows=db.prepare(`SELECT m.* FROM kurogram_messages m WHERE m.guild_id=? AND (m.sender_id=? OR m.recipient_id=?) ORDER BY m.created_at DESC LIMIT 200`).all(targetGuild,uid,uid);
      const seen=new Set();
      const chats=[];
      for(const m of rows){const other=m.sender_id===uid?m.recipient_id:m.sender_id;if(seen.has(other)||social.isBlocked(targetGuild,uid,other))continue;seen.add(other);chats.push({user:phoneContact(targetGuild,other),preview:m.content,lastAt:m.created_at,unread:m.recipient_id===uid&&!m.read}); if(chats.length>=40)break;}
      return send(200,{ok:true,chats});
    }
    const conversation=pathname.match(/^\/api\/phone\/conversation\/(\d{15,22})$/);
    if(method==='GET'&&conversation){
      const target=conversation[1];
      if(social.isBlocked(targetGuild,uid,target))return bad(res,json,403,'Contato bloqueado.');
      const messages=social.conversation(targetGuild,uid,target,70);
      social.markMessagesRead(targetGuild,uid,target);
      return send(200,{ok:true,other:phoneContact(targetGuild,target),messages:messages.map(m=>({id:m.id,own:m.sender_id===uid,content:m.content,createdAt:m.created_at}))});
    }
    if(method==='POST'&&pathname==='/api/phone/message'){
      const target=clean(body.targetId,32),content=clean(body.content,1500);
      if(!ID.test(target)||target===uid||!content)return bad(res,json,400,'Contato ou mensagem inválida.');
      if(!core.kurogramGetProfile(targetGuild,target))return bad(res,json,404,'O destinatário não tem perfil no Kurogram.');
      const recipient=await guild.members.fetch(target).catch(()=>null);
      if(!recipient)return bad(res,json,404,'O destinatário não faz parte deste servidor.');
      const rateKey=`${targetGuild}:${uid}`;
      if(now()-(messageCooldown.get(rateKey)||0)<1800)return bad(res,json,429,'Aguarde um instante antes de mandar outra mensagem.');
      const id=social.sendMessage(targetGuild,uid,target,content);
      core.kurogramCreateNotification(targetGuild,target,'message',uid,null,'Você recebeu uma mensagem.');
      messageCooldown.set(rateKey,now());
      if(messageCooldown.size>5000)messageCooldown.clear();
      return send(201,{ok:true,id});
    }
    if(method==='PATCH'&&pathname==='/api/phone/settings'){
      const theme=clean(body.theme,20);
      if(!THEMES.has(theme))return bad(res,json,400,'Tema inválido.');
      db.prepare('UPDATE nexora_phone_users SET theme=? WHERE guild_id=? AND user_id=?').run(theme,targetGuild,uid);
      return send(200,{ok:true,theme});
    }
    return bad(res,json,404,'Função indisponível.');
  }catch(error){
    if(/desativad|bloquead|não aceita|duplicad|privad/i.test(error.message||''))return bad(res,json,403,error.message);
    console.error('[nexora-phone]', error);
    return bad(res,json,500,'Não foi possível completar a operação no celular.');
  }
}
module.exports={handle};
