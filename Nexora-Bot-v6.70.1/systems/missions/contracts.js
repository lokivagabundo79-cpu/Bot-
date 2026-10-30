require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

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
  CREATE TABLE IF NOT EXISTS player_mission_contracts (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    requester_id TEXT NOT NULL,

    target_user_id TEXT NOT NULL,

    title TEXT NOT NULL,

    description TEXT NOT NULL,

    payment_text TEXT,

    anonymous INTEGER NOT NULL DEFAULT 0,

    due_at INTEGER,

    status TEXT NOT NULL DEFAULT 'pending_staff',

    created_at INTEGER NOT NULL,

    reviewed_by TEXT,

    reviewed_at INTEGER,

    rejection_reason TEXT,

    mission_id INTEGER,

    review_channel_id TEXT,

    review_message_id TEXT,

    target_responded_at INTEGER,

    completed_at INTEGER
  );


  CREATE INDEX IF NOT EXISTS idx_player_mission_contracts_pending

  ON player_mission_contracts (
    guild_id,
    status,
    created_at
  );


  CREATE INDEX IF NOT EXISTS idx_player_mission_contracts_requester

  ON player_mission_contracts (
    guild_id,
    requester_id,
    created_at
  );


  CREATE INDEX IF NOT EXISTS idx_player_mission_contracts_target

  ON player_mission_contracts (
    guild_id,
    target_user_id,
    created_at
  );


  CREATE INDEX IF NOT EXISTS idx_player_mission_contracts_mission

  ON player_mission_contracts (
    guild_id,
    mission_id
  );
`);

// Migração para bancos que já existiam antes da opção anônima.
const contractColumns = db
  .prepare("PRAGMA table_info(player_mission_contracts)")
  .all()
  .map(column => column.name);

if (!contractColumns.includes("anonymous")) {
  db.exec(`
    ALTER TABLE player_mission_contracts
    ADD COLUMN anonymous INTEGER NOT NULL DEFAULT 0
  `);
}

/* ==========================================================
                      HELPERS
========================================================== */

function cleanText(
  value,
  max = 1500
) {
  const text =
    String(
      value || ""
    ).trim();

  return text.slice(
    0,
    max
  );
}

function normalizeDueAt(
  value
) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return null;
  }

  const number =
    Number(
      value
    );

  if (
    !Number.isFinite(number) ||
    number <= 0
  ) {
    return null;
  }

  return Math.trunc(
    number
  );
}

/* ==========================================================
                      PEGAR CONTRATO
========================================================== */

function getContract(
  guildId,
  contractId
) {
  return (
    db.prepare(`
      SELECT *

      FROM player_mission_contracts

      WHERE guild_id = ?
        AND id = ?

      LIMIT 1
    `)
      .get(
        String(
          guildId
        ),
        Number(
          contractId
        )
      ) ||
    null
  );
}

function getContractByMission(
  guildId,
  missionId
) {
  return (
    db.prepare(`
      SELECT *

      FROM player_mission_contracts

      WHERE guild_id = ?
        AND mission_id = ?

      ORDER BY id DESC

      LIMIT 1
    `)
      .get(
        String(
          guildId
        ),
        Number(
          missionId
        )
      ) ||
    null
  );
}

function getContractIdFromSource(
  source
) {
  const match =
    String(
      source || ""
    ).match(
      /^player_contract:(\d+)$/i
    );

  if (!match) {
    return null;
  }

  return Number(
    match[1]
  );
}

function isContractMission(
  mission
) {
  return Boolean(
    mission &&
    getContractIdFromSource(
      mission.source
    )
  );
}

/* ==========================================================
                   CRIAR PROPOSTA
========================================================== */

function createContract({
  guildId,
  requesterId,
  targetUserId,
  title,
  description,
  paymentText = null,
  anonymous = false,
  dueAt = null
}) {
  const cleanTitle =
    cleanText(
      title,
      100
    );

  const cleanDescription =
    cleanText(
      description,
      1500
    );

  const cleanPayment =
    cleanText(
      paymentText,
      500
    ) || null;

  if (
    !guildId ||
    !requesterId ||
    !targetUserId
  ) {
    throw new Error(
      "Dados obrigatórios do contrato ausentes."
    );
  }

  if (
    !cleanTitle ||
    !cleanDescription
  ) {
    throw new Error(
      "Título e descrição são obrigatórios."
    );
  }

  const result =
    db.prepare(`
      INSERT INTO player_mission_contracts (

        guild_id,

        requester_id,

        target_user_id,

        title,

        description,

        payment_text,

        anonymous,

        due_at,

        status,

        created_at
      )

      VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, 'pending_staff', ?
      )
    `)
      .run(
        String(
          guildId
        ),

        String(
          requesterId
        ),

        String(
          targetUserId
        ),

        cleanTitle,

        cleanDescription,

        cleanPayment,

        anonymous ? 1 : 0,

        normalizeDueAt(
          dueAt
        ),

        Date.now()
      );

  return getContract(
    guildId,
    result.lastInsertRowid
  );
}

/* ==========================================================
                 MENSAGEM DA STAFF
========================================================== */

function attachReviewMessage(
  guildId,
  contractId,
  channelId,
  messageId
) {
  const result =
    db.prepare(`
      UPDATE player_mission_contracts

      SET
        review_channel_id = ?,
        review_message_id = ?

      WHERE guild_id = ?
        AND id = ?
    `)
      .run(
        String(
          channelId
        ),

        String(
          messageId
        ),

        String(
          guildId
        ),

        Number(
          contractId
        )
      );

  return (
    result.changes >
    0
  );
}

/* ==========================================================
                   APROVAR PELA STAFF
========================================================== */

function approveByStaff(
  guildId,
  contractId,
  staffId,
  missionId
) {
  const now =
    Date.now();

  const result =
    db.prepare(`
      UPDATE player_mission_contracts

      SET
        status = 'approved_sent',

        reviewed_by = ?,

        reviewed_at = ?,

        rejection_reason = NULL,

        mission_id = ?

      WHERE guild_id = ?
        AND id = ?
        AND status = 'pending_staff'
    `)
      .run(
        String(
          staffId
        ),

        now,

        Number(
          missionId
        ),

        String(
          guildId
        ),

        Number(
          contractId
        )
      );

  if (
    !result.changes
  ) {
    return {
      ok: false,

      reason:
        "not_pending",

      contract:
        getContract(
          guildId,
          contractId
        )
    };
  }

  return {
    ok: true,

    contract:
      getContract(
        guildId,
        contractId
      )
  };
}

/* ==========================================================
                   REPROVAR PELA STAFF
========================================================== */

function rejectByStaff(
  guildId,
  contractId,
  staffId,
  reason
) {
  const cleanReason =
    cleanText(
      reason,
      1000
    );

  const result =
    db.prepare(`
      UPDATE player_mission_contracts

      SET
        status = 'rejected_staff',

        reviewed_by = ?,

        reviewed_at = ?,

        rejection_reason = ?

      WHERE guild_id = ?
        AND id = ?
        AND status = 'pending_staff'
    `)
      .run(
        String(
          staffId
        ),

        Date.now(),

        cleanReason ||
          "Sem motivo informado.",

        String(
          guildId
        ),

        Number(
          contractId
        )
      );

  if (
    !result.changes
  ) {
    return {
      ok: false,

      reason:
        "not_pending",

      contract:
        getContract(
          guildId,
          contractId
        )
    };
  }

  return {
    ok: true,

    contract:
      getContract(
        guildId,
        contractId
      )
  };
}

/* ==========================================================
                    FALHA NA ENTREGA
========================================================== */

function markDeliveryFailed(
  guildId,
  contractId
) {
  const result =
    db.prepare(`
      UPDATE player_mission_contracts

      SET
        status = 'delivery_failed'

      WHERE guild_id = ?
        AND id = ?
        AND status = 'approved_sent'
    `)
      .run(
        String(
          guildId
        ),

        Number(
          contractId
        )
      );

  return (
    result.changes >
    0
  );
}

/* ==========================================================
                 JOGADOR ACEITOU
========================================================== */

function markTargetAccepted(
  guildId,
  missionId,
  targetUserId
) {
  const result =
    db.prepare(`
      UPDATE player_mission_contracts

      SET
        status = 'accepted',

        target_responded_at = ?

      WHERE guild_id = ?
        AND mission_id = ?
        AND target_user_id = ?
        AND status = 'approved_sent'
    `)
      .run(
        Date.now(),

        String(
          guildId
        ),

        Number(
          missionId
        ),

        String(
          targetUserId
        )
      );

  return (
    result.changes >
    0
  );
}

/* ==========================================================
                 JOGADOR RECUSOU
========================================================== */

function declineMissionByTarget({
  guildId,
  missionId,
  targetUserId
}) {
  const contract =
    getContractByMission(
      guildId,
      missionId
    );

  if (
    !contract
  ) {
    return {
      ok: false,

      reason:
        "contract_not_found"
    };
  }

  if (
    String(
      contract.target_user_id
    ) !==
    String(
      targetUserId
    )
  ) {
    return {
      ok: false,

      reason:
        "not_target",

      contract
    };
  }

  const transaction =
    db.transaction(
      () => {
        const missionUpdate =
          db.prepare(`
            UPDATE manual_missions

            SET
              status = 'declined',

              declined_at = ?

            WHERE guild_id = ?
              AND id = ?
              AND user_id = ?
              AND status = 'pending'
          `)
            .run(
              Date.now(),

              String(
                guildId
              ),

              Number(
                missionId
              ),

              String(
                targetUserId
              )
            );

        if (
          !missionUpdate.changes
        ) {
          return false;
        }

        db.prepare(`
          UPDATE player_mission_contracts

          SET
            status = 'target_declined',

            target_responded_at = ?

          WHERE guild_id = ?
            AND id = ?
        `)
          .run(
            Date.now(),

            String(
              guildId
            ),

            Number(
              contract.id
            )
          );

        return true;
      }
    );

  const ok =
    transaction();

  return {
    ok,

    reason:
      ok
        ? null
        : "mission_not_pending",

    contract:
      getContract(
        guildId,
        contract.id
      )
  };
}

/* ==========================================================
                    CONTRATO CONCLUÍDO
========================================================== */

function markCompletedByMission(
  guildId,
  missionId
) {
  const result =
    db.prepare(`
      UPDATE player_mission_contracts

      SET
        status = 'completed',

        completed_at = ?

      WHERE guild_id = ?
        AND mission_id = ?
        AND status IN (
          'approved_sent',
          'accepted'
        )
    `)
      .run(
        Date.now(),

        String(
          guildId
        ),

        Number(
          missionId
        )
      );

  return (
    result.changes >
    0
  );
}

/* ==========================================================
                    CONTRATO CANCELADO
========================================================== */

function markCancelledByMission(
  guildId,
  missionId
) {
  const result =
    db.prepare(`
      UPDATE player_mission_contracts

      SET
        status = 'cancelled'

      WHERE guild_id = ?
        AND mission_id = ?
        AND status IN (
          'approved_sent',
          'accepted'
        )
    `)
      .run(
        String(
          guildId
        ),

        Number(
          missionId
        )
      );

  return (
    result.changes >
    0
  );
}

/* ==========================================================
                         EXPORT
========================================================== */

module.exports = {
  createContract,
  getContract,
  getContractByMission,
  getContractIdFromSource,
  isContractMission,
  attachReviewMessage,
  approveByStaff,
  rejectByStaff,
  markDeliveryFailed,
  markTargetAccepted,
  declineMissionByTarget,
  markCompletedByMission,
  markCancelledByMission
};