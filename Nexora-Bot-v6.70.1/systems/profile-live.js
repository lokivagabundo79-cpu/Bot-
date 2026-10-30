const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_live_profiles (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, channel_id)
);
CREATE INDEX IF NOT EXISTS idx_nexora_live_profiles_user
ON nexora_live_profiles(guild_id, user_id, updated_at DESC);
`);

function trackProfileMessage(guildId, userId, channelId, messageId) {
  if (!guildId || !userId || !channelId || !messageId) return false;
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_live_profiles (guild_id, user_id, channel_id, message_id, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id, channel_id) DO UPDATE SET
      message_id = excluded.message_id,
      updated_at = excluded.updated_at
  `).run(String(guildId), String(userId), String(channelId), String(messageId), now);

  // Mantém somente os 5 canais mais recentes por perfil.
  const stale = db.prepare(`
    SELECT channel_id FROM nexora_live_profiles
    WHERE guild_id = ? AND user_id = ?
    ORDER BY updated_at DESC
    LIMIT -1 OFFSET 5
  `).all(String(guildId), String(userId));
  const remove = db.prepare(`
    DELETE FROM nexora_live_profiles
    WHERE guild_id = ? AND user_id = ? AND channel_id = ?
  `);
  for (const row of stale) remove.run(String(guildId), String(userId), String(row.channel_id));
  return true;
}

function untrackProfileMessage(guildId, userId, channelId) {
  return db.prepare(`
    DELETE FROM nexora_live_profiles
    WHERE guild_id = ? AND user_id = ? AND channel_id = ?
  `).run(String(guildId), String(userId), String(channelId)).changes > 0;
}

function listTracked(guildId, userIds = []) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map(String).filter(Boolean))];
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  return db.prepare(`
    SELECT guild_id, user_id, channel_id, message_id, updated_at
    FROM nexora_live_profiles
    WHERE guild_id = ? AND user_id IN (${placeholders})
    ORDER BY updated_at DESC
  `).all(String(guildId), ...ids);
}

async function refreshProfileMessages(guild, userIds, renderProfile, actorId = null) {
  if (!guild || typeof renderProfile !== 'function') return { updated: 0, removed: 0, users: 0 };
  const rows = listTracked(guild.id, userIds);
  if (!rows.length) return { updated: 0, removed: 0, users: 0 };

  const grouped = new Map();
  for (const row of rows) {
    const id = String(row.user_id);
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push(row);
  }

  let updated = 0;
  let removed = 0;
  let users = 0;

  for (const [userId, userRows] of grouped) {
    const member = await guild.members.fetch(userId).catch(() => null);
    const target = member?.user || await guild.client.users.fetch(userId).catch(() => null);
    if (!target) {
      for (const row of userRows) {
        if (untrackProfileMessage(guild.id, userId, row.channel_id)) removed += 1;
      }
      continue;
    }

    let payload;
    try {
      payload = await renderProfile({ guild, target, actorId: actorId || guild.client.user?.id || userId });
    } catch {
      continue;
    }
    users += 1;

    for (const row of userRows) {
      const channel = guild.channels.cache.get(String(row.channel_id)) || await guild.channels.fetch(String(row.channel_id)).catch(() => null);
      if (!channel?.isTextBased?.() || !channel.messages?.fetch) {
        if (untrackProfileMessage(guild.id, userId, row.channel_id)) removed += 1;
        continue;
      }
      const message = await channel.messages.fetch(String(row.message_id)).catch(() => null);
      if (!message) {
        if (untrackProfileMessage(guild.id, userId, row.channel_id)) removed += 1;
        continue;
      }
      const ok = await message.edit(payload).then(() => true).catch(() => false);
      if (ok) {
        updated += 1;
        trackProfileMessage(guild.id, userId, row.channel_id, row.message_id);
      }
    }
  }

  return { updated, removed, users };
}

module.exports = {
  trackProfileMessage,
  untrackProfileMessage,
  listTracked,
  refreshProfileMessages
};
