require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, "pontos.db");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

function getAnalytics(guildId, days = 7) {
  const safeDays = Math.max(1, Math.min(90, Number(days) || 7));
  const since = Date.now() - safeDays * 24 * 60 * 60 * 1000;
  const gid = String(guildId);

  const count = (table, extra = "") => {
    try {
      return Number(db.prepare(`SELECT COUNT(*) AS total FROM ${table} WHERE guild_id = ? AND created_at >= ? ${extra}`).get(gid, since)?.total || 0);
    } catch { return 0; }
  };

  const totals = {
    posts: count("kurogram_posts"),
    likes: count("kurogram_likes"),
    comments: count("kurogram_comments"),
    follows: count("kurogram_follows")
  };

  const topPosts = db.prepare(`
    SELECT p.id, p.user_id, p.caption, p.created_at,
           COUNT(DISTINCT l.id) AS likes,
           COUNT(DISTINCT c.id) AS comments
    FROM kurogram_posts p
    LEFT JOIN kurogram_likes l ON l.guild_id = p.guild_id AND l.post_id = p.id
    LEFT JOIN kurogram_comments c ON c.guild_id = p.guild_id AND c.post_id = p.id
    WHERE p.guild_id = ? AND p.created_at >= ?
    GROUP BY p.id
    ORDER BY (COUNT(DISTINCT l.id) + COUNT(DISTINCT c.id) * 2) DESC, p.created_at DESC
    LIMIT 5
  `).all(gid, since).map(row => ({ ...row, likes: Number(row.likes || 0), comments: Number(row.comments || 0) }));

  const creators = db.prepare(`
    SELECT p.user_id,
           COUNT(DISTINCT p.id) AS posts,
           COUNT(DISTINCT l.id) AS likes,
           COUNT(DISTINCT c.id) AS comments
    FROM kurogram_posts p
    LEFT JOIN kurogram_likes l ON l.guild_id = p.guild_id AND l.post_id = p.id
    LEFT JOIN kurogram_comments c ON c.guild_id = p.guild_id AND c.post_id = p.id
    WHERE p.guild_id = ? AND p.created_at >= ?
    GROUP BY p.user_id
    ORDER BY (COUNT(DISTINCT l.id) + COUNT(DISTINCT c.id) * 2 + COUNT(DISTINCT p.id) * 3) DESC
    LIMIT 5
  `).all(gid, since).map(row => ({ ...row, posts: Number(row.posts || 0), likes: Number(row.likes || 0), comments: Number(row.comments || 0) }));

  const allTime = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM kurogram_profiles WHERE guild_id = ?) AS profiles,
      (SELECT COUNT(*) FROM kurogram_posts WHERE guild_id = ?) AS posts,
      (SELECT COUNT(*) FROM kurogram_likes WHERE guild_id = ?) AS likes,
      (SELECT COUNT(*) FROM kurogram_comments WHERE guild_id = ?) AS comments,
      (SELECT COUNT(*) FROM kurogram_follows WHERE guild_id = ?) AS follows
  `).get(gid, gid, gid, gid, gid);

  return { days: safeDays, since, totals, topPosts, creators, allTime: Object.fromEntries(Object.entries(allTime || {}).map(([k, v]) => [k, Number(v || 0)])) };
}

module.exports = { getAnalytics };
