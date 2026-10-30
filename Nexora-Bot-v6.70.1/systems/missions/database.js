require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");


/*
==========================================================
                         BANCO
==========================================================
*/

const dataDir = path.join(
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


db.pragma(
  "foreign_keys = ON"
);


/*
==========================================================
                        TABELA
==========================================================
*/

db.exec(`
  CREATE TABLE IF NOT EXISTS manual_missions (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    user_id TEXT NOT NULL,

    title TEXT NOT NULL,

    description TEXT NOT NULL,

    reward_type TEXT NOT NULL DEFAULT 'none',

    reward_amount INTEGER NOT NULL DEFAULT 0,

    assigned_by TEXT NOT NULL,

    assigned_at INTEGER NOT NULL,

    due_at INTEGER,

    status TEXT NOT NULL DEFAULT 'active',

    accepted_at INTEGER,

    declined_at INTEGER,

    completed_by TEXT,

    completed_at INTEGER,

    cancelled_by TEXT,

    cancelled_at INTEGER,

    expired_at INTEGER,

    difficulty TEXT NOT NULL DEFAULT 'medium',

    parent_mission_id INTEGER,

    source TEXT NOT NULL DEFAULT 'manual'
  );
`);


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
    )
      .all();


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
Nenhuma coluna antiga é apagada.
Somente adicionamos o que estiver faltando.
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
  "expired_at",
  "INTEGER"
);


ensureColumn(
  "manual_missions",
  "difficulty",
  "TEXT NOT NULL DEFAULT 'medium'"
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
                        ÍNDICES
==========================================================
*/

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_manual_missions_user

  ON manual_missions (
    guild_id,
    user_id,
    status
  );


  CREATE INDEX IF NOT EXISTS idx_manual_missions_status

  ON manual_missions (
    guild_id,
    status,
    assigned_at
  );


  CREATE INDEX IF NOT EXISTS idx_manual_missions_due

  ON manual_missions (
    guild_id,
    status,
    due_at
  );


  CREATE INDEX IF NOT EXISTS idx_manual_missions_parent

  ON manual_missions (
    guild_id,
    parent_mission_id
  );
`);


/*
==========================================================
                 NORMALIZAR RECOMPENSA
==========================================================
*/

function normalizeRewardType(
  type
) {

  const value =
    String(
      type ||
      "none"
    )
      .trim()
      .toLowerCase();


  if (
    [
      "escolar",
      "criminal",
      "popularidade"
    ].includes(
      value
    )
  ) {

    return value;
  }


  return "none";
}


/*
==========================================================
                NORMALIZAR DIFICULDADE
==========================================================
*/

function normalizeDifficulty(
  difficulty
) {

  const value =
    String(
      difficulty ||
      "medium"
    )
      .trim()
      .toLowerCase();


  if (
    value ===
    "easy"
  ) {

    return "easy";
  }


  /*
  Compatibilidade com valores antigos:
  hard1
  hard2
  hard3
  */

  if (
    value ===
      "hard" ||
    value.startsWith(
      "hard"
    )
  ) {

    return "hard";
  }


  /*
  "normal" antigo também vira medium.
  */

  return "medium";
}


/*
==========================================================
                  NORMALIZAR SOURCE
==========================================================
*/

function normalizeSource(
  source
) {

  const value =
    String(
      source ||
      "manual"
    )
      .trim()
      .toLowerCase()
      .replace(
        /[^a-z0-9_-]/g,
        ""
      )
      .slice(
        0,
        50
      );


  return (
    value ||
    "manual"
  );
}


/*
==========================================================
                    NORMALIZAR PRAZO
==========================================================
*/

function normalizeDueAt(
  dueAt
) {

  if (
    dueAt ===
      null ||
    dueAt ===
      undefined ||
    dueAt ===
      ""
  ) {

    return null;
  }


  const value =
    Number(
      dueAt
    );


  if (
    !Number.isFinite(
      value
    ) ||
    value <= 0
  ) {

    return null;
  }


  return Math.floor(
    value
  );
}


/*
==========================================================
                  EXPIRAR ATRASADAS
==========================================================

Essa função deixa o banco preparado para:

⚫ Expirada

Ela não roda sozinha aqui para não afetar
outros módulos sem controle.

Depois vamos ligar ela ao sistema.
==========================================================
*/

function expireOverdueMissions(
  guildId = null
) {

  const now =
    Date.now();


  if (
    guildId
  ) {

    const result =
      db.prepare(`
        UPDATE manual_missions

        SET
          status = 'expired',
          expired_at = ?

        WHERE guild_id = ?
          AND status IN ('pending', 'active')
          AND due_at IS NOT NULL
          AND due_at <= ?
      `)
        .run(
          now,

          String(
            guildId
          ),

          now
        );


    return result.changes;
  }


  const result =
    db.prepare(`
      UPDATE manual_missions

      SET
        status = 'expired',
        expired_at = ?

      WHERE status IN ('pending', 'active')
        AND due_at IS NOT NULL
        AND due_at <= ?
    `)
      .run(
        now,
        now
      );


  return result.changes;
}


/*
==========================================================
                    PEGAR MISSÃO
==========================================================
*/

function getMission(
  guildId,
  missionId
) {

  return db.prepare(`
    SELECT *

    FROM manual_missions

    WHERE guild_id = ?
      AND id = ?
  `)
    .get(

      String(
        guildId
      ),

      Number(
        missionId
      )
    );
}


/*
==========================================================
                    CRIAR MISSÃO
==========================================================
*/

function createMission({

  guildId,

  userId,

  title,

  description,

  rewardType =
    "none",

  rewardAmount =
    0,

  assignedBy,

  dueAt =
    null,

  difficulty =
    "medium",

  source =
    "manual",

  parentMissionId =
    null,

  status =
    "active"

}) {

  /*
  --------------------------------------------------------
                      IDs
  --------------------------------------------------------
  */

  const cleanGuildId =
    String(
      guildId ||
      ""
    )
      .trim();


  const cleanUserId =
    String(
      userId ||
      ""
    )
      .trim();


  const cleanAssignedBy =
    String(
      assignedBy ||
      ""
    )
      .trim();


  /*
  --------------------------------------------------------
                     TEXTO
  --------------------------------------------------------
  */

  const cleanTitle =
    String(
      title ||
      ""
    )
      .trim()
      .slice(
        0,
        100
      );


  const cleanDescription =
    String(
      description ||
      ""
    )
      .trim()
      .slice(
        0,
        3000
      );


  /*
  --------------------------------------------------------
                    VALIDAÇÕES
  --------------------------------------------------------
  */

  if (
    !cleanGuildId
  ) {

    throw new Error(
      "guildId é obrigatório para criar uma missão."
    );
  }


  if (
    !cleanUserId
  ) {

    throw new Error(
      "userId é obrigatório para criar uma missão."
    );
  }


  if (
    !cleanAssignedBy
  ) {

    throw new Error(
      "assignedBy é obrigatório para criar uma missão."
    );
  }


  if (
    !cleanTitle
  ) {

    throw new Error(
      "O título da missão está vazio."
    );
  }


  if (
    !cleanDescription
  ) {

    throw new Error(
      "A descrição da missão está vazia."
    );
  }


  /*
  --------------------------------------------------------
                    RECOMPENSA
  --------------------------------------------------------
  */

  const type =
    normalizeRewardType(
      rewardType
    );


  const amount =
    type ===
      "none"

      ?
        0

      :
        Math.max(
          0,

          Math.min(
            100,

            Math.round(
              Number(
                rewardAmount
              ) ||
              0
            )
          )
        );


  /*
  --------------------------------------------------------
                        PRAZO
  --------------------------------------------------------
  */

  const cleanDueAt =
    normalizeDueAt(
      dueAt
    );


  /*
  --------------------------------------------------------
                    DIFICULDADE
  --------------------------------------------------------
  */

  const cleanDifficulty =
    normalizeDifficulty(
      difficulty
    );


  /*
  --------------------------------------------------------
                         SOURCE
  --------------------------------------------------------
  */

  const cleanSource =
    normalizeSource(
      source
    );


  /*
  --------------------------------------------------------
                    MISSÃO PAI
  --------------------------------------------------------
  */

  const cleanParentMissionId =
    parentMissionId

      ?
        Number(
          parentMissionId
        )

      :
        null;


  /*
  --------------------------------------------------------
                         STATUS
  --------------------------------------------------------
  */

  const allowedStatuses =
    [
      "pending",
      "active",
      "completed",
      "declined",
      "cancelled",
      "expired"
    ];


  const requestedStatus =
    String(
      status ||
      "active"
    )
      .trim()
      .toLowerCase();


  const cleanStatus =
    allowedStatuses.includes(
      requestedStatus
    )

      ?
        requestedStatus

      :
        "active";


  /*
  --------------------------------------------------------
                    DATA DE CRIAÇÃO
  --------------------------------------------------------
  */

  const assignedAt =
    Date.now();


  /*
  --------------------------------------------------------
                       INSERT
  --------------------------------------------------------
  */

  const result =
    db.prepare(`
      INSERT INTO manual_missions (

        guild_id,

        user_id,

        title,

        description,

        reward_type,

        reward_amount,

        assigned_by,

        assigned_at,

        due_at,

        status,

        difficulty,

        parent_mission_id,

        source
      )

      VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `)
      .run(

        cleanGuildId,

        cleanUserId,

        cleanTitle,

        cleanDescription,

        type,

        amount,

        cleanAssignedBy,

        assignedAt,

        cleanDueAt,

        cleanStatus,

        cleanDifficulty,

        Number.isFinite(
          cleanParentMissionId
        )

          ?
            cleanParentMissionId

          :
            null,

        cleanSource
      );


  return getMission(
    cleanGuildId,
    result.lastInsertRowid
  );
}


/*
==========================================================
                 MISSÕES DO JOGADOR
==========================================================
*/

function listUserMissions(
  guildId,
  userId,
  status = "active",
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


  const normalizedStatus =
    String(
      status ||
      "active"
    )
      .trim()
      .toLowerCase();


  /*
  --------------------------------------------------------
                          TODAS
  --------------------------------------------------------
  */

  if (
    normalizedStatus ===
    "all"
  ) {

    return db.prepare(`
      SELECT *

      FROM manual_missions

      WHERE guild_id = ?
        AND user_id = ?

      ORDER BY

        CASE status

          WHEN 'pending'
            THEN 0

          WHEN 'active'
            THEN 1

          WHEN 'expired'
            THEN 2

          WHEN 'completed'
            THEN 3

          WHEN 'declined'
            THEN 4

          WHEN 'cancelled'
            THEN 5

          ELSE 6

        END,

        assigned_at DESC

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
      );
  }


  /*
  --------------------------------------------------------
                       STATUS ÚNICO
  --------------------------------------------------------
  */

  const safeStatus =
    [
      "pending",
      "active",
      "completed",
      "declined",
      "cancelled",
      "expired"
    ].includes(
      normalizedStatus
    )

      ?
        normalizedStatus

      :
        "active";


  return db.prepare(`
    SELECT *

    FROM manual_missions

    WHERE guild_id = ?
      AND user_id = ?
      AND status = ?

    ORDER BY assigned_at DESC

    LIMIT ?
  `)
    .all(

      String(
        guildId
      ),

      String(
        userId
      ),

      safeStatus,

      safeLimit
    );
}


/*
==========================================================
               TODAS MISSÕES ATIVAS
==========================================================
*/

function listAllActiveMissions(
  guildId,
  limit = 30
) {

  const safeLimit =
    Math.max(
      1,

      Math.min(
        50,

        Number(
          limit
        ) ||
        30
      )
    );


  return db.prepare(`
    SELECT *

    FROM manual_missions

    WHERE guild_id = ?
      AND status = 'active'

    ORDER BY assigned_at DESC

    LIMIT ?
  `)
    .all(

      String(
        guildId
      ),

      safeLimit
    );
}


/*
==========================================================
                   CONCLUIR MISSÃO
==========================================================
*/

function completeMission(
  guildId,
  missionId,
  completedBy
) {

  const result =
    db.prepare(`
      UPDATE manual_missions

      SET
        status = 'completed',
        completed_by = ?,
        completed_at = ?,
        cancelled_by = NULL,
        cancelled_at = NULL,
        expired_at = NULL

      WHERE guild_id = ?
        AND id = ?
        AND status = 'active'
    `)
      .run(

        String(
          completedBy
        ),

        Date.now(),

        String(
          guildId
        ),

        Number(
          missionId
        )
      );


  if (
    !result.changes
  ) {

    return null;
  }


  return getMission(
    guildId,
    missionId
  );
}


/*
==========================================================
        REABRIR CASO RECOMPENSA DÊ ERRO
==========================================================
*/

function reopenMission(
  guildId,
  missionId
) {

  return (

    db.prepare(`
      UPDATE manual_missions

      SET
        status = 'active',
        completed_by = NULL,
        completed_at = NULL,
        expired_at = NULL

      WHERE guild_id = ?
        AND id = ?
        AND status = 'completed'
    `)
      .run(

        String(
          guildId
        ),

        Number(
          missionId
        )
      )
      .changes >
      0
  );
}


/*
==========================================================
                   CANCELAR MISSÃO
==========================================================
*/

function cancelMission(
  guildId,
  missionId,
  cancelledBy
) {

  const result =
    db.prepare(`
      UPDATE manual_missions

      SET
        status = 'cancelled',
        cancelled_by = ?,
        cancelled_at = ?,
        expired_at = NULL

      WHERE guild_id = ?
        AND id = ?
        AND status IN ('active', 'pending')
    `)
      .run(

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
      );


  if (
    !result.changes
  ) {

    return null;
  }


  return getMission(
    guildId,
    missionId
  );
}


/*
==========================================================
               COMPATIBILIDADE COM /PERFIL
==========================================================
*/

function getClaims(
  guildId,
  userId
) {

  return db.prepare(`
    SELECT

      id AS mission_id,

      id,

      guild_id,

      user_id,

      title,

      reward_type,

      reward_amount,

      completed_at AS claimed_at

    FROM manual_missions

    WHERE guild_id = ?
      AND user_id = ?
      AND status = 'completed'

    ORDER BY completed_at DESC
  `)
    .all(

      String(
        guildId
      ),

      String(
        userId
      )
    );
}


/*
==========================================================
                  TOTAL CONCLUÍDAS
==========================================================
*/

function getCompletedCount(
  guildId,
  userId
) {

  const row =
    db.prepare(`
      SELECT
        COUNT(*) AS total

      FROM manual_missions

      WHERE guild_id = ?
        AND user_id = ?
        AND status = 'completed'
    `)
      .get(

        String(
          guildId
        ),

        String(
          userId
        )
      );


  return Number(
    row?.total ||
    0
  );
}


/*
==========================================================
                MISSÕES FILHAS / HARD
==========================================================
*/

function listChildMissions(
  guildId,
  parentMissionId
) {

  return db.prepare(`
    SELECT *

    FROM manual_missions

    WHERE guild_id = ?
      AND parent_mission_id = ?

    ORDER BY assigned_at ASC
  `)
    .all(

      String(
        guildId
      ),

      Number(
        parentMissionId
      )
    );
}


/*
==========================================================
                         EXPORT
==========================================================
*/

module.exports = {

  createMission,

  getMission,

  listUserMissions,

  listAllActiveMissions,

  completeMission,

  reopenMission,

  cancelMission,

  getClaims,

  getCompletedCount,

  expireOverdueMissions,

  listChildMissions
};