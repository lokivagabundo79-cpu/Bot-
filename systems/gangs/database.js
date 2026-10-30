require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, "pontos.db");

const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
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
`);

function tableColumns(tableName) {
  return db.prepare(`PRAGMA table_info(${tableName})`).all().map(row => row.name);
}

function ensureColumn(tableName, columnName, definition) {
  const columns = tableColumns(tableName);

  if (!columns.includes(columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

ensureColumn("gangs", "description", "TEXT NOT NULL DEFAULT ''");
ensureColumn("gangs", "image_url", "TEXT");
ensureColumn("gangs", "location", "TEXT NOT NULL DEFAULT ''");
ensureColumn("gangs", "capacity", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("gangs", "created_by", "TEXT");
ensureColumn("gangs", "updated_at", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("gangs", "status", "TEXT NOT NULL DEFAULT 'Ativa'");
ensureColumn("gangs", "staff_notes", "TEXT NOT NULL DEFAULT ''");

db.exec(`
  CREATE TABLE IF NOT EXISTS gang_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    gang_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    reward TEXT NOT NULL DEFAULT '',
    deadline TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    submission_note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    submitted_by TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_gang_tasks_gang
  ON gang_tasks (guild_id, gang_id, status, created_at);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS gang_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    gang_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    added_by TEXT,
    joined_at INTEGER NOT NULL,
    UNIQUE(guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS gang_activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    gang_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at INTEGER NOT NULL
  );
`);

/*
Tabelas de versões antigas podem já existir com menos colunas.
Antes de usar as tabelas, garantimos as colunas novas.
*/
function migrateLegacyGangMembersSchema() {
  const columns = db.prepare('PRAGMA table_info(gang_members)').all();
  if (!columns.length || columns.some(column => column.name === 'id')) return;

  const transaction = db.transaction(() => {
    db.exec('ALTER TABLE gang_members RENAME TO gang_members_legacy_nexora');
    db.exec(`
      CREATE TABLE gang_members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        gang_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        added_by TEXT,
        joined_at INTEGER NOT NULL,
        UNIQUE(guild_id, user_id)
      );
      INSERT OR IGNORE INTO gang_members (guild_id, gang_id, user_id, added_by, joined_at)
      SELECT guild_id, gang_id, user_id, added_by, COALESCE(joined_at, 0)
      FROM gang_members_legacy_nexora;
      DROP TABLE gang_members_legacy_nexora;
    `);
  });
  transaction();
}

migrateLegacyGangMembersSchema();
ensureColumn("gang_members", "guild_id", "TEXT");
ensureColumn("gang_members", "gang_id", "INTEGER");
ensureColumn("gang_members", "user_id", "TEXT");
ensureColumn("gang_members", "added_by", "TEXT");
ensureColumn("gang_members", "joined_at", "INTEGER NOT NULL DEFAULT 0");

ensureColumn("gang_activities", "guild_id", "TEXT");
ensureColumn("gang_activities", "gang_id", "INTEGER");
ensureColumn("gang_activities", "title", "TEXT NOT NULL DEFAULT 'Atividade'");
ensureColumn("gang_activities", "description", "TEXT NOT NULL DEFAULT ''");
ensureColumn("gang_activities", "created_by", "TEXT");
ensureColumn("gang_activities", "created_at", "INTEGER NOT NULL DEFAULT 0");

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_gang_members_gang
  ON gang_members (guild_id, gang_id, joined_at);

  CREATE INDEX IF NOT EXISTS idx_gang_activities_gang
  ON gang_activities (guild_id, gang_id, created_at);
`);

function migrateExistingLeaders() {
  const gangs = db.prepare(`
    SELECT id, guild_id, leader_id, created_at
    FROM gangs
    WHERE leader_id IS NOT NULL
      AND leader_id != ''
  `).all();

  const insert = db.prepare(`
    INSERT OR IGNORE INTO gang_members (
      guild_id,
      gang_id,
      user_id,
      added_by,
      joined_at
    )
    VALUES (?, ?, ?, ?, ?)
  `);

  const transaction = db.transaction(rows => {
    for (const gang of rows) {
      insert.run(
        String(gang.guild_id),
        Number(gang.id),
        String(gang.leader_id),
        String(gang.leader_id),
        Number(gang.created_at) || Date.now()
      );
    }
  });

  transaction(gangs);
}

migrateExistingLeaders();

function cleanText(value, max = 100) {
  return String(value ?? "").trim().slice(0, max);
}

function nullableText(value, max = 1000) {
  const text = cleanText(value, max);
  return text || null;
}

function hydrateGang(row) {
  if (!row) return null;

  return {
    ...row,
    id: Number(row.id),
    capacity: Math.max(0, Number(row.capacity) || 0),
    created_at: Number(row.created_at) || 0,
    updated_at: Number(row.updated_at) || 0,
    status: String(row.status || "Ativa"),
    staff_notes: String(row.staff_notes || "")
  };
}

function getGangById(guildId, gangId) {
  return hydrateGang(
    db.prepare(`
      SELECT *
      FROM gangs
      WHERE guild_id = ?
        AND id = ?
      LIMIT 1
    `).get(String(guildId), Number(gangId))
  );
}

function getGangByName(guildId, name) {
  const value = cleanText(name, 80);

  if (!value) return null;

  return hydrateGang(
    db.prepare(`
      SELECT *
      FROM gangs
      WHERE guild_id = ?
        AND (
          LOWER(name) = LOWER(?)
          OR LOWER(tag) = LOWER(?)
        )
      LIMIT 1
    `).get(String(guildId), value, value)
  );
}

function getGangByLeader(guildId, leaderId) {
  return hydrateGang(
    db.prepare(`
      SELECT *
      FROM gangs
      WHERE guild_id = ?
        AND leader_id = ?
      ORDER BY updated_at DESC, id DESC
      LIMIT 1
    `).get(String(guildId), String(leaderId))
  );
}

function getGangForUser(guildId, userId) {
  return hydrateGang(
    db.prepare(`
      SELECT g.*
      FROM gang_members gm
      INNER JOIN gangs g
        ON g.id = gm.gang_id
        AND g.guild_id = gm.guild_id
      WHERE gm.guild_id = ?
        AND gm.user_id = ?
      LIMIT 1
    `).get(String(guildId), String(userId))
  );
}

function listGangs(guildId) {
  return db.prepare(`
    SELECT *
    FROM gangs
    WHERE guild_id = ?
    ORDER BY name COLLATE NOCASE ASC, id ASC
  `).all(String(guildId)).map(hydrateGang);
}

function createGang({
  guildId,
  name,
  tag,
  leaderId,
  description = "",
  imageUrl = null,
  location = "",
  capacity = 0,
  color = 5793266,
  createdBy = null
}) {
  const finalName = cleanText(name, 50);
  const finalTag = cleanText(tag, 6);

  if (!guildId || !finalName || !finalTag || !leaderId) {
    throw new Error("Dados inválidos para criar a gangue.");
  }

  if (
    getGangByName(guildId, finalName) ||
    getGangByName(guildId, finalTag)
  ) {
    throw new Error("Já existe uma gangue com esse nome ou tag.");
  }

  const existingMembership = getGangForUser(guildId, leaderId);

  if (existingMembership) {
    throw new Error(`O líder já pertence à gangue ${existingMembership.name}.`);
  }

  const now = Date.now();

  const transaction = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO gangs (
        guild_id,
        name,
        tag,
        leader_id,
        color,
        description,
        image_url,
        location,
        capacity,
        created_by,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(guildId),
      finalName,
      finalTag,
      String(leaderId),
      Number(color) || 5793266,
      cleanText(description, 2000),
      nullableText(imageUrl, 1000),
      cleanText(location, 500),
      Math.max(0, Math.floor(Number(capacity) || 0)),
      createdBy ? String(createdBy) : null,
      now,
      now
    );

    const gangId = Number(result.lastInsertRowid);

    db.prepare(`
      INSERT INTO gang_members (
        guild_id,
        gang_id,
        user_id,
        added_by,
        joined_at
      )
      VALUES (?, ?, ?, ?, ?)
    `).run(
      String(guildId),
      gangId,
      String(leaderId),
      createdBy ? String(createdBy) : String(leaderId),
      now
    );

    return gangId;
  });

  const gangId = transaction();
  return getGangById(guildId, gangId);
}

function updateGang({
  guildId,
  gangId,
  name,
  tag,
  leaderId,
  description,
  imageUrl,
  location,
  capacity,
  color,
  status,
  staffNotes
}) {
  const current = getGangById(guildId, gangId);
  if (!current) return null;

  const finalName =
    name === undefined || name === null || String(name).trim() === ""
      ? current.name
      : cleanText(name, 50);

  const finalTag =
    tag === undefined || tag === null || String(tag).trim() === ""
      ? current.tag
      : cleanText(tag, 6);

  const duplicateName = getGangByName(guildId, finalName);
  if (duplicateName && duplicateName.id !== current.id) {
    throw new Error("Esse nome já está sendo usado.");
  }

  const duplicateTag = getGangByName(guildId, finalTag);
  if (duplicateTag && duplicateTag.id !== current.id) {
    throw new Error("Essa tag já está sendo usada.");
  }

  const finalLeader =
    leaderId === undefined
      ? current.leader_id
      : leaderId
        ? String(leaderId)
        : null;

  if (finalLeader && finalLeader !== current.leader_id) {
    const membership = getGangForUser(guildId, finalLeader);

    if (membership && membership.id !== current.id) {
      throw new Error(`O novo líder já pertence à gangue ${membership.name}.`);
    }
  }

  const finalDescription =
    description === undefined || description === null
      ? current.description
      : cleanText(description, 2000);

  const finalImage =
    imageUrl === undefined
      ? current.image_url
      : nullableText(imageUrl, 1000);

  const finalLocation =
    location === undefined || location === null
      ? current.location
      : cleanText(location, 500);

  const finalCapacity =
    capacity === undefined || capacity === null
      ? current.capacity
      : Math.max(0, Math.floor(Number(capacity) || 0));

  const finalColor =
    color === undefined || color === null
      ? current.color
      : Math.max(0, Math.min(0xFFFFFF, Math.floor(Number(color) || 0)));

  const finalStatus =
    status === undefined || status === null
      ? current.status
      : cleanText(status, 40) || "Ativa";

  const finalStaffNotes =
    staffNotes === undefined || staffNotes === null
      ? current.staff_notes
      : cleanText(staffNotes, 1500);

  const transaction = db.transaction(() => {
    db.prepare(`
      UPDATE gangs
      SET
        name = ?,
        tag = ?,
        leader_id = ?,
        description = ?,
        image_url = ?,
        location = ?,
        capacity = ?,
        color = ?,
        status = ?,
        staff_notes = ?,
        updated_at = ?
      WHERE guild_id = ?
        AND id = ?
    `).run(
      finalName,
      finalTag,
      finalLeader,
      finalDescription,
      finalImage,
      finalLocation,
      finalCapacity,
      finalColor,
      finalStatus,
      finalStaffNotes,
      Date.now(),
      String(guildId),
      Number(gangId)
    );

    if (finalLeader) {
      db.prepare(`
        INSERT OR IGNORE INTO gang_members (
          guild_id,
          gang_id,
          user_id,
          added_by,
          joined_at
        )
        VALUES (?, ?, ?, ?, ?)
      `).run(
        String(guildId),
        Number(gangId),
        finalLeader,
        finalLeader,
        Date.now()
      );
    }
  });

  transaction();

  return getGangById(guildId, gangId);
}

function listMembers(guildId, gangId) {
  return db.prepare(`
    SELECT id, guild_id, gang_id, user_id, added_by, joined_at
    FROM gang_members
    WHERE guild_id = ?
      AND gang_id = ?
    ORDER BY joined_at ASC, id ASC
  `).all(String(guildId), Number(gangId));
}

function countMembers(guildId, gangId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS total
    FROM gang_members
    WHERE guild_id = ?
      AND gang_id = ?
  `).get(String(guildId), Number(gangId));

  return Number(row?.total) || 0;
}

function addMember({
  guildId,
  gangId,
  userId,
  addedBy = null
}) {
  const gang = getGangById(guildId, gangId);

  if (!gang) {
    return { ok: false, reason: "gang_not_found" };
  }

  const existing = getGangForUser(guildId, userId);

  if (existing) {
    return {
      ok: false,
      reason: existing.id === gang.id ? "already_member" : "other_gang",
      gang: existing
    };
  }

  const total = countMembers(guildId, gangId);

  if (gang.capacity > 0 && total >= gang.capacity) {
    return { ok: false, reason: "full" };
  }

  db.prepare(`
    INSERT INTO gang_members (
      guild_id,
      gang_id,
      user_id,
      added_by,
      joined_at
    )
    VALUES (?, ?, ?, ?, ?)
  `).run(
    String(guildId),
    Number(gangId),
    String(userId),
    addedBy ? String(addedBy) : null,
    Date.now()
  );

  return {
    ok: true,
    gang: getGangById(guildId, gangId)
  };
}

function removeMember({
  guildId,
  gangId,
  userId
}) {
  const gang = getGangById(guildId, gangId);

  if (!gang) {
    return { ok: false, reason: "gang_not_found" };
  }

  if (gang.leader_id === String(userId)) {
    return { ok: false, reason: "leader" };
  }

  const result = db.prepare(`
    DELETE FROM gang_members
    WHERE guild_id = ?
      AND gang_id = ?
      AND user_id = ?
  `).run(
    String(guildId),
    Number(gangId),
    String(userId)
  );

  return {
    ok: result.changes > 0,
    reason: result.changes > 0 ? null : "not_member"
  };
}

function addActivity({
  guildId,
  gangId,
  title,
  description = "",
  createdBy = null
}) {
  const gang = getGangById(guildId, gangId);
  if (!gang) return null;

  const result = db.prepare(`
    INSERT INTO gang_activities (
      guild_id,
      gang_id,
      title,
      description,
      created_by,
      created_at
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    String(guildId),
    Number(gangId),
    cleanText(title, 100),
    cleanText(description, 1000),
    createdBy ? String(createdBy) : null,
    Date.now()
  );

  return db.prepare(`
    SELECT *
    FROM gang_activities
    WHERE id = ?
  `).get(Number(result.lastInsertRowid));
}

function listActivities(guildId, gangId, limit = 15) {
  return db.prepare(`
    SELECT *
    FROM gang_activities
    WHERE guild_id = ?
      AND gang_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ?
  `).all(
    String(guildId),
    Number(gangId),
    Math.max(1, Math.min(50, Number(limit) || 15))
  );
}

function removeActivity(guildId, gangId, activityId) {
  const result = db.prepare(`
    DELETE FROM gang_activities
    WHERE guild_id = ?
      AND gang_id = ?
      AND id = ?
  `).run(
    String(guildId),
    Number(gangId),
    Number(activityId)
  );

  return result.changes > 0;
}

function listTerritories(guildId, gangId) {
  const columns = tableColumns("territories");
  if (!columns.length) return [];

  return db.prepare(`
    SELECT id, name, description, image_url
    FROM territories
    WHERE guild_id = ?
      AND gang_id = ?
    ORDER BY name COLLATE NOCASE ASC
  `).all(
    String(guildId),
    Number(gangId)
  );
}


function createTask({
  guildId,
  gangId,
  title,
  description = "",
  reward = "",
  deadline = "",
  createdBy = null
}) {
  const gang = getGangById(guildId, gangId);
  if (!gang) return null;

  const finalTitle = cleanText(title, 100);
  if (!finalTitle) {
    throw new Error("A task precisa ter um título.");
  }

  const now = Date.now();

  const result = db.prepare(`
    INSERT INTO gang_tasks (
      guild_id,
      gang_id,
      title,
      description,
      reward,
      deadline,
      status,
      submission_note,
      created_by,
      submitted_by,
      created_at,
      updated_at,
      completed_at
    )
    VALUES (?, ?, ?, ?, ?, ?, 'active', '', ?, NULL, ?, ?, NULL)
  `).run(
    String(guildId),
    Number(gangId),
    finalTitle,
    cleanText(description, 1500),
    cleanText(reward, 300),
    cleanText(deadline, 100),
    createdBy ? String(createdBy) : null,
    now,
    now
  );

  return getTask(guildId, gangId, Number(result.lastInsertRowid));
}

function getTask(guildId, gangId, taskId) {
  return db.prepare(`
    SELECT *
    FROM gang_tasks
    WHERE guild_id = ?
      AND gang_id = ?
      AND id = ?
    LIMIT 1
  `).get(String(guildId), Number(gangId), Number(taskId)) || null;
}

function listTasks(guildId, gangId, { status = null, limit = 25 } = {}) {
  const finalLimit = Math.max(1, Math.min(100, Number(limit) || 25));

  if (status) {
    return db.prepare(`
      SELECT *
      FROM gang_tasks
      WHERE guild_id = ?
        AND gang_id = ?
        AND status = ?
      ORDER BY
        CASE status
          WHEN 'pending_review' THEN 0
          WHEN 'active' THEN 1
          WHEN 'completed' THEN 2
          ELSE 3
        END,
        created_at DESC,
        id DESC
      LIMIT ?
    `).all(String(guildId), Number(gangId), String(status), finalLimit);
  }

  return db.prepare(`
    SELECT *
    FROM gang_tasks
    WHERE guild_id = ?
      AND gang_id = ?
    ORDER BY
      CASE status
        WHEN 'pending_review' THEN 0
        WHEN 'active' THEN 1
        WHEN 'completed' THEN 2
        ELSE 3
      END,
      created_at DESC,
      id DESC
    LIMIT ?
  `).all(String(guildId), Number(gangId), finalLimit);
}

function getTaskStats(guildId, gangId) {
  const rows = db.prepare(`
    SELECT status, COUNT(*) AS total
    FROM gang_tasks
    WHERE guild_id = ?
      AND gang_id = ?
    GROUP BY status
  `).all(String(guildId), Number(gangId));

  const stats = {
    active: 0,
    pending_review: 0,
    completed: 0,
    cancelled: 0,
    total: 0
  };

  for (const row of rows) {
    const key = String(row.status || "");
    const total = Number(row.total) || 0;
    if (Object.prototype.hasOwnProperty.call(stats, key)) {
      stats[key] = total;
    }
    stats.total += total;
  }

  return stats;
}

function submitTask({ guildId, gangId, taskId, userId, note = "" }) {
  const task = getTask(guildId, gangId, taskId);
  if (!task) return { ok: false, reason: "not_found" };
  if (task.status !== "active") {
    return { ok: false, reason: "not_active", task };
  }

  db.prepare(`
    UPDATE gang_tasks
    SET
      status = 'pending_review',
      submission_note = ?,
      submitted_by = ?,
      updated_at = ?
    WHERE guild_id = ?
      AND gang_id = ?
      AND id = ?
  `).run(
    cleanText(note, 1000),
    userId ? String(userId) : null,
    Date.now(),
    String(guildId),
    Number(gangId),
    Number(taskId)
  );

  return { ok: true, task: getTask(guildId, gangId, taskId) };
}

function setTaskStatus({ guildId, gangId, taskId, status }) {
  const allowed = new Set(["active", "pending_review", "completed", "cancelled"]);
  const finalStatus = String(status || "");
  if (!allowed.has(finalStatus)) {
    return { ok: false, reason: "invalid_status" };
  }

  const task = getTask(guildId, gangId, taskId);
  if (!task) return { ok: false, reason: "not_found" };

  const completedAt = finalStatus === "completed" ? Date.now() : null;

  db.prepare(`
    UPDATE gang_tasks
    SET
      status = ?,
      completed_at = ?,
      updated_at = ?
    WHERE guild_id = ?
      AND gang_id = ?
      AND id = ?
  `).run(
    finalStatus,
    completedAt,
    Date.now(),
    String(guildId),
    Number(gangId),
    Number(taskId)
  );

  return { ok: true, task: getTask(guildId, gangId, taskId) };
}

function removeGang(guildId, gangId) {
  const gang = getGangById(guildId, gangId);
  if (!gang) return false;

  const transaction = db.transaction(() => {
    const territoryColumns = tableColumns("territories");

    if (territoryColumns.length) {
      db.prepare(`
        UPDATE territories
        SET
          gang_id = NULL,
          updated_at = ?
        WHERE guild_id = ?
          AND gang_id = ?
      `).run(
        Date.now(),
        String(guildId),
        Number(gangId)
      );
    }

    db.prepare(`
      DELETE FROM gang_tasks
      WHERE guild_id = ?
        AND gang_id = ?
    `).run(String(guildId), Number(gangId));

    db.prepare(`
      DELETE FROM gang_activities
      WHERE guild_id = ?
        AND gang_id = ?
    `).run(String(guildId), Number(gangId));

    db.prepare(`
      DELETE FROM gang_members
      WHERE guild_id = ?
        AND gang_id = ?
    `).run(String(guildId), Number(gangId));

    db.prepare(`
      DELETE FROM gangs
      WHERE guild_id = ?
        AND id = ?
    `).run(String(guildId), Number(gangId));
  });

  transaction();
  return true;
}

module.exports = {
  getGangById,
  getGangByName,
  getGangByLeader,
  getGangForUser,
  listGangs,
  createGang,
  updateGang,
  removeGang,
  listMembers,
  countMembers,
  addMember,
  removeMember,
  addActivity,
  listActivities,
  removeActivity,
  listTerritories,
  createTask,
  getTask,
  listTasks,
  getTaskStats,
  submitTask,
  setTaskStatus
};
