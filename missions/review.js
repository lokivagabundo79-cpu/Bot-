require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const missionDb = require("./database");


/*
==========================================================
                  BANCO DE DADOS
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
              PEDIDOS DE CONCLUSÃO
==========================================================
*/

db.exec(`
  CREATE TABLE IF NOT EXISTS mission_completion_requests (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,

    mission_id INTEGER NOT NULL,

    user_id TEXT NOT NULL,

    submission_text TEXT,

    status TEXT NOT NULL DEFAULT 'pending',

    requested_at INTEGER NOT NULL,

    reviewed_by TEXT,

    reviewed_at INTEGER,

    review_note TEXT
  );


  CREATE INDEX IF NOT EXISTS idx_mission_reviews_pending

  ON mission_completion_requests (
    guild_id,
    status,
    requested_at
  );


  CREATE INDEX IF NOT EXISTS idx_mission_reviews_mission

  ON mission_completion_requests (
    guild_id,
    mission_id,
    requested_at
  );


  CREATE INDEX IF NOT EXISTS idx_mission_reviews_user

  ON mission_completion_requests (
    guild_id,
    user_id,
    requested_at
  );
`);


/*
==========================================================
                    LIMPAR TEXTO
==========================================================
*/

function cleanText(
  value,
  max =
    1500
) {

  return String(
    value ||
    ""
  )
    .trim()
    .slice(
      0,
      max
    );
}


/*
==========================================================
               PEGAR PEDIDO PELO ID
==========================================================
*/

function getRequest(
  guildId,
  requestId
) {

  return db.prepare(`
    SELECT *

    FROM mission_completion_requests

    WHERE guild_id = ?
      AND id = ?
  `)
    .get(

      String(
        guildId
      ),

      Number(
        requestId
      )
    );
}


/*
==========================================================
              PEDIDO PENDENTE DA MISSÃO
==========================================================
*/

function getPendingRequest(
  guildId,
  missionId
) {

  return db.prepare(`
    SELECT *

    FROM mission_completion_requests

    WHERE guild_id = ?
      AND mission_id = ?
      AND status = 'pending'

    ORDER BY requested_at DESC

    LIMIT 1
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
             ÚLTIMO PEDIDO DA MISSÃO
==========================================================
*/

function getLatestRequest(
  guildId,
  missionId
) {

  return db.prepare(`
    SELECT *

    FROM mission_completion_requests

    WHERE guild_id = ?
      AND mission_id = ?

    ORDER BY requested_at DESC

    LIMIT 1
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
                   PEDIR CONCLUSÃO
==========================================================
*/

function requestCompletion({

  guildId,

  missionId,

  userId,

  submissionText =
    null

}) {

  const transaction =
    db.transaction(
      () => {


        /*
        --------------------------------------------------
                  ATUALIZAR EXPIRAÇÕES
        --------------------------------------------------
        */

        if (
          typeof missionDb.expireOverdueMissions ===
          "function"
        ) {

          missionDb.expireOverdueMissions(
            guildId
          );
        }


        /*
        --------------------------------------------------
                     PEGAR MISSÃO
        --------------------------------------------------
        */

        const mission =
          missionDb.getMission(
            guildId,
            missionId
          );


        if (
          !mission
        ) {

          return {

            ok:
              false,

            reason:
              "not_found"
          };
        }


        /*
        --------------------------------------------------
                      DONO DA MISSÃO
        --------------------------------------------------
        */

        if (
          String(
            mission.user_id
          ) !==
          String(
            userId
          )
        ) {

          return {

            ok:
              false,

            reason:
              "not_owner",

            mission
          };
        }


        /*
        --------------------------------------------------
                       EXPIRADA
        --------------------------------------------------
        */

        if (
          mission.status ===
          "expired"
        ) {

          return {

            ok:
              false,

            reason:
              "expired",

            mission
          };
        }


        /*
        --------------------------------------------------
                    JÁ ESTÁ EM ANÁLISE
        --------------------------------------------------
        */

        if (
          mission.status ===
          "review"
        ) {

          const request =
            getPendingRequest(
              guildId,
              missionId
            );


          return {

            ok:
              false,

            reason:
              "already_pending",

            mission,

            request
          };
        }


        /*
        --------------------------------------------------
                   PRECISA ESTAR ATIVA
        --------------------------------------------------
        */

        if (
          mission.status !==
          "active"
        ) {

          return {

            ok:
              false,

            reason:
              "not_active",

            mission
          };
        }


        /*
        --------------------------------------------------
                GARANTIA CONTRA DUPLICAÇÃO
        --------------------------------------------------
        */

        const existing =
          getPendingRequest(
            guildId,
            missionId
          );


        if (
          existing
        ) {

          /*
          Corrige status caso tenha ocorrido
          alguma inconsistência anteriormente.
          */

          db.prepare(`
            UPDATE manual_missions

            SET status = 'review'

            WHERE guild_id = ?
              AND id = ?
              AND status = 'active'
          `)
            .run(

              String(
                guildId
              ),

              Number(
                missionId
              )
            );


          return {

            ok:
              false,

            reason:
              "already_pending",

            mission:
              missionDb.getMission(
                guildId,
                missionId
              ),

            request:
              existing
          };
        }


        /*
        --------------------------------------------------
                     CRIAR PEDIDO
        --------------------------------------------------
        */

        const now =
          Date.now();


        const text =
          cleanText(
            submissionText,
            1500
          );


        const result =
          db.prepare(`
            INSERT INTO mission_completion_requests (

              guild_id,

              mission_id,

              user_id,

              submission_text,

              status,

              requested_at
            )

            VALUES (
              ?, ?, ?, ?, 'pending', ?
            )
          `)
            .run(

              String(
                guildId
              ),

              Number(
                missionId
              ),

              String(
                userId
              ),

              text ||
              null,

              now
            );


        /*
        --------------------------------------------------
                 MUDAR MISSÃO PARA ANÁLISE
        --------------------------------------------------
        */

        const updated =
          db.prepare(`
            UPDATE manual_missions

            SET status = 'review'

            WHERE guild_id = ?
              AND id = ?
              AND user_id = ?
              AND status = 'active'
          `)
            .run(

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


        /*
        --------------------------------------------------
                  SEGURANÇA DA TRANSAÇÃO
        --------------------------------------------------
        */

        if (
          !updated.changes
        ) {

          throw new Error(
            "A missão mudou de status durante o pedido de conclusão."
          );
        }


        return {

          ok:
            true,

          request:
            getRequest(
              guildId,
              result.lastInsertRowid
            ),

          mission:
            missionDb.getMission(
              guildId,
              missionId
            )
        };
      }
    );


  return transaction();
}


/*
==========================================================
              LISTAR PEDIDOS PENDENTES
==========================================================
*/

function listPendingRequests(
  guildId,
  limit =
    30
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
    SELECT

      r.*,

      m.title AS mission_title,

      m.description AS mission_description,

      m.reward_type,

      m.reward_amount,

      m.difficulty,

      m.due_at,

      m.assigned_by,

      m.assigned_at,

      m.source

    FROM mission_completion_requests r

    LEFT JOIN manual_missions m
      ON m.guild_id = r.guild_id
     AND m.id = r.mission_id

    WHERE r.guild_id = ?
      AND r.status = 'pending'

    ORDER BY r.requested_at ASC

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
                CONTAR PENDENTES
==========================================================
*/

function getPendingCount(
  guildId
) {

  const row =
    db.prepare(`
      SELECT
        COUNT(*) AS total

      FROM mission_completion_requests

      WHERE guild_id = ?
        AND status = 'pending'
    `)
      .get(
        String(
          guildId
        )
      );


  return Number(
    row?.total ||
    0
  );
}


/*
==========================================================
                   APROVAR PEDIDO
==========================================================
*/

function approveRequest(
  guildId,
  missionId,
  staffId
) {

  const transaction =
    db.transaction(
      () => {


        /*
        --------------------------------------------------
                  PEGAR PEDIDO PENDENTE
        --------------------------------------------------
        */

        const request =
          getPendingRequest(
            guildId,
            missionId
          );


        if (
          !request
        ) {

          return {

            ok:
              false,

            reason:
              "request_not_found"
          };
        }


        /*
        --------------------------------------------------
                       PEGAR MISSÃO
        --------------------------------------------------
        */

        const mission =
          missionDb.getMission(
            guildId,
            missionId
          );


        if (
          !mission
        ) {

          return {

            ok:
              false,

            reason:
              "mission_not_found",

            request
          };
        }


        /*
        --------------------------------------------------
                  PRECISA ESTAR EM ANÁLISE
        --------------------------------------------------
        */

        if (
          mission.status !==
          "review"
        ) {

          return {

            ok:
              false,

            reason:
              "invalid_status",

            mission,

            request
          };
        }


        const now =
          Date.now();


        /*
        --------------------------------------------------
                      CONCLUIR MISSÃO
        --------------------------------------------------
        */

        const completed =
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
              AND status = 'review'
          `)
            .run(

              String(
                staffId
              ),

              now,

              String(
                guildId
              ),

              Number(
                missionId
              )
            );


        if (
          !completed.changes
        ) {

          return {

            ok:
              false,

            reason:
              "mission_update_failed",

            mission,

            request
          };
        }


        /*
        --------------------------------------------------
                       APROVAR PEDIDO
        --------------------------------------------------
        */

        const approved =
          db.prepare(`
            UPDATE mission_completion_requests

            SET
              status = 'approved',
              reviewed_by = ?,
              reviewed_at = ?,
              review_note = NULL

            WHERE guild_id = ?
              AND id = ?
              AND status = 'pending'
          `)
            .run(

              String(
                staffId
              ),

              now,

              String(
                guildId
              ),

              Number(
                request.id
              )
            );


        if (
          !approved.changes
        ) {

          throw new Error(
            "Não foi possível registrar a aprovação do pedido."
          );
        }


        return {

          ok:
            true,

          request:
            getRequest(
              guildId,
              request.id
            ),

          mission:
            missionDb.getMission(
              guildId,
              missionId
            )
        };
      }
    );


  return transaction();
}


/*
==========================================================
                    REPROVAR PEDIDO
==========================================================
*/

function rejectRequest(
  guildId,
  missionId,
  staffId,
  note =
    null
) {

  const transaction =
    db.transaction(
      () => {


        const request =
          getPendingRequest(
            guildId,
            missionId
          );


        if (
          !request
        ) {

          return {

            ok:
              false,

            reason:
              "request_not_found"
          };
        }


        const mission =
          missionDb.getMission(
            guildId,
            missionId
          );


        if (
          !mission
        ) {

          return {

            ok:
              false,

            reason:
              "mission_not_found",

            request
          };
        }


        if (
          mission.status !==
          "review"
        ) {

          return {

            ok:
              false,

            reason:
              "invalid_status",

            mission,

            request
          };
        }


        const now =
          Date.now();


        const reviewNote =
          cleanText(
            note,
            1000
          );


        /*
        --------------------------------------------------
                   PEDIDO REPROVADO
        --------------------------------------------------
        */

        const rejected =
          db.prepare(`
            UPDATE mission_completion_requests

            SET
              status = 'rejected',
              reviewed_by = ?,
              reviewed_at = ?,
              review_note = ?

            WHERE guild_id = ?
              AND id = ?
              AND status = 'pending'
          `)
            .run(

              String(
                staffId
              ),

              now,

              reviewNote ||
              null,

              String(
                guildId
              ),

              Number(
                request.id
              )
            );


        if (
          !rejected.changes
        ) {

          return {

            ok:
              false,

            reason:
              "request_update_failed",

            mission,

            request
          };
        }


        /*
        --------------------------------------------------
                  MISSÃO VOLTA PARA ATIVA
        --------------------------------------------------
        */

        const reopened =
          db.prepare(`
            UPDATE manual_missions

            SET status = 'active'

            WHERE guild_id = ?
              AND id = ?
              AND status = 'review'
          `)
            .run(

              String(
                guildId
              ),

              Number(
                missionId
              )
            );


        if (
          !reopened.changes
        ) {

          throw new Error(
            "Não foi possível devolver a missão para o status ativo."
          );
        }


        return {

          ok:
            true,

          request:
            getRequest(
              guildId,
              request.id
            ),

          mission:
            missionDb.getMission(
              guildId,
              missionId
            )
        };
      }
    );


  return transaction();
}


/*
==========================================================
        DESFAZER APROVAÇÃO SE RECOMPENSA FALHAR
==========================================================

Muito importante.

Fluxo:

Staff aprova
↓
missão vira completed
↓
bot tenta entregar pontos

Se os pontos falharem:

completed
↓
volta para review

approved
↓
volta para pending

Assim ninguém perde a recompensa.
==========================================================
*/

function rollbackApproval(
  guildId,
  missionId
) {

  const transaction =
    db.transaction(
      () => {


        /*
        --------------------------------------------------
              ÚLTIMA APROVAÇÃO DA MISSÃO
        --------------------------------------------------
        */

        const request =
          db.prepare(`
            SELECT *

            FROM mission_completion_requests

            WHERE guild_id = ?
              AND mission_id = ?
              AND status = 'approved'

            ORDER BY reviewed_at DESC

            LIMIT 1
          `)
            .get(

              String(
                guildId
              ),

              Number(
                missionId
              )
            );


        if (
          !request
        ) {

          return false;
        }


        /*
        --------------------------------------------------
                   REABRIR PARA ANÁLISE
        --------------------------------------------------
        */

        const missionResult =
          db.prepare(`
            UPDATE manual_missions

            SET
              status = 'review',
              completed_by = NULL,
              completed_at = NULL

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
            );


        if (
          !missionResult.changes
        ) {

          return false;
        }


        /*
        --------------------------------------------------
                    PEDIDO VOLTA PENDENTE
        --------------------------------------------------
        */

        const requestResult =
          db.prepare(`
            UPDATE mission_completion_requests

            SET
              status = 'pending',
              reviewed_by = NULL,
              reviewed_at = NULL,
              review_note = NULL

            WHERE guild_id = ?
              AND id = ?
              AND status = 'approved'
          `)
            .run(

              String(
                guildId
              ),

              Number(
                request.id
              )
            );


        if (
          !requestResult.changes
        ) {

          throw new Error(
            "Não foi possível reabrir o pedido de conclusão."
          );
        }


        return true;
      }
    );


  return transaction();
}


/*
==========================================================
             CANCELAR PEDIDO PENDENTE
==========================================================
*/

function cancelPendingRequest(
  guildId,
  missionId,
  userId
) {

  const transaction =
    db.transaction(
      () => {


        const request =
          getPendingRequest(
            guildId,
            missionId
          );


        if (
          !request
        ) {

          return {

            ok:
              false,

            reason:
              "request_not_found"
          };
        }


        if (
          String(
            request.user_id
          ) !==
          String(
            userId
          )
        ) {

          return {

            ok:
              false,

            reason:
              "not_owner",

            request
          };
        }


        const mission =
          missionDb.getMission(
            guildId,
            missionId
          );


        if (
          !mission ||
          mission.status !==
          "review"
        ) {

          return {

            ok:
              false,

            reason:
              "invalid_status",

            request,

            mission
          };
        }


        const now =
          Date.now();


        db.prepare(`
          UPDATE mission_completion_requests

          SET
            status = 'cancelled',
            reviewed_at = ?,
            review_note = 'Cancelado pelo jogador.'

          WHERE guild_id = ?
            AND id = ?
            AND status = 'pending'
        `)
          .run(

            now,

            String(
              guildId
            ),

            Number(
              request.id
            )
          );


        db.prepare(`
          UPDATE manual_missions

          SET status = 'active'

          WHERE guild_id = ?
            AND id = ?
            AND status = 'review'
        `)
          .run(

            String(
              guildId
            ),

            Number(
              missionId
            )
          );


        return {

          ok:
            true,

          request:
            getRequest(
              guildId,
              request.id
            ),

          mission:
            missionDb.getMission(
              guildId,
              missionId
            )
        };
      }
    );


  return transaction();
}


/*
==========================================================
                    HISTÓRICO
==========================================================
*/

function listMissionRequests(
  guildId,
  missionId,
  limit =
    10
) {

  const safeLimit =
    Math.max(
      1,
      Math.min(
        30,
        Number(
          limit
        ) ||
        10
      )
    );


  return db.prepare(`
    SELECT *

    FROM mission_completion_requests

    WHERE guild_id = ?
      AND mission_id = ?

    ORDER BY requested_at DESC

    LIMIT ?
  `)
    .all(

      String(
        guildId
      ),

      Number(
        missionId
      ),

      safeLimit
    );
}


/*
==========================================================
             PEDIDOS DE UM JOGADOR
==========================================================
*/

function listUserRequests(
  guildId,
  userId,
  limit =
    20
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


  return db.prepare(`
    SELECT *

    FROM mission_completion_requests

    WHERE guild_id = ?
      AND user_id = ?

    ORDER BY requested_at DESC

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
==========================================================
                         EXPORT
==========================================================
*/

module.exports = {

  getRequest,

  getPendingRequest,

  getLatestRequest,

  requestCompletion,

  listPendingRequests,

  getPendingCount,

  approveRequest,

  rejectRequest,

  rollbackApproval,

  cancelPendingRequest,

  listMissionRequests,

  listUserRequests
};