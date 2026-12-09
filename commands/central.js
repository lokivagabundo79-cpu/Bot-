const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

const db = require("../database");
const economyDb = require("../systems/economy/database");
const businessDb = require("../systems/business/database");
const auditDb = require("../systems/audit/database");
const securityDb = require("../systems/security/database");
const securityMonitoring = require("../systems/security/monitoring");
const securityCommand = require("./seguranca");
const autoMissions = require("../systems/missions/auto-board");
const characterDb = require("../systems/characters/database");
const policeFines = require("../systems/police/fines");
const { canManage } = require("../utils/permissions");
const {
  getGuildConfig,
  updateGuildConfig,
  isModuleEnabled,
  syncGuildCommandAliases
} = require("../utils/guild-customization");
const { getRuntimeHealth } = require("../utils/system-health");
const {
  installServer,
  repairServer,
  rollbackInstallation,
  getInstallStatus,
  getUndoPreview,
  undoLastAction
} = require("../utils/server-installer");
const nexoraHub = require("../systems/nexora-hub/service");
const supportDb = require("../systems/nexora-hub/database");
const welcomeService = require("../systems/welcome/service");

const PRODUCT = require("../config/product");
const PREFIX = "central";

const MODULES = [
  ["social", "Rede social", "📱"],
  ["microblog", "Microblog", "🗯️"],
  ["match", "Matches", "💕"],
  ["missions", "Missões", "🎯"],
  ["points", "Pontos", "⭐"],
  ["economy", "Economia", "💴"],
  ["business", "Empresas", "🏢"],
  ["territories", "Territórios", "🗺️"],
  ["gangs", "Gangues", "🏴"],
  ["clubs", "Clubes", "🏫"],
  ["classes", "Turmas", "🎓"],
  ["medical", "Atendimento", "🏥"],
  ["police", "Polícia", "🚔"],
  ["giveaways", "Sorteios", "🎁"],
  ["events", "Eventos", "📅"],
  ["suggestions", "Sugestões", "💡"],
  ["warnings", "Advertências", "⚠️"],
  ["approvals", "Aprovações", "✅"],
  ["reputation", "Reputação", "🔥"],
  ["characters", "Fichas", "📜"],
  ["vip", "VIP", "💎"],
  ["tickets", "Tickets", "🎫"],
  ["teams", "Times", "🏆"],
  ["commerce", "Loja & Vendas", "🛒"],
  ["community", "Comunidade & XP", "🌟"],
  ["automations", "Automações", "⚡"]
];

function hexToInt(value, fallback = 0xD946EF) {
  const raw = String(value || "")
    .trim()
    .replace(/^#/, "");

  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return fallback;
  return parseInt(raw, 16);
}

function number(value) {
  return new Intl.NumberFormat("pt-BR").format(
    Math.max(0, Number(value) || 0)
  );
}

function truncate(value, max = 1024) {
  const text = String(value || "");
  return text.length > max
    ? `${text.slice(0, Math.max(0, max - 1))}…`
    : text;
}

function baseEmbed(interaction, title, description) {
  const cfg = getGuildConfig(interaction.guildId);

  return new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary || "#8068F5"))
    .setAuthor({ name: "✦ NEXORA OS  •  CENTRAL DE CONTROLE" })
    .setTitle(title)
    .setDescription(description)
    .setFooter({
      text: `${String(cfg.identity?.brandName || "Servidor").slice(0, 85)}  •  Nexora v${PRODUCT.version}`
    })
    .setTimestamp();
}

function getConfigDiagnostics(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const guild = interaction.guild;

  const channelEntries = Object.entries(cfg.channels || {})
    .filter(([, id]) => Boolean(id));

  const roleEntries = Object.entries(cfg.roles || {})
    .filter(([, id]) => Boolean(id));

  const invalidChannels = channelEntries.filter(
    ([, id]) => !guild.channels.cache.has(String(id))
  );

  const invalidRoles = roleEntries.filter(
    ([, id]) => !guild.roles.cache.has(String(id))
  );

  const enabledModules = MODULES.filter(([key]) =>
    cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true
  ).length;

  return {
    cfg,
    channelEntries,
    roleEntries,
    invalidChannels,
    invalidRoles,
    enabledModules,
    disabledModules: MODULES.length - enabledModules
  };
}

function buildOverview(interaction) {
  const health = getRuntimeHealth(interaction.client);
  const stats = db.getGuildSystemStats(interaction.guildId);
  const diagnostic = getConfigDiagnostics(interaction);
  const cfg = diagnostic.cfg;

  const embed = baseEmbed(
    interaction,
    "⚡ Central do Sistema",
    `Controle geral de **${cfg.identity?.brandName || interaction.guild.name}** em uma única tela.`
  );

  embed.addFields(
    {
      name: "🟢 Bot",
      value:
        `**Online** há ${health.uptime}\n` +
        `Ping: **${health.ping ?? "—"} ms**\n` +
        `Comandos: **${health.commands}**`,
      inline: true
    },
    {
      name: "🧩 Módulos",
      value:
        `Ativos: **${diagnostic.enabledModules}/${MODULES.length}**\n` +
        `Desativados: **${diagnostic.disabledModules}**\n` +
        `Configuração: **${diagnostic.invalidChannels.length + diagnostic.invalidRoles.length === 0 ? "OK" : "revisar"}**`,
      inline: true
    },
    {
      name: "💾 Runtime",
      value:
        `RAM: **${health.memoryMb} MB**\n` +
        `Heap: **${health.heapMb} MB**\n` +
        `Node: **${health.node}**`,
      inline: true
    },
    {
      name: "👥 Comunidade",
      value:
        `Perfis de pontos: **${number(stats.users)}**\n` +
        `Ações registradas: **${number(stats.history)}**\n` +
        `Advertências: **${number(stats.warnings)}**`,
      inline: true
    },
    {
      name: `📱 ${cfg.labels?.social || "Rede social"}`,
      value:
        `Perfis: **${number(stats.socialProfiles)}**\n` +
        `Posts: **${number(stats.socialPosts)}**\n` +
        `Comentários: **${number(stats.socialComments)}**`,
      inline: true
    },
    {
      name: "🌎 Mundo / Comunidade",
      value:
        `Gangues: **${number(stats.gangs)}**\n` +
        `Territórios: **${number(stats.territories)}**\n` +
        `Aprovações: **${number(stats.approvals)}**`,
      inline: true
    },
    {
      name: "💡 Atalhos",
      value:
        "`/staff` reúne personalização, auditoria, segurança e ferramentas internas\n" +
        "`/economia` carteiras e pagamentos • `/empresa` caixas e lucros\n" +
        "Comandos usados pelos cidadãos continuam diretos e os módulos desativados somem do menu `/`."
    }
  );

  return embed;
}

function buildModules(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const enabled = [];
  const disabled = [];

  for (const [key, fallbackLabel, emoji] of MODULES) {
    const dynamicLabels = {
      social: cfg.labels?.social,
      microblog: cfg.labels?.microblog,
      match: cfg.labels?.match,
      missions: cfg.labels?.missions,
      territories: cfg.labels?.territories,
      gangs: cfg.labels?.gangs,
      clubs: cfg.labels?.clubs,
      classes: cfg.labels?.classes,
      events: cfg.labels?.events,
      reputation: cfg.labels?.reputation
    };

    const label = dynamicLabels[key] || fallbackLabel;
    const line = `${emoji} **${label}**`;

    if (cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true) {
      enabled.push(line);
    } else {
      disabled.push(line);
    }
  }

  return baseEmbed(
    interaction,
    "🧩 Módulos do Bot",
    "Mostra somente os sistemas que foram ativados explicitamente neste servidor."
  ).addFields(
    {
      name: `🟢 Ativos • ${enabled.length}`,
      value: truncate(enabled.join("\n") || "Nenhum módulo ativo."),
      inline: true
    },
    {
      name: `⚫ Desativados • ${disabled.length}`,
      value: truncate(disabled.join("\n") || "Nenhum módulo desativado."),
      inline: true
    },
    {
      name: "⚙️ Alterar módulos",
      value: "Abra **/staff → Personalizar Nexora → Sistemas → Módulos**. Antes de criar canais/cargos, o Nexora mostra a quantidade e pede confirmação."
    }
  );
}

function buildConfig(interaction) {
  const diagnostic = getConfigDiagnostics(interaction);

  const validChannelCount =
    diagnostic.channelEntries.length - diagnostic.invalidChannels.length;
  const validRoleCount =
    diagnostic.roleEntries.length - diagnostic.invalidRoles.length;

  const problems = [];

  for (const [key, id] of diagnostic.invalidChannels.slice(0, 8)) {
    problems.push(`🔴 Canal \`${key}\` → \`${id}\` não existe mais`);
  }

  for (const [key, id] of diagnostic.invalidRoles.slice(0, 8)) {
    problems.push(`🔴 Cargo \`${key}\` → \`${id}\` não existe mais`);
  }

  const configuredChannels = diagnostic.channelEntries
    .slice(0, 12)
    .map(([key, id]) =>
      interaction.guild.channels.cache.has(String(id))
        ? `🟢 \`${key}\` → <#${id}>`
        : `🔴 \`${key}\` → \`${id}\``
    );

  const configuredRoles = diagnostic.roleEntries
    .slice(0, 12)
    .map(([key, id]) =>
      interaction.guild.roles.cache.has(String(id))
        ? `🟢 \`${key}\` → <@&${id}>`
        : `🔴 \`${key}\` → \`${id}\``
    );

  return baseEmbed(
    interaction,
    "⚙️ Diagnóstico de Configuração",
    problems.length
      ? "Encontrei referências antigas que podem quebrar partes do bot."
      : "As referências configuradas que consegui validar estão saudáveis."
  ).addFields(
    {
      name: `📺 Canais • ${validChannelCount}/${diagnostic.channelEntries.length} válidos`,
      value: truncate(configuredChannels.join("\n") || "Nenhum canal personalizado configurado."),
      inline: false
    },
    {
      name: `🏷️ Cargos • ${validRoleCount}/${diagnostic.roleEntries.length} válidos`,
      value: truncate(configuredRoles.join("\n") || "Nenhum cargo personalizado configurado."),
      inline: false
    },
    {
      name: problems.length ? "🚨 Corrigir" : "✅ Resultado",
      value: truncate(
        problems.join("\n") ||
        "Nenhum ID quebrado encontrado. Para personalizar o bot, use **/staff → Personalizar Nexora**."
      )
    }
  );
}

function buildHealth(interaction) {
  const health = getRuntimeHealth(interaction.client);
  const database = db.getDatabaseHealth();
  const diagnostic = getConfigDiagnostics(interaction);
  const issues = [];

  if (health.ping !== null && health.ping > 250) {
    issues.push(`🟡 Ping alto: **${health.ping} ms**`);
  }

  if (health.memoryMb > 900) {
    issues.push(`🟡 Uso de memória elevado: **${health.memoryMb} MB**`);
  }

  if (!database.ok) {
    issues.push(`🔴 SQLite quick_check: \`${database.quickCheck}\``);
  }

  if (diagnostic.invalidChannels.length) {
    issues.push(`🔴 ${diagnostic.invalidChannels.length} canal(is) configurado(s) não existem mais.`);
  }

  if (diagnostic.invalidRoles.length) {
    issues.push(`🔴 ${diagnostic.invalidRoles.length} cargo(s) configurado(s) não existem mais.`);
  }

  return baseEmbed(
    interaction,
    "🩺 Saúde do Sistema",
    issues.length
      ? "O bot está respondendo, mas existem pontos que merecem revisão."
      : "Nenhum problema crítico detectado pelo diagnóstico rápido."
  ).addFields(
    {
      name: "⚡ Discord",
      value:
        `Gateway: **${health.ping ?? "—"} ms**\n` +
        `Servidores: **${health.guilds}**\n` +
        `Usuários em cache: **${number(health.usersCached)}**`,
      inline: true
    },
    {
      name: "🧠 Processo",
      value:
        `Uptime: **${health.uptime}**\n` +
        `RAM: **${health.memoryMb} MB**\n` +
        `Heap: **${health.heapMb} MB**`,
      inline: true
    },
    {
      name: "💾 Banco",
      value:
        `Integridade: **${database.ok ? "OK" : "FALHA"}**\n` +
        `Journal: **${database.journalMode}**\n` +
        `Quick check: \`${database.quickCheck}\``,
      inline: true
    },
    {
      name: issues.length ? "⚠️ Alertas" : "✅ Status",
      value: truncate(
        issues.join("\n") ||
        "Bot, banco e referências configuradas estão operacionais."
      )
    },
    {
      name: "🔧 Diagnóstico local",
      value: "No Railway/terminal, rode `npm run doctor` para testar comandos, variáveis e banco sem iniciar o bot."
    }
  );
}

function buildOperations(interaction) {
  const economy = economyDb.getGuildStats(interaction.guildId);
  const business = businessDb.getGuildStats(interaction.guildId);
  const auto = autoMissions.getSettings(interaction.guildId);
  const autoCount = autoMissions.activeAutoCount(interaction.guildId);
  const revisions = characterDb.getRevisionCount(interaction.guildId);
  const fineStats = policeFines.getStats(interaction.guildId);
  const cfg = getGuildConfig(interaction.guildId);
  const currency = cfg.labels?.currency || "¥";
  const fmtMoney = value => `${number(value)} ${currency}`;

  return baseEmbed(
    interaction,
    "🚀 Operações V4",
    "Visão dos sistemas que movimentam o RP no dia a dia."
  ).addFields(
    {
      name: "💴 Economia",
      value: `Carteiras: **${number(economy.accounts)}**\nEm circulação: **${fmtMoney(economy.circulating)}**\nMovimentações: **${number(economy.transactions)}**`,
      inline: true
    },
    {
      name: "🏢 Empresas",
      value: `Caixas ativos: **${number(business.accounts)}**\nCapital em caixa: **${fmtMoney(business.balance)}**\nMovimentações: **${number(business.transactions)}**`,
      inline: true
    },
    {
      name: "🤖 Missões automáticas",
      value: `${auto.enabled ? "🟢 Ativadas" : "⚫ Desativadas"}\nHorário: **${String(auto.refresh_hour).padStart(2, "0")}:00** Brasília\nNo quadro: **${number(autoCount)}**`,
      inline: true
    },
    {
      name: "🚔 Polícia + Economia",
      value: `Multas pendentes: **${number(fineStats.pending)}**\nPagas: **${number(fineStats.paid)}** • Arrecadado: **${fmtMoney(fineStats.collected)}**`,
      inline: true
    },
    {
      name: "📜 Fichas 2.0",
      value: `Versões anteriores preservadas: **${number(revisions)}**\nHistórico disponível em **/staff → Administração de fichas**.`,
      inline: true
    },
    {
      name: "⚙️ Ações rápidas",
      value: "`/economia` • `/empresa` • `/staff` para ferramentas administrativas"
    }
  );
}

function buildSecurity(interaction) {
  const settings = securityDb.getSettings(interaction.guildId);
  const monitoring = securityMonitoring.getMonitoringStatus(interaction.guildId);
  const metrics = monitoring.metrics || {};
  const config = monitoring.config || {};
  const auditStats = auditDb.getStats(interaction.guildId);
  const lockdown = Boolean(securityDb.getLockdownState(interaction.guildId)?.active);

  const channelLines = Object.values(securityMonitoring.CHANNELS).map(def => {
    const id = config?.[def.db];
    return `${id ? "✅" : "❌"} ${def.name}${id ? ` • <#${id}>` : ""}`;
  });

  return baseEmbed(
    interaction,
    "🛡️ Central de Segurança",
    Number(settings.enabled)
      ? "A proteção geral está **ATIVA**. Use os botões abaixo para desligar, reparar a estrutura ou abrir a configuração avançada."
      : "⚠️ A proteção geral está **DESATIVADA**. Ative para recriar a estrutura de monitoramento automaticamente."
  ).addFields(
    {
      name: "🟢 Estado geral",
      value:
        `Segurança: **${Number(settings.enabled) ? "ATIVA" : "DESATIVADA"}**\n` +
        `Modo: **${String(settings.mode || "monitor").toUpperCase()}**\n` +
        `Lockdown: **${lockdown ? "ATIVO" : "Desativado"}**`,
      inline: true
    },
    {
      name: "🧱 Proteções",
      value:
        `${Number(settings.anti_nuke) ? "✅" : "❌"} Anti-Nuke\n` +
        `${Number(settings.anti_raid) ? "✅" : "❌"} Anti-Raid\n` +
        `${Number(settings.anti_link) ? "✅" : "❌"} Anti-Link\n` +
        `${Number(settings.anti_spam) ? "✅" : "❌"} Anti-Spam`,
      inline: true
    },
    {
      name: "📊 Monitoramento",
      value:
        `Canais: **${monitoring.configuredChannels}/${monitoring.totalChannels}**\n` +
        `Watchlist: **${number(monitoring.watchCount)}**\n` +
        `Tentativas de nuke: **${number(metrics.nuke_attempts)}**`,
      inline: true
    },
    {
      name: "📂 Canais privados",
      value: truncate(channelLines.join("\n"), 1024),
      inline: false
    },
    {
      name: "📈 Registros",
      value:
        `🚫 Bans: **${number(metrics.bans)}** • ⚠️ Ações estranhas: **${number(metrics.suspicious)}**\n` +
        `🗑️ Mensagens apagadas: **${number(metrics.deleted_messages)}** • 🛡️ Nuke bloqueado: **${number(metrics.nuke_blocked)}**\n` +
        `🧾 Ações privilegiadas da Staff (7d): **${number(auditStats.total)}**`,
      inline: false
    },
    {
      name: "⚙️ Como configurar",
      value: "Use **Ativar/Desativar**, **Instalar/Reparar**, **Watchlist** e **Configuração avançada** nos botões abaixo."
    }
  );
}


const HUB_ROLE_OPTIONS = Object.freeze([
  ["admin", "Administração", "Cargo administrativo reconhecido pela Central"],
  ["staff", "Staff", "Equipe com acesso de gerenciamento"],
  ["member", "Membro / Autorole", "Cargo entregue automaticamente ao entrar"],
  ["vip", "VIP", "Cargo do sistema VIP"],
  ["updates", "Atualizações", "Cargo para novidades e notificações"]
]);

const HUB_CHANNEL_OPTIONS = Object.freeze([
  ["category_nexora", "Categoria Nexora", "Categoria principal da central"],
  ["nexora_news", "Novidades", "Atualizações e comunicados"],
  ["nexora_bugs", "Bugs", "Fórum de problemas"],
  ["nexora_questions", "Dúvidas", "Fórum de ajuda"],
  ["nexora_ideas", "Ideias", "Melhorias com votação"],
  ["nexora_features", "Novos sistemas", "Pedidos de recursos novos"],
  ["nexora_resources", "Recursos", "Guias e materiais"],
  ["nexora_logs", "Logs Nexora", "Logs privados da central"]
]);

function backToServerRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:server`)
      .setLabel("Voltar à Central do Servidor")
      .setEmoji("↩️")
      .setStyle(ButtonStyle.Secondary)
  );
}

function buildRoleManagerPayload(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const lines = HUB_ROLE_OPTIONS.map(([key, label]) => {
    const id = cfg.roles?.[key];
    return `${id && interaction.guild.roles.cache.has(String(id)) ? "🟢" : "⚪"} **${label}:** ${id && interaction.guild.roles.cache.has(String(id)) ? `<@&${id}>` : "não configurado"}`;
  });

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:rolekey`)
    .setPlaceholder("Escolha qual cargo deseja alterar")
    .addOptions(HUB_ROLE_OPTIONS.map(([value, label, description]) => ({ value, label, description })));

  return {
    content: null,
    embeds: [baseEmbed(interaction, "🎭 Gerenciar Cargos Nexora", lines.join("\n") + "\n\nEscolha um item abaixo e depois selecione o cargo do servidor.")],
    components: [new ActionRowBuilder().addComponents(menu), backToServerRow()]
  };
}

function buildChannelManagerPayload(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const lines = HUB_CHANNEL_OPTIONS.map(([key, label]) => {
    const id = cfg.channels?.[key];
    return `${id && interaction.guild.channels.cache.has(String(id)) ? "🟢" : "⚪"} **${label}:** ${id && interaction.guild.channels.cache.has(String(id)) ? `<#${id}>` : "não configurado"}`;
  });

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:channelkey`)
    .setPlaceholder("Escolha qual canal deseja alterar")
    .addOptions(HUB_CHANNEL_OPTIONS.map(([value, label, description]) => ({ value, label, description })));

  return {
    content: null,
    embeds: [baseEmbed(interaction, "📂 Gerenciar Canais Nexora", lines.join("\n") + "\n\nO setup automático já cria tudo. Use este painel apenas se quiser apontar para canais existentes.")],
    components: [new ActionRowBuilder().addComponents(menu), backToServerRow()]
  };
}

function buildAutoRolePayload(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const roleId = cfg.autoRole?.roleId || cfg.roles?.member || null;
  const role = roleId ? interaction.guild.roles.cache.get(String(roleId)) : null;
  const enabled = cfg.autoRole?.enabled !== false;

  const roleSelect = new RoleSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setautorole`)
    .setPlaceholder("Escolha o cargo automático")
    .setMinValues(1)
    .setMaxValues(1);

  return {
    content: null,
    embeds: [baseEmbed(interaction, "👤 Cargo Automático", [
      `Status: **${enabled ? "🟢 Ativado" : "⚫ Desativado"}**`,
      `Cargo atual: ${role ? role.toString() : "não configurado"}`,
      "",
      "Quando uma pessoa entrar no servidor, o Nexora entrega este cargo automaticamente. Bots são ignorados e a hierarquia é validada antes da ação."
    ].join("\n"))],
    components: [
      new ActionRowBuilder().addComponents(roleSelect),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:autorole_toggle`)
          .setLabel(enabled ? "Desativar Autorole" : "Ativar Autorole")
          .setEmoji(enabled ? "⏸️" : "▶️")
          .setStyle(enabled ? ButtonStyle.Danger : ButtonStyle.Success)
      ),
      backToServerRow()
    ]
  };
}


function welcomeChannelLabel(interaction, id, type = "welcome", cfg = null) {
  const channel = id ? interaction.guild.channels.cache.get(String(id)) : null;
  if (channel) return channel.toString();
  const detected = welcomeService.findPreferredChannel?.(interaction.guild, cfg || getGuildConfig(interaction.guildId), type);
  return detected ? `${detected.toString()} *(detectado automaticamente)*` : "não configurado (usa o canal do sistema se existir)";
}

function buildWelcomeLeavePayload(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const ws = cfg.welcomeSystem || {};

  const welcomeSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setwelcomechannel`)
    .setPlaceholder("Canal das boas-vindas")
    .setMinValues(1)
    .setMaxValues(1)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

  const leaveSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setleavechannel`)
    .setPlaceholder("Canal das saídas")
    .setMinValues(1)
    .setMaxValues(1)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

  return {
    content: null,
    embeds: [baseEmbed(interaction, "👋 Boas-vindas & Saída", [
      `Boas-vindas: **${ws.welcomeEnabled === true ? "🟢 Ativadas" : "⚫ Desativadas"}**`,
      `Canal: ${welcomeChannelLabel(interaction, ws.welcomeChannelId, "welcome", cfg)}`,
      "",
      `Saídas: **${ws.leaveEnabled === true ? "🟢 Ativadas" : "⚫ Desativadas"}**`,
      `Canal: ${welcomeChannelLabel(interaction, ws.leaveChannelId, "leave", cfg)}`,
      "",
      "As mensagens são enviadas em **embed**, usando o avatar do membro e a identidade visual deste servidor.",
      "Variáveis: `{mention}` `{username}` `{displayname}` `{server}` `{members}` `{id}`.",
      "Ao escolher um canal, a respectiva mensagem é ativada automaticamente."
    ].join("\n"))],
    components: [
      new ActionRowBuilder().addComponents(welcomeSelect),
      new ActionRowBuilder().addComponents(leaveSelect),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:welcome_toggle`)
          .setLabel(ws.welcomeEnabled === true ? "Desativar boas-vindas" : "Ativar boas-vindas")
          .setEmoji("👋")
          .setStyle(ws.welcomeEnabled === true ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:leave_toggle`)
          .setLabel(ws.leaveEnabled === true ? "Desativar saída" : "Ativar saída")
          .setEmoji("🚪")
          .setStyle(ws.leaveEnabled === true ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:welcome_edit`)
          .setLabel("Editar mensagens")
          .setEmoji("✏️")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:welcome_test`)
          .setLabel("Testar")
          .setEmoji("🧪")
          .setStyle(ButtonStyle.Secondary)
      ),
      backToServerRow()
    ]
  };
}

function buildWelcomeModal(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const ws = cfg.welcomeSystem || {};

  const input = (id, label, value, style = TextInputStyle.Short, maxLength = 256, required = true) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setStyle(style)
        .setRequired(required)
        .setMaxLength(maxLength)
        .setValue(String(value || "").slice(0, maxLength))
    );

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:welcome_modal`)
    .setTitle("Boas-vindas e saída")
    .addComponents(
      input("welcome_title", "Título das boas-vindas", ws.welcomeTitle || "👋 Bem-vindo(a)!"),
      input("welcome_message", "Mensagem de boas-vindas", ws.welcomeMessage || "Bem-vindo(a), {mention}, ao **{server}**!", TextInputStyle.Paragraph, 1500),
      input("leave_title", "Título da saída", ws.leaveTitle || "👋 Até mais!"),
      input("leave_message", "Mensagem de saída", ws.leaveMessage || "**{username}** saiu de **{server}**.", TextInputStyle.Paragraph, 1500),
      input("banner_url", "Imagem/banner (URL opcional)", ws.bannerUrl || "", TextInputStyle.Short, 1000, false)
    );
}

function buildRolePickerPayload(interaction, key) {
  const option = HUB_ROLE_OPTIONS.find(([value]) => value === key);
  if (!option) return buildRoleManagerPayload(interaction);

  const select = new RoleSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setrole:${key}`)
    .setPlaceholder(`Selecione: ${option[1]}`)
    .setMinValues(1)
    .setMaxValues(1);

  return {
    content: null,
    embeds: [baseEmbed(interaction, `🎭 ${option[1]}`, `${option[2]}\n\nSelecione o cargo abaixo. Nada será apagado ou renomeado.`)],
    components: [new ActionRowBuilder().addComponents(select), backToServerRow()]
  };
}

function buildChannelPickerPayload(interaction, key) {
  const option = HUB_CHANNEL_OPTIONS.find(([value]) => value === key);
  if (!option) return buildChannelManagerPayload(interaction);

  const select = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setchannel:${key}`)
    .setPlaceholder(`Selecione: ${option[1]}`)
    .setMinValues(1)
    .setMaxValues(1);

  if (key === "category_nexora") {
    select.setChannelTypes(ChannelType.GuildCategory);
  } else if (["nexora_bugs", "nexora_questions", "nexora_ideas", "nexora_features"].includes(key)) {
    select.setChannelTypes(ChannelType.GuildForum, ChannelType.GuildText);
  } else {
    select.setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);
  }

  return {
    content: null,
    embeds: [baseEmbed(interaction, `📂 ${option[1]}`, `${option[2]}\n\nSelecione o canal abaixo. O Nexora passará a usar esse ID apenas neste servidor.`)],
    components: [new ActionRowBuilder().addComponents(select), backToServerRow()]
  };
}

function buildButtons(view = "overview", interaction = null) {
  const item = (id, label, emoji) =>
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:${id}`)
      .setLabel(label)
      .setEmoji(emoji)
      .setStyle(id === view ? ButtonStyle.Primary : ButtonStyle.Secondary);

  const rows = [
    new ActionRowBuilder().addComponents(
      item("overview", "Visão geral", "⚡"),
      item("server", "Instalação", "📦"),
      item("modules", "Sistemas", "🧩"),
      item("config", "Configuração", "⚙️"),
      item("health", "Saúde", "🩺")
    ),
    new ActionRowBuilder().addComponents(
      item("operations", "Operações RP", "🚀"),
      item("security", "Segurança", "🛡️"),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:staff_tools`)
        .setLabel("Ferramentas Staff")
        .setEmoji("🧰")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:undo_prepare`)
        .setLabel("CTRL Z")
        .setEmoji("↩️")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:refresh:${view}`)
        .setLabel("Atualizar")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Success)
    )
  ];

  if (view === "config") {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:hub_autorole`)
          .setLabel("Cargo Automático")
          .setEmoji("👤")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:welcome`)
          .setLabel("Boas-vindas & Saída")
          .setEmoji("👋")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:diagnostic`)
          .setLabel("Diagnóstico")
          .setEmoji("📊")
          .setStyle(ButtonStyle.Secondary)
      )
    );
  }

  if (view === "operations") {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:rollback_prepare`)
          .setLabel("Resetar instalação")
          .setEmoji("🗑️")
          .setStyle(ButtonStyle.Danger)
      )
    );
  }

  if (view === "security") {
    const settings = securityDb.getSettings(interaction?.guildId || "0");
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:security_toggle`)
          .setLabel(Number(settings.enabled) ? "Desativar Segurança" : "Ativar Segurança")
          .setEmoji(Number(settings.enabled) ? "🔴" : "🟢")
          .setStyle(Number(settings.enabled) ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:security_repair`)
          .setLabel("Instalar/Reparar")
          .setEmoji("🛠️")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:security_watchlist`)
          .setLabel("Watchlist")
          .setEmoji("👁️")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:security_config`)
          .setLabel("Configuração avançada")
          .setEmoji("⚙️")
          .setStyle(ButtonStyle.Primary)
      )
    );
  }

  if (view === "server") {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:setup`).setLabel("Instalar só Nexora").setEmoji("🚀").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${PREFIX}:repair_prepare`).setLabel("Reparar só ativos").setEmoji("🩹").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:diagnostic`).setLabel("Diagnóstico").setEmoji("📊").setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:hub_channels`).setLabel("Canais").setEmoji("📂").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:hub_roles`).setLabel("Cargos").setEmoji("🎭").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:hub_autorole`).setLabel("Cargo Automático").setEmoji("👤").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:welcome`).setLabel("Boas-vindas").setEmoji("👋").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:support`).setLabel("Suporte Nexora").setEmoji("🛠️").setStyle(ButtonStyle.Secondary)
      )
    );
  }

  return rows;
}

function buildView(interaction, view) {
  const builders = {
    overview: buildOverview,
    server: interaction => nexoraHub.buildHubStatusEmbed(interaction.guild),
    operations: buildOperations,
    modules: buildModules,
    config: buildConfig,
    health: buildHealth,
    security: buildSecurity
  };

  const selected = builders[view] ? view : "overview";

  return {
    embeds: [builders[selected](interaction)],
    components: buildButtons(selected, interaction)
  };
}

const data = new SlashCommandBuilder()
  .setName("central")
  .setDescription("Abre a central administrativa e o diagnóstico do bot.");

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: "❌ Use este comando dentro de um servidor.",
      flags: MessageFlags.Ephemeral
    });
  }

  if (!canManage(interaction.member)) {
    return interaction.reply({
      content: "❌ Apenas a Staff ou a gerência do bot pode abrir esta central.",
      flags: MessageFlags.Ephemeral
    });
  }

  return interaction.reply({
    ...buildView(interaction, "overview"),
    flags: MessageFlags.Ephemeral
  });
}

async function handleButton(interaction) {
  if (String(interaction.customId || "").startsWith("nexhub:vote:")) {
    return nexoraHub.handleVoteButton(interaction);
  }

  if (!interaction.customId?.startsWith(`${PREFIX}:`)) {
    return false;
  }

  if (!interaction.guild || !canManage(interaction.member)) {
    await interaction.reply({
      content: "❌ Você não tem permissão para usar esta central.",
      flags: MessageFlags.Ephemeral
    }).catch(() => {});
    return true;
  }

  const parts = interaction.customId.split(":");
  const action = parts[1];
  const extra = parts[2] || null;

  if (action === "security_toggle") {
    await interaction.deferUpdate();
    try {
      const current = securityDb.getSettings(interaction.guildId);
      const result = await securityCommand.applySecurityState(interaction.guild, !Number(current.enabled));
      await interaction.editReply({
        content: securityCommand.securityStateSummary(result),
        ...buildView(interaction, "security")
      });
    } catch (error) {
      await interaction.editReply({
        content: `❌ Não foi possível alterar a segurança: ${error.message}`,
        ...buildView(interaction, "security")
      }).catch(() => null);
    }
    return true;
  }

  if (action === "security_repair") {
    const current = securityDb.getSettings(interaction.guildId);
    if (!Number(current.enabled)) {
      await interaction.reply({
        content: "⚠️ Ative a Segurança primeiro. Ao ativar, os canais privados são criados automaticamente.",
        flags: MessageFlags.Ephemeral
      });
      return true;
    }
    await interaction.deferUpdate();
    try {
      const result = await securityMonitoring.ensureMonitoringInfrastructure(interaction.guild, { repair: true, force: true });
      const summary = result?.ok
        ? "✅ Estrutura de segurança instalada/reparada. Os 5 canais privados foram verificados."
        : `⚠️ A estrutura não pôde ser concluída: **${result?.error || "erro desconhecido"}**.`;
      await interaction.editReply({ content: summary, ...buildView(interaction, "security") });
    } catch (error) {
      await interaction.editReply({ content: `❌ Falha ao reparar a estrutura: ${error.message}`, ...buildView(interaction, "security") }).catch(() => null);
    }
    return true;
  }

  if (action === "security_watchlist") {
    await interaction.reply({
      embeds: [securityCommand.buildWatchlistEmbed(interaction.guildId)],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (action === "security_config") {
    await interaction.reply(securityCommand.buildConfigPayload(interaction.guildId));
    return true;
  }

  if (action === "welcome_setup") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const status = await getInstallStatus(interaction.guild);
      let summary = "✅ Este servidor já está configurado. Use **Reparar só ativos** se algo tiver sido removido.";
      if (!status.healthy || !status.installed) {
        const result = await installServer(interaction.guild, { actorId: interaction.user.id });
        const created = result.roles.created.length + result.channels.created.length;
        if (created > 0) {
          supportDb.addUndoAction({
            guildId: interaction.guildId,
            operationId: result.operationId,
            actorId: interaction.user.id,
            actionType: "server.setup",
            label: "Instalação inicial do Nexora",
            payload: { scope: "core" }
          });
        }
        summary = result.errors.length
          ? `⚠️ Configuração concluída com ${result.errors.length} alerta(s). Criados agora: **${created}**.`
          : `🎉 Configuração concluída! Criados agora: **${created}** recurso(s).`;
        await nexoraHub.sendHubLog(interaction.guild, {
          title: "🚀 Configuração automática concluída",
          description: summary,
          actorId: interaction.user.id
        });
      }
      await interaction.editReply({ content: summary, embeds: [nexoraHub.buildHubStatusEmbed(interaction.guild)], components: buildButtons("server") });
    } catch (error) {
      await interaction.editReply({ content: `❌ Não foi possível configurar o servidor: ${error.message}`, embeds: [], components: [] });
    }
    return true;
  }

  if (action === "repair" || action === "repair_prepare") {
    const status = await getInstallStatus(interaction.guild, { scope: "enabled" });
    const missing = status.roles.missing.length + status.channels.missing.length;
    const embed = baseEmbed(
      interaction,
      "🩹 Reparar somente o que está ativo",
      [
        "O Nexora **não vai ativar sistemas novos**.",
        "Ele só verifica a base Nexora e os módulos que você já ativou manualmente.",
        "",
        `Recursos ausentes que podem ser criados: **${missing}**.`,
        missing ? "Se continuar, esses recursos serão recriados." : "Nada precisa ser criado agora.",
        "",
        "Se algo sair diferente do esperado, use **↩️ CTRL Z** na Central."
      ].join("\n")
    );
    await interaction.update({
      content: null,
      embeds: [embed],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`${PREFIX}:repair_confirm`).setLabel(missing ? `Reparar ${missing} recurso(s)` : "Executar verificação").setEmoji("🩹").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`${PREFIX}:repair_cancel`).setLabel("Cancelar").setEmoji("✖️").setStyle(ButtonStyle.Secondary)
        )
      ]
    });
    return true;
  }

  if (action === "repair_cancel") {
    await interaction.update({ content: null, ...buildView(interaction, "server") });
    return true;
  }

  if (action === "setup" || action === "repair_confirm") {
    const isRepair = action === "repair_confirm";
    await interaction.deferUpdate();
    await interaction.editReply({
      content: isRepair ? "🩹 Verificando apenas a estrutura ativa..." : "🚀 Instalando somente a base do Nexora...",
      components: []
    }).catch(() => null);

    try {
      const before = await getInstallStatus(interaction.guild);
      if (!isRepair && before.healthy && before.installed) {
        await interaction.editReply({
          content: "✅ Este servidor já está configurado. Nada foi duplicado.",
          ...buildView(interaction, "server")
        });
        return true;
      }

      const result = isRepair
        ? await repairServer(interaction.guild, { actorId: interaction.user.id })
        : await installServer(interaction.guild, { actorId: interaction.user.id });
      const created = result.roles.created.length + result.channels.created.length;
      const reused = result.roles.reused.length + result.channels.reused.length;

      if (created > 0) {
        supportDb.addUndoAction({
          guildId: interaction.guildId,
          operationId: result.operationId,
          actorId: interaction.user.id,
          actionType: isRepair ? "server.repair" : "server.setup",
          label: isRepair ? "Reparo da estrutura ativa" : "Instalação da base Nexora",
          payload: { scope: isRepair ? "enabled" : "core" }
        });
      }

      const message = result.errors.length
        ? `⚠️ Processo concluído com **${result.errors.length}** alerta(s). Criados: **${created}** • Reaproveitados: **${reused}**.`
        : `${isRepair ? "✅ Estrutura ativa reparada" : "🎉 Base Nexora instalada"}! Criados: **${created}** • Reaproveitados: **${reused}**.`;

      await nexoraHub.sendHubLog(interaction.guild, {
        title: isRepair ? "🩹 Estrutura ativa reparada" : "🚀 Base Nexora instalada",
        description: `${message}${result.errors.length ? `\n\n${result.errors.slice(0, 8).map(x => `• ${x}`).join("\n")}` : ""}`,
        actorId: interaction.user.id
      });

      await interaction.editReply({
        content: message,
        ...buildView(interaction, "server")
      });
    } catch (error) {
      await interaction.editReply({
        content: `❌ Não foi possível concluir a operação: ${error.message}`,
        embeds: [nexoraHub.buildHubStatusEmbed(interaction.guild)],
        components: buildButtons("server")
      }).catch(() => null);
    }
    return true;
  }

  if (action === "undo_prepare") {
    const preview = await getUndoPreview(interaction.guild);
    if (!preview) {
      await interaction.update({
        content: "↩️ **CTRL Z** — não encontrei nenhuma ação automática recente para desfazer.",
        ...buildView(interaction, "server")
      });
      return true;
    }

    const rows = preview.rows || [];
    const visible = rows.slice(0, 10).map(row => {
      const resource = row.resource_type === "role"
        ? interaction.guild.roles.cache.get(String(row.resource_id))
        : interaction.guild.channels.cache.get(String(row.resource_id));
      const display = resource
        ? (row.resource_type === "role" ? `<@&${row.resource_id}>` : `<#${row.resource_id}>`)
        : `\`${row.resource_key}\``;
      return `• ${display}`;
    });

    const moduleOnly = preview.actionType === "module.enable" && rows.length === 0;
    const fullRpUndo = preview.actionType === "rp.start.all";
    const embed = baseEmbed(
      interaction,
      "↩️ CTRL Z • Desfazer última ação",
      [
        `Última ação: **${preview.label}**`,
        `Quando: <t:${Math.floor(Number(preview.createdAt || Date.now()) / 1000)}:R>`,
        `Recursos criados nessa ação: **${rows.length}**`,
        preview.legacy ? "⚠️ Esta ação veio de uma versão anterior e foi detectada pelo histórico seguro do Nexora." : null,
        moduleOnly ? "Esse módulo não criou recurso novo, mas o CTRL Z irá voltar o status dele para **desativado**." : null,
        fullRpUndo ? "🎮 Esta ação foi um **/start bot completo**. O CTRL Z também restaurará exatamente quais sistemas RP estavam ligados/desligados antes da inicialização." : null,
        visible.length ? `\n${visible.join("\n")}${rows.length > visible.length ? `\n• …e mais **${rows.length - visible.length}**` : ""}` : null,
        "",
        "O CTRL Z remove **somente o que a última ação automática criou**. Canais reaproveitados ou antigos não são apagados."
      ].filter(Boolean).join("\n")
    );

    await interaction.update({
      content: null,
      embeds: [embed],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`${PREFIX}:undo_confirm`).setLabel("Desfazer agora").setEmoji("↩️").setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId(`${PREFIX}:undo_cancel`).setLabel("Cancelar").setEmoji("✖️").setStyle(ButtonStyle.Secondary)
        )
      ]
    });
    return true;
  }

  if (action === "undo_cancel") {
    await interaction.update({ content: null, ...buildView(interaction, "server") });
    return true;
  }

  if (action === "undo_confirm") {
    await interaction.deferUpdate();
    await interaction.editReply({ content: "↩️ Aplicando CTRL Z com segurança...", embeds: [], components: [] }).catch(() => null);
    try {
      const result = await undoLastAction(interaction.guild, { actorId: interaction.user.id });
      if (result.found) {
        // O CTRL Z também atualiza o menu / para refletir os módulos restaurados.
        await syncGuildCommandAliases(interaction.guild, interaction.client.commands).catch(error => {
          console.error("[central] Falha ao sincronizar comandos após CTRL Z:", error);
        });
      }
      if (!result.found) {
        await interaction.editReply({
          content: "↩️ Não há mais nenhuma ação automática recente para desfazer.",
          ...buildView(interaction, "server")
        });
        return true;
      }

      const message = [
        `✅ **CTRL Z concluído:** ${result.label}`,
        `🗑️ Removidos: **${result.deleted.length}**`,
        result.missing.length ? `♻️ Já não existiam: **${result.missing.length}**` : null,
        result.restoredModules?.length ? `🧩 Sistemas restaurados ao estado anterior: **${result.restoredModules.length}**` : null,
        result.disabledModules.length ? `⏸️ Ficaram desativados novamente: **${result.disabledModules.join(", ")}**` : null,
        result.skipped.length ? `⚠️ Não removidos por segurança/permissão: **${result.skipped.length}**` : null,
        result.errors.length ? `❌ Falhas: **${result.errors.length}**` : null,
        result.skipped.length || result.errors.length ? "Você pode corrigir as permissões e apertar **CTRL Z** novamente para tentar o restante." : "Somente a última ação automática foi desfeita."
      ].filter(Boolean).join("\n");

      await interaction.editReply({ content: message, ...buildView(interaction, "server") });
    } catch (error) {
      await interaction.editReply({
        content: `❌ Não foi possível aplicar o CTRL Z: ${error.message}`,
        ...buildView(interaction, "server")
      }).catch(() => null);
    }
    return true;
  }

  if (action === "rollback_prepare") {
    const tracked = supportDb.listManagedResources(interaction.guildId);
    const known = tracked.length;
    const embed = baseEmbed(
      interaction,
      "🗑️ Resetar instalação do Nexora",
      [
        "Esta ação remove somente recursos registrados como **criados pelo Nexora**.",
        "Canais/cargos reaproveitados ou vinculados manualmente não são apagados.",
        "",
        `Recursos rastreados nesta versão: **${known}**. Instalações antigas serão verificadas com uma validação segura antes da remoção.`,
        "",
        "Também serão desativados os módulos automáticos e o autorole para impedir que **Reparar só ativos** recrie canais RP depois.",
        "",
        "**Confirme somente se deseja voltar o servidor para antes da instalação automática.**"
      ].join("\n")
    );

    await interaction.update({
      content: null,
      embeds: [embed],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`${PREFIX}:rollback_confirm`).setLabel("Sim, resetar").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId(`${PREFIX}:rollback_cancel`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
        )
      ]
    });
    return true;
  }

  if (action === "rollback_cancel") {
    await interaction.update({ content: null, ...buildView(interaction, "operations") });
    return true;
  }

  if (action === "rollback_confirm") {
    await interaction.deferUpdate();
    await interaction.editReply({
      content: "🗑️ Resetando somente os recursos criados pelo Nexora...",
      embeds: [],
      components: []
    }).catch(() => null);

    try {
      const result = await rollbackInstallation(interaction.guild, { actorId: interaction.user.id, disableModules: true });
      const message = [
        "✅ **Instalação resetada.**",
        `🗑️ Removidos: **${result.deleted.length}**`,
        result.missing.length ? `♻️ Já não existiam: **${result.missing.length}**` : null,
        result.skipped.length ? `⚠️ Não removidos por segurança/permissão: **${result.skipped.length}**` : null,
        result.errors.length ? `❌ Falhas: **${result.errors.length}**` : null,
        "",
        "Os módulos automáticos e o autorole foram desativados. **Reparar só ativos não recriará os canais RP** enquanto os módulos continuarem desligados."
      ].filter(Boolean).join("\n");

      await interaction.editReply({
        content: message,
        embeds: [],
        components: buildButtons("operations")
      });
    } catch (error) {
      await interaction.editReply({
        content: `❌ Não foi possível resetar a instalação: ${error.message}`,
        embeds: [],
        components: buildButtons("operations")
      }).catch(() => null);
    }
    return true;
  }

  if (action === "diagnostic") {
    await interaction.update({
      content: null,
      embeds: [nexoraHub.buildDiagnosticEmbed(interaction.guild)],
      components: buildButtons("server")
    });
    return true;
  }

  if (action === "hub_channels") {
    await interaction.update(buildChannelManagerPayload(interaction));
    return true;
  }

  if (action === "hub_roles") {
    await interaction.update(buildRoleManagerPayload(interaction));
    return true;
  }

  if (action === "hub_autorole") {
    await interaction.update(buildAutoRolePayload(interaction));
    return true;
  }

  if (action === "autorole_toggle") {
    const next = nexoraHub.toggleAutoRole(interaction.guildId);
    await nexoraHub.sendHubLog(interaction.guild, {
      title: "👤 Autorole alterado",
      description: `Autorole agora está **${next.autoRole?.enabled === false ? "desativado" : "ativado"}**.`,
      actorId: interaction.user.id
    });
    await interaction.update(buildAutoRolePayload(interaction));
    return true;
  }


  if (action === "welcome") {
    await interaction.update(buildWelcomeLeavePayload(interaction));
    return true;
  }

  if (action === "welcome_toggle" || action === "leave_toggle") {
    const cfg = getGuildConfig(interaction.guildId);
    const ws = cfg.welcomeSystem || {};
    const isWelcome = action === "welcome_toggle";
    const field = isWelcome ? "welcomeEnabled" : "leaveEnabled";
    const nextEnabled = ws[field] !== true;
    updateGuildConfig(interaction.guildId, { welcomeSystem: { [field]: nextEnabled } });
    await nexoraHub.sendHubLog(interaction.guild, {
      title: isWelcome ? "👋 Boas-vindas alteradas" : "🚪 Mensagem de saída alterada",
      description: `${isWelcome ? "Boas-vindas" : "Saída"} agora está **${nextEnabled ? "ativada" : "desativada"}**.`,
      actorId: interaction.user.id
    }).catch(() => null);
    await interaction.update(buildWelcomeLeavePayload(interaction));
    return true;
  }

  if (action === "welcome_edit") {
    await interaction.showModal(buildWelcomeModal(interaction));
    return true;
  }

  if (action === "welcome_test") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const results = [];
    for (const type of ["welcome", "leave"]) {
      try {
        const result = await welcomeService.sendMemberMessage(interaction.member, type, { force: true, test: true });
        results.push(`${type === "welcome" ? "👋 Boas-vindas" : "🚪 Saída"}: ${result.ok ? `enviado em <#${result.channelId}>` : "nenhum canal válido configurado"}`);
      } catch (error) {
        results.push(`${type === "welcome" ? "👋 Boas-vindas" : "🚪 Saída"}: erro (${error.message})`);
      }
    }
    await interaction.editReply(results.join("\n"));
    return true;
  }

  if (action === "staff_tools") {
    const staffCommand = interaction.client.commands.get("staff");
    if (!staffCommand?.execute) {
      await interaction.reply({ content: "❌ A central da Staff não está disponível nesta versão.", flags: MessageFlags.Ephemeral });
      return true;
    }
    await staffCommand.execute(interaction);
    return true;
  }

  if (action === "support") {
    const cfg = getGuildConfig(interaction.guildId);
    const channelId = cfg.channels?.nexora_questions || cfg.channels?.nexora_resources || null;
    const parts = ["🛠️ **Suporte Nexora**"];
    if (channelId && interaction.guild.channels.cache.has(String(channelId))) {
      parts.push(`Abra sua dúvida em <#${channelId}>.`);
    }
    if (process.env.PRODUCT_SUPPORT_URL) {
      parts.push(process.env.PRODUCT_SUPPORT_URL);
    }
    if (parts.length === 1) {
      parts.push("Configure o canal de dúvidas na aba **Instalação → Canais**.");
    }
    await interaction.reply({ content: parts.join("\n"), flags: MessageFlags.Ephemeral });
    return true;
  }

  const view = action === "refresh" ? (extra || "overview") : action;
  await interaction.update({ content: null, ...buildView(interaction, view) });
  return true;
}

async function handleSelectMenu(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;

  if (!interaction.guild || !canManage(interaction.member)) {
    await interaction.reply({
      content: "❌ Você não tem permissão para alterar esta configuração.",
      flags: MessageFlags.Ephemeral
    }).catch(() => {});
    return true;
  }


  if (id === `${PREFIX}:setwelcomechannel` || id === `${PREFIX}:setleavechannel`) {
    const channelId = interaction.values?.[0];
    if (!channelId) return true;
    const welcome = id === `${PREFIX}:setwelcomechannel`;
    updateGuildConfig(interaction.guildId, {
      welcomeSystem: welcome
        ? { welcomeChannelId: String(channelId), welcomeEnabled: true }
        : { leaveChannelId: String(channelId), leaveEnabled: true }
    });
    await nexoraHub.sendHubLog(interaction.guild, {
      title: welcome ? "👋 Canal de boas-vindas atualizado" : "🚪 Canal de saída atualizado",
      description: `${welcome ? "Boas-vindas" : "Saídas"} agora usa <#${channelId}> e foi ativado automaticamente.`,
      actorId: interaction.user.id
    }).catch(() => null);
    await interaction.update(buildWelcomeLeavePayload(interaction));
    return true;
  }

  if (id === `${PREFIX}:rolekey`) {
    await interaction.update(buildRolePickerPayload(interaction, interaction.values?.[0]));
    return true;
  }

  if (id === `${PREFIX}:channelkey`) {
    await interaction.update(buildChannelPickerPayload(interaction, interaction.values?.[0]));
    return true;
  }

  if (id === `${PREFIX}:setautorole`) {
    const roleId = interaction.values?.[0];
    if (!roleId) return true;
    nexoraHub.setAutoRole(interaction.guildId, roleId, true);
    await nexoraHub.sendHubLog(interaction.guild, {
      title: "👤 Cargo automático atualizado",
      description: `Novo cargo automático: <@&${roleId}>.`,
      actorId: interaction.user.id
    });
    await interaction.update(buildAutoRolePayload(interaction));
    return true;
  }

  if (id.startsWith(`${PREFIX}:setrole:`)) {
    const key = id.split(":")[2];
    const roleId = interaction.values?.[0];
    if (!HUB_ROLE_OPTIONS.some(([value]) => value === key) || !roleId) return false;

    const patch = { roles: { [key]: String(roleId) } };
    if (key === "member") {
      patch.autoRole = { enabled: true, roleId: String(roleId) };
    }
    const next = updateGuildConfig(interaction.guildId, patch);
    supportDb.syncFromCustomization(interaction.guildId, next);
    await nexoraHub.sendHubLog(interaction.guild, {
      title: "🎭 Cargo da Central alterado",
      description: `**${key}** agora usa <@&${roleId}>.`,
      actorId: interaction.user.id
    });
    await interaction.update(buildRoleManagerPayload(interaction));
    return true;
  }

  if (id.startsWith(`${PREFIX}:setchannel:`)) {
    const key = id.split(":")[2];
    const channelId = interaction.values?.[0];
    if (!HUB_CHANNEL_OPTIONS.some(([value]) => value === key) || !channelId) return false;

    const next = updateGuildConfig(interaction.guildId, { channels: { [key]: String(channelId) } });
    supportDb.syncFromCustomization(interaction.guildId, next);
    await nexoraHub.sendHubLog(interaction.guild, {
      title: "📂 Canal da Central alterado",
      description: `**${key}** agora usa <#${channelId}>.`,
      actorId: interaction.user.id
    });
    await interaction.update(buildChannelManagerPayload(interaction));
    return true;
  }

  return false;
}


async function handleModal(interaction) {
  if (String(interaction.customId || "") !== `${PREFIX}:welcome_modal`) return false;
  if (!interaction.guild || !canManage(interaction.member)) {
    await interaction.reply({ content: "❌ Você não tem permissão para alterar esta configuração.", flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }

  const get = id => String(interaction.fields.getTextInputValue(id) || "").trim();
  const bannerUrl = get("banner_url");
  if (bannerUrl && !/^https?:\/\//i.test(bannerUrl)) {
    await interaction.reply({ content: "❌ A imagem/banner precisa ser uma URL começando com `http://` ou `https://`.", flags: MessageFlags.Ephemeral });
    return true;
  }

  updateGuildConfig(interaction.guildId, {
    welcomeSystem: {
      welcomeTitle: get("welcome_title"),
      welcomeMessage: get("welcome_message"),
      leaveTitle: get("leave_title"),
      leaveMessage: get("leave_message"),
      bannerUrl
    }
  });

  await nexoraHub.sendHubLog(interaction.guild, {
    title: "✏️ Mensagens de entrada/saída atualizadas",
    description: "Os textos do sistema de boas-vindas e saída foram personalizados.",
    actorId: interaction.user.id
  }).catch(() => null);

  await interaction.reply({ content: "✅ Mensagens salvas. Volte ao painel e use **Testar** para conferir como ficaram.", flags: MessageFlags.Ephemeral });
  return true;
}

module.exports = {
  data,
  execute,
  handleButton,
  handleSelectMenu,
  handleModal
};
