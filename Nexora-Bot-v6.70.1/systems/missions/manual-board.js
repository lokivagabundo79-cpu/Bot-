require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const missionDb =
  require("./database");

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
                       CONFIGURAÇÕES
========================================================== */

const CATEGORIES = {
  estudante: {
    id:
      "estudante",

    name:
      "Estudante",

    emoji:
      "🎓",

    description:
      "Escola, Grêmio, clubes e vida estudantil."
  },

  crime: {
    id:
      "crime",

    name:
      "Crime",

    emoji:
      "💀",

    description:
      "Submundo, contatos, favores, informações e conflitos de RP."
  },

  popularidade: {
    id:
      "popularidade",

    name:
      "Popularidade",

    emoji:
      "🔥",

    description:
      "Influência, relações, reputação social e Kurogram."
  },

  independente: {
    id:
      "independente",

    name:
      "Independente",

    emoji:
      "🕶️",

    description:
      "Missões pessoais e situações fora das organizações principais."
  }
};

const DIFFICULTIES = {
  easy: {
    id:
      "easy",

    label:
      "🟢 Fácil",

    emoji:
      "🟢"
  },

  medium: {
    id:
      "medium",

    label:
      "🟡 Média",

    emoji:
      "🟡"
  },

  hard: {
    id:
      "hard",

    label:
      "🔴 Difícil",

    emoji:
      "🔴"
  }
};

const REWARD_TYPES =
  new Set([
    "none",
    "escolar",
    "criminal",
    "popularidade"
  ]);

/* ==========================================================
                       MIGRAÇÃO SEGURA
========================================================== */

function tableColumns(
  tableName
) {
  return db.prepare(
    `PRAGMA table_info(${tableName})`
  ).all();
}

function ensureColumn(
  tableName,
  columnName,
  sqlType
) {
  const columns =
    tableColumns(
      tableName
    );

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
    `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${sqlType}`
  );
}

/*
O database principal cria manual_missions.
Essas colunas já existem nas versões mais novas,
mas a proteção abaixo mantém instalações antigas compatíveis.
*/
ensureColumn(
  "manual_missions",
  "difficulty",
  "TEXT"
);

ensureColumn(
  "manual_missions",
  "source",
  "TEXT"
);

ensureColumn(
  "manual_missions",
  "reward_json",
  "TEXT"
);

/* ==========================================================
                  TABELA DO QUADRO MANUAL
========================================================== */

db.exec(`
  CREATE TABLE IF NOT EXISTS mission_board_manual_templates (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    category TEXT NOT NULL,

    title TEXT NOT NULL,

    description TEXT NOT NULL,

    difficulty TEXT NOT NULL DEFAULT 'medium',

    reward_type TEXT NOT NULL DEFAULT 'none',

    reward_amount INTEGER NOT NULL DEFAULT 0,

    deadline_ms INTEGER,

    status TEXT NOT NULL DEFAULT 'active',

    created_by TEXT NOT NULL,

    created_at INTEGER NOT NULL,

    updated_by TEXT,

    updated_at INTEGER NOT NULL,

    removed_by TEXT,

    removed_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_manual_board_guild_category
  ON mission_board_manual_templates (
    guild_id,
    category,
    status,
    id
  );

  CREATE INDEX IF NOT EXISTS idx_manual_board_guild_status
  ON mission_board_manual_templates (
    guild_id,
    status,
    id
  );
`);

ensureColumn(
  "mission_board_manual_templates",
  "reward_json",
  "TEXT"
);

/* ==========================================================
                         HELPERS
========================================================== */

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

function normalizeCategory(
  value
) {
  const category =
    String(
      value ||
      ""
    )
      .trim()
      .toLowerCase();

  return CATEGORIES[
    category
  ]
    ? category
    : null;
}

function normalizeDifficulty(
  value
) {
  const difficulty =
    String(
      value ||
      "medium"
    )
      .trim()
      .toLowerCase();

  return DIFFICULTIES[
    difficulty
  ]
    ? difficulty
    : "medium";
}

function normalizeRewardType(
  value
) {
  const rewardType =
    String(
      value ||
      "none"
    )
      .trim()
      .toLowerCase();

  return REWARD_TYPES.has(
    rewardType
  )
    ? rewardType
    : "none";
}

function normalizeRewardAmount(
  rewardType,
  value
) {
  if (
    rewardType ===
    "none"
  ) {
    return 0;
  }

  return Math.max(
    0,
    Math.min(
      100,
      Number(
        value
      ) ||
      0
    )
  );
}

function normalizeDeadlineMs(
  value
) {
  if (
    value ===
      null ||
    value ===
      undefined ||
    value ===
      ""
  ) {
    return null;
  }

  const number =
    Number(
      value
    );

  if (
    !Number.isFinite(
      number
    ) ||
    number <=
      0
  ) {
    return null;
  }

  return Math.floor(
    number
  );
}

function templateNumericId(
  templateId
) {
  const text =
    String(
      templateId ||
      ""
    )
      .trim();

  const match =
    text.match(
      /^mb-(\d+)$/i
    );

  if (
    match
  ) {
    return Number(
      match[1]
    );
  }

  const number =
    Number(
      text
    );

  return Number.isInteger(
    number
  ) &&
  number >
    0
    ? number
    : null;
}

function hydrateTemplate(
  row
) {
  if (!row) {
    return null;
  }

  return {
    id:
      `mb-${Number(
        row.id
      )}`,

    numericId:
      Number(
        row.id
      ),

    guildId:
      String(
        row.guild_id
      ),

    category:
      String(
        row.category
      ),

    title:
      String(
        row.title
      ),

    description:
      String(
        row.description
      ),

    difficulty:
      normalizeDifficulty(
        row.difficulty
      ),

    rewardType:
      normalizeRewardType(
        row.reward_type
      ),

    rewardAmount:
      Number(
        row.reward_amount ||
        0
      ),

    rewardJson:
      row.reward_json
        ? String(row.reward_json)
        : null,

    deadlineMs:
      row.deadline_ms
        ? Number(
            row.deadline_ms
          )
        : null,

    status:
      String(
        row.status ||
        "active"
      ),

    createdBy:
      row.created_by
        ? String(
            row.created_by
          )
        : null,

    createdAt:
      Number(
        row.created_at ||
        0
      ),

    updatedBy:
      row.updated_by
        ? String(
            row.updated_by
          )
        : null,

    updatedAt:
      Number(
        row.updated_at ||
        0
      ),

    removedBy:
      row.removed_by
        ? String(
            row.removed_by
          )
        : null,

    removedAt:
      row.removed_at
        ? Number(
            row.removed_at
          )
        : null,

    boardSource:
      "manual"
  };
}

/* ==========================================================
                        CATEGORIAS
========================================================== */

function getCategory(
  categoryId
) {
  return (
    CATEGORIES[
      normalizeCategory(
        categoryId
      )
    ] ||
    null
  );
}

function difficultyText(
  difficulty
) {
  return (
    DIFFICULTIES[
      normalizeDifficulty(
        difficulty
      )
    ]?.label ||
    "🟡 Média"
  );
}

/* ==========================================================
                         CONSULTAS
========================================================== */

function getMissionTemplate(
  guildId,
  templateId,
  {
    includeRemoved =
      false
  } = {}
) {
  const id =
    templateNumericId(
      templateId
    );

  if (!id) {
    return null;
  }

  const row =
    includeRemoved
      ? db.prepare(`
          SELECT *

          FROM mission_board_manual_templates

          WHERE guild_id = ?
            AND id = ?

          LIMIT 1
        `).get(
          String(
            guildId
          ),
          id
        )
      : db.prepare(`
          SELECT *

          FROM mission_board_manual_templates

          WHERE guild_id = ?
            AND id = ?
            AND status = 'active'

          LIMIT 1
        `).get(
          String(
            guildId
          ),
          id
        );

  return hydrateTemplate(
    row
  );
}

function listMissions(
  guildId,
  categoryId
) {
  const category =
    normalizeCategory(
      categoryId
    );

  if (!category) {
    return [];
  }

  return db.prepare(`
    SELECT *

    FROM mission_board_manual_templates

    WHERE guild_id = ?
      AND category = ?
      AND status = 'active'

    ORDER BY
      id DESC
  `)
    .all(
      String(
        guildId
      ),
      category
    )
    .map(
      hydrateTemplate
    );
}

function listAllMissions(
  guildId,
  {
    includeRemoved =
      false,
    limit =
      100
  } = {}
) {
  const safeLimit =
    Math.max(
      1,
      Math.min(
        200,
        Number(
          limit
        ) ||
        100
      )
    );

  const rows =
    includeRemoved
      ? db.prepare(`
          SELECT *

          FROM mission_board_manual_templates

          WHERE guild_id = ?

          ORDER BY
            id DESC

          LIMIT ?
        `).all(
          String(
            guildId
          ),
          safeLimit
        )
      : db.prepare(`
          SELECT *

          FROM mission_board_manual_templates

          WHERE guild_id = ?
            AND status = 'active'

          ORDER BY
            id DESC

          LIMIT ?
        `).all(
          String(
            guildId
          ),
          safeLimit
        );

  return rows.map(
    hydrateTemplate
  );
}

/* ==========================================================
                      ADICIONAR AO QUADRO
========================================================== */

function createMissionTemplate({
  guildId,
  category,
  title,
  description,
  difficulty =
    "medium",
  rewardType =
    "none",
  rewardAmount =
    0,
  deadlineMs =
    null,
  createdBy
}) {
  const normalizedCategory =
    normalizeCategory(
      category
    );

  if (
    !normalizedCategory
  ) {
    throw new Error(
      "Categoria inválida."
    );
  }

  const cleanTitle =
    cleanText(
      title,
      100
    );

  const cleanDescription =
    cleanText(
      description,
      3000
    );

  if (
    !cleanTitle ||
    !cleanDescription
  ) {
    throw new Error(
      "Título e descrição são obrigatórios."
    );
  }

  const normalizedDifficulty =
    normalizeDifficulty(
      difficulty
    );

  const normalizedRewardType =
    normalizeRewardType(
      rewardType
    );

  const normalizedRewardAmount =
    normalizeRewardAmount(
      normalizedRewardType,
      rewardAmount
    );

  if (
    normalizedRewardType !==
      "none" &&
    normalizedRewardAmount <=
      0
  ) {
    throw new Error(
      "Informe uma quantidade de recompensa maior que zero."
    );
  }

  if (
    !guildId ||
    !createdBy
  ) {
    throw new Error(
      "Guild e Staff responsável são obrigatórios."
    );
  }

  const now =
    Date.now();

  const result =
    db.prepare(`
      INSERT INTO mission_board_manual_templates (

        guild_id,
        category,
        title,
        description,
        difficulty,
        reward_type,
        reward_amount,
        deadline_ms,
        status,
        created_by,
        created_at,
        updated_by,
        updated_at
      )

      VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?
      )
    `).run(
      String(
        guildId
      ),
      normalizedCategory,
      cleanTitle,
      cleanDescription,
      normalizedDifficulty,
      normalizedRewardType,
      normalizedRewardAmount,
      normalizeDeadlineMs(
        deadlineMs
      ),
      String(
        createdBy
      ),
      now,
      String(
        createdBy
      ),
      now
    );

  return getMissionTemplate(
    guildId,
    `mb-${result.lastInsertRowid}`
  );
}

/* ==========================================================
                         EDITAR
========================================================== */

function updateMissionTemplate({
  guildId,
  templateId,
  category,
  title,
  description,
  difficulty,
  rewardType,
  rewardAmount,
  deadlineMs,
  updatedBy
}) {
  const current =
    getMissionTemplate(
      guildId,
      templateId
    );

  if (!current) {
    return {
      ok:
        false,

      reason:
        "not_found"
    };
  }

  const finalCategory =
    category ===
      undefined ||
    category ===
      null
      ? current.category
      : normalizeCategory(
          category
        );

  if (
    !finalCategory
  ) {
    return {
      ok:
        false,

      reason:
        "invalid_category"
    };
  }

  const finalTitle =
    title ===
      undefined ||
    title ===
      null
      ? current.title
      : cleanText(
          title,
          100
        );

  const finalDescription =
    description ===
      undefined ||
    description ===
      null
      ? current.description
      : cleanText(
          description,
          3000
        );

  if (
    !finalTitle ||
    !finalDescription
  ) {
    return {
      ok:
        false,

      reason:
        "invalid_text"
    };
  }

  const finalDifficulty =
    difficulty ===
      undefined ||
    difficulty ===
      null
      ? current.difficulty
      : normalizeDifficulty(
          difficulty
        );

  const finalRewardType =
    rewardType ===
      undefined ||
    rewardType ===
      null
      ? current.rewardType
      : normalizeRewardType(
          rewardType
        );

  const finalRewardAmount =
    rewardAmount ===
      undefined ||
    rewardAmount ===
      null
      ? (
          finalRewardType ===
            "none"
            ? 0
            : current.rewardAmount
        )
      : normalizeRewardAmount(
          finalRewardType,
          rewardAmount
        );

  if (
    finalRewardType !==
      "none" &&
    finalRewardAmount <=
      0
  ) {
    return {
      ok:
        false,

      reason:
        "invalid_reward"
    };
  }

  const finalDeadlineMs =
    deadlineMs ===
      undefined
      ? current.deadlineMs
      : normalizeDeadlineMs(
          deadlineMs
        );

  db.prepare(`
    UPDATE mission_board_manual_templates

    SET
      category = ?,
      title = ?,
      description = ?,
      difficulty = ?,
      reward_type = ?,
      reward_amount = ?,
      deadline_ms = ?,
      updated_by = ?,
      updated_at = ?

    WHERE guild_id = ?
      AND id = ?
      AND status = 'active'
  `).run(
    finalCategory,
    finalTitle,
    finalDescription,
    finalDifficulty,
    finalRewardType,
    finalRewardAmount,
    finalDeadlineMs,
    updatedBy
      ? String(
          updatedBy
        )
      : null,
    Date.now(),
    String(
      guildId
    ),
    current.numericId
  );

  return {
    ok:
      true,

    mission:
      getMissionTemplate(
        guildId,
        current.id
      )
  };
}

/* ==========================================================
                         REMOVER
========================================================== */

function removeMissionTemplate({
  guildId,
  templateId,
  removedBy
}) {
  const current =
    getMissionTemplate(
      guildId,
      templateId
    );

  if (!current) {
    return {
      ok:
        false,

      reason:
        "not_found"
    };
  }

  const now =
    Date.now();

  const result =
    db.prepare(`
      UPDATE mission_board_manual_templates

      SET
        status = 'removed',
        removed_by = ?,
        removed_at = ?,
        updated_by = ?,
        updated_at = ?

      WHERE guild_id = ?
        AND id = ?
        AND status = 'active'
    `).run(
      removedBy
        ? String(
            removedBy
          )
        : null,
      now,
      removedBy
        ? String(
            removedBy
          )
        : null,
      now,
      String(
        guildId
      ),
      current.numericId
    );

  return {
    ok:
      result.changes >
      0,

    mission:
      hydrateTemplate(
        db.prepare(`
          SELECT *

          FROM mission_board_manual_templates

          WHERE guild_id = ?
            AND id = ?

          LIMIT 1
        `).get(
          String(
            guildId
          ),
          current.numericId
        )
      )
  };
}

/* ==========================================================
                      PEGAR MISSÃO
========================================================== */

function claimMission({
  guildId,
  userId,
  templateId
}) {
  const template =
    getMissionTemplate(
      guildId,
      templateId
    );

  if (!template) {
    return {
      ok:
        false,

      reason:
        "not_found"
    };
  }

  const source =
    `manual-board:${template.numericId}`;

  /*
  Impede a mesma pessoa de pegar a mesma missão
  duas vezes enquanto ela ainda está em andamento.
  */
  const existing =
    db.prepare(`
      SELECT
        id,
        status

      FROM manual_missions

      WHERE guild_id = ?
        AND user_id = ?
        AND source = ?
        AND status IN (
          'pending',
          'active',
          'review'
        )

      ORDER BY
        id DESC

      LIMIT 1
    `).get(
      String(
        guildId
      ),
      String(
        userId
      ),
      source
    );

  if (
    existing
  ) {
    return {
      ok:
        false,

      reason:
        "already_active",

      mission:
        missionDb.getMission(
          guildId,
          existing.id
        )
    };
  }

  const dueAt =
    template.deadlineMs
      ? Date.now() +
        Number(
          template.deadlineMs
        )
      : null;

  const mission =
    missionDb.createMission({
      guildId:
        String(
          guildId
        ),

      userId:
        String(
          userId
        ),

      title:
        template.title,

      description:
        template.description,

      rewardType:
        template.rewardType,

      rewardAmount:
        template.rewardAmount,

      /*
      A Staff que colocou a missão no quadro
      fica registrada como responsável.
      */
      assignedBy:
        template.createdBy,

      dueAt
    });

  /*
  O database principal não recebe difficulty/source
  pelo createMission, então atualizamos as duas
  colunas logo após criar.
  */
  db.prepare(`
    UPDATE manual_missions

    SET
      difficulty = ?,
      source = ?,
      reward_json = ?

    WHERE guild_id = ?
      AND id = ?
  `).run(
    template.difficulty,
    source,
    template.rewardJson || null,
    String(
      guildId
    ),
    Number(
      mission.id
    )
  );

  return {
    ok:
      true,

    mission:
      missionDb.getMission(
        guildId,
        mission.id
      ),

    template
  };
}

/* ==========================================================
                    LIMPAR QUADRO INTEIRO
========================================================== */

function clearMissionBoard({
  guildId,
  removedBy
}) {
  const now =
    Date.now();

  const result =
    db.prepare(`
      UPDATE mission_board_manual_templates

      SET
        status = 'removed',
        removed_by = ?,
        removed_at = ?,
        updated_by = ?,
        updated_at = ?

      WHERE guild_id = ?
        AND status = 'active'
    `).run(
      removedBy
        ? String(
            removedBy
          )
        : null,

      now,

      removedBy
        ? String(
            removedBy
          )
        : null,

      now,

      String(
        guildId
      )
    );

  return {
    ok:
      true,

    removed:
      Number(
        result.changes
      ) ||
      0
  };
}

/* ==========================================================
                         EXPORTS
========================================================== */

module.exports = {
  CATEGORIES,
  DIFFICULTIES,

  getCategory,
  difficultyText,

  getMissionTemplate,
  listMissions,
  listAllMissions,

  createMissionTemplate,
  updateMissionTemplate,
  removeMissionTemplate,
  clearMissionBoard,

  claimMission
};
