require("dotenv").config({ quiet: true });

const fs = require("node:fs");
const path = require("node:path");

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("../utils/database-path");

const SAKURA_COLOR = 0xFCD1D7;
const { getChannelId } = require("../utils/guild-customization");

const SUGGESTION_CHANNEL_ID = null;

function suggestionChannelId(guildId) {
  return getChannelId(guildId, "suggestions", SUGGESTION_CHANNEL_ID);
}

// URLs opcionais para deixar o painel mais bonito.
// Pode usar link CDN do Discord, Imgur, Postimages etc.
const PANEL_IMAGE_URL = "";
const PANEL_THUMBNAIL_URL = "";

const DB_PATH = resolveDatabasePath();

const DB_DIR = path.dirname(DB_PATH);

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    author_user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDENTE',
    anonymous INTEGER NOT NULL DEFAULT 0,
    channel_id TEXT,
    message_id TEXT,
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER,
    reviewed_by TEXT,
    review_note TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_suggestions_guild
  ON suggestions (guild_id, status, created_at);

  CREATE INDEX IF NOT EXISTS idx_suggestions_author
  ON suggestions (guild_id, author_user_id, created_at);
`);


// Migração para bancos que já possuíam a tabela suggestions
// antes da opção de anonimato existir.
const suggestionColumns =
  db.prepare(`PRAGMA table_info(suggestions)`).all();

if (
  !suggestionColumns.some(
    column => column.name === "anonymous"
  )
) {
  db.exec(`
    ALTER TABLE suggestions
    ADD COLUMN anonymous INTEGER NOT NULL DEFAULT 0
  `);
}

function now() {
  return Date.now();
}

function discordTime(ms, style = "f") {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

function suggestionCode(id) {
  return `SUG-${String(id).padStart(4, "0")}`;
}

function statusText(status) {
  const map = {
    PENDENTE: "🟡 Aguardando análise",
    ANALISE: "🔎 Em análise",
    APROVADA: "✅ Aprovada",
    RECUSADA: "❌ Recusada"
  };

  return map[status] || status;
}

function isStaff(member) {
  if (!member) return false;

  return (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild)
  );
}

function getSuggestion(guildId, id) {
  return db.prepare(`
    SELECT *
    FROM suggestions
    WHERE guild_id = ?
      AND id = ?
    LIMIT 1
  `).get(
    String(guildId),
    Number(id)
  ) || null;
}

async function getSuggestionChannel(guild) {
  const channelId = suggestionChannelId(guild?.id);
  return (
    guild.channels.cache.get(channelId) ||
    await guild.channels.fetch(channelId).catch(() => null)
  );
}

function buildPanelEmbed(customImageUrl = null) {
  const embed = new EmbedBuilder()
    .setColor(SAKURA_COLOR)
    .setTitle("💡・CENTRAL DE SUGESTÕES")
    .setDescription(
      [
        "Tem alguma ideia para melhorar o **Gakuran RP: Impact BR**?",
        "",
        "Sua opinião ajuda a moldar o servidor. Envie sugestões de sistemas, eventos, regras, organização, qualidade de vida e qualquer melhoria que possa fortalecer a comunidade.",
        "",
        "### 📌 COMO ENVIAR",
        "• Clique em **Enviar sugestão** ou **Enviar anônima**.",
        "• Informe um **título** curto e direto.",
        "• Explique sua **sugestão** com clareza.",
        "• No modo anônimo, seu nome não aparece para os membros.",
        "• A Staff ainda poderá identificar o autor caso seja necessário para moderação.",
        "• Após o envio, a sugestão ficará registrada neste canal para análise.",
        "",
        "### ✅ DICAS",
        "• Seja objetivo e detalhado.",
        "• Se puder, explique como sua ideia ajudaria o servidor.",
        "• Evite sugestões repetidas.",
        "",
        "### ⚠️ IMPORTANTE",
        "Sugestões ofensivas, sem nexo, provocativas ou sem relação com o servidor poderão ser recusadas."
      ].join("\n")
    )
    .setFooter({
      text: "GAKURAN RP: IMPACT BR • Sugestões"
    });

  if (PANEL_THUMBNAIL_URL) {
    embed.setThumbnail(PANEL_THUMBNAIL_URL);
  }

  if (customImageUrl) {
    embed.setImage(customImageUrl);
  } else if (PANEL_IMAGE_URL) {
    embed.setImage(PANEL_IMAGE_URL);
  }

  return embed;
}

function buildPanelButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("sugestao_abrir_modal")
      .setLabel("Enviar sugestão")
      .setEmoji("💡")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("sugestao_abrir_modal_anonima")
      .setLabel("Enviar anônima")
      .setEmoji("🥷")
      .setStyle(ButtonStyle.Secondary)
  );
}

function buildSuggestionButtons(suggestion) {
  const finished =
    ["APROVADA", "RECUSADA"].includes(suggestion.status);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sugestao_analisar_${suggestion.id}`)
      .setLabel("Analisar")
      .setEmoji("🔎")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(finished || suggestion.status === "ANALISE"),

    new ButtonBuilder()
      .setCustomId(`sugestao_aprovar_${suggestion.id}`)
      .setLabel("Aprovar")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success)
      .setDisabled(finished),

    new ButtonBuilder()
      .setCustomId(`sugestao_recusar_${suggestion.id}`)
      .setLabel("Recusar")
      .setEmoji("❌")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(finished)
  );

  if (suggestion.anonymous) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`sugestao_autor_${suggestion.id}`)
        .setLabel("Ver autor")
        .setEmoji("🔒")
        .setStyle(ButtonStyle.Secondary)
    );
  }

  return row;
}

function buildSuggestionEmbed(suggestion) {
  const embed = new EmbedBuilder()
    .setColor(SAKURA_COLOR)
    .setTitle(`💡 ${suggestion.title}`)
    .setDescription(
      [
        `🆔 **ID:** \`${suggestionCode(suggestion.id)}\``,
        suggestion.anonymous
          ? "🥷 **Autor:** `#Anônima`"
          : `👤 **Autor:** <@${suggestion.author_user_id}>`,
        `📅 **Enviado:** ${discordTime(suggestion.created_at)}`,
        "",
        "### 📝 SUGESTÃO",
        suggestion.content,
        "",
        "### 📋 SITUAÇÃO",
        `**${statusText(suggestion.status)}**`
      ].join("\n")
    )
    .setFooter({
      text: `GAKURAN RP: IMPACT BR • ${suggestionCode(suggestion.id)}`
    })
    .setTimestamp(new Date(suggestion.created_at));

  if (PANEL_THUMBNAIL_URL) {
    embed.setThumbnail(PANEL_THUMBNAIL_URL);
  }

  if (suggestion.reviewed_at && suggestion.reviewed_by) {
    embed.addFields({
      name: "👮 ANÁLISE DA STAFF",
      value: [
        `Responsável: <@${suggestion.reviewed_by}>`,
        `Data: ${discordTime(suggestion.reviewed_at)}`,
        suggestion.review_note
          ? `Observação: ${suggestion.review_note}`
          : null
      ].filter(Boolean).join("\n")
    });
  }

  return embed;
}

async function updateSuggestionMessage(guild, suggestion) {
  if (!suggestion.channel_id || !suggestion.message_id) {
    return;
  }

  const channel =
    guild.channels.cache.get(suggestion.channel_id) ||
    await guild.channels.fetch(suggestion.channel_id).catch(() => null);

  if (!channel?.isTextBased?.()) {
    return;
  }

  const message =
    await channel.messages
      .fetch(suggestion.message_id)
      .catch(() => null);

  if (!message) {
    return;
  }

  await message.edit({
    embeds: [buildSuggestionEmbed(suggestion)],
    components: [buildSuggestionButtons(suggestion)]
  }).catch(() => null);
}

async function notifyAuthor(guild, suggestion, text) {
  const user =
    await guild.client.users
      .fetch(suggestion.author_user_id)
      .catch(() => null);

  if (!user) {
    return;
  }

  await user.send({
    embeds: [
      new EmbedBuilder()
        .setColor(SAKURA_COLOR)
        .setTitle(
          `💡 Atualização da sugestão • ${suggestionCode(suggestion.id)}`
        )
        .setDescription(text)
        .addFields({
          name: "Sugestão",
          value: `**${suggestion.title}**`
        })
        .setFooter({
          text: "GAKURAN RP: IMPACT BR"
        })
        .setTimestamp()
    ]
  }).catch(() => null);
}

const data =
  new SlashCommandBuilder()
    .setName("sugestoes")
    .setDescription("Sistema de sugestões do servidor.")

    .addSubcommand(
      sub =>
        sub
          .setName("painel")
          .setDescription("Envia o painel oficial de sugestões.")
          .addAttachmentOption(
            option =>
              option
                .setName("imagem")
                .setDescription("Imagem/banner grande do painel.")
                .setRequired(false)
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName("minhas")
          .setDescription("Mostra suas últimas sugestões.")
    )

    .addSubcommand(
      sub =>
        sub
          .setName("ver")
          .setDescription("Visualiza uma sugestão pelo ID.")
          .addIntegerOption(
            option =>
              option
                .setName("id")
                .setDescription("ID da sugestão.")
                .setRequired(true)
                .setMinValue(1)
          )
    );

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: "❌ Use este comando dentro do servidor.",
      flags: MessageFlags.Ephemeral
    });
  }

  const sub = interaction.options.getSubcommand();

  if (sub === "painel") {
    if (!isStaff(interaction.member)) {
      return interaction.reply({
        content: "❌ Apenas a Staff pode criar o painel de sugestões.",
        flags: MessageFlags.Ephemeral
      });
    }

    const channel =
      await getSuggestionChannel(interaction.guild);

    if (!channel?.isTextBased?.()) {
      return interaction.reply({
        content:
          `❌ Não encontrei o canal de sugestões <#${suggestionChannelId(interaction.guildId)}>.`,
        flags: MessageFlags.Ephemeral
      });
    }

    const panelImage =
      interaction.options.getAttachment("imagem");

    if (
      panelImage &&
      panelImage.contentType &&
      !panelImage.contentType.startsWith("image/")
    ) {
      return interaction.reply({
        content:
          "❌ O arquivo enviado em `imagem` precisa ser uma imagem.",
        flags:
          MessageFlags.Ephemeral
      });
    }

    const payload = {
      embeds: [],
      components: [buildPanelButtons()]
    };

    if (panelImage) {
      const extensionMatch =
        String(panelImage.name || "").match(/\.[a-zA-Z0-9]+$/);

      const extension =
        extensionMatch
          ? extensionMatch[0]
          : ".png";

      const fileName =
        `sugestoes-banner${extension}`;

      payload.files = [
        {
          attachment: panelImage.url,
          name: fileName
        }
      ];

      payload.embeds = [
        buildPanelEmbed(
          `attachment://${fileName}`
        )
      ];
    } else {
      payload.embeds = [
        buildPanelEmbed()
      ];
    }

    await channel.send(payload);

    return interaction.reply({
      content:
        panelImage
          ? `✅ Painel com imagem enviado em <#${suggestionChannelId(interaction.guildId)}>.`
          : `✅ Painel enviado em <#${suggestionChannelId(interaction.guildId)}>.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "minhas") {
    const rows =
      db.prepare(`
        SELECT *
        FROM suggestions
        WHERE guild_id = ?
          AND author_user_id = ?
        ORDER BY id DESC
        LIMIT 10
      `).all(
        interaction.guildId,
        interaction.user.id
      );

    if (!rows.length) {
      return interaction.reply({
        content:
          "💡 Você ainda não enviou nenhuma sugestão.",
        flags: MessageFlags.Ephemeral
      });
    }

    const description =
      rows.map(
        row =>
          [
            `**${suggestionCode(row.id)} — ${row.title}**`,
            `${row.anonymous ? "🥷 Anônima • " : ""}${statusText(row.status)} • ${discordTime(row.created_at, "d")}`
          ].join("\n")
      ).join("\n\n");

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(SAKURA_COLOR)
          .setTitle("💡 SUAS SUGESTÕES")
          .setDescription(description)
          .setFooter({
            text: "Mostrando até 10 sugestões"
          })
          .setTimestamp()
      ],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "ver") {
    const id =
      interaction.options.getInteger("id", true);

    const suggestion =
      getSuggestion(interaction.guildId, id);

    if (!suggestion) {
      return interaction.reply({
        content:
          "❌ Sugestão não encontrada.",
        flags: MessageFlags.Ephemeral
      });
    }

    if (
      suggestion.author_user_id !== interaction.user.id &&
      !isStaff(interaction.member)
    ) {
      return interaction.reply({
        content:
          "❌ Você não pode visualizar essa sugestão.",
        flags: MessageFlags.Ephemeral
      });
    }

    const embed =
      buildSuggestionEmbed(suggestion);

    if (
      suggestion.anonymous &&
      isStaff(interaction.member)
    ) {
      embed.addFields({
        name: "🔒 INFORMAÇÃO INTERNA",
        value:
          `Autor real: <@${suggestion.author_user_id}>\n-# Visível apenas nesta consulta da Staff.`
      });
    }

    return interaction.reply({
      embeds: [embed],
      flags: MessageFlags.Ephemeral
    });
  }
}

async function handleButton(interaction) {
  if (!interaction.customId?.startsWith("sugestao_")) {
    return false;
  }

  if (
    interaction.customId === "sugestao_abrir_modal" ||
    interaction.customId === "sugestao_abrir_modal_anonima"
  ) {
    const anonymous =
      interaction.customId === "sugestao_abrir_modal_anonima";

    const modal =
      new ModalBuilder()
        .setCustomId(
          anonymous
            ? "sugestao_enviar_modal_anonima"
            : "sugestao_enviar_modal"
        )
        .setTitle(
          anonymous
            ? "Criar sugestão anônima"
            : "Criar sugestão"
        );

    const titleInput =
      new TextInputBuilder()
        .setCustomId("sugestao_titulo")
        .setLabel("Título")
        .setPlaceholder(
          "Ex.: Melhorar sistema de clubes"
        )
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMinLength(3)
        .setMaxLength(100);

    const contentInput =
      new TextInputBuilder()
        .setCustomId("sugestao_conteudo")
        .setLabel("Sugestão")
        .setPlaceholder("Explique sua ideia...")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMinLength(10)
        .setMaxLength(2000);

    modal.addComponents(
      new ActionRowBuilder().addComponents(titleInput),
      new ActionRowBuilder().addComponents(contentInput)
    );

    await interaction.showModal(modal);
    return true;
  }

  const authorMatch =
    interaction.customId.match(
      /^sugestao_autor_(\d+)$/
    );

  if (authorMatch) {
    if (!isStaff(interaction.member)) {
      await interaction.reply({
        content:
          "❌ Apenas a Staff pode visualizar o autor de uma sugestão anônima.",
        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const id =
      Number(authorMatch[1]);

    const suggestion =
      getSuggestion(
        interaction.guildId,
        id
      );

    if (!suggestion) {
      await interaction.reply({
        content:
          "❌ Sugestão não encontrada.",
        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    // Também atualiza a mensagem pública para garantir que
    // sugestões anônimas antigas não exibam o autor real.
    if (suggestion.anonymous) {
      await updateSuggestionMessage(
        interaction.guild,
        suggestion
      );
    }

    if (!suggestion.anonymous) {
      await interaction.reply({
        content:
          `👤 O autor desta sugestão já é público: <@${suggestion.author_user_id}>`,
        flags:
          MessageFlags.Ephemeral,
        allowedMentions: {
          parse: []
        }
      });

      return true;
    }

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(SAKURA_COLOR)
          .setTitle(
            `🔒 AUTOR DA SUGESTÃO • ${suggestionCode(suggestion.id)}`
          )
          .setDescription(
            [
              "Esta informação é visível apenas para a Staff.",
              "",
              `🥷 **Exibido publicamente como:** \`#Anônima\``,
              `👤 **Autor real:** <@${suggestion.author_user_id}>`,
              `🆔 **ID do usuário:** \`${suggestion.author_user_id}\``
            ].join("\n")
          )
          .setFooter({
            text:
              "GAKURAN RP: IMPACT BR • Informação interna"
          })
          .setTimestamp()
      ],
      flags:
        MessageFlags.Ephemeral,
      allowedMentions: {
        parse: []
      }
    });

    return true;
  }

  const match =
    interaction.customId.match(
      /^sugestao_(analisar|aprovar|recusar)_(\d+)$/
    );

  if (!match) {
    return false;
  }

  if (!isStaff(interaction.member)) {
    await interaction.reply({
      content:
        "❌ Apenas a Staff pode analisar sugestões.",
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  const action = match[1];
  const id = Number(match[2]);

  let suggestion =
    getSuggestion(interaction.guildId, id);

  if (!suggestion) {
    await interaction.reply({
      content: "❌ Sugestão não encontrada.",
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (
    ["APROVADA", "RECUSADA"].includes(suggestion.status)
  ) {
    await interaction.reply({
      content:
        `⚠️ Essa sugestão já foi encerrada como **${statusText(suggestion.status)}**.`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  const timestamp = now();

  if (action === "analisar") {
    db.prepare(`
      UPDATE suggestions
      SET
        status = 'ANALISE',
        reviewed_at = ?,
        reviewed_by = ?,
        review_note = ?
      WHERE guild_id = ?
        AND id = ?
    `).run(
      timestamp,
      interaction.user.id,
      "A Staff iniciou a análise desta sugestão.",
      interaction.guildId,
      id
    );

    suggestion =
      getSuggestion(interaction.guildId, id);

    await updateSuggestionMessage(
      interaction.guild,
      suggestion
    );

    await notifyAuthor(
      interaction.guild,
      suggestion,
      "🔎 Sua sugestão entrou em **análise pela Staff**."
    );

    await interaction.reply({
      content:
        `🔎 **${suggestionCode(id)}** marcada como em análise.`,
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  if (action === "aprovar") {
    db.prepare(`
      UPDATE suggestions
      SET
        status = 'APROVADA',
        reviewed_at = ?,
        reviewed_by = ?,
        review_note = ?
      WHERE guild_id = ?
        AND id = ?
    `).run(
      timestamp,
      interaction.user.id,
      "Sugestão aprovada pela Staff.",
      interaction.guildId,
      id
    );

    suggestion =
      getSuggestion(interaction.guildId, id);

    await updateSuggestionMessage(
      interaction.guild,
      suggestion
    );

    await notifyAuthor(
      interaction.guild,
      suggestion,
      "✅ Sua sugestão foi **aprovada** pela Staff."
    );

    await interaction.reply({
      content:
        `✅ **${suggestionCode(id)}** aprovada.`,
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  if (action === "recusar") {
    db.prepare(`
      UPDATE suggestions
      SET
        status = 'RECUSADA',
        reviewed_at = ?,
        reviewed_by = ?,
        review_note = ?
      WHERE guild_id = ?
        AND id = ?
    `).run(
      timestamp,
      interaction.user.id,
      "Sugestão recusada pela Staff.",
      interaction.guildId,
      id
    );

    suggestion =
      getSuggestion(interaction.guildId, id);

    await updateSuggestionMessage(
      interaction.guild,
      suggestion
    );

    await notifyAuthor(
      interaction.guild,
      suggestion,
      "❌ Sua sugestão foi **recusada** pela Staff."
    );

    await interaction.reply({
      content:
        `❌ **${suggestionCode(id)}** recusada.`,
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  return false;
}

async function handleModal(interaction) {
  if (
    interaction.customId !== "sugestao_enviar_modal" &&
    interaction.customId !== "sugestao_enviar_modal_anonima"
  ) {
    return false;
  }

  if (!interaction.guild) {
    return false;
  }

  const anonymous =
    interaction.customId === "sugestao_enviar_modal_anonima";

  const title =
    interaction.fields
      .getTextInputValue("sugestao_titulo")
      .trim();

  const content =
    interaction.fields
      .getTextInputValue("sugestao_conteudo")
      .trim();

  const duplicate =
    db.prepare(`
      SELECT *
      FROM suggestions
      WHERE guild_id = ?
        AND author_user_id = ?
        AND LOWER(title) = LOWER(?)
        AND status IN ('PENDENTE', 'ANALISE')
      ORDER BY id DESC
      LIMIT 1
    `).get(
      interaction.guildId,
      interaction.user.id,
      title
    );

  if (duplicate) {
    await interaction.reply({
      content:
        `⚠️ Você já possui uma sugestão ativa com esse título: **${suggestionCode(duplicate.id)}**.`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  const channel =
    await getSuggestionChannel(interaction.guild);

  if (!channel?.isTextBased?.()) {
    await interaction.reply({
      content:
        `❌ Não encontrei o canal de sugestões <#${suggestionChannelId(interaction.guildId)}>.`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  const createdAt = now();

  const inserted =
    db.prepare(`
      INSERT INTO suggestions (
        guild_id,
        author_user_id,
        title,
        content,
        status,
        anonymous,
        created_at
      )
      VALUES (?, ?, ?, ?, 'PENDENTE', ?, ?)
    `).run(
      interaction.guildId,
      interaction.user.id,
      title,
      content,
      anonymous ? 1 : 0,
      createdAt
    );

  const id =
    Number(inserted.lastInsertRowid);

  let suggestion =
    getSuggestion(interaction.guildId, id);

  try {
    const message =
      await channel.send({
        embeds: [
          buildSuggestionEmbed(suggestion)
        ],
        components: [
          buildSuggestionButtons(suggestion)
        ],
        allowedMentions: {
          parse: []
        }
      });

    db.prepare(`
      UPDATE suggestions
      SET
        channel_id = ?,
        message_id = ?
      WHERE guild_id = ?
        AND id = ?
    `).run(
      channel.id,
      message.id,
      interaction.guildId,
      id
    );

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(SAKURA_COLOR)
          .setTitle("✅ SUGESTÃO ENVIADA")
          .setDescription(
            [
              "Sua sugestão foi enviada para análise.",
              "",
              `🆔 **ID:** \`${suggestionCode(id)}\``,
              `💡 **Título:** ${title}`,
              anonymous
                ? "🥷 **Modo:** Anônimo"
                : "👤 **Modo:** Público",
              `📍 **Canal:** <#${suggestionChannelId(interaction.guildId)}>`,
              "",
              anonymous
                ? "Seu nome não aparecerá para os membros. A Staff ainda poderá identificar o autor se necessário para moderação."
                : null,
              anonymous ? "" : null,
              "Você pode acompanhar suas sugestões usando:",
              "`/sugestoes minhas`"
            ].join("\n")
          )
          .setFooter({
            text: "GAKURAN RP: IMPACT BR"
          })
          .setTimestamp()
      ],
      flags: MessageFlags.Ephemeral
    });

    return true;

  } catch (error) {
    db.prepare(`
      DELETE FROM suggestions
      WHERE guild_id = ?
        AND id = ?
    `).run(
      interaction.guildId,
      id
    );

    console.error(
      "❌ Erro ao publicar sugestão:",
      error
    );

    await interaction.reply({
      content:
        "❌ Não consegui publicar sua sugestão. Confira as permissões do bot no canal.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }
}

module.exports = {
  data,
  execute,
  handleButton,
  handleModal
};
