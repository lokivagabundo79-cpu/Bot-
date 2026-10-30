const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags
} = require("discord.js");

const diaryDb = require("../systems/diary/database");
const forumDb = require("../systems/ficha-forum/database");
const characterDb = require("../systems/characters/database");
const { canManage } = require("../utils/permissions");
const {
  getGuildConfig,
  getChannelId,
  hexToInt
} = require("../utils/guild-customization");

const PREFIX = "diario";
const BODY_PART_MAX = 3900;

const data = new SlashCommandBuilder()
  .setName("diario")
  .setDescription("Escreve uma entrada de diário dentro da ficha do seu personagem.");

function clean(value, max = null) {
  const text = String(value ?? "").trim();
  return max == null ? text : text.slice(0, max);
}

function joinParts(part1, part2) {
  return [clean(part1), clean(part2)].filter(Boolean).join("\n\n");
}

function splitForForm(value, max = BODY_PART_MAX) {
  const text = clean(value);
  if (!text) return ["", ""];
  if (text.length <= max) return [text, ""];
  return [text.slice(0, max), text.slice(max).trimStart().slice(0, max)];
}

function splitBody(value, max = BODY_PART_MAX) {
  const text = clean(value);
  if (!text) return ["Sem texto."];
  const chunks = [];
  let remaining = text;
  while (remaining.length > max) {
    let cut = remaining.lastIndexOf("\n", max);
    if (cut < Math.floor(max * 0.55)) cut = remaining.lastIndexOf(" ", max);
    if (cut < Math.floor(max * 0.55)) cut = max;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks.slice(0, 3);
}

async function fetchThread(guild, threadId) {
  const cached = guild.channels.cache.get(threadId);
  if (cached?.isThread?.()) return cached;
  const fetched = await guild.channels.fetch(threadId).catch(() => null);
  return fetched?.isThread?.() ? fetched : null;
}

async function resolveFichaContext(guild, thread, userId) {
  if (!thread?.isThread?.()) {
    return { ok: false, reason: "Este comando só funciona **dentro da postagem da sua ficha**." };
  }

  const parent = thread.parent || await guild.channels.fetch(thread.parentId).catch(() => null);
  if (!parent || parent.type !== ChannelType.GuildForum) {
    return { ok: false, reason: "Use `/diario` dentro de uma **ficha em canal de fórum**." };
  }

  const forumRecord = forumDb.getByThread(guild.id, thread.id);
  const characterRecord = characterDb.getByThread(guild.id, thread.id);
  const configuredForumId = getChannelId(guild.id, "characters", "");
  const parentName = String(parent.name || "").toLowerCase();
  const looksLikeFichaForum = Boolean(
    forumRecord ||
    characterRecord ||
    (configuredForumId && configuredForumId === parent.id) ||
    /(ficha|personagem|personagens|whitelist|character)/i.test(parentName)
  );

  if (!looksLikeFichaForum) {
    return { ok: false, reason: "Esse fórum não parece ser o fórum de fichas/personagens deste servidor." };
  }

  const ownerId = String(
    forumRecord?.user_id ||
    characterRecord?.user_id ||
    thread.ownerId ||
    ""
  );

  if (!ownerId) {
    return { ok: false, reason: "Não consegui descobrir quem é o dono dessa ficha." };
  }

  if (String(userId) !== ownerId) {
    return { ok: false, reason: `Esse diário pertence ao autor da ficha <@${ownerId}>.` };
  }

  const characterName = clean(
    forumRecord?.character_name ||
    characterRecord?.character_name ||
    thread.name ||
    "Personagem",
    120
  );

  return {
    ok: true,
    thread,
    parent,
    ownerId,
    characterName,
    forumRecord,
    characterRecord
  };
}

function createModal(threadId, characterName) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:create:${threadId}`)
    .setTitle(clean(`Diário • ${characterName}`, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("title")
          .setLabel("Título da entrada • máx. 100")
          .setPlaceholder("Ex.: Um dia estranho na escola...")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(100)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("mood")
          .setLabel("Humor / estado • opcional")
          .setPlaceholder("Ex.: cansado, feliz, confuso, irritado...")
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(80)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("location")
          .setLabel("Local • opcional")
          .setPlaceholder("Ex.: Quarto, escola, Gakumart...")
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(100)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("body_part1")
          .setLabel(`Texto 1/2 • máx. ${BODY_PART_MAX}`)
          .setPlaceholder("Escreva o diário em primeira pessoa, pensamentos, acontecimentos...")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMinLength(10)
          .setMaxLength(BODY_PART_MAX)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("body_part2")
          .setLabel(`Texto 2/2 • opcional • máx. ${BODY_PART_MAX}`)
          .setPlaceholder("Use apenas se precisar continuar a entrada.")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
          .setMaxLength(BODY_PART_MAX)
      )
    );
}

function editModal(entry) {
  const [part1, part2] = splitForForm(entry.body);
  const moodInput = new TextInputBuilder()
    .setCustomId("mood")
    .setLabel("Humor / estado • opcional")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(80);
  if (clean(entry.mood)) moodInput.setValue(clean(entry.mood, 80));

  const locationInput = new TextInputBuilder()
    .setCustomId("location")
    .setLabel("Local • opcional")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(100);
  if (clean(entry.location)) locationInput.setValue(clean(entry.location, 100));

  const part2Input = new TextInputBuilder()
    .setCustomId("body_part2")
    .setLabel(`Texto 2/2 • opcional • máx. ${BODY_PART_MAX}`)
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(BODY_PART_MAX);
  if (part2) part2Input.setValue(part2);

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:edit:${entry.thread_id}:${entry.id}`)
    .setTitle(clean(`Editar diário • Entrada #${entry.entry_number}`, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("title")
          .setLabel("Título da entrada • máx. 100")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(100)
          .setValue(clean(entry.title, 100))
      ),
      new ActionRowBuilder().addComponents(moodInput),
      new ActionRowBuilder().addComponents(locationInput),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("body_part1")
          .setLabel(`Texto 1/2 • máx. ${BODY_PART_MAX}`)
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(BODY_PART_MAX)
          .setValue(part1)
      ),
      new ActionRowBuilder().addComponents(part2Input)
    );
}

function actionRow(entry) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:edit:${entry.thread_id}:${entry.id}`)
      .setLabel("Editar entrada")
      .setEmoji("✏️")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:delete:${entry.thread_id}:${entry.id}`)
      .setLabel("Apagar")
      .setEmoji("🗑️")
      .setStyle(ButtonStyle.Danger)
  );
}

function headerEmbed(guildId, entry, user) {
  const cfg = getGuildConfig(guildId);
  const unix = Math.floor(Number(entry.created_at || Date.now()) / 1000);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary, 0xF4A7B9))
    .setTitle(`📔・DIÁRIO DE ${clean(entry.character_name, 180)}`)
    .setDescription(`### Entrada #${entry.entry_number} • ${clean(entry.title, 180)}`)
    .addFields(
      { name: "📅 Dia", value: `<t:${unix}:D>`, inline: true },
      { name: "🕰️ Horário", value: `<t:${unix}:t>`, inline: true },
      { name: "🌙 Humor", value: clean(entry.mood || "Não informado", 1024), inline: true },
      { name: "📍 Local", value: clean(entry.location || "Não informado", 1024), inline: false }
    )
    .setFooter({ text: cfg.identity.footer || `${cfg.identity.brandName} • Diário do personagem` })
    .setTimestamp(Number(entry.created_at || Date.now()));

  if (user?.displayAvatarURL) {
    embed.setAuthor({
      name: user.globalName || user.username || "Autor",
      iconURL: user.displayAvatarURL({ size: 128 })
    });
  }
  return embed;
}

function bodyEmbed(guildId, entry, chunk, index, total) {
  const cfg = getGuildConfig(guildId);
  return new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary, 0xF4A7B9))
    .setTitle(total > 1 ? `📝・${entry.title} • ${index + 1}/${total}` : `📝・${entry.title}`)
    .setDescription(chunk)
    .setFooter({ text: `Entrada #${entry.entry_number} • ${clean(entry.body).length.toLocaleString("pt-BR")} caracteres` });
}

async function publishEntry(thread, entry, user) {
  const header = await thread.send({
    content: `📔 Diário de <@${entry.user_id}> • **Entrada #${entry.entry_number}**`,
    embeds: [headerEmbed(thread.guild.id, entry, user)],
    components: [actionRow(entry)]
  });

  const chunks = splitBody(entry.body);
  const bodyMessages = [];
  for (let i = 0; i < chunks.length; i++) {
    const sent = await thread.send({ embeds: [bodyEmbed(thread.guild.id, entry, chunks[i], i, chunks.length)] });
    bodyMessages.push(sent.id);
  }

  return diaryDb.setMessageIds(thread.guild.id, entry.id, header.id, bodyMessages);
}

async function refreshEntry(guild, entry) {
  const thread = await fetchThread(guild, entry.thread_id);
  if (!thread) return false;
  const author = await guild.client.users.fetch(entry.user_id).catch(() => null);

  let header = null;
  if (entry.header_message_id) header = await thread.messages.fetch(entry.header_message_id).catch(() => null);
  if (!header) return false;

  await header.edit({
    content: `📔 Diário de <@${entry.user_id}> • **Entrada #${entry.entry_number}**`,
    embeds: [headerEmbed(guild.id, entry, author)],
    components: [actionRow(entry)]
  });

  const chunks = splitBody(entry.body);
  const oldIds = entry.body_message_ids || [];
  const newIds = [];

  for (let i = 0; i < chunks.length; i++) {
    const oldId = oldIds[i];
    const oldMessage = oldId ? await thread.messages.fetch(oldId).catch(() => null) : null;
    if (oldMessage) {
      await oldMessage.edit({ embeds: [bodyEmbed(guild.id, entry, chunks[i], i, chunks.length)] });
      newIds.push(oldMessage.id);
    } else {
      const sent = await thread.send({ embeds: [bodyEmbed(guild.id, entry, chunks[i], i, chunks.length)] });
      newIds.push(sent.id);
    }
  }

  for (let i = chunks.length; i < oldIds.length; i++) {
    const extra = await thread.messages.fetch(oldIds[i]).catch(() => null);
    if (extra) await extra.delete().catch(() => null);
  }

  diaryDb.setMessageIds(guild.id, entry.id, header.id, newIds);
  return true;
}

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: "❌ Use `/diario` dentro do servidor.", flags: MessageFlags.Ephemeral });
  }

  const context = await resolveFichaContext(interaction.guild, interaction.channel, interaction.user.id);
  if (!context.ok) {
    return interaction.reply({
      content: [
        "❌ **O diário só pode ser usado dentro da sua própria ficha.**",
        context.reason,
        "",
        "Abra a postagem do seu personagem no fórum e use `/diario` lá dentro."
      ].join("\n"),
      flags: MessageFlags.Ephemeral
    });
  }

  return interaction.showModal(createModal(context.thread.id, context.characterName));
}

async function handleModal(interaction) {
  if (!interaction.customId?.startsWith(`${PREFIX}:modal:`)) return false;

  const parts = interaction.customId.split(":");
  const kind = parts[2];
  const threadId = parts[3];
  const entryId = Number(parts[4] || 0);

  const thread = await fetchThread(interaction.guild, threadId);
  if (!thread) {
    return interaction.reply({ content: "❌ A postagem da ficha não existe mais.", flags: MessageFlags.Ephemeral });
  }

  const context = await resolveFichaContext(interaction.guild, thread, interaction.user.id);
  if (!context.ok) {
    return interaction.reply({ content: `❌ ${context.reason}`, flags: MessageFlags.Ephemeral });
  }

  const title = clean(interaction.fields.getTextInputValue("title"), 100);
  const mood = clean(interaction.fields.getTextInputValue("mood"), 80);
  const location = clean(interaction.fields.getTextInputValue("location"), 100);
  const body = clean(joinParts(
    interaction.fields.getTextInputValue("body_part1"),
    interaction.fields.getTextInputValue("body_part2")
  ), 7900);

  if (body.length < 10) {
    return interaction.reply({ content: "❌ A entrada precisa ter pelo menos 10 caracteres.", flags: MessageFlags.Ephemeral });
  }

  if (kind === "create") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const entry = diaryDb.createEntry({
      guildId: interaction.guildId,
      threadId,
      userId: interaction.user.id,
      characterName: context.characterName,
      title,
      mood,
      location,
      body
    });

    try {
      const published = await publishEntry(thread, entry, interaction.user);
      return interaction.editReply([
        "✅ **Entrada adicionada ao diário!**",
        `📔 **${published.character_name}** • Entrada #${published.entry_number}`,
        `📝 **${published.title}**`,
        `📚 ${body.length.toLocaleString("pt-BR")} caracteres`,
        `🔗 https://discord.com/channels/${interaction.guildId}/${thread.id}/${published.header_message_id}`
      ].join("\n"));
    } catch (error) {
      diaryDb.markDeleted(interaction.guildId, entry.id);
      console.error("❌ Erro ao publicar diário:", error);
      return interaction.editReply(`❌ Não consegui publicar a entrada do diário.\n\n**Erro:** ${clean(error.message || error, 800)}`);
    }
  }

  if (kind === "edit") {
    const entry = diaryDb.getEntry(interaction.guildId, entryId);
    if (!entry || entry.deleted_at) {
      return interaction.reply({ content: "❌ Essa entrada não existe mais.", flags: MessageFlags.Ephemeral });
    }
    if (entry.user_id !== interaction.user.id) {
      return interaction.reply({ content: "❌ Apenas o autor pode editar esta entrada.", flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const updated = diaryDb.updateEntry(interaction.guildId, entry.id, { title, mood, location, body });
    const ok = await refreshEntry(interaction.guild, updated).catch(() => false);
    return interaction.editReply(ok ? "✅ Entrada do diário atualizada." : "⚠️ Os dados foram salvos, mas não consegui atualizar as mensagens antigas.");
  }

  return false;
}

async function handleButton(interaction) {
  if (!interaction.customId?.startsWith(`${PREFIX}:`)) return false;
  const parts = interaction.customId.split(":");
  const action = parts[1];
  const threadId = parts[2];
  const entryId = Number(parts[3] || 0);

  if (!["edit", "delete", "delete_confirm", "delete_cancel"].includes(action)) return false;

  const entry = diaryDb.getEntry(interaction.guildId, entryId);
  if (!entry || entry.deleted_at || entry.thread_id !== threadId) {
    return interaction.reply({ content: "❌ Essa entrada do diário não existe mais.", flags: MessageFlags.Ephemeral });
  }

  const isAuthor = interaction.user.id === entry.user_id;
  const staff = canManage(interaction.member);

  if (action === "edit") {
    if (!isAuthor) {
      return interaction.reply({ content: "❌ Apenas o autor pode editar esta entrada.", flags: MessageFlags.Ephemeral });
    }
    return interaction.showModal(editModal(entry));
  }

  if (action === "delete_cancel") {
    return interaction.update({ content: "✅ Exclusão cancelada.", components: [] });
  }

  if (action === "delete") {
    if (!isAuthor && !staff) {
      return interaction.reply({ content: "❌ Apenas o autor ou a Staff pode apagar esta entrada.", flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({
      content: `⚠️ Apagar **Entrada #${entry.entry_number} • ${entry.title}**?`,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:delete_confirm:${threadId}:${entry.id}`)
          .setLabel("Sim, apagar")
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:delete_cancel:${threadId}:${entry.id}`)
          .setLabel("Cancelar")
          .setStyle(ButtonStyle.Secondary)
      )],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === "delete_confirm") {
    if (!isAuthor && !staff) {
      return interaction.reply({ content: "❌ Apenas o autor ou a Staff pode apagar esta entrada.", flags: MessageFlags.Ephemeral });
    }

    await interaction.update({ content: "🗑️ Apagando entrada...", components: [] });
    const thread = await fetchThread(interaction.guild, threadId);
    if (thread) {
      const ids = [entry.header_message_id, ...(entry.body_message_ids || [])].filter(Boolean);
      for (const id of ids) {
        const msg = await thread.messages.fetch(id).catch(() => null);
        if (msg) await msg.delete().catch(() => null);
      }
    }
    diaryDb.markDeleted(interaction.guildId, entry.id);
    return interaction.editReply("✅ Entrada apagada do diário.");
  }

  return false;
}

module.exports = {
  data,
  execute,
  handleButton,
  handleModal
};
