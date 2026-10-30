require("dotenv").config({ quiet: true });

const Database =
  require("better-sqlite3");

const fs =
  require("node:fs");

const path =
  require("node:path");


/*
==========================================================
                    CAMINHO DO BANCO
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

  CREATE TABLE IF NOT EXISTS reputation (

    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,

    school INTEGER NOT NULL DEFAULT 0,
    criminal INTEGER NOT NULL DEFAULT 0,
    popularity INTEGER NOT NULL DEFAULT 0,

    updated_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      user_id
    )
  );


  CREATE TABLE IF NOT EXISTS reputation_history (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,

    type TEXT NOT NULL,

    amount INTEGER NOT NULL,

    old_value INTEGER NOT NULL,
    new_value INTEGER NOT NULL,

    reason TEXT NOT NULL,

    staff_id TEXT,
    created_at INTEGER NOT NULL
  );

`);


/*
==========================================================
                   NORMALIZAR VALOR
==========================================================

Não existe mais limite máximo.

Exemplos:

100
180
500
1500

Todos são permitidos.

Mantemos apenas o mínimo em 0.
==========================================================
*/

function normalizeValue(
  value
) {

  const number =
    Math.trunc(
      Number(
        value
      ) ||
      0
    );


  return Math.max(
    0,
    number
  );
}


/*
==========================================================
                         TIPOS
==========================================================
*/

function normalizeType(
  type
) {

  switch (
    type
  ) {

    case "escolar":
    case "school":

      return "school";


    case "criminal":

      return "criminal";


    case "popularidade":
    case "popularity":

      return "popularity";


    default:

      throw new Error(
        "Tipo de reputação inválido."
      );
  }
}


/*
==========================================================
                   GARANTIR USUÁRIO
==========================================================
*/

function ensureUser(
  guildId,
  userId
) {

  db.prepare(`

    INSERT INTO reputation (

      guild_id,
      user_id,

      school,
      criminal,
      popularity,

      updated_at
    )

    VALUES (
      ?, ?,
      0, 0, 0,
      ?
    )

    ON CONFLICT(
      guild_id,
      user_id
    )

    DO NOTHING

  `).run(

    guildId,

    userId,

    Date.now()
  );
}


/*
==========================================================
                    PEGAR REPUTAÇÃO
==========================================================
*/

function getReputation(
  guildId,
  userId
) {

  ensureUser(
    guildId,
    userId
  );


  return db.prepare(`

    SELECT

      guild_id,
      user_id,

      school,
      criminal,
      popularity,

      updated_at

    FROM reputation

    WHERE guild_id = ?
      AND user_id = ?

  `).get(

    guildId,
    userId
  );
}


/*
==========================================================
                  DEFINIR REPUTAÇÃO
==========================================================
*/

function setReputation(
  guildId,
  userId,
  type,
  value,
  reason,
  staffId = null
) {

  ensureUser(
    guildId,
    userId
  );


  const field =
    normalizeType(
      type
    );


  const current =
    getReputation(
      guildId,
      userId
    );


  const oldValue =
    Number(
      current[field] ||
      0
    );


  /*
  ========================================================
  SEM LIMITE DE 100
  ========================================================
  */

  const newValue =
    normalizeValue(
      value
    );


  const amount =
    newValue -
    oldValue;


  db.prepare(`

    UPDATE reputation

    SET
      ${field} = ?,
      updated_at = ?

    WHERE guild_id = ?
      AND user_id = ?

  `).run(

    newValue,

    Date.now(),

    guildId,
    userId
  );


  /*
  ========================================================
                       HISTÓRICO
  ========================================================
  */

  db.prepare(`

    INSERT INTO reputation_history (

      guild_id,
      user_id,

      type,

      amount,

      old_value,
      new_value,

      reason,

      staff_id,
      created_at
    )

    VALUES (
      ?, ?,
      ?,
      ?,
      ?, ?,
      ?,
      ?, ?
    )

  `).run(

    guildId,
    userId,

    field,

    amount,

    oldValue,
    newValue,

    reason ||
      "Alteração de reputação.",

    staffId,

    Date.now()
  );


  return getReputation(
    guildId,
    userId
  );
}


/*
==========================================================
                  ALTERAR REPUTAÇÃO
==========================================================
*/

function changeReputation(
  guildId,
  userId,
  type,
  amount,
  reason,
  staffId = null
) {

  const field =
    normalizeType(
      type
    );


  const current =
    getReputation(
      guildId,
      userId
    );


  const oldValue =
    Number(
      current[field] ||
      0
    );


  const change =
    Math.trunc(
      Number(
        amount
      ) ||
      0
    );


  return setReputation(

    guildId,

    userId,

    field,

    oldValue +
      change,

    reason,

    staffId
  );
}


/*
==========================================================
                       HISTÓRICO
==========================================================
*/

function getHistory(
  guildId,
  userId,
  limit = 10
) {

  return db.prepare(`

    SELECT

      type,
      amount,

      old_value,
      new_value,

      reason,

      staff_id,
      created_at

    FROM reputation

   _history

    WHERE guild_id = ?
      AND user_id = ?

    ORDER BY id DESC

    LIMIT ?

  `.replace(
    "reputation\n\n    _history",
    "reputation_history"
  )).all(

    guildId,
    userId,
    limit
  );
}


/*
==========================================================
                         RANKING
==========================================================
*/

function getRanking(
  guildId,
  type,
  limit = 10
) {

  const field =
    normalizeType(
      type
    );


  return db.prepare(`

    SELECT

      user_id,

      ${field}
        AS reputation

    FROM reputation

    WHERE guild_id = ?

    ORDER BY
      ${field} DESC,
      updated_at ASC

    LIMIT ?

  `).all(

    guildId,
    limit
  );
}


/*
==========================================================
                         EXPORTS
==========================================================
*/

module.exports = {

  getReputation,

  setReputation,

  changeReputation,

  getHistory,

  getRanking,

  normalizeType
};