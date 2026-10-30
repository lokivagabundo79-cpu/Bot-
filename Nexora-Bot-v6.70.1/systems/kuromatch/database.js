const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

// Pasta raiz do projeto: Bot/
const ROOT_DIR = path.resolve(__dirname, "../..");

// Usa exatamente o mesmo caminho/configuração do database.js principal.
const dataDir = process.env.DATABASE_DIR
  ? path.resolve(process.env.DATABASE_DIR)
  : path.join(ROOT_DIR, "data");

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, "pontos.db");

const dbFolder = path.dirname(dbPath);

if (!fs.existsSync(dbFolder)) {
  fs.mkdirSync(dbFolder, { recursive: true });
}

// O KuroMatch abre a mesma base SQLite por conta própria.
// Isso evita depender do formato de exportação do database.js principal.
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

console.log(`💕 KuroMatch DB conectado: ${dbPath}`);

const SUPER_LIKE_DAILY_LIMIT = 3;

function nowMs() {
  return Date.now();
}

function normalizePair(userA, userB) {
  return [String(userA), String(userB)].sort().join(":");
}

function ensureColumn(table, column, definition) {
  const columns = db
    .prepare(`PRAGMA table_info(${table})`)
    .all();

  if (!columns.some(c => c.name === column)) {
    db.exec(
      `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`
    );
  }
}

function initKuroMatch() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kuromatch_profiles (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      age INTEGER NOT NULL DEFAULT 18,
      gender TEXT NOT NULL DEFAULT '',
      looking_for TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      phrase TEXT NOT NULL DEFAULT '',
      photo TEXT NOT NULL DEFAULT '',
      banner TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      interests TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      notifications INTEGER NOT NULL DEFAULT 1,
      allow_superlike INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS kuromatch_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      from_user TEXT NOT NULL,
      to_user TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('like', 'superlike')),
      created_at INTEGER NOT NULL,
      UNIQUE(guild_id, from_user, to_user)
    );

    CREATE TABLE IF NOT EXISTS kuromatch_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      pair_key TEXT NOT NULL,
      user1 TEXT NOT NULL,
      user2 TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(guild_id, pair_key)
    );

    CREATE TABLE IF NOT EXISTS kuromatch_swipes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      from_user TEXT NOT NULL,
      to_user TEXT NOT NULL,
      action TEXT NOT NULL CHECK(
        action IN ('like', 'pass', 'superlike')
      ),
      created_at INTEGER NOT NULL,
      UNIQUE(guild_id, from_user, to_user)
    );

    CREATE TABLE IF NOT EXISTS kuromatch_blocks (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      blocked_user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (
        guild_id,
        user_id,
        blocked_user_id
      )
    );

    CREATE TABLE IF NOT EXISTS kuromatch_limits (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      limit_key TEXT NOT NULL,
      period_key TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (
        guild_id,
        user_id,
        limit_key,
        period_key
      )
    );

    CREATE INDEX IF NOT EXISTS idx_km_profiles_enabled
      ON kuromatch_profiles(
        guild_id,
        enabled
      );

    CREATE INDEX IF NOT EXISTS idx_km_likes_to
      ON kuromatch_likes(
        guild_id,
        to_user
      );

    CREATE INDEX IF NOT EXISTS idx_km_swipes_from
      ON kuromatch_swipes(
        guild_id,
        from_user,
        created_at
      );

    CREATE INDEX IF NOT EXISTS idx_km_matches_user1
      ON kuromatch_matches(
        guild_id,
        user1,
        active
      );

    CREATE INDEX IF NOT EXISTS idx_km_matches_user2
      ON kuromatch_matches(
        guild_id,
        user2,
        active
      );
  `);

  ensureColumn(
    "kuromatch_profiles",
    "phrase",
    "TEXT NOT NULL DEFAULT ''"
  );

  ensureColumn(
    "kuromatch_profiles",
    "photo",
    "TEXT NOT NULL DEFAULT ''"
  );

  ensureColumn(
    "kuromatch_profiles",
    "banner",
    "TEXT NOT NULL DEFAULT ''"
  );

  ensureColumn(
    "kuromatch_profiles",
    "location",
    "TEXT NOT NULL DEFAULT ''"
  );

  ensureColumn(
    "kuromatch_profiles",
    "interests",
    "TEXT NOT NULL DEFAULT ''"
  );

  ensureColumn(
    "kuromatch_profiles",
    "enabled",
    "INTEGER NOT NULL DEFAULT 1"
  );

  ensureColumn(
    "kuromatch_profiles",
    "notifications",
    "INTEGER NOT NULL DEFAULT 1"
  );

  ensureColumn(
    "kuromatch_profiles",
    "allow_superlike",
    "INTEGER NOT NULL DEFAULT 1"
  );

  ensureColumn(
    "kuromatch_profiles",
    "updated_at",
    "INTEGER NOT NULL DEFAULT 0"
  );
}

initKuroMatch();

function getProfile(
  guildId,
  userId
) {
  return db.prepare(`
    SELECT *

    FROM kuromatch_profiles

    WHERE
      guild_id = ?
      AND user_id = ?
  `).get(
    String(guildId),
    String(userId)
  );
}

function createOrUpdateIdentity(
  guildId,
  userId,
  data
) {
  const now = nowMs();

  db.prepare(`
    INSERT INTO kuromatch_profiles (
      guild_id,
      user_id,
      display_name,
      age,
      gender,
      looking_for,
      bio,
      created_at,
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
      ?,
      ?
    )

    ON CONFLICT(
      guild_id,
      user_id
    )

    DO UPDATE SET

      display_name =
        excluded.display_name,

      age =
        excluded.age,

      gender =
        excluded.gender,

      looking_for =
        excluded.looking_for,

      bio =
        excluded.bio,

      updated_at =
        excluded.updated_at
  `).run(
    String(guildId),
    String(userId),

    data.display_name,
    data.age,
    data.gender,
    data.looking_for,
    data.bio,

    now,
    now
  );

  return getProfile(
    guildId,
    userId
  );
}

function updateDetails(
  guildId,
  userId,
  data
) {
  db.prepare(`
    UPDATE kuromatch_profiles

    SET
      phrase = ?,
      location = ?,
      interests = ?,
      updated_at = ?

    WHERE
      guild_id = ?
      AND user_id = ?
  `).run(
    data.phrase,
    data.location,
    data.interests,

    nowMs(),

    String(guildId),
    String(userId)
  );

  return getProfile(
    guildId,
    userId
  );
}

function updateMedia(
  guildId,
  userId,
  data
) {
  db.prepare(`
    UPDATE kuromatch_profiles

    SET
      photo = ?,
      banner = ?,
      updated_at = ?

    WHERE
      guild_id = ?
      AND user_id = ?
  `).run(
    data.photo,
    data.banner,

    nowMs(),

    String(guildId),
    String(userId)
  );

  return getProfile(
    guildId,
    userId
  );
}

function setConfigValue(
  guildId,
  userId,
  key,
  value
) {
  const allowed =
    new Set([
      "enabled",
      "notifications",
      "allow_superlike"
    ]);

  if (!allowed.has(key)) {
    throw new Error(
      "Configuração inválida."
    );
  }

  db.prepare(`
    UPDATE kuromatch_profiles

    SET
      ${key} = ?,
      updated_at = ?

    WHERE
      guild_id = ?
      AND user_id = ?
  `).run(
    value ? 1 : 0,

    nowMs(),

    String(guildId),
    String(userId)
  );

  return getProfile(
    guildId,
    userId
  );
}

function getProfileCounts(
  guildId,
  userId
) {
  const likes =
    db.prepare(`
      SELECT
        COUNT(*) AS total,

        COALESCE(
          SUM(
            CASE
              WHEN type = 'superlike'
              THEN 1
              ELSE 0
            END
          ),
          0
        ) AS superlikes

      FROM kuromatch_likes

      WHERE
        guild_id = ?
        AND to_user = ?
    `).get(
      String(guildId),
      String(userId)
    );

  const matches =
    db.prepare(`
      SELECT
        COUNT(*) AS total

      FROM kuromatch_matches

      WHERE
        guild_id = ?
        AND active = 1

        AND (
          user1 = ?
          OR user2 = ?
        )
    `).get(
      String(guildId),
      String(userId),
      String(userId)
    );

  return {
    likes:
      Number(
        likes?.total || 0
      ),

    superlikes:
      Number(
        likes?.superlikes || 0
      ),

    matches:
      Number(
        matches?.total || 0
      )
  };
}

function getLikesReceivedCount(
  guildId,
  userId
) {
  const row =
    db.prepare(`
      SELECT
        COUNT(*) AS total

      FROM kuromatch_likes

      WHERE
        guild_id = ?
        AND to_user = ?
    `).get(
      String(guildId),
      String(userId)
    );

  return Number(
    row?.total || 0
  );
}

function isBlockedEitherWay(
  guildId,
  userA,
  userB
) {
  return Boolean(
    db.prepare(`
      SELECT 1

      FROM kuromatch_blocks

      WHERE
        guild_id = ?

        AND (
          (
            user_id = ?
            AND blocked_user_id = ?
          )

          OR

          (
            user_id = ?
            AND blocked_user_id = ?
          )
        )

      LIMIT 1
    `).get(
      String(guildId),

      String(userA),
      String(userB),

      String(userB),
      String(userA)
    )
  );
}

const blockTransaction =
  db.transaction(
    (
      guildId,
      userId,
      blockedUserId
    ) => {
      const now =
        nowMs();

      const pairKey =
        normalizePair(
          userId,
          blockedUserId
        );

      db.prepare(`
        INSERT OR IGNORE
        INTO kuromatch_blocks (
          guild_id,
          user_id,
          blocked_user_id,
          created_at
        )

        VALUES (
          ?,
          ?,
          ?,
          ?
        )
      `).run(
        String(guildId),
        String(userId),
        String(blockedUserId),
        now
      );

      db.prepare(`
        DELETE
        FROM kuromatch_likes

        WHERE
          guild_id = ?

          AND (
            (
              from_user = ?
              AND to_user = ?
            )

            OR

            (
              from_user = ?
              AND to_user = ?
            )
          )
      `).run(
        String(guildId),

        String(userId),
        String(blockedUserId),

        String(blockedUserId),
        String(userId)
      );

      db.prepare(`
        DELETE
        FROM kuromatch_swipes

        WHERE
          guild_id = ?

          AND (
            (
              from_user = ?
              AND to_user = ?
            )

            OR

            (
              from_user = ?
              AND to_user = ?
            )
          )
      `).run(
        String(guildId),

        String(userId),
        String(blockedUserId),

        String(blockedUserId),
        String(userId)
      );

      db.prepare(`
        UPDATE kuromatch_matches

        SET active = 0

        WHERE
          guild_id = ?
          AND pair_key = ?
      `).run(
        String(guildId),
        pairKey
      );
    }
  );

function blockUser(
  guildId,
  userId,
  blockedUserId
) {
  blockTransaction(
    guildId,
    userId,
    blockedUserId
  );
}

function unblockUser(
  guildId,
  userId,
  blockedUserId
) {
  return db.prepare(`
    DELETE
    FROM kuromatch_blocks

    WHERE
      guild_id = ?
      AND user_id = ?
      AND blocked_user_id = ?
  `).run(
    String(guildId),
    String(userId),
    String(blockedUserId)
  );
}

function getDiscoveryCandidates(
  guildId,
  viewerId,
  recentPassCutoff,
  limit = 30
) {
  return db.prepare(`
    SELECT
      p.*

    FROM kuromatch_profiles p

    WHERE
      p.guild_id = ?

      AND p.user_id <> ?

      AND p.enabled = 1

      AND NOT EXISTS (
        SELECT 1

        FROM kuromatch_blocks b

        WHERE
          b.guild_id =
            p.guild_id

          AND (
            (
              b.user_id = ?
              AND
              b.blocked_user_id =
                p.user_id
            )

            OR

            (
              b.user_id =
                p.user_id
              AND
              b.blocked_user_id = ?
            )
          )
      )

      AND NOT EXISTS (
        SELECT 1

        FROM kuromatch_likes l

        WHERE
          l.guild_id =
            p.guild_id

          AND
          l.from_user = ?

          AND
          l.to_user =
            p.user_id
      )

      AND NOT EXISTS (
        SELECT 1

        FROM kuromatch_swipes s

        WHERE
          s.guild_id =
            p.guild_id

          AND
          s.from_user = ?

          AND
          s.to_user =
            p.user_id

          AND (
            s.action IN (
              'like',
              'superlike'
            )

            OR

            (
              s.action =
                'pass'

              AND
              s.created_at >= ?
            )
          )
      )

    ORDER BY
      p.updated_at DESC

    LIMIT ?
  `).all(
    String(guildId),

    String(viewerId),

    String(viewerId),
    String(viewerId),

    String(viewerId),

    String(viewerId),

    Number(
      recentPassCutoff
    ),

    Number(limit)
  );
}

function getDiscoveryCount(
  guildId,
  viewerId,
  recentPassCutoff
) {
  const row =
    db.prepare(`
      SELECT
        COUNT(*) AS total

      FROM kuromatch_profiles p

      WHERE
        p.guild_id = ?

        AND p.user_id <> ?

        AND p.enabled = 1

        AND NOT EXISTS (
          SELECT 1

          FROM kuromatch_blocks b

          WHERE
            b.guild_id =
              p.guild_id

            AND (
              (
                b.user_id = ?

                AND
                b.blocked_user_id =
                  p.user_id
              )

              OR

              (
                b.user_id =
                  p.user_id

                AND
                b.blocked_user_id = ?
              )
            )
        )

        AND NOT EXISTS (
          SELECT 1

          FROM kuromatch_likes l

          WHERE
            l.guild_id =
              p.guild_id

            AND
            l.from_user = ?

            AND
            l.to_user =
              p.user_id
        )

        AND NOT EXISTS (
          SELECT 1

          FROM kuromatch_swipes s

          WHERE
            s.guild_id =
              p.guild_id

            AND
            s.from_user = ?

            AND
            s.to_user =
              p.user_id

            AND (
              s.action IN (
                'like',
                'superlike'
              )

              OR

              (
                s.action =
                  'pass'

                AND
                s.created_at >= ?
              )
            )
        )
    `).get(
      String(guildId),

      String(viewerId),

      String(viewerId),
      String(viewerId),

      String(viewerId),

      String(viewerId),

      Number(
        recentPassCutoff
      )
    );

  return Number(
    row?.total || 0
  );
}

function consumeLimitTx(
  guildId,
  userId,
  limitKey,
  periodKey,
  max
) {
  const existing =
    db.prepare(`
      SELECT
        used

      FROM kuromatch_limits

      WHERE
        guild_id = ?
        AND user_id = ?
        AND limit_key = ?
        AND period_key = ?
    `).get(
      String(guildId),
      String(userId),
      limitKey,
      periodKey
    );

  const used =
    Number(
      existing?.used || 0
    );

  if (
    used >= max
  ) {
    return false;
  }

  db.prepare(`
    INSERT INTO kuromatch_limits (
      guild_id,
      user_id,
      limit_key,
      period_key,
      used,
      updated_at
    )

    VALUES (
      ?,
      ?,
      ?,
      ?,
      1,
      ?
    )

    ON CONFLICT(
      guild_id,
      user_id,
      limit_key,
      period_key
    )

    DO UPDATE SET

      used =
        used + 1,

      updated_at =
        excluded.updated_at
  `).run(
    String(guildId),
    String(userId),

    limitKey,
    periodKey,

    nowMs()
  );

  return true;
}

const swipeTransaction =
  db.transaction(
    (
      guildId,
      fromUser,
      toUser,
      action,
      periodKey
    ) => {
      const guild =
        String(guildId);

      const from =
        String(fromUser);

      const to =
        String(toUser);

      const now =
        nowMs();

      if (
        from === to
      ) {
        return {
          ok: false,
          reason: "self"
        };
      }

      const targetProfile =
        getProfile(
          guild,
          to
        );

      if (
        !targetProfile ||
        !targetProfile.enabled
      ) {
        return {
          ok: false,
          reason:
            "target_unavailable"
        };
      }

      if (
        isBlockedEitherWay(
          guild,
          from,
          to
        )
      ) {
        return {
          ok: false,
          reason: "blocked"
        };
      }

      if (
        action === "pass"
      ) {
        db.prepare(`
          INSERT INTO kuromatch_swipes (
            guild_id,
            from_user,
            to_user,
            action,
            created_at
          )

          VALUES (
            ?,
            ?,
            ?,
            'pass',
            ?
          )

          ON CONFLICT(
            guild_id,
            from_user,
            to_user
          )

          DO UPDATE SET
            action =
              'pass',

            created_at =
              excluded.created_at
        `).run(
          guild,
          from,
          to,
          now
        );

        return {
          ok: true,
          matched: false,
          action: "pass"
        };
      }

      if (
        ![
          "like",
          "superlike"
        ].includes(action)
      ) {
        return {
          ok: false,
          reason:
            "invalid_action"
        };
      }

      const oldLike =
        db.prepare(`
          SELECT
            type

          FROM kuromatch_likes

          WHERE
            guild_id = ?
            AND from_user = ?
            AND to_user = ?
        `).get(
          guild,
          from,
          to
        );

      if (
        action ===
        "superlike"
      ) {
        if (
          !targetProfile
            .allow_superlike
        ) {
          return {
            ok: false,
            reason:
              "super_disabled"
          };
        }

        if (
          oldLike?.type !==
          "superlike"
        ) {
          const allowed =
            consumeLimitTx(
              guild,
              from,

              "superlike_daily",

              periodKey,

              SUPER_LIKE_DAILY_LIMIT
            );

          if (!allowed) {
            return {
              ok: false,
              reason:
                "super_limit",

              limit:
                SUPER_LIKE_DAILY_LIMIT
            };
          }
        }
      }

      db.prepare(`
        INSERT INTO kuromatch_likes (
          guild_id,
          from_user,
          to_user,
          type,
          created_at
        )

        VALUES (
          ?,
          ?,
          ?,
          ?,
          ?
        )

        ON CONFLICT(
          guild_id,
          from_user,
          to_user
        )

        DO UPDATE SET

          type =
            CASE

              WHEN
                kuromatch_likes.type =
                'superlike'

              THEN
                'superlike'

              ELSE
                excluded.type
            END
      `).run(
        guild,
        from,
        to,
        action,
        now
      );

      db.prepare(`
        INSERT INTO kuromatch_swipes (
          guild_id,
          from_user,
          to_user,
          action,
          created_at
        )

        VALUES (
          ?,
          ?,
          ?,
          ?,
          ?
        )

        ON CONFLICT(
          guild_id,
          from_user,
          to_user
        )

        DO UPDATE SET

          action =
            excluded.action,

          created_at =
            excluded.created_at
      `).run(
        guild,
        from,
        to,
        action,
        now
      );

      const reciprocal =
        db.prepare(`
          SELECT 1

          FROM kuromatch_likes

          WHERE
            guild_id = ?

            AND
            from_user = ?

            AND
            to_user = ?

          LIMIT 1
        `).get(
          guild,
          to,
          from
        );

      if (
        !reciprocal
      ) {
        return {
          ok: true,

          matched:
            false,

          action,

          upgradedToSuper:
            action ===
              "superlike" &&
            oldLike?.type !==
              "superlike"
        };
      }

      const pairKey =
        normalizePair(
          from,
          to
        );

      const existingMatch =
        db.prepare(`
          SELECT *

          FROM kuromatch_matches

          WHERE
            guild_id = ?
            AND pair_key = ?
        `).get(
          guild,
          pairKey
        );

      const matchCreated =
        !existingMatch ||
        !existingMatch.active;

      db.prepare(`
        INSERT INTO kuromatch_matches (
          guild_id,
          pair_key,

          user1,
          user2,

          created_at,
          active
        )

        VALUES (
          ?,
          ?,
          ?,
          ?,
          ?,
          1
        )

        ON CONFLICT(
          guild_id,
          pair_key
        )

        DO UPDATE SET

          active = 1,

          created_at =
            CASE

              WHEN
                kuromatch_matches.active = 0

              THEN
                excluded.created_at

              ELSE
                kuromatch_matches.created_at

            END
      `).run(
        guild,
        pairKey,

        from,
        to,

        now
      );

      return {
        ok: true,

        matched:
          true,

        matchCreated,

        action,

        upgradedToSuper:
          action ===
            "superlike" &&
          oldLike?.type !==
            "superlike"
      };
    }
  );

function getSuperLikesRemaining(
  guildId,
  userId,
  periodKey
) {

  const row =
    db.prepare(`
      SELECT
        used

      FROM kuromatch_limits

      WHERE
        guild_id = ?
        AND user_id = ?
        AND limit_key = 'superlike_daily'
        AND period_key = ?
    `).get(
      String(guildId),
      String(userId),
      String(periodKey)
    );


  const used =
    Number(
      row?.used ||
      0
    );


  return Math.max(
    0,
    SUPER_LIKE_DAILY_LIMIT -
      used
  );
}

function processSwipe(
  guildId,
  fromUser,
  toUser,
  action,
  periodKey
) {
  return swipeTransaction(
    guildId,
    fromUser,
    toUser,
    action,
    periodKey
  );
}

function getMatchesCount(
  guildId,
  userId
) {
  const row =
    db.prepare(`
      SELECT
        COUNT(*) AS total

      FROM kuromatch_matches

      WHERE
        guild_id = ?
        AND active = 1

        AND (
          user1 = ?
          OR user2 = ?
        )
    `).get(
      String(guildId),
      String(userId),
      String(userId)
    );

  return Number(
    row?.total || 0
  );
}

function getMatchesPage(
  guildId,
  userId,
  limit,
  offset
) {
  return db.prepare(`
    SELECT

      id,
      created_at,

      CASE

        WHEN user1 = ?

        THEN user2

        ELSE user1

      END AS other_user

    FROM kuromatch_matches

    WHERE
      guild_id = ?
      AND active = 1

      AND (
        user1 = ?
        OR user2 = ?
      )

    ORDER BY
      created_at DESC

    LIMIT ?

    OFFSET ?
  `).all(
    String(userId),

    String(guildId),

    String(userId),
    String(userId),

    Number(limit),
    Number(offset)
  );
}

function deactivateMatch(
  guildId,
  userA,
  userB
) {
  const guild =
    String(guildId);

  const a =
    String(userA);

  const b =
    String(userB);

  const pairKey =
    normalizePair(
      a,
      b
    );

  const now =
    nowMs();

  const transaction =
    db.transaction(
      () => {

        /*
        ================================================
                    ENCERRAR MATCH
        ================================================
        */

        const result =
          db.prepare(`
            UPDATE kuromatch_matches

            SET
              active = 0

            WHERE
              guild_id = ?
              AND pair_key = ?
              AND active = 1
          `).run(
            guild,
            pairKey
          );


        /*
        ================================================
                     REMOVER LIKES
        ================================================
        */

        db.prepare(`
          DELETE FROM kuromatch_likes

          WHERE
            guild_id = ?

            AND (
              (
                from_user = ?
                AND to_user = ?
              )

              OR

              (
                from_user = ?
                AND to_user = ?
              )
            )
        `).run(
          guild,
          a,
          b,
          b,
          a
        );


        /*
        ================================================
                    LIMPAR SWIPES
        ================================================
        */

        db.prepare(`
          DELETE FROM kuromatch_swipes

          WHERE
            guild_id = ?

            AND (
              (
                from_user = ?
                AND to_user = ?
              )

              OR

              (
                from_user = ?
                AND to_user = ?
              )
            )
        `).run(
          guild,
          a,
          b,
          b,
          a
        );


        /*
        ================================================
                  COOLDOWN DE 7 DIAS
        ================================================
        */

        const passStatement =
          db.prepare(`
            INSERT INTO kuromatch_swipes (
              guild_id,
              from_user,
              to_user,
              action,
              created_at
            )

            VALUES (
              ?,
              ?,
              ?,
              'pass',
              ?
            )

            ON CONFLICT(
              guild_id,
              from_user,
              to_user
            )

            DO UPDATE SET
              action = 'pass',
              created_at =
                excluded.created_at
          `);


        passStatement.run(
          guild,
          a,
          b,
          now
        );


        passStatement.run(
          guild,
          b,
          a,
          now
        );


        return result;
      }
    );


  return transaction();
}

function hasActiveMatch(
  guildId,
  userA,
  userB
) {
  const pairKey =
    normalizePair(
      userA,
      userB
    );

  return Boolean(
    db.prepare(`
      SELECT 1

      FROM kuromatch_matches

      WHERE
        guild_id = ?
        AND pair_key = ?
        AND active = 1

      LIMIT 1
    `).get(
      String(guildId),
      pairKey
    )
  );
}

module.exports = {
  SUPER_LIKE_DAILY_LIMIT,

  initKuroMatch,

  getProfile,
  createOrUpdateIdentity,
  updateDetails,
  updateMedia,

  setConfigValue,

  getProfileCounts,
  getLikesReceivedCount,

  isBlockedEitherWay,
  blockUser,
  unblockUser,

  getDiscoveryCandidates,
  getDiscoveryCount,

  processSwipe,
  getSuperLikesRemaining,

  getMatchesCount,
  getMatchesPage,
  deactivateMatch,
  hasActiveMatch
};