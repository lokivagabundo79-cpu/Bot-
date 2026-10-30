const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const PRODUCT = require("../../config/product");
const supportDb = require("./database");
const {
  getGuildConfig,
  updateGuildConfig,
  hexToInt
} = require("../../utils/guild-customization");

const HUB_ROLE_KEYS = Object.freeze(["admin", "staff", "member", "vip", "updates"]);
const HUB_REQUIRED_ROLE_KEYS = Object.freeze(["admin", "staff", "member", "updates"]);
const HUB_CHANNEL_KEYS = Object.freeze([
  "category_nexora",
  "nexora_news",
  "nexora_bugs",
  "nexora_questions",
  "nexora_ideas",
  "nexora_features",
  "nexora_resources",
  "nexora_logs"
]);

const FORUM_KIND_BY_KEY = Object.freeze({
  nexora_bugs: "bugs",
  nexora_questions: "questions",
  nexora_ideas: "ideas",
  nexora_features: "features"
});

function syncDatabase(guildId, initialized = null) {
  const cfg = getGuildConfig(guildId);
  return supportDb.syncFromCustomization(guildId, cfg, initialized);
}

function roleMention(guild, id) {
  return id && guild.roles.cache.has(String(id)) ? `<@&${id}>` : "Não configurado";
}

function channelMention(guild, id) {
  return id && guild.channels.cache.has(String(id)) ? `<#${id}>` : "Não configurado";
}

function getHubSnapshot(guild) {
  const cfg = getGuildConfig(guild.id);
  supportDb.syncFromCustomization(guild.id, cfg);
  const roles = Object.fromEntries(HUB_ROLE_KEYS.map(key => [key, cfg.roles?.[key] || null]));
  const channels = Object.fromEntries(HUB_CHANNEL_KEYS.map(key => [key, cfg.channels?.[key] || null]));

  const missingRoles = HUB_REQUIRED_ROLE_KEYS.filter(key => !roles[key] || !guild.roles.cache.has(String(roles[key])));
  const missingChannels = HUB_CHANNEL_KEYS.filter(key => !channels[key] || !guild.channels.cache.has(String(channels[key])));
  const autoRoleId = cfg.autoRole?.roleId || cfg.roles?.member || null;
  const autoRole = autoRoleId ? guild.roles.cache.get(String(autoRoleId)) : null;
  const me = guild.members.me;

  return {
    cfg,
    roles,
    channels,
    missingRoles,
    missingChannels,
    autoRoleId,
    autoRole,
    autoRoleEnabled: cfg.autoRole?.enabled !== false,
    permissions: {
      manageRoles: Boolean(me?.permissions?.has(PermissionFlagsBits.ManageRoles)),
      manageChannels: Boolean(me?.permissions?.has(PermissionFlagsBits.ManageChannels)),
      manageGuild: Boolean(me?.permissions?.has(PermissionFlagsBits.ManageGuild)),
      viewChannel: Boolean(me?.permissions?.has(PermissionFlagsBits.ViewChannel)),
      sendMessages: Boolean(me?.permissions?.has(PermissionFlagsBits.SendMessages)),
      embedLinks: Boolean(me?.permissions?.has(PermissionFlagsBits.EmbedLinks))
    },
    healthy: missingRoles.length === 0 && missingChannels.length === 0 && Boolean(autoRole)
  };
}

function buildHubStatusEmbed(guild) {
  const snap = getHubSnapshot(guild);
  const cfg = snap.cfg;

  return new EmbedBuilder()
    .setColor(hexToInt(snap.healthy ? cfg.theme?.success : cfg.theme?.primary, snap.healthy ? 0x57F287 : 0x5865F2))
    .setTitle("🤖 NEXORA • Central do Servidor")
    .setDescription(snap.healthy
      ? "🟢 **Base Nexora pronta.** Nenhum sistema de RP é criado por esta tela sem você ativar um módulo."
      : "🟡 **Base Nexora incompleta.** Use **Instalar só Nexora**. Para módulos já ativos, use **Reparar só ativos**.")
    .addFields(
      {
        name: "👤 Cargo automático",
        value: `${snap.autoRoleEnabled ? "🟢 Ativado" : "⚫ Desativado"}\n${roleMention(guild, snap.autoRoleId)}`,
        inline: true
      },
      {
        name: "🛡️ Equipe",
        value: `Admin: ${roleMention(guild, snap.roles.admin)}\nStaff: ${roleMention(guild, snap.roles.staff)}\nVIP: ${roleMention(guild, snap.roles.vip)}`,
        inline: true
      },
      {
        name: "📂 Estrutura Nexora",
        value: `Categoria: ${channelMention(guild, snap.channels.category_nexora)}\nLogs: ${channelMention(guild, snap.channels.nexora_logs)}`,
        inline: true
      },
      {
        name: "🐛 Bugs & dúvidas",
        value: `${channelMention(guild, snap.channels.nexora_bugs)}\n${channelMention(guild, snap.channels.nexora_questions)}`,
        inline: true
      },
      {
        name: "💡 Ideias & sistemas",
        value: `${channelMention(guild, snap.channels.nexora_ideas)}\n${channelMention(guild, snap.channels.nexora_features)}`,
        inline: true
      },
      {
        name: "📢 Novidades",
        value: `${channelMention(guild, snap.channels.nexora_news)}\n${channelMention(guild, snap.channels.nexora_resources)}`,
        inline: true
      },
      {
        name: "🧭 O que cada ação faz",
        value: [
          "**Instalar só Nexora:** cria apenas a base de suporte do Nexora.",
          "**Reparar só ativos:** recria somente o que estiver faltando nos módulos que você já ativou.",
          "**Sistemas:** é onde você escolhe o que realmente será ativado.",
          "**CTRL Z:** desfaz somente a última criação automática."
        ].join("\n")
      }
    )
    .setFooter({ text: "NEXORA • Sistema de gerenciamento" })
    .setTimestamp();
}

function buildDiagnosticEmbed(guild) {
  const snap = getHubSnapshot(guild);
  const cfg = snap.cfg;
  const dbHealth = supportDb.getHealth();
  const checks = [
    ["Banco de dados", dbHealth.ok],
    ["Gerenciar cargos", snap.permissions.manageRoles],
    ["Gerenciar canais", snap.permissions.manageChannels],
    ["Gerenciar servidor", snap.permissions.manageGuild],
    ["Ver canais", snap.permissions.viewChannel],
    ["Enviar mensagens", snap.permissions.sendMessages],
    ["Embeds", snap.permissions.embedLinks],
    ["Cargo automático", Boolean(snap.autoRole)],
    ["Cargos Nexora", snap.missingRoles.length === 0],
    ["Canais Nexora", snap.missingChannels.length === 0]
  ];

  const score = checks.filter(([, ok]) => ok).length;
  const lines = checks.map(([label, ok]) => `${ok ? "🟢" : "🔴"} ${label}`).join("\n");

  return new EmbedBuilder()
    .setColor(hexToInt(score === checks.length ? cfg.theme?.success : cfg.theme?.warning, score === checks.length ? 0x57F287 : 0xFEE75C))
    .setTitle("📊 NEXORA • Diagnóstico")
    .setDescription(lines)
    .addFields({
      name: "Resultado",
      value: `**${score}/${checks.length}** verificações aprovadas.${snap.missingRoles.length ? `\nCargos ausentes: \`${snap.missingRoles.join("`, `")}\`` : ""}${snap.missingChannels.length ? `\nCanais ausentes: \`${snap.missingChannels.join("`, `")}\`` : ""}`
    })
    .setFooter({ text: "NEXORA • Sistema de gerenciamento" })
    .setTimestamp();
}

async function sendHubLog(guild, { title, description = "", actorId = null, color = null } = {}) {
  if (!guild?.id) return false;
  const cfg = getGuildConfig(guild.id);
  const channelId = cfg.channels?.nexora_logs;
  const channel = channelId ? guild.channels.cache.get(String(channelId)) : null;

  supportDb.addLog(guild.id, actorId, title || "log", description);

  if (!channel?.isTextBased?.()) return false;

  const embed = new EmbedBuilder()
    .setColor(color || hexToInt(cfg.theme?.primary, 0x5865F2))
    .setTitle(title || "NEXORA • Log")
    .setDescription(description || "Sem detalhes adicionais.")
    .setFooter({ text: "NEXORA • Sistema de gerenciamento" })
    .setTimestamp();

  if (actorId) embed.addFields({ name: "Responsável", value: `<@${actorId}>`, inline: true });

  await channel.send({ embeds: [embed] }).catch(() => null);
  return true;
}

async function handleAutoRole(member) {
  if (!member?.guild || member.user?.bot) return false;

  const cfg = getGuildConfig(member.guild.id);
  if (cfg.autoRole?.enabled === false) return false;

  const roleId = cfg.autoRole?.roleId || cfg.roles?.member;
  if (!roleId) return false;

  const role = member.guild.roles.cache.get(String(roleId)) || await member.guild.roles.fetch(String(roleId)).catch(() => null);
  const me = member.guild.members.me || await member.guild.members.fetchMe().catch(() => null);

  if (!role) {
    await sendHubLog(member.guild, {
      title: "⚠️ Autorole não aplicado",
      description: `O cargo automático configurado (\`${roleId}\`) não existe mais. Use **/central → Instalação → Reparar só ativos**.`
    });
    return false;
  }

  if (!me?.permissions?.has(PermissionFlagsBits.ManageRoles)) {
    await sendHubLog(member.guild, {
      title: "⚠️ Autorole sem permissão",
      description: "O Nexora não possui **Gerenciar Cargos** e não conseguiu entregar o cargo automático."
    });
    return false;
  }

  if (!role.editable || me.roles.highest.comparePositionTo(role) <= 0) {
    await sendHubLog(member.guild, {
      title: "⚠️ Autorole bloqueado pela hierarquia",
      description: `O cargo ${role} está acima ou no mesmo nível do cargo mais alto do Nexora.`
    });
    return false;
  }

  if (member.roles.cache.has(role.id)) return true;

  await member.roles.add(role, "Nexora • cargo automático");
  await sendHubLog(member.guild, {
    title: "👤 Cargo automático entregue",
    description: `${member} recebeu ${role}.`,
    actorId: member.id,
    color: hexToInt(cfg.theme?.success, 0x57F287)
  });
  return true;
}

function forumGuide(kind) {
  if (kind === "bugs") {
    return {
      title: "🐛 Checklist do bug",
      description: [
        "Para facilitar a correção, envie o máximo de contexto possível:",
        "",
        "**Sistema afetado:**",
        "**O que aconteceu:**",
        "**O que deveria acontecer:**",
        "**Como reproduzir:**",
        "**Print/Vídeo:**",
        "**Informações adicionais:**"
      ].join("\n")
    };
  }

  if (kind === "questions") {
    return {
      title: "❓ Dúvida recebida",
      description: "Explique o que você tentou fazer, qual comando/sistema está usando e, se possível, envie uma imagem do que aparece."
    };
  }

  if (kind === "features") {
    return {
      title: "🚀 Pedido de novo sistema",
      description: "Explique **o que o sistema faria**, **como seria usado** e **por que seria útil**. A comunidade pode votar abaixo."
    };
  }

  return {
    title: "💡 Ideia enviada",
    description: "Explique sua melhoria de forma objetiva. A comunidade pode votar abaixo e a equipe poderá acompanhar o interesse."
  };
}

function voteComponents(threadId, counts) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`nexhub:vote:up:${threadId}`)
      .setLabel(`Gostei • ${counts.up}`)
      .setEmoji("👍")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`nexhub:vote:down:${threadId}`)
      .setLabel(`Não gostei • ${counts.down}`)
      .setEmoji("👎")
      .setStyle(ButtonStyle.Secondary)
  );
}

async function initializeForumThread(thread) {
  if (!thread?.guild?.id || !thread.parentId) return false;
  const cfg = getGuildConfig(thread.guild.id);
  const key = Object.keys(FORUM_KIND_BY_KEY).find(k => String(cfg.channels?.[k] || "") === String(thread.parentId));
  if (!key) return false;

  const kind = FORUM_KIND_BY_KEY[key];
  const guide = forumGuide(kind);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary, 0x5865F2))
    .setTitle(guide.title)
    .setDescription(guide.description)
    .setFooter({ text: "NEXORA • Central da comunidade" });

  const payload = { embeds: [embed] };
  if (kind === "ideas" || kind === "features") {
    payload.components = [voteComponents(thread.id, supportDb.getVoteCounts(thread.guild.id, thread.id))];
  }

  await thread.send(payload).catch(() => null);
  return true;
}

async function handleVoteButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("nexhub:vote:")) return false;
  if (!interaction.guildId || interaction.user?.bot) return true;

  const [, , direction, threadId] = id.split(":");
  if (!threadId || !["up", "down"].includes(direction)) {
    await interaction.reply({ content: "❌ Voto inválido.", flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }

  const vote = direction === "down" ? -1 : 1;
  const result = supportDb.toggleVote(interaction.guildId, threadId, interaction.user.id, vote);

  await interaction.deferUpdate().catch(() => null);
  await interaction.message?.edit({ components: [voteComponents(threadId, result.counts)] }).catch(() => null);
  await interaction.followUp({
    content: result.selected === 0 ? "↩️ Seu voto foi removido." : (result.selected === 1 ? "👍 Voto positivo registrado." : "👎 Voto negativo registrado."),
    flags: MessageFlags.Ephemeral
  }).catch(() => null);

  return true;
}

function setAutoRole(guildId, roleId, enabled = true) {
  const next = updateGuildConfig(guildId, {
    roles: roleId ? { member: String(roleId) } : {},
    autoRole: {
      enabled: Boolean(enabled),
      roleId: roleId ? String(roleId) : ""
    }
  });
  supportDb.syncFromCustomization(guildId, next);
  return next;
}

function toggleAutoRole(guildId) {
  const cfg = getGuildConfig(guildId);
  const next = updateGuildConfig(guildId, {
    autoRole: {
      enabled: cfg.autoRole?.enabled === false,
      roleId: cfg.autoRole?.roleId || cfg.roles?.member || ""
    }
  });
  supportDb.syncFromCustomization(guildId, next);
  return next;
}

module.exports = {
  HUB_ROLE_KEYS,
  HUB_CHANNEL_KEYS,
  syncDatabase,
  getHubSnapshot,
  buildHubStatusEmbed,
  buildDiagnosticEmbed,
  sendHubLog,
  handleAutoRole,
  initializeForumThread,
  handleVoteButton,
  setAutoRole,
  toggleAutoRole
};
