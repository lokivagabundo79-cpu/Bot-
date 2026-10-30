const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const economy = require("../systems/economy/database");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { getGuildConfig, getRoleId, hexToInt } = require("../utils/guild-customization");


function canManageEconomy(member) {
  const roleId = getRoleId(member?.guild?.id, "economy_manager", null);
  return canManage(member) || hasNexoraPermission(member, "economy.manage") || Boolean(roleId && member?.roles?.cache?.has(String(roleId)));
}

function cfg(guildId) {
  return getGuildConfig(guildId);
}

function money(guildId, value) {
  const symbol = cfg(guildId)?.labels?.currency || "¥";
  return `${Math.max(0, Number(value) || 0).toLocaleString("pt-BR")} ${symbol}`;
}

function color(guildId) {
  return hexToInt(cfg(guildId)?.theme?.primary, 0xF4A7B9);
}

function baseEmbed(guildId, title) {
  return new EmbedBuilder()
    .setColor(color(guildId))
    .setTitle(title)
    .setFooter({ text: `${cfg(guildId)?.identity?.brandName || "RP"} • Economia` })
    .setTimestamp();
}

function transactionLine(guildId, row, ownerId = null) {
  const amount = money(guildId, row.amount);
  const reason = String(row.reason || "Sem motivo").slice(0, 90);
  const when = `<t:${Math.floor(Number(row.created_at) / 1000)}:R>`;

  if (row.type === "transfer" || row.type === "business_payment" || row.type === "business_withdrawal") {
    const outgoing = ownerId && String(row.from_user_id) === String(ownerId);
    return `${outgoing ? "🔻" : "🔺"} **${amount}** • ${row.from_user_id ? `<@${row.from_user_id}>` : "Sistema"} → ${row.to_user_id ? `<@${row.to_user_id}>` : "Sistema"}\n> ${reason} • ${when}`;
  }

  if (row.to_user_id && (!ownerId || String(row.to_user_id) === String(ownerId))) {
    return `🟢 **+${amount}** • ${reason} • ${when}`;
  }

  return `🔴 **-${amount}** • ${reason} • ${when}`;
}

const data = new SlashCommandBuilder()
  .setName("economia")
  .setDescription("Carteira, pagamentos, histórico e administração da economia RP.")
  .addSubcommand(sub => sub
    .setName("saldo")
    .setDescription("Mostra o saldo de uma carteira.")
    .addUserOption(opt => opt.setName("usuario").setDescription("Usuário. Deixe vazio para ver o seu.")))
  .addSubcommand(sub => sub
    .setName("pagar")
    .setDescription("Transfere dinheiro da sua carteira para outra pessoa.")
    .addUserOption(opt => opt.setName("usuario").setDescription("Quem receberá o pagamento.").setRequired(true))
    .addIntegerOption(opt => opt.setName("valor").setDescription("Valor do pagamento.").setRequired(true).setMinValue(1).setMaxValue(1_000_000_000))
    .addStringOption(opt => opt.setName("motivo").setDescription("Motivo/descrição do pagamento.").setMaxLength(200)))
  .addSubcommand(sub => sub
    .setName("historico")
    .setDescription("Mostra as últimas movimentações da carteira.")
    .addUserOption(opt => opt.setName("usuario").setDescription("Staff pode consultar outro usuário.")))
  .addSubcommand(sub => sub
    .setName("ranking")
    .setDescription("Mostra as maiores carteiras do servidor."))
  .addSubcommandGroup(group => group
    .setName("staff")
    .setDescription("Ferramentas administrativas da economia.")
    .addSubcommand(sub => sub
      .setName("adicionar")
      .setDescription("Adiciona dinheiro a uma carteira.")
      .addUserOption(opt => opt.setName("usuario").setDescription("Carteira alvo.").setRequired(true))
      .addIntegerOption(opt => opt.setName("valor").setDescription("Valor.").setRequired(true).setMinValue(1).setMaxValue(1_000_000_000))
      .addStringOption(opt => opt.setName("motivo").setDescription("Motivo do ajuste.").setMaxLength(200)))
    .addSubcommand(sub => sub
      .setName("remover")
      .setDescription("Remove dinheiro de uma carteira.")
      .addUserOption(opt => opt.setName("usuario").setDescription("Carteira alvo.").setRequired(true))
      .addIntegerOption(opt => opt.setName("valor").setDescription("Valor.").setRequired(true).setMinValue(1).setMaxValue(1_000_000_000))
      .addStringOption(opt => opt.setName("motivo").setDescription("Motivo do ajuste.").setMaxLength(200)))
    .addSubcommand(sub => sub
      .setName("definir")
      .setDescription("Define o saldo exato de uma carteira.")
      .addUserOption(opt => opt.setName("usuario").setDescription("Carteira alvo.").setRequired(true))
      .addIntegerOption(opt => opt.setName("valor").setDescription("Novo saldo.").setRequired(true).setMinValue(0).setMaxValue(1_000_000_000))
      .addStringOption(opt => opt.setName("motivo").setDescription("Motivo do ajuste.").setMaxLength(200))));

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: "❌ Use este comando dentro do servidor.", flags: MessageFlags.Ephemeral });
  }

  const group = interaction.options.getSubcommandGroup(false);
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (group === "staff") {
    if (!canManageEconomy(interaction.member)) {
      return interaction.reply({ content: "❌ Apenas a Staff pode usar os ajustes administrativos da economia.", flags: MessageFlags.Ephemeral });
    }

    const target = interaction.options.getUser("usuario", true);
    const value = interaction.options.getInteger("valor", true);
    const reason = interaction.options.getString("motivo") || `Ajuste da Staff por ${interaction.user.username}`;
    let result;

    if (sub === "adicionar") {
      result = economy.adjustBalance(guildId, target.id, value, {
        reason,
        actorId: interaction.user.id,
        type: "staff_credit"
      });
    } else if (sub === "remover") {
      result = economy.adjustBalance(guildId, target.id, -value, {
        reason,
        actorId: interaction.user.id,
        type: "staff_debit"
      });
    } else {
      result = economy.setBalance(guildId, target.id, value, {
        reason,
        actorId: interaction.user.id
      });
    }

    if (!result?.ok) {
      return interaction.reply({
        content: result?.reason === "insufficient_funds"
          ? `❌ ${target} possui apenas **${money(guildId, result.before)}**.`
          : "❌ Não foi possível alterar esse saldo.",
        flags: MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      embeds: [baseEmbed(guildId, "💰・SALDO ATUALIZADO")
        .setDescription(`${target} teve a carteira atualizada pela Staff.`)
        .addFields(
          { name: "Antes", value: `**${money(guildId, result.before)}**`, inline: true },
          { name: "Agora", value: `**${money(guildId, result.after)}**`, inline: true },
          { name: "Movimentação", value: `#${result.transactionId}`, inline: true },
          { name: "Motivo", value: String(reason).slice(0, 1024) }
        )],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "saldo") {
    const target = interaction.options.getUser("usuario") || interaction.user;
    const balance = economy.getBalance(guildId, target.id);
    const history = economy.listTransactions(guildId, target.id, 3);

    return interaction.reply({
      embeds: [baseEmbed(guildId, `💳・CARTEIRA • ${target.username}`)
        .setThumbnail(target.displayAvatarURL({ size: 128 }))
        .setDescription(`Saldo disponível: **${money(guildId, balance)}**`)
        .addFields({
          name: "🧾 Últimas movimentações",
          value: history.length ? history.map(row => transactionLine(guildId, row, target.id)).join("\n\n").slice(0, 1024) : "Nenhuma movimentação registrada."
        })],
      flags: target.id === interaction.user.id ? MessageFlags.Ephemeral : undefined
    });
  }

  if (sub === "pagar") {
    const target = interaction.options.getUser("usuario", true);
    const value = interaction.options.getInteger("valor", true);
    const reason = interaction.options.getString("motivo") || "Pagamento RP";

    if (target.bot) {
      return interaction.reply({ content: "❌ Você não pode pagar uma conta de bot.", flags: MessageFlags.Ephemeral });
    }

    const result = economy.transfer(guildId, interaction.user.id, target.id, value, {
      reason,
      actorId: interaction.user.id,
      type: "transfer"
    });

    if (!result.ok) {
      const message = result.reason === "insufficient_funds"
        ? `❌ Saldo insuficiente. Você possui **${money(guildId, result.balance)}**.`
        : result.reason === "same_account"
          ? "❌ Você não pode pagar a si mesmo."
          : "❌ Não foi possível concluir o pagamento.";
      return interaction.reply({ content: message, flags: MessageFlags.Ephemeral });
    }

    return interaction.reply({
      embeds: [baseEmbed(guildId, "💸・PAGAMENTO REALIZADO")
        .setDescription(`${interaction.user} pagou **${money(guildId, value)}** para ${target}.`)
        .addFields(
          { name: "Motivo", value: String(reason).slice(0, 1024) },
          { name: "Seu saldo", value: `**${money(guildId, result.fromAfter)}**`, inline: true },
          { name: "Comprovante", value: `#${result.transactionId}`, inline: true }
        )]
    });
  }

  if (sub === "historico") {
    const requested = interaction.options.getUser("usuario");
    if (requested && requested.id !== interaction.user.id && !canManageEconomy(interaction.member)) {
      return interaction.reply({ content: "❌ Apenas a Staff pode consultar o histórico financeiro de outra pessoa.", flags: MessageFlags.Ephemeral });
    }

    const target = requested || interaction.user;
    const rows = economy.listTransactions(guildId, target.id, 12);
    return interaction.reply({
      embeds: [baseEmbed(guildId, `🧾・EXTRATO • ${target.username}`)
        .setDescription(rows.length ? rows.map(row => transactionLine(guildId, row, target.id)).join("\n\n").slice(0, 3900) : "Nenhuma movimentação registrada.")
        .addFields({ name: "Saldo atual", value: `**${money(guildId, economy.getBalance(guildId, target.id))}**` })],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "ranking") {
    const rows = economy.leaderboard(guildId, 10);
    const lines = rows.map((row, i) => `${i + 1}. <@${row.user_id}> — **${money(guildId, row.balance)}**`);
    return interaction.reply({
      embeds: [baseEmbed(guildId, "🏦・RANKING ECONÔMICO")
        .setDescription(lines.join("\n") || "Nenhuma carteira registrada ainda.")]
    });
  }
}

module.exports = { data, execute };
