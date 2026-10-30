const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  RoleSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require("discord.js");

const {
  DEFAULT_CONFIG,
  getGuildConfig,
  updateGuildConfig,
  hexToInt,
  normalizeHex
} = require("../utils/guild-customization");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { getVipRoleId, vipModeLabel } = require("../utils/vip-service");
const vipDb = require("../systems/vip/database");
const vipSystem = require("../systems/vip/service");

const PREFIX = "vipcfg";

const data = new SlashCommandBuilder()
  .setName("vip-configurar")
  .setDescription("Configura o sistema VIP deste servidor.");

function input(customId, label, value = "", options = {}) {
  const field = new TextInputBuilder()
    .setCustomId(customId)
    .setLabel(label.slice(0, 45))
    .setStyle(options.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(options.required !== false)
    .setMaxLength(options.maxLength || (options.paragraph ? 4000 : 200));

  if (value !== undefined && value !== null && String(value)) {
    field.setValue(String(value).slice(0, options.maxLength || (options.paragraph ? 4000 : 200)));
  }
  if (options.placeholder) field.setPlaceholder(String(options.placeholder).slice(0, 100));
  return new ActionRowBuilder().addComponents(field);
}

function configPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const vip = cfg.vip || {};
  const roleId = getVipRoleId(guildId);
  const moduleEnabled = cfg.modules?.vip === true && cfg.moduleOptIn?.vip === true;
  const enabled = moduleEnabled && vip.enabled !== false;
  vipDb.ensureDefaultPlan(guildId, vip);
  const plans = vipDb.listPlans(guildId, { includeInactive:false });

  const embed = new EmbedBuilder()
    .setColor(hexToInt(vip.color || "#F7C948", 0xF7C948))
    .setTitle("💎・CONFIGURAÇÃO VIP")
    .setDescription("Configuração rápida do VIP Suite. Planos, preços, assinaturas e tickets também podem ser administrados por **Editar sistemas → VIP & Assinaturas** na Dashboard.")
    .addFields(
      {
        name: "⚡ Estado",
        value: enabled ? "🟢 **Ativo**" : "🔴 **Desativado**",
        inline: true
      },
      {
        name: "🎭 Cargo VIP",
        value: roleId ? `<@&${roleId}>` : "⚠️ Não definido",
        inline: true
      },
      {
        name: "⭐ Bônus de pontos",
        value: `**+${Math.max(0, Number(vip.pointBonus) || 0)}** • ${vipModeLabel(vip.pointBonusMode)}`,
        inline: false
      },
      {
        name: "💰 Planos & compras",
        value: `**${plans.length}** plano(s) ativo(s)\nTickets: **${vip.purchaseEnabled === false ? "pausados" : "abertos"}**`,
        inline: true
      },
      {
        name: "🖼️ Painel",
        value: `**Título:** ${String(vip.panelTitle || "💎・CENTRAL VIP").slice(0, 80)}\n**Cor:** ${vip.color || "#F7C948"}`,
        inline: true
      }
    )
    .setFooter({ text: "Nexora • Sistema VIP universal" })
    .setTimestamp();

  const roleMenu = new RoleSelectMenuBuilder()
    .setCustomId(`${PREFIX}:role`)
    .setPlaceholder("Escolha o cargo que será VIP")
    .setMinValues(1)
    .setMaxValues(1);

  const rowRole = new ActionRowBuilder().addComponents(roleMenu);

  const rowMain = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:toggle`)
      .setLabel(enabled ? "Desativar VIP" : "Ativar VIP")
      .setEmoji(enabled ? "🔴" : "🟢")
      .setStyle(enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:benefits`)
      .setLabel("Benefícios")
      .setEmoji("🎁")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:commercial`)
      .setLabel("Compras / tickets")
      .setEmoji("💰")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:panel`)
      .setLabel("Texto do painel")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Secondary)
  );

  const rowExtra = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:visual`)
      .setLabel("Visual")
      .setEmoji("🎨")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:scope`)
      .setLabel(vip.pointBonusMode === "classes" ? "Bônus: aulas" : "Bônus: todos")
      .setEmoji("⭐")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:preview`)
      .setLabel("Pré-visualizar")
      .setEmoji("👁️")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:reset`)
      .setLabel("Restaurar VIP")
      .setEmoji("♻️")
      .setStyle(ButtonStyle.Danger)
  );

  return {
    embeds: [embed],
    components: [rowRole, rowMain, rowExtra]
  };
}

function benefitsModal(guildId) {
  const vip = getGuildConfig(guildId).vip || {};
  const keywords = Array.isArray(vip.classKeywords) ? vip.classKeywords.join(", ") : String(vip.classKeywords || "");
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:benefits`)
    .setTitle("Benefícios VIP")
    .addComponents(
      input("pointBonus", "Bônus de pontos por concessão", vip.pointBonus ?? 1, { maxLength: 3, placeholder: "1" }),
      input("classKeywords", "Palavras-chave de aula", keywords, { required: false, maxLength: 500, placeholder: "aula, presença, matéria, professor" }),
      input("perksText", "Outros benefícios (1 por linha)", vip.perksText || "", { paragraph: true, required: false, maxLength: 2500, placeholder: "Prioridade em eventos\nCargo destacado\nSorteios exclusivos" })
    );
}

function commercialModal(guildId) {
  const vip = getGuildConfig(guildId).vip || {};
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:commercial`)
    .setTitle("Compras e tickets VIP")
    .addComponents(
      input("currency", "Moeda (BRL, USD ou EUR)", vip.currency || "BRL", { maxLength: 3, placeholder: "BRL" }),
      input("ticketPrefix", "Prefixo do ticket", vip.ticketPrefix || "vip", { maxLength: 24, placeholder: "vip" }),
      input("paymentInstructions", "Instruções de pagamento / aquisição", vip.paymentInstructions || "", { paragraph: true, required: false, maxLength: 1500, placeholder: "Envie o comprovante neste ticket." })
    );
}

function panelModal(guildId) {
  const vip = getGuildConfig(guildId).vip || {};
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:panel`)
    .setTitle("Texto da central VIP")
    .addComponents(
      input("panelTitle", "Título do painel", vip.panelTitle || "💎・CENTRAL VIP", { maxLength: 100 }),
      input("panelDescription", "Descrição", vip.panelDescription || "", { paragraph: true, maxLength: 2500 }),
      input("panelFooter", "Rodapé", vip.panelFooter || "", { required: false, maxLength: 200 })
    );
}

function visualModal(guildId) {
  const vip = getGuildConfig(guildId).vip || {};
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:visual`)
    .setTitle("Visual do VIP")
    .addComponents(
      input("color", "Cor HEX", vip.color || "#F7C948", { maxLength: 7, placeholder: "#F7C948" }),
      input("thumbnailUrl", "Thumbnail (URL)", vip.thumbnailUrl || "", { required: false, maxLength: 500, placeholder: "https://..." }),
      input("bannerUrl", "Banner (URL)", vip.bannerUrl || "", { required: false, maxLength: 500, placeholder: "https://..." })
    );
}

function ensureStaff(interaction) {
  return Boolean(interaction.guild && (canManage(interaction.member) || hasNexoraPermission(interaction.member, "vip.manage")));
}

async function execute(interaction) {
  if (!ensureStaff(interaction)) {
    return interaction.reply({
      content: "❌ Apenas a Staff/Gerência do bot pode configurar o VIP.",
      flags: MessageFlags.Ephemeral
    });
  }

  return interaction.reply({
    ...configPayload(interaction.guildId),
    flags: MessageFlags.Ephemeral
  });
}

async function handleButton(interaction) {
  if (!String(interaction.customId || "").startsWith(`${PREFIX}:`)) return false;
  if (!ensureStaff(interaction)) {
    await interaction.reply({ content: "❌ Sem permissão.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  const id = interaction.customId;
  if (id === `${PREFIX}:benefits`) {
    await interaction.showModal(benefitsModal(interaction.guildId));
    return true;
  }
  if (id === `${PREFIX}:commercial`) {
    await interaction.showModal(commercialModal(interaction.guildId));
    return true;
  }
  if (id === `${PREFIX}:panel`) {
    await interaction.showModal(panelModal(interaction.guildId));
    return true;
  }
  if (id === `${PREFIX}:visual`) {
    await interaction.showModal(visualModal(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:toggle`) {
    const cfg = getGuildConfig(interaction.guildId);
    const next = !(cfg.modules?.vip !== false && cfg.vip?.enabled !== false);
    updateGuildConfig(interaction.guildId, {
      modules: { vip: next },
      moduleOptIn: { vip: next },
      vip: { enabled: next }
    });
    await interaction.update(configPayload(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:scope`) {
    const cfg = getGuildConfig(interaction.guildId);
    const next = cfg.vip?.pointBonusMode === "classes" ? "all" : "classes";
    updateGuildConfig(interaction.guildId, { vip: { pointBonusMode: next } });
    await interaction.update(configPayload(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:preview`) {
    const payload = vipSystem.publicPanelPayload(interaction.guild);
    await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    return true;
  }

  if (id === `${PREFIX}:reset`) {
    const cfg = getGuildConfig(interaction.guildId);
    const installedRole = cfg.roles?.vip || "";
    updateGuildConfig(interaction.guildId, {
      modules: { vip: true },
      moduleOptIn: { vip: true },
      vip: { ...DEFAULT_CONFIG.vip, roleId: installedRole }
    });
    await interaction.update(configPayload(interaction.guildId));
    return true;
  }

  return false;
}

async function handleSelectMenu(interaction) {
  if (interaction.customId !== `${PREFIX}:role`) return false;
  if (!ensureStaff(interaction)) {
    await interaction.reply({ content: "❌ Sem permissão.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  const roleId = interaction.values?.[0];
  if (!roleId) {
    await interaction.reply({ content: "❌ Selecione um cargo válido.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  const role = interaction.guild.roles.cache.get(roleId) ||
    await interaction.guild.roles.fetch(roleId).catch(() => null);

  if (!role || role.id === interaction.guild.id || role.managed) {
    await interaction.reply({
      content: "❌ Escolha um cargo normal do servidor. `@everyone` e cargos gerenciados por integrações não podem ser usados como VIP.",
      flags: MessageFlags.Ephemeral
    }).catch(() => null);
    return true;
  }

  const previousGlobalRoleId = String(getVipRoleId(interaction.guildId) || '');
  updateGuildConfig(interaction.guildId, {
    roles: { vip: roleId },
    vip: { roleId }
  });
  await vipSystem.syncAllMemberships(interaction.guild, interaction.user.id, { previousGlobalRoleId }).catch(() => null);
  await interaction.update(configPayload(interaction.guildId));
  return true;
}

async function handleModal(interaction) {
  if (!String(interaction.customId || "").startsWith(`${PREFIX}:modal:`)) return false;
  if (!ensureStaff(interaction)) {
    await interaction.reply({ content: "❌ Sem permissão.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  const id = interaction.customId;
  if (id === `${PREFIX}:modal:benefits`) {
    const bonusRaw = interaction.fields.getTextInputValue("pointBonus").trim();
    const parsed = Number.parseInt(bonusRaw, 10);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
      await interaction.reply({ content: "❌ O bônus deve ser um número entre 0 e 100.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const classKeywords = interaction.fields.getTextInputValue("classKeywords")
      .split(",")
      .map(item => item.trim())
      .filter(Boolean)
      .slice(0, 30);
    const perksText = interaction.fields.getTextInputValue("perksText").trim();

    updateGuildConfig(interaction.guildId, {
      vip: { pointBonus: parsed, classKeywords, perksText }
    });
    await interaction.reply({ content: `✅ Benefícios salvos. Bônus atual: **+${parsed} ponto(s)**.`, flags: MessageFlags.Ephemeral });
    return true;
  }

  if (id === `${PREFIX}:modal:commercial`) {
    const currency = interaction.fields.getTextInputValue("currency").trim().toUpperCase();
    if (!['BRL','USD','EUR'].includes(currency)) {
      await interaction.reply({ content: "❌ Use BRL, USD ou EUR como moeda.", flags: MessageFlags.Ephemeral });
      return true;
    }
    updateGuildConfig(interaction.guildId, {
      vip: {
        currency,
        ticketPrefix: interaction.fields.getTextInputValue("ticketPrefix").trim() || 'vip',
        paymentInstructions: interaction.fields.getTextInputValue("paymentInstructions").trim()
      }
    });
    await interaction.reply({ content: "✅ Configuração de compra/tickets VIP salva. Preços e duração de cada plano ficam em **Editar sistemas → VIP & Assinaturas** na Dashboard.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (id === `${PREFIX}:modal:panel`) {
    updateGuildConfig(interaction.guildId, {
      vip: {
        panelTitle: interaction.fields.getTextInputValue("panelTitle").trim(),
        panelDescription: interaction.fields.getTextInputValue("panelDescription").trim(),
        panelFooter: interaction.fields.getTextInputValue("panelFooter").trim()
      }
    });
    await interaction.reply({ content: "✅ Texto da central VIP atualizado.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (id === `${PREFIX}:modal:visual`) {
    const colorRaw = interaction.fields.getTextInputValue("color").trim();
    const color = normalizeHex(colorRaw, null);
    if (!color) {
      await interaction.reply({ content: "❌ Cor inválida. Use HEX, por exemplo `#F7C948`.", flags: MessageFlags.Ephemeral });
      return true;
    }

    updateGuildConfig(interaction.guildId, {
      vip: {
        color,
        thumbnailUrl: interaction.fields.getTextInputValue("thumbnailUrl").trim(),
        bannerUrl: interaction.fields.getTextInputValue("bannerUrl").trim()
      }
    });
    await interaction.reply({ content: "✅ Visual do VIP atualizado.", flags: MessageFlags.Ephemeral });
    return true;
  }

  return false;
}

module.exports = {
  data,
  execute,
  handleButton,
  handleSelectMenu,
  handleModal
};
