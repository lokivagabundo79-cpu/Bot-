require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

/* ==========================================================
                           BANCO
========================================================== */

const dataDir =
  path.join(
    __dirname,
    "..",
    "..",
    "data"
  );

if (
  !fs.existsSync(
    dataDir
  )
) {
  fs.mkdirSync(
    dataDir,
    {
      recursive: true
    }
  );
}

const dbPath =
  process.env.DATABASE_PATH
    ? path.resolve(
        process.env.DATABASE_PATH
      )
    : path.join(
        dataDir,
        "pontos.db"
      );

const db =
  new Database(
    dbPath
  );

db.pragma(
  "journal_mode = WAL"
);

db.pragma(
  "busy_timeout = 5000"
);

/* ==========================================================
                          TABELAS
========================================================== */

db.exec(`
  CREATE TABLE IF NOT EXISTS nursing_records (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    patient_user_id TEXT NOT NULL,

    character_id INTEGER,

    character_name TEXT NOT NULL,

    forum_channel_id TEXT NOT NULL,

    thread_id TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'em_atendimento',

    opened_by TEXT NOT NULL,

    opened_at INTEGER NOT NULL,

    updated_at INTEGER NOT NULL,

    closed_by TEXT,

    closed_at INTEGER,

    UNIQUE(guild_id, thread_id)
  );

  CREATE INDEX IF NOT EXISTS idx_nursing_records_character
  ON nursing_records (
    guild_id,
    character_id,
    updated_at
  );

  CREATE INDEX IF NOT EXISTS idx_nursing_records_user
  ON nursing_records (
    guild_id,
    patient_user_id,
    updated_at
  );

  CREATE INDEX IF NOT EXISTS idx_nursing_records_status
  ON nursing_records (
    guild_id,
    status,
    updated_at
  );

  CREATE TABLE IF NOT EXISTS nursing_record_entries (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    record_id INTEGER NOT NULL,

    entry_type TEXT NOT NULL,

    title TEXT,

    content TEXT NOT NULL,

    created_by TEXT NOT NULL,

    created_at INTEGER NOT NULL,

    FOREIGN KEY(record_id)
      REFERENCES nursing_records(id)
      ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_nursing_entries_record
  ON nursing_record_entries (
    guild_id,
    record_id,
    created_at
  );
`);

/* ==========================================================
                         CONSTANTES
========================================================== */

const STATUSES = {
  em_atendimento: {
    id:
      "em_atendimento",

    label:
      "🔴 Em atendimento",

    forumTag:
      "Em atendimento"
  },

  acompanhamento: {
    id:
      "acompanhamento",

    label:
      "🟡 Acompanhamento",

    forumTag:
      "Acompanhamento"
  },

  alta: {
    id:
      "alta",

    label:
      "🟢 Alta",

    forumTag:
      "Alta"
  },

  encaminhado: {
    id:
      "encaminhado",

    label:
      "🏥 Encaminhado",

    forumTag:
      "Encaminhado"
  },

  exame_solicitado: {
    id:
      "exame_solicitado",

    label:
      "📋 Exame solicitado",

    forumTag:
      "Exame solicitado"
  }
};

const ENTRY_TYPES = {
  atendimento: "Atendimento",
  atualizacao: "Atualização",
  observacao: "Observação",
  exame: "Exame",
  encaminhamento: "Encaminhamento",
  alta: "Alta"
};

/* ==========================================================
                         HELPERS
========================================================== */

function normalizeStatus(
  value
) {
  const key =
    String(
      value ||
      "em_atendimento"
    )
      .trim()
      .toLowerCase();

  return (
    STATUSES[
      key
    ]
      ? key
      : "em_atendimento"
  );
}

function cleanText(
  value,
  max
) {
  return String(
    value ??
    ""
  )
    .trim()
    .slice(
      0,
      max
    );
}

function hydrateRecord(
  row
) {
  if (!row) {
    return null;
  }

  return {
    ...row,

    id:
      Number(
        row.id
      ),

    character_id:
      row.character_id ===
        null ||
      row.character_id ===
        undefined
        ? null
        : Number(
            row.character_id
          ),

    opened_at:
      Number(
        row.opened_at ||
        0
      ),

    updated_at:
      Number(
        row.updated_at ||
        0
      ),

    closed_at:
      row.closed_at
        ? Number(
            row.closed_at
          )
        : null
  };
}

function hydrateEntry(
  row
) {
  if (!row) {
    return null;
  }

  return {
    ...row,

    id:
      Number(
        row.id
      ),

    record_id:
      Number(
        row.record_id
      ),

    created_at:
      Number(
        row.created_at ||
        0
      )
  };
}

/* ==========================================================
                         CONSULTAS
========================================================== */

function getRecord(
  guildId,
  recordId
) {
  return hydrateRecord(
    db.prepare(`
      SELECT *

      FROM nursing_records

      WHERE guild_id = ?
        AND id = ?

      LIMIT 1
    `).get(
      String(
        guildId
      ),
      Number(
        recordId
      )
    )
  );
}

function getRecordByThread(
  guildId,
  threadId
) {
  return hydrateRecord(
    db.prepare(`
      SELECT *

      FROM nursing_records

      WHERE guild_id = ?
        AND thread_id = ?

      LIMIT 1
    `).get(
      String(
        guildId
      ),
      String(
        threadId
      )
    )
  );
}

function getRecordByCharacter(
  guildId,
  characterId
) {
  if (
    characterId ===
      null ||
    characterId ===
      undefined
  ) {
    return null;
  }

  return hydrateRecord(
    db.prepare(`
      SELECT *

      FROM nursing_records

      WHERE guild_id = ?
        AND character_id = ?

      ORDER BY
        updated_at DESC,
        id DESC

      LIMIT 1
    `).get(
      String(
        guildId
      ),
      Number(
        characterId
      )
    )
  );
}

function getRecordByNameForUser(
  guildId,
  userId,
  characterName
) {
  return hydrateRecord(
    db.prepare(`
      SELECT *

      FROM nursing_records

      WHERE guild_id = ?
        AND patient_user_id = ?
        AND LOWER(character_name) =
            LOWER(?)

      ORDER BY
        updated_at DESC,
        id DESC

      LIMIT 1
    `).get(
      String(
        guildId
      ),
      String(
        userId
      ),
      cleanText(
        characterName,
        100
      )
    )
  );
}

function listUserRecords(
  guildId,
  userId,
  limit = 20
) {
  const safeLimit =
    Math.max(
      1,
      Math.min(
        50,
        Number(
          limit
        ) ||
        20
      )
    );

  return db.prepare(`
    SELECT *

    FROM nursing_records

    WHERE guild_id = ?
      AND patient_user_id = ?

    ORDER BY
      updated_at DESC,
      id DESC

    LIMIT ?
  `)
    .all(
      String(
        guildId
      ),
      String(
        userId
      ),
      safeLimit
    )
    .map(
      hydrateRecord
    );
}

function searchRecords(
  guildId,
  query,
  limit = 20
) {
  const text =
    cleanText(
      query,
      100
    );

  if (!text) {
    return [];
  }

  const safeLimit =
    Math.max(
      1,
      Math.min(
        50,
        Number(
          limit
        ) ||
        20
      )
    );

  const like =
    `%${text}%`;

  return db.prepare(`
    SELECT *

    FROM nursing_records

    WHERE guild_id = ?
      AND (
        character_name LIKE ?
        OR patient_user_id LIKE ?
        OR CAST(character_id AS TEXT) = ?
      )

    ORDER BY
      updated_at DESC,
      id DESC

    LIMIT ?
  `)
    .all(
      String(
        guildId
      ),
      like,
      like,
      text.replace(
        /^#/,
        ""
      ),
      safeLimit
    )
    .map(
      hydrateRecord
    );
}

/* ==========================================================
                         CRIAR
========================================================== */

function createRecord({
  guildId,
  patientUserId,
  characterId = null,
  characterName,
  forumChannelId,
  threadId,
  status = "em_atendimento",
  openedBy
}) {
  const name =
    cleanText(
      characterName,
      100
    );

  if (
    !guildId ||
    !patientUserId ||
    !name ||
    !forumChannelId ||
    !threadId ||
    !openedBy
  ) {
    throw new Error(
      "Dados incompletos para criar prontuário."
    );
  }

  const normalizedStatus =
    normalizeStatus(
      status
    );

  const existing =
    characterId !==
      null &&
    characterId !==
      undefined
      ? getRecordByCharacter(
          guildId,
          characterId
        )
      : getRecordByNameForUser(
          guildId,
          patientUserId,
          name
        );

  if (existing) {
    return {
      ok: false,

      reason:
        "already_exists",

      record:
        existing
    };
  }

  const now =
    Date.now();

  const result =
    db.prepare(`
      INSERT INTO nursing_records (

        guild_id,
        patient_user_id,
        character_id,
        character_name,
        forum_channel_id,
        thread_id,
        status,
        opened_by,
        opened_at,
        updated_at
      )

      VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `).run(
      String(
        guildId
      ),
      String(
        patientUserId
      ),
      characterId ===
        null ||
      characterId ===
        undefined
        ? null
        : Number(
            characterId
          ),
      name,
      String(
        forumChannelId
      ),
      String(
        threadId
      ),
      normalizedStatus,
      String(
        openedBy
      ),
      now,
      now
    );

  return {
    ok: true,

    record:
      getRecord(
        guildId,
        result.lastInsertRowid
      )
  };
}

/* ==========================================================
                         ENTRADAS
========================================================== */

function addEntry({
  guildId,
  recordId,
  entryType = "atualizacao",
  title = null,
  content,
  createdBy
}) {
  const cleanContent =
    cleanText(
      content,
      4000
    );

  if (
    !guildId ||
    !recordId ||
    !cleanContent ||
    !createdBy
  ) {
    throw new Error(
      "Dados incompletos para adicionar entrada."
    );
  }

  const type =
    ENTRY_TYPES[
      entryType
    ]
      ? entryType
      : "atualizacao";

  const record =
    getRecord(
      guildId,
      recordId
    );

  if (!record) {
    return null;
  }

  const now =
    Date.now();

  const result =
    db.prepare(`
      INSERT INTO nursing_record_entries (

        guild_id,
        record_id,
        entry_type,
        title,
        content,
        created_by,
        created_at
      )

      VALUES (
        ?, ?, ?, ?, ?, ?, ?
      )
    `).run(
      String(
        guildId
      ),
      Number(
        recordId
      ),
      type,
      title
        ? cleanText(
            title,
            120
          )
        : null,
      cleanContent,
      String(
        createdBy
      ),
      now
    );

  db.prepare(`
    UPDATE nursing_records

    SET updated_at = ?

    WHERE guild_id = ?
      AND id = ?
  `).run(
    now,
    String(
      guildId
    ),
    Number(
      recordId
    )
  );

  return hydrateEntry(
    db.prepare(`
      SELECT *

      FROM nursing_record_entries

      WHERE id = ?

      LIMIT 1
    `).get(
      result.lastInsertRowid
    )
  );
}

function listEntries(
  guildId,
  recordId,
  limit = 30
) {
  const safeLimit =
    Math.max(
      1,
      Math.min(
        100,
        Number(
          limit
        ) ||
        30
      )
    );

  return db.prepare(`
    SELECT *

    FROM nursing_record_entries

    WHERE guild_id = ?
      AND record_id = ?

    ORDER BY
      created_at ASC,
      id ASC

    LIMIT ?
  `)
    .all(
      String(
        guildId
      ),
      Number(
        recordId
      ),
      safeLimit
    )
    .map(
      hydrateEntry
    );
}

/* ==========================================================
                       STATUS / ALTA
========================================================== */

function setStatus({
  guildId,
  recordId,
  status,
  changedBy
}) {
  const normalized =
    normalizeStatus(
      status
    );

  const now =
    Date.now();

  const closing =
    normalized ===
      "alta";

  const result =
    db.prepare(`
      UPDATE nursing_records

      SET
        status = ?,
        updated_at = ?,
        closed_by = ?,
        closed_at = ?

      WHERE guild_id = ?
        AND id = ?
    `).run(
      normalized,
      now,
      closing
        ? String(
            changedBy ||
            ""
          )
        : null,
      closing
        ? now
        : null,
      String(
        guildId
      ),
      Number(
        recordId
      )
    );

  if (
    !result.changes
  ) {
    return null;
  }

  return getRecord(
    guildId,
    recordId
  );
}

/* ==========================================================
                         STATUS TEXT
========================================================== */

function statusText(
  status
) {
  const item =
    STATUSES[
      normalizeStatus(
        status
      )
    ];

  return (
    item?.label ||
    status
  );
}

function forumTagName(
  status
) {
  const item =
    STATUSES[
      normalizeStatus(
        status
      )
    ];

  return (
    item?.forumTag ||
    null
  );
}

/* ==========================================================
                          EXPORTS
========================================================== */

module.exports = {
  STATUSES,
  ENTRY_TYPES,

  normalizeStatus,
  statusText,
  forumTagName,

  getRecord,
  getRecordByThread,
  getRecordByCharacter,
  getRecordByNameForUser,
  listUserRecords,
  searchRecords,

  createRecord,

  addEntry,
  listEntries,

  setStatus
};
