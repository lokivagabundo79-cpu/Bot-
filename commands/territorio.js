const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  StringSelectMenuBuilder,
  MessageFlags
} = require("discord.js");

const db = require("../database");
const territoryCatalog = require("../systems/territories/catalog");
const { canManageWorld } = require("../utils/world-permissions");
const { getGuildConfig } = require("../utils/guild-customization");

const PANEL_PREFIX = "territorypanel";

function isStaff(interaction) {
  return canManageWorld(interaction.member);
}

function validUrl(value) {
  if (!value) return true;
  try { new URL(value); return true; } catch { return false; }
}

function currency(guildId) {
  try { return getGuildConfig(guildId)?.labels?.currency || "¥"; }
  catch { return "¥"; }
}

function formatMoney(guildId, value) {
  const amount = Math.max(0, Number(value) || 0);
  return amount ? `${amount.toLocaleString("pt-BR")} ${currency(guildId)}` : "Não definido";
}

function formatPoints(value) {
  const amount = Math.max(0, Number(value) || 0);
  return amount ? `${amount.toLocaleString("pt-BR")} pontos` : "Não definido";
}

function controlText(territory) {
  if (territory.gang_name) {
    return `🏴 **${territory.gang_name}${territory.gang_tag ? ` [${territory.gang_tag}]` : ""}**`;
  }
  if (territory.owner_user_id) return `👤 <@${territory.owner_user_id}>`;
  return "🟢 Livre";
}

function territoryEmbed(territory, guildId) {
  const employees = territoryCatalog.listEmployees(guildId, territory.id);
  const partners = territoryCatalog.getPartnerSummary(guildId, territory.id);
  const contracts = territoryCatalog.getContractSummary(guildId, territory.id);
  return new EmbedBuilder()
    .setTitle(`🗺️・${territory.name}`)
    .setDescription(territory.description || "Nenhuma descrição definida.")
    .addFields(
      { name: `💴 Preço em ${currency(guildId)}`, value: `**${formatMoney(guildId, territory.price)}**`, inline: true },
      { name: "🏆 Preço em Pontos", value: `**${formatPoints(territory.points_price)}**`, inline: true },
      { name: "🏴 Controle", value: controlText(territory), inline: true },
      { name: "👥 Funcionários", value: `**${employees.length}**`, inline: true },
      { name: "🤝 Sócios", value: partners.totalPartners ? `**${partners.totalPartners}** • ${formatPercent(partners.totalShare)}` : "Nenhum", inline: true },
      { name: "📑 Contratos ativos", value: `**${contracts.active}**`, inline: true },
      { name: "💰 Renda Semanal", value: `**${formatMoney(guildId, territory.weekly_income)}**`, inline: true },
      { name: "🆔 ID", value: `${territory.id}`, inline: true }
    )
    .setColor(territory.gang_color || 0xD946EF)
    .setTimestamp();
}

function employeeText(guildId, territoryId) {
  const rows = territoryCatalog.listEmployees(guildId, territoryId);
  if (!rows.length) return "Nenhum funcionário cadastrado.";
  return rows.map(row => `<@${row.user_id}>`).join(" • ").slice(0, 1000);
}

function formatPercent(value) {
  const number = Math.max(0, Number(value) || 0);
  return `${number.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

function partnerSummaryText(guildId, territoryId) {
  const summary = territoryCatalog.getPartnerSummary(guildId, territoryId);
  if (!summary.totalPartners) return "Nenhum sócio cadastrado.";
  return `**${summary.totalPartners}** sócio(s) • **${formatPercent(summary.totalShare)}** distribuídos`;
}

function contractStatusLabel(status) {
  if (status === "finished") return "✅ Encerrado";
  if (status === "cancelled") return "❌ Cancelado";
  return "🟢 Ativo";
}

function contractSummaryText(guildId, territoryId) {
  const summary = territoryCatalog.getContractSummary(guildId, territoryId);
  return `🟢 **${summary.active}** ativos • ✅ **${summary.finished}** encerrados • ❌ **${summary.cancelled}** cancelados`;
}

function canViewTerritory(interaction, territory) {
  return canManageTerritory(interaction, territory)
    || territoryCatalog.isEmployee(interaction.guildId, territory.id, interaction.user.id)
    || territoryCatalog.isPartner(interaction.guildId, territory.id, interaction.user.id);
}

function buildPartnersPanel(interaction, territory) {
  const guildId = interaction.guildId;
  const partners = territoryCatalog.listPartners(guildId, territory.id);
  const summary = territoryCatalog.getPartnerSummary(guildId, territory.id);
  const remaining = Math.max(0, 100 - summary.totalShare);
  const income = Math.max(0, Number(territory.weekly_income) || 0);

  const lines = partners.length
    ? partners.slice(0, 20).map((partner, index) => {
        const weekly = Math.floor(income * partner.share_percent / 100);
        const role = partner.role ? ` • ${partner.role}` : "";
        const investment = partner.invested_amount ? ` • Investido: ${formatMoney(guildId, partner.invested_amount)}` : "";
        return `**${index + 1}.** <@${partner.user_id}> — **${formatPercent(partner.share_percent)}**${role}${investment}\n↳ Estimativa semanal: **${formatMoney(guildId, weekly)}**`;
      }).join("\n\n")
    : "Nenhum sócio cadastrado.";

  const embed = new EmbedBuilder()
    .setColor(territory.gang_color || 0xD946EF)
    .setTitle(`🤝・SÓCIOS • ${territory.name}`)
    .setDescription(lines.slice(0, 3900))
    .addFields(
      { name: "📊 Participação distribuída", value: `**${formatPercent(summary.totalShare)}**`, inline: true },
      { name: "👑 Participação restante", value: `**${formatPercent(remaining)}**`, inline: true },
      { name: "💰 Capital investido", value: `**${formatMoney(guildId, summary.totalInvested)}**`, inline: true },
      { name: "💴 Renda semanal usada na estimativa", value: `**${formatMoney(guildId, income)}**`, inline: false }
    )
    .setFooter({ text: "O percentual dos sócios não pode ultrapassar 100%. A participação restante fica livre para o proprietário." })
    .setTimestamp();

  const components = [];
  const manageable = canManageTerritory(interaction, territory);

  if (manageable) {
    components.push(new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`${PANEL_PREFIX}:partneredit:${guildId}:${territory.id}`)
        .setPlaceholder("Adicionar ou editar um sócio")
        .setMinValues(1)
        .setMaxValues(1)
    ));

    if (partners.length) {
      components.push(new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`${PANEL_PREFIX}:partnerremove:${guildId}:${territory.id}`)
          .setPlaceholder("Remover um sócio...")
          .addOptions(partners.slice(0, 25).map(partner => ({
            label: `${partner.role || "Sócio"} • ${formatPercent(partner.share_percent)}`.slice(0, 100),
            description: `ID ${partner.user_id}`.slice(0, 100),
            value: partner.user_id
          })))
      ));
    }
  }

  components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PANEL_PREFIX}:back:${guildId}:${territory.id}`)
      .setLabel("Voltar ao território")
      .setEmoji("↩️")
      .setStyle(ButtonStyle.Secondary)
  ));

  return { content: null, embeds: [embed], components };
}

function partnerModal(guildId, territory, userId) {
  const current = territoryCatalog.getPartner(guildId, territory.id, userId);
  const modal = new ModalBuilder()
    .setCustomId(`${PANEL_PREFIX}:partnermodal:${guildId}:${territory.id}:${userId}`)
    .setTitle(`${current ? "Editar" : "Adicionar"} sócio`.slice(0, 45));

  const share = new TextInputBuilder()
    .setCustomId("share")
    .setLabel("Participação (%)")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(8)
    .setPlaceholder("Ex.: 25 ou 12,5")
    .setValue(String(current?.share_percent ?? ""));

  const invested = new TextInputBuilder()
    .setCustomId("invested")
    .setLabel(`Valor investido (${currency(guildId)})`)
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(20)
    .setPlaceholder("Ex.: 50000")
    .setValue(current?.invested_amount ? String(current.invested_amount) : "");

  const role = new TextInputBuilder()
    .setCustomId("role")
    .setLabel("Função / cargo societário")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(80)
    .setPlaceholder("Ex.: Sócio administrador")
    .setValue(String(current?.role || "").slice(0, 80));

  const note = new TextInputBuilder()
    .setCustomId("note")
    .setLabel("Observações do sócio")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(500)
    .setPlaceholder("Responsabilidades, acordo, limites...")
    .setValue(String(current?.note || "").slice(0, 500));

  modal.addComponents(
    new ActionRowBuilder().addComponents(share),
    new ActionRowBuilder().addComponents(invested),
    new ActionRowBuilder().addComponents(role),
    new ActionRowBuilder().addComponents(note)
  );
  return modal;
}

function buildContractsPanel(interaction, territory) {
  const guildId = interaction.guildId;
  const contracts = territoryCatalog.listContracts(guildId, territory.id, null, 25);
  const summary = territoryCatalog.getContractSummary(guildId, territory.id);
  const recent = contracts.slice(0, 8);

  const description = recent.length
    ? recent.map(contract => {
        const party = contract.counterparty_user_id ? ` • <@${contract.counterparty_user_id}>` : "";
        return `**#${contract.id} • ${contract.title}**\n${contractStatusLabel(contract.status)} • ${contract.contract_type}${party}${contract.amount ? ` • ${formatMoney(guildId, contract.amount)}` : ""}`;
      }).join("\n\n")
    : "Nenhum contrato cadastrado para este território.";

  const embed = new EmbedBuilder()
    .setColor(territory.gang_color || 0xD946EF)
    .setTitle(`📑・CONTRATOS • ${territory.name}`)
    .setDescription(description.slice(0, 3900))
    .addFields(
      { name: "🟢 Ativos", value: `**${summary.active}**`, inline: true },
      { name: "✅ Encerrados", value: `**${summary.finished}**`, inline: true },
      { name: "❌ Cancelados", value: `**${summary.cancelled}**`, inline: true }
    )
    .setFooter({ text: "Contratos podem representar sociedade, fornecimento, aluguel, serviço, emprego, parceria ou outros acordos de RP." })
    .setTimestamp();

  const components = [];
  const manageable = canManageTerritory(interaction, territory);

  if (manageable) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:contractuser:${guildId}:${territory.id}`)
        .setLabel("Contrato com pessoa")
        .setEmoji("👤")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:contractfree:${guildId}:${territory.id}`)
        .setLabel("Contrato geral")
        .setEmoji("📄")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:back:${guildId}:${territory.id}`)
        .setLabel("Voltar")
        .setEmoji("↩️")
        .setStyle(ButtonStyle.Secondary)
    ));
  } else {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:back:${guildId}:${territory.id}`)
        .setLabel("Voltar")
        .setEmoji("↩️")
        .setStyle(ButtonStyle.Secondary)
    ));
  }

  if (contracts.length) {
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`${PANEL_PREFIX}:contractselect:${guildId}:${territory.id}`)
        .setPlaceholder("Abrir um contrato...")
        .addOptions(contracts.map(contract => ({
          label: `#${contract.id} • ${contract.title}`.slice(0, 100),
          description: `${contractStatusLabel(contract.status).replace(/[✅❌🟢]/g, "").trim()} • ${contract.contract_type}`.slice(0, 100),
          value: String(contract.id)
        })))
    ));
  }

  return { content: null, embeds: [embed], components };
}

function contractPartyPayload(guildId, territoryId) {
  return {
    content: "👤 Escolha a pessoa/parte que ficará vinculada ao contrato:",
    embeds: [],
    components: [
      new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId(`${PANEL_PREFIX}:contractparty:${guildId}:${territoryId}`)
          .setPlaceholder("Escolha a contraparte")
          .setMinValues(1)
          .setMaxValues(1)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PANEL_PREFIX}:contracts:${guildId}:${territoryId}`)
          .setLabel("Voltar")
          .setEmoji("↩️")
          .setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function contractModal(guildId, territory, counterpartyUserId = null) {
  const party = counterpartyUserId || "none";
  const modal = new ModalBuilder()
    .setCustomId(`${PANEL_PREFIX}:contractmodal:${guildId}:${territory.id}:${party}`)
    .setTitle(`Novo contrato • ${territory.name}`.slice(0, 45));

  const title = new TextInputBuilder()
    .setCustomId("title")
    .setLabel("Título do contrato")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(80)
    .setPlaceholder("Ex.: Fornecimento semanal de alimentos");

  const type = new TextInputBuilder()
    .setCustomId("type")
    .setLabel("Tipo")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(50)
    .setPlaceholder("Sociedade, aluguel, emprego, parceria...");

  const amount = new TextInputBuilder()
    .setCustomId("amount")
    .setLabel(`Valor do contrato (${currency(guildId)})`)
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(20)
    .setPlaceholder("Ex.: 15000");

  const payment = new TextInputBuilder()
    .setCustomId("payment")
    .setLabel("Pagamento / vigência")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(250)
    .setPlaceholder("Ex.: Semanal • válido até 30/10");

  const terms = new TextInputBuilder()
    .setCustomId("terms")
    .setLabel("Termos e condições")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000)
    .setPlaceholder("Obrigações, condições de quebra, entregas, multas...");

  modal.addComponents(
    new ActionRowBuilder().addComponents(title),
    new ActionRowBuilder().addComponents(type),
    new ActionRowBuilder().addComponents(amount),
    new ActionRowBuilder().addComponents(payment),
    new ActionRowBuilder().addComponents(terms)
  );
  return modal;
}

function buildContractDetail(interaction, territory, contract) {
  const guildId = interaction.guildId;
  const party = contract.counterparty_user_id ? `<@${contract.counterparty_user_id}>` : "Contrato geral / sem usuário vinculado";
  const embed = new EmbedBuilder()
    .setColor(contract.status === "active" ? 0x22C55E : contract.status === "cancelled" ? 0xEF4444 : 0x64748B)
    .setTitle(`📑・CONTRATO #${contract.id}`)
    .setDescription(`**${contract.title}**`)
    .addFields(
      { name: "📌 Status", value: contractStatusLabel(contract.status), inline: true },
      { name: "🗂️ Tipo", value: contract.contract_type || "Outro", inline: true },
      { name: "👤 Contraparte", value: party, inline: false },
      { name: "💰 Valor", value: formatMoney(guildId, contract.amount), inline: true },
      { name: "🗓️ Pagamento / Vigência", value: contract.payment_terms || "Não definido", inline: true },
      { name: "📝 Termos", value: contract.terms || "Sem termos registrados.", inline: false },
      { name: "✍️ Criado por", value: contract.created_by ? `<@${contract.created_by}>` : "Não informado", inline: true },
      { name: "📅 Criado em", value: `<t:${Math.floor(contract.created_at / 1000)}:f>`, inline: true }
    );

  if (contract.closed_at) {
    embed.addFields({ name: "🔒 Finalizado em", value: `<t:${Math.floor(contract.closed_at / 1000)}:f>${contract.closed_by ? ` por <@${contract.closed_by}>` : ""}`, inline: false });
  }

  const buttons = [
    new ButtonBuilder()
      .setCustomId(`${PANEL_PREFIX}:contracts:${guildId}:${territory.id}`)
      .setLabel("Voltar aos contratos")
      .setEmoji("↩️")
      .setStyle(ButtonStyle.Secondary)
  ];

  if (contract.status === "active" && canManageTerritory(interaction, territory)) {
    buttons.unshift(
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:contractfinish:${guildId}:${territory.id}:${contract.id}`)
        .setLabel("Encerrar")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:contractcancel:${guildId}:${territory.id}:${contract.id}`)
        .setLabel("Cancelar")
        .setEmoji("❌")
        .setStyle(ButtonStyle.Danger)
    );
  }

  return { content: null, embeds: [embed], components: [new ActionRowBuilder().addComponents(...buttons)] };
}

function canManageTerritory(interaction, territory) {
  return isStaff(interaction) || territory?.owner_user_id === interaction.user.id;
}

function buildManagementPanel(interaction, territory) {
  const guildId = interaction.guildId;
  const staff = isStaff(interaction);
  const owner = territory.owner_user_id === interaction.user.id;
  const canManage = staff || owner;
  const partnerViewer = territoryCatalog.isPartner(guildId, territory.id, interaction.user.id);
  const employeeViewer = territoryCatalog.isEmployee(guildId, territory.id, interaction.user.id);
  const partnerSummary = territoryCatalog.getPartnerSummary(guildId, territory.id);
  const contractSummary = territoryCatalog.getContractSummary(guildId, territory.id);

  const embed = new EmbedBuilder()
    .setColor(territory.gang_color || 0xD946EF)
    .setTitle(`🏪・${territory.name}`)
    .setDescription(territory.description || "Painel de administração deste território.")
    .addFields(
      { name: "👤 Proprietário", value: territory.owner_user_id ? `<@${territory.owner_user_id}>` : "🟢 Sem proprietário", inline: true },
      { name: "🤝 Sócios", value: partnerSummary.totalPartners ? `**${partnerSummary.totalPartners}** • ${formatPercent(partnerSummary.totalShare)} distribuídos` : "Nenhum sócio", inline: true },
      { name: "📑 Contratos ativos", value: `**${contractSummary.active}**`, inline: true },
      { name: "👥 Funcionários", value: employeeText(guildId, territory.id), inline: false },
      { name: "💰 Renda Semanal", value: `**${formatMoney(guildId, territory.weekly_income)}**`, inline: true },
      { name: "📈 Demanda", value: territory.demand || "Não definida", inline: true },
      { name: "📋 Task do Território", value: territory.task || "Nenhuma task definida.", inline: false },
      { name: "🏴 Controle / Gangue", value: controlText(territory), inline: true },
      { name: "🆔 Território", value: `#${territory.id}`, inline: true }
    )
    .setFooter({ text: canManage ? "Administre dados, equipe, sociedade, contratos e caixa pelos botões abaixo." : "Painel somente para consulta." })
    .setTimestamp();

  if (territory.image_url) embed.setThumbnail(territory.image_url);

  const components = [];
  if (canManage) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:edit:${guildId}:${territory.id}`)
        .setLabel("Editar dados")
        .setEmoji("✏️")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:employees:${guildId}:${territory.id}`)
        .setLabel("Funcionários")
        .setEmoji("👥")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:partners:${guildId}:${territory.id}`)
        .setLabel("Sócios")
        .setEmoji("🤝")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:contracts:${guildId}:${territory.id}`)
        .setLabel("Contratos")
        .setEmoji("📑")
        .setStyle(ButtonStyle.Secondary)
    ));
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`business:refresh:${territory.id}`)
        .setLabel("Empresa / Caixa")
        .setEmoji("🏢")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:refresh:${guildId}:${territory.id}`)
        .setLabel("Atualizar")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary)
    ));
  }

  if (!canManage && partnerViewer) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:partners:${guildId}:${territory.id}`)
        .setLabel("Sócios")
        .setEmoji("🤝")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:contracts:${guildId}:${territory.id}`)
        .setLabel("Contratos")
        .setEmoji("📑")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`business:refresh:${territory.id}`)
        .setLabel("Empresa / Caixa")
        .setEmoji("🏢")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:refresh:${guildId}:${territory.id}`)
        .setLabel("Atualizar")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary)
    ));
  }

  if (!canManage && !partnerViewer && employeeViewer) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`business:refresh:${territory.id}`)
        .setLabel("Empresa / Caixa")
        .setEmoji("🏢")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:refresh:${guildId}:${territory.id}`)
        .setLabel("Atualizar")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary)
    ));
  }

  if (staff) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:owner:${guildId}:${territory.id}`)
        .setLabel("Definir proprietário")
        .setEmoji("👤")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:clearowner:${guildId}:${territory.id}`)
        .setLabel("Remover proprietário")
        .setEmoji("🚫")
        .setStyle(ButtonStyle.Danger)
        .setDisabled(!territory.owner_user_id),
      new ButtonBuilder()
        .setCustomId(`${PANEL_PREFIX}:clearemployees:${guildId}:${territory.id}`)
        .setLabel("Limpar funcionários")
        .setEmoji("🧹")
        .setStyle(ButtonStyle.Secondary)
    ));
  }

  return { content: null, embeds: [embed], components };
}

function editModal(territory, guildId) {
  const modal = new ModalBuilder()
    .setCustomId(`${PANEL_PREFIX}:modaledit:${guildId}:${territory.id}`)
    .setTitle(`Editar • ${territory.name}`.slice(0, 45));

  const name = new TextInputBuilder()
    .setCustomId("name")
    .setLabel("Nome")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(50)
    .setValue(String(territory.name || "").slice(0, 50));

  const income = new TextInputBuilder()
    .setCustomId("weekly_income")
    .setLabel("Renda semanal")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(20)
    .setPlaceholder("Ex.: 15000")
    .setValue(String(territory.weekly_income || 0));

  const demand = new TextInputBuilder()
    .setCustomId("demand")
    .setLabel("Demanda")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(100)
    .setPlaceholder("Ex.: Alta • 30 clientes/semana")
    .setValue(String(territory.demand || "").slice(0, 100));

  const task = new TextInputBuilder()
    .setCustomId("task")
    .setLabel("Task do território")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(500)
    .setPlaceholder("Ex.: Fazer 3 entregas e manter o comércio aberto por 1h.")
    .setValue(String(territory.task || "").slice(0, 500));

  const description = new TextInputBuilder()
    .setCustomId("description")
    .setLabel("Descrição")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(1000)
    .setValue(String(territory.description || "").slice(0, 1000));

  modal.addComponents(
    new ActionRowBuilder().addComponents(name),
    new ActionRowBuilder().addComponents(income),
    new ActionRowBuilder().addComponents(demand),
    new ActionRowBuilder().addComponents(task),
    new ActionRowBuilder().addComponents(description)
  );
  return modal;
}

function pickOwnerPayload(guildId, territoryId) {
  return {
    content: "👤 Selecione o usuário que será o **proprietário** do território:",
    components: [new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`${PANEL_PREFIX}:selectowner:${guildId}:${territoryId}`)
        .setPlaceholder("Escolha o proprietário")
        .setMinValues(1)
        .setMaxValues(1)
    )],
    flags: MessageFlags.Ephemeral
  };
}

function pickEmployeesPayload(guildId, territoryId) {
  return {
    content: [
      "👥 Selecione os **funcionários** do território.",
      "A lista escolhida substituirá a lista atual. Você pode selecionar até 25 pessoas."
    ].join("\n"),
    components: [new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`${PANEL_PREFIX}:selectemployees:${guildId}:${territoryId}`)
        .setPlaceholder("Escolha os funcionários")
        .setMinValues(1)
        .setMaxValues(25)
    )],
    flags: MessageFlags.Ephemeral
  };
}

const data = new SlashCommandBuilder()
  .setName("territorio")
  .setDescription("Administração dos territórios do servidor.")
  .addSubcommand(sub => sub.setName("criar").setDescription("Cria um território. Somente Staff.")
    .addStringOption(o => o.setName("nome").setDescription("Nome do território.").setRequired(true).setMaxLength(50))
    .addStringOption(o => o.setName("descricao").setDescription("Descrição do território.").setRequired(false).setMaxLength(1000))
    .addStringOption(o => o.setName("imagem").setDescription("URL da imagem do território.").setRequired(false).setMaxLength(500))
    .addIntegerOption(o => o.setName("preco").setDescription("Preço do território em moeda.").setRequired(false).setMinValue(0).setMaxValue(1000000000))
    .addIntegerOption(o => o.setName("pontos").setDescription("Preço alternativo em pontos.").setRequired(false).setMinValue(0).setMaxValue(1000000000)))
  .addSubcommand(sub => sub.setName("editar").setDescription("Edita um território. Somente Staff.")
    .addStringOption(o => o.setName("nome").setDescription("Território atual.").setRequired(true))
    .addStringOption(o => o.setName("novo_nome").setDescription("Novo nome.").setRequired(false).setMaxLength(50))
    .addStringOption(o => o.setName("descricao").setDescription("Nova descrição.").setRequired(false).setMaxLength(1000))
    .addStringOption(o => o.setName("imagem").setDescription("Nova URL da imagem.").setRequired(false).setMaxLength(500))
    .addIntegerOption(o => o.setName("preco").setDescription("Novo preço em moeda.").setRequired(false).setMinValue(0).setMaxValue(1000000000))
    .addIntegerOption(o => o.setName("pontos").setDescription("Novo preço em pontos.").setRequired(false).setMinValue(0).setMaxValue(1000000000)))
  .addSubcommand(sub => sub.setName("preco").setDescription("Altera os preços de um território.")
    .addStringOption(o => o.setName("nome").setDescription("Nome do território.").setRequired(true))
    .addIntegerOption(o => o.setName("yen").setDescription("Preço em moeda. Use 0 para remover.").setRequired(false).setMinValue(0).setMaxValue(1000000000))
    .addIntegerOption(o => o.setName("pontos").setDescription("Preço em pontos. Use 0 para remover.").setRequired(false).setMinValue(0).setMaxValue(1000000000)))
  .addSubcommand(sub => sub.setName("remover").setDescription("Remove um território. Somente Staff.")
    .addStringOption(o => o.setName("nome").setDescription("Território.").setRequired(true)))
  .addSubcommand(sub => sub.setName("dominar").setDescription("Define qual gangue controla o território.")
    .addStringOption(o => o.setName("territorio").setDescription("Território.").setRequired(true))
    .addStringOption(o => o.setName("gangue").setDescription("Gangue que controlará o território.").setRequired(true)))
  .addSubcommand(sub => sub.setName("liberar").setDescription("Remove o controle da gangue sobre o território.")
    .addStringOption(o => o.setName("territorio").setDescription("Território.").setRequired(true)))
  .addSubcommand(sub => sub.setName("entregar").setDescription("Entrega o território diretamente a um comprador.")
    .addStringOption(o => o.setName("territorio").setDescription("Território.").setRequired(true))
    .addUserOption(o => o.setName("comprador").setDescription("Novo proprietário.").setRequired(true)))
  .addSubcommand(sub => sub.setName("painel").setDescription("Abre o painel administrativo de um território.")
    .addStringOption(o => o.setName("territorio").setDescription("Nome do território.").setRequired(true)));

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: "❌ Use este comando dentro do servidor.", flags: MessageFlags.Ephemeral });
  }

  const sub = interaction.options.getSubcommand();

  if (sub === "painel") {
    const territory = territoryCatalog.getTerritoryByName(interaction.guildId, interaction.options.getString("territorio", true));
    if (!territory) return interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    if (!canViewTerritory(interaction, territory)) {
      return interaction.reply({ content: "❌ Apenas a Staff, o proprietário, sócios ou funcionários podem abrir este painel.", flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({ ...buildManagementPanel(interaction, territory), flags: MessageFlags.Ephemeral });
  }

  if (!isStaff(interaction)) {
    return interaction.reply({ content: "❌ Apenas Staff ou Gerência de Sistemas RP pode administrar territórios.", flags: MessageFlags.Ephemeral });
  }

  if (sub === "criar") {
    const name = interaction.options.getString("nome", true);
    const description = interaction.options.getString("descricao") || "";
    const image = interaction.options.getString("imagem");
    const price = interaction.options.getInteger("preco") ?? 0;
    const points = interaction.options.getInteger("pontos") ?? 0;
    if (!validUrl(image)) return interaction.reply({ content: "❌ A URL da imagem não é válida.", flags: MessageFlags.Ephemeral });
    if (db.getTerritoryByName(interaction.guildId, name)) return interaction.reply({ content: "❌ Já existe um território com esse nome.", flags: MessageFlags.Ephemeral });
    const created = db.createTerritory(interaction.guildId, name, description, image, interaction.user.id);
    territoryCatalog.setPrice(interaction.guildId, created.id, price);
    territoryCatalog.setPointsPrice(interaction.guildId, created.id, points);
    const territory = territoryCatalog.getTerritoryById(interaction.guildId, created.id);
    return interaction.reply({ embeds: [territoryEmbed(territory, interaction.guildId).setTitle("🗺️・TERRITÓRIO CRIADO")] });
  }

  if (sub === "editar") {
    const current = territoryCatalog.getTerritoryByName(interaction.guildId, interaction.options.getString("nome", true));
    if (!current) return interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    const newName = interaction.options.getString("novo_nome");
    const description = interaction.options.getString("descricao");
    const image = interaction.options.getString("imagem");
    const price = interaction.options.getInteger("preco");
    const points = interaction.options.getInteger("pontos");
    if (image && !validUrl(image)) return interaction.reply({ content: "❌ A URL da imagem não é válida.", flags: MessageFlags.Ephemeral });
    if (newName && newName.toLowerCase() !== current.name.toLowerCase() && db.getTerritoryByName(interaction.guildId, newName)) {
      return interaction.reply({ content: "❌ Já existe outro território com esse nome.", flags: MessageFlags.Ephemeral });
    }
    if (newName === null && description === null && image === null && price === null && points === null) {
      return interaction.reply({ content: "⚠️ Informe pelo menos uma informação para alterar.", flags: MessageFlags.Ephemeral });
    }
    db.updateTerritory(interaction.guildId, current.id, newName, description, image);
    if (price !== null) territoryCatalog.setPrice(interaction.guildId, current.id, price);
    if (points !== null) territoryCatalog.setPointsPrice(interaction.guildId, current.id, points);
    const updated = territoryCatalog.getTerritoryById(interaction.guildId, current.id);
    return interaction.reply({ embeds: [territoryEmbed(updated, interaction.guildId).setTitle("✏️・TERRITÓRIO ATUALIZADO")], flags: MessageFlags.Ephemeral });
  }

  if (sub === "preco") {
    const current = territoryCatalog.getTerritoryByName(interaction.guildId, interaction.options.getString("nome", true));
    if (!current) return interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    const yen = interaction.options.getInteger("yen");
    const points = interaction.options.getInteger("pontos");
    if (yen === null && points === null) return interaction.reply({ content: "⚠️ Informe pelo menos `yen` ou `pontos`.", flags: MessageFlags.Ephemeral });
    if (yen !== null) territoryCatalog.setPrice(interaction.guildId, current.id, yen);
    if (points !== null) territoryCatalog.setPointsPrice(interaction.guildId, current.id, points);
    const updated = territoryCatalog.getTerritoryById(interaction.guildId, current.id);
    return interaction.reply({ embeds: [territoryEmbed(updated, interaction.guildId).setTitle("💳・PREÇOS ATUALIZADOS")], flags: MessageFlags.Ephemeral });
  }

  if (sub === "remover") {
    const territory = territoryCatalog.getTerritoryByName(interaction.guildId, interaction.options.getString("nome", true));
    if (!territory) return interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    db.removeTerritory(interaction.guildId, territory.id);
    territoryCatalog.clearBusinessData(interaction.guildId, territory.id);
    return interaction.reply({ content: `🗑️ O território **${territory.name}** foi removido.`, flags: MessageFlags.Ephemeral });
  }

  if (sub === "dominar") {
    const territory = territoryCatalog.getTerritoryByName(interaction.guildId, interaction.options.getString("territorio", true));
    if (!territory) return interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    const gang = db.getGangByName(interaction.guildId, interaction.options.getString("gangue", true));
    if (!gang) return interaction.reply({ content: "❌ Gangue não encontrada.", flags: MessageFlags.Ephemeral });
    db.setTerritoryGang(interaction.guildId, territory.id, gang.id);
    const updated = territoryCatalog.getTerritoryById(interaction.guildId, territory.id);
    return interaction.reply({ embeds: [territoryEmbed(updated, interaction.guildId).setTitle("🏴・TERRITÓRIO DOMINADO")], flags: MessageFlags.Ephemeral });
  }

  if (sub === "liberar") {
    const territory = territoryCatalog.getTerritoryByName(interaction.guildId, interaction.options.getString("territorio", true));
    if (!territory) return interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    db.setTerritoryGang(interaction.guildId, territory.id, null);
    return interaction.reply({ content: `🟢 O controle de gangue de **${territory.name}** foi removido.`, flags: MessageFlags.Ephemeral });
  }

  if (sub === "entregar") {
    const territory = territoryCatalog.getTerritoryByName(interaction.guildId, interaction.options.getString("territorio", true));
    if (!territory) return interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    const buyer = interaction.options.getUser("comprador", true);
    territoryCatalog.setOwner(interaction.guildId, territory.id, buyer.id);
    const updated = territoryCatalog.getTerritoryById(interaction.guildId, territory.id);
    return interaction.reply({
      embeds: [territoryEmbed(updated, interaction.guildId).setTitle("🤝・TERRITÓRIO ENTREGUE").setDescription(`**${updated.name}** agora pertence a ${buyer}.`)],
      flags: MessageFlags.Ephemeral
    });
  }
}

async function handleButton(interaction) {
  const id = interaction.customId || "";
  if (!id.startsWith(`${PANEL_PREFIX}:`)) return false;

  const parts = id.split(":");
  const [, action, guildId, territoryIdRaw, ...extra] = parts;
  const territoryId = Number(territoryIdRaw);
  if (guildId !== interaction.guildId) {
    await interaction.reply({ content: "❌ Esse painel pertence a outro servidor.", flags: MessageFlags.Ephemeral });
    return true;
  }

  const territory = territoryCatalog.getTerritoryById(guildId, territoryId);
  if (!territory) {
    await interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "refresh" || action === "back") {
    if (!canViewTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Você não tem acesso a este painel.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update(buildManagementPanel(interaction, territory));
    return true;
  }

  if (action === "edit") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode editar.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.showModal(editModal(territory, guildId));
    return true;
  }

  if (action === "employees") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode editar funcionários.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.reply(pickEmployeesPayload(guildId, territoryId));
    return true;
  }

  if (action === "partners") {
    if (!canManageTerritory(interaction, territory) && !territoryCatalog.isPartner(guildId, territoryId, interaction.user.id)) {
      await interaction.reply({ content: "❌ Apenas o proprietário, sócios ou a Staff podem acessar a sociedade.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update(buildPartnersPanel(interaction, territory));
    return true;
  }

  if (action === "contracts") {
    if (!canManageTerritory(interaction, territory) && !territoryCatalog.isPartner(guildId, territoryId, interaction.user.id)) {
      await interaction.reply({ content: "❌ Apenas o proprietário, sócios ou a Staff podem consultar contratos.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update(buildContractsPanel(interaction, territory));
    return true;
  }

  if (action === "contractuser") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode criar contratos.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update(contractPartyPayload(guildId, territoryId));
    return true;
  }

  if (action === "contractfree") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode criar contratos.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.showModal(contractModal(guildId, territory, null));
    return true;
  }

  if (action === "contractfinish" || action === "contractcancel") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode alterar contratos.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const contractId = Number(extra[0]);
    const contract = territoryCatalog.getContractById(guildId, contractId);
    if (!contract || Number(contract.territory_id) !== territoryId) {
      await interaction.reply({ content: "❌ Contrato não encontrado neste território.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const status = action === "contractfinish" ? "finished" : "cancelled";
    const updated = territoryCatalog.setContractStatus(guildId, contractId, status, interaction.user.id);
    await interaction.update(buildContractDetail(interaction, territory, updated));
    return true;
  }

  if (action === "confirmremove") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode remover sócios.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const userId = extra[0];
    territoryCatalog.removePartner(guildId, territoryId, userId);
    await interaction.update(buildPartnersPanel(interaction, territory));
    return true;
  }

  if (action === "cancelremove") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Você não tem permissão para esta ação.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update(buildPartnersPanel(interaction, territory));
    return true;
  }

  if (action === "owner") {
    if (!isStaff(interaction)) {
      await interaction.reply({ content: "❌ Somente a Staff pode trocar o proprietário.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.reply(pickOwnerPayload(guildId, territoryId));
    return true;
  }

  if (action === "clearowner") {
    if (!isStaff(interaction)) {
      await interaction.reply({ content: "❌ Somente a Staff pode remover o proprietário.", flags: MessageFlags.Ephemeral });
      return true;
    }
    territoryCatalog.setOwner(guildId, territoryId, null);
    const updated = territoryCatalog.getTerritoryById(guildId, territoryId);
    await interaction.update(buildManagementPanel(interaction, updated));
    return true;
  }

  if (action === "clearemployees") {
    if (!isStaff(interaction)) {
      await interaction.reply({ content: "❌ Somente a Staff pode limpar todos os funcionários.", flags: MessageFlags.Ephemeral });
      return true;
    }
    territoryCatalog.clearEmployees(guildId, territoryId);
    const updated = territoryCatalog.getTerritoryById(guildId, territoryId);
    await interaction.update(buildManagementPanel(interaction, updated));
    return true;
  }

  return false;
}

async function handleSelectMenu(interaction) {
  const id = interaction.customId || "";
  if (!id.startsWith(`${PANEL_PREFIX}:`)) return false;

  const parts = id.split(":");
  const [, action, guildId, territoryIdRaw] = parts;
  const territoryId = Number(territoryIdRaw);
  if (guildId !== interaction.guildId) {
    await interaction.reply({ content: "❌ Esse seletor pertence a outro servidor.", flags: MessageFlags.Ephemeral });
    return true;
  }

  const territory = territoryCatalog.getTerritoryById(guildId, territoryId);
  if (!territory) {
    await interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "selectowner") {
    if (!isStaff(interaction)) {
      await interaction.reply({ content: "❌ Somente a Staff pode trocar o proprietário.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const ownerId = interaction.values[0];
    territoryCatalog.setOwner(guildId, territoryId, ownerId);
    await interaction.update({ content: `✅ Proprietário definido como <@${ownerId}>.`, components: [] });
    return true;
  }

  if (action === "selectemployees") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode editar funcionários.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const values = interaction.values.filter(userId => userId !== territory.owner_user_id);
    territoryCatalog.setEmployees(guildId, territoryId, values, interaction.user.id);
    await interaction.update({ content: `✅ Funcionários atualizados: **${values.length}** cadastrado(s).`, components: [] });
    return true;
  }

  if (action === "partneredit") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode editar sócios.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const userId = interaction.values[0];
    if (userId === territory.owner_user_id) {
      await interaction.reply({ content: "⚠️ O proprietário já representa a participação restante do negócio e não precisa ser cadastrado como sócio.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.showModal(partnerModal(guildId, territory, userId));
    return true;
  }

  if (action === "partnerremove") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode remover sócios.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const userId = interaction.values[0];
    const partner = territoryCatalog.getPartner(guildId, territoryId, userId);
    if (!partner) {
      await interaction.reply({ content: "❌ Sócio não encontrado.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update({
      content: `⚠️ Remover <@${userId}> da sociedade de **${territory.name}**? A participação de **${formatPercent(partner.share_percent)}** ficará livre novamente.`,
      embeds: [],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PANEL_PREFIX}:confirmremove:${guildId}:${territoryId}:${userId}`)
          .setLabel("Remover sócio")
          .setEmoji("🗑️")
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`${PANEL_PREFIX}:cancelremove:${guildId}:${territoryId}`)
          .setLabel("Cancelar")
          .setStyle(ButtonStyle.Secondary)
      )]
    });
    return true;
  }

  if (action === "contractparty") {
    if (!canManageTerritory(interaction, territory)) {
      await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode criar contratos.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const userId = interaction.values[0];
    await interaction.showModal(contractModal(guildId, territory, userId));
    return true;
  }

  if (action === "contractselect") {
    if (!canManageTerritory(interaction, territory) && !territoryCatalog.isPartner(guildId, territoryId, interaction.user.id)) {
      await interaction.reply({ content: "❌ Apenas o proprietário, sócios ou a Staff podem consultar estes contratos.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const contractId = Number(interaction.values[0]);
    const contract = territoryCatalog.getContractById(guildId, contractId);
    if (!contract || Number(contract.territory_id) !== territoryId) {
      await interaction.reply({ content: "❌ Contrato não encontrado neste território.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.update(buildContractDetail(interaction, territory, contract));
    return true;
  }

  return false;
}

async function handleModal(interaction) {
  const id = interaction.customId || "";
  if (!id.startsWith(`${PANEL_PREFIX}:`)) return false;

  const parts = id.split(":");
  const [, action, guildId, territoryIdRaw, ...extra] = parts;
  const territoryId = Number(territoryIdRaw);

  if (!["modaledit", "partnermodal", "contractmodal"].includes(action)) return false;

  if (guildId !== interaction.guildId) {
    await interaction.reply({ content: "❌ Esse modal pertence a outro servidor.", flags: MessageFlags.Ephemeral });
    return true;
  }

  const territory = territoryCatalog.getTerritoryById(guildId, territoryId);
  if (!territory) {
    await interaction.reply({ content: "❌ Território não encontrado.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!canManageTerritory(interaction, territory)) {
    await interaction.reply({ content: "❌ Apenas o proprietário ou a Staff pode editar este território.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "partnermodal") {
    const userId = extra[0];
    if (!userId || userId === territory.owner_user_id) {
      await interaction.reply({ content: "❌ Sócio inválido para este território.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const shareRaw = interaction.fields.getTextInputValue("share").trim().replace(",", ".");
    const share = Number(shareRaw);
    if (!Number.isFinite(share) || share <= 0 || share > 100) {
      await interaction.reply({ content: "❌ A participação precisa ser maior que 0% e no máximo 100%.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const current = territoryCatalog.getPartner(guildId, territoryId, userId);
    const summary = territoryCatalog.getPartnerSummary(guildId, territoryId);
    const withoutCurrent = Math.max(0, summary.totalShare - (current?.share_percent || 0));
    if (withoutCurrent + share > 100.0001) {
      const available = Math.max(0, 100 - withoutCurrent);
      await interaction.reply({ content: `❌ Não há participação suficiente. Disponível para este sócio: **${formatPercent(available)}**.`, flags: MessageFlags.Ephemeral });
      return true;
    }

    const investedRaw = interaction.fields.getTextInputValue("invested").trim().replace(/[^0-9]/g, "");
    const investedAmount = Math.max(0, Number(investedRaw) || 0);
    const role = interaction.fields.getTextInputValue("role").trim();
    const note = interaction.fields.getTextInputValue("note").trim();

    territoryCatalog.upsertPartner(guildId, territoryId, {
      userId,
      sharePercent: share,
      investedAmount,
      role,
      note,
      addedBy: interaction.user.id
    });

    const updated = territoryCatalog.getTerritoryById(guildId, territoryId);
    await interaction.reply({ ...buildPartnersPanel(interaction, updated), flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "contractmodal") {
    const counterpartyUserId = extra[0] && extra[0] !== "none" ? extra[0] : null;
    const title = interaction.fields.getTextInputValue("title").trim();
    const contractType = interaction.fields.getTextInputValue("type").trim();
    const amountRaw = interaction.fields.getTextInputValue("amount").trim().replace(/[^0-9]/g, "");
    const amount = Math.max(0, Number(amountRaw) || 0);
    const paymentTerms = interaction.fields.getTextInputValue("payment").trim();
    const terms = interaction.fields.getTextInputValue("terms").trim();

    const contract = territoryCatalog.createContract(guildId, territoryId, {
      counterpartyUserId,
      title,
      contractType,
      amount,
      paymentTerms,
      terms,
      createdBy: interaction.user.id
    });

    if (!contract) {
      await interaction.reply({ content: "❌ Não foi possível criar o contrato.", flags: MessageFlags.Ephemeral });
      return true;
    }

    await interaction.reply({ ...buildContractDetail(interaction, territory, contract), flags: MessageFlags.Ephemeral });
    return true;
  }

  const name = interaction.fields.getTextInputValue("name").trim();
  const incomeRaw = interaction.fields.getTextInputValue("weekly_income").trim().replace(/[^0-9]/g, "");
  const weeklyIncome = Math.max(0, Number(incomeRaw) || 0);
  const demand = interaction.fields.getTextInputValue("demand").trim();
  const task = interaction.fields.getTextInputValue("task").trim();
  const description = interaction.fields.getTextInputValue("description").trim();

  const duplicate = territoryCatalog.getTerritoryByName(guildId, name);
  if (duplicate && duplicate.id !== territory.id) {
    await interaction.reply({ content: "❌ Já existe outro território com esse nome.", flags: MessageFlags.Ephemeral });
    return true;
  }

  territoryCatalog.updateManagementInfo(guildId, territoryId, { name, weeklyIncome, demand, task, description });
  const updated = territoryCatalog.getTerritoryById(guildId, territoryId);
  await interaction.reply({ ...buildManagementPanel(interaction, updated), flags: MessageFlags.Ephemeral });
  return true;
}

module.exports = { data, execute, handleButton, handleSelectMenu, handleModal };
