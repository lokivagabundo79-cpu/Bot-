require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

/* ==========================================================
                         CONFIG
========================================================== */

const TIME_ZONE = "America/Sao_Paulo";

const dataDir = path.join(
  __dirname,
  "..",
  "..",
  "data"
);

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, {
    recursive: true
  });
}

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, "pontos.db");

const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

/* ==========================================================
                         TABELA
========================================================== */

db.exec(`
  CREATE TABLE IF NOT EXISTS mission_board_daily_claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,

    day_key TEXT NOT NULL,

    template_id TEXT,
    mission_id INTEGER,

    claimed_at INTEGER NOT NULL,

    UNIQUE (
      guild_id,
      user_id,
      day_key
    )
  );

  CREATE INDEX IF NOT EXISTS idx_mission_board_daily_claims_user
  ON mission_board_daily_claims (
    guild_id,
    user_id,
    claimed_at
  );
`);

/* ==========================================================
                    DIA DE SÃO PAULO
========================================================== */

function getSaoPauloDateParts(timestamp = Date.now()) {
  const parts = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }
  ).formatToParts(new Date(timestamp));

  const map = {};

  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day)
  };
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function getDayKey(timestamp = Date.now()) {
  const parts = getSaoPauloDateParts(timestamp);

  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

/* ==========================================================
                    PRÓXIMA LIBERAÇÃO
========================================================== */

function getNextResetAt(timestamp = Date.now()) {
  const current = getSaoPauloDateParts(timestamp);

  /*
  Meio-dia UTC evita qualquer problema de mudança de dia
  enquanto calculamos apenas a próxima data do calendário.
  */
  const calendarDate = new Date(
    Date.UTC(
      current.year,
      current.month - 1,
      current.day,
      12,
      0,
      0
    )
  );

  calendarDate.setUTCDate(
    calendarDate.getUTCDate() + 1
  );

  const year = calendarDate.getUTCFullYear();
  const month = pad(calendarDate.getUTCMonth() + 1);
  const day = pad(calendarDate.getUTCDate());

  /*
  São Paulo atualmente usa UTC-03:00.
  O reset é 00:00 no horário do servidor/RP.
  */
  return Date.parse(
    `${year}-${month}-${day}T00:00:00-03:00`
  );
}

/* ==========================================================
                   CONSULTAR COOLDOWN
========================================================== */

function getTodayClaim(
  guildId,
  userId,
  timestamp = Date.now()
) {
  const dayKey = getDayKey(timestamp);

  return (
    db.prepare(`
      SELECT *

      FROM mission_board_daily_claims

      WHERE guild_id = ?
        AND user_id = ?
        AND day_key = ?

      LIMIT 1
    `).get(
      String(guildId),
      String(userId),
      dayKey
    ) || null
  );
}

function getCooldownStatus(
  guildId,
  userId,
  timestamp = Date.now()
) {
  const claim = getTodayClaim(
    guildId,
    userId,
    timestamp
  );

  const resetAt = getNextResetAt(timestamp);

  return {
    allowed: !claim,
    claim,
    dayKey: getDayKey(timestamp),
    resetAt,
    remainingMs: Math.max(
      0,
      resetAt - timestamp
    )
  };
}

/* ==========================================================
                  RESERVAR O CLAIM

Evita clique duplo/race condition.
A UNIQUE(guild_id, user_id, day_key) garante que só uma
reserva seja criada por dia.
========================================================== */

function reserveClaim({
  guildId,
  userId,
  templateId = null,
  timestamp = Date.now()
}) {
  const dayKey = getDayKey(timestamp);

  const result = db.prepare(`
    INSERT OR IGNORE INTO mission_board_daily_claims (
      guild_id,
      user_id,
      day_key,
      template_id,
      mission_id,
      claimed_at
    )

    VALUES (?, ?, ?, ?, NULL, ?)
  `).run(
    String(guildId),
    String(userId),
    dayKey,
    templateId == null
      ? null
      : String(templateId),
    Number(timestamp)
  );

  if (!result.changes) {
    const status = getCooldownStatus(
      guildId,
      userId,
      timestamp
    );

    return {
      ok: false,
      reason: "daily_cooldown",
      ...status
    };
  }

  const claim = getTodayClaim(
    guildId,
    userId,
    timestamp
  );

  return {
    ok: true,
    claim,
    dayKey,
    resetAt: getNextResetAt(timestamp)
  };
}

/* ==========================================================
                  CONFIRMAR A MISSÃO
========================================================== */

function confirmClaim({
  guildId,
  userId,
  missionId,
  templateId = null,
  timestamp = Date.now()
}) {
  const dayKey = getDayKey(timestamp);

  const result = db.prepare(`
    UPDATE mission_board_daily_claims

    SET
      mission_id = ?,
      template_id = COALESCE(?, template_id)

    WHERE guild_id = ?
      AND user_id = ?
      AND day_key = ?
  `).run(
    Number(missionId),
    templateId == null
      ? null
      : String(templateId),
    String(guildId),
    String(userId),
    dayKey
  );

  return result.changes > 0;
}

/* ==========================================================
                    LIBERAR RESERVA

Usado quando o jogador tentou pegar uma missão,
mas o claim real falhou.
Assim ele não perde o dia por causa de erro do bot.
========================================================== */

function releaseReservation({
  guildId,
  userId,
  timestamp = Date.now()
}) {
  const dayKey = getDayKey(timestamp);

  const result = db.prepare(`
    DELETE FROM mission_board_daily_claims

    WHERE guild_id = ?
      AND user_id = ?
      AND day_key = ?
      AND mission_id IS NULL
  `).run(
    String(guildId),
    String(userId),
    dayKey
  );

  return result.changes > 0;
}

/* ==========================================================
                 CLAIM PROTEGIDO POR COOLDOWN
========================================================== */

function claimWithDailyCooldown({
  guildId,
  userId,
  templateId,
  claimFn
}) {
  if (typeof claimFn !== "function") {
    throw new TypeError(
      "claimFn precisa ser uma função."
    );
  }

  const reserved = reserveClaim({
    guildId,
    userId,
    templateId
  });

  if (!reserved.ok) {
    return reserved;
  }

  let result;

  try {
    result = claimFn();
  } catch (error) {
    releaseReservation({
      guildId,
      userId
    });

    throw error;
  }

  if (!result?.ok) {
    releaseReservation({
      guildId,
      userId
    });

    return result;
  }

  const missionId =
    result?.mission?.id ||
    result?.missionId ||
    null;

  if (missionId) {
    confirmClaim({
      guildId,
      userId,
      missionId,
      templateId
    });
  }

  return {
    ...result,
    cooldown: {
      dayKey: reserved.dayKey,
      resetAt: reserved.resetAt
    }
  };
}

/* ==========================================================
                  LIMPEZA DE REGISTROS
========================================================== */

function cleanupOldClaims(days = 45) {
  const safeDays = Math.max(
    7,
    Math.min(
      365,
      Number(days) || 45
    )
  );

  const cutoff =
    Date.now() -
    safeDays * 24 * 60 * 60 * 1000;

  return db.prepare(`
    DELETE FROM mission_board_daily_claims
    WHERE claimed_at < ?
  `).run(cutoff).changes;
}

/* ==========================================================
                         EXPORTS
========================================================== */

module.exports = {
  TIME_ZONE,

  getDayKey,
  getNextResetAt,

  getTodayClaim,
  getCooldownStatus,

  reserveClaim,
  confirmClaim,
  releaseReservation,

  claimWithDailyCooldown,
  cleanupOldClaims
};
