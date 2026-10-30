const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require("discord.js");
const fines = require("../systems/police/fines");
const economy = require("../systems/economy/database");
const { canManagePolice } = require("../utils/permissions");
const { getGuildConfig, hexToInt } = require("../utils/guild-customization");

function money(guildId, amount) {
  return `${Math.max(0, Number(amount) || 0).toLocaleString("pt-BR")} ${getGuildConfig(guildId)?.labels?.currency || "¥"}`;
}
function color(guildId) { return hexToInt(getGuildConfig(guildId)?.theme?.primary, 0x5865F2); }
function status(status) {
  if (status === "paid") return "✅ Paga";
  if (status === "cancelled") return "❌ Cancelada";
  return "🟡 Pendente";
}
function line(guildId, fine) {
  return `**#${fine.id} • ${status(fine.status)} • ${money(guildId, fine.amount)}**\n👤 <@${fine.user_id}> • 👮 <@${fine.officer_id}>\n> ${String(fine.reason).slice(0, 160)} • <t:${Math.floor(Number(fine.created_at) / 1000)}:R>`;
}

const data = new SlashCommandBuilder()
  .setName("multa")
  .setDescription("Sistema de multas integrado à economia e à polícia.")
  .addSubcommand(sub => sub.setName("aplicar").setDescription("Polícia: aplica uma multa a um jogador.")
    .addUserOption(opt => opt.setName("usuario").setDescription("Jogador multado.").setRequired(true))
    .addIntegerOption(opt => opt.setName("valor").setDescription("Valor da multa.").setRequired(true).setMinValue(1).setMaxValue(1_000_000_000))
    .addStringOption(opt => opt.setName("motivo").setDescription("Infração/motivo.").setRequired(true).setMaxLength(500)))
  .addSubcommand(sub => sub.setName("pagar").setDescription("Paga uma multa pendente com sua carteira.")
    .addIntegerOption(opt => opt.setName("id").setDescription("ID da multa.").setRequired(true).setMinValue(1)))
  .addSubcommand(sub => sub.setName("listar").setDescription("Lista multas suas ou de outro jogador para a polícia.")
    .addUserOption(opt => opt.setName("usuario").setDescription("Apenas polícia pode consultar outra pessoa.")))
  .addSubcommand(sub => sub.setName("cancelar").setDescription("Polícia: cancela uma multa pendente.")
    .addIntegerOption(opt => opt.setName("id").setDescription("ID da multa.").setRequired(true).setMinValue(1))
    .addStringOption(opt => opt.setName("motivo").setDescription("Motivo do cancelamento.").setMaxLength(300)));

async function execute(interaction) {
  if (!interaction.guild) return interaction.reply({ content: "❌ Use este comando dentro do servidor.", flags: MessageFlags.Ephemeral });
  const sub = interaction.options.getSubcommand();

  if (sub === "aplicar") {
    if (!canManagePolice(interaction.member)) return interaction.reply({ content: "❌ Apenas a polícia/Staff pode aplicar multas.", flags: MessageFlags.Ephemeral });
    const target = interaction.options.getUser("usuario", true);
    const amount = interaction.options.getInteger("valor", true);
    const reason = interaction.options.getString("motivo", true);
    if (target.bot) return interaction.reply({ content: "❌ Não é possível multar um bot.", flags: MessageFlags.Ephemeral });
    const fine = fines.issueFine(interaction.guildId, target.id, interaction.user.id, amount, reason);
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0xF59E0B).setTitle("🚔・MULTA APLICADA").setDescription(`${target} recebeu uma multa de **${money(interaction.guildId, amount)}**.`).addFields(
        { name: "🆔 Multa", value: `#${fine.id}`, inline: true },
        { name: "👮 Responsável", value: `${interaction.user}`, inline: true },
        { name: "📝 Motivo", value: reason },
        { name: "💳 Pagamento", value: `O jogador pode usar \`/multa pagar id:${fine.id}\`.` }
      ).setTimestamp()]
    });
  }

  if (sub === "pagar") {
    const id = interaction.options.getInteger("id", true);
    const result = fines.payFine(interaction.guildId, id, interaction.user.id);
    if (!result.ok) {
      const messages = {
        not_found: "❌ Multa não encontrada.",
        not_owner: "❌ Essa multa não pertence a você.",
        not_pending: "❌ Essa multa não está pendente.",
        insufficient_funds: `❌ Saldo insuficiente. Você possui **${money(interaction.guildId, result.balance)}**.`
      };
      return interaction.reply({ content: messages[result.reason] || "❌ Não foi possível pagar a multa.", flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x57F287).setTitle("✅・MULTA PAGA").setDescription(`Multa **#${id}** paga por **${money(interaction.guildId, result.fine.amount)}**.`).addFields({ name: "Saldo restante", value: `**${money(interaction.guildId, result.after)}**` }).setTimestamp()],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "listar") {
    const target = interaction.options.getUser("usuario");
    if (target && target.id !== interaction.user.id && !canManagePolice(interaction.member)) return interaction.reply({ content: "❌ Apenas a polícia pode consultar multas de outra pessoa.", flags: MessageFlags.Ephemeral });
    const user = target || interaction.user;
    const rows = fines.listFines(interaction.guildId, user.id, 20);
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(color(interaction.guildId)).setTitle(`🚔・MULTAS • ${user.username}`).setThumbnail(user.displayAvatarURL({ size: 128 })).setDescription(rows.length ? rows.map(f => line(interaction.guildId, f)).join("\n\n").slice(0, 4000) : "Nenhuma multa registrada.").addFields({ name: "💳 Saldo atual", value: `**${money(interaction.guildId, economy.getBalance(interaction.guildId, user.id))}**` }).setTimestamp()],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "cancelar") {
    if (!canManagePolice(interaction.member)) return interaction.reply({ content: "❌ Apenas a polícia/Staff pode cancelar multas.", flags: MessageFlags.Ephemeral });
    const id = interaction.options.getInteger("id", true);
    const reason = interaction.options.getString("motivo") || "Cancelada pela autoridade";
    const fine = fines.cancelFine(interaction.guildId, id, interaction.user.id, reason);
    if (!fine) return interaction.reply({ content: "❌ Multa não encontrada ou ela já foi paga/cancelada.", flags: MessageFlags.Ephemeral });
    return interaction.reply({ content: `✅ Multa **#${id}** cancelada.`, flags: MessageFlags.Ephemeral });
  }
}

module.exports = { data, execute };
