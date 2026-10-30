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
      recursive:
        true
    }
  );
}


const dbPath =
  process.env.DATABASE_PATH
    ?
      path.resolve(
        process.env.DATABASE_PATH
      )
    :
      path.join(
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
  CREATE TABLE IF NOT EXISTS achievement_unlocks (

    guild_id TEXT NOT NULL,

    user_id TEXT NOT NULL,

    achievement_id TEXT NOT NULL,

    unlocked_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      user_id,
      achievement_id
    )
  );


  CREATE TABLE IF NOT EXISTS selected_titles (

    guild_id TEXT NOT NULL,

    user_id TEXT NOT NULL,

    achievement_id TEXT,

    updated_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      user_id
    )
  );


  CREATE TABLE IF NOT EXISTS custom_titles (

    guild_id TEXT NOT NULL,

    user_id TEXT NOT NULL,

    title TEXT NOT NULL,

    emoji TEXT NOT NULL DEFAULT '🏷️',

    reason TEXT NOT NULL DEFAULT '',

    created_by TEXT,

    created_at INTEGER NOT NULL,

    updated_by TEXT,

    updated_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      user_id
    )
  );
`);


/*
==========================================================
                 CONQUISTA DESBLOQUEADA?
==========================================================
*/

function hasAchievement(
  guildId,
  userId,
  achievementId
) {

  return Boolean(

    db.prepare(`
      SELECT 1

      FROM achievement_unlocks

      WHERE guild_id = ?

      AND user_id = ?

      AND achievement_id = ?
    `).get(

      guildId,

      userId,

      achievementId
    )
  );
}


/*
==========================================================
                    DESBLOQUEAR
==========================================================
*/

function unlockAchievement(
  guildId,
  userId,
  achievementId
) {

  const result =
    db.prepare(`
      INSERT OR IGNORE INTO achievement_unlocks (

        guild_id,

        user_id,

        achievement_id,

        unlocked_at
      )

      VALUES (?, ?, ?, ?)
    `).run(

      guildId,

      userId,

      achievementId,

      Date.now()
    );


  return (
    result.changes >
    0
  );
}


/*
==========================================================
                  LISTAR CONQUISTAS
==========================================================
*/

function getUnlockedAchievements(
  guildId,
  userId
) {

  return db.prepare(`
    SELECT

      achievement_id,

      unlocked_at

    FROM achievement_unlocks

    WHERE guild_id = ?

    AND user_id = ?

    ORDER BY unlocked_at ASC
  `).all(

    guildId,

    userId
  );
}


/*
==========================================================
                   CONTAR CONQUISTAS
==========================================================
*/

function countAchievements(
  guildId,
  userId
) {

  return db.prepare(`
    SELECT
      COUNT(*) AS total

    FROM achievement_unlocks

    WHERE guild_id = ?

    AND user_id = ?
  `).get(

    guildId,

    userId

  ).total;
}


/*
==========================================================
             SISTEMA ANTIGO - DEFINIR TÍTULO
==========================================================
*/

function setSelectedTitle(
  guildId,
  userId,
  achievementId
) {

  db.prepare(`
    INSERT INTO selected_titles (

      guild_id,

      user_id,

      achievement_id,

      updated_at
    )

    VALUES (?, ?, ?, ?)

    ON CONFLICT(
      guild_id,
      user_id
    )

    DO UPDATE SET

      achievement_id =
        excluded.achievement_id,

      updated_at =
        excluded.updated_at
  `).run(

    guildId,

    userId,

    achievementId ||
      null,

    Date.now()
  );


  return true;
}


/*
==========================================================
             SISTEMA ANTIGO - PEGAR TÍTULO
==========================================================
*/

function getSelectedTitle(
  guildId,
  userId
) {

  return db.prepare(`
    SELECT

      achievement_id,

      updated_at

    FROM selected_titles

    WHERE guild_id = ?

    AND user_id = ?
  `).get(

    guildId,

    userId

  ) || null;
}


/*
==========================================================
            SISTEMA ANTIGO - REMOVER TÍTULO
==========================================================
*/

function clearSelectedTitle(
  guildId,
  userId
) {

  return (

    db.prepare(`
      DELETE FROM selected_titles

      WHERE guild_id = ?

      AND user_id = ?
    `).run(

      guildId,

      userId

    ).changes >
    0
  );
}


/*
==========================================================
              PEGAR TÍTULO PERSONALIZADO
==========================================================
*/

function getCustomTitle(
  guildId,
  userId
) {

  return db.prepare(`
    SELECT

      guild_id,

      user_id,

      title,

      emoji,

      reason,

      created_by,

      created_at,

      updated_by,

      updated_at

    FROM custom_titles

    WHERE guild_id = ?

    AND user_id = ?
  `).get(

    guildId,

    userId

  ) || null;
}


/*
==========================================================
             CRIAR / ATUALIZAR TÍTULO
==========================================================
*/

function setCustomTitle(
  guildId,
  userId,
  title,
  emoji,
  reason,
  staffId
) {

  const cleanTitle =
    String(
      title ||
      ""
    )
      .trim();


  const cleanEmoji =
    String(
      emoji ||
      "🏷️"
    )
      .trim() ||
    "🏷️";


  const cleanReason =
    String(
      reason ||
      ""
    )
      .trim();


  if (
    !cleanTitle
  ) {

    throw new Error(
      "Título inválido."
    );
  }


  const now =
    Date.now();


  db.prepare(`
    INSERT INTO custom_titles (

      guild_id,

      user_id,

      title,

      emoji,

      reason,

      created_by,

      created_at,

      updated_by,

      updated_at
    )

    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)

    ON CONFLICT(
      guild_id,
      user_id
    )

    DO UPDATE SET

      title =
        excluded.title,

      emoji =
        excluded.emoji,

      reason =
        excluded.reason,

      updated_by =
        excluded.updated_by,

      updated_at =
        excluded.updated_at
  `).run(

    guildId,

    userId,

    cleanTitle,

    cleanEmoji,

    cleanReason,

    staffId ||
      null,

    now,

    staffId ||
      null,

    now
  );


  return getCustomTitle(
    guildId,
    userId
  );
}


/*
==========================================================
             REMOVER TÍTULO PERSONALIZADO
==========================================================
*/

function clearCustomTitle(
  guildId,
  userId
) {

  return (

    db.prepare(`
      DELETE FROM custom_titles

      WHERE guild_id = ?

      AND user_id = ?
    `).run(

      guildId,

      userId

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

  hasAchievement,

  unlockAchievement,

  getUnlockedAchievements,

  countAchievements,


  setSelectedTitle,

  getSelectedTitle,

  clearSelectedTitle,


  getCustomTitle,

  setCustomTitle,

  clearCustomTitle
};