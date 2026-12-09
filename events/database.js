require("dotenv").config({ quiet: true });

const Database =
  require("better-sqlite3");

const fs =
  require("node:fs");

const path =
  require("node:path");


/*
==========================================================
                     BANCO
==========================================================
*/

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


/*
==========================================================
                    TABELAS
==========================================================
*/

db.exec(`
  CREATE TABLE IF NOT EXISTS rp_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    title TEXT NOT NULL,
    description TEXT DEFAULT '',

    scheduled_at INTEGER NOT NULL,

    creator_id TEXT NOT NULL,

    channel_id TEXT,
    message_id TEXT,

    status TEXT NOT NULL DEFAULT 'open',

    reward_type TEXT NOT NULL DEFAULT 'none',
    reward_amount INTEGER NOT NULL DEFAULT 0,

    created_at INTEGER NOT NULL,
    closed_at INTEGER
  );


  CREATE TABLE IF NOT EXISTS rp_event_participants (
    guild_id TEXT NOT NULL,
    event_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,

    joined_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      event_id,
      user_id
    )
  );


  CREATE TABLE IF NOT EXISTS rp_event_rewards (
    guild_id TEXT NOT NULL,
    event_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,

    rewarded_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      event_id,
      user_id
    )
  );
`);


/*
==========================================================
                    CRIAR EVENTO
==========================================================
*/

function createEvent(
  guildId,
  title,
  description,
  scheduledAt,
  creatorId,
  rewardType = "none",
  rewardAmount = 0
) {

  const result =
    db.prepare(`
      INSERT INTO rp_events (
        guild_id,
        title,
        description,
        scheduled_at,
        creator_id,
        status,
        reward_type,
        reward_amount,
        created_at
      )

      VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)
    `).run(
      guildId,
      title,
      description || "",
      scheduledAt,
      creatorId,
      rewardType || "none",
      rewardAmount || 0,
      Date.now()
    );


  return getEvent(
    guildId,
    result.lastInsertRowid
  );
}


/*
==========================================================
             SALVAR MENSAGEM DO DISCORD
==========================================================
*/

function setDiscordData(
  guildId,
  eventId,
  channelId,
  messageId
) {

  return (
    db.prepare(`
      UPDATE rp_events

      SET
        channel_id = ?,
        message_id = ?

      WHERE guild_id = ?
      AND id = ?
    `).run(
      channelId,
      messageId,
      guildId,
      eventId
    ).changes >
    0
  );
}


/*
==========================================================
                    PEGAR EVENTO
==========================================================
*/

function getEvent(
  guildId,
  eventId
) {

  return db.prepare(`
    SELECT *

    FROM rp_events

    WHERE guild_id = ?
    AND id = ?
  `).get(
    guildId,
    eventId
  ) || null;
}


/*
==========================================================
                   LISTAR EVENTOS
==========================================================
*/

function listEvents(
  guildId,
  limit = 10
) {

  return db.prepare(`
    SELECT *

    FROM rp_events

    WHERE guild_id = ?
    AND status = 'open'

    ORDER BY scheduled_at ASC

    LIMIT ?
  `).all(
    guildId,
    limit
  );
}


/*
==========================================================
                    PARTICIPAR
==========================================================
*/

function joinEvent(
  guildId,
  eventId,
  userId
) {

  const event =
    getEvent(
      guildId,
      eventId
    );


  if (
    !event ||
    event.status !==
      "open"
  ) {
    return false;
  }


  const result =
    db.prepare(`
      INSERT OR IGNORE INTO rp_event_participants (
        guild_id,
        event_id,
        user_id,
        joined_at
      )

      VALUES (?, ?, ?, ?)
    `).run(
      guildId,
      eventId,
      userId,
      Date.now()
    );


  return (
    result.changes >
    0
  );
}


/*
==========================================================
                     SAIR
==========================================================
*/

function leaveEvent(
  guildId,
  eventId,
  userId
) {

  return (
    db.prepare(`
      DELETE FROM rp_event_participants

      WHERE guild_id = ?
      AND event_id = ?
      AND user_id = ?
    `).run(
      guildId,
      eventId,
      userId
    ).changes >
    0
  );
}


/*
==========================================================
                 ESTÁ PARTICIPANDO?
==========================================================
*/

function isParticipant(
  guildId,
  eventId,
  userId
) {

  return Boolean(
    db.prepare(`
      SELECT 1

      FROM rp_event_participants

      WHERE guild_id = ?
      AND event_id = ?
      AND user_id = ?
    `).get(
      guildId,
      eventId,
      userId
    )
  );
}


/*
==========================================================
                CONTAR PARTICIPANTES
==========================================================
*/

function countParticipants(
  guildId,
  eventId
) {

  return db.prepare(`
    SELECT COUNT(*) AS total

    FROM rp_event_participants

    WHERE guild_id = ?
    AND event_id = ?
  `).get(
    guildId,
    eventId
  ).total;
}


/*
==========================================================
                PEGAR PARTICIPANTES
==========================================================
*/

function getParticipants(
  guildId,
  eventId,
  limit = 100
) {

  return db.prepare(`
    SELECT
      user_id,
      joined_at

    FROM rp_event_participants

    WHERE guild_id = ?
    AND event_id = ?

    ORDER BY joined_at ASC

    LIMIT ?
  `).all(
    guildId,
    eventId,
    limit
  );
}


/*
==========================================================
                   ENCERRAR EVENTO
==========================================================
*/

function closeEvent(
  guildId,
  eventId
) {

  return (
    db.prepare(`
      UPDATE rp_events

      SET
        status = 'closed',
        closed_at = ?

      WHERE guild_id = ?
      AND id = ?
      AND status = 'open'
    `).run(
      Date.now(),
      guildId,
      eventId
    ).changes >
    0
  );
}


/*
==========================================================
                 RECOMPENSA JÁ DADA?
==========================================================
*/

function hasReward(
  guildId,
  eventId,
  userId
) {

  return Boolean(
    db.prepare(`
      SELECT 1

      FROM rp_event_rewards

      WHERE guild_id = ?
      AND event_id = ?
      AND user_id = ?
    `).get(
      guildId,
      eventId,
      userId
    )
  );
}


/*
==========================================================
              MARCAR RECOMPENSA ENTREGUE
==========================================================
*/

function markReward(
  guildId,
  eventId,
  userId
) {

  return (
    db.prepare(`
      INSERT OR IGNORE INTO rp_event_rewards (
        guild_id,
        event_id,
        user_id,
        rewarded_at
      )

      VALUES (?, ?, ?, ?)
    `).run(
      guildId,
      eventId,
      userId,
      Date.now()
    ).changes >
    0
  );
}


/*
==========================================================
                       EXPORTS
==========================================================
*/

module.exports = {
  createEvent,
  setDiscordData,

  getEvent,
  listEvents,

  joinEvent,
  leaveEvent,
  isParticipant,

  countParticipants,
  getParticipants,

  closeEvent,

  hasReward,
  markReward
};