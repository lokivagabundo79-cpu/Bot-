const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");

const auditDb = require("../systems/audit/database");
const { canManage } = require("../utils/permissions");
const { getGuildConfig, hexToInt } = require("../utils/guild-customization");

const PREFIX = "audit";

function color(guildId) { return hexToInt(getGuildConfig(guildId)?.theme?.primary, 0xF4A7B9); }
function when(ms) { return `<t:${Math.floor(Number(ms) / 1000)}:R>`; }
function clip(value, max = 120) { const s = String(value || ""); return s.length > max ? `${s.slice(0, max - 1)}…` : s; }

function line(row) {
  const status = row.success ? "✅" : "❌";
  const target = row.target_user_id ? ` • alvo <@${row.target_user_id}>` : "";
  return `${status} **#${row.id} • ${clip(row.action_name, 90)}**\n👤 <@${row.staff_id}>${target} • ${when(row.created_at)}${row.details ? `\n> ${clip(row.details, 180)}` : ""}`;
}

function panel(guildId) {
  const stats = auditDb.getStats(guildId);
  const recent = auditDb.listRecent(guildId, 5);
  const topStaff = stats.staff.length
    ? stats.staff.map(r => `<@${r.staff_id}> — **${r.total}** ação(ões)${Number(r.failures) ? ` • ${r.failures} falha(s)` : ""}`).join("\n")
    : "Sem ações registradas nos últimos 7 dias.";

  return {
    embeds: [new EmbedBuilder()
      .setColor(color(guildId))
      .setTitle("🛡️・AUDITORIA DA STAFF")
      .setDescription("Rastro administrativo das interações privilegiadas do bot. Conteúdo sensível de modais não é armazenado.")
      .addFields(
        { name: "📊 Últimos 7 dias", value: `Ações: **${stats.total}**\nFalhas: **${stats.failures}**\nStaff ativa: **${stats.staffers}**`, inline: true },
        { name: "🗄️ Total histórico", value: `**${auditDb.countAll(guildId)}** registros`, inline: true },
        { name: "👥 Mais ativos", value: topStaff.slice(0, 1024) },
        { name: "🕒 Ações recentes", value: recent.length ? recent.map(line).join("\n\n").slice(0, 1024) : "Nenhuma ação registrada." }
      )
      .setFooter({ text: `${getGuildConfig(guildId)?.identity?.brandName || "RP"} • Auditoria interna` })
      .setTimestamp()],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:recent`).setLabel("Recentes").setEmoji("🕒").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`${PREFIX}:failures`).setLabel("Falhas").setEmoji("🚨").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`${PREFIX}:refresh`).setLabel("Atualizar").setEmoji("🔄").setStyle(ButtonStyle.Secondary)
    )]
  };
}

function listPayload(guildId, onlyFailures = false) {
  const rows = auditDb.listRecent(guildId, 20, { onlyFailures });
  return {
    embeds: [new EmbedBuilder()
      .setColor(onlyFailures ? 0xED4245 : color(guildId))
      .setTitle(onlyFailures ? "🚨・FALHAS ADMINISTRATIVAS" : "🕒・AÇÕES RECENTES DA STAFF")
      .setDescription(rows.length ? rows.map(line).join("\n\n").slice(0, 4000) : "Nenhum registro encontrado.")
      .setTimestamp()],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:panel`).setLabel("Voltar").setEmoji("↩️").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(onlyFailures ? `${PREFIX}:failures` : `${PREFIX}:recent`).setLabel("Atualizar").setEmoji("🔄").setStyle(ButtonStyle.Secondary)
    )]
  };
}

const data = new SlashCommandBuilder()
  .setName("auditoria")
  .setDescription("Consulta o histórico de ações administrativas do bot.")
  .addSubcommand(sub => sub.setName("painel").setDescription("Abre o painel geral de auditoria."))
  .addSubcommand(sub => sub.setName("staff").setDescription("Mostra as ações de uma pessoa da Staff.")
    .addUserOption(opt => opt.setName("usuario").setDescription("Membro da Staff.").setRequired(true)))
  .addSubcommand(sub => sub.setName("recentes").setDescription("Mostra as ações administrativas mais recentes.")
    .addIntegerOption(opt => opt.setName("quantidade").setDescription("1 a 50.").setMinValue(1).setMaxValue(50)));

async function execute(interaction) {
  if (!interaction.guild || !canManage(interaction.member)) {
    return interaction.reply({ content: "❌ Apenas a Staff principal pode consultar a auditoria.", flags: MessageFlags.Ephemeral });
  }
  const sub = interaction.options.getSubcommand();
  if (sub === "painel") return interaction.reply({ ...panel(interaction.guildId), flags: MessageFlags.Ephemeral });
  if (sub === "recentes") {
    const limit = interaction.options.getInteger("quantidade") || 20;
    const rows = auditDb.listRecent(interaction.guildId, limit);
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(color(interaction.guildId)).setTitle("🕒・AÇÕES RECENTES DA STAFF").setDescription(rows.length ? rows.map(line).join("\n\n").slice(0, 4000) : "Nenhum registro.").setTimestamp()],
      flags: MessageFlags.Ephemeral
    });
  }
  if (sub === "staff") {
    const target = interaction.options.getUser("usuario", true);
    const rows = auditDb.listByStaff(interaction.guildId, target.id, 30);
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(color(interaction.guildId)).setTitle(`🛡️・AUDITORIA • ${target.username}`).setThumbnail(target.displayAvatarURL({ size: 128 })).setDescription(rows.length ? rows.map(line).join("\n\n").slice(0, 4000) : "Nenhuma ação privilegiada registrada para este usuário.").setTimestamp()],
      flags: MessageFlags.Ephemeral
    });
  }
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;
  if (!interaction.guild || !canManage(interaction.member)) {
    await interaction.reply({ content: "❌ Apenas a Staff principal pode consultar a auditoria.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }
  const action = id.split(":")[1];
  if (action === "panel" || action === "refresh") await interaction.update(panel(interaction.guildId));
  else if (action === "recent") await interaction.update(listPayload(interaction.guildId, false));
  else if (action === "failures") await interaction.update(listPayload(interaction.guildId, true));
  return true;
}

module.exports = { data, execute, handleButton, skipGlobalLog: true };
