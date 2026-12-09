require('dotenv').config({ quiet:true });
const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.join(__dirname, '..', '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive:true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, 'pontos.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS kurogram_profile_meta (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  privacy TEXT NOT NULL DEFAULT 'public',
  pronouns TEXT DEFAULT '',
  status_text TEXT DEFAULT '',
  location_text TEXT DEFAULT '',
  music_url TEXT DEFAULT '',
  theme TEXT DEFAULT 'default',
  comments_mode TEXT NOT NULL DEFAULT 'everyone',
  messages_mode TEXT NOT NULL DEFAULT 'everyone',
  ranking_visible INTEGER NOT NULL DEFAULT 1,
  qna_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_follow_requests (
  guild_id TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, requester_id, target_id)
);

CREATE TABLE IF NOT EXISTS kurogram_blocks (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS kurogram_mutes (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  muted_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, muted_id)
);

CREATE TABLE IF NOT EXISTS kurogram_post_state (
  guild_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  pinned_order INTEGER,
  hidden_by_staff INTEGER NOT NULL DEFAULT 0,
  hidden_reason TEXT DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, post_id)
);

CREATE TABLE IF NOT EXISTS kurogram_post_details (
  guild_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  location_text TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (guild_id, post_id)
);

CREATE TABLE IF NOT EXISTS kurogram_post_media (
  guild_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  media_url TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'image',
  PRIMARY KEY (guild_id, post_id, position)
);

CREATE TABLE IF NOT EXISTS kurogram_comment_likes (
  guild_id TEXT NOT NULL,
  comment_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_comment_meta (
  guild_id TEXT NOT NULL,
  comment_id INTEGER NOT NULL,
  parent_comment_id INTEGER,
  hidden INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, comment_id)
);

CREATE TABLE IF NOT EXISTS kurogram_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  question TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER
);

CREATE TABLE IF NOT EXISTS kurogram_poll_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  poll_id INTEGER NOT NULL,
  option_index INTEGER NOT NULL,
  label TEXT NOT NULL,
  UNIQUE (poll_id, option_index)
);

CREATE TABLE IF NOT EXISTS kurogram_poll_votes (
  guild_id TEXT NOT NULL,
  poll_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  option_index INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, poll_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  content TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_scheduled_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  media_url TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'image',
  caption TEXT DEFAULT '',
  scheduled_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  published_post_id INTEGER,
  error TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_entities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_key TEXT NOT NULL,
  name TEXT NOT NULL,
  username TEXT NOT NULL,
  description TEXT DEFAULT '',
  logo_url TEXT DEFAULT '',
  banner_url TEXT DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(guild_id, entity_type, entity_key),
  UNIQUE(guild_id, username)
);

CREATE TABLE IF NOT EXISTS kurogram_entity_members (
  guild_id TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  can_post INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, entity_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_post_entities (
  guild_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  entity_id INTEGER NOT NULL,
  PRIMARY KEY (guild_id, post_id)
);

CREATE TABLE IF NOT EXISTS kurogram_collaborators (
  guild_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  accepted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, post_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  event_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_event_interests (
  guild_id TEXT NOT NULL,
  event_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, event_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  author_id TEXT,
  anonymous INTEGER NOT NULL DEFAULT 1,
  question TEXT NOT NULL,
  answer TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  answered_at INTEGER
);

CREATE TABLE IF NOT EXISTS kurogram_content_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  target_id TEXT,
  content_type TEXT NOT NULL,
  content_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT
);

CREATE TABLE IF NOT EXISTS kurogram_profile_views (
  guild_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  viewed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_post_views (
  guild_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  viewer_id TEXT NOT NULL,
  viewed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_moderation_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  max_mentions INTEGER NOT NULL DEFAULT 8,
  duplicate_window_minutes INTEGER NOT NULL DEFAULT 10,
  blacklist TEXT DEFAULT '',
  rankings_enabled INTEGER NOT NULL DEFAULT 1,
  anonymous_qna_enabled INTEGER NOT NULL DEFAULT 1,
  dms_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_kg_next_notes ON kurogram_notes(guild_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_kg_next_messages ON kurogram_messages(guild_id, recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kg_next_scheduled ON kurogram_scheduled_posts(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_kg_next_reports ON kurogram_content_reports(guild_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kg_next_profile_views ON kurogram_profile_views(guild_id, profile_id, viewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_kg_next_post_views ON kurogram_post_views(guild_id, post_id, viewed_at DESC);
`);

// Migração aditiva para builds de desenvolvimento anteriores do Kurogram 3.0.
try {
  const optionColumns = db.prepare('PRAGMA table_info(kurogram_poll_options)').all().map(row => row.name);
  if (!optionColumns.includes('guild_id')) {
    db.exec('ALTER TABLE kurogram_poll_options ADD COLUMN guild_id TEXT');
    db.exec(`UPDATE kurogram_poll_options SET guild_id=(SELECT guild_id FROM kurogram_polls p WHERE p.id=kurogram_poll_options.poll_id) WHERE guild_id IS NULL`);
  }
} catch (error) { console.warn('Kurogram 3.0: migração de enquetes:', error.message); }

const now = () => Date.now();
const sid = v => String(v || '');

function getProfileMeta(guildId, userId) {
  const row = db.prepare('SELECT * FROM kurogram_profile_meta WHERE guild_id=? AND user_id=?').get(sid(guildId), sid(userId));
  return row || { guild_id:sid(guildId), user_id:sid(userId), privacy:'public', pronouns:'', status_text:'', location_text:'', music_url:'', theme:'default', comments_mode:'everyone', messages_mode:'everyone', ranking_visible:1, qna_enabled:1 };
}
function updateProfileMeta(guildId, userId, patch={}) {
  const current = getProfileMeta(guildId, userId);
  const privacy = ['public','private'].includes(patch.privacy) ? patch.privacy : current.privacy;
  const comments = ['everyone','following','off'].includes(patch.comments_mode) ? patch.comments_mode : current.comments_mode;
  const messages = ['everyone','following','off'].includes(patch.messages_mode) ? patch.messages_mode : current.messages_mode;
  const row = {
    pronouns:String(patch.pronouns ?? current.pronouns ?? '').slice(0,40),
    status_text:String(patch.status_text ?? current.status_text ?? '').slice(0,120),
    location_text:String(patch.location_text ?? current.location_text ?? '').slice(0,80),
    music_url:String(patch.music_url ?? current.music_url ?? '').slice(0,500),
    theme:String(patch.theme ?? current.theme ?? 'default').slice(0,40),
    ranking_visible:patch.ranking_visible == null ? Number(current.ranking_visible ?? 1) : (patch.ranking_visible ? 1 : 0),
    qna_enabled:patch.qna_enabled == null ? Number(current.qna_enabled ?? 1) : (patch.qna_enabled ? 1 : 0)
  };
  db.prepare(`INSERT INTO kurogram_profile_meta(guild_id,user_id,privacy,pronouns,status_text,location_text,music_url,theme,comments_mode,messages_mode,ranking_visible,qna_enabled,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(guild_id,user_id) DO UPDATE SET privacy=excluded.privacy,pronouns=excluded.pronouns,status_text=excluded.status_text,location_text=excluded.location_text,music_url=excluded.music_url,theme=excluded.theme,comments_mode=excluded.comments_mode,messages_mode=excluded.messages_mode,ranking_visible=excluded.ranking_visible,qna_enabled=excluded.qna_enabled,updated_at=excluded.updated_at`)
    .run(sid(guildId),sid(userId),privacy,row.pronouns,row.status_text,row.location_text,row.music_url,row.theme,comments,messages,row.ranking_visible,row.qna_enabled,now());
  return getProfileMeta(guildId,userId);
}

function isBlocked(guildId, a, b) {
  return !!db.prepare(`SELECT 1 FROM kurogram_blocks WHERE guild_id=? AND ((user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?))`).get(sid(guildId),sid(a),sid(b),sid(b),sid(a));
}
function blockUser(guildId,userId,blockedId) {
  if (sid(userId)===sid(blockedId)) return false;
  db.prepare('INSERT OR IGNORE INTO kurogram_blocks(guild_id,user_id,blocked_id,created_at) VALUES(?,?,?,?)').run(sid(guildId),sid(userId),sid(blockedId),now());
  db.prepare('DELETE FROM kurogram_follows WHERE guild_id=? AND ((follower_id=? AND following_id=?) OR (follower_id=? AND following_id=?))').run(sid(guildId),sid(userId),sid(blockedId),sid(blockedId),sid(userId));
  db.prepare('DELETE FROM kurogram_follow_requests WHERE guild_id=? AND ((requester_id=? AND target_id=?) OR (requester_id=? AND target_id=?))').run(sid(guildId),sid(userId),sid(blockedId),sid(blockedId),sid(userId));
  return true;
}
function unblockUser(guildId,userId,blockedId){ return db.prepare('DELETE FROM kurogram_blocks WHERE guild_id=? AND user_id=? AND blocked_id=?').run(sid(guildId),sid(userId),sid(blockedId)).changes>0; }
function muteUser(guildId,userId,mutedId){ if(sid(userId)===sid(mutedId))return false; return db.prepare('INSERT OR IGNORE INTO kurogram_mutes(guild_id,user_id,muted_id,created_at) VALUES(?,?,?,?)').run(sid(guildId),sid(userId),sid(mutedId),now()).changes>0; }
function unmuteUser(guildId,userId,mutedId){ return db.prepare('DELETE FROM kurogram_mutes WHERE guild_id=? AND user_id=? AND muted_id=?').run(sid(guildId),sid(userId),sid(mutedId)).changes>0; }
function isMuted(guildId,userId,targetId){ return !!db.prepare('SELECT 1 FROM kurogram_mutes WHERE guild_id=? AND user_id=? AND muted_id=?').get(sid(guildId),sid(userId),sid(targetId)); }

function requestFollow(guildId,requesterId,targetId){ if(isBlocked(guildId,requesterId,targetId))return {blocked:true}; const meta=getProfileMeta(guildId,targetId); if(meta.privacy!=='private')return {private:false}; const result=db.prepare('INSERT OR IGNORE INTO kurogram_follow_requests(guild_id,requester_id,target_id,created_at) VALUES(?,?,?,?)').run(sid(guildId),sid(requesterId),sid(targetId),now()); return {private:true,created:result.changes>0}; }
function getFollowRequests(guildId,targetId,limit=20){ return db.prepare('SELECT * FROM kurogram_follow_requests WHERE guild_id=? AND target_id=? ORDER BY created_at DESC LIMIT ?').all(sid(guildId),sid(targetId),Number(limit)||20); }
function acceptFollowRequest(guildId,targetId,requesterId){ const row=db.prepare('SELECT 1 FROM kurogram_follow_requests WHERE guild_id=? AND target_id=? AND requester_id=?').get(sid(guildId),sid(targetId),sid(requesterId)); if(!row)return false; const tx=db.transaction(()=>{db.prepare('INSERT OR IGNORE INTO kurogram_follows(guild_id,follower_id,following_id,created_at) VALUES(?,?,?,?)').run(sid(guildId),sid(requesterId),sid(targetId),now()); db.prepare('DELETE FROM kurogram_follow_requests WHERE guild_id=? AND target_id=? AND requester_id=?').run(sid(guildId),sid(targetId),sid(requesterId));}); tx(); return true; }
function rejectFollowRequest(guildId,targetId,requesterId){ return db.prepare('DELETE FROM kurogram_follow_requests WHERE guild_id=? AND target_id=? AND requester_id=?').run(sid(guildId),sid(targetId),sid(requesterId)).changes>0; }
function canViewProfile(guildId,viewerId,targetId){ if(sid(viewerId)===sid(targetId))return true; if(isBlocked(guildId,viewerId,targetId))return false; const meta=getProfileMeta(guildId,targetId); if(meta.privacy!=='private')return true; return !!db.prepare('SELECT 1 FROM kurogram_follows WHERE guild_id=? AND follower_id=? AND following_id=?').get(sid(guildId),sid(viewerId),sid(targetId)); }

function getPostState(guildId,postId){ return db.prepare('SELECT * FROM kurogram_post_state WHERE guild_id=? AND post_id=?').get(sid(guildId),Number(postId)) || {archived:0,pinned_order:null,hidden_by_staff:0,hidden_reason:''}; }
function setPostState(guildId,postId,patch={}){ const cur=getPostState(guildId,postId); db.prepare(`INSERT INTO kurogram_post_state(guild_id,post_id,archived,pinned_order,hidden_by_staff,hidden_reason,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(guild_id,post_id) DO UPDATE SET archived=excluded.archived,pinned_order=excluded.pinned_order,hidden_by_staff=excluded.hidden_by_staff,hidden_reason=excluded.hidden_reason,updated_at=excluded.updated_at`).run(sid(guildId),Number(postId),patch.archived==null?Number(cur.archived||0):(patch.archived?1:0),patch.pinned_order===undefined?cur.pinned_order:patch.pinned_order,patch.hidden_by_staff==null?Number(cur.hidden_by_staff||0):(patch.hidden_by_staff?1:0),String(patch.hidden_reason??cur.hidden_reason??'').slice(0,500),now()); return getPostState(guildId,postId); }
function archivePost(guildId,postId,value=true){ return setPostState(guildId,postId,{archived:value}); }
function pinPost(guildId,userId,postId){ const post=db.prepare('SELECT * FROM kurogram_posts WHERE guild_id=? AND id=? AND user_id=?').get(sid(guildId),Number(postId),sid(userId)); if(!post)return false; const count=Number(db.prepare('SELECT COUNT(*) AS total FROM kurogram_post_state s JOIN kurogram_posts p ON p.guild_id=s.guild_id AND p.id=s.post_id WHERE s.guild_id=? AND p.user_id=? AND s.pinned_order IS NOT NULL').get(sid(guildId),sid(userId))?.total||0); const cur=getPostState(guildId,postId); setPostState(guildId,postId,{pinned_order:cur.pinned_order==null?Math.min(3,count+1):null}); return true; }
function getPinnedPosts(guildId,userId){ return db.prepare(`SELECT p.*,s.pinned_order FROM kurogram_post_state s JOIN kurogram_posts p ON p.guild_id=s.guild_id AND p.id=s.post_id WHERE s.guild_id=? AND p.user_id=? AND s.pinned_order IS NOT NULL AND s.archived=0 AND s.hidden_by_staff=0 ORDER BY s.pinned_order ASC LIMIT 3`).all(sid(guildId),sid(userId)); }
function getArchivedPosts(guildId,userId,limit=20){ return db.prepare(`SELECT p.* FROM kurogram_post_state s JOIN kurogram_posts p ON p.guild_id=s.guild_id AND p.id=s.post_id WHERE s.guild_id=? AND p.user_id=? AND s.archived=1 ORDER BY p.created_at DESC LIMIT ?`).all(sid(guildId),sid(userId),Number(limit)||20); }
function isPostVisible(guildId,postId){ const s=getPostState(guildId,postId); return !s.archived && !s.hidden_by_staff; }

function setPostMedia(guildId,postId,items=[]){ const tx=db.transaction(()=>{db.prepare('DELETE FROM kurogram_post_media WHERE guild_id=? AND post_id=?').run(sid(guildId),Number(postId)); let pos=0; for(const item of items.slice(0,5)){ if(!item?.url)continue; db.prepare('INSERT INTO kurogram_post_media(guild_id,post_id,position,media_url,media_type) VALUES(?,?,?,?,?)').run(sid(guildId),Number(postId),pos++,String(item.url),String(item.type||'image')); }}); tx(); return getPostMedia(guildId,postId); }
function getPostMedia(guildId,postId){ return db.prepare('SELECT * FROM kurogram_post_media WHERE guild_id=? AND post_id=? ORDER BY position ASC').all(sid(guildId),Number(postId)); }

function setPostLocation(guildId,postId,location=''){
  const clean=String(location||'').trim().slice(0,100);
  db.prepare(`INSERT INTO kurogram_post_details (guild_id,post_id,location_text) VALUES (?,?,?)
    ON CONFLICT(guild_id,post_id) DO UPDATE SET location_text=excluded.location_text`)
    .run(sid(guildId),Number(postId),clean);
  return clean;
}
function getPostLocation(guildId,postId){
  return db.prepare('SELECT location_text FROM kurogram_post_details WHERE guild_id=? AND post_id=?')
    .get(sid(guildId),Number(postId))?.location_text || '';
}

function likeComment(guildId,commentId,userId){ return db.prepare('INSERT OR IGNORE INTO kurogram_comment_likes(guild_id,comment_id,user_id,created_at) VALUES(?,?,?,?)').run(sid(guildId),Number(commentId),sid(userId),now()).changes>0; }
function unlikeComment(guildId,commentId,userId){ return db.prepare('DELETE FROM kurogram_comment_likes WHERE guild_id=? AND comment_id=? AND user_id=?').run(sid(guildId),Number(commentId),sid(userId)).changes>0; }
function hasLikedComment(guildId,commentId,userId){ return !!db.prepare('SELECT 1 FROM kurogram_comment_likes WHERE guild_id=? AND comment_id=? AND user_id=?').get(sid(guildId),Number(commentId),sid(userId)); }
function countCommentLikes(guildId,commentId){ return Number(db.prepare('SELECT COUNT(*) AS total FROM kurogram_comment_likes WHERE guild_id=? AND comment_id=?').get(sid(guildId),Number(commentId))?.total||0); }
function setCommentMeta(guildId,commentId,patch={}){ const cur=db.prepare('SELECT * FROM kurogram_comment_meta WHERE guild_id=? AND comment_id=?').get(sid(guildId),Number(commentId))||{}; db.prepare(`INSERT INTO kurogram_comment_meta(guild_id,comment_id,parent_comment_id,hidden,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(guild_id,comment_id) DO UPDATE SET parent_comment_id=excluded.parent_comment_id,hidden=excluded.hidden,updated_at=excluded.updated_at`).run(sid(guildId),Number(commentId),patch.parent_comment_id===undefined?(cur.parent_comment_id??null):patch.parent_comment_id,patch.hidden==null?Number(cur.hidden||0):(patch.hidden?1:0),now()); }

function createNote(guildId,userId,content,hours=24){ db.prepare('DELETE FROM kurogram_notes WHERE guild_id=? AND user_id=?').run(sid(guildId),sid(userId)); const t=now(); return db.prepare('INSERT INTO kurogram_notes(guild_id,user_id,content,created_at,expires_at) VALUES(?,?,?,?,?)').run(sid(guildId),sid(userId),String(content).slice(0,120),t,t+Math.max(1,Math.min(24,Number(hours)||24))*3600000).lastInsertRowid; }
function getActiveNote(guildId,userId){ return db.prepare('SELECT * FROM kurogram_notes WHERE guild_id=? AND user_id=? AND expires_at>? ORDER BY id DESC LIMIT 1').get(sid(guildId),sid(userId),now())||null; }
function getActiveNotes(guildId,limit=30){ return db.prepare('SELECT * FROM kurogram_notes WHERE guild_id=? AND expires_at>? ORDER BY created_at DESC LIMIT ?').all(sid(guildId),now(),Number(limit)||30); }

function createPoll(guildId,creatorId,question,options=[],hours=24){ const clean=options.map(v=>String(v||'').trim()).filter(Boolean).slice(0,4); if(clean.length<2)throw new Error('A enquete precisa de pelo menos 2 opções.'); const t=now(); const pollId=db.prepare('INSERT INTO kurogram_polls(guild_id,creator_id,question,created_at,expires_at) VALUES(?,?,?,?,?)').run(sid(guildId),sid(creatorId),String(question).slice(0,250),t,t+Math.max(1,Math.min(168,Number(hours)||24))*3600000).lastInsertRowid; const ins=db.prepare('INSERT INTO kurogram_poll_options(guild_id,poll_id,option_index,label) VALUES(?,?,?,?)'); clean.forEach((label,i)=>ins.run(sid(guildId),pollId,i,label.slice(0,100))); return Number(pollId); }
function getPoll(guildId,pollId){ const poll=db.prepare('SELECT * FROM kurogram_polls WHERE guild_id=? AND id=?').get(sid(guildId),Number(pollId)); if(!poll)return null; const options=db.prepare(`SELECT o.option_index,o.label,COUNT(v.user_id) AS votes FROM kurogram_poll_options o LEFT JOIN kurogram_poll_votes v ON v.poll_id=o.poll_id AND v.option_index=o.option_index AND v.guild_id=? WHERE o.guild_id=? AND o.poll_id=? GROUP BY o.option_index,o.label ORDER BY o.option_index`).all(sid(guildId),sid(guildId),Number(pollId)); return {...poll,options,totalVotes:options.reduce((a,b)=>a+Number(b.votes||0),0)}; }
function votePoll(guildId,pollId,userId,optionIndex){ const poll=getPoll(guildId,pollId); if(!poll)throw new Error('Enquete não encontrada.'); if(poll.expires_at&&poll.expires_at<now())throw new Error('Essa enquete já encerrou.'); if(!poll.options.some(o=>Number(o.option_index)===Number(optionIndex)))throw new Error('Opção inválida.'); db.prepare(`INSERT INTO kurogram_poll_votes(guild_id,poll_id,user_id,option_index,created_at) VALUES(?,?,?,?,?) ON CONFLICT(guild_id,poll_id,user_id) DO UPDATE SET option_index=excluded.option_index,created_at=excluded.created_at`).run(sid(guildId),Number(pollId),sid(userId),Number(optionIndex),now()); return getPoll(guildId,pollId); }

function sendMessage(guildId,senderId,recipientId,content){ const globalCfg=getModerationSettings(guildId); if(Number(globalCfg.dms_enabled||0)!==1)throw new Error('Mensagens privadas estão desativadas neste servidor.'); if(isBlocked(guildId,senderId,recipientId))throw new Error('Não é possível enviar mensagem para este perfil.'); const meta=getProfileMeta(guildId,recipientId); if(meta.messages_mode==='off')throw new Error('Esse perfil não aceita mensagens privadas.'); if(meta.messages_mode==='following'){ const follows=!!db.prepare('SELECT 1 FROM kurogram_follows WHERE guild_id=? AND follower_id=? AND following_id=?').get(sid(guildId),sid(recipientId),sid(senderId)); if(!follows)throw new Error('Esse perfil aceita mensagens apenas de pessoas que segue.'); } return Number(db.prepare('INSERT INTO kurogram_messages(guild_id,sender_id,recipient_id,content,read,created_at) VALUES(?,?,?,?,0,?)').run(sid(guildId),sid(senderId),sid(recipientId),String(content).slice(0,1500),now()).lastInsertRowid); }
function inbox(guildId,userId,limit=30){ return db.prepare('SELECT * FROM kurogram_messages WHERE guild_id=? AND recipient_id=? ORDER BY created_at DESC LIMIT ?').all(sid(guildId),sid(userId),Number(limit)||30); }
function conversation(guildId,a,b,limit=50){ return db.prepare(`SELECT * FROM kurogram_messages WHERE guild_id=? AND ((sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?)) ORDER BY created_at DESC LIMIT ?`).all(sid(guildId),sid(a),sid(b),sid(b),sid(a),Number(limit)||50).reverse(); }
function markMessagesRead(guildId,userId,senderId){ return db.prepare('UPDATE kurogram_messages SET read=1 WHERE guild_id=? AND recipient_id=? AND sender_id=? AND read=0').run(sid(guildId),sid(userId),sid(senderId)).changes; }

function schedulePost(guildId,userId,{mediaUrl,mediaType='image',caption='',scheduledAt}){ const at=Number(scheduledAt); if(!Number.isFinite(at)||at<now()+60000)throw new Error('Agende para pelo menos 1 minuto no futuro.'); const t=now(); return Number(db.prepare("INSERT INTO kurogram_scheduled_posts(guild_id,user_id,media_url,media_type,caption,scheduled_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'pending',?,?)").run(sid(guildId),sid(userId),String(mediaUrl),String(mediaType),String(caption).slice(0,1000),at,t,t).lastInsertRowid); }
function listScheduled(guildId,userId,limit=20){ return db.prepare('SELECT * FROM kurogram_scheduled_posts WHERE guild_id=? AND user_id=? ORDER BY scheduled_at ASC LIMIT ?').all(sid(guildId),sid(userId),Number(limit)||20); }
function dueScheduled(limit=20){ return db.prepare("SELECT * FROM kurogram_scheduled_posts WHERE status='pending' AND scheduled_at<=? ORDER BY scheduled_at ASC LIMIT ?").all(now(),Number(limit)||20); }
function markSchedule(id,status,postId=null,error=''){ db.prepare('UPDATE kurogram_scheduled_posts SET status=?,published_post_id=?,error=?,updated_at=? WHERE id=?').run(String(status),postId?Number(postId):null,String(error||'').slice(0,500),now(),Number(id)); }

function upsertEntity(guildId,{type,key,name,username,description='',logoUrl='',bannerUrl=''}){ const t=now(); db.prepare(`INSERT INTO kurogram_entities(guild_id,entity_type,entity_key,name,username,description,logo_url,banner_url,verified,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,?,?) ON CONFLICT(guild_id,entity_type,entity_key) DO UPDATE SET name=excluded.name,username=excluded.username,description=excluded.description,logo_url=excluded.logo_url,banner_url=excluded.banner_url,updated_at=excluded.updated_at`).run(sid(guildId),String(type),String(key),String(name).slice(0,100),String(username).replace(/^@/,'').slice(0,30),String(description).slice(0,500),String(logoUrl).slice(0,500),String(bannerUrl).slice(0,500),t,t); return db.prepare('SELECT * FROM kurogram_entities WHERE guild_id=? AND entity_type=? AND entity_key=?').get(sid(guildId),String(type),String(key)); }
function listEntities(guildId,limit=50){ return db.prepare('SELECT * FROM kurogram_entities WHERE guild_id=? ORDER BY name COLLATE NOCASE ASC LIMIT ?').all(sid(guildId),Number(limit)||50); }
function getEntity(guildId,entityId){ return db.prepare('SELECT * FROM kurogram_entities WHERE guild_id=? AND id=?').get(sid(guildId),Number(entityId))||null; }
function linkPostEntity(guildId,postId,entityId){ db.prepare(`INSERT INTO kurogram_post_entities(guild_id,post_id,entity_id) VALUES(?,?,?) ON CONFLICT(guild_id,post_id) DO UPDATE SET entity_id=excluded.entity_id`).run(sid(guildId),Number(postId),Number(entityId)); return true; }
function getPostEntity(guildId,postId){ return db.prepare(`SELECT e.* FROM kurogram_post_entities pe JOIN kurogram_entities e ON e.guild_id=pe.guild_id AND e.id=pe.entity_id WHERE pe.guild_id=? AND pe.post_id=?`).get(sid(guildId),Number(postId))||null; }
function addEntityMember(guildId,entityId,userId,role='member',canPost=false){ db.prepare(`INSERT INTO kurogram_entity_members(guild_id,entity_id,user_id,role,can_post,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(guild_id,entity_id,user_id) DO UPDATE SET role=excluded.role,can_post=excluded.can_post`).run(sid(guildId),Number(entityId),sid(userId),String(role).slice(0,50),canPost?1:0,now()); }
function canPostAsEntity(guildId,entityId,userId){ return !!db.prepare('SELECT 1 FROM kurogram_entity_members WHERE guild_id=? AND entity_id=? AND user_id=? AND can_post=1').get(sid(guildId),Number(entityId),sid(userId)); }

function addCollaborator(guildId,postId,userId){
  const guild=sid(guildId), id=Number(postId), recipient=sid(userId);
  if(!Number.isSafeInteger(id)||id<1||!/^\d{17,20}$/.test(recipient)) return false;
  // Somente posts existentes podem receber convites; evita órfãos no banco.
  return db.prepare(`INSERT OR IGNORE INTO kurogram_collaborators(guild_id,post_id,user_id,accepted,created_at)
    SELECT ?,?,?,0,? WHERE EXISTS (
      SELECT 1 FROM kurogram_posts p WHERE p.guild_id=? AND p.id=? AND p.user_id<>?
    )`).run(guild,id,recipient,now(),guild,id,recipient).changes>0;
}
function acceptCollaborator(guildId,postId,userId){
  // Idempotente: um convite já aceito não pode ser aceito novamente.
  return db.prepare(`UPDATE kurogram_collaborators SET accepted=1
    WHERE guild_id=? AND post_id=? AND user_id=? AND accepted=0
    AND EXISTS (SELECT 1 FROM kurogram_posts p WHERE p.guild_id=kurogram_collaborators.guild_id AND p.id=kurogram_collaborators.post_id)`)
    .run(sid(guildId),Number(postId),sid(userId)).changes>0;
}
function declineCollaborator(guildId,postId,userId){
  return db.prepare('DELETE FROM kurogram_collaborators WHERE guild_id=? AND post_id=? AND user_id=? AND accepted=0')
    .run(sid(guildId),Number(postId),sid(userId)).changes>0;
}
function getCollaborators(guildId,postId){ return db.prepare('SELECT * FROM kurogram_collaborators WHERE guild_id=? AND post_id=? ORDER BY created_at ASC').all(sid(guildId),Number(postId)); }

function createEvent(guildId,creatorId,title,description,eventAt){ const at=Number(eventAt); if(!Number.isFinite(at)||at<=now())throw new Error('Data do evento inválida.'); return Number(db.prepare('INSERT INTO kurogram_events(guild_id,creator_id,title,description,event_at,created_at) VALUES(?,?,?,?,?,?)').run(sid(guildId),sid(creatorId),String(title).slice(0,120),String(description).slice(0,600),at,now()).lastInsertRowid); }
function listEvents(guildId,limit=10){ return db.prepare('SELECT e.*,(SELECT COUNT(*) FROM kurogram_event_interests i WHERE i.guild_id=e.guild_id AND i.event_id=e.id) AS interested FROM kurogram_events e WHERE e.guild_id=? AND e.event_at>? ORDER BY e.event_at ASC LIMIT ?').all(sid(guildId),now(),Number(limit)||10); }
function getEvent(guildId,eventId){ return db.prepare('SELECT e.*,(SELECT COUNT(*) FROM kurogram_event_interests i WHERE i.guild_id=e.guild_id AND i.event_id=e.id) AS interested FROM kurogram_events e WHERE e.guild_id=? AND e.id=?').get(sid(guildId),Number(eventId))||null; }
function setEventInterest(guildId,eventId,userId,value=true){ if(value)return db.prepare('INSERT OR IGNORE INTO kurogram_event_interests(guild_id,event_id,user_id,created_at) VALUES(?,?,?,?)').run(sid(guildId),Number(eventId),sid(userId),now()).changes>0; return db.prepare('DELETE FROM kurogram_event_interests WHERE guild_id=? AND event_id=? AND user_id=?').run(sid(guildId),Number(eventId),sid(userId)).changes>0; }

function askQuestion(guildId,targetId,authorId,question,anonymous=true){ const globalCfg=getModerationSettings(guildId); if(Number(globalCfg.anonymous_qna_enabled||0)!==1)throw new Error('A caixinha está desativada neste servidor.'); const meta=getProfileMeta(guildId,targetId); if(!meta.qna_enabled)throw new Error('Esse perfil desativou a caixinha de perguntas.'); return Number(db.prepare('INSERT INTO kurogram_questions(guild_id,target_id,author_id,anonymous,question,status,created_at) VALUES(?,?,?,?,?,\'pending\',?)').run(sid(guildId),sid(targetId),anonymous?null:sid(authorId),anonymous?1:0,String(question).slice(0,500),now()).lastInsertRowid); }
function getQuestions(guildId,targetId,status='pending',limit=20){ return db.prepare('SELECT * FROM kurogram_questions WHERE guild_id=? AND target_id=? AND status=? ORDER BY created_at DESC LIMIT ?').all(sid(guildId),sid(targetId),String(status),Number(limit)||20); }
function answerQuestion(guildId,targetId,id,answer){ return db.prepare("UPDATE kurogram_questions SET answer=?,status='answered',answered_at=? WHERE guild_id=? AND target_id=? AND id=?").run(String(answer).slice(0,1000),now(),sid(guildId),sid(targetId),Number(id)).changes>0; }

function createContentReport(guildId,{reporterId,targetId=null,contentType,contentId,reason,details=''}){ return Number(db.prepare('INSERT INTO kurogram_content_reports(guild_id,reporter_id,target_id,content_type,content_id,reason,details,status,created_at) VALUES(?,?,?,?,?,?,?,\'open\',?)').run(sid(guildId),sid(reporterId),targetId?sid(targetId):null,String(contentType),String(contentId),String(reason).slice(0,200),String(details).slice(0,1000),now()).lastInsertRowid); }
function listContentReports(guildId,status='open',limit=50){ const where=status==='all'?'':' AND status=?'; const args=status==='all'?[sid(guildId),Number(limit)||50]:[sid(guildId),String(status),Number(limit)||50]; return db.prepare(`SELECT * FROM kurogram_content_reports WHERE guild_id=?${where} ORDER BY created_at DESC LIMIT ?`).all(...args); }
function resolveContentReport(guildId,id,staffId,status='resolved'){ return db.prepare('UPDATE kurogram_content_reports SET status=?,resolved_at=?,resolved_by=? WHERE guild_id=? AND id=?').run(String(status),now(),sid(staffId),sid(guildId),Number(id)).changes>0; }

function recordProfileView(guildId,profileId,viewerId){ if(!viewerId||sid(profileId)===sid(viewerId))return; const last=db.prepare('SELECT viewed_at FROM kurogram_profile_views WHERE guild_id=? AND profile_id=? AND viewer_id=? ORDER BY viewed_at DESC LIMIT 1').get(sid(guildId),sid(profileId),sid(viewerId)); if(last&&now()-Number(last.viewed_at)<3600000)return; db.prepare('INSERT INTO kurogram_profile_views(guild_id,profile_id,viewer_id,viewed_at) VALUES(?,?,?,?)').run(sid(guildId),sid(profileId),sid(viewerId),now()); }
function recordPostView(guildId,postId,viewerId){ if(!viewerId)return; const last=db.prepare('SELECT viewed_at FROM kurogram_post_views WHERE guild_id=? AND post_id=? AND viewer_id=? ORDER BY viewed_at DESC LIMIT 1').get(sid(guildId),Number(postId),sid(viewerId)); if(last&&now()-Number(last.viewed_at)<3600000)return; db.prepare('INSERT INTO kurogram_post_views(guild_id,post_id,viewer_id,viewed_at) VALUES(?,?,?,?)').run(sid(guildId),Number(postId),sid(viewerId),now()); }
function profileAnalytics(guildId,userId,days=30){ const since=now()-Math.max(1,Number(days)||30)*86400000; const profileViews=Number(db.prepare('SELECT COUNT(*) AS total FROM kurogram_profile_views WHERE guild_id=? AND profile_id=? AND viewed_at>=?').get(sid(guildId),sid(userId),since)?.total||0); const postViews=Number(db.prepare(`SELECT COUNT(*) AS total FROM kurogram_post_views v JOIN kurogram_posts p ON p.guild_id=v.guild_id AND p.id=v.post_id WHERE v.guild_id=? AND p.user_id=? AND v.viewed_at>=?`).get(sid(guildId),sid(userId),since)?.total||0); const likes=Number(db.prepare(`SELECT COUNT(*) AS total FROM kurogram_likes l JOIN kurogram_posts p ON p.guild_id=l.guild_id AND p.id=l.post_id WHERE l.guild_id=? AND p.user_id=? AND l.created_at>=?`).get(sid(guildId),sid(userId),since)?.total||0); const comments=Number(db.prepare(`SELECT COUNT(*) AS total FROM kurogram_comments c JOIN kurogram_posts p ON p.guild_id=c.guild_id AND p.id=c.post_id WHERE c.guild_id=? AND p.user_id=? AND c.created_at>=?`).get(sid(guildId),sid(userId),since)?.total||0); const followers=Number(db.prepare('SELECT COUNT(*) AS total FROM kurogram_follows WHERE guild_id=? AND following_id=? AND created_at>=?').get(sid(guildId),sid(userId),since)?.total||0); return {days:Number(days)||30,profileViews,postViews,likes,comments,newFollowers:followers}; }

function feed(guildId,userId,mode='following',limit=10){ const gid=sid(guildId),uid=sid(userId),lim=Math.max(1,Math.min(30,Number(limit)||10)); let sql=''; if(mode==='recent'){ sql=`SELECT p.*,0 AS score FROM kurogram_posts p WHERE p.guild_id=? ORDER BY p.created_at DESC LIMIT ?`; } else if(mode==='trending'){ sql=`SELECT p.*,((SELECT COUNT(*) FROM kurogram_likes l WHERE l.guild_id=p.guild_id AND l.post_id=p.id)*3 + (SELECT COUNT(*) FROM kurogram_comments c WHERE c.guild_id=p.guild_id AND c.post_id=p.id)*2 + (SELECT COUNT(*) FROM kurogram_posts r WHERE r.guild_id=p.guild_id AND r.repost_of=p.id)*4) AS score FROM kurogram_posts p WHERE p.guild_id=? ORDER BY score DESC,p.created_at DESC LIMIT ?`; } else { sql=`SELECT p.*,0 AS score FROM kurogram_posts p WHERE p.guild_id=? AND (p.user_id=? OR p.user_id IN (SELECT following_id FROM kurogram_follows WHERE guild_id=? AND follower_id=?)) ORDER BY p.created_at DESC LIMIT ?`; }
  const rows=mode==='following'?db.prepare(sql).all(gid,uid,gid,uid,lim*4):db.prepare(sql).all(gid,lim*4); return rows.filter(p=>{ if(!isPostVisible(gid,p.id))return false; if(isMuted(gid,uid,p.user_id)||isBlocked(gid,uid,p.user_id))return false; return canViewProfile(gid,uid,p.user_id); }).slice(0,lim); }
function exploreProfiles(guildId,userId,limit=10){ return db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM kurogram_follows f2 WHERE f2.guild_id=p.guild_id AND f2.following_id=p.user_id AND f2.follower_id IN (SELECT following_id FROM kurogram_follows WHERE guild_id=? AND follower_id=?)) AS mutuals, (SELECT COUNT(*) FROM kurogram_follows f3 WHERE f3.guild_id=p.guild_id AND f3.following_id=p.user_id) AS followers FROM kurogram_profiles p WHERE p.guild_id=? AND p.user_id<>? AND p.user_id NOT IN (SELECT following_id FROM kurogram_follows WHERE guild_id=? AND follower_id=?) ORDER BY mutuals DESC,followers DESC,p.created_at DESC LIMIT ?`).all(sid(guildId),sid(userId),sid(guildId),sid(userId),sid(guildId),sid(userId),Number(limit)||10).filter(p=>!isBlocked(guildId,userId,p.user_id)); }

function getModerationSettings(guildId){ return db.prepare('SELECT * FROM kurogram_moderation_settings WHERE guild_id=?').get(sid(guildId)) || {guild_id:sid(guildId),enabled:1,max_mentions:8,duplicate_window_minutes:10,blacklist:'',rankings_enabled:1,anonymous_qna_enabled:1,dms_enabled:1}; }
function updateModerationSettings(guildId,patch={}){ const cur=getModerationSettings(guildId); db.prepare(`INSERT INTO kurogram_moderation_settings(guild_id,enabled,max_mentions,duplicate_window_minutes,blacklist,rankings_enabled,anonymous_qna_enabled,dms_enabled,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET enabled=excluded.enabled,max_mentions=excluded.max_mentions,duplicate_window_minutes=excluded.duplicate_window_minutes,blacklist=excluded.blacklist,rankings_enabled=excluded.rankings_enabled,anonymous_qna_enabled=excluded.anonymous_qna_enabled,dms_enabled=excluded.dms_enabled,updated_at=excluded.updated_at`).run(sid(guildId),patch.enabled==null?Number(cur.enabled):Number(Boolean(patch.enabled)),Number(patch.max_mentions??cur.max_mentions),Number(patch.duplicate_window_minutes??cur.duplicate_window_minutes),String(patch.blacklist??cur.blacklist??'').slice(0,2000),patch.rankings_enabled==null?Number(cur.rankings_enabled):Number(Boolean(patch.rankings_enabled)),patch.anonymous_qna_enabled==null?Number(cur.anonymous_qna_enabled):Number(Boolean(patch.anonymous_qna_enabled)),patch.dms_enabled==null?Number(cur.dms_enabled):Number(Boolean(patch.dms_enabled)),now()); return getModerationSettings(guildId); }
function moderateText(guildId,userId,text){ const cfg=getModerationSettings(guildId); if(!cfg.enabled)return {ok:true}; const value=String(text||''); const mentions=(value.match(/<@!?\d+>/g)||[]).length; if(mentions>Number(cfg.max_mentions||8))return {ok:false,reason:`Muitas menções (${mentions}/${cfg.max_mentions}).`}; const words=String(cfg.blacklist||'').split(/[\n,;]+/).map(v=>v.trim().toLowerCase()).filter(Boolean); const lower=value.toLowerCase(); const hit=words.find(w=>lower.includes(w)); if(hit)return {ok:false,reason:'Conteúdo bloqueado pela moderação do Kurogram.'}; const recent=db.prepare('SELECT caption,created_at FROM kurogram_posts WHERE guild_id=? AND user_id=? ORDER BY created_at DESC LIMIT 1').get(sid(guildId),sid(userId)); if(recent&&String(recent.caption||'').trim().toLowerCase()===value.trim().toLowerCase()&&now()-Number(recent.created_at)<Number(cfg.duplicate_window_minutes||10)*60000)return {ok:false,reason:'Publicação duplicada em pouco tempo.'}; return {ok:true}; }

function wrapped(guildId,userId,days=30){ const since=now()-Math.max(1,Number(days)||30)*86400000; const topPost=db.prepare(`SELECT p.id,p.caption,COUNT(l.user_id) AS likes FROM kurogram_posts p LEFT JOIN kurogram_likes l ON l.guild_id=p.guild_id AND l.post_id=p.id WHERE p.guild_id=? AND p.user_id=? AND p.created_at>=? GROUP BY p.id ORDER BY likes DESC,p.created_at DESC LIMIT 1`).get(sid(guildId),sid(userId),since)||null; const interactions=db.prepare(`SELECT actor_id,COUNT(*) AS total FROM kurogram_notifications WHERE guild_id=? AND user_id=? AND actor_id IS NOT NULL AND created_at>=? GROUP BY actor_id ORDER BY total DESC LIMIT 1`).get(sid(guildId),sid(userId),since)||null; const analytics=profileAnalytics(guildId,userId,days); return {days:Number(days)||30,topPost,topInteraction:interactions,analytics}; }

function adminOverview(guildId){ const one=(sql,...args)=>Number(db.prepare(sql).get(...args)?.total||0); return { privateProfiles:one("SELECT COUNT(*) AS total FROM kurogram_profile_meta WHERE guild_id=? AND privacy='private'",sid(guildId)), notes:one('SELECT COUNT(*) AS total FROM kurogram_notes WHERE guild_id=? AND expires_at>?',sid(guildId),now()), openReports:one("SELECT COUNT(*) AS total FROM kurogram_content_reports WHERE guild_id=? AND status='open'",sid(guildId)), scheduled:one("SELECT COUNT(*) AS total FROM kurogram_scheduled_posts WHERE guild_id=? AND status='pending'",sid(guildId)), messages:one('SELECT COUNT(*) AS total FROM kurogram_messages WHERE guild_id=?',sid(guildId)), entities:one('SELECT COUNT(*) AS total FROM kurogram_entities WHERE guild_id=?',sid(guildId)), polls:one('SELECT COUNT(*) AS total FROM kurogram_polls WHERE guild_id=? AND (expires_at IS NULL OR expires_at>?)',sid(guildId),now()) }; }

module.exports={db,getProfileMeta,updateProfileMeta,isBlocked,blockUser,unblockUser,muteUser,unmuteUser,isMuted,requestFollow,getFollowRequests,acceptFollowRequest,rejectFollowRequest,canViewProfile,getPostState,setPostState,archivePost,pinPost,getPinnedPosts,getArchivedPosts,isPostVisible,setPostMedia,getPostMedia,setPostLocation,getPostLocation,likeComment,unlikeComment,hasLikedComment,countCommentLikes,setCommentMeta,createNote,getActiveNote,getActiveNotes,createPoll,getPoll,votePoll,sendMessage,inbox,conversation,markMessagesRead,schedulePost,listScheduled,dueScheduled,markSchedule,upsertEntity,listEntities,getEntity,linkPostEntity,getPostEntity,addEntityMember,canPostAsEntity,addCollaborator,acceptCollaborator,declineCollaborator,getCollaborators,createEvent,listEvents,getEvent,setEventInterest,askQuestion,getQuestions,answerQuestion,createContentReport,listContentReports,resolveContentReport,recordProfileView,recordPostView,profileAnalytics,feed,exploreProfiles,getModerationSettings,updateModerationSettings,moderateText,wrapped,adminOverview};
