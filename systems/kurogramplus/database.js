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


/*
==========================================================
                    TABELAS
==========================================================
*/

db.exec(`
  CREATE TABLE IF NOT EXISTS kurogram_saved_posts (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    post_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      user_id,
      post_id
    )
  );


  CREATE TABLE IF NOT EXISTS kurogram_verified (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    verified_by TEXT,
    verified_at INTEGER NOT NULL,

    PRIMARY KEY (
      guild_id,
      user_id
    )
  );


  CREATE TABLE IF NOT EXISTS kurogram_stories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,

    image_url TEXT NOT NULL,
    caption TEXT DEFAULT '',

    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
`);


/*
==========================================================
                    SALVAR POST
==========================================================
*/

function savePost(
  guildId,
  userId,
  postId
) {

  const result =
    db.prepare(`
      INSERT OR IGNORE INTO kurogram_saved_posts (
        guild_id,
        user_id,
        post_id,
        created_at
      )

      VALUES (?, ?, ?, ?)
    `).run(
      guildId,
      userId,
      postId,
      Date.now()
    );

  return result.changes > 0;
}


/*
==========================================================
                   REMOVER SALVO
==========================================================
*/

function unsavePost(
  guildId,
  userId,
  postId
) {

  return (
    db.prepare(`
      DELETE FROM kurogram_saved_posts

      WHERE guild_id = ?
      AND user_id = ?
      AND post_id = ?
    `).run(
      guildId,
      userId,
      postId
    ).changes > 0
  );
}


/*
==========================================================
                   POSTS SALVOS
==========================================================
*/

function getSavedPosts(
  guildId,
  userId,
  limit = 20
) {

  return db.prepare(`
    SELECT
      s.post_id,
      s.created_at,
      p.user_id AS author_id,
      p.caption,
      p.image_url,
      p.media_type

    FROM kurogram_saved_posts s

    INNER JOIN kurogram_posts p
      ON p.guild_id = s.guild_id
      AND p.id = s.post_id

    WHERE s.guild_id = ?
    AND s.user_id = ?

    ORDER BY s.created_at DESC

    LIMIT ?
  `).all(
    guildId,
    userId,
    limit
  );
}


/*
==========================================================
                    VERIFICADO
==========================================================
*/

function verifyUser(
  guildId,
  userId,
  staffId
) {

  db.prepare(`
    INSERT INTO kurogram_verified (
      guild_id,
      user_id,
      verified_by,
      verified_at
    )

    VALUES (?, ?, ?, ?)

    ON CONFLICT(
      guild_id,
      user_id
    )

    DO UPDATE SET
      verified_by =
        excluded.verified_by,

      verified_at =
        excluded.verified_at
  `).run(
    guildId,
    userId,
    staffId,
    Date.now()
  );

  return true;
}


function unverifyUser(
  guildId,
  userId
) {

  return (
    db.prepare(`
      DELETE FROM kurogram_verified

      WHERE guild_id = ?
      AND user_id = ?
    `).run(
      guildId,
      userId
    ).changes > 0
  );
}


function isVerified(
  guildId,
  userId
) {

  return Boolean(
    db.prepare(`
      SELECT 1

      FROM kurogram_verified

      WHERE guild_id = ?
      AND user_id = ?
    `).get(
      guildId,
      userId
    )
  );
}


/*
==========================================================
                      STORY
==========================================================
*/

function createStory(
  guildId,
  userId,
  imageUrl,
  caption = ""
) {

  const now =
    Date.now();

  const expiresAt =
    now +
    (
      24 *
      60 *
      60 *
      1000
    );


  return db.prepare(`
    INSERT INTO kurogram_stories (
      guild_id,
      user_id,
      image_url,
      caption,
      created_at,
      expires_at
    )

    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    guildId,
    userId,
    imageUrl,
    caption || "",
    now,
    expiresAt
  ).lastInsertRowid;
}


/*
==========================================================
                   STORIES ATIVOS
==========================================================
*/

function getActiveStories(
  guildId,
  limit = 50
) {

  return db.prepare(`
    SELECT *

    FROM kurogram_stories

    WHERE guild_id = ?
    AND expires_at > ?

    ORDER BY created_at DESC

    LIMIT ?
  `).all(
    guildId,
    Date.now(),
    limit
  );
}


/*
==========================================================
                    STORY USUÁRIO
==========================================================
*/

function getUserStories(
  guildId,
  userId
) {

  return db.prepare(`
    SELECT *

    FROM kurogram_stories

    WHERE guild_id = ?
    AND user_id = ?
    AND expires_at > ?

    ORDER BY created_at DESC
  `).all(
    guildId,
    userId,
    Date.now()
  );
}


/*
==========================================================
                  DELETAR STORY
==========================================================
*/

function deleteStory(
  guildId,
  storyId,
  userId
) {

  return (
    db.prepare(`
      DELETE FROM kurogram_stories

      WHERE guild_id = ?
      AND id = ?
      AND user_id = ?
    `).run(
      guildId,
      storyId,
      userId
    ).changes > 0
  );
}


/*
==========================================================
                   POSTS EM ALTA
==========================================================
*/

function getTrendingPosts(
  guildId,
  limit = 10
) {

  return db.prepare(`
    SELECT
      p.*,

      (
        SELECT COUNT(*)
        FROM kurogram_likes l
        WHERE l.guild_id = p.guild_id
        AND l.post_id = p.id
      ) AS likes,

      (
        SELECT COUNT(*)
        FROM kurogram_dislikes d
        WHERE d.guild_id = p.guild_id
        AND d.post_id = p.id
      ) AS dislikes

    FROM kurogram_posts p

    WHERE p.guild_id = ?

    ORDER BY
      likes DESC,
      p.created_at DESC

    LIMIT ?
  `).all(
    guildId,
    limit
  );
}


/*
==========================================================
                   BUSCAR PERFIS
==========================================================
*/

function searchProfiles(
  guildId,
  search,
  limit = 10
) {

  const term =
    `%${String(
      search
    )
      .trim()
      .toLowerCase()}%`;


  return db.prepare(`
    SELECT *

    FROM kurogram_profiles

    WHERE guild_id = ?

    AND (
      LOWER(username) LIKE ?
      OR LOWER(display_name) LIKE ?
    )

    ORDER BY username ASC

    LIMIT ?
  `).all(
    guildId,
    term,
    term,
    limit
  );
}


/*
==========================================================
              POSTS RECENTES / HASHTAGS
==========================================================
*/

function getRecentPosts(
  guildId,
  days = 7,
  limit = 500
) {

  const since =
    Date.now() -
    (
      days *
      24 *
      60 *
      60 *
      1000
    );


  return db.prepare(`
    SELECT
      p.*,

      (
        SELECT COUNT(*)
        FROM kurogram_likes l
        WHERE l.guild_id = p.guild_id
        AND l.post_id = p.id
      ) AS likes,

      (
        SELECT COUNT(*)
        FROM kurogram_dislikes d
        WHERE d.guild_id = p.guild_id
        AND d.post_id = p.id
      ) AS dislikes,

      (
        SELECT COUNT(*)
        FROM kurogram_posts r
        WHERE r.guild_id = p.guild_id
        AND r.repost_of = p.id
      ) AS reposts

    FROM kurogram_posts p

    WHERE p.guild_id = ?
    AND p.created_at >= ?

    ORDER BY p.created_at DESC

    LIMIT ?
  `).all(
    guildId,
    since,
    limit
  );
}


/*
==========================================================
                  POSTS POR HASHTAG
==========================================================
*/

function getPostsForHashtag(
  guildId,
  hashtag,
  limit = 20
) {

  const clean =
    String(hashtag || "")
      .replace(/^#/, "")
      .trim()
      .toLowerCase();


  if (!clean) {
    return [];
  }


  const posts =
    db.prepare(`
      SELECT *
      FROM kurogram_posts
      WHERE guild_id = ?
      AND caption IS NOT NULL
      AND caption != ''
      ORDER BY created_at DESC
      LIMIT 500
    `).all(
      guildId
    );


  const regex =
    new RegExp(
      `(^|\\s)#${clean}(?=\\s|$|[.,!?;:])`,
      "i"
    );


  return posts
    .filter(
      post =>
        regex.test(
          String(
            post.caption ||
            ""
          )
        )
    )
    .slice(
      0,
      limit
    );
}


/*
==========================================================
                    HASHTAGS EM ALTA
==========================================================
*/

function getTrendingHashtags(
  guildId,
  days = 7,
  limit = 10
) {

  const posts =
    getRecentPosts(
      guildId,
      days,
      500
    );


  const counts =
    new Map();


  for (
    const post
    of posts
  ) {

    const caption =
      String(
        post.caption ||
        ""
      );


    const matches =
      caption.match(
        /#[a-zA-Z0-9_À-ÿ]+/g
      ) || [];


    const unique =
      new Set(
        matches.map(
          tag =>
            tag
              .slice(1)
              .toLowerCase()
        )
      );


    for (
      const tag
      of unique
    ) {

      counts.set(
        tag,
        (
          counts.get(tag) ||
          0
        ) + 1
      );
    }
  }


  return [
    ...counts.entries()
  ]
    .map(
      (
        [
          tag,
          uses
        ]
      ) => ({
        tag,
        uses
      })
    )
    .sort(
      (a, b) =>
        b.uses -
        a.uses
    )
    .slice(
      0,
      limit
    );
}


/*
==========================================================
                RANKING SEMANAL DE POSTS
==========================================================
*/

function getWeeklyRanking(
  guildId,
  limit = 10
) {

  const posts =
    getRecentPosts(
      guildId,
      7,
      500
    );


  /*
  Pontuação:
  Like = +3
  Repost = +5
  Dislike = -1
  */

  return posts
    .map(
      post => ({

        ...post,

        score:
          (
            Number(
              post.likes ||
              0
            ) * 3
          ) +
          (
            Number(
              post.reposts ||
              0
            ) * 5
          ) -
          Number(
            post.dislikes ||
            0
          )

      })
    )
    .sort(
      (a, b) => {

        if (
          b.score !==
          a.score
        ) {
          return (
            b.score -
            a.score
          );
        }

        return (
          b.created_at -
          a.created_at
        );
      }
    )
    .slice(
      0,
      limit
    );
}


/*
==========================================================
                       EXPORT
==========================================================
*/

module.exports = {
  savePost,
  unsavePost,
  getSavedPosts,

  verifyUser,
  unverifyUser,
  isVerified,

  createStory,
  getActiveStories,
  getUserStories,
  deleteStory,

  getTrendingPosts,
  searchProfiles,

  getRecentPosts,
  getPostsForHashtag,
  getTrendingHashtags,
  getWeeklyRanking
};