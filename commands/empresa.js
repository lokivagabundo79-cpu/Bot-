const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require("discord.js");

const business = require("../systems/business/database");
const territoryCatalog = require("../systems/territories/catalog");
const { canManageWorld } = require("../utils/world-permissions");
const { getGuildConfig, getRoleId, hexToInt } = require("../utils/guild-customization");

const PREFIX = "business";

function cfg(guildId) { return getGuildConfig(guildId); }
function money(guildId, value) {
  return `${Math.max(0, Number(value) || 0).toLocaleString("pt-BR")} ${cfg(guildId)?.labels?.currency || "¥"}`;
}
function color(guildId) { return hexToInt(cfg(guildId)?.theme?.primary, 0xF4A7B9); }
function fmtTs(ms, mode = "R") { return ms ? `<t:${Math.floor(Number(ms) / 1000)}:${mode}>` : "—"; }

function resolveTerritory(guildId, input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  if (/^#?\d+$/.test(raw)) {
    const id = Number(raw.replace("#", ""));
    const byId = territoryCatalog.getTerritoryById(guildId, id);
    if (byId) return byId;
  }
  const exact = territoryCatalog.getTerritoryByName(guildId, raw);
  if (exact) return exact;
  const lowered = raw.toLowerCase();
  const matches = territoryCatalog.listTerritories(guildId).filter(t => String(t.name).toLowerCase().includes(lowered));
  return matches.length === 1 ? matches[0] : null;
}

function isBusinessManager(interaction) {
  const roleId = getRoleId(interaction.guildId, "business_manager", null);
  return Boolean(roleId && interaction.member?.roles?.cache?.has(String(roleId)));
}

function isOwner(interaction, territory) {
  return String(territory.owner_user_id || "") === String(interaction.user.id);
}
function canOperate(interaction, territory) {
  return canManageWorld(interaction.member) || isBusinessManager(interaction) || isOwner(interaction, territory);
}
function canView(interaction, territory) {
  return canOperate(interaction, territory)
    || territoryCatalog.isPartner(interaction.guildId, territory.id, interaction.user.id)
    || territoryCatalog.isEmployee(interaction.guildId, territory.id, interaction.user.id);
}
function canDeposit(interaction, territory) {
  return canView(interaction, territory);
}

function txLine(guildId, row) {
  const icons = {
    deposit: "📥",
    withdrawal: "📤",
    payment: "💸",
    weekly_income: "🏦",
    profit_distribution: "🤝"
  };
  const who = row.counterparty_user_id ? ` • <@${row.counterparty_user_id}>` : row.user_id ? ` • <@${row.user_id}>` : "";
  return `${icons[row.type] || "🧾"} **#${row.id} • ${money(guildId, row.amount)}**${who}\n> ${String(row.reason || row.type).slice(0, 100)} • ${fmtTs(row.created_at)}`;
}

function panelPayload(interaction, territory) {
  const account = business.ensureBusinessAccount(interaction.guildId, territory.id);
  const partners = territoryCatalog.getPartnerSummary(interaction.guildId, territory.id);
  const contracts = territoryCatalog.getContractSummary(interaction.guildId, territory.id);
  const employees = territoryCatalog.listEmployees(interaction.guildId, territory.id);
  const history = business.listTransactions(interaction.guildId, territory.id, 4);
  const nextIncome = account.last_income_at ? Number(account.last_income_at) + business.WEEK_MS : null;
  const incomeReady = !nextIncome || Date.now() >= nextIncome;
  const operator = canOperate(interaction, territory);

  const embed = new EmbedBuilder()
    .setColor(territory.gang_color || color(interaction.guildId))
    .setTitle(`🏢・EMPRESA • ${territory.name}`)
    .setDescription(territory.description || "Painel financeiro e societário do estabelecimento.")
    .addFields(
      { name: "💰 Caixa", value: `**${money(interaction.guildId, account.balance)}**`, inline: true },
      { name: "📈 Renda semanal", value: `**${money(interaction.guildId, territory.weekly_income)}**`, inline: true },
      { name: "👑 Proprietário", value: territory.owner_user_id ? `<@${territory.owner_user_id}>` : "Não definido", inline: true },
      { name: "🤝 Sócios", value: partners.totalPartners ? `**${partners.totalPartners}** • ${partners.totalShare.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : "Nenhum", inline: true },
      { name: "👥 Funcionários", value: `**${employees.length}**`, inline: true },
      { name: "📑 Contratos ativos", value: `**${contracts.active}**`, inline: true },
      { name: "🗓️ Próxima renda", value: incomeReady ? "✅ **Disponível agora**" : `${fmtTs(nextIncome, "f")} (${fmtTs(nextIncome)})` },
      { name: "🧾 Últimas movimentações", value: history.length ? history.map(r => txLine(interaction.guildId, r)).join("\n\n").slice(0, 1024) : "Nenhuma movimentação." }
    )
    .setFooter({ text: `${cfg(interaction.guildId)?.identity?.brandName || "RP"} • Gestão empresarial` })
    .setTimestamp();

  const rows = [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:statement:${territory.id}`).setLabel("Extrato").setEmoji("🧾").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:deposit:${territory.id}`).setLabel("Depositar").setEmoji("📥").setStyle(ButtonStyle.Primary).setDisabled(!canDeposit(interaction, territory)),
    new ButtonBuilder().setCustomId(`${PREFIX}:income:${territory.id}`).setLabel("Receber renda").setEmoji("🏦").setStyle(ButtonStyle.Success).setDisabled(!operator || !incomeReady || !territory.weekly_income),
    new ButtonBuilder().setCustomId(`${PREFIX}:profit:${territory.id}`).setLabel("Distribuir lucros").setEmoji("🤝").setStyle(ButtonStyle.Success).setDisabled(!operator || Number(account.balance || 0) <= 0)
  )];

  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`territorypanel:partners:${interaction.guildId}:${territory.id}`).setLabel("Sócios").setEmoji("🤝").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`territorypanel:contracts:${interaction.guildId}:${territory.id}`).setLabel("Contratos").setEmoji("📑").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:refresh:${territory.id}`).setLabel("Atualizar").setEmoji("🔄").setStyle(ButtonStyle.Secondary)
  ));

  return { embeds: [embed], components: rows };
}

function statementPayload(interaction, territory) {
  const rows = business.listTransactions(interaction.guildId, territory.id, 20);
  const account = business.ensureBusinessAccount(interaction.guildId, territory.id);
  return {
    embeds: [new EmbedBuilder()
      .setColor(territory.gang_color || color(interaction.guildId))
      .setTitle(`🧾・EXTRATO • ${territory.name}`)
      .setDescription(rows.length ? rows.map(row => txLine(interaction.guildId, row)).join("\n\n").slice(0, 3900) : "Nenhuma movimentação registrada.")
      .addFields({ name: "💰 Caixa atual", value: `**${money(interaction.guildId, account.balance)}**` })
      .setTimestamp()],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:refresh:${territory.id}`).setLabel("Voltar ao painel").setEmoji("↩️").setStyle(ButtonStyle.Secondary)
    )]
  };
}

function amountModal(action, territory) {
  const labels = {
    deposit: ["Depositar no caixa", "Valor do depósito", "Motivo do aporte"],
    withdraw: ["Retirar do caixa", "Valor da retirada", "Motivo da retirada"],
    profit: ["Distribuir lucros", "Valor a distribuir", "Observação"]
  };
  const [title, amountLabel, reasonLabel] = labels[action];
  const modal = new ModalBuilder().setCustomId(`${PREFIX}:modal:${action}:${territory.id}`).setTitle(`${title} • ${territory.name}`.slice(0, 45));
  const amount = new TextInputBuilder().setCustomId("amount").setLabel(amountLabel).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15);
  if (action === "profit") {
    const account = business.ensureBusinessAccount(territory.guild_id, territory.id);
    if (account?.balance) amount.setValue(String(account.balance));
  }
  const reason = new TextInputBuilder().setCustomId("reason").setLabel(reasonLabel).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(200);
  modal.addComponents(new ActionRowBuilder().addComponents(amount), new ActionRowBuilder().addComponents(reason));
  return modal;
}

const data = new SlashCommandBuilder()
  .setName("empresa")
  .setDescription("Gerencia caixa, sócios e movimentações de um estabelecimento.")
  .addSubcommand(sub => sub.setName("painel").setDescription("Abre o painel empresarial.")
    .addStringOption(opt => opt.setName("territorio").setDescription("Nome ou ID do estabelecimento.").setRequired(true)))
  .addSubcommand(sub => sub.setName("pagar").setDescription("Paga uma pessoa usando o caixa da empresa.")
    .addStringOption(opt => opt.setName("territorio").setDescription("Nome ou ID.").setRequired(true))
    .addUserOption(opt => opt.setName("usuario").setDescription("Quem receberá.").setRequired(true))
    .addIntegerOption(opt => opt.setName("valor").setDescription("Valor.").setRequired(true).setMinValue(1).setMaxValue(1_000_000_000))
    .addStringOption(opt => opt.setName("motivo").setDescription("Salário, serviço, compra etc.").setMaxLength(200)))
  .addSubcommand(sub => sub.setName("sacar").setDescription("Retira dinheiro do caixa para a carteira do proprietário.")
    .addStringOption(opt => opt.setName("territorio").setDescription("Nome ou ID.").setRequired(true))
    .addIntegerOption(opt => opt.setName("valor").setDescription("Valor.").setRequired(true).setMinValue(1).setMaxValue(1_000_000_000))
    .addStringOption(opt => opt.setName("motivo").setDescription("Motivo da retirada.").setMaxLength(200)));

async function execute(interaction) {
  if (!interaction.guild) return interaction.reply({ content: "❌ Use este comando dentro do servidor.", flags: MessageFlags.Ephemeral });
  const sub = interaction.options.getSubcommand();
  const input = interaction.options.getString("territorio", true);
  const territory = resolveTerritory(interaction.guildId, input);
  if (!territory) return interaction.reply({ content: "❌ Não encontrei esse território/estabelecimento. Use o nome exato ou o ID.", flags: MessageFlags.Ephemeral });
  if (!canView(interaction, territory)) return interaction.reply({ content: "❌ Apenas proprietário, sócios, funcionários ou Staff podem acessar a gestão desta empresa.", flags: MessageFlags.Ephemeral });

  if (sub === "painel") {
    return interaction.reply({ ...panelPayload(interaction, territory), flags: MessageFlags.Ephemeral });
  }

  if (!canOperate(interaction, territory)) {
    return interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode movimentar o caixa dessa forma.", flags: MessageFlags.Ephemeral });
  }

  if (sub === "pagar") {
    const target = interaction.options.getUser("usuario", true);
    const value = interaction.options.getInteger("valor", true);
    const reason = interaction.options.getString("motivo") || "Pagamento empresarial";
    if (target.bot) return interaction.reply({ content: "❌ O pagamento precisa ser destinado a um jogador.", flags: MessageFlags.Ephemeral });
    const result = business.payUser(interaction.guildId, territory.id, target.id, value, { actorId: interaction.user.id, reason });
    if (!result.ok) return interaction.reply({ content: `❌ Caixa insuficiente. Disponível: **${money(interaction.guildId, result.balance)}**.`, flags: MessageFlags.Ephemeral });
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x57F287).setTitle("💸・PAGAMENTO EMPRESARIAL").setDescription(`**${territory.name}** pagou **${money(interaction.guildId, value)}** para ${target}.`).addFields({ name: "Motivo", value: reason }, { name: "Caixa restante", value: `**${money(interaction.guildId, result.businessAfter)}**` }).setTimestamp()],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "sacar") {
    const value = interaction.options.getInteger("valor", true);
    const reason = interaction.options.getString("motivo") || "Retirada do proprietário";
    if (!territory.owner_user_id) {
      return interaction.reply({ content: "❌ Defina um proprietário antes de retirar dinheiro do caixa.", flags: MessageFlags.Ephemeral });
    }
    const recipientId = territory.owner_user_id;
    const result = business.withdraw(interaction.guildId, territory.id, recipientId, value, { actorId: interaction.user.id, reason });
    if (!result.ok) return interaction.reply({ content: `❌ Caixa insuficiente. Disponível: **${money(interaction.guildId, result.balance)}**.`, flags: MessageFlags.Ephemeral });
    return interaction.reply({ content: `✅ **${money(interaction.guildId, value)}** retirados do caixa. Novo saldo: **${money(interaction.guildId, result.businessAfter)}**.`, flags: MessageFlags.Ephemeral });
  }
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;
  if (!interaction.guild) return true;
  const [, action, territoryId] = id.split(":");
  const territory = territoryCatalog.getTerritoryById(interaction.guildId, Number(territoryId));
  if (!territory) {
    await interaction.reply({ content: "❌ Esse estabelecimento não existe mais.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }
  if (!canView(interaction, territory)) {
    await interaction.reply({ content: "❌ Você não possui acesso a esta empresa.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  if (action === "refresh") {
    await interaction.update(panelPayload(interaction, territory));
    return true;
  }
  if (action === "statement") {
    await interaction.update(statementPayload(interaction, territory));
    return true;
  }
  if (action === "deposit") {
    if (!canDeposit(interaction, territory)) return true;
    await interaction.showModal(amountModal("deposit", territory));
    return true;
  }
  if (action === "income") {
    if (!canOperate(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode receber a renda.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const result = business.collectWeeklyIncome(interaction.guildId, territory.id, territory.weekly_income, interaction.user.id);
    if (!result.ok) {
      const msg = result.reason === "cooldown" ? `⏳ A renda semanal já foi recebida. Próxima liberação ${fmtTs(result.nextAt)}.` : "❌ Este estabelecimento não possui renda semanal configurada.";
      await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update(panelPayload(interaction, territory));
    await interaction.followUp({ content: `🏦 Renda semanal de **${money(interaction.guildId, territory.weekly_income)}** adicionada ao caixa.`, flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }
  if (action === "profit") {
    if (!canOperate(interaction, territory)) return true;
    await interaction.showModal(amountModal("profit", territory));
    return true;
  }
  return false;
}

async function handleModal(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:modal:`)) return false;
  const [, , action, territoryId] = id.split(":");
  const territory = territoryCatalog.getTerritoryById(interaction.guildId, Number(territoryId));
  if (!territory) {
    await interaction.reply({ content: "❌ Empresa não encontrada.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const raw = interaction.fields.getTextInputValue("amount").replace(/[^0-9]/g, "");
  const amount = Number(raw);
  const reason = interaction.fields.getTextInputValue("reason") || "Movimentação empresarial";
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    await interaction.reply({ content: "❌ Informe um valor inteiro maior que zero.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "deposit") {
    if (!canDeposit(interaction, territory)) return true;
    const result = business.deposit(interaction.guildId, territory.id, interaction.user.id, amount, { actorId: interaction.user.id, reason });
    if (!result.ok) {
      await interaction.reply({ content: `❌ Saldo pessoal insuficiente. Você possui **${money(interaction.guildId, result.balance)}**.`, flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.reply({ content: `✅ **${money(interaction.guildId, amount)}** depositados no caixa de **${territory.name}**.`, ...panelPayload(interaction, territory), flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "profit") {
    if (!canOperate(interaction, territory)) return true;
    const partners = territoryCatalog.listPartners(interaction.guildId, territory.id);
    const result = business.distributeProfits(interaction.guildId, territory.id, {
      ownerId: territory.owner_user_id,
      partners,
      amount,
      actorId: interaction.user.id
    });
    if (!result.ok) {
      const msg = result.reason === "no_owner" ? "❌ Defina um proprietário antes de distribuir lucros."
        : result.reason === "invalid_shares" ? "❌ A soma das participações dos sócios ultrapassa 100%."
          : `❌ Caixa insuficiente. Disponível: **${money(interaction.guildId, result.balance)}**.`;
      await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
      return true;
    }
    const payouts = result.payouts.map(p => `${p.role === "owner" ? "👑" : "🤝"} <@${p.userId}> — **${money(interaction.guildId, p.amount)}**`).join("\n");
    await interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x57F287).setTitle("🤝・LUCROS DISTRIBUÍDOS").setDescription(`**${money(interaction.guildId, amount)}** saíram do caixa de **${territory.name}**.\n\n${payouts}`).addFields({ name: "Caixa restante", value: `**${money(interaction.guildId, result.after)}**` }).setTimestamp()],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  return false;
}

module.exports = { data, execute, handleButton, handleModal };
