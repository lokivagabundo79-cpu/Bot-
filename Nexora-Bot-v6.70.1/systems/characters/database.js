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

/* ==========================================================
                     TABELA PRINCIPAL
========================================================== */

db.exec(`
  CREATE TABLE IF NOT EXISTS character_sheet_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    source_channel_id TEXT NOT NULL,
    source_thread_id TEXT,
    source_message_id TEXT NOT NULL,
    thread_name TEXT,
    raw_text TEXT NOT NULL DEFAULT '',
    parsed_json TEXT,
    character_name TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    last_error TEXT,
    source_created_at INTEGER,
    source_edited_at INTEGER,
    synced_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(guild_id, source_message_id)
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS character_sheet_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    source_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    character_name TEXT,
    raw_text TEXT NOT NULL DEFAULT '',
    parsed_json TEXT,
    revision_reason TEXT NOT NULL DEFAULT 'source_updated',
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_character_revisions_source
  ON character_sheet_revisions(guild_id, source_id, id DESC);

  CREATE INDEX IF NOT EXISTS idx_character_revisions_user
  ON character_sheet_revisions(guild_id, user_id, id DESC);
`);

/* ==========================================================
                     MIGRAÇÃO SEGURA
========================================================== */

function getColumns(tableName) {
  return db
    .prepare(`PRAGMA table_info(${tableName})`)
    .all()
    .map(row => row.name);
}

function ensureColumn(tableName, columnName, definition) {
  const columns = getColumns(tableName);

  if (!columns.includes(columnName)) {
    db.exec(
      `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
    );
  }
}

/*
  Bancos criados pela primeira versão do sistema ainda não
  possuíam character_name separado. A coluna é criada antes
  do índice para a migração funcionar sem apagar pontos.db.
*/
ensureColumn(
  "character_sheet_sources",
  "character_name",
  "TEXT"
);

/* ==========================================================
                         ÍNDICES
========================================================== */

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_character_sheet_sources_user
  ON character_sheet_sources(guild_id, user_id, updated_at);

  CREATE INDEX IF NOT EXISTS idx_character_sheet_sources_status
  ON character_sheet_sources(guild_id, status, updated_at);

  CREATE INDEX IF NOT EXISTS idx_character_sheet_sources_thread
  ON character_sheet_sources(guild_id, source_thread_id);

  CREATE INDEX IF NOT EXISTS idx_character_sheet_sources_name
  ON character_sheet_sources(guild_id, user_id, character_name);
`);

/* ==========================================================
                         HELPERS
========================================================== */

function clean(value, max = null) {
  const text = String(value ?? "").trim();
  return max == null ? text : text.slice(0, max);
}

function parseJsonSafe(value) {
  if (!value) return null;

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function hydrateCharacter(row) {
  if (!row) return null;

  const parsed = parseJsonSafe(row.parsed_json) || {};

  return {
    ...row,
    character_id: Number(row.id),
    character_name:
      row.character_name ||
      parsed.character_name ||
      row.thread_name ||
      "Personagem sem nome",
    parsed,
    age: parsed.age || "",
    personality: parsed.personality || "",
    history: parsed.history || "",
    current_context: parsed.current_context || "",
    skills: parsed.skills || "",
    weaknesses: parsed.weaknesses || "",
    relationships: parsed.relationships || "",
    affiliations: parsed.affiliations || "",
    goals: parsed.goals || "",
    extra: parsed.extra || ""
  };
}

/* ==========================================================
                         BUSCAS
========================================================== */

function getByMessage(guildId, messageId) {
  const row = db.prepare(`
    SELECT *
    FROM character_sheet_sources
    WHERE guild_id = ?
      AND source_message_id = ?
    LIMIT 1
  `).get(String(guildId), String(messageId));

  return hydrateCharacter(row);
}

function getByThread(guildId, threadId) {
  const row = db.prepare(`
    SELECT *
    FROM character_sheet_sources
    WHERE guild_id = ?
      AND source_thread_id = ?
    ORDER BY updated_at DESC, id DESC
    LIMIT 1
  `).get(String(guildId), String(threadId));

  return hydrateCharacter(row);
}

function getCharacter(guildId, characterId) {
  const id = Number(characterId);

  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }

  const row = db.prepare(`
    SELECT *
    FROM character_sheet_sources
    WHERE guild_id = ?
      AND id = ?
      AND status != 'deleted'
    LIMIT 1
  `).get(String(guildId), id);

  return hydrateCharacter(row);
}

function listByUser(guildId, userId, { includeDeleted = false } = {}) {
  const rows = includeDeleted
    ? db.prepare(`
        SELECT *
        FROM character_sheet_sources
        WHERE guild_id = ?
          AND user_id = ?
        ORDER BY updated_at DESC, id DESC
      `).all(String(guildId), String(userId))
    : db.prepare(`
        SELECT *
        FROM character_sheet_sources
        WHERE guild_id = ?
          AND user_id = ?
          AND status != 'deleted'
        ORDER BY updated_at DESC, id DESC
      `).all(String(guildId), String(userId));

  return rows.map(hydrateCharacter);
}

function listSyncedByUser(guildId, userId) {
  return db.prepare(`
    SELECT *
    FROM character_sheet_sources
    WHERE guild_id = ?
      AND user_id = ?
      AND status = 'synced'
    ORDER BY updated_at DESC, id DESC
  `)
    .all(String(guildId), String(userId))
    .map(hydrateCharacter);
}

function getLatestByUser(guildId, userId) {
  return listSyncedByUser(guildId, userId)[0] || null;
}

function findByName(guildId, userId, characterName) {
  const name = clean(characterName, 100);

  if (!name) return [];

  return db.prepare(`
    SELECT *
    FROM character_sheet_sources
    WHERE guild_id = ?
      AND user_id = ?
      AND status = 'synced'
      AND LOWER(character_name) = LOWER(?)
    ORDER BY updated_at DESC, id DESC
  `)
    .all(String(guildId), String(userId), name)
    .map(hydrateCharacter);
}

function resolveCharacter(guildId, userId, value) {
  const characters = listSyncedByUser(guildId, userId);

  if (!characters.length) {
    return {
      ok: false,
      reason: "none",
      characters: []
    };
  }

  const input = String(value ?? "").trim();

  if (characters.length === 1 && !input) {
    return {
      ok: true,
      character: characters[0],
      automatic: true
    };
  }

  if (!input) {
    return {
      ok: false,
      reason: "selection_required",
      characters
    };
  }

  const possibleId = Number(input.replace(/^#/, ""));

  if (Number.isInteger(possibleId) && possibleId > 0) {
    const character = characters.find(
      item => Number(item.character_id) === possibleId
    );

    if (character) {
      return {
        ok: true,
        character
      };
    }
  }

  const normalized = input.toLowerCase();

  const exact = characters.filter(
    character =>
      String(character.character_name || "").toLowerCase() === normalized
  );

  if (exact.length === 1) {
    return {
      ok: true,
      character: exact[0]
    };
  }

  if (exact.length > 1) {
    return {
      ok: false,
      reason: "ambiguous",
      characters: exact
    };
  }

  const partial = characters.filter(character =>
    String(character.character_name || "")
      .toLowerCase()
      .includes(normalized)
  );

  if (partial.length === 1) {
    return {
      ok: true,
      character: partial[0]
    };
  }

  if (partial.length > 1) {
    return {
      ok: false,
      reason: "ambiguous",
      characters: partial
    };
  }

  return {
    ok: false,
    reason: "not_found",
    characters
  };
}

/* ==========================================================
                    HISTÓRICO DE REVISÕES
========================================================== */

function saveRevision(record, reason = "source_updated") {
  if (!record?.id || !record?.guild_id || !record?.user_id) return null;
  const result = db.prepare(`
    INSERT INTO character_sheet_revisions
      (guild_id, source_id, user_id, character_name, raw_text, parsed_json, revision_reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(record.guild_id),
    Number(record.id),
    String(record.user_id),
    clean(record.character_name, 100) || null,
    String(record.raw_text || ""),
    record.parsed_json || (record.parsed ? JSON.stringify(record.parsed) : null),
    clean(reason, 80) || "source_updated",
    Date.now()
  );

  // Mantém as 20 versões mais recentes por ficha para evitar crescimento infinito.
  db.prepare(`
    DELETE FROM character_sheet_revisions
    WHERE guild_id = ? AND source_id = ? AND id NOT IN (
      SELECT id FROM character_sheet_revisions
      WHERE guild_id = ? AND source_id = ?
      ORDER BY id DESC
      LIMIT 20
    )
  `).run(String(record.guild_id), Number(record.id), String(record.guild_id), Number(record.id));

  return Number(result.lastInsertRowid);
}

function listRevisionsByUser(guildId, userId, limit = 20) {
  return db.prepare(`
    SELECT * FROM character_sheet_revisions
    WHERE guild_id = ? AND user_id = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(String(guildId), String(userId), Math.max(1, Math.min(100, Number(limit) || 20)));
}

function listRevisionsForCharacter(guildId, characterId, limit = 20) {
  return db.prepare(`
    SELECT * FROM character_sheet_revisions
    WHERE guild_id = ? AND source_id = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(String(guildId), Number(characterId), Math.max(1, Math.min(100, Number(limit) || 20)));
}

function getRevisionCount(guildId, userId = null) {
  const row = userId
    ? db.prepare(`SELECT COUNT(*) AS total FROM character_sheet_revisions WHERE guild_id = ? AND user_id = ?`).get(String(guildId), String(userId))
    : db.prepare(`SELECT COUNT(*) AS total FROM character_sheet_revisions WHERE guild_id = ?`).get(String(guildId));
  return Number(row?.total || 0);
}

/* ==========================================================
                         SALVAR
========================================================== */

function upsertSource({
  guildId,
  userId,
  sourceChannelId,
  sourceThreadId = null,
  sourceMessageId,
  threadName = null,
  rawText = "",
  parsed = null,
  status = "synced",
  error = null,
  sourceCreatedAt = null,
  sourceEditedAt = null
}) {
  const now = Date.now();
  const existing = getByMessage(guildId, sourceMessageId);

  const characterName =
    clean(
      parsed?.character_name ||
        threadName ||
        existing?.character_name ||
        "",
      100
    ) || null;

  if (existing && String(existing.raw_text || "") !== String(clean(rawText))) {
    saveRevision(existing, "source_updated");
  }

  db.prepare(`
    INSERT INTO character_sheet_sources (
      guild_id,
      user_id,
      source_channel_id,
      source_thread_id,
      source_message_id,
      thread_name,
      raw_text,
      parsed_json,
      character_name,
      status,
      last_error,
      source_created_at,
      source_edited_at,
      synced_at,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

    ON CONFLICT(guild_id, source_message_id)
    DO UPDATE SET
      user_id = excluded.user_id,
      source_channel_id = excluded.source_channel_id,
      source_thread_id = excluded.source_thread_id,
      thread_name = excluded.thread_name,
      raw_text = excluded.raw_text,
      parsed_json = excluded.parsed_json,
      character_name = excluded.character_name,
      status = excluded.status,
      last_error = excluded.last_error,
      source_created_at = excluded.source_created_at,
      source_edited_at = excluded.source_edited_at,
      synced_at = excluded.synced_at,
      updated_at = excluded.updated_at
  `).run(
    String(guildId),
    String(userId),
    String(sourceChannelId),
    sourceThreadId ? String(sourceThreadId) : null,
    String(sourceMessageId),
    clean(threadName, 200) || null,
    clean(rawText),
    parsed ? JSON.stringify(parsed) : null,
    characterName,
    clean(status, 50) || "pending",
    error ? clean(error, 1500) : null,
    sourceCreatedAt ? Number(sourceCreatedAt) : null,
    sourceEditedAt ? Number(sourceEditedAt) : null,
    status === "synced" ? now : null,
    existing?.created_at || now,
    now
  );

  const record = getByMessage(guildId, sourceMessageId);

  return {
    action: existing ? "updated" : "created",
    record,
    character: record
  };
}

function markError({
  guildId,
  userId,
  sourceChannelId,
  sourceThreadId = null,
  sourceMessageId,
  threadName = null,
  rawText = "",
  error,
  sourceCreatedAt = null,
  sourceEditedAt = null
}) {
  const existing = getByMessage(guildId, sourceMessageId);
  const now = Date.now();

  if (existing) {
    if (String(existing.raw_text || "") !== String(clean(rawText))) {
      saveRevision(existing, "source_error_edit");
    }

    db.prepare(`
      UPDATE character_sheet_sources
      SET
        raw_text = ?,
        thread_name = ?,
        last_error = ?,
        status = 'error',
        source_edited_at = ?,
        updated_at = ?
      WHERE guild_id = ?
        AND source_message_id = ?
    `).run(
      clean(rawText),
      clean(threadName, 200) || null,
      clean(error, 1500),
      sourceEditedAt ? Number(sourceEditedAt) : null,
      now,
      String(guildId),
      String(sourceMessageId)
    );

    return {
      action: "updated",
      record: getByMessage(guildId, sourceMessageId)
    };
  }

  return upsertSource({
    guildId,
    userId,
    sourceChannelId,
    sourceThreadId,
    sourceMessageId,
    threadName,
    rawText,
    parsed: null,
    status: "error",
    error,
    sourceCreatedAt,
    sourceEditedAt
  });
}

/* ==========================================================
                         REMOÇÃO
========================================================== */

function markDeleted(guildId, messageId) {
  const result = db.prepare(`
    UPDATE character_sheet_sources
    SET status = 'deleted',
        updated_at = ?
    WHERE guild_id = ?
      AND source_message_id = ?
  `).run(Date.now(), String(guildId), String(messageId));

  return result.changes > 0;
}

function markThreadDeleted(guildId, threadId) {
  const result = db.prepare(`
    UPDATE character_sheet_sources
    SET status = 'deleted',
        updated_at = ?
    WHERE guild_id = ?
      AND source_thread_id = ?
  `).run(Date.now(), String(guildId), String(threadId));

  return result.changes;
}

/* ==========================================================
                          STATUS
========================================================== */

function getStats(guildId) {
  const rows = db.prepare(`
    SELECT status, COUNT(*) AS total
    FROM character_sheet_sources
    WHERE guild_id = ?
    GROUP BY status
  `).all(String(guildId));

  const stats = {
    total: 0,
    synced: 0,
    error: 0,
    pending: 0,
    deleted: 0,
    users: 0,
    characters: 0
  };

  for (const row of rows) {
    const status = String(row.status || "pending");
    const total = Number(row.total || 0);

    stats.total += total;
    stats[status] = (stats[status] || 0) + total;
  }

  stats.users = Number(
    db.prepare(`
      SELECT COUNT(DISTINCT user_id) AS total
      FROM character_sheet_sources
      WHERE guild_id = ?
        AND status = 'synced'
    `).get(String(guildId))?.total || 0
  );

  stats.characters = Number(
    db.prepare(`
      SELECT COUNT(*) AS total
      FROM character_sheet_sources
      WHERE guild_id = ?
        AND status = 'synced'
    `).get(String(guildId))?.total || 0
  );

  return stats;
}

module.exports = {
  getByMessage,
  getByThread,
  getCharacter,
  listByUser,
  listSyncedByUser,
  getLatestByUser,
  findByName,
  resolveCharacter,
  listRevisionsByUser,
  listRevisionsForCharacter,
  getRevisionCount,
  upsertSource,
  markError,
  markDeleted,
  markThreadDeleted,
  getStats
};
