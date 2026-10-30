const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("./utils/database-path");
const dbPath = resolveDatabasePath();
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
points INTEGER NOT NULL DEFAULT 0,
delinquent_points INTEGER NOT NULL DEFAULT 0,
PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS history (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
type TEXT NOT NULL,
amount INTEGER NOT NULL,
reason TEXT NOT NULL,
staff_id TEXT NOT NULL,
created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
status TEXT NOT NULL DEFAULT 'pending',
reason TEXT,
staff_id TEXT,
created_at INTEGER,
updated_at INTEGER,
PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS warnings (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
level INTEGER NOT NULL DEFAULT 1,
reason TEXT NOT NULL,
staff_id TEXT NOT NULL,
created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
channel_id TEXT,
title TEXT NOT NULL,
description TEXT DEFAULT '',
scheduled_at INTEGER NOT NULL,
cancelled INTEGER NOT NULL DEFAULT 0,
reminder_sent INTEGER NOT NULL DEFAULT 0,
created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS subjects (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
name TEXT NOT NULL,
slug TEXT NOT NULL,
active INTEGER NOT NULL DEFAULT 1,
created_at INTEGER NOT NULL,
UNIQUE(guild_id, slug),
UNIQUE(guild_id, name)
);

CREATE TABLE IF NOT EXISTS grades (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
subject TEXT NOT NULL,
grade REAL NOT NULL,
staff_id TEXT NOT NULL,
created_at INTEGER NOT NULL,
UNIQUE(guild_id, user_id, subject)
);

CREATE TABLE IF NOT EXISTS gangs (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
name TEXT NOT NULL,
tag TEXT NOT NULL,
leader_id TEXT,
color INTEGER DEFAULT 5793266,
created_at INTEGER NOT NULL,
UNIQUE(guild_id, name),
UNIQUE(guild_id, tag)
);

CREATE TABLE IF NOT EXISTS territories (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
name TEXT NOT NULL,
description TEXT DEFAULT '',
image_url TEXT,
gang_id INTEGER,
created_by TEXT,
created_at INTEGER NOT NULL,
updated_at INTEGER NOT NULL,
UNIQUE(guild_id, name),
FOREIGN KEY (gang_id) REFERENCES gangs(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS kurogram_profiles (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
username TEXT NOT NULL,
display_name TEXT NOT NULL,
bio TEXT DEFAULT '',
avatar_url TEXT,
created_at INTEGER NOT NULL,
updated_at INTEGER NOT NULL,
UNIQUE(guild_id, user_id),
UNIQUE(guild_id, username)
);

CREATE TABLE IF NOT EXISTS kurogram_posts (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
image_url TEXT NOT NULL,
caption TEXT DEFAULT '',
media_type TEXT NOT NULL DEFAULT 'image',
thread_id TEXT,
message_id TEXT,
channel_id TEXT,
repost_of INTEGER,
created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_likes (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
post_id INTEGER NOT NULL,
user_id TEXT NOT NULL,
created_at INTEGER NOT NULL,
UNIQUE(guild_id, post_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_dislikes (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
post_id INTEGER NOT NULL,
user_id TEXT NOT NULL,
created_at INTEGER NOT NULL,
UNIQUE(guild_id, post_id, user_id)
);

/*
Likes manipulados pela Staff.
Ficam separados das curtidas reais para não criar usuários falsos.
*/
CREATE TABLE IF NOT EXISTS kurogram_like_boosts (
guild_id TEXT NOT NULL,
post_id INTEGER NOT NULL,
amount INTEGER NOT NULL DEFAULT 0,
updated_by TEXT,
updated_at INTEGER NOT NULL,
PRIMARY KEY (guild_id, post_id)
);

/*
Total de likes exibido no perfil, quando a Staff quiser sobrescrever
o total calculado automaticamente pelas publicações.
*/
CREATE TABLE IF NOT EXISTS kurogram_profile_like_overrides (
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
displayed_total INTEGER NOT NULL DEFAULT 0,
updated_by TEXT,
updated_at INTEGER NOT NULL,
PRIMARY KEY (guild_id, user_id)
);

/*
Total de seguidores exibido no perfil/ranking quando a Staff quiser
sobrescrever a contagem real sem criar contas falsas.
*/
CREATE TABLE IF NOT EXISTS kurogram_profile_follower_overrides (
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
displayed_total INTEGER NOT NULL DEFAULT 0,
updated_by TEXT,
updated_at INTEGER NOT NULL,
PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_comments (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
post_id INTEGER NOT NULL,
user_id TEXT NOT NULL,
content TEXT NOT NULL,
created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kurogram_follows (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
follower_id TEXT NOT NULL,
following_id TEXT NOT NULL,
created_at INTEGER NOT NULL,
UNIQUE(guild_id, follower_id, following_id)
);

CREATE TABLE IF NOT EXISTS kurogram_tags (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
post_id INTEGER NOT NULL,
user_id TEXT NOT NULL,
created_at INTEGER NOT NULL,
UNIQUE(guild_id, post_id, user_id)
);

CREATE TABLE IF NOT EXISTS kurogram_notifications (
id INTEGER PRIMARY KEY AUTOINCREMENT,
guild_id TEXT NOT NULL,
user_id TEXT NOT NULL,
type TEXT NOT NULL,
actor_id TEXT,
post_id INTEGER,
content TEXT DEFAULT '',
read INTEGER NOT NULL DEFAULT 0,
created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_history_user
ON history(guild_id, user_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_kurogram_posts_guild
ON kurogram_posts(guild_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_kurogram_posts_user
ON kurogram_posts(guild_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_kurogram_likes_post
ON kurogram_likes(guild_id, post_id);

CREATE INDEX IF NOT EXISTS idx_kurogram_dislikes_post
ON kurogram_dislikes(guild_id, post_id);
`);

function getColumns(table) {
return db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name);
}

function ensureColumn(table, column, definition) {
if (!getColumns(table).includes(column)) {
db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
}

ensureColumn("history", "reverted_at", "INTEGER");
ensureColumn("history", "reverted_by", "TEXT");
ensureColumn("history", "revert_of", "INTEGER");

ensureColumn("appointments", "description", "TEXT DEFAULT ''");
ensureColumn("appointments", "reminder_sent", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("appointments", "created_at", "INTEGER NOT NULL DEFAULT 0");

ensureColumn("kurogram_profiles", "display_name", "TEXT DEFAULT ''");
ensureColumn("kurogram_profiles", "bio", "TEXT DEFAULT ''");
ensureColumn("kurogram_profiles", "avatar_url", "TEXT");
ensureColumn("kurogram_profiles", "updated_at", "INTEGER NOT NULL DEFAULT 0");

ensureColumn("kurogram_posts", "media_type", "TEXT NOT NULL DEFAULT 'image'");
ensureColumn("kurogram_posts", "thread_id", "TEXT");
ensureColumn("kurogram_posts", "message_id", "TEXT");
ensureColumn("kurogram_posts", "channel_id", "TEXT");
ensureColumn("kurogram_posts", "repost_of", "INTEGER");

const ensureUser = db.prepare(`
INSERT INTO users (guild_id, user_id)
VALUES (?, ?)
ON CONFLICT(guild_id, user_id) DO NOTHING
`);

function getUser(guildId, userId) {
ensureUser.run(guildId, userId);

return db.prepare(`
SELECT points, delinquent_points
FROM users
WHERE guild_id = ? AND user_id = ?
`).get(guildId, userId);
}

function changePoints(guildId, userId, type, amount, reason, staffId) {
ensureUser.run(guildId, userId);

const field =
type === "delinquent"
? "delinquent_points"
: "points";

db.prepare(`
UPDATE users
SET ${field} = ${field} + ?
WHERE guild_id = ? AND user_id = ?
`).run(
amount,
guildId,
userId
);

db.prepare(`
INSERT INTO history
(guild_id, user_id, type, amount, reason, staff_id, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
`).run(
guildId,
userId,
type,
amount,
reason,
staffId,
Date.now()
);

return getUser(
guildId,
userId
);
}

function setPoints(guildId, userId, type, value, reason, staffId) {
ensureUser.run(
guildId,
userId
);

const current =
getUser(
guildId,
userId
);

const field =
type === "delinquent"
? "delinquent_points"
: "points";

const oldValue =
current[field];

db.prepare(`
UPDATE users
SET ${field} = ?
WHERE guild_id = ? AND user_id = ?
`).run(
value,
guildId,
userId
);

db.prepare(`
INSERT INTO history
(guild_id, user_id, type, amount, reason, staff_id, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
`).run(
guildId,
userId,
type,
value - oldValue,
reason,
staffId,
Date.now()
);

return getUser(
guildId,
userId
);
}

function ranking(guildId, type, limit = 10) {
const field =
type === "delinquent"
? "delinquent_points"
: "points";

return db.prepare(`
SELECT user_id, ${field} AS points
FROM users
WHERE guild_id = ?
ORDER BY ${field} DESC
LIMIT ?
`).all(
guildId,
limit
);
}

function getHistory(guildId, userId, type) {
return db.prepare(`
SELECT id, amount, reason, staff_id, created_at, reverted_at, reverted_by, revert_of
FROM history
WHERE guild_id = ? AND user_id = ? AND type = ?
ORDER BY id DESC
LIMIT 10
`).all(
guildId,
userId,
type
);
}

function getLastReversibleHistory(guildId, userId, type = "normal") {
return db.prepare(`
SELECT id,guild_id,user_id,type,amount,reason,staff_id,created_at,reverted_at,reverted_by,revert_of
FROM history
WHERE guild_id=? AND user_id=? AND type=? AND reverted_at IS NULL AND revert_of IS NULL
ORDER BY id DESC LIMIT 1
`).get(String(guildId),String(userId),String(type)) || null;
}

function undoHistoryEntry(guildId, historyId, staffId) {
const tx=db.transaction(()=>{
  const row=db.prepare(`SELECT * FROM history WHERE guild_id=? AND id=?`).get(String(guildId),Number(historyId));
  if(!row) throw new Error("Movimentação não encontrada.");
  if(row.reverted_at) throw new Error("Essa movimentação já foi desfeita.");
  if(row.revert_of) throw new Error("Não é possível desfazer um registro de estorno.");
  ensureUser.run(String(guildId),String(row.user_id));
  const field=row.type==="delinquent"?"delinquent_points":"points";
  const current=getUser(String(guildId),String(row.user_id));
  const next=Math.max(0,Number(current?.[field]||0)-Number(row.amount||0));
  const effectiveDelta=next-Number(current?.[field]||0);
  db.prepare(`UPDATE users SET ${field}=? WHERE guild_id=? AND user_id=?`).run(next,String(guildId),String(row.user_id));
  const at=Date.now();
  db.prepare(`UPDATE history SET reverted_at=?,reverted_by=? WHERE guild_id=? AND id=?`).run(at,String(staffId),String(guildId),Number(historyId));
  db.prepare(`INSERT INTO history (guild_id,user_id,type,amount,reason,staff_id,created_at,revert_of) VALUES (?,?,?,?,?,?,?,?)`).run(String(guildId),String(row.user_id),String(row.type),effectiveDelta,`Estorno de #${row.id}: ${String(row.reason||'movimentação').slice(0,400)}`,String(staffId),at,Number(row.id));
  return {original:row,user:getUser(String(guildId),String(row.user_id)),effectiveDelta};
});
return tx();
}

function setApproval(guildId, userId, status, reason, staffId) {
const now =
Date.now();

db.prepare(`
INSERT INTO approvals
(guild_id, user_id, status, reason, staff_id, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(guild_id, user_id) DO UPDATE SET
status = excluded.status,
reason = excluded.reason,
staff_id = excluded.staff_id,
updated_at = excluded.updated_at
`).run(
guildId,
userId,
status,
reason || null,
staffId || null,
now,
now
);
}

function getApproval(guildId, userId) {
return db.prepare(`
SELECT *
FROM approvals
WHERE guild_id = ? AND user_id = ?
`).get(
guildId,
userId
);
}

function pending(guildId) {
return db.prepare(`
SELECT user_id
FROM approvals
WHERE guild_id = ? AND status = 'pending'
ORDER BY updated_at ASC
`).all(
guildId
);
}

function addWarning(guildId, userId, level, reason, staffId) {
return db.prepare(`
INSERT INTO warnings
(guild_id, user_id, level, reason, staff_id, created_at)
VALUES (?, ?, ?, ?, ?, ?)
`).run(
guildId,
userId,
level,
reason,
staffId,
Date.now()
).lastInsertRowid;
}

function getWarnings(guildId, userId, limit = 10) {
return db.prepare(`
SELECT id, level, reason, staff_id, created_at
FROM warnings
WHERE guild_id = ? AND user_id = ?
ORDER BY id DESC
LIMIT ?
`).all(
guildId,
userId,
limit
);
}

function countWarnings(guildId, userId) {
return db.prepare(`
SELECT
COUNT(*) AS total,
COALESCE(SUM(level), 0) AS points
FROM warnings
WHERE guild_id = ? AND user_id = ?
`).get(
guildId,
userId
);
}

function removeWarning(guildId, warningId) {
return db.prepare(`
DELETE FROM warnings
WHERE guild_id = ? AND id = ?
`).run(
guildId,
warningId
).changes > 0;
}

function createAppointment(
guildId,
userId,
channelId,
title,
scheduledAt,
description = ""
) {
return db.prepare(`
INSERT INTO appointments
(
guild_id,
user_id,
channel_id,
title,
description,
scheduled_at,
cancelled,
reminder_sent,
created_at
)
VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)
`).run(
guildId,
userId,
channelId || null,
title,
description || "",
scheduledAt,
Date.now()
).lastInsertRowid;
}

function listAppointments(guildId, limit = 20) {
return db.prepare(`
SELECT *
FROM appointments
WHERE guild_id = ?
AND cancelled = 0
AND scheduled_at > ?
ORDER BY scheduled_at ASC
LIMIT ?
`).all(
guildId,
Date.now(),
limit
);
}

function listUserAppointments(guildId, userId, limit = 20) {
return db.prepare(`
SELECT *
FROM appointments
WHERE guild_id = ?
AND user_id = ?
AND cancelled = 0
AND scheduled_at > ?
ORDER BY scheduled_at ASC
LIMIT ?
`).all(
guildId,
userId,
Date.now(),
limit
);
}

function getAppointment(guildId, appointmentId) {
return db.prepare(`
SELECT *
FROM appointments
WHERE guild_id = ?
AND id = ?
`).get(
guildId,
appointmentId
);
}

function cancelAppointment(guildId, appointmentId) {
return db.prepare(`
UPDATE appointments
SET cancelled = 1
WHERE guild_id = ?
AND id = ?
AND cancelled = 0
`).run(
guildId,
appointmentId
).changes > 0;
}

function slugifySubject(name) {
return String(name)
.normalize("NFD")
.replace(/[\u0300-\u036f]/g, "")
.toLowerCase()
.trim()
.replace(/[^a-z0-9]+/g, "_")
.replace(/^_+|_+$/g, "")
.slice(0, 80);
}

const defaultSubjects = [
"Matemática",
"Português",
"História",
"Geografia",
"Ciências",
"Inglês",
"Educação Física"
];

function seedDefaultSubjects(guildId) {
const insert =
db.prepare(`
INSERT OR IGNORE INTO subjects
(guild_id, name, slug, active, created_at)
VALUES (?, ?, ?, 1, ?)
`);

const now =
Date.now();

for (const name of defaultSubjects) {
insert.run(
guildId,
name,
slugifySubject(name),
now
);
}
}

function getSubject(guildId, nameOrSlug) {
const value =
String(nameOrSlug || "").trim();

return db.prepare(`
SELECT *
FROM subjects
WHERE guild_id = ?
AND (
LOWER(name) = LOWER(?)
OR LOWER(slug) = LOWER(?)
)
LIMIT 1
`).get(
guildId,
value,
value
);
}

function addSubject(guildId, name) {
seedDefaultSubjects(
guildId
);

const cleanName =
String(name || "").trim();

if (!cleanName) {
throw new Error(
"O nome da matéria é obrigatório."
);
}

const slug =
slugifySubject(
cleanName
);

if (!slug) {
throw new Error(
"Nome da matéria inválido."
);
}

const existing =
db.prepare(`
SELECT *
FROM subjects
WHERE guild_id = ?
AND (
LOWER(name) = LOWER(?)
OR LOWER(slug) = LOWER(?)
)
LIMIT 1
`).get(
guildId,
cleanName,
slug
);

if (existing) {
if (!existing.active) {
db.prepare(`
UPDATE subjects
SET active = 1,
name = ?
WHERE guild_id = ?
AND id = ?
`).run(
cleanName,
guildId,
existing.id
);

return getSubject(
guildId,
existing.slug
);
}

throw new Error(
"Essa matéria já existe."
);
}

db.prepare(`
INSERT INTO subjects
(guild_id, name, slug, active, created_at)
VALUES (?, ?, ?, 1, ?)
`).run(
guildId,
cleanName,
slug,
Date.now()
);

return getSubject(
guildId,
slug
);
}

function removeSubject(guildId, nameOrSlug) {
const subject =
getSubject(
guildId,
nameOrSlug
);

if (!subject) {
return false;
}

db.prepare(`
UPDATE subjects
SET active = 0
WHERE guild_id = ?
AND id = ?
`).run(
guildId,
subject.id
);

return true;
}

function listSubjects(guildId) {
seedDefaultSubjects(
guildId
);

return db.prepare(`
SELECT *
FROM subjects
WHERE guild_id = ?
AND active = 1
ORDER BY name COLLATE NOCASE ASC
`).all(
guildId
);
}

function setGrade(guildId, userId, subject, grade, staffId) {
seedDefaultSubjects(
guildId
);

const selected =
getSubject(
guildId,
subject
);

if (
!selected ||
!selected.active
) {
throw new Error(
"Essa matéria não está cadastrada no boletim."
);
}

const value =
Number(grade);

if (
!Number.isFinite(value) ||
value < 0 ||
value > 10
) {
throw new Error(
"A nota precisa estar entre 0 e 10."
);
}

db.prepare(`
INSERT INTO grades
(
guild_id,
user_id,
subject,
grade,
staff_id,
created_at
)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT(guild_id, user_id, subject)
DO UPDATE SET
grade = excluded.grade,
staff_id = excluded.staff_id,
created_at = excluded.created_at
`).run(
guildId,
userId,
selected.slug,
value,
staffId,
Date.now()
);

return getGrades(
guildId,
userId
);
}

function getGrades(guildId, userId) {
seedDefaultSubjects(
guildId
);

return db.prepare(`
SELECT
g.subject,
COALESCE(s.name, g.subject) AS subject_name,
g.grade,
g.staff_id,
g.created_at
FROM grades g
LEFT JOIN subjects s
ON s.guild_id = g.guild_id
AND s.slug = g.subject
WHERE g.guild_id = ?
AND g.user_id = ?
AND (
s.active = 1
OR s.active IS NULL
)
ORDER BY
COALESCE(s.name, g.subject)
COLLATE NOCASE ASC
`).all(
guildId,
userId
);
}

function removeGrade(guildId, userId, subject) {
const selected =
getSubject(
guildId,
subject
);

if (!selected) {
throw new Error(
"Essa matéria não existe."
);
}

return db.prepare(`
DELETE FROM grades
WHERE guild_id = ?
AND user_id = ?
AND subject = ?
`).run(
guildId,
userId,
selected.slug
).changes > 0;
}

function getGangByName(guildId, name) {
return db.prepare(`
SELECT *
FROM gangs
WHERE guild_id = ?
AND (
LOWER(name) = LOWER(?)
OR LOWER(tag) = LOWER(?)
)
LIMIT 1
`).get(
guildId,
name,
name
);
}

function createGang(
guildId,
name,
tag,
leaderId,
color = 5793266
) {
const result =
db.prepare(`
INSERT INTO gangs
(
guild_id,
name,
tag,
leader_id,
color,
created_at
)
VALUES (?, ?, ?, ?, ?, ?)
`).run(
guildId,
name,
tag,
leaderId || null,
color,
Date.now()
);

return db.prepare(`
SELECT *
FROM gangs
WHERE guild_id = ?
AND id = ?
`).get(
guildId,
result.lastInsertRowid
);
}

function listGangs(guildId) {
return db.prepare(`
SELECT *
FROM gangs
WHERE guild_id = ?
ORDER BY name COLLATE NOCASE ASC
`).all(
guildId
);
}

function updateGang(
guildId,
gangId,
name,
tag,
leaderId,
color
) {
const current =
db.prepare(`
SELECT *
FROM gangs
WHERE guild_id = ?
AND id = ?
`).get(
guildId,
gangId
);

if (!current) {
throw new Error(
"Gangue não encontrada."
);
}

db.prepare(`
UPDATE gangs
SET
name = ?,
tag = ?,
leader_id = ?,
color = ?
WHERE guild_id = ?
AND id = ?
`).run(
name ?? current.name,
tag ?? current.tag,
leaderId ?? current.leader_id,
color ?? current.color,
guildId,
gangId
);

return db.prepare(`
SELECT *
FROM gangs
WHERE guild_id = ?
AND id = ?
`).get(
guildId,
gangId
);
}

function removeGang(guildId, gangId) {
db.prepare(`
UPDATE territories
SET
gang_id = NULL,
updated_at = ?
WHERE guild_id = ?
AND gang_id = ?
`).run(
Date.now(),
guildId,
gangId
);

return db.prepare(`
DELETE FROM gangs
WHERE guild_id = ?
AND id = ?
`).run(
guildId,
gangId
).changes > 0;
}

function getTerritoryByName(guildId, name) {
return db.prepare(`
SELECT
t.*,
g.name AS gang_name,
g.tag AS gang_tag,
g.leader_id AS gang_leader_id,
g.color AS gang_color
FROM territories t
LEFT JOIN gangs g
ON g.id = t.gang_id
AND g.guild_id = t.guild_id
WHERE t.guild_id = ?
AND LOWER(t.name) = LOWER(?)
LIMIT 1
`).get(
guildId,
name
);
}

function createTerritory(
guildId,
name,
description = "",
imageUrl = null,
createdBy = null
) {
const now =
Date.now();

const result =
db.prepare(`
INSERT INTO territories
(
guild_id,
name,
description,
image_url,
gang_id,
created_by,
created_at,
updated_at
)
VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
`).run(
guildId,
name,
description || "",
imageUrl || null,
createdBy || null,
now,
now
);

return db.prepare(`
SELECT
t.*,
g.name AS gang_name,
g.tag AS gang_tag,
g.leader_id AS gang_leader_id,
g.color AS gang_color
FROM territories t
LEFT JOIN gangs g
ON g.id = t.gang_id
AND g.guild_id = t.guild_id
WHERE t.guild_id = ?
AND t.id = ?
`).get(
guildId,
result.lastInsertRowid
);
}

function listTerritories(guildId) {
return db.prepare(`
SELECT
t.*,
g.name AS gang_name,
g.tag AS gang_tag,
g.leader_id AS gang_leader_id,
g.color AS gang_color
FROM territories t
LEFT JOIN gangs g
ON g.id = t.gang_id
AND g.guild_id = t.guild_id
WHERE t.guild_id = ?
ORDER BY t.name COLLATE NOCASE ASC
`).all(
guildId
);
}

function updateTerritory(
guildId,
territoryId,
newName,
description,
imageUrl
) {
const current =
db.prepare(`
SELECT *
FROM territories
WHERE guild_id = ?
AND id = ?
`).get(
guildId,
territoryId
);

if (!current) {
throw new Error(
"Território não encontrado."
);
}

const finalName =
newName ||
current.name;

const finalDescription =
description === undefined ||
description === null
? current.description
: description;

const finalImage =
imageUrl === undefined
? current.image_url
: imageUrl;

db.prepare(`
UPDATE territories
SET
name = ?,
description = ?,
image_url = ?,
updated_at = ?
WHERE guild_id = ?
AND id = ?
`).run(
finalName,
finalDescription || "",
finalImage || null,
Date.now(),
guildId,
territoryId
);

return getTerritoryByName(
guildId,
finalName
);
}

function removeTerritory(guildId, territoryId) {
return db.prepare(`
DELETE FROM territories
WHERE guild_id = ?
AND id = ?
`).run(
guildId,
territoryId
).changes > 0;
}

function setTerritoryGang(guildId, territoryId, gangId) {
db.prepare(`
UPDATE territories
SET
gang_id = ?,
updated_at = ?
WHERE guild_id = ?
AND id = ?
`).run(
gangId || null,
Date.now(),
guildId,
territoryId
);

return db.prepare(`
SELECT
t.*,
g.name AS gang_name,
g.tag AS gang_tag,
g.leader_id AS gang_leader_id,
g.color AS gang_color
FROM territories t
LEFT JOIN gangs g
ON g.id = t.gang_id
AND g.guild_id = t.guild_id
WHERE t.guild_id = ?
AND t.id = ?
`).get(
guildId,
territoryId
);
}

function kurogramCreateProfile(guildId, userId, username, avatarUrl) {
const now =
Date.now();

db.prepare(`
INSERT OR IGNORE INTO kurogram_profiles
(
guild_id,
user_id,
username,
display_name,
bio,
avatar_url,
created_at,
updated_at
)
VALUES (?, ?, ?, ?, '', ?, ?, ?)
`).run(
guildId,
userId,
username,
username,
avatarUrl || null,
now,
now
);

return kurogramGetProfile(
guildId,
userId
);
}

function kurogramGetProfile(guildId, userId) {
return db.prepare(`
SELECT *
FROM kurogram_profiles
WHERE guild_id = ?
AND user_id = ?
`).get(
guildId,
userId
);
}

function kurogramGetProfileByUsername(guildId, username) {
return db.prepare(`
SELECT *
FROM kurogram_profiles
WHERE guild_id = ?
AND LOWER(username) = LOWER(?)
`).get(
guildId,
username
);
}

function kurogramListProfiles(guildId, { query = "", limit = 50 } = {}) {
const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 50)));
const q = String(query || "").trim();
let rows;

if (q) {
  const like = `%${q}%`;
  rows = db.prepare(`
    SELECT *
    FROM kurogram_profiles
    WHERE guild_id = ?
      AND (
        user_id LIKE ?
        OR username LIKE ? COLLATE NOCASE
        OR display_name LIKE ? COLLATE NOCASE
      )
    ORDER BY updated_at DESC, username COLLATE NOCASE ASC
    LIMIT ?
  `).all(guildId, like, like, like, safeLimit);
} else {
  rows = db.prepare(`
    SELECT *
    FROM kurogram_profiles
    WHERE guild_id = ?
    ORDER BY updated_at DESC, username COLLATE NOCASE ASC
    LIMIT ?
  `).all(guildId, safeLimit);
}

return rows.map(profile => ({
  ...profile,
  posts: kurogramCountPosts(guildId, profile.user_id),
  likes: kurogramGetProfileLikeStats(guildId, profile.user_id),
  followers: kurogramGetProfileFollowerStats(guildId, profile.user_id)
}));
}


function kurogramUpdateProfile(
guildId,
userId,
username,
displayName,
bio
) {
const existing =
kurogramGetProfileByUsername(
guildId,
username
);

if (
existing &&
existing.user_id !== userId
) {
throw new Error(
"Esse nome de usuário já está sendo usado."
);
}

db.prepare(`
UPDATE kurogram_profiles
SET
username = ?,
display_name = ?,
bio = ?,
updated_at = ?
WHERE guild_id = ?
AND user_id = ?
`).run(
username,
displayName,
bio || "",
Date.now(),
guildId,
userId
);

return kurogramGetProfile(
guildId,
userId
);
}

function kurogramUpdateAvatar(guildId, userId, avatarUrl) {
db.prepare(`
UPDATE kurogram_profiles
SET
avatar_url = ?,
updated_at = ?
WHERE guild_id = ?
AND user_id = ?
`).run(
avatarUrl,
Date.now(),
guildId,
userId
);

return kurogramGetProfile(
guildId,
userId
);
}

function kurogramTableExists(tableName) {
return Boolean(
  db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`).get(String(tableName))
);
}

function kurogramDeleteProfile(guildId, userId) {
const profile = kurogramGetProfile(guildId, userId);
if (!profile) return null;

const postCount = Number(db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_posts
WHERE guild_id = ? AND user_id = ?
`).get(guildId, userId)?.total || 0);

const transaction = db.transaction(() => {
  // Tabelas do Kurogram+ usam o mesmo SQLite, mas podem não existir em instalações antigas.
  if (kurogramTableExists("kurogram_saved_posts")) {
    db.prepare(`
      DELETE FROM kurogram_saved_posts
      WHERE guild_id = ?
        AND (user_id = ? OR post_id IN (
          SELECT id FROM kurogram_posts WHERE guild_id = ? AND user_id = ?
        ))
    `).run(guildId, userId, guildId, userId);
  }

  if (kurogramTableExists("kurogram_verified")) {
    db.prepare(`DELETE FROM kurogram_verified WHERE guild_id = ? AND user_id = ?`).run(guildId, userId);
  }

  if (kurogramTableExists("kurogram_stories")) {
    db.prepare(`DELETE FROM kurogram_stories WHERE guild_id = ? AND user_id = ?`).run(guildId, userId);
  }

  db.prepare(`
    DELETE FROM kurogram_notifications
    WHERE guild_id = ? AND (
      user_id = ? OR actor_id = ? OR post_id IN (
        SELECT id FROM kurogram_posts WHERE guild_id = ? AND user_id = ?
      )
    )
  `).run(guildId, userId, userId, guildId, userId);

  db.prepare(`
    DELETE FROM kurogram_comments
    WHERE guild_id = ? AND (
      user_id = ? OR post_id IN (
        SELECT id FROM kurogram_posts WHERE guild_id = ? AND user_id = ?
      )
    )
  `).run(guildId, userId, guildId, userId);

  db.prepare(`
    DELETE FROM kurogram_tags
    WHERE guild_id = ? AND (
      user_id = ? OR post_id IN (
        SELECT id FROM kurogram_posts WHERE guild_id = ? AND user_id = ?
      )
    )
  `).run(guildId, userId, guildId, userId);

  for (const table of ["kurogram_likes", "kurogram_dislikes"]) {
    db.prepare(`
      DELETE FROM ${table}
      WHERE guild_id = ? AND (
        user_id = ? OR post_id IN (
          SELECT id FROM kurogram_posts WHERE guild_id = ? AND user_id = ?
        )
      )
    `).run(guildId, userId, guildId, userId);
  }

  db.prepare(`
    DELETE FROM kurogram_like_boosts
    WHERE guild_id = ? AND post_id IN (
      SELECT id FROM kurogram_posts WHERE guild_id = ? AND user_id = ?
    )
  `).run(guildId, guildId, userId);

  db.prepare(`
    DELETE FROM kurogram_follows
    WHERE guild_id = ? AND (follower_id = ? OR following_id = ?)
  `).run(guildId, userId, userId);

  db.prepare(`DELETE FROM kurogram_profile_like_overrides WHERE guild_id = ? AND user_id = ?`).run(guildId, userId);
  db.prepare(`DELETE FROM kurogram_profile_follower_overrides WHERE guild_id = ? AND user_id = ?`).run(guildId, userId);
  db.prepare(`DELETE FROM kurogram_posts WHERE guild_id = ? AND user_id = ?`).run(guildId, userId);
  db.prepare(`DELETE FROM kurogram_profiles WHERE guild_id = ? AND user_id = ?`).run(guildId, userId);
});

transaction();
return { profile, postsDeleted: postCount };
}

function kurogramCreatePost(
guildId,
userId,
mediaUrl,
caption = "",
mediaType = "image",
repostOf = null
) {
const type =
mediaType === "video"
? "video"
: "image";

return db.prepare(`
INSERT INTO kurogram_posts
(
guild_id,
user_id,
image_url,
caption,
media_type,
repost_of,
created_at
)
VALUES (?, ?, ?, ?, ?, ?, ?)
`).run(
guildId,
userId,
mediaUrl,
caption || "",
type,
repostOf || null,
Date.now()
).lastInsertRowid;
}

function kurogramSetPostDiscordData(
guildId,
postId,
channelId,
messageId,
threadId = null
) {
return db.prepare(`
UPDATE kurogram_posts
SET
channel_id = ?,
message_id = ?,
thread_id = ?
WHERE guild_id = ?
AND id = ?
`).run(
channelId || null,
messageId || null,
threadId || null,
guildId,
postId
).changes > 0;
}

function kurogramGetPost(guildId, postId) {
return db.prepare(`
SELECT *
FROM kurogram_posts
WHERE guild_id = ?
AND id = ?
`).get(
guildId,
postId
);
}

function kurogramGetPostAnyGuild(postId) {
return db.prepare(`
SELECT *
FROM kurogram_posts
WHERE id = ?
LIMIT 1
`).get(postId);
}

function kurogramGetPostByMessageId(guildId, messageId) {
return db.prepare(`
SELECT *
FROM kurogram_posts
WHERE guild_id = ?
AND message_id = ?
LIMIT 1
`).get(guildId, String(messageId || ''));
}

function kurogramRecoverPost({
  guildId,
  postId,
  userId,
  imageUrl,
  caption = '',
  mediaType = 'image',
  repostOf = null,
  channelId = null,
  messageId = null,
  threadId = null,
  createdAt = Date.now()
} = {}) {
  const id = Number(postId);
  if (!guildId || !userId || !Number.isSafeInteger(id) || id < 1 || !imageUrl) {
    throw new Error('Dados insuficientes para recuperar a publicação.');
  }

  const existing = kurogramGetPostAnyGuild(id);
  if (existing) {
    if (String(existing.guild_id) !== String(guildId)) {
      throw new Error('Esse ID de publicação pertence a outro servidor.');
    }
    return existing;
  }

  db.prepare(`
    INSERT INTO kurogram_posts (
      id, guild_id, user_id, image_url, caption, media_type, repost_of,
      channel_id, message_id, thread_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(guildId),
    String(userId),
    String(imageUrl),
    String(caption || ''),
    mediaType === 'video' ? 'video' : 'image',
    repostOf || null,
    channelId ? String(channelId) : null,
    messageId ? String(messageId) : null,
    threadId ? String(threadId) : null,
    Number(createdAt) || Date.now()
  );

  return kurogramGetPost(guildId, id);
}

function kurogramDeletePost(guildId, postId, userId = null) {
const post =
kurogramGetPost(
guildId,
postId
);

if (!post) {
return false;
}

if (
userId &&
post.user_id !== userId
) {
return false;
}

const transaction =
db.transaction(() => {
db.prepare(`
DELETE FROM kurogram_likes
WHERE guild_id = ?
AND post_id = ?
`).run(
guildId,
postId
);

db.prepare(`
DELETE FROM kurogram_dislikes
WHERE guild_id = ?
AND post_id = ?
`).run(
guildId,
postId
);

db.prepare(`
DELETE FROM kurogram_like_boosts
WHERE guild_id = ?
AND post_id = ?
`).run(
guildId,
postId
);

db.prepare(`
DELETE FROM kurogram_comments
WHERE guild_id = ?
AND post_id = ?
`).run(
guildId,
postId
);

db.prepare(`
DELETE FROM kurogram_tags
WHERE guild_id = ?
AND post_id = ?
`).run(
guildId,
postId
);

db.prepare(`
DELETE FROM kurogram_notifications
WHERE guild_id = ?
AND post_id = ?
`).run(
guildId,
postId
);

db.prepare(`
DELETE FROM kurogram_posts
WHERE guild_id = ?
AND id = ?
`).run(
guildId,
postId
);
});

transaction();

return true;
}

function kurogramGetUserPosts(guildId, userId, limit = 20) {
return db.prepare(`
SELECT *
FROM kurogram_posts
WHERE guild_id = ?
AND user_id = ?
ORDER BY created_at DESC
LIMIT ?
`).all(
guildId,
userId,
limit
);
}

function kurogramCountPosts(guildId, userId) {
return db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_posts
WHERE guild_id = ?
AND user_id = ?
`).get(
guildId,
userId
).total;
}

function kurogramGetFeed(guildId, userId, limit = 10) {
return db.prepare(`
SELECT *
FROM kurogram_posts
WHERE guild_id = ?
AND (
user_id = ?
OR user_id IN (
SELECT following_id
FROM kurogram_follows
WHERE guild_id = ?
AND follower_id = ?
)
)
ORDER BY created_at DESC
LIMIT ?
`).all(
guildId,
userId,
guildId,
userId,
limit
);
}

function kurogramGetReels(guildId, limit = 10) {
return db.prepare(`
SELECT *
FROM kurogram_posts
WHERE guild_id = ?
AND media_type = 'video'
ORDER BY created_at DESC
LIMIT ?
`).all(
guildId,
limit
);
}

function kurogramLikePost(guildId, postId, userId) {
return db.prepare(`
INSERT OR IGNORE INTO kurogram_likes
(guild_id, post_id, user_id, created_at)
VALUES (?, ?, ?, ?)
`).run(
guildId,
postId,
userId,
Date.now()
).changes > 0;
}

function kurogramUnlikePost(guildId, postId, userId) {
return db.prepare(`
DELETE FROM kurogram_likes
WHERE guild_id = ?
AND post_id = ?
AND user_id = ?
`).run(
guildId,
postId,
userId
).changes > 0;
}

function kurogramHasLiked(guildId, postId, userId) {
return !!db.prepare(`
SELECT 1
FROM kurogram_likes
WHERE guild_id = ?
AND post_id = ?
AND user_id = ?
`).get(
guildId,
postId,
userId
);
}

function kurogramCountLikes(guildId, postId) {
return db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_likes
WHERE guild_id = ?
AND post_id = ?
`).get(
guildId,
postId
).total;
}

/*
============================================================================
KUROGRAM - LIKES MANIPULADOS
============================================================================
*/

function kurogramGetFakeLikes(guildId, postId) {
const row = db.prepare(`
SELECT amount
FROM kurogram_like_boosts
WHERE guild_id = ?
AND post_id = ?
`).get(
guildId,
postId
);

return Math.max(
0,
Number(row?.amount || 0)
);
}

function kurogramSetFakeLikes(
guildId,
postId,
amount,
staffId = null
) {
const safeAmount = Math.max(
0,
Math.floor(Number(amount || 0))
);

db.prepare(`
INSERT INTO kurogram_like_boosts (
guild_id,
post_id,
amount,
updated_by,
updated_at
)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT(guild_id, post_id)
DO UPDATE SET
amount = excluded.amount,
updated_by = excluded.updated_by,
updated_at = excluded.updated_at
`).run(
guildId,
postId,
safeAmount,
staffId,
Date.now()
);

return safeAmount;
}

function kurogramAddFakeLikes(
guildId,
postId,
amount,
staffId = null
) {
const delta = Math.max(
0,
Math.floor(Number(amount || 0))
);

return kurogramSetFakeLikes(
guildId,
postId,
kurogramGetFakeLikes(guildId, postId) + delta,
staffId
);
}

function kurogramRemoveFakeLikes(
guildId,
postId,
amount,
staffId = null
) {
const delta = Math.max(
0,
Math.floor(Number(amount || 0))
);

return kurogramSetFakeLikes(
guildId,
postId,
Math.max(
0,
kurogramGetFakeLikes(guildId, postId) - delta
),
staffId
);
}

function kurogramResetFakeLikes(
guildId,
postId,
staffId = null
) {
return kurogramSetFakeLikes(
guildId,
postId,
0,
staffId
);
}

function kurogramCountDisplayedLikes(
guildId,
postId
) {
return (
kurogramCountLikes(guildId, postId) +
kurogramGetFakeLikes(guildId, postId)
);
}

function kurogramGetLikeStats(
guildId,
postId
) {
const real = kurogramCountLikes(
guildId,
postId
);

const manipulated = kurogramGetFakeLikes(
guildId,
postId
);

return {
real,
manipulated,
displayed: real + manipulated
};
}

function kurogramGetProfileLikeOverride(
guildId,
userId
) {
const row = db.prepare(`
SELECT displayed_total
FROM kurogram_profile_like_overrides
WHERE guild_id = ?
AND user_id = ?
`).get(
guildId,
userId
);

if (!row) {
return null;
}

return Math.max(
0,
Number(row.displayed_total) || 0
);
}

function kurogramSetProfileLikeOverride(
guildId,
userId,
total,
updatedBy = null
) {
const safeTotal = Math.max(
0,
Math.floor(Number(total) || 0)
);

db.prepare(`
INSERT INTO kurogram_profile_like_overrides
(guild_id, user_id, displayed_total, updated_by, updated_at)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT(guild_id, user_id) DO UPDATE SET
displayed_total = excluded.displayed_total,
updated_by = excluded.updated_by,
updated_at = excluded.updated_at
`).run(
guildId,
userId,
safeTotal,
updatedBy,
Date.now()
);

return safeTotal;
}

function kurogramResetProfileLikeOverride(
guildId,
userId
) {
return db.prepare(`
DELETE FROM kurogram_profile_like_overrides
WHERE guild_id = ?
AND user_id = ?
`).run(
guildId,
userId
).changes > 0;
}

function kurogramGetProfileLikeStats(
guildId,
userId
) {
const automatic = kurogramCountReceivedLikes(
guildId,
userId
);

const override = kurogramGetProfileLikeOverride(
guildId,
userId
);

return {
automatic,
override,
displayed:
  override === null
    ? automatic
    : override,
overridden:
  override !== null
};
}

function kurogramCountDisplayedReceivedLikes(
guildId,
userId
) {
return kurogramGetProfileLikeStats(
guildId,
userId
).displayed;
}

function kurogramGetProfileFollowerOverride(guildId, userId) {
const row = db.prepare(`
SELECT displayed_total
FROM kurogram_profile_follower_overrides
WHERE guild_id = ? AND user_id = ?
`).get(guildId, userId);

if (!row) return null;
return Math.max(0, Number(row.displayed_total) || 0);
}

function kurogramSetProfileFollowerOverride(guildId, userId, total, updatedBy = null) {
const safeTotal = Math.max(0, Math.floor(Number(total) || 0));

db.prepare(`
INSERT INTO kurogram_profile_follower_overrides
(guild_id, user_id, displayed_total, updated_by, updated_at)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT(guild_id, user_id) DO UPDATE SET
  displayed_total = excluded.displayed_total,
  updated_by = excluded.updated_by,
  updated_at = excluded.updated_at
`).run(guildId, userId, safeTotal, updatedBy, Date.now());

return safeTotal;
}

function kurogramResetProfileFollowerOverride(guildId, userId) {
return db.prepare(`
DELETE FROM kurogram_profile_follower_overrides
WHERE guild_id = ? AND user_id = ?
`).run(guildId, userId).changes > 0;
}

function kurogramGetProfileFollowerStats(guildId, userId) {
const automatic = kurogramCountFollowers(guildId, userId);
const override = kurogramGetProfileFollowerOverride(guildId, userId);
return {
  automatic,
  override,
  displayed: override === null ? automatic : override,
  overridden: override !== null
};
}

function kurogramCountDisplayedFollowers(guildId, userId) {
return kurogramGetProfileFollowerStats(guildId, userId).displayed;
}

function kurogramGetGuildStats(guildId) {
const one = (sql) => Number(db.prepare(sql).get(guildId)?.total || 0);
return {
  profiles: one(`SELECT COUNT(*) AS total FROM kurogram_profiles WHERE guild_id = ?`),
  posts: one(`SELECT COUNT(*) AS total FROM kurogram_posts WHERE guild_id = ?`),
  follows: one(`SELECT COUNT(*) AS total FROM kurogram_follows WHERE guild_id = ?`),
  likes: one(`SELECT COUNT(*) AS total FROM kurogram_likes WHERE guild_id = ?`),
  comments: one(`SELECT COUNT(*) AS total FROM kurogram_comments WHERE guild_id = ?`)
};
}

function kurogramDislikePost(guildId, postId, userId) {
return db.prepare(`
INSERT OR IGNORE INTO kurogram_dislikes
(guild_id, post_id, user_id, created_at)
VALUES (?, ?, ?, ?)
`).run(
guildId,
postId,
userId,
Date.now()
).changes > 0;
}

function kurogramUndislikePost(guildId, postId, userId) {
return db.prepare(`
DELETE FROM kurogram_dislikes
WHERE guild_id = ?
AND post_id = ?
AND user_id = ?
`).run(
guildId,
postId,
userId
).changes > 0;
}

function kurogramHasDisliked(guildId, postId, userId) {
return !!db.prepare(`
SELECT 1
FROM kurogram_dislikes
WHERE guild_id = ?
AND post_id = ?
AND user_id = ?
`).get(
guildId,
postId,
userId
);
}

function kurogramCountDislikes(guildId, postId) {
return db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_dislikes
WHERE guild_id = ?
AND post_id = ?
`).get(
guildId,
postId
).total;
}

function kurogramCountReposts(guildId, postId) {
return db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_posts
WHERE guild_id = ?
AND repost_of = ?
`).get(
guildId,
postId
).total;
}

function kurogramCountRealReceivedLikes(guildId, userId) {
return db.prepare(`
SELECT COUNT(l.id) AS total
FROM kurogram_posts p
LEFT JOIN kurogram_likes l
ON l.guild_id = p.guild_id
AND l.post_id = p.id
WHERE p.guild_id = ?
AND p.user_id = ?
`).get(
guildId,
userId
).total;
}

function kurogramCountReceivedLikes(guildId, userId) {
const real = kurogramCountRealReceivedLikes(
guildId,
userId
);

const manipulated = db.prepare(`
SELECT COALESCE(SUM(b.amount), 0) AS total
FROM kurogram_like_boosts b
INNER JOIN kurogram_posts p
ON p.guild_id = b.guild_id
AND p.id = b.post_id
WHERE p.guild_id = ?
AND p.user_id = ?
`).get(
guildId,
userId
);

return (
Number(real || 0) +
Number(manipulated?.total || 0)
);
}

function kurogramGetTopFamous(guildId, limit = 10) {
return db.prepare(`
SELECT
  p.user_id,
  p.username,
  p.display_name,
  COALESCE(
    (
      SELECT o.displayed_total
      FROM kurogram_profile_follower_overrides o
      WHERE o.guild_id = p.guild_id AND o.user_id = p.user_id
    ),
    COUNT(f.id)
  ) AS followers
FROM kurogram_profiles p
LEFT JOIN kurogram_follows f
  ON f.guild_id = p.guild_id
 AND f.following_id = p.user_id
WHERE p.guild_id = ?
GROUP BY p.user_id, p.username, p.display_name
ORDER BY followers DESC, p.username COLLATE NOCASE ASC
LIMIT ?
`).all(guildId, limit);
}

function kurogramGetTopLikedUsers(guildId, limit = 10) {
return db.prepare(`
SELECT
pr.user_id,
pr.username,
pr.display_name,

COALESCE(
  (
    SELECT o.displayed_total
    FROM kurogram_profile_like_overrides o
    WHERE o.guild_id = pr.guild_id
      AND o.user_id = pr.user_id
  ),
  (
    SELECT COUNT(l.id)
    FROM kurogram_posts p
    LEFT JOIN kurogram_likes l
      ON l.guild_id = p.guild_id
     AND l.post_id = p.id
    WHERE p.guild_id = pr.guild_id
      AND p.user_id = pr.user_id
  )
  +
  COALESCE((
    SELECT SUM(b.amount)
    FROM kurogram_posts p2
    INNER JOIN kurogram_like_boosts b
      ON b.guild_id = p2.guild_id
     AND b.post_id = p2.id
    WHERE p2.guild_id = pr.guild_id
      AND p2.user_id = pr.user_id
  ), 0)
) AS likes

FROM kurogram_profiles pr

WHERE pr.guild_id = ?

ORDER BY
likes DESC,
pr.username COLLATE NOCASE ASC

LIMIT ?
`).all(
guildId,
limit
);
}

function kurogramAddComment(guildId, postId, userId, content) {
return db.prepare(`
INSERT INTO kurogram_comments
(
guild_id,
post_id,
user_id,
content,
created_at
)
VALUES (?, ?, ?, ?, ?)
`).run(
guildId,
postId,
userId,
content,
Date.now()
).lastInsertRowid;
}

function kurogramGetComments(guildId, postId, limit = 20) {
return db.prepare(`
SELECT *
FROM kurogram_comments
WHERE guild_id = ?
AND post_id = ?
ORDER BY created_at ASC
LIMIT ?
`).all(
guildId,
postId,
limit
);
}

function kurogramDeleteComment(guildId, commentId, userId = null) {
const result =
userId
? db.prepare(`
DELETE FROM kurogram_comments
WHERE guild_id = ?
AND id = ?
AND user_id = ?
`).run(
guildId,
commentId,
userId
)
: db.prepare(`
DELETE FROM kurogram_comments
WHERE guild_id = ?
AND id = ?
`).run(
guildId,
commentId
);

return result.changes > 0;
}

function kurogramCountComments(guildId, postId) {
return db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_comments
WHERE guild_id = ?
AND post_id = ?
`).get(
guildId,
postId
).total;
}

function kurogramFollow(guildId, followerId, followingId) {
if (
followerId === followingId
) {
return false;
}

return db.prepare(`
INSERT OR IGNORE INTO kurogram_follows
(
guild_id,
follower_id,
following_id,
created_at
)
VALUES (?, ?, ?, ?)
`).run(
guildId,
followerId,
followingId,
Date.now()
).changes > 0;
}

function kurogramUnfollow(guildId, followerId, followingId) {
return db.prepare(`
DELETE FROM kurogram_follows
WHERE guild_id = ?
AND follower_id = ?
AND following_id = ?
`).run(
guildId,
followerId,
followingId
).changes > 0;
}

function kurogramIsFollowing(guildId, followerId, followingId) {
return !!db.prepare(`
SELECT 1
FROM kurogram_follows
WHERE guild_id = ?
AND follower_id = ?
AND following_id = ?
`).get(
guildId,
followerId,
followingId
);
}

function kurogramCountFollowers(guildId, userId) {
return db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_follows
WHERE guild_id = ?
AND following_id = ?
`).get(
guildId,
userId
).total;
}

function kurogramCountFollowing(guildId, userId) {
return db.prepare(`
SELECT COUNT(*) AS total
FROM kurogram_follows
WHERE guild_id = ?
AND follower_id = ?
`).get(
guildId,
userId
).total;
}

function kurogramGetFollowers(guildId, userId, limit = 20) {
return db.prepare(`
SELECT follower_id AS user_id
FROM kurogram_follows
WHERE guild_id = ?
AND following_id = ?
ORDER BY created_at DESC
LIMIT ?
`).all(
guildId,
userId,
limit
);
}

function kurogramGetFollowing(guildId, userId, limit = 20) {
return db.prepare(`
SELECT following_id AS user_id
FROM kurogram_follows
WHERE guild_id = ?
AND follower_id = ?
ORDER BY created_at DESC
LIMIT ?
`).all(
guildId,
userId,
limit
);
}

function kurogramAddTag(guildId, postId, userId) {
return db.prepare(`
INSERT OR IGNORE INTO kurogram_tags
(
guild_id,
post_id,
user_id,
created_at
)
VALUES (?, ?, ?, ?)
`).run(
guildId,
postId,
userId,
Date.now()
).changes > 0;
}

function kurogramGetTags(guildId, postId) {
return db.prepare(`
SELECT
user_id,
created_at
FROM kurogram_tags
WHERE guild_id = ?
AND post_id = ?
ORDER BY created_at ASC
`).all(
guildId,
postId
);
}

function kurogramRemoveTag(guildId, postId, userId) {
return db.prepare(`
DELETE FROM kurogram_tags
WHERE guild_id = ?
AND post_id = ?
AND user_id = ?
`).run(
guildId,
postId,
userId
).changes > 0;
}

function kurogramCreateNotification(
guildId,
userId,
type,
actorId = null,
postId = null,
content = ""
) {
return db.prepare(`
INSERT INTO kurogram_notifications
(
guild_id,
user_id,
type,
actor_id,
post_id,
content,
read,
created_at
)
VALUES (?, ?, ?, ?, ?, ?, 0, ?)
`).run(
guildId,
userId,
type,
actorId,
postId,
content,
Date.now()
).lastInsertRowid;
}

function kurogramGetNotifications(guildId, userId, limit = 20) {
return db.prepare(`
SELECT *
FROM kurogram_notifications
WHERE guild_id = ?
AND user_id = ?
ORDER BY created_at DESC
LIMIT ?
`).all(
guildId,
userId,
limit
);
}

function kurogramMarkNotificationRead(guildId, notificationId, userId) {
return db.prepare(`
UPDATE kurogram_notifications
SET read = 1
WHERE guild_id = ?
AND id = ?
AND user_id = ?
`).run(
guildId,
notificationId,
userId
).changes > 0;
}

function kurogramMarkAllNotificationsRead(guildId, userId) {
return db.prepare(`
UPDATE kurogram_notifications
SET read = 1
WHERE guild_id = ?
AND user_id = ?
AND read = 0
`).run(
guildId,
userId
).changes;
}


function getGuildSystemStats(guildId) {
  const id = String(guildId || "");

  const specs = {
    users: "users",
    history: "history",
    warnings: "warnings",
    approvals: "approvals",
    gangs: "gangs",
    territories: "territories",
    socialProfiles: "kurogram_profiles",
    socialPosts: "kurogram_posts",
    socialComments: "kurogram_comments",
    economyAccounts: "economy_accounts",
    economyTransactions: "economy_transactions",
    businessAccounts: "business_accounts",
    businessTransactions: "business_transactions",
    staffAudit: "staff_audit_log",
    characterSheets: "character_sheet_sources",
    teams: "teams",
    teamMembers: "team_members"
  };

  const result = {};

  for (const [key, table] of Object.entries(specs)) {
    try {
      const row = db.prepare(
        `SELECT COUNT(*) AS total FROM ${table} WHERE guild_id = ?`
      ).get(id);

      result[key] = Number(row?.total || 0);
    } catch {
      result[key] = 0;
    }
  }

  return result;
}

function getDatabaseHealth() {
  let quickCheck = "unknown";
  let journalMode = "unknown";

  try {
    quickCheck = String(
      db.pragma("quick_check", { simple: true }) || "unknown"
    );
  } catch {}

  try {
    journalMode = String(
      db.pragma("journal_mode", { simple: true }) || "unknown"
    );
  } catch {}

  return {
    ok: quickCheck.toLowerCase() === "ok",
    quickCheck,
    journalMode
  };
}

module.exports = {
getGuildSystemStats,
getDatabaseHealth,

getUser,
changePoints,
setPoints,
ranking,
getHistory,
getLastReversibleHistory,
undoHistoryEntry,

setApproval,
getApproval,
pending,

addWarning,
getWarnings,
countWarnings,
removeWarning,

createAppointment,
listAppointments,
listUserAppointments,
getAppointment,
cancelAppointment,

setGrade,
getGrades,
removeGrade,
addSubject,
removeSubject,
listSubjects,
getSubject,

getGangByName,
createGang,
listGangs,
updateGang,
removeGang,

getTerritoryByName,
createTerritory,
listTerritories,
updateTerritory,
removeTerritory,
setTerritoryGang,

kurogramCreateProfile,
kurogramGetProfile,
kurogramGetProfileByUsername,
kurogramListProfiles,
kurogramUpdateProfile,
kurogramUpdateAvatar,
kurogramDeleteProfile,

kurogramCreatePost,
kurogramSetPostDiscordData,
kurogramGetPost,
kurogramGetPostAnyGuild,
kurogramGetPostByMessageId,
kurogramRecoverPost,
kurogramDeletePost,
kurogramGetUserPosts,
kurogramCountPosts,
kurogramGetFeed,
kurogramGetReels,

kurogramLikePost,
kurogramUnlikePost,
kurogramHasLiked,
kurogramCountLikes,

kurogramGetFakeLikes,
kurogramSetFakeLikes,
kurogramAddFakeLikes,
kurogramRemoveFakeLikes,
kurogramResetFakeLikes,
kurogramCountDisplayedLikes,
kurogramGetLikeStats,
kurogramGetProfileLikeOverride,
kurogramSetProfileLikeOverride,
kurogramResetProfileLikeOverride,
kurogramGetProfileLikeStats,
kurogramCountDisplayedReceivedLikes,
kurogramGetProfileFollowerOverride,
kurogramSetProfileFollowerOverride,
kurogramResetProfileFollowerOverride,
kurogramGetProfileFollowerStats,
kurogramCountDisplayedFollowers,
kurogramGetGuildStats,

kurogramDislikePost,
kurogramUndislikePost,
kurogramHasDisliked,
kurogramCountDislikes,

kurogramCountReposts,
kurogramCountRealReceivedLikes,
kurogramCountReceivedLikes,
kurogramGetTopFamous,
kurogramGetTopLikedUsers,

kurogramAddComment,
kurogramGetComments,
kurogramDeleteComment,
kurogramCountComments,

kurogramFollow,
kurogramUnfollow,
kurogramIsFollowing,
kurogramCountFollowers,
kurogramCountFollowing,
kurogramGetFollowers,
kurogramGetFollowing,

kurogramAddTag,
kurogramGetTags,
kurogramRemoveTag,

kurogramCreateNotification,
kurogramGetNotifications,
kurogramMarkNotificationRead,
kurogramMarkAllNotificationsRead
};