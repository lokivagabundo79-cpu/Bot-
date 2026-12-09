const { Events } = require("discord.js");

const parser = require("./parser");
const characterDb = require("./database");
const forumCharacterDb = require("../ficha-forum/database");
const { getChannelId, isModuleEnabled } = require("../../utils/guild-customization");

const CHARACTER_CHANNEL_ID = null;
const WHITELIST_FORUM_ID = null;
const AUTO_SYNC_MARK = Symbol.for("gakuran.characterSheets.registered");
const processing = new Map();

function characterChannelId(guildId, guild = null) {
  // O canal configurado por servidor sempre tem prioridade. O ID antigo fica
  // somente como fallback para a instalação legada definida por LEGACY_GUILD_ID.
  return getChannelId(guildId, "characters", CHARACTER_CHANNEL_ID);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isCharacterThread(channel) {
  return Boolean(
    channel?.isThread?.() &&
    String(channel.parentId || "") === characterChannelId(channel.guildId, channel.guild)
  );
}

function isCharacterTextChannel(channel) {
  return Boolean(
    channel &&
    !channel.isThread?.() &&
    String(channel.id || "") === characterChannelId(channel.guildId, channel.guild) &&
    channel.isTextBased?.()
  );
}

function isStarterMessage(message) {
  if (!message?.guild) {
    return false;
  }

  if (message.author?.bot) {
    const managed = message.channel?.isThread?.()
      ? forumCharacterDb.getByThread(message.guild.id, message.channel.id)
      : null;
    if (!managed) return false;
  }

  if (isCharacterThread(message.channel)) {
    return String(message.id) === String(message.channel.id);
  }

  return isCharacterTextChannel(message.channel);
}

async function getStarterMessage(thread, attempts = 4) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const starter = await thread.fetchStarterMessage().catch(() => null);

    if (starter) return starter;

    if (attempt < attempts) {
      await delay(1200);
    }
  }

  return null;
}

function buildSourceText(message, threadName = "") {
  const blocks = [];
  const content = String(message?.content || "").trim();

  if (threadName) {
    blocks.push(`Título da postagem: ${threadName}`);
  }

  if (content) {
    blocks.push(content);
  }

  for (const embed of message?.embeds || []) {
    const parts = [];

    if (embed.title) parts.push(embed.title);
    if (embed.description) parts.push(embed.description);

    for (const field of embed.fields || []) {
      parts.push(`${field.name}: ${field.value}`);
    }

    if (parts.length) {
      blocks.push(parts.join("\n"));
    }
  }

  const attachments = [
    ...(message?.attachments?.values?.() || [])
  ]
    .map(attachment => attachment?.url)
    .filter(Boolean);

  if (attachments.length) {
    blocks.push(
      attachments
        .map(url => `Anexo da ficha: ${url}`)
        .join("\n")
    );
  }

  return blocks.join("\n\n").trim();
}

async function syncMessage(
  message,
  { silent = false, force = false } = {}
) {
  if (!message) {
    return { ok: false, reason: "message_not_found" };
  }

  if (message.partial) {
    message = await message.fetch().catch(() => null);
  }

  if (!message?.guild) {
    return { ok: false, reason: "ignored" };
  }

  const thread = isCharacterThread(message.channel)
    ? message.channel
    : null;

  const managedBotRecord =
    message.author?.bot && thread
      ? forumCharacterDb.getByThread(message.guild.id, thread.id)
      : null;

  if (message.author?.bot && !managedBotRecord) {
    return { ok: false, reason: "ignored" };
  }

  if (thread && String(message.id) !== String(thread.id)) {
    return { ok: false, reason: "not_starter" };
  }

  if (!thread && !isCharacterTextChannel(message.channel)) {
    return { ok: false, reason: "wrong_channel" };
  }

  const guildId = message.guild.id;
  const userId = managedBotRecord?.user_id || message.author.id;
  const threadName = thread?.name || "";
  const sourceThreadId = thread?.id || null;
  const sourceChannelId = thread?.parentId || message.channel.id;
  const sourceMessageId = message.id;
  const rawText = buildSourceText(message, threadName);

  const existing = characterDb.getByMessage(
    guildId,
    sourceMessageId
  );

  if (
    !force &&
    existing?.status === "synced" &&
    String(existing.raw_text || "") === rawText &&
    Number(existing.source_edited_at || 0) ===
      Number(message.editedTimestamp || 0)
  ) {
    return {
      ok: true,
      action: "unchanged",
      character: existing,
      source: existing
    };
  }

  if (!rawText || rawText.length < 10) {
    characterDb.markError({
      guildId,
      userId,
      sourceChannelId,
      sourceThreadId,
      sourceMessageId,
      threadName,
      rawText,
      error: "Ficha sem texto suficiente para sincronizar.",
      sourceCreatedAt: message.createdTimestamp,
      sourceEditedAt: message.editedTimestamp
    });

    return { ok: false, reason: "empty" };
  }

  const key = `${guildId}:${sourceMessageId}`;

  if (processing.has(key)) {
    return processing.get(key);
  }

  const job = (async () => {
    try {
      const parsed = managedBotRecord
        ? {
            character_name: managedBotRecord.character_name,
            age: managedBotRecord.age_text || "",
            personality: managedBotRecord.personality || "",
            history: managedBotRecord.lore || "",
            current_context: "",
            skills: "",
            weaknesses: "",
            relationships: "",
            affiliations: managedBotRecord.category_text || "",
            goals: "",
            extra: managedBotRecord.image_url
              ? `Imagem: ${managedBotRecord.image_url}`
              : ""
          }
        : await parser.parseCharacterSheet({
            rawText,
            threadName,
            authorName: message.author?.username || ""
          });

      const saved = characterDb.upsertSource({
        guildId,
        userId,
        sourceChannelId,
        sourceThreadId,
        sourceMessageId,
        threadName,
        rawText,
        parsed,
        status: "synced",
        sourceCreatedAt: message.createdTimestamp,
        sourceEditedAt: message.editedTimestamp
      });

      const character = saved.character || saved.record;

      if (!silent) {
        await message.react("✅").catch(() => null);
      }

      console.log(
        `✅ Personagem sincronizado: ${
          character?.character_name ||
          parsed?.character_name ||
          message.author.username
        } • Discord ${userId} • Personagem #${
          character?.character_id || "?"
        }`
      );

      return {
        ok: true,
        action: saved.action,
        parsed,
        character,
        source: saved.record
      };
    } catch (error) {
      characterDb.markError({
        guildId,
        userId,
        sourceChannelId,
        sourceThreadId,
        sourceMessageId,
        threadName,
        rawText,
        error: error?.message || String(error),
        sourceCreatedAt: message.createdTimestamp,
        sourceEditedAt: message.editedTimestamp
      });

      if (!silent) {
        await message.react("⚠️").catch(() => null);
      }

      console.error(
        `❌ Erro ao sincronizar ficha ${sourceMessageId} de ${userId}:`,
        error
      );

      return {
        ok: false,
        reason: "parse_error",
        error
      };
    } finally {
      processing.delete(key);
    }
  })();

  processing.set(key, job);
  return job;
}

async function syncThread(thread, options = {}) {
  if (!isCharacterThread(thread)) {
    return { ok: false, reason: "wrong_thread" };
  }

  const starter = await getStarterMessage(thread);

  if (!starter) {
    return { ok: false, reason: "starter_not_found" };
  }

  return syncMessage(starter, options);
}

async function fetchAllCharacterThreads(channel) {
  const found = new Map();
  const expectedParentId = characterChannelId(channel.guildId, channel.guild);

  const active = await channel.threads.fetchActive().catch(error => {
    console.error("❌ Não consegui buscar fichas ativas:", error);
    return null;
  });

  if (active?.threads) {
    for (const [id, thread] of active.threads) {
      if (String(thread.parentId || "") === String(expectedParentId)) {
        found.set(id, thread);
      }
    }
  }

  let before = null;
  let pages = 0;

  while (pages < 100) {
    pages += 1;

    const archived = await channel.threads.fetchArchived({
      limit: 100,
      ...(before ? { before } : {})
    }).catch(error => {
      console.error("❌ Não consegui buscar fichas arquivadas:", error);
      return null;
    });

    if (!archived?.threads?.size) break;

    const batch = [...archived.threads.values()];

    for (const thread of batch) {
      if (String(thread.parentId || "") === String(expectedParentId)) {
        found.set(thread.id, thread);
      }
    }

    if (!archived.hasMore) break;

    const oldest = batch[batch.length - 1];
    if (!oldest) break;

    before = oldest.id;
  }

  return [...found.values()].sort(
    (a, b) =>
      Number(a.createdTimestamp || 0) -
      Number(b.createdTimestamp || 0)
  );
}

async function fetchAllMessages(channel) {
  const messages = [];
  let before = null;

  while (true) {
    const batch = await channel.messages.fetch({
      limit: 100,
      ...(before ? { before } : {})
    });

    if (!batch.size) break;

    messages.push(...batch.values());
    before = batch.last()?.id || null;

    if (!before || batch.size < 100) break;
  }

  return messages
    .filter(message => !message.author?.bot)
    .sort(
      (a, b) =>
        Number(a.createdTimestamp || 0) -
        Number(b.createdTimestamp || 0)
    );
}

async function syncAllCharacterSheets(
  guild,
  { onProgress = null } = {}
) {
  const configuredChannelId = characterChannelId(guild.id, guild);
  const channel = await guild.channels
    .fetch(configuredChannelId)
    .catch(() => null);

  if (!channel) {
    throw new Error(
      `Canal de personagens ${configuredChannelId} não encontrado. Configure novamente em /customizarobot → Canais → Fichas de personagem.`
    );
  }

  const summary = {
    found: 0,
    registered: 0,
    updated: 0,
    failed: 0,
    skipped: 0,
    failureReasons: {}
  };

  const handleResult = result => {
    if (result.ok) {
      if (result.action === "created") {
        summary.registered += 1;
      } else if (result.action === "updated") {
        summary.updated += 1;
      } else {
        summary.skipped += 1;
      }
      return;
    }

    if (["starter_not_found", "empty", "ignored"].includes(result.reason)) {
      summary.skipped += 1;
    } else {
      summary.failed += 1;
      const reason = String(result.reason || "unknown");
      summary.failureReasons[reason] =
        Number(summary.failureReasons[reason] || 0) + 1;
    }
  };

  if (
    channel.threads &&
    typeof channel.threads.fetchActive === "function"
  ) {
    const threads = await fetchAllCharacterThreads(channel);
    summary.found = threads.length;

    for (let index = 0; index < threads.length; index += 1) {
      const result = await syncThread(threads[index], { silent: true });
      handleResult(result);

      if (typeof onProgress === "function") {
        await onProgress({
          current: index + 1,
          total: threads.length,
          summary: { ...summary }
        });
      }

      await delay(700);
    }

    return summary;
  }

  if (channel.isTextBased?.()) {
    const messages = await fetchAllMessages(channel);
    summary.found = messages.length;

    for (let index = 0; index < messages.length; index += 1) {
      const result = await syncMessage(messages[index], { silent: true });
      handleResult(result);

      if (typeof onProgress === "function") {
        await onProgress({
          current: index + 1,
          total: messages.length,
          summary: { ...summary }
        });
      }

      await delay(700);
    }

    return summary;
  }

  throw new Error(
    "O canal configurado não suporta fichas em texto ou fórum."
  );
}

async function resyncCharacter(guild, characterId) {
  const character = characterDb.getCharacter(
    guild.id,
    characterId
  );

  if (!character) {
    return { ok: false, reason: "character_not_found" };
  }

  if (character.source_thread_id) {
    const thread = await guild.channels
      .fetch(character.source_thread_id)
      .catch(() => null);

    if (!thread) {
      return { ok: false, reason: "thread_not_found" };
    }

    return syncThread(thread, {
      silent: true,
      force: true
    });
  }

  const channel = await guild.channels
    .fetch(character.source_channel_id)
    .catch(() => null);

  if (!channel?.isTextBased?.()) {
    return { ok: false, reason: "channel_not_found" };
  }

  const message = await channel.messages
    .fetch(character.source_message_id)
    .catch(() => null);

  if (!message) {
    return { ok: false, reason: "message_not_found" };
  }

  return syncMessage(message, {
    silent: true,
    force: true
  });
}

async function resyncUser(guild, userId) {
  const characters = characterDb.listSyncedByUser(
    guild.id,
    userId
  );

  if (!characters.length) {
    return { ok: false, reason: "source_not_found" };
  }

  if (characters.length > 1) {
    return {
      ok: false,
      reason: "multiple_characters",
      characters
    };
  }

  return resyncCharacter(
    guild,
    characters[0].character_id
  );
}

function listUserCharacters(guildId, userId) {
  return characterDb.listSyncedByUser(guildId, userId);
}

function resolveCharacter(guildId, userId, value) {
  return characterDb.resolveCharacter(guildId, userId, value);
}

function registerCharacterSheetEvents(client) {
  if (client[AUTO_SYNC_MARK]) return;

  client[AUTO_SYNC_MARK] = true;

  client.on(Events.ThreadCreate, async thread => {
    if (!isModuleEnabled(thread?.guildId, "characters")) return;
    if (!isCharacterThread(thread)) return;

    await delay(1500);

    await syncThread(thread).catch(error => {
      console.error("❌ Erro no auto-sync de nova ficha:", error);
    });
  });

  client.on(Events.MessageCreate, async message => {
    if (!isModuleEnabled(message?.guildId, "characters")) return;
    if (!isStarterMessage(message)) return;

    await syncMessage(message).catch(error => {
      console.error("❌ Erro no auto-sync de ficha:", error);
    });
  });

  client.on(Events.MessageUpdate, async (_oldMessage, newMessage) => {
    let message = newMessage;

    if (message?.partial) {
      message = await message.fetch().catch(() => null);
    }

    if (!message || !isModuleEnabled(message.guildId, "characters") || !isStarterMessage(message)) return;

    await delay(1000);

    await syncMessage(message).catch(error => {
      console.error("❌ Erro ao atualizar ficha editada:", error);
    });
  });

  client.on(Events.MessageDelete, message => {
    const guildId = message?.guildId;

    if (!guildId || !message?.id) return;

    if (
      isCharacterThread(message.channel) ||
      String(message.channelId || "") === characterChannelId(guildId, message.guild)
    ) {
      characterDb.markDeleted(guildId, message.id);
    }
  });

  client.on(Events.ThreadUpdate, async (oldThread, newThread) => {
    if (!isModuleEnabled(newThread?.guildId, "characters")) return;
    if (!isCharacterThread(newThread)) return;
    if (oldThread?.name === newThread?.name) return;

    await syncThread(newThread, { force: true }).catch(error => {
      console.error(
        "❌ Erro ao atualizar ficha após alteração do título:",
        error
      );
    });
  });

  client.on(Events.ThreadDelete, thread => {
    if (!thread?.guildId || !thread?.id) return;

    // As fichas criadas pelo /ficha ficam registradas em um banco próprio.
    // Se a postagem do fórum for apagada manualmente, marque-a como excluída
    // também no banco para que o jogador possa criar outra imediatamente.
    forumCharacterDb.markDeleted(thread.guildId, thread.id);

    if (String(thread?.parentId || "") !== characterChannelId(thread?.guildId, thread?.guild)) {
      return;
    }

    characterDb.markThreadDeleted(thread.guildId, thread.id);
  });

  console.log(
    "📋 Sincronização de fichas ativa (canal configurável por servidor)."
  );
}

module.exports = {
  CHARACTER_CHANNEL_ID,
  WHITELIST_FORUM_ID,
  characterChannelId,
  registerCharacterSheetEvents,
  syncMessage,
  syncThread,
  syncAllCharacterSheets,
  resyncCharacter,
  resyncUser,
  listUserCharacters,
  resolveCharacter,
  getStats: characterDb.getStats,
  getCharacter: characterDb.getCharacter,
  getLatestByUser: characterDb.getLatestByUser
};
