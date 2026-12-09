require("dotenv").config({ quiet: true });

const Database =
  require("better-sqlite3");

const fs =
  require("node:fs");

const path =
  require("node:path");

const missionDb =
  require("./database");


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
                    MIGRAÇÃO SEGURA
==========================================================
*/

function ensureColumn(
  tableName,
  columnName,
  definition
) {

  const columns =
    db.prepare(
      `PRAGMA table_info(${tableName})`
    ).all();


  if (
    columns.some(
      column =>
        column.name ===
        columnName
    )
  ) {

    return;
  }


  db.exec(
    `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
  );
}


/*
----------------------------------------------------------
Campos novos das missões.

Nenhuma coluna antiga é apagada.
----------------------------------------------------------
*/

ensureColumn(
  "manual_missions",
  "accepted_at",
  "INTEGER"
);


ensureColumn(
  "manual_missions",
  "declined_at",
  "INTEGER"
);


ensureColumn(
  "manual_missions",
  "difficulty",
  "TEXT NOT NULL DEFAULT 'normal'"
);


ensureColumn(
  "manual_missions",
  "parent_mission_id",
  "INTEGER"
);


ensureColumn(
  "manual_missions",
  "source",
  "TEXT NOT NULL DEFAULT 'manual'"
);


/*
==========================================================
                 RECUSAS SEMANAIS
==========================================================
*/

db.exec(`
  CREATE TABLE IF NOT EXISTS mission_refusals (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    user_id TEXT NOT NULL,

    mission_id INTEGER NOT NULL,

    week_key TEXT NOT NULL,

    refused_at INTEGER NOT NULL,

    UNIQUE(
      guild_id,
      user_id,
      mission_id
    )
  );


  CREATE INDEX IF NOT EXISTS idx_mission_refusals_week

  ON mission_refusals (
    guild_id,
    user_id,
    week_key
  );
`);


/*
==========================================================
                 DATA DE SÃO PAULO
==========================================================
*/

function saoPauloDateParts(
  timestamp =
    Date.now()
) {

  const parts =
    new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone:
          "America/Sao_Paulo",

        year:
          "numeric",

        month:
          "2-digit",

        day:
          "2-digit"
      }
    )
      .formatToParts(
        new Date(
          timestamp
        )
      );


  const map =
    Object.fromEntries(
      parts.map(
        part => [
          part.type,
          part.value
        ]
      )
    );


  return {

    year:
      Number(
        map.year
      ),

    month:
      Number(
        map.month
      ),

    day:
      Number(
        map.day
      )
  };
}


/*
==========================================================
                    SEMANA ATUAL
==========================================================
*/

function getWeekKey(
  timestamp =
    Date.now()
) {

  const local =
    saoPauloDateParts(
      timestamp
    );


  const date =
    new Date(
      Date.UTC(
        local.year,
        local.month - 1,
        local.day
      )
    );


  const dayNumber =
    date.getUTCDay() ||
    7;


  date.setUTCDate(
    date.getUTCDate() +
    4 -
    dayNumber
  );


  const isoYear =
    date.getUTCFullYear();


  const yearStart =
    new Date(
      Date.UTC(
        isoYear,
        0,
        1
      )
    );


  const week =
    Math.ceil(
      (
        (
          date -
          yearStart
        ) /
        86400000 +
        1
      ) /
      7
    );


  return (
    `${isoYear}-W` +

    String(
      week
    )
      .padStart(
        2,
        "0"
      )
  );
}


/*
==========================================================
                RECUSAS NESTA SEMANA
==========================================================
*/

function getWeeklyRefusalCount(
  guildId,
  userId
) {

  const row =
    db.prepare(`
      SELECT
        COUNT(*) AS total

      FROM mission_refusals

      WHERE guild_id = ?
        AND user_id = ?
        AND week_key = ?
    `).get(

      String(
        guildId
      ),

      String(
        userId
      ),

      getWeekKey()
    );


  return Number(
    row?.total ||
    0
  );
}


/*
==========================================================
                  CRIAR COMO PENDENTE
==========================================================
*/

function createPendingMission(
  data,
  options = {}
) {

  /*
  Cria usando o sistema antigo.

  Logo depois transforma em pendente.
  Assim mantemos compatibilidade com tudo.
  */

  const mission =
    missionDb.createMission(
      data
    );


  const difficulty =
    String(
      options.difficulty ||
      "normal"
    );


  const source =
    String(
      options.source ||
      "manual"
    );


  const parentMissionId =
    options.parentMissionId
      ?
        Number(
          options.parentMissionId
        )
      :
        null;


  db.prepare(`
    UPDATE manual_missions

    SET
      status = 'pending',
      accepted_at = NULL,
      declined_at = NULL,
      difficulty = ?,
      parent_mission_id = ?,
      source = ?

    WHERE guild_id = ?
      AND id = ?
  `).run(

    difficulty,

    parentMissionId,

    source,

    String(
      data.guildId
    ),

    Number(
      mission.id
    )
  );


  return missionDb.getMission(
    data.guildId,
    mission.id
  );
}


/*
==========================================================
                       ACEITAR
==========================================================
*/

function acceptMission(
  guildId,
  missionId,
  userId
) {

  const result =
    db.prepare(`
      UPDATE manual_missions

      SET
        status = 'active',
        accepted_at = ?

      WHERE guild_id = ?
        AND id = ?
        AND user_id = ?
        AND status = 'pending'
    `).run(

      Date.now(),

      String(
        guildId
      ),

      Number(
        missionId
      ),

      String(
        userId
      )
    );


  if (
    !result.changes
  ) {

    return null;
  }


  return missionDb.getMission(
    guildId,
    missionId
  );
}


/*
==========================================================
                       RECUSAR
==========================================================
*/

function declineMission(
  guildId,
  missionId,
  userId
) {

  const transaction =
    db.transaction(
      () => {

        const mission =
          missionDb.getMission(
            guildId,
            missionId
          );


        /*
        --------------------------------------------------
        A missão precisa existir, pertencer ao jogador
        e ainda estar aguardando decisão.
        --------------------------------------------------
        */

        if (
          !mission ||

          String(
            mission.user_id
          ) !==
            String(
              userId
            ) ||

          mission.status !==
            "pending"
        ) {

          return {

            ok:
              false,

            reason:
              "unavailable"
          };
        }


        const currentCount =
          getWeeklyRefusalCount(
            guildId,
            userId
          );


        /*
        --------------------------------------------------
                    LIMITE 3 / SEMANA
        --------------------------------------------------
        */

        if (
          currentCount >=
          3
        ) {

          return {

            ok:
              false,

            reason:
              "limit",

            count:
              currentCount
          };
        }


        const now =
          Date.now();


        const updated =
          db.prepare(`
            UPDATE manual_missions

            SET
              status = 'declined',
              declined_at = ?

            WHERE guild_id = ?
              AND id = ?
              AND user_id = ?
              AND status = 'pending'
          `).run(

            now,

            String(
              guildId
            ),

            Number(
              missionId
            ),

            String(
              userId
            )
          );


        if (
          !updated.changes
        ) {

          return {

            ok:
              false,

            reason:
              "unavailable"
          };
        }


        /*
        --------------------------------------------------
                 REGISTRAR A RECUSA
        --------------------------------------------------
        */

        db.prepare(`
          INSERT OR IGNORE INTO mission_refusals (

            guild_id,

            user_id,

            mission_id,

            week_key,

            refused_at
          )

          VALUES (
            ?, ?, ?, ?, ?
          )
        `).run(

          String(
            guildId
          ),

          String(
            userId
          ),

          Number(
            missionId
          ),

          getWeekKey(
            now
          ),

          now
        );


        return {

          ok:
            true,

          mission:
            missionDb.getMission(
              guildId,
              missionId
            ),

          count:
            currentCount +
            1
        };
      }
    );


  return transaction();
}


/*
==========================================================
          CANCELAR PENDENTE SE A DM FALHAR
==========================================================
*/

function cancelPendingMission(
  guildId,
  missionId,
  cancelledBy
) {

  return (

    db.prepare(`
      UPDATE manual_missions

      SET
        status = 'cancelled',
        cancelled_by = ?,
        cancelled_at = ?

      WHERE guild_id = ?
        AND id = ?
        AND status = 'pending'
    `).run(

      String(
        cancelledBy
      ),

      Date.now(),

      String(
        guildId
      ),

      Number(
        missionId
      )

    ).changes >
    0
  );
}


/*
==========================================================
              REGRA DA MISSÃO HARD
==========================================================
*/

function hardRule(
  refusalCount
) {

  /*
  --------------------------------------------------------
  PRIMEIRA RECUSA
  --------------------------------------------------------
  */

  if (
    refusalCount ===
    1
  ) {

    return (

      "Além do objetivo original, a execução precisa envolver " +

      "pelo menos **uma outra pessoa** e gerar uma consequência no RP."
    );
  }


  /*
  --------------------------------------------------------
  SEGUNDA RECUSA
  --------------------------------------------------------
  */

  if (
    refusalCount ===
    2
  ) {

    return (

      "Além do objetivo original, a execução precisa envolver " +

      "pelo menos **duas pessoas** e gerar uma consequência visível no RP."
    );
  }


  /*
  --------------------------------------------------------
  TERCEIRA RECUSA
  --------------------------------------------------------
  */

  return (

    "Além do objetivo original, a execução precisa envolver " +

    "pelo menos **duas outras pessoas**, gerar uma consequência " +

    "clara no RP e ser concluída sem abandonar a cena."
  );
}


/*
==========================================================
            GERAR MISSÃO HARD APÓS RECUSA
==========================================================
*/

function createHardMissionFrom(
  mission,
  refusalCount
) {

  /*
  Remove um possível HARD anterior do título
  para não virar HARD HARD HARD.
  */

  const cleanTitle =
    String(
      mission.title ||
      "Missão"
    )

      .replace(
        /^💀\s*HARD\s*\d*\/?\d*\s*[•—-]\s*/iu,
        ""
      )

      .trim();


  const title =
    `💀 HARD ${refusalCount}/3 • ${cleanTitle}`

      .slice(
        0,
        100
      );


  const description =
    [

      "💀 **CONSEQUÊNCIA DA RECUSA**",

      "",

      String(
        mission.description ||
        ""
      )
        .trim(),

      "",

      "### ⚠️ Condição HARD",

      hardRule(
        refusalCount
      ),

      "",

      `-# Essa missão surgiu após a recusa ${refusalCount}/3 desta semana.`

    ]
      .join(
        "\n"
      )

      .slice(
        0,
        3000
      );


  /*
  Mantém o prazo original somente se ele
  ainda estiver no futuro.
  */

  const dueAt =
    mission.due_at &&

    Number(
      mission.due_at
    ) >
      Date.now()

      ?
        Number(
          mission.due_at
        )

      :
        null;


  /*
  A recompensa continua igual.
  A punição é a dificuldade maior,
  não uma recompensa maior.
  */

  return createPendingMission(

    {

      guildId:
        mission.guild_id,

      userId:
        mission.user_id,

      title,

      description,

      rewardType:
        mission.reward_type ||
        "none",

      rewardAmount:
        Number(
          mission.reward_amount
        ) ||
        0,

      assignedBy:
        mission.assigned_by,

      dueAt
    },

    {

      difficulty:
        `hard${Math.min(
          3,
          Math.max(
            1,
            Number(
              refusalCount
            ) ||
            1
          )
        )}`,

      source:
        String(mission.source || "").startsWith("ai:character:")
          ? String(mission.source)
          : "refusal",

      parentMissionId:
        mission.id
    }
  );
}


/*
==========================================================
                       EXPORT
==========================================================
*/

module.exports = {

  getWeekKey,

  getWeeklyRefusalCount,

  createPendingMission,

  acceptMission,

  declineMission,

  cancelPendingMission,

  createHardMissionFrom
};