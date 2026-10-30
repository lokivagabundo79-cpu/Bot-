require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

/* ==========================================================
                           BANCO
========================================================== */

const dataDir = path.join(
  __dirname,
  "..",
  "..",
  "data"
);

if (!fs.existsSync(dataDir)) {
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
                          TABELA
========================================================== */

db.exec(`
  CREATE TABLE IF NOT EXISTS rp_clubs (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    role_id TEXT NOT NULL,

    name TEXT NOT NULL,

    slug TEXT NOT NULL,

    emoji TEXT NOT NULL DEFAULT '🏫',

    text_channel_id TEXT,

    forum_channel_id TEXT,

    is_nursing INTEGER NOT NULL DEFAULT 0,

    created_by TEXT,

    created_at INTEGER NOT NULL,

    updated_at INTEGER NOT NULL,

    UNIQUE(guild_id, role_id),
    UNIQUE(guild_id, slug)
  );

  CREATE INDEX IF NOT EXISTS idx_rp_clubs_guild
  ON rp_clubs (
    guild_id,
    name
  );

  CREATE INDEX IF NOT EXISTS idx_rp_clubs_role
  ON rp_clubs (
    guild_id,
    role_id
  );

  CREATE INDEX IF NOT EXISTS idx_rp_clubs_forum
  ON rp_clubs (
    guild_id,
    forum_channel_id
  );
`);

/* ==========================================================
                    MIGRAÇÃO SEGURA
========================================================== */

function getColumns(
  tableName
) {
  return db
    .prepare(
      `PRAGMA table_info(${tableName})`
    )
    .all()
    .map(
      row =>
        row.name
    );
}

function ensureColumn(
  tableName,
  columnName,
  definition
) {
  const columns =
    getColumns(
      tableName
    );

  if (
    !columns.includes(
      columnName
    )
  ) {
    db.exec(
      `ALTER TABLE ${tableName}
       ADD COLUMN ${columnName} ${definition}`
    );
  }
}

/*
  Campos novos do catálogo + painel de líder.

  Nada é apagado do banco antigo.
*/
ensureColumn(
  "rp_clubs",
  "leader_id",
  "TEXT"
);

ensureColumn(
  "rp_clubs",
  "description",
  "TEXT NOT NULL DEFAULT ''"
);

ensureColumn(
  "rp_clubs",
  "location",
  "TEXT NOT NULL DEFAULT ''"
);

ensureColumn(
  "rp_clubs",
  "image_url",
  "TEXT"
);

ensureColumn(
  "rp_clubs",
  "capacity",
  "INTEGER NOT NULL DEFAULT 0"
);

ensureColumn(
  "rp_clubs",
  "voice_channel_id",
  "TEXT"
);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_rp_clubs_leader
  ON rp_clubs (
    guild_id,
    leader_id
  );
`);

/* ==========================================================
                          HELPERS
========================================================== */

function cleanText(
  value,
  max = 100
) {
  return String(
    value ?? ""
  )
    .trim()
    .slice(
      0,
      max
    );
}

function nullableText(
  value,
  max = 500
) {
  const text =
    cleanText(
      value,
      max
    );

  return (
    text ||
    null
  );
}

function slugify(
  value
) {
  return cleanText(
    value,
    80
  )
    .normalize(
      "NFD"
    )
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .toLowerCase()
    .replace(
      /[^a-z0-9]+/g,
      "-"
    )
    .replace(
      /^-+|-+$/g,
      ""
    )
    .slice(
      0,
      60
    );
}

function hydrate(
  row
) {
  if (!row) {
    return null;
  }

  return {
    id:
      Number(
        row.id
      ),

    guild_id:
      String(
        row.guild_id
      ),

    role_id:
      String(
        row.role_id
      ),

    leader_id:
      row.leader_id
        ? String(
            row.leader_id
          )
        : null,

    name:
      String(
        row.name
      ),

    slug:
      String(
        row.slug
      ),

    emoji:
      String(
        row.emoji ||
        "🏫"
      ),

    description:
      String(
        row.description ||
        ""
      ),

    location:
      String(
        row.location ||
        ""
      ),

    image_url:
      row.image_url
        ? String(
            row.image_url
          )
        : null,

    capacity:
      Math.max(
        0,
        Number(
          row.capacity
        ) || 0
      ),

    text_channel_id:
      row.text_channel_id
        ? String(
            row.text_channel_id
          )
        : null,

    voice_channel_id:
      row.voice_channel_id
        ? String(
            row.voice_channel_id
          )
        : null,

    forum_channel_id:
      row.forum_channel_id
        ? String(
            row.forum_channel_id
          )
        : null,

    is_nursing:
      Number(
        row.is_nursing ||
        0
      ) === 1,

    created_by:
      row.created_by
        ? String(
            row.created_by
          )
        : null,

    created_at:
      Number(
        row.created_at ||
        0
      ),

    updated_at:
      Number(
        row.updated_at ||
        0
      )
  };
}

/* ==========================================================
                       CONSULTAS
========================================================== */

function getClubById(
  guildId,
  clubId
) {
  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND id = ?
      LIMIT 1
    `).get(
      String(
        guildId
      ),
      Number(
        clubId
      )
    )
  );
}

function getClubByRole(
  guildId,
  roleId
) {
  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND role_id = ?
      LIMIT 1
    `).get(
      String(
        guildId
      ),
      String(
        roleId
      )
    )
  );
}

function getClubByLeader(
  guildId,
  leaderId
) {
  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND leader_id = ?
      ORDER BY updated_at DESC, id DESC
      LIMIT 1
    `).get(
      String(
        guildId
      ),
      String(
        leaderId
      )
    )
  );
}

function getClubBySlug(
  guildId,
  slug
) {
  const normalized =
    slugify(
      slug
    );

  if (!normalized) {
    return null;
  }

  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND slug = ?
      LIMIT 1
    `).get(
      String(
        guildId
      ),
      normalized
    )
  );
}

function getClubByName(
  guildId,
  name
) {
  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND LOWER(name) = LOWER(?)
      LIMIT 1
    `).get(
      String(
        guildId
      ),
      cleanText(
        name,
        80
      )
    )
  );
}

function getClubByTextChannel(
  guildId,
  channelId
) {
  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND text_channel_id = ?
      LIMIT 1
    `).get(
      String(
        guildId
      ),
      String(
        channelId
      )
    )
  );
}

function getClubByForumChannel(
  guildId,
  channelId
) {
  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND forum_channel_id = ?
      LIMIT 1
    `).get(
      String(
        guildId
      ),
      String(
        channelId
      )
    )
  );
}

function getNursingClub(
  guildId
) {
  return hydrate(
    db.prepare(`
      SELECT *
      FROM rp_clubs
      WHERE guild_id = ?
        AND is_nursing = 1
      ORDER BY
        updated_at DESC,
        id DESC
      LIMIT 1
    `).get(
      String(
        guildId
      )
    )
  );
}

function listClubs(
  guildId
) {
  return db.prepare(`
    SELECT *
    FROM rp_clubs
    WHERE guild_id = ?
    ORDER BY
      name COLLATE NOCASE ASC,
      id ASC
  `)
    .all(
      String(
        guildId
      )
    )
    .map(
      hydrate
    );
}

/* ==========================================================
                    CRIAR / ATUALIZAR
========================================================== */

function upsertClub({
  guildId,
  roleId,
  leaderId = null,
  name,
  slug = null,
  emoji = "🏫",
  description = "",
  location = "",
  imageUrl = null,
  capacity = 0,
  textChannelId = null,
  voiceChannelId = null,
  forumChannelId = null,
  isNursing = false,
  createdBy = null
}) {
  const cleanName =
    cleanText(
      name,
      80
    );

  const cleanSlug =
    slugify(
      slug ||
      cleanName
    );

  const cleanEmoji =
    cleanText(
      emoji,
      16
    ) ||
    "🏫";

  if (
    !guildId ||
    !roleId ||
    !cleanName ||
    !cleanSlug
  ) {
    throw new Error(
      "Dados inválidos para registrar o clube."
    );
  }

  const now =
    Date.now();

  db.prepare(`
    INSERT INTO rp_clubs (
      guild_id,
      role_id,
      leader_id,
      name,
      slug,
      emoji,
      description,
      location,
      image_url,
      capacity,
      text_channel_id,
      voice_channel_id,
      forum_channel_id,
      is_nursing,
      created_by,
      created_at,
      updated_at
    )
    VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )
    ON CONFLICT(guild_id, role_id)
    DO UPDATE SET
      leader_id =
        COALESCE(
          excluded.leader_id,
          rp_clubs.leader_id
        ),
      name =
        excluded.name,
      slug =
        excluded.slug,
      emoji =
        excluded.emoji,
      description =
        CASE
          WHEN excluded.description != ''
          THEN excluded.description
          ELSE rp_clubs.description
        END,
      location =
        CASE
          WHEN excluded.location != ''
          THEN excluded.location
          ELSE rp_clubs.location
        END,
      image_url =
        COALESCE(
          excluded.image_url,
          rp_clubs.image_url
        ),
      capacity =
        CASE
          WHEN excluded.capacity > 0
          THEN excluded.capacity
          ELSE rp_clubs.capacity
        END,
      text_channel_id =
        COALESCE(
          excluded.text_channel_id,
          rp_clubs.text_channel_id
        ),
      voice_channel_id =
        COALESCE(
          excluded.voice_channel_id,
          rp_clubs.voice_channel_id
        ),
      forum_channel_id =
        COALESCE(
          excluded.forum_channel_id,
          rp_clubs.forum_channel_id
        ),
      is_nursing =
        excluded.is_nursing,
      updated_at =
        excluded.updated_at
  `).run(
    String(
      guildId
    ),
    String(
      roleId
    ),
    leaderId
      ? String(
          leaderId
        )
      : null,
    cleanName,
    cleanSlug,
    cleanEmoji,
    cleanText(
      description,
      2000
    ),
    cleanText(
      location,
      300
    ),
    nullableText(
      imageUrl,
      1000
    ),
    Math.max(
      0,
      Math.floor(
        Number(
          capacity
        ) || 0
      )
    ),
    textChannelId
      ? String(
          textChannelId
        )
      : null,
    voiceChannelId
      ? String(
          voiceChannelId
        )
      : null,
    forumChannelId
      ? String(
          forumChannelId
        )
      : null,
    isNursing
      ? 1
      : 0,
    createdBy
      ? String(
          createdBy
        )
      : null,
    now,
    now
  );

  return getClubByRole(
    guildId,
    roleId
  );
}

/* ==========================================================
                      PERFIL DO CLUBE
========================================================== */

function updateClubProfile({
  guildId,
  clubId,
  name,
  emoji,
  description,
  location,
  imageUrl,
  capacity
}) {
  const current =
    getClubById(
      guildId,
      clubId
    );

  if (!current) {
    return null;
  }

  const finalName =
    name === undefined ||
    name === null ||
    String(
      name
    ).trim() === ""
      ? current.name
      : cleanText(
          name,
          80
        );

  const finalSlug =
    slugify(
      finalName
    );

  const finalEmoji =
    emoji === undefined ||
    emoji === null ||
    String(
      emoji
    ).trim() === ""
      ? current.emoji
      : cleanText(
          emoji,
          16
        );

  const finalDescription =
    description === undefined ||
    description === null
      ? current.description
      : cleanText(
          description,
          2000
        );

  const finalLocation =
    location === undefined ||
    location === null
      ? current.location
      : cleanText(
          location,
          300
        );

  const finalImage =
    imageUrl === undefined
      ? current.image_url
      : nullableText(
          imageUrl,
          1000
        );

  const finalCapacity =
    capacity === undefined ||
    capacity === null
      ? current.capacity
      : Math.max(
          0,
          Math.floor(
            Number(
              capacity
            ) || 0
          )
        );

  db.prepare(`
    UPDATE rp_clubs
    SET
      name = ?,
      slug = ?,
      emoji = ?,
      description = ?,
      location = ?,
      image_url = ?,
      capacity = ?,
      updated_at = ?
    WHERE guild_id = ?
      AND id = ?
  `).run(
    finalName,
    finalSlug,
    finalEmoji,
    finalDescription,
    finalLocation,
    finalImage,
    finalCapacity,
    Date.now(),
    String(
      guildId
    ),
    Number(
      clubId
    )
  );

  return getClubById(
    guildId,
    clubId
  );
}

function setLeader({
  guildId,
  clubId,
  leaderId
}) {
  const result =
    db.prepare(`
      UPDATE rp_clubs
      SET
        leader_id = ?,
        updated_at = ?
      WHERE guild_id = ?
        AND id = ?
    `).run(
      leaderId
        ? String(
            leaderId
          )
        : null,
      Date.now(),
      String(
        guildId
      ),
      Number(
        clubId
      )
    );

  if (
    !result.changes
  ) {
    return null;
  }

  return getClubById(
    guildId,
    clubId
  );
}

/* ==========================================================
                         CANAIS
========================================================== */

function updateChannels({
  guildId,
  roleId,
  textChannelId = null,
  voiceChannelId = null,
  forumChannelId = null
}) {
  const result =
    db.prepare(`
      UPDATE rp_clubs
      SET
        text_channel_id =
          COALESCE(
            ?,
            text_channel_id
          ),
        voice_channel_id =
          COALESCE(
            ?,
            voice_channel_id
          ),
        forum_channel_id =
          COALESCE(
            ?,
            forum_channel_id
          ),
        updated_at = ?
      WHERE guild_id = ?
        AND role_id = ?
    `).run(
      textChannelId
        ? String(
            textChannelId
          )
        : null,
      voiceChannelId
        ? String(
            voiceChannelId
          )
        : null,
      forumChannelId
        ? String(
            forumChannelId
          )
        : null,
      Date.now(),
      String(
        guildId
      ),
      String(
        roleId
      )
    );

  if (
    !result.changes
  ) {
    return null;
  }

  return getClubByRole(
    guildId,
    roleId
  );
}

function clearTextChannel(
  guildId,
  roleId
) {
  return db.prepare(`
    UPDATE rp_clubs
    SET
      text_channel_id = NULL,
      updated_at = ?
    WHERE guild_id = ?
      AND role_id = ?
  `).run(
    Date.now(),
    String(
      guildId
    ),
    String(
      roleId
    )
  ).changes > 0;
}

function clearVoiceChannel(
  guildId,
  roleId
) {
  return db.prepare(`
    UPDATE rp_clubs
    SET
      voice_channel_id = NULL,
      updated_at = ?
    WHERE guild_id = ?
      AND role_id = ?
  `).run(
    Date.now(),
    String(
      guildId
    ),
    String(
      roleId
    )
  ).changes > 0;
}

function clearForumChannel(
  guildId,
  roleId
) {
  return db.prepare(`
    UPDATE rp_clubs
    SET
      forum_channel_id = NULL,
      updated_at = ?
    WHERE guild_id = ?
      AND role_id = ?
  `).run(
    Date.now(),
    String(
      guildId
    ),
    String(
      roleId
    )
  ).changes > 0;
}

/* ==========================================================
                         REMOVER
========================================================== */

function removeClub(
  guildId,
  roleId
) {
  return db.prepare(`
    DELETE FROM rp_clubs
    WHERE guild_id = ?
      AND role_id = ?
  `).run(
    String(
      guildId
    ),
    String(
      roleId
    )
  ).changes > 0;
}

/* ==========================================================
                           EXPORT
========================================================== */

module.exports = {
  slugify,

  getClubById,
  getClubByRole,
  getClubByLeader,
  getClubBySlug,
  getClubByName,
  getClubByTextChannel,
  getClubByForumChannel,
  getNursingClub,
  listClubs,

  upsertClub,
  updateClubProfile,
  setLeader,

  updateChannels,
  clearTextChannel,
  clearVoiceChannel,
  clearForumChannel,

  removeClub
};
