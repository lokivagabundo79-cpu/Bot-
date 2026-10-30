const db = require('../../database');
const { sendKurogramAdminLog } = require('./service');

const MAX_VALUE = 1_000_000;

function clampAmount(value, { allowZero = true } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (n < (allowZero ? 0 : 1) || n > MAX_VALUE) return null;
  return n;
}

function searchProfiles(guildId, query = '', limit = 50) {
  return db.kurogramListProfiles(guildId, { query, limit });
}

function guildStats(guildId) {
  return db.kurogramGetGuildStats(guildId);
}

function profileDetail(guildId, userId) {
  const profile = db.kurogramGetProfile(guildId, userId);
  if (!profile) return null;
  return {
    profile,
    likes: db.kurogramGetProfileLikeStats(guildId, userId),
    followers: db.kurogramGetProfileFollowerStats(guildId, userId),
    posts: db.kurogramGetUserPosts(guildId, userId, 25).map(post => ({
      ...post,
      likeStats: db.kurogramGetLikeStats(guildId, post.id)
    }))
  };
}

function postDetail(guildId, postId) {
  const post = db.kurogramGetPost(guildId, postId);
  if (!post) return null;
  return {
    post,
    likeStats: db.kurogramGetLikeStats(guildId, postId)
  };
}

function adjustProfileLikes(guildId, userId, action, amount, actorId) {
  const profile = db.kurogramGetProfile(guildId, userId);
  if (!profile) throw new Error('Perfil do Kurogram não encontrado.');

  const before = db.kurogramGetProfileLikeStats(guildId, userId);
  const normalized = String(action || '').toLowerCase();

  if (normalized === 'auto') {
    db.kurogramResetProfileLikeOverride(guildId, userId);
  } else if (normalized === 'zero') {
    db.kurogramSetProfileLikeOverride(guildId, userId, 0, actorId);
  } else {
    const parsed = clampAmount(amount, { allowZero: normalized === 'set' });
    if (parsed === null) throw new Error('Quantidade inválida. Use um número inteiro entre 0 e 1.000.000.');

    if (normalized === 'set') {
      db.kurogramSetProfileLikeOverride(guildId, userId, parsed, actorId);
    } else if (normalized === 'add') {
      db.kurogramSetProfileLikeOverride(guildId, userId, Math.min(MAX_VALUE, before.displayed + parsed), actorId);
    } else if (normalized === 'remove') {
      db.kurogramSetProfileLikeOverride(guildId, userId, Math.max(0, before.displayed - parsed), actorId);
    } else {
      throw new Error('Ação de likes inválida.');
    }
  }

  return { before, after: db.kurogramGetProfileLikeStats(guildId, userId), profile };
}

function adjustPostLikes(guildId, postId, action, amount, actorId) {
  const post = db.kurogramGetPost(guildId, postId);
  if (!post) throw new Error('Publicação do Kurogram não encontrada.');

  const before = db.kurogramGetLikeStats(guildId, postId);
  const normalized = String(action || '').toLowerCase();

  if (normalized === 'zero') {
    db.kurogramResetFakeLikes(guildId, postId, actorId);
  } else {
    const parsed = clampAmount(amount, { allowZero: ['set', 'total'].includes(normalized) });
    if (parsed === null) throw new Error('Quantidade inválida. Use um número inteiro entre 0 e 1.000.000.');

    if (normalized === 'add') db.kurogramAddFakeLikes(guildId, postId, parsed, actorId);
    else if (normalized === 'remove') db.kurogramRemoveFakeLikes(guildId, postId, parsed, actorId);
    else if (normalized === 'set') db.kurogramSetFakeLikes(guildId, postId, parsed, actorId);
    else if (normalized === 'total') db.kurogramSetFakeLikes(guildId, postId, Math.max(0, parsed - before.real), actorId);
    else throw new Error('Ação de likes inválida.');
  }

  return { before, after: db.kurogramGetLikeStats(guildId, postId), post };
}

async function cleanupDiscordPosts(guild, posts) {
  let messagesDeleted = 0;
  let threadsDeleted = 0;

  for (const post of posts || []) {
    if (post.thread_id) {
      const thread = guild.channels.cache.get(post.thread_id) || await guild.channels.fetch(post.thread_id).catch(() => null);
      if (thread?.isThread?.()) {
        const ok = await thread.delete('Perfil removido pelo Admin Web do Kurogram').then(() => true).catch(() => false);
        if (ok) threadsDeleted += 1;
      }
    }

    if (post.channel_id && post.message_id) {
      const channel = guild.channels.cache.get(post.channel_id) || await guild.channels.fetch(post.channel_id).catch(() => null);
      if (channel?.isTextBased?.() && channel.messages) {
        const message = await channel.messages.fetch(post.message_id).catch(() => null);
        if (message) {
          const ok = await message.delete().then(() => true).catch(() => false);
          if (ok) messagesDeleted += 1;
        }
      }
    }
  }

  return { messagesDeleted, threadsDeleted };
}

async function deleteProfile(guild, userId) {
  const profile = db.kurogramGetProfile(guild.id, userId);
  if (!profile) throw new Error('Perfil do Kurogram não encontrado.');
  const posts = db.kurogramGetUserPosts(guild.id, userId, 1000);
  const cleanup = await cleanupDiscordPosts(guild, posts);
  const result = db.kurogramDeleteProfile(guild.id, userId);
  return { profile, cleanup, result };
}

async function logWebAction(guild, actor, { action, targetId = null, details = [], color = null } = {}) {
  return sendKurogramAdminLog(guild, { action, staff: actor, targetId, details, color }).catch(() => false);
}

module.exports = {
  MAX_VALUE,
  guildStats,
  searchProfiles,
  profileDetail,
  postDetail,
  adjustProfileLikes,
  adjustPostLikes,
  deleteProfile,
  logWebAction
};
