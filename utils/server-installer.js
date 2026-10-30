const crypto = require("node:crypto");
const {
  ChannelType,
  PermissionFlagsBits
} = require("discord.js");

const {
  getGuildConfig,
  updateGuildConfig
} = require("./guild-customization");
const supportDb = require("../systems/nexora-hub/database");
const { findEquivalentChannel, findEquivalentRole } = require("./resource-resolver");

const INSTALL_SCHEMA_VERSION = 11;

const ROLE_DEFINITIONS = Object.freeze([
  { key: "admin", name: "👑 Administração", core: true },
  { key: "staff", name: "🛡️ Staff", core: true },
  { key: "member", name: "👤 Membro", core: true },
  { key: "updates", name: "🔔 Atualizações", core: true },
  { key: "approved", name: "✅ Aprovado", modulesAny: ["approvals", "characters"] },
  { key: "pending", name: "⏳ Pendente", modulesAny: ["approvals", "characters"] },
  { key: "vip", name: "💎 VIP", module: "vip" },
  { key: "professor", name: "📚 Professor", module: "classes" },
  { key: "all_commands", name: "⚙️ Gerência do Bot" },
  { key: "world_manager", name: "🌐 Gerência de Mundo", modulesAny: ["territories", "gangs", "clubs"] },
  { key: "economy_manager", name: "💴 Gerência Econômica", module: "economy" },
  { key: "business_manager", name: "🏢 Gerência Empresarial", module: "business" },
  { key: "mission_manager", name: "🎯 Gerência de Missões", module: "missions" },
  { key: "medical", name: "🏥 Equipe Médica", module: "medical" },
  { key: "police", name: "🚔 Polícia", module: "police" },
  { key: "prisoner", name: "🔒 Prisioneiro", module: "police" },
  { key: "leader", name: "🏴 Líder de Gangue", module: "gangs" },
  { key: "club_leader", name: "🏫 Líder de Clube", module: "clubs" },
  { key: "social_admin", name: "📱 Admin Social", module: "social" },
  { key: "territory_ticket_view", name: "🗺️ Gestão de Territórios", module: "territories" },
  { key: "blessing_manager", name: "✨ Gerência de Bênçãos" },
  { key: "ticket_support", name: "🎫 Suporte", module: "tickets" },
  { key: "year_1", name: "🎓 1º Ano", module: "classes" },
  { key: "year_2", name: "🎓 2º Ano", module: "classes" },
  { key: "year_3", name: "🎓 3º Ano", module: "classes" },
  { key: "class_1a", name: "🏫 Turma 1-A", module: "classes" },
  { key: "class_1b", name: "🏫 Turma 1-B", module: "classes" },
  { key: "class_1c", name: "🏫 Turma 1-C", module: "classes" }
]);

const CATEGORY_DEFINITIONS = Object.freeze([
  { key: "category_nexora", name: "╭・💻 NEXORA", core: true },
  { key: "category_information", name: "📌・INFORMAÇÕES", modulesAny: ["suggestions", "giveaways", "events", "approvals", "characters", "welcome", "reports"] },
  { key: "category_systems", name: "🧩・SISTEMAS", modulesAny: ["characters", "approvals", "medical", "missions"] },
  { key: "category_social", name: "📱・SOCIAL", modulesAny: ["social", "microblog", "match"] },
  { key: "category_staff", name: "🔒・STAFF", modulesAny: ["missions", "social", "warnings", "punishments", "reports", "economy", "business", "approvals", "points", "gangs", "tickets", "classes", "activity"], private: true },
  { key: "ticket_category", name: "🎫・ATENDIMENTO", module: "tickets" },
  { key: "clubs_category", name: "🏫・CLUBES", module: "clubs" },
  { key: "police_category", name: "🚔・DELEGACIA", module: "police" }
]);

const CHANNEL_DEFINITIONS = Object.freeze([
  { key: "nexora_news", name: "📢・novidades", parent: "category_nexora", type: ChannelType.GuildText, policy: "readonly", accessRoles: ["admin", "staff"], topic: "Atualizações, correções, manutenção e novidades oficiais do Nexora." },
  { key: "nexora_bugs", name: "🐛・bugs", parent: "category_nexora", type: ChannelType.GuildForum, fallbackType: ChannelType.GuildText, policy: "forum", accessRoles: ["admin", "staff"], topic: "Encontrou um problema no Nexora? Abra um tópico com detalhes, prints e passos para reproduzir.", forumTags: ["🔴 Crítico", "🟠 Importante", "🟡 Normal", "🔵 Interface", "⚙️ Sistema", "✅ Resolvido"], moderatedTags: ["✅ Resolvido"] },
  { key: "nexora_questions", name: "❓・duvidas", parent: "category_nexora", type: ChannelType.GuildForum, fallbackType: ChannelType.GuildText, policy: "forum", accessRoles: ["admin", "staff"], topic: "Dúvidas sobre comandos, configuração, módulos e uso do Nexora.", forumTags: ["🤖 Bot", "⚙️ Configuração", "💻 Comandos", "🧩 Sistemas", "📚 Outros", "✅ Resolvido"], moderatedTags: ["✅ Resolvido"] },
  { key: "nexora_ideas", name: "💡・ideias", parent: "category_nexora", type: ChannelType.GuildForum, fallbackType: ChannelType.GuildText, policy: "forum", accessRoles: ["admin", "staff"], topic: "Sugestões de melhorias para o Nexora. A comunidade pode votar nas ideias.", forumTags: ["✨ Melhoria", "🎨 Interface", "⚙️ Qualidade", "📱 Social", "🛠️ Administração", "✅ Aceita", "❌ Recusada"], moderatedTags: ["✅ Aceita", "❌ Recusada"] },
  { key: "nexora_features", name: "🚀・novos-sistemas", parent: "category_nexora", type: ChannelType.GuildForum, fallbackType: ChannelType.GuildText, policy: "forum", accessRoles: ["admin", "staff"], topic: "Peça sistemas e recursos novos para o Nexora e acompanhe os votos da comunidade.", forumTags: ["🎮 RP", "💰 Economia", "👮 Polícia", "🏫 Escola", "🏢 Empresas", "📱 Social", "🛠️ Administração", "🤖 Bot", "⭐ Outros", "✅ Planejado", "🚀 Lançado"], moderatedTags: ["✅ Planejado", "🚀 Lançado"] },
  { key: "nexora_resources", name: "🧩・recursos", parent: "category_nexora", type: ChannelType.GuildText, policy: "readonly", accessRoles: ["admin", "staff"], topic: "Guias, links, recursos e informações úteis do Nexora." },
  { key: "nexora_logs", name: "📜・logs-nexora", parent: "category_nexora", type: ChannelType.GuildText, core: true, policy: "private", accessRoles: ["admin", "staff"], topic: "Logs privados da instalação, autorole, reparos e alterações do Nexora." },
  { key: "announcements", name: "📢・anuncios", parent: "category_information", type: ChannelType.GuildText, module: "events", policy: "readonly", topic: "Anúncios oficiais, eventos e comunicados do servidor." },
  { key: "events", name: "🎉・eventos", parent: "category_information", type: ChannelType.GuildText, module: "events", policy: "readonly", topic: "Eventos oficiais, eventos VIP aprovados e participações da comunidade." },
  { key: "suggestions", name: "💡・sugestoes", parent: "category_information", type: ChannelType.GuildText, module: "suggestions", policy: "interactive", topic: "Central de sugestões da comunidade." },
  { key: "giveaways", name: "🎁・sorteios", parent: "category_information", type: ChannelType.GuildText, module: "giveaways", policy: "readonly", topic: "Sorteios e resultados oficiais." },
  { key: "welcome_entry", name: "👋・boas-vindas", parent: "category_information", type: ChannelType.GuildText, module: "welcome", policy: "readonly", topic: "Boas-vindas automáticas para novos membros." },
  { key: "welcome_exit", name: "🚪・saidas", parent: "category_information", type: ChannelType.GuildText, module: "welcome", policy: "readonly", topic: "Mensagens automáticas quando membros saem do servidor." },
  { key: "rp_stage", name: "【 RP Status 】 🔴 OFFLINE", aliases: ["RP Status"], prefixAliases: ["RP Status"], parent: "category_information", type: ChannelType.GuildStageVoice, module: "events", policy: "stage" },

  { key: "characters", name: "🎭・personagens-rp", parent: "category_systems", type: ChannelType.GuildForum, module: "characters", policy: "forum", topic: "Fórum oficial de personagens e fichas RP." },
  { key: "whitelist_forum", name: "📋・fichas-whitelist", parent: "category_systems", type: ChannelType.GuildForum, modulesAny: ["characters", "approvals"], policy: "forum", topic: "Fórum de whitelist e análise de fichas." },
  { key: "whitelist_panel", name: "✅・painel-whitelist", parent: "category_information", type: ChannelType.GuildText, modulesAny: ["characters", "approvals"], policy: "readonly", topic: "Painel público para criação e acompanhamento da whitelist." },
  { key: "nursing_forum", name: "🏥・prontuarios", parent: "category_systems", type: ChannelType.GuildForum, module: "medical", policy: "private", accessRoles: ["medical"], topic: "Prontuários e registros de atendimento da enfermaria." },
  { key: "missions_board", name: "🎯・quadro-de-missoes", parent: "category_systems", type: ChannelType.GuildText, module: "missions", policy: "readonly", topic: "Quadro oficial de missões e rotações automáticas." },
  { key: "missions_review", name: "📝・revisao-de-missoes", parent: "category_staff", type: ChannelType.GuildText, module: "missions", policy: "private", accessRoles: ["mission_manager"], topic: "Revisão, contratos e auditoria de missões." },

  { key: "social", name: "📱・social", parent: "category_social", type: ChannelType.GuildText, module: "social", policy: "interactive", topic: "Canal principal da rede social." },
  { key: "social_extra", name: "📸・social-extra", parent: "category_social", type: ChannelType.GuildText, module: "social", policy: "interactive", topic: "Segundo canal da rede social para publicações e integrações." },
  { key: "microblog", name: "🗯️・microblog", parent: "category_social", type: ChannelType.GuildText, module: "microblog", policy: "interactive", topic: "Canal principal do microblog." },
  { key: "microblog_extra", name: "💬・microblog-extra", parent: "category_social", type: ChannelType.GuildText, module: "microblog", policy: "interactive", topic: "Segundo canal do microblog para publicações e integrações." },

  { key: "ticket_panel", name: "🎫・abrir-ticket", parent: "ticket_category", type: ChannelType.GuildText, module: "tickets", policy: "readonly", topic: "Painel oficial para abertura de tickets." },
  { key: "ban_reports", name: "🚨・denuncias-ban", parent: "category_staff", type: ChannelType.GuildText, module: "warnings", policy: "private", topic: "Denúncias e casos de banimento aguardando análise." },
  { key: "punishments_forum", name: "🔨・punicoes", parent: "category_staff", type: ChannelType.GuildForum, fallbackType: ChannelType.GuildText, module: "punishments", policy: "private", accessRoles: ["admin", "staff"], topic: "Registro oficial de punições, evidências, histórico e decisões da Staff.", forumTags: ["🔴 Ativa", "🟢 Expirada", "⚪ Revogada", "📌 Advertência", "🚫 Ban IN-RP", "🛡️ Ban OOC", "⏸️ Suspensão"], moderatedTags: ["🟢 Expirada", "⚪ Revogada"] },
  { key: "reports_panel", name: "🚨・denuncias", parent: "category_information", type: ChannelType.GuildText, module: "reports", policy: "readonly", topic: "Painel público e privado de envio de denúncias para a Staff." },
  { key: "reports_forum", name: "🚨・analise-de-denuncias", parent: "category_staff", type: ChannelType.GuildForum, fallbackType: ChannelType.GuildText, module: "reports", policy: "private", accessRoles: ["admin", "staff"], topic: "Fórum privado de denúncias, evidências e decisões da Staff.", forumTags: ["🟡 Pendente", "🟠 Em análise", "📎 Evidências", "✅ Procedente", "❌ Improcedente", "🔒 Encerrada"], moderatedTags: ["✅ Procedente", "❌ Improcedente", "🔒 Encerrada"] },

  { key: "inactivity", name: "💤・inatividade", parent: "category_staff", type: ChannelType.GuildText, module: "activity", policy: "private", accessRoles: ["admin", "staff"], topic: "Alertas do Monitor de Atividade e acompanhamento de inatividade." },
  { key: "special_source", name: "🔗・interacoes-especiais", parent: "category_systems", type: ChannelType.GuildText, policy: "interactive", topic: "Canal opcional para interações com auditoria dedicada." },

  { key: "police_announcements", name: "📢・avisos-policia", parent: "police_category", type: ChannelType.GuildText, module: "police", policy: "readonly", topic: "Avisos oficiais da polícia e da delegacia." },
  { key: "police_reports", name: "📄・boletins", parent: "police_category", type: ChannelType.GuildText, module: "police", policy: "readonly", topic: "Boletins de ocorrência e atualizações de casos." },
  { key: "police_wanted", name: "🔎・procurados", parent: "police_category", type: ChannelType.GuildText, module: "police", policy: "readonly", topic: "Lista e atualizações de procurados." },
  { key: "police_seizures", name: "📦・apreensoes", parent: "police_category", type: ChannelType.GuildText, module: "police", policy: "private", accessRoles: ["police"], topic: "Registro interno de itens apreendidos." },
  { key: "police_arrests", name: "🔒・registro-prisoes", parent: "police_category", type: ChannelType.GuildText, module: "police", policy: "readonly", topic: "Registro de prisões e libertações." },
  { key: "police_panel", name: "🚔・painel-policial", parent: "police_category", type: ChannelType.GuildText, module: "police", policy: "private", accessRoles: ["police"], topic: "Central interna de operações policiais." },
]);

const UNIFIED_LOG_CHANNEL_KEYS = Object.freeze([
  "logs",
  "nexora_logs",
  "social_logs",
  "ticket_logs",
  "ban_logs",
  "staff_audit",
  "economy_logs",
  "business_logs",
  "approval_logs",
  "delinquent_logs",
  "message_logs",
  "security_logs",
  "special_log",
  "police_logs"
]);

function applyUnifiedLogAliases(channelPatch, cfg, channelId) {
  if (!channelId) return cfg;
  const nextChannels = { ...(cfg.channels || {}) };
  for (const key of UNIFIED_LOG_CHANNEL_KEYS) {
    channelPatch[key] = String(channelId);
    nextChannels[key] = String(channelId);
  }
  return { ...cfg, channels: nextChannels };
}

function definitionModules(def) {
  if (def?.module) return [String(def.module)];
  if (Array.isArray(def?.modulesAny)) return def.modulesAny.map(String);
  return [];
}

function isEnabled(cfg, def) {
  if (def?.core === true) return true;
  const modules = definitionModules(def);
  if (!modules.length) return false;
  return modules.some(key => cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true);
}

function matchesScope(cfg, def, scope = "core", moduleKey = null) {
  if (scope === "core") return def?.core === true;
  if (scope === "module") {
    if (!moduleKey) return false;
    return definitionModules(def).includes(String(moduleKey));
  }
  if (scope === "enabled") return isEnabled(cfg, def);
  return false;
}

function resourceModule(def, moduleKey = null) {
  if (def?.core) return "core";
  if (moduleKey && definitionModules(def).includes(String(moduleKey))) return String(moduleKey);
  const modules = definitionModules(def);
  return modules.length === 1 ? modules[0] : modules.join(",") || null;
}

function roleIdsForPolicy(cfg, guild, policy, def = null) {
  const keys = new Set(["staff", "all_commands"]);

  for (const key of def?.accessRoles || []) {
    if (key) keys.add(String(key));
  }

  return [...keys]
    .map(key => cfg.roles?.[key])
    .filter(Boolean)
    .map(String)
    .filter(id => guild.roles.cache.has(id));
}

function baseOverwrites(guild, me, roleIds, policy) {
  const everyone = guild.roles.everyone.id;
  const allowText = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.SendMessagesInThreads,
    PermissionFlagsBits.CreatePublicThreads,
    PermissionFlagsBits.CreatePrivateThreads,
    PermissionFlagsBits.AttachFiles,
    PermissionFlagsBits.EmbedLinks,
    PermissionFlagsBits.AddReactions
  ];

  const botAllow = [
    ...allowText,
    PermissionFlagsBits.ManageMessages,
    PermissionFlagsBits.ManageThreads,
    PermissionFlagsBits.ManageChannels
  ];

  if (policy === "stage") {
    return [
      { id: everyone, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect], deny: [PermissionFlagsBits.Speak] },
      { id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.ManageChannels] },
      ...roleIds.map(id => ({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] }))
    ];
  }

  if (policy === "private") {
    return [
      { id: everyone, deny: [PermissionFlagsBits.ViewChannel] },
      { id: me.id, allow: botAllow },
      ...roleIds.map(id => ({ id, allow: allowText }))
    ];
  }

  if (policy === "readonly") {
    return [
      {
        id: everyone,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AddReactions],
        deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads, PermissionFlagsBits.SendMessagesInThreads]
      },
      { id: me.id, allow: botAllow },
      ...roleIds.map(id => ({ id, allow: allowText }))
    ];
  }

  if (policy === "forum") {
    const forumManagers = [...allowText, PermissionFlagsBits.ManageThreads];
    return [
      {
        id: everyone,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks]
      },
      { id: me.id, allow: botAllow },
      ...roleIds.map(id => ({ id, allow: forumManagers }))
    ];
  }

  return [
    { id: everyone, allow: allowText },
    { id: me.id, allow: botAllow }
  ];
}

async function fetchGuildResource(guild, id, collection) {
  if (!id) return null;
  const cache = collection?.cache;
  const cached = cache?.get?.(String(id));
  if (cached) return cached;
  return collection?.fetch?.(String(id)).catch(() => null) || null;
}

function acceptableChannelType(channel, expectedType, fallbackType = null) {
  if (!channel) return false;
  const types = [expectedType, fallbackType].filter(value => value !== null && value !== undefined);
  return types.some(type => {
    if (type === ChannelType.GuildText) {
      return channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement;
    }
    return channel.type === type;
  });
}

async function ensureRole(guild, def, cfg, actorId, result) {
  const configuredId = cfg.roles?.[def.key];
  let role = configuredId ? await fetchGuildResource(guild, configuredId, guild.roles) : null;

  if (!role) {
    const managedId = cfg.managedRoles?.[def.key]?.roleId;
    role = managedId ? await fetchGuildResource(guild, managedId, guild.roles) : null;
  }

  if (!role) {
    role = findEquivalentRole(guild, def);
  }

  if (role) {
    result.roles.reused.push(def.key);
    return { resource: role, created: false };
  }

  role = await guild.roles.create({
    name: def.name,
    permissions: [],
    reason: `Nexora setup${actorId ? ` • ${actorId}` : ""}`
  });

  result.roles.created.push(def.key);
  return { resource: role, created: true };
}

async function ensureCategory(guild, def, cfg, actorId, result) {
  const configuredId = cfg.channels?.[def.key];
  let channel = configuredId ? await fetchGuildResource(guild, configuredId, guild.channels) : null;

  if (!channel) {
    const managedId = cfg.managedChannels?.[def.key]?.channelId;
    channel = managedId ? await fetchGuildResource(guild, managedId, guild.channels) : null;
  }

  if (channel?.type !== ChannelType.GuildCategory) channel = null;

  if (!channel) {
    channel = findEquivalentChannel(guild, { ...def, type: ChannelType.GuildCategory });
  }

  if (channel) {
    result.channels.reused.push(def.key);
    return { resource: channel, created: false };
  }

  const me = guild.members.me || await guild.members.fetchMe();
  const roleIds = roleIdsForPolicy(cfg, guild, def.private ? "private" : "readonly", def);
  const overwrites = def.private ? baseOverwrites(guild, me, roleIds, "private") : undefined;

  channel = await guild.channels.create({
    name: def.name,
    type: ChannelType.GuildCategory,
    permissionOverwrites: overwrites,
    reason: `Nexora setup${actorId ? ` • ${actorId}` : ""}`
  });

  result.channels.created.push(def.key);
  return { resource: channel, created: true };
}

function normalizedForumTags(def) {
  const moderated = new Set((def?.moderatedTags || []).map(String));
  return (def?.forumTags || []).slice(0, 20).map(name => ({
    name: String(name),
    moderated: moderated.has(String(name))
  }));
}

async function ensureChannel(guild, def, cfg, parents, actorId, result) {
  const configuredId = cfg.channels?.[def.key];
  let channel = configuredId ? await fetchGuildResource(guild, configuredId, guild.channels) : null;

  if (!channel) {
    const managedId = cfg.managedChannels?.[def.key]?.channelId;
    channel = managedId ? await fetchGuildResource(guild, managedId, guild.channels) : null;
  }

  if (channel && !acceptableChannelType(channel, def.type, def.fallbackType)) {
    channel = null;
  }

  const parent = def.parent ? parents[def.parent] : null;

  if (!channel) {
    // Primeiro tenta reaproveitar um recurso equivalente no pai esperado.
    // Se o dono já organizou o canal em outra categoria, também o aceitamos
    // em vez de criar uma cópia. Recursos reaproveitados nunca entram no CTRL Z.
    channel = findEquivalentChannel(guild, def, {
      parentId: parent?.id || null,
      allowAnyParent: true
    });
  }

  if (channel) {
    if (channel.type === ChannelType.GuildForum && Array.isArray(def.forumTags) && typeof channel.setAvailableTags === "function") {
      const current = Array.isArray(channel.availableTags) ? channel.availableTags : [];
      const desired = normalizedForumTags(def);
      const desiredByName = new Map(desired.map(tag => [String(tag.name), tag]));
      const existingNames = new Set(current.map(tag => String(tag.name)));
      const merged = [
        ...current.map(tag => ({
          name: tag.name,
          moderated: desiredByName.has(String(tag.name))
            ? desiredByName.get(String(tag.name)).moderated
            : Boolean(tag.moderated),
          ...(tag.emoji ? { emoji: tag.emoji } : {})
        })),
        ...desired.filter(tag => !existingNames.has(String(tag.name)))
      ].slice(0, 20);
      const changed = merged.length !== current.length || merged.some((tag, index) =>
        Boolean(tag.moderated) !== Boolean(current[index]?.moderated)
      );
      if (changed) {
        await channel.setAvailableTags(merged, "Nexora • reparar tags do fórum").catch(() => null);
      }
    }
    result.channels.reused.push(def.key);
    return { resource: channel, created: false };
  }

  const me = guild.members.me || await guild.members.fetchMe();
  const roleIds = roleIdsForPolicy(cfg, guild, def.policy, def);
  const options = {
    name: def.name,
    type: def.type,
    parent: parent?.id || undefined,
    permissionOverwrites: baseOverwrites(guild, me, roleIds, def.policy),
    reason: `Nexora setup${actorId ? ` • ${actorId}` : ""}`
  };

  if (def.topic && [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum].includes(def.type)) {
    options.topic = def.topic;
  }

  if (def.type === ChannelType.GuildForum && Array.isArray(def.forumTags)) {
    options.availableTags = normalizedForumTags(def);
  }

  try {
    channel = await guild.channels.create(options);
  } catch (error) {
    if (!def.fallbackType) throw error;
    const fallback = { ...options, type: def.fallbackType };
    delete fallback.availableTags;
    channel = await guild.channels.create(fallback);
  }

  result.channels.created.push(def.key);
  return { resource: channel, created: true };
}

function buildManagedEntry(resource, actorId, module = null) {
  return {
    channelId: resource.id,
    name: resource.name,
    createdBy: actorId || null,
    createdByNexora: true,
    module,
    createdAt: Date.now()
  };
}

function buildManagedRoleEntry(resource, actorId, module = null) {
  return {
    roleId: resource.id,
    name: resource.name,
    createdBy: actorId || null,
    createdByNexora: true,
    module,
    createdAt: Date.now()
  };
}

function definitionsForScope(cfg, scope = "core", moduleKey = null) {
  return {
    roles: ROLE_DEFINITIONS.filter(def => matchesScope(cfg, def, scope, moduleKey)),
    categories: CATEGORY_DEFINITIONS.filter(def => matchesScope(cfg, def, scope, moduleKey)),
    channels: CHANNEL_DEFINITIONS.filter(def => matchesScope(cfg, def, scope, moduleKey))
  };
}

async function getInstallStatus(guild, { scope = "core", moduleKey = null } = {}) {
  const cfg = getGuildConfig(guild.id);
  const defs = definitionsForScope(cfg, scope, moduleKey);
  const roles = { total: 0, ready: 0, missing: [] };
  const channels = { total: 0, ready: 0, missing: [] };

  for (const def of defs.roles) {
    roles.total += 1;
    let role = await fetchGuildResource(guild, cfg.roles?.[def.key], guild.roles);
    if (!role) role = findEquivalentRole(guild, def);
    if (role) roles.ready += 1;
    else roles.missing.push(def.key);
  }

  for (const def of [...defs.categories, ...defs.channels]) {
    channels.total += 1;
    let channel = await fetchGuildResource(guild, cfg.channels?.[def.key], guild.channels);
    const expectedType = def.type === undefined ? ChannelType.GuildCategory : def.type;
    let valid = acceptableChannelType(channel, expectedType, def.fallbackType);
    if (!valid) {
      channel = findEquivalentChannel(guild, { ...def, type: expectedType });
      valid = Boolean(channel);
    }
    if (valid) channels.ready += 1;
    else channels.missing.push(def.key);
  }

  return {
    installed: Boolean(cfg.installation?.completedAt),
    schemaVersion: Number(cfg.installation?.schemaVersion || 0),
    scope,
    moduleKey,
    roles,
    channels,
    healthy: roles.missing.length === 0 && channels.missing.length === 0
  };
}

function assertInstallerPermissions(guild, me) {
  const needed = [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles];
  if (!me.permissions.has(needed)) {
    throw new Error("O bot precisa de **Gerenciar Canais** e **Gerenciar Cargos** para configurar a estrutura.");
  }
}

async function installResources(guild, { actorId = null, scope = "core", moduleKey = null } = {}) {
  if (!guild?.id) throw new Error("Servidor inválido.");

  const me = guild.members.me || await guild.members.fetchMe();
  assertInstallerPermissions(guild, me);

  const operationId = crypto.randomUUID();
  let cfg = getGuildConfig(guild.id);
  const defs = definitionsForScope(cfg, scope, moduleKey);
  const result = {
    operationId,
    scope,
    moduleKey,
    roles: { created: [], reused: [] },
    channels: { created: [], reused: [] },
    errors: []
  };

  const rolePatch = {};
  const managedRoles = {};

  for (const def of defs.roles) {
    try {
      const ensured = await ensureRole(guild, def, cfg, actorId, result);
      const role = ensured.resource;
      rolePatch[def.key] = role.id;
      cfg = { ...cfg, roles: { ...(cfg.roles || {}), [def.key]: role.id } };

      if (ensured.created) {
        const module = resourceModule(def, moduleKey);
        const managed = buildManagedRoleEntry(role, actorId, module);
        managedRoles[def.key] = managed;
        cfg = { ...cfg, managedRoles: { ...(cfg.managedRoles || {}), [def.key]: managed } };
        supportDb.trackManagedResource({
          guildId: guild.id,
          resourceId: role.id,
          resourceType: "role",
          resourceKey: def.key,
          module,
          operationId,
          actorId,
          createdAt: role.createdTimestamp || managed.createdAt,
          createdByNexora: true
        });
      }
    } catch (error) {
      result.errors.push(`cargo:${def.key}:${error.message}`);
    }
  }

  if (Object.keys(rolePatch).length || Object.keys(managedRoles).length) {
    const patch = { roles: rolePatch };
    if (Object.keys(managedRoles).length) patch.managedRoles = managedRoles;
    if (rolePatch.member) {
      patch.autoRole = {
        enabled: cfg.autoRole?.enabled !== false,
        roleId: rolePatch.member
      };
    }
    updateGuildConfig(guild.id, patch);
    cfg = getGuildConfig(guild.id);
  }

  const channelPatch = {};
  const managedChannels = {};
  const parents = {};

  for (const def of defs.categories) {
    try {
      const ensured = await ensureCategory(guild, def, cfg, actorId, result);
      const category = ensured.resource;
      parents[def.key] = category;
      channelPatch[def.key] = category.id;
      cfg = { ...cfg, channels: { ...(cfg.channels || {}), [def.key]: category.id } };

      if (ensured.created) {
        const module = resourceModule(def, moduleKey);
        const managed = buildManagedEntry(category, actorId, module);
        managedChannels[def.key] = managed;
        cfg = { ...cfg, managedChannels: { ...(cfg.managedChannels || {}), [def.key]: managed } };
        supportDb.trackManagedResource({
          guildId: guild.id,
          resourceId: category.id,
          resourceType: "category",
          resourceKey: def.key,
          module,
          operationId,
          actorId,
          createdAt: category.createdTimestamp || managed.createdAt,
          createdByNexora: true
        });
      }
    } catch (error) {
      result.errors.push(`categoria:${def.key}:${error.message}`);
    }
  }

  // Pais já configurados podem não fazer parte do escopo atual. Busca esses
  // vínculos antes de criar os canais para nunca jogar recursos na raiz por engano.
  for (const def of defs.channels) {
    if (!def.parent || parents[def.parent]) continue;
    const parentId = cfg.channels?.[def.parent];
    const parent = parentId ? await fetchGuildResource(guild, parentId, guild.channels) : null;
    if (parent?.type === ChannelType.GuildCategory) parents[def.parent] = parent;
  }

  for (const def of defs.channels) {
    try {
      const channel = (await ensureChannel(guild, def, cfg, parents, actorId, result));
      channelPatch[def.key] = channel.resource.id;
      cfg = { ...cfg, channels: { ...(cfg.channels || {}), [def.key]: channel.resource.id } };

      if (channel.created) {
        const module = resourceModule(def, moduleKey);
        const managed = buildManagedEntry(channel.resource, actorId, module);
        managedChannels[def.key] = managed;
        cfg = { ...cfg, managedChannels: { ...(cfg.managedChannels || {}), [def.key]: managed } };
        supportDb.trackManagedResource({
          guildId: guild.id,
          resourceId: channel.resource.id,
          resourceType: "channel",
          resourceKey: def.key,
          module,
          operationId,
          actorId,
          createdAt: channel.resource.createdTimestamp || managed.createdAt,
          createdByNexora: true
        });
      }
    } catch (error) {
      result.errors.push(`canal:${def.key}:${error.message}`);
    }
  }

  // Todos os sistemas de auditoria usam um único canal privado.
  // Os aliases mantêm compatibilidade com módulos antigos sem criar dezenas de canais.
  const unifiedLogId = channelPatch.nexora_logs || cfg.channels?.nexora_logs || cfg.channels?.logs || null;
  if (unifiedLogId) cfg = applyUnifiedLogAliases(channelPatch, cfg, unifiedLogId);

  const attemptedAt = Date.now();
  const patch = {
    channels: channelPatch,
    installation: {
      schemaVersion: INSTALL_SCHEMA_VERSION,
      lastRepairAt: attemptedAt,
      lastActorId: actorId,
      lastErrors: result.errors.slice(0, 20)
    }
  };
  if (Object.keys(managedChannels).length) patch.managedChannels = managedChannels;
  updateGuildConfig(guild.id, patch);

  const coreStatus = await getInstallStatus(guild, { scope: "core" });
  const existing = getGuildConfig(guild.id);
  const completedAt = coreStatus.healthy
    ? Number(existing.installation?.completedAt || attemptedAt)
    : null;

  updateGuildConfig(guild.id, {
    product: { setupCompleted: coreStatus.healthy },
    installation: {
      schemaVersion: INSTALL_SCHEMA_VERSION,
      completedAt,
      lastRepairAt: attemptedAt,
      lastActorId: actorId,
      lastErrors: result.errors.slice(0, 20)
    }
  });

  cfg = getGuildConfig(guild.id);
  supportDb.syncFromCustomization(guild.id, cfg, coreStatus.healthy);

  result.status = await getInstallStatus(guild, { scope, moduleKey });
  result.coreStatus = coreStatus;
  return result;
}

async function installServer(guild, { actorId = null } = {}) {
  // Instalação inicial é intencionalmente mínima: somente a Central Nexora,
  // cargos administrativos básicos e autorole. Nenhum sistema RP nasce aqui.
  return installResources(guild, { actorId, scope: "core" });
}

async function repairServer(guild, { actorId = null } = {}) {
  // Repara o núcleo + SOMENTE módulos explicitamente ativos no servidor.
  return installResources(guild, { actorId, scope: "enabled" });
}

async function installModule(guild, moduleKey, { actorId = null } = {}) {
  if (!moduleKey) throw new Error("Módulo inválido.");
  return installResources(guild, { actorId, scope: "module", moduleKey: String(moduleKey) });
}

function definitionForManagedRow(row) {
  const key = String(row?.resource_key || '');
  if (row?.resource_type === 'role') return ROLE_DEFINITIONS.find(def => def.key === key) || null;
  if (row?.resource_type === 'category') return CATEGORY_DEFINITIONS.find(def => def.key === key) || null;
  return CHANNEL_DEFINITIONS.find(def => def.key === key) || null;
}

function resourceNeededByAnotherModule(row, cfg, disabledModuleKey) {
  const def = definitionForManagedRow(row);
  if (!def) return false;
  return definitionModules(def).some(key =>
    key !== String(disabledModuleKey) &&
    cfg.modules?.[key] === true &&
    cfg.moduleOptIn?.[key] === true
  );
}

async function uninstallModuleResources(guild, moduleKey, { actorId = null } = {}) {
  if (!guild?.id || !moduleKey) throw new Error('Servidor/módulo inválido.');
  await discoverLegacyManagedResources(guild);
  const key = String(moduleKey);
  const cfgBefore = getGuildConfig(guild.id);
  const rows = supportDb.listManagedResources(guild.id)
    .filter(row => splitModuleKeys(row.module).includes(key))
    .sort((a, b) => {
      const order = { channel: 0, category: 1, role: 2 };
      return (order[a.resource_type] ?? 9) - (order[b.resource_type] ?? 9);
    });

  const result = { moduleKey:key, deleted:[], preserved:[], missing:[], skipped:[], errors:[] };
  const channelPatch = {};
  const rolePatch = {};
  const managedChannelPatch = {};
  const managedRolePatch = {};

  for (const row of rows) {
    const resourceKey = String(row.resource_key || 'unknown');
    if (resourceNeededByAnotherModule(row, cfgBefore, key)) {
      result.preserved.push(resourceKey);
      continue;
    }
    try {
      if (row.resource_type === 'role') {
        const role = await fetchGuildResource(guild, row.resource_id, guild.roles);
        if (!role) result.missing.push(resourceKey);
        else if (role.managed || !role.editable) { result.skipped.push(`${resourceKey}: cargo não editável`); continue; }
        else { await role.delete(`Nexora • módulo ${key} desativado${actorId ? ` • ${actorId}` : ''}`); result.deleted.push(resourceKey); }
        supportDb.removeManagedResource(guild.id, row.resource_id);
        if (String(cfgBefore.roles?.[resourceKey] || '') === String(row.resource_id)) rolePatch[resourceKey] = '';
        if (String(cfgBefore.managedRoles?.[resourceKey]?.roleId || '') === String(row.resource_id)) managedRolePatch[resourceKey] = null;
        continue;
      }

      const channel = await fetchGuildResource(guild, row.resource_id, guild.channels);
      if (!channel) result.missing.push(resourceKey);
      else if (!channel.deletable) { result.skipped.push(`${resourceKey}: canal não deletável`); continue; }
      else { await channel.delete(`Nexora • módulo ${key} desativado${actorId ? ` • ${actorId}` : ''}`); result.deleted.push(resourceKey); }
      supportDb.removeManagedResource(guild.id, row.resource_id);
      if (String(cfgBefore.channels?.[resourceKey] || '') === String(row.resource_id)) channelPatch[resourceKey] = '';
      if (String(cfgBefore.managedChannels?.[resourceKey]?.channelId || '') === String(row.resource_id)) managedChannelPatch[resourceKey] = null;
    } catch (error) {
      result.errors.push(`${resourceKey}: ${error.message}`);
    }
  }

  const patch = {};
  if (Object.keys(channelPatch).length) patch.channels = channelPatch;
  if (Object.keys(rolePatch).length) patch.roles = rolePatch;
  if (Object.keys(managedChannelPatch).length) patch.managedChannels = managedChannelPatch;
  if (Object.keys(managedRolePatch).length) patch.managedRoles = managedRolePatch;
  if (rolePatch.vip !== undefined) patch.vip = { ...(cfgBefore.vip || {}), roleId: '' };
  if (Object.keys(patch).length) updateGuildConfig(guild.id, patch);

  const finalCfg = getGuildConfig(guild.id);
  const coreStatus = await getInstallStatus(guild, { scope:'core' }).catch(() => ({ healthy:false }));
  supportDb.syncFromCustomization(guild.id, finalCfg, Boolean(coreStatus.healthy));
  supportDb.addLog(guild.id, actorId, 'module.uninstall', `module=${key}; deleted=${result.deleted.length}; preserved=${result.preserved.length}; skipped=${result.skipped.length}; errors=${result.errors.length}`);
  return result;
}


async function installRoleResource(guild, resourceKey, { actorId = null } = {}) {
  const key = String(resourceKey || "").trim();
  const def = ROLE_DEFINITIONS.find(item => item.key === key) || null;
  if (!def) throw new Error("Cargo/recurso desconhecido.");

  const me = guild.members.me || await guild.members.fetchMe();
  if (!me?.permissions?.has?.(PermissionFlagsBits.ManageRoles)) {
    throw new Error("O Nexora precisa da permissão **Gerenciar Cargos**.");
  }

  let cfg = getGuildConfig(guild.id);
  const result = { roles: { created: [], reused: [] }, errors: [] };
  const ensured = await ensureRole(guild, def, cfg, actorId, result);
  const rolePatch = { [key]: ensured.resource.id };
  const managedRoles = {};

  if (ensured.created) {
    const module = resourceModule(def);
    const managed = buildManagedRoleEntry(ensured.resource, actorId, module);
    managedRoles[key] = managed;
    supportDb.trackManagedResource({
      guildId: guild.id,
      resourceId: ensured.resource.id,
      resourceType: "role",
      resourceKey: key,
      module,
      actorId,
      createdAt: ensured.resource.createdTimestamp || managed.createdAt,
      createdByNexora: true
    });
  }

  const patch = { roles: rolePatch };
  if (Object.keys(managedRoles).length) patch.managedRoles = managedRoles;
  if (key === "member") {
    patch.autoRole = {
      enabled: cfg.autoRole?.enabled !== false,
      roleId: ensured.resource.id
    };
  }
  if (key === "vip") {
    patch.vip = {
      ...(cfg.vip || {}),
      roleId: ensured.resource.id
    };
  }
  updateGuildConfig(guild.id, patch);

  const finalCfg = getGuildConfig(guild.id);
  const coreStatus = await getInstallStatus(guild, { scope: "core" });
  supportDb.syncFromCustomization(guild.id, finalCfg, coreStatus.healthy);
  supportDb.addLog(guild.id, actorId, "role.ensure", `key=${key}; id=${ensured.resource.id}; created=${ensured.created ? 1 : 0}`);

  return {
    key,
    roleId: ensured.resource.id,
    roleName: ensured.resource.name,
    created: ensured.created,
    reused: !ensured.created
  };
}

async function installChannelResource(guild, resourceKey, { actorId = null } = {}) {
  const key = String(resourceKey || "").trim();
  const categoryDef = CATEGORY_DEFINITIONS.find(def => def.key === key) || null;
  const channelDef = CHANNEL_DEFINITIONS.find(def => def.key === key) || null;
  const def = categoryDef || channelDef;
  if (!def) throw new Error("Canal/recurso desconhecido.");

  let cfg = getGuildConfig(guild.id);
  const result = { channels: { created: [], reused: [] }, errors: [] };
  const channelPatch = {};
  const managedChannels = {};
  const parents = {};

  if (channelDef?.parent) {
    const parentDef = CATEGORY_DEFINITIONS.find(item => item.key === channelDef.parent);
    if (parentDef) {
      const ensuredParent = await ensureCategory(guild, parentDef, cfg, actorId, result);
      parents[parentDef.key] = ensuredParent.resource;
      channelPatch[parentDef.key] = ensuredParent.resource.id;
      if (ensuredParent.created) {
        managedChannels[parentDef.key] = buildManagedEntry(ensuredParent.resource, actorId, resourceModule(parentDef));
      }
      cfg = { ...cfg, channels: { ...(cfg.channels || {}), [parentDef.key]: ensuredParent.resource.id } };
    }
  }

  const ensured = categoryDef
    ? await ensureCategory(guild, categoryDef, cfg, actorId, result)
    : await ensureChannel(guild, channelDef, cfg, parents, actorId, result);

  channelPatch[key] = ensured.resource.id;
  if (key === "nexora_logs") cfg = applyUnifiedLogAliases(channelPatch, cfg, ensured.resource.id);
  if (ensured.created) {
    managedChannels[key] = buildManagedEntry(ensured.resource, actorId, resourceModule(def));
  }

  const patch = { channels: channelPatch };
  if (Object.keys(managedChannels).length) patch.managedChannels = managedChannels;
  updateGuildConfig(guild.id, patch);

  const finalCfg = getGuildConfig(guild.id);
  const coreStatus = await getInstallStatus(guild, { scope: "core" });
  supportDb.syncFromCustomization(guild.id, finalCfg, coreStatus.healthy);
  supportDb.addLog(guild.id, actorId, "channel.ensure", `key=${key}; id=${ensured.resource.id}; created=${ensured.created ? 1 : 0}`);

  return {
    key,
    channelId: ensured.resource.id,
    channelName: ensured.resource.name,
    created: ensured.created,
    reused: !ensured.created,
    parentCreated: result.channels.created.filter(item => item !== key),
    parentReused: result.channels.reused.filter(item => item !== key)
  };
}

function definitionByKey(key, type = null) {
  if (type === "role") return ROLE_DEFINITIONS.find(def => def.key === key) || null;
  if (type === "category") return CATEGORY_DEFINITIONS.find(def => def.key === key) || null;
  if (type === "channel") return CHANNEL_DEFINITIONS.find(def => def.key === key) || null;
  return ROLE_DEFINITIONS.find(def => def.key === key)
    || CATEGORY_DEFINITIONS.find(def => def.key === key)
    || CHANNEL_DEFINITIONS.find(def => def.key === key)
    || null;
}

async function discoverLegacyManagedResources(guild) {
  const cfg = getGuildConfig(guild.id);
  const toleranceMs = 15 * 60 * 1000;
  let discovered = 0;

  for (const [key, entry] of Object.entries(cfg.managedChannels || {})) {
    if (!entry?.channelId || !entry?.createdAt) continue;
    const resource = await fetchGuildResource(guild, entry.channelId, guild.channels);
    if (!resource) continue;
    const def = definitionByKey(key, resource.type === ChannelType.GuildCategory ? "category" : "channel");
    if (!def) continue;
    const actualCreated = Number(resource.createdTimestamp || 0);
    const trackedAt = Number(entry.createdAt || 0);
    if (!actualCreated || Math.abs(trackedAt - actualCreated) > toleranceMs) continue;
    if (entry.name && String(entry.name) !== String(resource.name)) continue;

    const module = entry.module || resourceModule(def);
    if (supportDb.trackManagedResource({
      guildId: guild.id,
      resourceId: resource.id,
      resourceType: resource.type === ChannelType.GuildCategory ? "category" : "channel",
      resourceKey: key,
      module,
      actorId: entry.createdBy || null,
      createdAt: actualCreated,
      createdByNexora: true
    })) discovered += 1;
  }

  for (const [key, entry] of Object.entries(cfg.managedRoles || {})) {
    if (!entry?.roleId || !entry?.createdAt) continue;
    const resource = await fetchGuildResource(guild, entry.roleId, guild.roles);
    if (!resource || resource.managed) continue;
    const def = definitionByKey(key, "role");
    if (!def) continue;
    const actualCreated = Number(resource.createdTimestamp || 0);
    const trackedAt = Number(entry.createdAt || 0);
    if (!actualCreated || Math.abs(trackedAt - actualCreated) > toleranceMs) continue;
    if (entry.name && String(entry.name) !== String(resource.name)) continue;

    const module = entry.module || resourceModule(def);
    if (supportDb.trackManagedResource({
      guildId: guild.id,
      resourceId: resource.id,
      resourceType: "role",
      resourceKey: key,
      module,
      actorId: entry.createdBy || null,
      createdAt: actualCreated,
      createdByNexora: true
    })) discovered += 1;
  }

  return discovered;
}

function installerModuleKeys() {
  const keys = new Set();
  for (const def of [...ROLE_DEFINITIONS, ...CATEGORY_DEFINITIONS, ...CHANNEL_DEFINITIONS]) {
    for (const key of definitionModules(def)) keys.add(key);
  }
  return [...keys];
}

function splitModuleKeys(value) {
  return String(value || "")
    .split(",")
    .map(key => key.trim())
    .filter(key => key && key !== "core");
}

function moduleKeysFromRows(rows = []) {
  const keys = new Set();
  for (const row of rows) {
    for (const key of splitModuleKeys(row?.module)) keys.add(key);
  }
  return [...keys];
}

async function getUndoPreview(guild) {
  if (!guild?.id) return null;

  const action = supportDb.getLatestUndoAction(guild.id);
  if (action) {
    const rows = action.operation_id
      ? supportDb.listManagedResourcesByOperation(guild.id, action.operation_id)
      : [];
    return {
      actionId: action.id,
      operationId: action.operation_id || null,
      label: action.label || "Última ação do Nexora",
      actionType: action.action_type || "unknown",
      actorId: action.actor_id || null,
      createdAt: Number(action.created_at || Date.now()),
      payload: action.payload || {},
      rows,
      modules: moduleKeysFromRows(rows),
      legacy: false
    };
  }

  // Compatibilidade com instalações feitas antes da versão com CTRL Z.
  // Primeiro importa com segurança os recursos que já estavam marcados em
  // managedChannels/managedRoles, mesmo que a tabela nova ainda esteja vazia.
  await discoverLegacyManagedResources(guild);

  // Agrupa apenas o lote mais recente de recursos rastreados, pelo mesmo autor,
  // em uma janela curta. Isso evita que o botão apague toda a estrutura antiga.
  const tracked = supportDb.listManagedResources(guild.id)
    .filter(row => !row.operation_id);
  if (!tracked.length) return null;

  const newest = tracked.reduce((best, row) =>
    Number(row.created_at || 0) > Number(best?.created_at || 0) ? row : best, null);
  if (!newest) return null;

  const latestAt = Number(newest.created_at || 0);
  const actorId = newest.actor_id ? String(newest.actor_id) : null;
  const windowMs = 5 * 60 * 1000;
  const rows = tracked.filter(row => {
    const sameActor = actorId
      ? String(row.actor_id || "") === actorId
      : !row.actor_id;
    const createdAt = Number(row.created_at || 0);
    return sameActor && createdAt >= latestAt - windowMs && createdAt <= latestAt + 5_000;
  });

  if (!rows.length) return null;
  return {
    actionId: null,
    operationId: null,
    label: "Última criação automática detectada (versão anterior)",
    actionType: "legacy.detected",
    actorId,
    createdAt: latestAt,
    payload: {},
    rows,
    modules: moduleKeysFromRows(rows),
    legacy: true
  };
}

async function undoLastAction(guild, { actorId = null } = {}) {
  if (!guild?.id) throw new Error("Servidor inválido.");

  const me = guild.members.me || await guild.members.fetchMe();
  assertInstallerPermissions(guild, me);

  const preview = await getUndoPreview(guild);
  if (!preview) {
    return {
      found: false,
      label: null,
      deleted: [],
      missing: [],
      skipped: [],
      errors: [],
      disabledModules: []
    };
  }

  const cfgBefore = getGuildConfig(guild.id);
  const rows = [...preview.rows].sort((a, b) => {
    const order = { channel: 0, category: 1, role: 2 };
    return (order[a.resource_type] ?? 9) - (order[b.resource_type] ?? 9)
      || Number(b.created_at || 0) - Number(a.created_at || 0);
  });

  const result = {
    found: true,
    label: preview.label,
    actionType: preview.actionType,
    legacy: preview.legacy,
    deleted: [],
    missing: [],
    skipped: [],
    errors: [],
    disabledModules: [],
    restoredModules: []
  };

  const channelPatch = {};
  const rolePatch = {};
  const managedChannelPatch = {};
  const managedRolePatch = {};
  const deletedIds = new Set();

  for (const row of rows) {
    const key = String(row.resource_key || "unknown");
    try {
      if (row.resource_type === "role") {
        const role = await fetchGuildResource(guild, row.resource_id, guild.roles);
        if (!role) {
          result.missing.push(key);
          supportDb.removeManagedResource(guild.id, row.resource_id);
          if (String(cfgBefore.roles?.[key] || "") === String(row.resource_id)) rolePatch[key] = "";
          if (String(cfgBefore.managedRoles?.[key]?.roleId || "") === String(row.resource_id)) managedRolePatch[key] = null;
          continue;
        }
        if (role.managed || !role.editable) {
          result.skipped.push(`${key}: cargo não editável`);
          continue;
        }
        await role.delete(`Nexora • CTRL Z${actorId ? ` • ${actorId}` : ""}`);
        deletedIds.add(String(row.resource_id));
        result.deleted.push(key);
        supportDb.removeManagedResource(guild.id, row.resource_id);
        if (String(cfgBefore.roles?.[key] || "") === String(row.resource_id)) rolePatch[key] = "";
        if (String(cfgBefore.managedRoles?.[key]?.roleId || "") === String(row.resource_id)) managedRolePatch[key] = null;
        continue;
      }

      const channel = await fetchGuildResource(guild, row.resource_id, guild.channels);
      if (!channel) {
        result.missing.push(key);
        supportDb.removeManagedResource(guild.id, row.resource_id);
        if (String(cfgBefore.channels?.[key] || "") === String(row.resource_id)) channelPatch[key] = "";
        if (String(cfgBefore.managedChannels?.[key]?.channelId || "") === String(row.resource_id)) managedChannelPatch[key] = null;
        continue;
      }
      if (!channel.deletable) {
        result.skipped.push(`${key}: canal não deletável`);
        continue;
      }
      await channel.delete(`Nexora • CTRL Z${actorId ? ` • ${actorId}` : ""}`);
      deletedIds.add(String(row.resource_id));
      result.deleted.push(key);
      supportDb.removeManagedResource(guild.id, row.resource_id);
      if (String(cfgBefore.channels?.[key] || "") === String(row.resource_id)) channelPatch[key] = "";
      if (String(cfgBefore.managedChannels?.[key]?.channelId || "") === String(row.resource_id)) managedChannelPatch[key] = null;
    } catch (error) {
      result.errors.push(`${key}: ${error.message}`);
    }
  }

  const modulePatch = {};
  const moduleOptInPatch = {};
  let modulesToDisable = [];

  if (preview.actionType === "rp.start.all") {
    // /start bot salva o estado exato de todos os módulos antes de ligar o RP.
    // O CTRL Z restaura esse snapshot em vez de simplesmente desligar tudo.
    const previousModules = preview.payload?.previousModules || {};
    const previousModuleOptIn = preview.payload?.previousModuleOptIn || {};
    const enabledModules = Array.isArray(preview.payload?.enabledModules)
      ? preview.payload.enabledModules
      : Object.keys(previousModules);

    for (const rawKey of enabledModules) {
      const key = String(rawKey || "").trim();
      if (!key) continue;
      modulePatch[key] = previousModules[key] === true;
      moduleOptInPatch[key] = previousModuleOptIn[key] === true;
      result.restoredModules.push(key);
      if (!(modulePatch[key] === true && moduleOptInPatch[key] === true)) {
        result.disabledModules.push(key);
      }
    }
  } else {
    if (preview.actionType === "module.enable") {
      const key = String(preview.payload?.moduleKey || "").trim();
      if (key) modulesToDisable = [key];
    } else if (preview.legacy) {
      // Na migração, se o último lote antigo criou canais RP, o CTRL Z também
      // desliga somente os módulos representados nesse mesmo lote.
      modulesToDisable = preview.modules;
    }

    for (const key of modulesToDisable) {
      modulePatch[key] = false;
      moduleOptInPatch[key] = false;
    }
    result.disabledModules = modulesToDisable;
    result.restoredModules = modulesToDisable;
  }

  const autoRoleDeleted = Boolean(
    cfgBefore.autoRole?.roleId && deletedIds.has(String(cfgBefore.autoRole.roleId))
  );
  const previousSetupPreset = preview.actionType === "rp.start.all"
    ? String(preview.payload?.previousSetupPreset || "custom")
    : null;

  updateGuildConfig(guild.id, {
    channels: channelPatch,
    roles: rolePatch,
    managedChannels: managedChannelPatch,
    managedRoles: managedRolePatch,
    ...(Object.keys(modulePatch).length ? { modules: modulePatch, moduleOptIn: moduleOptInPatch } : {}),
    ...(previousSetupPreset ? { product: { setupPreset: previousSetupPreset } } : {}),
    ...(autoRoleDeleted ? { autoRole: { enabled: false, roleId: "" } } : {})
  });

  const coreStatus = await getInstallStatus(guild, { scope: "core" });
  const afterDelete = getGuildConfig(guild.id);
  updateGuildConfig(guild.id, {
    product: { setupCompleted: coreStatus.healthy },
    installation: {
      schemaVersion: INSTALL_SCHEMA_VERSION,
      completedAt: coreStatus.healthy ? (afterDelete.installation?.completedAt || Date.now()) : null,
      lastRepairAt: Date.now(),
      lastActorId: actorId,
      lastErrors: result.errors.slice(0, 20)
    }
  });

  const finalCfg = getGuildConfig(guild.id);
  supportDb.syncFromCustomization(guild.id, finalCfg, coreStatus.healthy);

  // Se algo não pôde ser apagado, a ação continua disponível para uma nova tentativa.
  if (!preview.legacy && preview.actionId && result.skipped.length === 0 && result.errors.length === 0) {
    supportDb.markUndoActionUndone(guild.id, preview.actionId);
  }

  supportDb.addLog(
    guild.id,
    actorId,
    "undo.last_action",
    `label=${preview.label}; deleted=${result.deleted.length}; missing=${result.missing.length}; skipped=${result.skipped.length}; errors=${result.errors.length}; modules=${result.restoredModules.join(",")}`
  );

  return result;
}

async function rollbackInstallation(guild, { actorId = null, disableModules = true } = {}) {
  if (!guild?.id) throw new Error("Servidor inválido.");
  const me = guild.members.me || await guild.members.fetchMe();
  assertInstallerPermissions(guild, me);

  await discoverLegacyManagedResources(guild);
  const records = supportDb.listManagedResources(guild.id);
  const result = { deleted: [], missing: [], skipped: [], errors: [], totalTracked: records.length };
  const channelPatch = {};
  const rolePatch = {};
  const managedChannelPatch = {};
  const managedRolePatch = {};

  for (const row of records) {
    const key = String(row.resource_key);
    try {
      if (row.resource_type === "role") {
        const role = await fetchGuildResource(guild, row.resource_id, guild.roles);
        if (!role) {
          result.missing.push(key);
          supportDb.removeManagedResource(guild.id, row.resource_id);
          rolePatch[key] = "";
          managedRolePatch[key] = null;
          continue;
        }
        if (role.managed || !role.editable) {
          result.skipped.push(`${key}:cargo não editável`);
          continue;
        }
        await role.delete(`Nexora • reverter instalação${actorId ? ` • ${actorId}` : ""}`);
        result.deleted.push(key);
        rolePatch[key] = "";
        managedRolePatch[key] = null;
        supportDb.removeManagedResource(guild.id, row.resource_id);
        continue;
      }

      const channel = await fetchGuildResource(guild, row.resource_id, guild.channels);
      if (!channel) {
        result.missing.push(key);
        supportDb.removeManagedResource(guild.id, row.resource_id);
        channelPatch[key] = "";
        managedChannelPatch[key] = null;
        continue;
      }
      if (!channel.deletable) {
        result.skipped.push(`${key}:canal não deletável`);
        continue;
      }
      await channel.delete(`Nexora • reverter instalação${actorId ? ` • ${actorId}` : ""}`);
      result.deleted.push(key);
      channelPatch[key] = "";
      managedChannelPatch[key] = null;
      supportDb.removeManagedResource(guild.id, row.resource_id);
    } catch (error) {
      result.errors.push(`${key}:${error.message}`);
    }
  }

  const modulePatch = {};
  const moduleOptInPatch = {};
  if (disableModules) {
    for (const key of installerModuleKeys()) {
      modulePatch[key] = false;
      moduleOptInPatch[key] = false;
    }
  }

  updateGuildConfig(guild.id, {
    channels: channelPatch,
    roles: rolePatch,
    managedChannels: managedChannelPatch,
    managedRoles: managedRolePatch,
    ...(disableModules ? { modules: modulePatch, moduleOptIn: moduleOptInPatch } : {}),
    autoRole: { enabled: false, roleId: "" },
    product: { setupCompleted: false },
    installation: {
      schemaVersion: INSTALL_SCHEMA_VERSION,
      completedAt: null,
      lastRepairAt: Date.now(),
      lastActorId: actorId,
      lastErrors: result.errors.slice(0, 20)
    }
  });

  const cfg = getGuildConfig(guild.id);
  supportDb.syncFromCustomization(guild.id, cfg, false);
  supportDb.clearUndoHistory(guild.id);
  supportDb.addLog(guild.id, actorId, "rollback.installation", `deleted=${result.deleted.length}; missing=${result.missing.length}; skipped=${result.skipped.length}; errors=${result.errors.length}`);
  return result;
}

module.exports = {
  INSTALL_SCHEMA_VERSION,
  ROLE_DEFINITIONS,
  CATEGORY_DEFINITIONS,
  CHANNEL_DEFINITIONS,
  UNIFIED_LOG_CHANNEL_KEYS,
  getInstallStatus,
  installServer,
  repairServer,
  installModule,
  uninstallModuleResources,
  installChannelResource,
  installRoleResource,
  getUndoPreview,
  undoLastAction,
  rollbackInstallation,
  discoverLegacyManagedResources
};
