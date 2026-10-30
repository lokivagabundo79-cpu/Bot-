require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");


/*
==========================================================
                 CAMINHO DO BANCO
==========================================================
*/

const dataDir =
  path.join(
    __dirname,
    "..",
    "data"
  );


if (
  !fs.existsSync(dataDir)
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


/*
==========================================================
                     BANCO
==========================================================
*/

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
               TABELA PERFIL DO ALUNO
==========================================================
*/

db.exec(`
  CREATE TABLE IF NOT EXISTS student_profiles (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,

    character_name TEXT DEFAULT '',
    age INTEGER,
    class_name TEXT DEFAULT '',
    bio TEXT DEFAULT '',
    photo_url TEXT DEFAULT '',

    updated_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      user_id
    )
  );
`);


/*
==========================================================
                  PEGAR PERFIL
==========================================================
*/

function getStudentProfile(
  guildId,
  userId
) {

  const profile =
    db.prepare(`
      SELECT *
      FROM student_profiles
      WHERE guild_id = ?
        AND user_id = ?
    `).get(
      guildId,
      userId
    );


  return (
    profile || {
      guild_id:
        guildId,

      user_id:
        userId,

      character_name:
        "",

      age:
        null,

      class_name:
        "",

      bio:
        "",

      photo_url:
        "",

      updated_at:
        0
    }
  );
}


/*
==========================================================
                 ATUALIZAR PERFIL
==========================================================
*/

function updateStudentProfile(
  guildId,
  userId,
  {
    characterName = "",
    age = null,
    className = "",
    bio = "",
    photoUrl = ""
  }
) {

  db.prepare(`
    INSERT INTO student_profiles (
      guild_id,
      user_id,
      character_name,
      age,
      class_name,
      bio,
      photo_url,
      updated_at
    )

    VALUES (
      ?,
      ?,
      ?,
      ?,
      ?,
      ?,
      ?,
      ?
    )

    ON CONFLICT(
      guild_id,
      user_id
    )

    DO UPDATE SET
      character_name =
        excluded.character_name,

      age =
        excluded.age,

      class_name =
        excluded.class_name,

      bio =
        excluded.bio,

      photo_url =
        excluded.photo_url,

      updated_at =
        excluded.updated_at
  `).run(
    guildId,
    userId,

    characterName ||
      "",

    age,

    className ||
      "",

    bio ||
      "",

    photoUrl ||
      "",

    Date.now()
  );


  return getStudentProfile(
    guildId,
    userId
  );
}


/*
==========================================================
                     EXPORTAR
==========================================================
*/

module.exports = {
  getStudentProfile,
  updateStudentProfile
};