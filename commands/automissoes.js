const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");

const auto = require("../systems/missions/auto-board");
const { canManage } = require("../utils/permissions");
const { getRoleId, getGuildConfig, getChannelId, hexToInt } = require("../utils/guild-customization");

const PREFIX = "automissions";

function allowed(member) {
  const roleId = getRoleId(member?.guild?.id, "mission_manager", null);
  return canManage(member) || Boolean(roleId && member?.roles?.cache?.has(String(roleId)));
}

function panel(guildId) {
  const settings = auto.getSettings(guildId);
  const cfg = getGuildConfig(guildId);
  const channelId = getChannelId(guildId, "missions_board", null);
  const last = settings.last_rotation_at ? `<t:${Math.floor(Number(settings.last_rotation_at) / 1000)}:R>` : "Nunca";
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary, 0xD946EF))
    .setTitle("🤖・MISSÕES AUTOMÁTICAS")
    .setDescription("Rotação diária do quadro sem apagar as missões manuais criadas pela Staff.")
    .addFields(
      { name: "Status", value: settings.enabled ? "🟢 **Ativado**" : "⚫ **Desativado**", inline: true },
      { name: "Horário", value: `**${String(settings.refresh_hour).padStart(2, "0")}:00** • Brasília`, inline: true },
      { name: "Ativas agora", value: `**${auto.activeAutoCount(guildId)}** missões automáticas`, inline: true },
      { name: "Última rotação", value: last, inline: true },
      { name: "Canal de aviso", value: channelId ? `<#${channelId}>` : "Não configurado em /staff → Personalizar Nexora", inline: true },
      { name: "Composição diária", value: "Por categoria: **4 fáceis + 3 médias + 2 difíceis**. Total: **36 missões** por rotação." }
    )
    .setFooter({ text: `${cfg.identity?.brandName || "RP"} • Missões automáticas` })
    .setTimestamp();
  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:toggle`).setLabel(settings.enabled ? "Desativar" : "Ativar").setEmoji(settings.enabled ? "⏸️" : "▶️").setStyle(settings.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`${PREFIX}:rotate`).setLabel("Rotacionar agora").setEmoji("🔄").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`${PREFIX}:refresh`).setLabel("Atualizar").setEmoji("📊").setStyle(ButtonStyle.Secondary)
    )]
  };
}

const data = new SlashCommandBuilder()
  .setName("automissoes")
  .setDescription("Configura a rotação automática diária do quadro de missões.")
  .addSubcommand(sub => sub.setName("painel").setDescription("Abre o painel das missões automáticas."))
  .addSubcommand(sub => sub.setName("ativar").setDescription("Ativa a rotação diária.")
    .addIntegerOption(opt => opt.setName("hora").setDescription("Hora de Brasília (0-23).").setMinValue(0).setMaxValue(23)))
  .addSubcommand(sub => sub.setName("desativar").setDescription("Desativa a rotação diária."))
  .addSubcommand(sub => sub.setName("rotacionar").setDescription("Gera imediatamente um novo lote de 36 missões."));

async function execute(interaction) {
  if (!interaction.guild || !allowed(interaction.member)) {
    return interaction.reply({ content: "❌ Apenas a Staff de missões pode usar este sistema.", flags: MessageFlags.Ephemeral });
  }
  const sub = interaction.options.getSubcommand();
  if (sub === "painel") return interaction.reply({ ...panel(interaction.guildId), flags: MessageFlags.Ephemeral });
  if (sub === "ativar") {
    const hour = interaction.options.getInteger("hora");
    auto.updateSettings(interaction.guildId, { enabled: true, ...(hour === null ? {} : { refreshHour: hour }) }, interaction.user.id);
    return interaction.reply({ content: "✅ Rotação automática ativada.", ...panel(interaction.guildId), flags: MessageFlags.Ephemeral });
  }
  if (sub === "desativar") {
    auto.updateSettings(interaction.guildId, { enabled: false }, interaction.user.id);
    return interaction.reply({ content: "⏸️ Rotação automática desativada. As missões já publicadas continuam no quadro.", ...panel(interaction.guildId), flags: MessageFlags.Ephemeral });
  }
  if (sub === "rotacionar") {
    const result = auto.rotateGuild(interaction.guildId, interaction.user.id, `manual-${Date.now()}`);
    await auto.announceRotation(interaction.guild, result);
    return interaction.reply({ content: `✅ Novo lote gerado: **${result.created} missões** automáticas.`, ...panel(interaction.guildId), flags: MessageFlags.Ephemeral });
  }
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;
  if (!interaction.guild || !allowed(interaction.member)) {
    await interaction.reply({ content: "❌ Sem permissão para administrar missões automáticas.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }
  const action = id.split(":")[1];
  if (action === "refresh") {
    await interaction.update(panel(interaction.guildId));
    return true;
  }
  if (action === "toggle") {
    const current = auto.getSettings(interaction.guildId);
    auto.updateSettings(interaction.guildId, { enabled: !current.enabled }, interaction.user.id);
    await interaction.update(panel(interaction.guildId));
    return true;
  }
  if (action === "rotate") {
    const result = auto.rotateGuild(interaction.guildId, interaction.user.id, `manual-${Date.now()}`);
    await auto.announceRotation(interaction.guild, result);
    await interaction.update(panel(interaction.guildId));
    await interaction.followUp({ content: `✅ **${result.created} missões** novas publicadas no quadro.`, flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }
  return false;
}

module.exports = { data, execute, handleButton };
