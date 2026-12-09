const {
  Events,
  EmbedBuilder
} = require("discord.js");

const { getChannelId } = require("../utils/guild-customization");

const MESSAGE_LOG_CHANNEL_ID = null;
const SAKURA_COLOR = 0xFCD1D7;

function cut(text, max = 1000) {
  if (!text) return "*Sem conteúdo de texto*";

  const value = String(text);

  return value.length > max
    ? value.slice(0, max - 3) + "..."
    : value;
}

function attachmentText(message) {
  if (!message?.attachments?.size) {
    return null;
  }

  return [...message.attachments.values()]
    .map(attachment => attachment.url)
    .slice(0, 5)
    .join("\n");
}

function messageLogChannelId(guildId) {
  return getChannelId(guildId, "message_logs", MESSAGE_LOG_CHANNEL_ID);
}

// Logs não configurados são opcionais: não inundar o console com "null".
// Se o canal realmente configurado sumiu ou perdeu acesso, avisar uma vez por guild/canal.
const warnedMissingLogChannels = new Set();
function warnMissingLogChannel(guildId) {
  const configured = messageLogChannelId(guildId);
  if (!configured) return;
  const key = `${guildId}:${configured}`;
  if (warnedMissingLogChannels.has(key)) return;
  warnedMissingLogChannels.add(key);
  console.warn(`⚠️ Canal de logs de mensagem indisponível no servidor ${guildId}. Reconfigure o vínculo na Dashboard → Canais.`);
}

async function getLogChannel(client, guildId) {
  const channelId = messageLogChannelId(guildId);
  if (!channelId) return null;

  const cached =
    client.channels.cache.get(
      channelId
    );

  if (
    cached?.isTextBased?.()
  ) {
    return cached;
  }

  const fetched =
    await client.channels
      .fetch(
        channelId
      )
      .catch(
        () => null
      );

  return fetched?.isTextBased?.()
    ? fetched
    : null;
}

function shouldIgnore(message) {
  if (!message) {
    return true;
  }

  if (!message.guild) {
    return true;
  }

  if (
    message.channelId ===
    messageLogChannelId(message.guildId)
  ) {
    return true;
  }

  if (
    message.author?.bot ||
    message.webhookId
  ) {
    return true;
  }

  return false;
}

async function sendEditLog(
  client,
  oldMessage,
  newMessage
) {
  try {
    if (
      shouldIgnore(newMessage) ||
      shouldIgnore(oldMessage)
    ) {
      return;
    }

    const before =
      oldMessage.content ?? "";

    const after =
      newMessage.content ?? "";

    if (
      before === after
    ) {
      return;
    }

    const logChannel =
      await getLogChannel(client, newMessage.guildId);

    if (!logChannel) {
      warnMissingLogChannel(newMessage.guildId);
      return;
    }

    const author =
      newMessage.author ||
      oldMessage.author;

    const embed =
      new EmbedBuilder()
        .setColor(
          SAKURA_COLOR
        )
        .setTitle(
          "📝・MENSAGEM EDITADA"
        )
        .setAuthor({
          name:
            author?.tag ||
            author?.username ||
            "Usuário desconhecido",
          iconURL:
            author?.displayAvatarURL?.() ||
            undefined
        })
        .addFields(
          {
            name:
              "👤 Autor",
            value:
              author
                ? `${author} \`${author.id}\``
                : "Desconhecido"
          },
          {
            name:
              "📍 Canal",
            value:
              `${newMessage.channel}`
          },
          {
            name:
              "✏️ Antes",
            value:
              cut(before)
          },
          {
            name:
              "✅ Depois",
            value:
              cut(after)
          }
        )
        .setFooter({
          text:
            `ID da mensagem: ${newMessage.id}`
        })
        .setTimestamp();

    if (
      newMessage.url
    ) {
      embed.setURL(
        newMessage.url
      );
    }

    const attachments =
      attachmentText(newMessage);

    if (attachments) {
      embed.addFields({
        name:
          "📎 Anexos",
        value:
          cut(
            attachments,
            1000
          )
      });
    }

    await logChannel.send({
      embeds: [embed]
    });

  } catch (error) {
    console.error(
      "❌ Erro no log de mensagem editada:",
      error
    );
  }
}

async function sendDeleteLog(
  client,
  message
) {
  try {
    if (
      shouldIgnore(message)
    ) {
      return;
    }

    const logChannel =
      await getLogChannel(client, message.guildId);

    if (!logChannel) {
      warnMissingLogChannel(message.guildId);
      return;
    }

    const author =
      message.author;

    const embed =
      new EmbedBuilder()
        .setColor(
          SAKURA_COLOR
        )
        .setTitle(
          "🗑️・MENSAGEM APAGADA"
        )
        .setAuthor({
          name:
            author?.tag ||
            author?.username ||
            "Usuário desconhecido",
          iconURL:
            author?.displayAvatarURL?.() ||
            undefined
        })
        .addFields(
          {
            name:
              "👤 Autor",
            value:
              author
                ? `${author} \`${author.id}\``
                : "Desconhecido"
          },
          {
            name:
              "📍 Canal",
            value:
              `${message.channel}`
          },
          {
            name:
              "💬 Mensagem",
            value:
              cut(
                message.content
              )
          }
        )
        .setFooter({
          text:
            `ID da mensagem: ${message.id}`
        })
        .setTimestamp();

    const attachments =
      attachmentText(message);

    if (attachments) {
      embed.addFields({
        name:
          "📎 Anexos",
        value:
          cut(
            attachments,
            1000
          )
      });
    }

    await logChannel.send({
      embeds: [embed]
    });

  } catch (error) {
    console.error(
      "❌ Erro no log de mensagem apagada:",
      error
    );
  }
}

function setupMessageLogs(client) {
  if (
    client.__messageLogsSetup
  ) {
    return;
  }

  client.__messageLogsSetup =
    true;

  client.on(
    Events.MessageUpdate,
    async (
      oldMessage,
      newMessage
    ) => {
      await sendEditLog(
        client,
        oldMessage,
        newMessage
      );
    }
  );

  client.on(
    Events.MessageDelete,
    async message => {
      await sendDeleteLog(
        client,
        message
      );
    }
  );

  client.once(
    Events.ClientReady,
    () => {
      console.log("📝 Sistema de logs de mensagens carregado (destino configurável por servidor).");
    }
  );
}

module.exports = {
  setupMessageLogs,
  MESSAGE_LOG_CHANNEL_ID
};
