const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");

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

const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");
db.pragma("foreign_keys = ON");


/*
==========================================================
                     TABELAS KUROX
==========================================================
*/

db.exec(`

  CREATE TABLE IF NOT EXISTS kurox_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL COLLATE NOCASE,
    display_name TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    avatar_url TEXT,
    verified INTEGER NOT NULL DEFAULT 0,
    pinned_post_id INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (guild_id, user_id),
    UNIQUE (guild_id, username)
  );


  CREATE TABLE IF NOT EXISTS kurox_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    image_url TEXT,
    reply_to_post_id INTEGER,
    repost_of INTEGER,
    quote_of INTEGER,
    channel_id TEXT,
    message_id TEXT,
    thread_id TEXT,
    created_at INTEGER NOT NULL
  );


  CREATE INDEX IF NOT EXISTS idx_kurox_posts_guild_created
  ON kurox_posts (
    guild_id,
    created_at DESC
  );


  CREATE INDEX IF NOT EXISTS idx_kurox_posts_user
  ON kurox_posts (
    guild_id,
    user_id,
    created_at DESC
  );


  CREATE INDEX IF NOT EXISTS idx_kurox_posts_reply
  ON kurox_posts (
    guild_id,
    reply_to_post_id,
    created_at ASC
  );


  CREATE TABLE IF NOT EXISTS kurox_likes (
    guild_id TEXT NOT NULL,
    post_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (
      guild_id,
      post_id,
      user_id
    )
  );


  CREATE TABLE IF NOT EXISTS kurox_dislikes (
    guild_id TEXT NOT NULL,
    post_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (
      guild_id,
      post_id,
      user_id
    )
  );


  /*
  Likes manipulados pela staff ficam separados dos likes reais.
  Assim nenhum usuário falso é criado e os likes reais continuam auditáveis.
  */
  CREATE TABLE IF NOT EXISTS kurox_like_boosts (
    guild_id TEXT NOT NULL,
    post_id INTEGER NOT NULL,
    amount INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (
      guild_id,
      post_id
    )
  );


  CREATE TABLE IF NOT EXISTS kurox_follows (
    guild_id TEXT NOT NULL,
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (
      guild_id,
      follower_id,
      following_id
    )
  );


  CREATE TABLE IF NOT EXISTS kurox_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    actor_id TEXT,
    post_id INTEGER,
    content TEXT NOT NULL DEFAULT '',
    read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );


  CREATE INDEX IF NOT EXISTS idx_kurox_notifications_user
  ON kurox_notifications (
    guild_id,
    user_id,
    created_at DESC
  );


  CREATE TABLE IF NOT EXISTS kurox_hashtags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    post_id INTEGER NOT NULL,
    tag TEXT NOT NULL COLLATE NOCASE,
    created_at INTEGER NOT NULL,
    UNIQUE (
      guild_id,
      post_id,
      tag
    )
  );


  CREATE INDEX IF NOT EXISTS idx_kurox_hashtags_tag
  ON kurox_hashtags (
    guild_id,
    tag,
    created_at DESC
  );


  CREATE TABLE IF NOT EXISTS kurox_bans (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (
      type IN (
        'ban',
        'mute'
      )
    ),
    staff_id TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (
      guild_id,
      user_id,
      type
    )
  );

`);


/*
==========================================================
                         PERFIL
==========================================================
*/

function createProfile(
  guildId,
  userId,
  username,
  displayName,
  avatarUrl = null
) {

  const now =
    Date.now();


  db.prepare(`

    INSERT INTO kurox_profiles (

      guild_id,
      user_id,
      username,
      display_name,

      bio,
      avatar_url,
      verified,
      pinned_post_id,

      created_at,
      updated_at

    )

    VALUES (
      ?, ?, ?, ?,
      '', ?, 0, NULL,
      ?, ?
    )

  `).run(

    guildId,
    userId,
    username,
    displayName,

    avatarUrl,

    now,
    now

  );


  return getProfile(
    guildId,
    userId
  );
}


function getProfile(
  guildId,
  userId
) {

  return (

    db.prepare(`

      SELECT *

      FROM kurox_profiles

      WHERE guild_id = ?
        AND user_id = ?

    `).get(
      guildId,
      userId
    ) ||

    null

  );
}


function getProfileByUsername(
  guildId,
  username
) {

  return (

    db.prepare(`

      SELECT *

      FROM kurox_profiles

      WHERE guild_id = ?
        AND username = ?
        COLLATE NOCASE

    `).get(
      guildId,
      username
    ) ||

    null

  );
}


function updateProfile(
  guildId,
  userId,
  {
    username,
    displayName,
    bio,
    avatarUrl
  }
) {

  db.prepare(`

    UPDATE kurox_profiles

    SET
      username = ?,
      display_name = ?,
      bio = ?,
      avatar_url = ?,
      updated_at = ?

    WHERE guild_id = ?
      AND user_id = ?

  `).run(

    username,
    displayName,
    bio,
    avatarUrl,

    Date.now(),

    guildId,
    userId

  );


  return getProfile(
    guildId,
    userId
  );
}


function setVerified(
  guildId,
  userId,
  verified
) {

  return db.prepare(`

    UPDATE kurox_profiles

    SET
      verified = ?,
      updated_at = ?

    WHERE guild_id = ?
      AND user_id = ?

  `).run(

    verified
      ? 1
      : 0,

    Date.now(),

    guildId,
    userId

  ).changes > 0;
}


function setPinnedPost(
  guildId,
  userId,
  postId
) {

  return db.prepare(`

    UPDATE kurox_profiles

    SET
      pinned_post_id = ?,
      updated_at = ?

    WHERE guild_id = ?
      AND user_id = ?

  `).run(

    postId || null,

    Date.now(),

    guildId,
    userId

  ).changes > 0;
}


/*
==========================================================
                         POSTS
==========================================================
*/

function createPost(
  guildId,
  userId,
  {
    content = "",
    imageUrl = null,
    replyToPostId = null,
    repostOf = null,
    quoteOf = null
  } = {}
) {

  const result =
    db.prepare(`

      INSERT INTO kurox_posts (

        guild_id,
        user_id,

        content,
        image_url,

        reply_to_post_id,
        repost_of,
        quote_of,

        channel_id,
        message_id,
        thread_id,

        created_at

      )

      VALUES (
        ?, ?,
        ?, ?,
        ?, ?, ?,
        NULL, NULL, NULL,
        ?
      )

    `).run(

      guildId,
      userId,

      content,
      imageUrl,

      replyToPostId,
      repostOf,
      quoteOf,

      Date.now()

    );


  return getPost(
    guildId,
    Number(
      result.lastInsertRowid
    )
  );
}


function setPostDiscordData(
  guildId,
  postId,
  channelId,
  messageId,
  threadId = null
) {

  return db.prepare(`

    UPDATE kurox_posts

    SET
      channel_id = ?,
      message_id = ?,
      thread_id = ?

    WHERE guild_id = ?
      AND id = ?

  `).run(

    channelId,
    messageId,
    threadId,

    guildId,
    postId

  ).changes > 0;
}


function setPostThread(
  guildId,
  postId,
  threadId
) {

  return db.prepare(`

    UPDATE kurox_posts

    SET thread_id = ?

    WHERE guild_id = ?
      AND id = ?

  `).run(

    threadId || null,

    guildId,
    postId

  ).changes > 0;
}


function getPost(
  guildId,
  postId
) {

  return (

    db.prepare(`

      SELECT *

      FROM kurox_posts

      WHERE guild_id = ?
        AND id = ?

    `).get(
      guildId,
      postId
    ) ||

    null

  );
}


/*
==========================================================
                  POST ORIGINAL DA THREAD
==========================================================
*/

function getRootPost(
  guildId,
  postId
) {

  let current =
    getPost(
      guildId,
      postId
    );


  const seen =
    new Set();


  while (
    current &&
    current.reply_to_post_id &&
    !seen.has(
      current.id
    )
  ) {

    seen.add(
      current.id
    );


    current =
      getPost(
        guildId,
        current.reply_to_post_id
      );
  }


  return current;
}


/*
==========================================================
                       RESPOSTAS
==========================================================
*/

function getReplies(
  guildId,
  postId,
  limit = 50
) {

  return db.prepare(`

    SELECT *

    FROM kurox_posts

    WHERE guild_id = ?
      AND reply_to_post_id = ?

    ORDER BY created_at ASC

    LIMIT ?

  `).all(

    guildId,
    postId,
    limit

  );
}


function countReplies(
  guildId,
  postId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_posts

    WHERE guild_id = ?
      AND reply_to_post_id = ?

  `).get(

    guildId,
    postId

  ).total;
}


/*
==========================================================
            CONTAR TODA A CONVERSA DA THREAD
==========================================================
*/

function countThreadReplies(
  guildId,
  rootPostId
) {

  const root =
    getPost(
      guildId,
      rootPostId
    );


  if (!root) {
    return 0;
  }


  let total =
    0;


  const queue = [
    root.id
  ];


  const seen =
    new Set();


  while (
    queue.length
  ) {

    const current =
      queue.shift();


    if (
      seen.has(
        current
      )
    ) {
      continue;
    }


    seen.add(
      current
    );


    const children =
      db.prepare(`

        SELECT id

        FROM kurox_posts

        WHERE guild_id = ?
          AND reply_to_post_id = ?

      `).all(

        guildId,
        current

      );


    total +=
      children.length;


    for (
      const child
      of children
    ) {

      queue.push(
        child.id
      );
    }
  }


  return total;
}


/*
==========================================================
                 POSTS DE UM USUÁRIO
==========================================================
*/

function getUserPosts(
  guildId,
  userId,
  limit = 10,
  offset = 0
) {

  return db.prepare(`

    SELECT *

    FROM kurox_posts

    WHERE guild_id = ?
      AND user_id = ?
      AND reply_to_post_id IS NULL

    ORDER BY created_at DESC

    LIMIT ?
    OFFSET ?

  `).all(

    guildId,
    userId,
    limit,
    offset

  );
}


function countUserPosts(
  guildId,
  userId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_posts

    WHERE guild_id = ?
      AND user_id = ?
      AND reply_to_post_id IS NULL

  `).get(

    guildId,
    userId

  ).total;
}


/*
==========================================================
                     POSTS PÚBLICOS
==========================================================
*/

function getPublicPosts(
  guildId,
  limit = 10,
  offset = 0
) {

  return db.prepare(`

    SELECT *

    FROM kurox_posts

    WHERE guild_id = ?
      AND reply_to_post_id IS NULL

    ORDER BY created_at DESC

    LIMIT ?
    OFFSET ?

  `).all(

    guildId,
    limit,
    offset

  );
}


function countPublicPosts(
  guildId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_posts

    WHERE guild_id = ?
      AND reply_to_post_id IS NULL

  `).get(
    guildId
  ).total;
}


/*
==========================================================
                         FEED
==========================================================
*/

function getFeed(
  guildId,
  userId,
  limit = 10,
  offset = 0
) {

  return db.prepare(`

    SELECT *

    FROM kurox_posts

    WHERE guild_id = ?

      AND reply_to_post_id IS NULL

      AND (

        user_id = ?

        OR user_id IN (

          SELECT following_id

          FROM kurox_follows

          WHERE guild_id = ?
            AND follower_id = ?

        )

        OR 1 = 1

      )

    ORDER BY created_at DESC

    LIMIT ?
    OFFSET ?

  `).all(

    guildId,
    userId,

    guildId,
    userId,

    limit,
    offset

  );
}


function countFeed(
  guildId
) {

  return countPublicPosts(
    guildId
  );
}


/*
==========================================================
                       CURTIDAS
==========================================================
*/

function addLike(
  guildId,
  postId,
  userId
) {

  return db.prepare(`

    INSERT OR IGNORE INTO kurox_likes (

      guild_id,
      post_id,
      user_id,
      created_at

    )

    VALUES (
      ?, ?, ?, ?
    )

  `).run(

    guildId,
    postId,
    userId,
    Date.now()

  ).changes > 0;
}


function removeLike(
  guildId,
  postId,
  userId
) {

  return db.prepare(`

    DELETE FROM kurox_likes

    WHERE guild_id = ?
      AND post_id = ?
      AND user_id = ?

  `).run(

    guildId,
    postId,
    userId

  ).changes > 0;
}


function hasLiked(
  guildId,
  postId,
  userId
) {

  return Boolean(

    db.prepare(`

      SELECT 1

      FROM kurox_likes

      WHERE guild_id = ?
        AND post_id = ?
        AND user_id = ?

    `).get(

      guildId,
      postId,
      userId

    )

  );
}


function countLikes(
  guildId,
  postId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_likes

    WHERE guild_id = ?
      AND post_id = ?

  `).get(

    guildId,
    postId

  ).total;
}


/*
==========================================================
                        DISLIKES
==========================================================
*/

function addDislike(
  guildId,
  postId,
  userId
) {

  return db.prepare(`

    INSERT OR IGNORE INTO kurox_dislikes (

      guild_id,
      post_id,
      user_id,
      created_at

    )

    VALUES (
      ?, ?, ?, ?
    )

  `).run(

    guildId,
    postId,
    userId,
    Date.now()

  ).changes > 0;
}


function removeDislike(
  guildId,
  postId,
  userId
) {

  return db.prepare(`

    DELETE FROM kurox_dislikes

    WHERE guild_id = ?
      AND post_id = ?
      AND user_id = ?

  `).run(

    guildId,
    postId,
    userId

  ).changes > 0;
}


function hasDisliked(
  guildId,
  postId,
  userId
) {

  return Boolean(

    db.prepare(`

      SELECT 1

      FROM kurox_dislikes

      WHERE guild_id = ?
        AND post_id = ?
        AND user_id = ?

    `).get(

      guildId,
      postId,
      userId

    )

  );
}


function countDislikes(
  guildId,
  postId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_dislikes

    WHERE guild_id = ?
      AND post_id = ?

  `).get(

    guildId,
    postId

  ).total;
}


/*
==========================================================
              LIKES MANIPULADOS / BOOST DA STAFF
==========================================================
*/

function getFakeLikes(
  guildId,
  postId
) {

  const row =
    db.prepare(`

      SELECT amount

      FROM kurox_like_boosts

      WHERE guild_id = ?
        AND post_id = ?

    `).get(
      guildId,
      postId
    );

  return Math.max(
    0,
    Number(
      row?.amount ||
      0
    )
  );
}


function setFakeLikes(
  guildId,
  postId,
  amount,
  staffId = null
) {

  const safeAmount =
    Math.max(
      0,
      Math.floor(
        Number(
          amount ||
          0
        )
      )
    );

  db.prepare(`

    INSERT INTO kurox_like_boosts (
      guild_id,
      post_id,
      amount,
      updated_by,
      updated_at
    )

    VALUES (
      ?, ?, ?, ?, ?
    )

    ON CONFLICT (
      guild_id,
      post_id
    )

    DO UPDATE SET
      amount = excluded.amount,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at

  `).run(
    guildId,
    postId,
    safeAmount,
    staffId,
    Date.now()
  );

  return safeAmount;
}


function addFakeLikes(
  guildId,
  postId,
  amount,
  staffId = null
) {

  const delta =
    Math.max(
      0,
      Math.floor(
        Number(
          amount ||
          0
        )
      )
    );

  return setFakeLikes(
    guildId,
    postId,
    getFakeLikes(
      guildId,
      postId
    ) + delta,
    staffId
  );
}


function removeFakeLikes(
  guildId,
  postId,
  amount,
  staffId = null
) {

  const delta =
    Math.max(
      0,
      Math.floor(
        Number(
          amount ||
          0
        )
      )
    );

  return setFakeLikes(
    guildId,
    postId,
    Math.max(
      0,
      getFakeLikes(
        guildId,
        postId
      ) - delta
    ),
    staffId
  );
}


function resetFakeLikes(
  guildId,
  postId,
  staffId = null
) {

  return setFakeLikes(
    guildId,
    postId,
    0,
    staffId
  );
}


function countDisplayedLikes(
  guildId,
  postId
) {

  return (
    countLikes(
      guildId,
      postId
    ) +
    getFakeLikes(
      guildId,
      postId
    )
  );
}


function getLikeStats(
  guildId,
  postId
) {

  const real =
    countLikes(
      guildId,
      postId
    );

  const manipulated =
    getFakeLikes(
      guildId,
      postId
    );

  return {
    real,
    manipulated,
    displayed:
      real +
      manipulated
  };
}


function countDisplayedReceivedLikes(
  guildId,
  userId
) {

  const real =
    countReceivedLikes(
      guildId,
      userId
    );

  const manipulated =
    db.prepare(`

      SELECT
        COALESCE(
          SUM(
            b.amount
          ),
          0
        ) AS total

      FROM kurox_like_boosts b

      INNER JOIN kurox_posts p

        ON p.guild_id =
          b.guild_id

        AND p.id =
          b.post_id

      WHERE p.guild_id = ?
        AND p.user_id = ?

    `).get(
      guildId,
      userId
    );

  return (
    real +
    Number(
      manipulated?.total ||
      0
    )
  );
}


function countReceivedLikes(
  guildId,
  userId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_likes l

    INNER JOIN kurox_posts p

      ON p.guild_id = l.guild_id
      AND p.id = l.post_id

    WHERE p.guild_id = ?
      AND p.user_id = ?

  `).get(

    guildId,
    userId

  ).total;
}


/*
==========================================================
                         REPOST
==========================================================
*/

function countReposts(
  guildId,
  postId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_posts

    WHERE guild_id = ?
      AND repost_of = ?

  `).get(

    guildId,
    postId

  ).total;
}


/*
==========================================================
                        SEGUIR
==========================================================
*/

function follow(
  guildId,
  followerId,
  followingId
) {

  if (
    followerId ===
    followingId
  ) {

    return false;
  }


  return db.prepare(`

    INSERT OR IGNORE INTO kurox_follows (

      guild_id,
      follower_id,
      following_id,
      created_at

    )

    VALUES (
      ?, ?, ?, ?
    )

  `).run(

    guildId,
    followerId,
    followingId,

    Date.now()

  ).changes > 0;
}


function unfollow(
  guildId,
  followerId,
  followingId
) {

  return db.prepare(`

    DELETE FROM kurox_follows

    WHERE guild_id = ?
      AND follower_id = ?
      AND following_id = ?

  `).run(

    guildId,
    followerId,
    followingId

  ).changes > 0;
}


function isFollowing(
  guildId,
  followerId,
  followingId
) {

  return Boolean(

    db.prepare(`

      SELECT 1

      FROM kurox_follows

      WHERE guild_id = ?
        AND follower_id = ?
        AND following_id = ?

    `).get(

      guildId,
      followerId,
      followingId

    )

  );
}


function countFollowers(
  guildId,
  userId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_follows

    WHERE guild_id = ?
      AND following_id = ?

  `).get(

    guildId,
    userId

  ).total;
}


function countFollowing(
  guildId,
  userId
) {

  return db.prepare(`

    SELECT COUNT(*) AS total

    FROM kurox_follows

    WHERE guild_id = ?
      AND follower_id = ?

  `).get(

    guildId,
    userId

  ).total;
}


function getFollowers(
  guildId,
  userId,
  limit = 30
) {

  return db.prepare(`

    SELECT
      follower_id AS user_id,
      created_at

    FROM kurox_follows

    WHERE guild_id = ?
      AND following_id = ?

    ORDER BY created_at DESC

    LIMIT ?

  `).all(

    guildId,
    userId,
    limit

  );
}


function getFollowing(
  guildId,
  userId,
  limit = 30
) {

  return db.prepare(`

    SELECT
      following_id AS user_id,
      created_at

    FROM kurox_follows

    WHERE guild_id = ?
      AND follower_id = ?

    ORDER BY created_at DESC

    LIMIT ?

  `).all(

    guildId,
    userId,
    limit

  );
}


/*
==========================================================
                      NOTIFICAÇÕES
==========================================================
*/

function createNotification(
  guildId,
  userId,
  type,
  actorId = null,
  postId = null,
  content = ""
) {

  if (!userId) {
    return null;
  }


  const result =
    db.prepare(`

      INSERT INTO kurox_notifications (

        guild_id,
        user_id,
        type,
        actor_id,

        post_id,
        content,
        read,
        created_at

      )

      VALUES (
        ?, ?, ?, ?,
        ?, ?, 0, ?
      )

    `).run(

      guildId,
      userId,
      type,
      actorId,

      postId,
      content,

      Date.now()

    );


  return Number(
    result.lastInsertRowid
  );
}


function getNotifications(
  guildId,
  userId,
  limit = 20
) {

  return db.prepare(`

    SELECT *

    FROM kurox_notifications

    WHERE guild_id = ?
      AND user_id = ?

    ORDER BY created_at DESC

    LIMIT ?

  `).all(

    guildId,
    userId,
    limit

  );
}


function markAllNotificationsRead(
  guildId,
  userId
) {

  return db.prepare(`

    UPDATE kurox_notifications

    SET read = 1

    WHERE guild_id = ?
      AND user_id = ?
      AND read = 0

  `).run(

    guildId,
    userId

  ).changes;
}


/*
==========================================================
                        HASHTAGS
==========================================================
*/

function replaceHashtags(
  guildId,
  postId,
  tags = []
) {

  const tx =
    db.transaction(
      () => {

        db.prepare(`

          DELETE FROM kurox_hashtags

          WHERE guild_id = ?
            AND post_id = ?

        `).run(

          guildId,
          postId

        );


        const insert =
          db.prepare(`

            INSERT OR IGNORE INTO kurox_hashtags (

              guild_id,
              post_id,
              tag,
              created_at

            )

            VALUES (
              ?, ?, ?, ?
            )

          `);


        const now =
          Date.now();


        for (
          const tag
          of tags
        ) {

          insert.run(

            guildId,
            postId,
            tag,
            now

          );
        }
      }
    );


  tx();
}


function getTrends(
  guildId,
  sinceMs,
  limit = 10
) {

  return db.prepare(`

    SELECT
      tag,
      COUNT(*) AS total

    FROM kurox_hashtags

    WHERE guild_id = ?
      AND created_at >= ?

    GROUP BY LOWER(tag)

    ORDER BY
      total DESC,
      MAX(created_at) DESC

    LIMIT ?

  `).all(

    guildId,
    sinceMs,
    limit

  );
}


/*
==========================================================
                         BUSCA
==========================================================
*/

function searchPosts(
  guildId,
  {
    text = null,
    userId = null,
    hashtag = null,
    limit = 20
  } = {}
) {

  const conditions = [
    "p.guild_id = ?",
    "p.reply_to_post_id IS NULL"
  ];


  const params = [
    guildId
  ];


  if (text) {

    conditions.push(
      "p.content LIKE ? COLLATE NOCASE"
    );


    params.push(
      `%${text}%`
    );
  }


  if (userId) {

    conditions.push(
      "p.user_id = ?"
    );


    params.push(
      userId
    );
  }


  if (hashtag) {

    conditions.push(`

      EXISTS (

        SELECT 1

        FROM kurox_hashtags h

        WHERE h.guild_id = p.guild_id
          AND h.post_id = p.id
          AND h.tag = ?
          COLLATE NOCASE

      )

    `);


    params.push(
      hashtag
    );
  }


  params.push(
    limit
  );


  return db.prepare(`

    SELECT p.*

    FROM kurox_posts p

    WHERE ${conditions.join(" AND ")}

    ORDER BY p.created_at DESC

    LIMIT ?

  `).all(
    ...params
  );
}


/*
==========================================================
                 BAN / SILENCIAMENTO
==========================================================
*/

function setRestriction(
  guildId,
  userId,
  type,
  staffId,
  reason = ""
) {

  return db.prepare(`

    INSERT INTO kurox_bans (

      guild_id,
      user_id,
      type,
      staff_id,
      reason,
      created_at

    )

    VALUES (
      ?, ?, ?, ?, ?, ?
    )

    ON CONFLICT(
      guild_id,
      user_id,
      type
    )

    DO UPDATE SET

      staff_id =
        excluded.staff_id,

      reason =
        excluded.reason,

      created_at =
        excluded.created_at

  `).run(

    guildId,
    userId,
    type,
    staffId,
    reason,

    Date.now()

  ).changes > 0;
}


function removeRestriction(
  guildId,
  userId,
  type
) {

  return db.prepare(`

    DELETE FROM kurox_bans

    WHERE guild_id = ?
      AND user_id = ?
      AND type = ?

  `).run(

    guildId,
    userId,
    type

  ).changes > 0;
}


function getRestriction(
  guildId,
  userId,
  type
) {

  return (

    db.prepare(`

      SELECT *

      FROM kurox_bans

      WHERE guild_id = ?
        AND user_id = ?
        AND type = ?

    `).get(

      guildId,
      userId,
      type

    ) ||

    null

  );
}


function getRestrictions(
  guildId,
  userId
) {

  return db.prepare(`

    SELECT *

    FROM kurox_bans

    WHERE guild_id = ?
      AND user_id = ?

  `).all(

    guildId,
    userId

  );
}


/*
==========================================================
                  ÁRVORE DA PUBLICAÇÃO
==========================================================
*/

function getPostTree(
  guildId,
  postId
) {

  const root =
    getPost(
      guildId,
      postId
    );


  if (!root) {

    return [];
  }


  const posts = [];

  const queue = [
    root
  ];

  const seen =
    new Set();


  while (
    queue.length
  ) {

    const current =
      queue.shift();


    if (
      !current ||
      seen.has(
        current.id
      )
    ) {

      continue;
    }


    seen.add(
      current.id
    );


    posts.push(
      current
    );


    const children =
      getReplies(
        guildId,
        current.id,
        500
      );


    for (
      const child
      of children
    ) {

      queue.push(
        child
      );
    }
  }


  return posts;
}


/*
==========================================================
                     APAGAR POST
==========================================================
*/

function deletePost(
  guildId,
  postId,
  ownerId = null
) {

  const target =
    getPost(
      guildId,
      postId
    );


  if (!target) {

    return {
      deleted: false,
      ids: []
    };
  }


  if (
    ownerId &&
    target.user_id !==
      ownerId
  ) {

    return {
      deleted: false,
      ids: [],
      forbidden: true
    };
  }


  const ids = [];

  const queue = [
    postId
  ];

  const seen =
    new Set();


  while (
    queue.length
  ) {

    const current =
      queue.shift();


    if (
      seen.has(
        current
      )
    ) {

      continue;
    }


    seen.add(
      current
    );


    ids.push(
      current
    );


    const children =
      db.prepare(`

        SELECT id

        FROM kurox_posts

        WHERE guild_id = ?
          AND reply_to_post_id = ?

      `).all(

        guildId,
        current

      );


    for (
      const child
      of children
    ) {

      queue.push(
        child.id
      );
    }
  }


  const tx =
    db.transaction(
      () => {

        const delLikes =
          db.prepare(`

            DELETE FROM kurox_likes

            WHERE guild_id = ?
              AND post_id = ?

          `);


        const delDislikes =
          db.prepare(`

            DELETE FROM kurox_dislikes

            WHERE guild_id = ?
              AND post_id = ?

          `);


        const delLikeBoosts =
          db.prepare(`

            DELETE FROM kurox_like_boosts

            WHERE guild_id = ?
              AND post_id = ?

          `);


        const delTags =
          db.prepare(`

            DELETE FROM kurox_hashtags

            WHERE guild_id = ?
              AND post_id = ?

          `);


        const delNotifs =
          db.prepare(`

            DELETE FROM kurox_notifications

            WHERE guild_id = ?
              AND post_id = ?

          `);


        const delPost =
          db.prepare(`

            DELETE FROM kurox_posts

            WHERE guild_id = ?
              AND id = ?

          `);


        for (
          const id
          of [
            ...ids
          ].reverse()
        ) {

          delLikes.run(
            guildId,
            id
          );


          delDislikes.run(
            guildId,
            id
          );


          delLikeBoosts.run(
            guildId,
            id
          );


          delTags.run(
            guildId,
            id
          );


          delNotifs.run(
            guildId,
            id
          );


          delPost.run(
            guildId,
            id
          );
        }


        db.prepare(`

          UPDATE kurox_profiles

          SET
            pinned_post_id = NULL,
            updated_at = ?

          WHERE guild_id = ?

            AND pinned_post_id IN (
              ${ids
                .map(
                  () => "?"
                )
                .join(",")}
            )

        `).run(

          Date.now(),
          guildId,

          ...ids

        );
      }
    );


  tx();


  return {
    deleted: true,
    ids
  };
}


/*
==========================================================
                      EXPORTAÇÕES
==========================================================
*/

module.exports = {

  dbPath,

  createProfile,
  getProfile,
  getProfileByUsername,
  updateProfile,
  setVerified,
  setPinnedPost,

  createPost,
  setPostDiscordData,
  setPostThread,
  getPost,
  getRootPost,
  getReplies,
  countReplies,
  countThreadReplies,

  getUserPosts,
  countUserPosts,
  getPublicPosts,
  countPublicPosts,
  getFeed,
  countFeed,

  addLike,
  removeLike,
  hasLiked,
  countLikes,

  addDislike,
  removeDislike,
  hasDisliked,
  countDislikes,

  getFakeLikes,
  setFakeLikes,
  addFakeLikes,
  removeFakeLikes,
  resetFakeLikes,
  countDisplayedLikes,
  getLikeStats,

  countReceivedLikes,
  countDisplayedReceivedLikes,
  countReposts,

  follow,
  unfollow,
  isFollowing,
  countFollowers,
  countFollowing,
  getFollowers,
  getFollowing,

  createNotification,
  getNotifications,
  markAllNotificationsRead,

  replaceHashtags,
  getTrends,
  searchPosts,

  setRestriction,
  removeRestriction,
  getRestriction,
  getRestrictions,

  getPostTree,
  deletePost

};