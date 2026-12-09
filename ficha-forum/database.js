require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, "pontos.db");

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS forum_character_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  starter_message_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  age_text TEXT DEFAULT '',
  category_text TEXT DEFAULT '',
  personality TEXT DEFAULT '',
  lore TEXT DEFAULT '',
  image_url TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting',
  review_reason TEXT DEFAULT '',
  staff_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(guild_id, thread_id),
  UNIQUE(guild_id, starter_message_id)
);

CREATE INDEX IF NOT EXISTS idx_forum_character_posts_user
ON forum_character_posts(guild_id, user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_forum_character_posts_status
ON forum_character_posts(guild_id, status, updated_at DESC);
`);

const postColumns = new Set(
  db.prepare("PRAGMA table_info(forum_character_posts)").all().map(row => String(row.name))
);
for (const [name, definition] of [
  ["roblox_age_text", "TEXT DEFAULT ''"],
  ["personality_message_id", "TEXT DEFAULT ''"],
  ["lore_message_1_id", "TEXT DEFAULT ''"],
  ["lore_message_2_id", "TEXT DEFAULT ''"],
  ["claimed_by", "TEXT"],
  ["claimed_at", "INTEGER"]
]) {
  if (!postColumns.has(name)) db.exec(`ALTER TABLE forum_character_posts ADD COLUMN ${name} ${definition}`);
}

function clean(value, max = null) {
  const text = String(value ?? "").trim();
  return max == null ? text : text.slice(0, max);
}

function upsertPost(data) {
  const now = Date.now();
  const existing = getByThread(data.guildId, data.threadId);

  db.prepare(`
    INSERT INTO forum_character_posts (
      guild_id, user_id, thread_id, starter_message_id,
      character_name, age_text, roblox_age_text, category_text, personality,
      lore, image_url, status, review_reason, staff_id,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, thread_id) DO UPDATE SET
      user_id = excluded.user_id,
      starter_message_id = excluded.starter_message_id,
      character_name = excluded.character_name,
      age_text = excluded.age_text,
      roblox_age_text = excluded.roblox_age_text,
      category_text = excluded.category_text,
      personality = excluded.personality,
      lore = excluded.lore,
      image_url = excluded.image_url,
      status = excluded.status,
      review_reason = excluded.review_reason,
      staff_id = excluded.staff_id,
      updated_at = excluded.updated_at
  `).run(
    String(data.guildId),
    String(data.userId),
    String(data.threadId),
    String(data.starterMessageId),
    clean(data.characterName, 100),
    clean(data.ageText, 120),
    clean(data.robloxAgeText, 50),
    clean(data.categoryText, 160),
    clean(data.personality, 4100),
    clean(data.lore, 7900),
    clean(data.imageUrl, 1000),
    clean(data.status, 32) || "waiting",
    clean(data.reviewReason, 1500),
    data.staffId ? String(data.staffId) : null,
    existing?.created_at || now,
    now
  );

  return getByThread(data.guildId, data.threadId);
}

function getByThread(guildId, threadId) {
  return db.prepare(`
    SELECT * FROM forum_character_posts
    WHERE guild_id = ? AND thread_id = ?
    LIMIT 1
  `).get(String(guildId), String(threadId)) || null;
}

function getByMessage(guildId, messageId) {
  return db.prepare(`
    SELECT * FROM forum_character_posts
    WHERE guild_id = ? AND starter_message_id = ?
    LIMIT 1
  `).get(String(guildId), String(messageId)) || null;
}

function getLatestByUser(guildId, userId) {
  return db.prepare(`
    SELECT * FROM forum_character_posts
    WHERE guild_id = ? AND user_id = ? AND status != 'deleted'
    ORDER BY updated_at DESC, id DESC
    LIMIT 1
  `).get(String(guildId), String(userId)) || null;
}

function getLatestAny(guildId) {
  return db.prepare(`
    SELECT * FROM forum_character_posts
    WHERE guild_id = ? AND status != 'deleted'
    ORDER BY updated_at DESC, id DESC
    LIMIT 1
  `).get(String(guildId)) || null;
}

function listByUser(guildId, userId, limit = 10) {
  return db.prepare(`
    SELECT * FROM forum_character_posts
    WHERE guild_id = ? AND user_id = ? AND status != 'deleted'
    ORDER BY updated_at DESC, id DESC
    LIMIT ?
  `).all(String(guildId), String(userId), Math.max(1, Math.min(Number(limit) || 10, 25)));
}

function listForStaff(guildId, statuses = ["waiting", "review"], limit = 25) {
  const wanted = statuses.map(String).filter(Boolean);
  if (!wanted.length) return [];
  const marks = wanted.map(() => "?").join(",");

  return db.prepare(`
    SELECT * FROM forum_character_posts
    WHERE guild_id = ? AND status IN (${marks})
    ORDER BY
      CASE WHEN claimed_by IS NULL OR claimed_by='' THEN 0 ELSE 1 END,
      CASE status WHEN 'review' THEN 0 ELSE 1 END,
      updated_at ASC,
      id ASC
    LIMIT ?
  `).all(
    String(guildId),
    ...wanted,
    Math.max(1, Math.min(Number(limit) || 25, 25))
  );
}

function listDashboard(guildId, status = 'all', limit = 100) {
  const n = Math.min(300, Math.max(1, Number(limit) || 100));
  if (status === 'all') return db.prepare(`
    SELECT * FROM forum_character_posts WHERE guild_id=? AND status != 'deleted'
    ORDER BY updated_at DESC, id DESC LIMIT ?
  `).all(String(guildId), n);
  if (!['waiting', 'review', 'approved', 'rejected'].includes(status)) return [];
  return db.prepare(`
    SELECT * FROM forum_character_posts WHERE guild_id=? AND status=?
    ORDER BY updated_at DESC, id DESC LIMIT ?
  `).all(String(guildId), String(status), n);
}

function updateStatus(guildId, threadId, status, { reason = "", staffId = null } = {}) {
  const normalized=clean(status,32);
  const terminal=['approved','rejected','deleted'].includes(normalized);
  const result = db.prepare(`
    UPDATE forum_character_posts
    SET status = ?, review_reason = ?, staff_id = ?, claimed_by = CASE WHEN ? THEN NULL ELSE claimed_by END, claimed_at = CASE WHEN ? THEN NULL ELSE claimed_at END, updated_at = ?
    WHERE guild_id = ? AND thread_id = ?
  `).run(
    normalized,
    clean(reason, 1500),
    staffId ? String(staffId) : null,
    terminal ? 1 : 0,
    terminal ? 1 : 0,
    Date.now(),
    String(guildId),
    String(threadId)
  );
  return result.changes ? getByThread(guildId, threadId) : null;
}

function claimForReview(guildId, threadId, userId) {
  const current=getByThread(guildId,threadId);
  if(!current) return {ok:false,error:'Ficha não encontrada.',record:null};
  if(!['waiting','review'].includes(String(current.status))) return {ok:false,error:'Essa ficha não está mais aguardando análise.',record:current};
  if(current.claimed_by && String(current.claimed_by)!==String(userId)) return {ok:false,error:`Essa ficha já foi assumida por <@${current.claimed_by}>.`,record:current};
  const at=Date.now();
  db.prepare(`UPDATE forum_character_posts SET claimed_by=?,claimed_at=?,updated_at=? WHERE guild_id=? AND thread_id=?`).run(String(userId),at,at,String(guildId),String(threadId));
  return {ok:true,record:getByThread(guildId,threadId)};
}

function releaseClaim(guildId, threadId, userId = null) {
  const current=getByThread(guildId,threadId);
  if(!current) return null;
  if(userId && current.claimed_by && String(current.claimed_by)!==String(userId)) return current;
  db.prepare(`UPDATE forum_character_posts SET claimed_by=NULL,claimed_at=NULL,updated_at=? WHERE guild_id=? AND thread_id=?`).run(Date.now(),String(guildId),String(threadId));
  return getByThread(guildId,threadId);
}

function updateContent(guildId, threadId, patch = {}) {
  const current = getByThread(guildId, threadId);
  if (!current) return null;

  return upsertPost({
    guildId,
    userId: current.user_id,
    threadId,
    starterMessageId: current.starter_message_id,
    characterName: patch.characterName ?? current.character_name,
    ageText: patch.ageText ?? current.age_text,
    robloxAgeText: patch.robloxAgeText ?? current.roblox_age_text,
    categoryText: patch.categoryText ?? current.category_text,
    personality: patch.personality ?? current.personality,
    lore: patch.lore ?? current.lore,
    imageUrl: patch.imageUrl ?? current.image_url,
    status: patch.status ?? current.status,
    reviewReason: patch.reviewReason ?? current.review_reason,
    staffId: patch.staffId ?? current.staff_id
  });
}

function setDetailMessageIds(guildId, threadId, { personalityMessageId = "", loreMessage1Id = "", loreMessage2Id = "" } = {}) {
  const result = db.prepare(`
    UPDATE forum_character_posts
    SET personality_message_id = ?, lore_message_1_id = ?, lore_message_2_id = ?
    WHERE guild_id = ? AND thread_id = ?
  `).run(
    clean(personalityMessageId, 40),
    clean(loreMessage1Id, 40),
    clean(loreMessage2Id, 40),
    String(guildId),
    String(threadId)
  );
  return result.changes ? getByThread(guildId, threadId) : null;
}

function markDeleted(guildId, threadId) {
  return updateStatus(guildId, threadId, "deleted", {});
}

function counts(guildId) {
  const base = { waiting: 0, review: 0, approved: 0, rejected: 0, total: 0 };
  const rows = db.prepare(`
    SELECT status, COUNT(*) AS total
    FROM forum_character_posts
    WHERE guild_id = ? AND status != 'deleted'
    GROUP BY status
  `).all(String(guildId));

  for (const row of rows) {
    const status = String(row.status || "waiting");
    const total = Number(row.total || 0);
    base[status] = total;
    base.total += total;
  }
  return base;
}

module.exports = {
  upsertPost,
  getByThread,
  getByMessage,
  getLatestByUser,
  getLatestAny,
  listByUser,
  listForStaff,
  listDashboard,
  updateStatus,
  updateContent,
  setDetailMessageIds,
  claimForReview,
  releaseClaim,
  markDeleted,
  counts
};
