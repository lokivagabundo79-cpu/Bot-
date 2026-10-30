const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require("discord.js");

const db = require("../database");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { sendLog } = require("../utils/logs");
const { getChannelId, getGuildConfig, hexToInt } = require("../utils/guild-customization");
const { moduleColor, appearanceFor } = require("../utils/module-appearance");

const PREFIX = "warningpanel";

function canManageWarnings(member) {
  return canManage(member) || hasNexoraPermission(member, "warnings.manage");
}

function ephemeral(payload = {}) {
  return { ...payload, flags: MessageFlags.Ephemeral };
}

function color(guildId, level = null) {
  if (level === 3) return moduleColor(guildId, 'warnings', 'error', 0xED4245);
  if (level === 2) return moduleColor(guildId, 'warnings', 'warning', 0xFEE75C);
  return moduleColor(guildId, 'warnings', 'primary', 0x5865F2);
}

function decorateWarningEmbed(embed, guildId, { preserveThumbnail = false } = {}) {
  const appearance = appearanceFor(guildId, 'warnings');
  if (/^https?:\/\//i.test(appearance.bannerUrl || '')) embed.setImage(appearance.bannerUrl);
  if (!preserveThumbnail && /^https?:\/\//i.test(appearance.thumbnailUrl || '')) embed.setThumbnail(appearance.thumbnailUrl);
  if (appearance.footer) embed.setFooter({ text: appearance.footer.slice(0, 2048) });
  return embed;
}

function fmtDate(ms) {
  return `<t:${Math.floor(Number(ms || Date.now()) / 1000)}:f>`;
}

function warningListEmbed(guildId, user) {
  const rows = db.getWarnings(guildId, user.id, 25);
  const totals = db.countWarnings(guildId, user.id);
  const body = rows.length
    ? rows.map(row => [
        `**#${row.id} • Nível ${row.level}/3**`,
        `> ${String(row.reason || "Sem motivo").slice(0, 700)}`,
        `-# Aplicada por <@${row.staff_id}> • ${fmtDate(row.created_at)}`
      ].join("\n")).join("\n\n")
    : "✅ Nenhuma advertência registrada para esta pessoa.";

  const embed = new EmbedBuilder()
    .setColor(color(guildId, rows[0]?.level || null))
    .setTitle(`⚠️・ADVERTÊNCIAS • ${user.username}`)
    .setThumbnail(user.displayAvatarURL({ size: 256 }))
    .setDescription(body.slice(0, 3900))
    .addFields(
      { name: "📋 Registros", value: `**${totals.total || 0}**`, inline: true },
      { name: "📈 Soma dos níveis", value: `**${totals.points || 0}**`, inline: true }
    )
    .setTimestamp();
  return decorateWarningEmbed(embed, guildId, { preserveThumbnail: true });
}

function homePayload(interaction) {
  const staff = canManageWarnings(interaction.member);
  const mine = db.countWarnings(interaction.guildId, interaction.user.id);
  const cfg = getGuildConfig(interaction.guildId);

  const embed = new EmbedBuilder()
    .setColor(color(interaction.guildId))
    .setTitle("⚠️・CENTRAL DE ADVERTÊNCIAS")
    .setDescription([
      "Tudo de advertência fica em **um único painel**. Não precisa decorar subcomandos.",
      "",
      `👤 **Você:** ${mine.total || 0} registro(s) • ${mine.points || 0} ponto(s) de advertência`,
      staff
        ? "🛡️ **Staff:** selecione uma ação abaixo para aplicar, consultar ou remover registros."
        : "📋 Use **Minhas advertências** para consultar seu histórico."
    ].join("\n"))
    .setFooter({ text: `${cfg.identity?.brandName || "Nexora"} • Moderação` })
    .setTimestamp();
  decorateWarningEmbed(embed, interaction.guildId);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:mine`)
      .setLabel("Minhas advertências")
      .setEmoji("👤")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:refresh`)
      .setLabel("Atualizar")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Secondary)
  );

  if (staff) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:choose:apply`)
        .setLabel("Aplicar")
        .setEmoji("➕")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:choose:view`)
        .setLabel("Consultar pessoa")
        .setEmoji("🔎")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:remove`)
        .setLabel("Remover por ID")
        .setEmoji("🗑️")
        .setStyle(ButtonStyle.Secondary)
    );
  }

  return { embeds: [embed], components: [row] };
}

function userPicker(action) {
  const menu = new UserSelectMenuBuilder()
    .setCustomId(`${PREFIX}:select:${action}`)
    .setPlaceholder(action === "apply" ? "Quem receberá a advertência?" : "Quem deseja consultar?")
    .setMinValues(1)
    .setMaxValues(1);

  return {
    content: action === "apply"
      ? "⚠️ **Aplicar advertência** — selecione a pessoa."
      : "🔎 **Consultar advertências** — selecione a pessoa.",
    components: [new ActionRowBuilder().addComponents(menu)]
  };
}

function applyModal(user) {
  const level = new TextInputBuilder()
    .setCustomId("level")
    .setLabel("Nível da advertência (1, 2 ou 3)")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("1")
    .setMinLength(1)
    .setMaxLength(1)
    .setRequired(true);

  const reason = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel("Motivo")
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder("Explique de forma objetiva o motivo da advertência.")
    .setMinLength(3)
    .setMaxLength(500)
    .setRequired(true);

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:apply:${user.id}`)
    .setTitle(`Advertir • ${user.username}`.slice(0, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(level),
      new ActionRowBuilder().addComponents(reason)
    );
}

function removeModal() {
  const id = new TextInputBuilder()
    .setCustomId("warning_id")
    .setLabel("ID da advertência")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("Ex.: 42")
    .setMaxLength(12)
    .setRequired(true);

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:remove`)
    .setTitle("Remover advertência")
    .addComponents(new ActionRowBuilder().addComponents(id));
}

async function logWarning(interaction, embed) {
  const logId = getChannelId(interaction.guildId, "logs", process.env.LOG_CHANNEL_ID || null);
  await sendLog(interaction.guild, logId, embed).catch(() => null);
}

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply(ephemeral({ content: "❌ Use este comando dentro de um servidor." }));
  }
  return interaction.reply(ephemeral(homePayload(interaction)));
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;

  if (id === `${PREFIX}:mine`) {
    await interaction.reply(ephemeral({ embeds: [warningListEmbed(interaction.guildId, interaction.user)] }));
    return true;
  }

  if (id === `${PREFIX}:refresh`) {
    await interaction.update(homePayload(interaction));
    return true;
  }

  if (!canManageWarnings(interaction.member)) {
    await interaction.reply(ephemeral({ content: "❌ Apenas a Staff pode usar essa ação." })).catch(() => null);
    return true;
  }

  if (id === `${PREFIX}:choose:apply`) {
    await interaction.reply(ephemeral(userPicker("apply")));
    return true;
  }

  if (id === `${PREFIX}:choose:view`) {
    await interaction.reply(ephemeral(userPicker("view")));
    return true;
  }

  if (id === `${PREFIX}:remove`) {
    await interaction.showModal(removeModal());
    return true;
  }

  return false;
}

async function handleSelectMenu(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:select:`)) return false;

  if (!canManageWarnings(interaction.member)) {
    await interaction.reply(ephemeral({ content: "❌ Apenas a Staff pode usar essa ação." })).catch(() => null);
    return true;
  }

  const action = id.split(":")[2];
  const userId = interaction.values?.[0];
  const user = interaction.users?.get?.(userId) || await interaction.client.users.fetch(userId).catch(() => null);
  if (!user) {
    await interaction.reply(ephemeral({ content: "❌ Não consegui localizar essa pessoa." })).catch(() => null);
    return true;
  }

  if (action === "apply") {
    await interaction.showModal(applyModal(user));
    return true;
  }

  if (action === "view") {
    await interaction.reply(ephemeral({ embeds: [warningListEmbed(interaction.guildId, user)] }));
    return true;
  }

  return false;
}

async function handleModal(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:modal:`)) return false;

  if (!canManageWarnings(interaction.member)) {
    await interaction.reply(ephemeral({ content: "❌ Apenas a Staff pode usar essa ação." })).catch(() => null);
    return true;
  }

  if (id.startsWith(`${PREFIX}:modal:apply:`)) {
    const userId = id.split(":")[3];
    const user = await interaction.client.users.fetch(userId).catch(() => null);
    if (!user) {
      await interaction.reply(ephemeral({ content: "❌ Não consegui localizar essa pessoa." })).catch(() => null);
      return true;
    }

    const level = Number(interaction.fields.getTextInputValue("level").trim());
    const reason = interaction.fields.getTextInputValue("reason").trim();
    if (![1, 2, 3].includes(level)) {
      await interaction.reply(ephemeral({ content: "❌ O nível precisa ser **1, 2 ou 3**." })).catch(() => null);
      return true;
    }

    const warningId = db.addWarning(
      interaction.guildId,
      user.id,
      level,
      reason,
      interaction.user.id
    );
    const totals = db.countWarnings(interaction.guildId, user.id);

    const embed = new EmbedBuilder()
      .setColor(color(interaction.guildId, level))
      .setTitle("⚠️・ADVERTÊNCIA APLICADA")
      .setDescription(`${user} recebeu uma advertência **nível ${level}/3**.`)
      .addFields(
        { name: "🆔 Registro", value: `#${warningId}`, inline: true },
        { name: "📊 Total", value: `${totals.total} registro(s) • ${totals.points} ponto(s)`, inline: true },
        { name: "👮 Aplicada por", value: `${interaction.user}`, inline: true },
        { name: "📝 Motivo", value: reason.slice(0, 1024) }
      )
      .setTimestamp();

    await logWarning(interaction, embed);
    await user.send({
      embeds: [new EmbedBuilder()
        .setColor(color(interaction.guildId, level))
        .setTitle("⚠️ Você recebeu uma advertência")
        .setDescription(`**Servidor:** ${interaction.guild.name}\n**Nível:** ${level}/3\n**Motivo:** ${reason}`)
        .setFooter({ text: `Registro #${warningId}` })
        .setTimestamp()]
    }).catch(() => null);

    await interaction.reply(ephemeral({ embeds: [embed] }));
    return true;
  }

  if (id === `${PREFIX}:modal:remove`) {
    const raw = interaction.fields.getTextInputValue("warning_id").trim();
    const warningId = Number(raw);
    if (!Number.isInteger(warningId) || warningId < 1) {
      await interaction.reply(ephemeral({ content: "❌ Informe um ID válido." })).catch(() => null);
      return true;
    }

    const removed = db.removeWarning(interaction.guildId, warningId);
    if (!removed) {
      await interaction.reply(ephemeral({ content: `❌ Não encontrei a advertência **#${warningId}** neste servidor.` })).catch(() => null);
      return true;
    }

    const embed = new EmbedBuilder()
      .setColor(moduleColor(interaction.guildId, 'warnings', 'success', 0x57F287))
      .setTitle("🗑️・ADVERTÊNCIA REMOVIDA")
      .setDescription(`O registro **#${warningId}** foi removido por ${interaction.user}.`)
      .setTimestamp();
    await logWarning(interaction, embed);
    await interaction.reply(ephemeral({ embeds: [embed] }));
    return true;
  }

  return false;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("advertencia")
    .setDescription("Abre a central de advertências em um painel.")
    .setDMPermission(false),
  execute,
  handleButton,
  handleSelectMenu,
  handleModal
};
