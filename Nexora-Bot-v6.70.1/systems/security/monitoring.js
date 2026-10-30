const {
  AuditLogEvent,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const securityDb = require("./database");
const { getGuildConfig, getRoleId, hexToInt, isModuleEnabled } = require("../../utils/guild-customization");
const { findEquivalentChannel } = require("../../utils/resource-resolver");

const CATEGORY_NAME = "🛡️・SEGURANÇA NEXORA";
const CHANNELS = Object.freeze({
  bans: { db: "bans_channel_id", panel: "bans_panel_message_id", name: "🚫・bans" },
  suspicious: { db: "suspicious_channel_id", panel: "suspicious_panel_message_id", name: "⚠️・acoes-estranhas" },
  watch: { db: "watch_channel_id", panel: "watch_panel_message_id", name: "👁️・fique-de-olho" },
  deleted: { db: "deleted_channel_id", panel: "deleted_panel_message_id", name: "🗑️・mensagens-apagadas" },
  nuke: { db: "nuke_channel_id", panel: "nuke_panel_message_id", name: "💣・tentativas-nuke" }
});

const runtime = {
  panelTimers: new Map(),
  recentlyBulkDeleted: new Map(),
  deleteAuditCache: new Map()
};

function clearPanelTimer(guildId) {
  const gid = String(guildId);
  const timer = runtime.panelTimers.get(gid);
  if (timer) clearTimeout(timer);
  runtime.panelTimers.delete(gid);
}

function truncate(value, max = 1000) {
  const text = String(value ?? "").trim();
  if (!text) return "—";
  return text.length > max ? `${text.slice(0, Math.max(0, max - 3))}...` : text;
}

function themeColor(guildId, kind = "primary") {
  const cfg = getGuildConfig(guildId);
  const fallback = kind === "error" ? 0xED4245 : kind === "warning" ? 0xFEE75C : kind === "success" ? 0x57F287 : 0x5865F2;
  return hexToInt(cfg?.theme?.[kind] || cfg?.theme?.primary || "#5865F2", fallback);
}

function riskLabel(score) {
  const value = Math.max(0, Math.min(100, Number(score) || 0));
  if (value >= 90) return "☠️ Crítico";
  if (value >= 75) return "🔴 Alto risco";
  if (value >= 50) return "🟠 Suspeito";
  if (value >= 25) return "🟡 Observação";
  return "🟢 Normal";
}

function severityPoints(severity) {
  return ({ info: 2, low: 5, medium: 12, high: 22, critical: 35 })[String(severity || "info")] || 5;
}

function panelData(guildId, key) {
  const metrics = securityDb.getMetrics(guildId);
  const watchCount = securityDb.countWatchlist(guildId, 25);
  const defs = {
    bans: {
      title: "🚫・BANS",
      description: "Registro automático de banimentos do servidor. O Nexora identifica o responsável pelos Audit Logs, guarda o motivo e acompanha sequências anormais de bans.",
      label: `🔨 Bans: ${metrics.bans || 0}`,
      color: "error"
    },
    suspicious: {
      title: "⚠️・AÇÕES ESTRANHAS",
      description: "Atividades administrativas fora do padrão aparecem aqui antes de virarem um ataque. Mudanças de permissões, canais, cargos, webhooks e outras ações sensíveis são avaliadas em tempo real.",
      label: `⚠️ Alertas: ${metrics.suspicious || 0}`,
      color: "warning"
    },
    watch: {
      title: "👁️・FIQUE DE OLHO",
      description: "Watchlist automática baseada em Risk Score. O risco diminui com o tempo sem novas ações suspeitas e aumenta conforme a gravidade dos eventos detectados.",
      label: `👁️ Monitorados: ${watchCount}`,
      color: "warning"
    },
    deleted: {
      title: "🗑️・MENSAGENS APAGADAS",
      description: "Mensagens apagadas são registradas quando o conteúdo ainda está disponível no cache do Discord. Exclusões em massa são agrupadas para evitar spam nos logs.",
      label: `🗑️ Apagadas: ${metrics.deleted_messages || 0}`,
      color: "primary"
    },
    nuke: {
      title: "💣・TENTATIVAS DE NUKE",
      description: "Canal crítico do Anti-Nuke. Ataques confirmados, limites atingidos e respostas automáticas são registrados aqui com autoria validada pelos Audit Logs.",
      label: `🛡️ Bloqueios: ${metrics.nuke_blocked || 0} • 💣 ${metrics.nuke_attempts || 0}`,
      color: "error"
    }
  };
  return defs[key];
}

function panelPayload(guildId, key) {
  const data = panelData(guildId, key);
  const embed = new EmbedBuilder()
    .setColor(themeColor(guildId, data.color))
    .setTitle(data.title)
    .setDescription(`${data.description}\n\n**Não use este canal para conversa.** Ele é mantido automaticamente pelo sistema de segurança do Nexora.`)
    .setFooter({ text: "Nexora Security • monitoramento persistente" })
    .setTimestamp();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`security_counter:${key}`).setLabel(truncate(data.label, 80)).setStyle(ButtonStyle.Secondary).setDisabled(true)
  );
  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

function configuredViewerRoleIds(guild) {
  const settings = securityDb.getSettings(guild.id);
  const ids = new Set([
    settings.security_role_id,
    getRoleId(guild.id, "staff", null),
    getRoleId(guild.id, "admin", null)
  ].filter(Boolean).map(String));
  return [...ids].filter(id => guild.roles.cache.has(id));
}

function monitoringOverwrites(guild) {
  const overwrites = [{
    id: guild.id,
    deny: [PermissionFlagsBits.ViewChannel]
  }];

  for (const roleId of configuredViewerRoleIds(guild)) {
    overwrites.push({
      id: roleId,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads]
    });
  }

  const me = guild.members.me;
  if (me) {
    overwrites.push({
      id: me.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.ManageMessages
      ]
    });
  }
  return overwrites;
}

async function repairMonitoringPermissions(target, guild) {
  if (!target?.permissionOverwrites?.edit) return;
  await target.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: false }, { reason: "Nexora Security: reparar privacidade" }).catch(() => null);
  for (const roleId of configuredViewerRoleIds(guild)) {
    const role = guild.roles.cache.get(roleId);
    if (!role) continue;
    await target.permissionOverwrites.edit(role, {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessages: false,
      SendMessagesInThreads: false,
      CreatePublicThreads: false,
      CreatePrivateThreads: false
    }, { reason: "Nexora Security: reparar acesso da Staff" }).catch(() => null);
  }
  const me = guild.members.me;
  if (me) {
    await target.permissionOverwrites.edit(me, {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessages: true,
      EmbedLinks: true,
      AttachFiles: true,
      ManageMessages: true
    }, { reason: "Nexora Security: reparar acesso do bot" }).catch(() => null);
  }
}

async function resolveChannel(guild, id) {
  if (!id) return null;
  const cached = guild.channels.cache.get(String(id));
  if (cached) return cached;
  return guild.channels.fetch(String(id)).catch(() => null);
}

async function ensurePanelMessage(guild, key, channel, config) {
  if (!channel?.isTextBased?.()) return null;
  const def = CHANNELS[key];
  let message = config?.[def.panel] ? await channel.messages.fetch(String(config[def.panel])).catch(() => null) : null;
  const payload = panelPayload(guild.id, key);
  if (message) {
    await message.edit(payload).catch(() => null);
    return message;
  }
  message = await channel.send(payload).catch(() => null);
  if (!message) return null;
  await message.pin("Nexora Security: painel fixo de monitoramento").catch(() => null);
  securityDb.upsertMonitoring(guild.id, { [def.panel]: message.id });
  return message;
}

async function ensureMonitoringInfrastructure(guild, options = {}) {
  if (!guild) return { ok: false, error: "guild_missing" };
  const settings = securityDb.getSettings(guild.id);
  if (!Number(settings.enabled) && !options.force) {
    return { ok: false, error: "security_disabled" };
  }
  const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
  if (!me?.permissions?.has(PermissionFlagsBits.ManageChannels)) {
    return { ok: false, error: "missing_manage_channels" };
  }

  let config = securityDb.getMonitoring(guild.id) || {};
  let category = await resolveChannel(guild, config.category_id);
  if (!category || category.type !== ChannelType.GuildCategory) {
    category = findEquivalentChannel(guild, {
      name: CATEGORY_NAME,
      aliases: ["Segurança Nexora", "Central de Segurança", "Segurança"],
      type: ChannelType.GuildCategory
    });
  }
  if (!category) {
    category = await guild.channels.create({
      name: CATEGORY_NAME,
      type: ChannelType.GuildCategory,
      permissionOverwrites: monitoringOverwrites(guild),
      reason: "Nexora Security: central de monitoramento"
    }).catch(() => null);
  }
  if (!category) return { ok: false, error: "category_create_failed" };
  if (options.repair) await repairMonitoringPermissions(category, guild);
  config = securityDb.upsertMonitoring(guild.id, { category_id: category.id });

  const resolved = {};
  for (const [key, def] of Object.entries(CHANNELS)) {
    let channel = await resolveChannel(guild, config?.[def.db]);
    if (!channel || channel.type !== ChannelType.GuildText) {
      channel = findEquivalentChannel(guild, { name: def.name, type: ChannelType.GuildText }, {
        parentId: category.id,
        allowAnyParent: false
      });
    }
    if (!channel) {
      channel = await guild.channels.create({
        name: def.name,
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites: monitoringOverwrites(guild),
        topic: "Canal automático da Central de Segurança Nexora. Não utilizar para conversa.",
        reason: "Nexora Security: canal de monitoramento"
      }).catch(() => null);
    } else if (channel.parentId !== category.id && options.repair) {
      await channel.setParent(category.id, { lockPermissions: false, reason: "Nexora Security: reparo da central" }).catch(() => null);
    }
    if (!channel) continue;
    if (options.repair) await repairMonitoringPermissions(channel, guild);
    resolved[key] = channel;
    config = securityDb.upsertMonitoring(guild.id, { [def.db]: channel.id });
  }

  config = securityDb.getMonitoring(guild.id) || config;
  for (const [key, channel] of Object.entries(resolved)) {
    await ensurePanelMessage(guild, key, channel, config).catch(() => null);
    config = securityDb.getMonitoring(guild.id) || config;
  }

  return { ok: Object.keys(resolved).length === Object.keys(CHANNELS).length, category, channels: resolved, config };
}

async function removeMonitoringInfrastructure(guild) {
  if (!guild) return { ok: false, error: "guild_missing", deletedChannels: 0, categoryDeleted: false, failures: [] };

  clearPanelTimer(guild.id);
  const config = securityDb.getMonitoring(guild.id) || {};
  const failures = [];
  const patch = {};
  let deletedChannels = 0;

  for (const def of Object.values(CHANNELS)) {
    const channelId = config?.[def.db];
    if (!channelId) {
      patch[def.db] = null;
      patch[def.panel] = null;
      continue;
    }

    const channel = await resolveChannel(guild, channelId);
    if (!channel) {
      patch[def.db] = null;
      patch[def.panel] = null;
      continue;
    }

    try {
      await channel.delete("Nexora Security: sistema de segurança desativado");
      deletedChannels += 1;
      patch[def.db] = null;
      patch[def.panel] = null;
    } catch (error) {
      failures.push({ type: "channel", id: String(channelId), error: String(error?.message || error) });
    }
  }

  let categoryDeleted = false;
  const categoryId = config.category_id;
  if (categoryId) {
    const category = await resolveChannel(guild, categoryId);
    if (!category) {
      patch.category_id = null;
    } else {
      try {
        await category.delete("Nexora Security: sistema de segurança desativado");
        categoryDeleted = true;
        patch.category_id = null;
      } catch (error) {
        failures.push({ type: "category", id: String(categoryId), error: String(error?.message || error) });
      }
    }
  } else {
    patch.category_id = null;
  }

  if (Object.keys(patch).length) securityDb.upsertMonitoring(guild.id, patch);
  const remaining = securityDb.getMonitoring(guild.id) || {};
  const hasRemaining = Boolean(remaining.category_id || Object.values(CHANNELS).some(def => remaining[def.db]));
  if (!hasRemaining) securityDb.clearMonitoring(guild.id);

  return {
    ok: failures.length === 0 && !hasRemaining,
    deletedChannels,
    categoryDeleted,
    failures,
    remaining: hasRemaining ? (securityDb.getMonitoring(guild.id) || {}) : null
  };
}

async function refreshMonitoringPanels(guild) {
  if (!guild || !Number(securityDb.getSettings(guild.id).enabled)) return false;
  const result = await ensureMonitoringInfrastructure(guild).catch(() => null);
  if (!result?.channels) return false;
  let config = securityDb.getMonitoring(guild.id) || {};
  for (const [key, channel] of Object.entries(result.channels)) {
    await ensurePanelMessage(guild, key, channel, config).catch(() => null);
    config = securityDb.getMonitoring(guild.id) || config;
  }
  return true;
}

function queuePanelRefresh(guild, delayMs = 2500) {
  if (!guild || !Number(securityDb.getSettings(guild.id).enabled)) return;
  const gid = String(guild.id);
  if (runtime.panelTimers.has(gid)) return;
  const timer = setTimeout(() => {
    runtime.panelTimers.delete(gid);
    refreshMonitoringPanels(guild).catch(() => null);
  }, Math.max(500, Number(delayMs) || 2500));
  timer.unref?.();
  runtime.panelTimers.set(gid, timer);
}

async function monitoringChannel(guild, key) {
  if (!guild || !Number(securityDb.getSettings(guild.id).enabled)) return null;
  const def = CHANNELS[key];
  if (!def) return null;
  let config = securityDb.getMonitoring(guild.id);
  let channel = await resolveChannel(guild, config?.[def.db]);
  if (channel?.isTextBased?.()) return channel;
  const result = await ensureMonitoringInfrastructure(guild).catch(() => null);
  return result?.channels?.[key] || null;
}

async function sendMonitoring(guild, key, payload) {
  const channel = await monitoringChannel(guild, key);
  if (!channel?.isTextBased?.()) return false;
  await channel.send({ ...payload, allowedMentions: { parse: [] } }).catch(() => null);
  return true;
}

function actorText(userId) {
  return userId ? `<@${userId}>\n\`${userId}\`` : "Não identificado";
}

async function logBan(guild, entry, recentCount = 1) {
  const executorId = String(entry.executorId || entry.executor?.id || "");
  const targetId = String(entry.targetId || entry.target?.id || "");
  const target = entry.target || null;
  securityDb.incrementMetric(guild.id, "bans", 1);
  queuePanelRefresh(guild);

  const embed = new EmbedBuilder()
    .setColor(themeColor(guild.id, "error"))
    .setTitle("🚫・BAN REGISTRADO")
    .setDescription(targetId ? `O usuário <@${targetId}> foi banido do servidor.` : "Um banimento foi detectado pelos Audit Logs.")
    .addFields(
      { name: "👤 Responsável", value: actorText(executorId), inline: true },
      { name: "🎯 Alvo", value: targetId ? `<@${targetId}>\n\`${targetId}\`` : "Não identificado", inline: true },
      { name: "📊 Bans recentes", value: `**${Math.max(1, Number(recentCount) || 1)}** nos últimos 10 minutos`, inline: true },
      { name: "📝 Motivo", value: truncate(entry.reason || "Nenhum motivo informado.", 1024), inline: false }
    )
    .setFooter({ text: "Nexora Security • Audit Log confirmado" })
    .setTimestamp(entry.createdTimestamp || Date.now());
  const avatar = target?.displayAvatarURL?.({ size: 128 });
  if (avatar) embed.setThumbnail(avatar);
  return sendMonitoring(guild, "bans", { embeds: [embed] });
}

async function logSuspiciousAction(guild, data = {}) {
  securityDb.incrementMetric(guild.id, "suspicious", 1);
  queuePanelRefresh(guild);
  const score = Number(data.riskScore) || 0;
  const embed = new EmbedBuilder()
    .setColor(themeColor(guild.id, data.severity === "critical" || data.severity === "high" ? "error" : "warning"))
    .setTitle("⚠️・AÇÃO ESTRANHA DETECTADA")
    .setDescription(truncate(data.description || "Uma ação administrativa fora do padrão foi detectada.", 3500))
    .addFields(
      { name: "👤 Responsável", value: actorText(data.userId), inline: true },
      { name: "⚙️ Ação", value: truncate(data.action || "Ação administrativa", 1024), inline: true },
      { name: "📈 Frequência", value: `**${Number(data.count) || 1}/${Number(data.limit) || "?"}** na janela`, inline: true },
      { name: "👁️ Risk Score", value: `**${score}/100** • ${riskLabel(score)}`, inline: true },
      { name: "🎯 Alvo", value: data.targetId ? `\`${data.targetId}\`` : "—", inline: true },
      { name: "🛡️ Situação", value: truncate(data.response || "Monitorando", 1024), inline: true }
    )
    .setFooter({ text: "Nexora Security • pré-alerta Anti-Nuke" })
    .setTimestamp();
  return sendMonitoring(guild, "suspicious", { embeds: [embed] });
}

async function bumpRisk(guild, userId, points, reason, metadata = {}) {
  if (!guild || !userId) return null;
  const uid = String(userId);
  if (uid === String(guild.ownerId) || uid === String(guild.client.user?.id)) return null;
  const member = guild.members.cache.get(uid) || await guild.members.fetch(uid).catch(() => null);
  if (member) {
    const roleIds = [...member.roles.cache.keys()];
    if (securityDb.isWhitelisted(guild.id, uid, roleIds)) return securityDb.getRisk(guild.id, uid);
  }

  const row = securityDb.addRisk(guild.id, uid, points, reason);
  const level = securityDb.riskBand(row?.score || 0);
  const previousAlertLevel = Number(row?.last_alert_level || 0);
  const lastAlertAt = Number(row?.last_alert_at || 0);
  const shouldAlert = level >= 2 && (level > previousAlertLevel || Date.now() - lastAlertAt > 15 * 60 * 1000);
  if (!shouldAlert) {
    if (Number(row?.score) >= 25) queuePanelRefresh(guild);
    return row;
  }

  const embed = new EmbedBuilder()
    .setColor(themeColor(guild.id, level >= 4 ? "error" : "warning"))
    .setTitle(level >= 4 ? "🚨・USUÁRIO EM ALTO RISCO" : "👁️・USUÁRIO SOB OBSERVAÇÃO")
    .setDescription(`<@${uid}> entrou ou permaneceu na watchlist automática da segurança.`)
    .addFields(
      { name: "👤 Usuário", value: `<@${uid}>\n\`${uid}\``, inline: true },
      { name: "📊 Risk Score", value: `**${row.score}/100**\n${riskLabel(row.score)}`, inline: true },
      { name: "➕ Variação", value: `+**${Math.max(0, Number(points) || 0)}** pontos`, inline: true },
      { name: "🔎 Motivo", value: truncate(reason || "Atividade suspeita", 1024), inline: false },
      { name: "📋 Contexto", value: truncate(metadata.details || metadata.action || "Monitoramento preventivo", 1024), inline: false }
    )
    .setFooter({ text: "O Risk Score cai automaticamente 1 ponto a cada 10 minutos sem novo evento." })
    .setTimestamp();

  securityDb.setRiskAlert(guild.id, uid, level);
  securityDb.incrementMetric(guild.id, "watch_alerts", 1);
  queuePanelRefresh(guild);
  await sendMonitoring(guild, "watch", { embeds: [embed] });
  return securityDb.getRisk(guild.id, uid);
}

async function logNukeAttempt(guild, data = {}) {
  securityDb.incrementMetric(guild.id, "nuke_attempts", 1);
  if (data.blocked) securityDb.incrementMetric(guild.id, "nuke_blocked", 1);
  queuePanelRefresh(guild);
  const embed = new EmbedBuilder()
    .setColor(themeColor(guild.id, "error"))
    .setTitle(data.blocked ? "🛡️・TENTATIVA DE NUKE BLOQUEADA" : "💣・POSSÍVEL NUKE DETECTADO")
    .setDescription(truncate(data.description || "O Anti-Nuke atingiu um limite configurado e validou a autoria pelos Audit Logs.", 3500))
    .addFields(
      { name: "👤 Responsável", value: actorText(data.userId), inline: true },
      { name: "⚙️ Ação", value: truncate(data.action || "Ação em massa", 1024), inline: true },
      { name: "📊 Quantidade", value: `**${Number(data.count) || 1}** em **${Number(data.windowSeconds) || 0}s**`, inline: true },
      { name: "☠️ Risco", value: data.riskScore != null ? `**${data.riskScore}/100** • ${riskLabel(data.riskScore)}` : "☠️ Crítico", inline: true },
      { name: "🎯 Alvo", value: data.targetId ? `\`${data.targetId}\`` : "—", inline: true },
      { name: "🛡️ Resposta", value: truncate(data.response || (data.blocked ? "Ação automática aplicada" : "Somente monitoramento"), 1024), inline: true }
    )
    .setFooter({ text: "Nexora Security • autoria reconfirmada antes de punir" })
    .setTimestamp();
  return sendMonitoring(guild, "nuke", { embeds: [embed] });
}

function attachmentSummary(message) {
  const attachments = [...(message?.attachments?.values?.() || [])].slice(0, 8);
  return attachments.map(item => `[${truncate(item.name || "arquivo", 70)}](${item.url})`).join("\n") || "—";
}

function firstImageAttachment(message) {
  const attachments = [...(message?.attachments?.values?.() || [])];
  const item = attachments.find(att => String(att.contentType || "").startsWith("image/") || /\.(?:png|jpe?g|gif|webp)$/i.test(String(att.name || "")));
  return item?.url || null;
}

async function inferDeleteActor(message) {
  const guild = message?.guild;
  if (!guild || !message?.author?.id) return null;
  const cacheKey = `${guild.id}:${message.channelId}:${message.author.id}`;
  const cached = runtime.deleteAuditCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 2500) return cached.actor || null;
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MessageDelete, limit: 6 });
    const now = Date.now();
    const match = logs.entries.find(entry => {
      if (Math.abs(now - Number(entry.createdTimestamp || 0)) > 7000) return false;
      const targetId = String(entry.targetId || entry.target?.id || "");
      const channelId = String(entry.extra?.channel?.id || entry.extra?.channelId || "");
      return targetId === String(message.author.id) && (!channelId || channelId === String(message.channelId));
    });
    const actor = match ? String(match.executorId || match.executor?.id || "") || null : null;
    runtime.deleteAuditCache.set(cacheKey, { at: Date.now(), actor });
    return actor;
  } catch {
    runtime.deleteAuditCache.set(cacheKey, { at: Date.now(), actor: null });
    return null;
  }
}

async function inferBulkDeleteActor(guild, channelId) {
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MessageBulkDelete, limit: 6 });
    const now = Date.now();
    const match = logs.entries.find(entry => {
      if (Math.abs(now - Number(entry.createdTimestamp || 0)) > 7000) return false;
      const auditChannelId = String(entry.extra?.channel?.id || entry.extra?.channelId || entry.targetId || "");
      return !auditChannelId || auditChannelId === String(channelId);
    });
    return match ? String(match.executorId || match.executor?.id || "") || null : null;
  } catch {
    return null;
  }
}

function isMonitoringChannelId(guildId, channelId) {
  const config = securityDb.getMonitoring(guildId);
  if (!config || !channelId) return false;
  return Object.values(CHANNELS).some(def => String(config[def.db] || "") === String(channelId));
}

async function handleMessageDelete(message) {
  try {
    if (!message?.guild || !message.channelId) return;
    if (!securityDb.getSettings(message.guild.id).enabled || !isModuleEnabled(message.guild.id, "security")) return;
    if (isMonitoringChannelId(message.guild.id, message.channelId)) return;
    const bulkKey = `${message.guild.id}:${message.id}`;
    const bulkAt = runtime.recentlyBulkDeleted.get(bulkKey) || 0;
    if (Date.now() - bulkAt < 10000) return;

    const authorId = message.author?.id ? String(message.author.id) : null;
    const actorId = await inferDeleteActor(message);
    const deletionType = actorId
      ? (actorId === authorId ? "Apagada pelo próprio usuário" : `Apagada por moderador/sistema: <@${actorId}>`)
      : "Origem não identificável pelo Discord (provável exclusão própria ou mensagem fora do cache)";

    securityDb.incrementMetric(message.guild.id, "deleted_messages", 1);
    queuePanelRefresh(message.guild);

    const embed = new EmbedBuilder()
      .setColor(themeColor(message.guild.id, "primary"))
      .setTitle("🗑️・MENSAGEM APAGADA")
      .setDescription(truncate(message.content || "*Conteúdo indisponível no cache do Discord.*", 3500))
      .addFields(
        { name: "👤 Autor", value: authorId ? `<@${authorId}>\n\`${authorId}\`` : "Desconhecido", inline: true },
        { name: "📍 Canal", value: `<#${message.channelId}>\n\`${message.channelId}\``, inline: true },
        { name: "🧹 Exclusão", value: truncate(deletionType, 1024), inline: false },
        { name: "📎 Anexos", value: truncate(attachmentSummary(message), 1024), inline: false },
        { name: "🆔 Mensagem", value: `\`${message.id}\``, inline: false }
      )
      .setFooter({ text: "Conteúdo só pode ser registrado quando ainda estava disponível no cache." })
      .setTimestamp();
    const image = firstImageAttachment(message);
    if (image) embed.setImage(image);
    await sendMonitoring(message.guild, "deleted", { embeds: [embed] });
  } catch (error) {
    console.error("❌ Security deleted-message logger:", error);
  }
}

async function handleMessageDeleteBulk(messages, channel) {
  try {
    const guild = channel?.guild;
    if (!guild || !securityDb.getSettings(guild.id).enabled || !isModuleEnabled(guild.id, "security")) return;
    if (isMonitoringChannelId(guild.id, channel.id)) return;
    const count = Number(messages?.size || 0);
    if (!count) return;
    const stamp = Date.now();
    for (const id of messages.keys()) runtime.recentlyBulkDeleted.set(`${guild.id}:${id}`, stamp);

    const actorId = await inferBulkDeleteActor(guild, channel.id);
    const samples = [...messages.values()].slice(0, 5).map(msg => {
      const author = msg.author?.id ? `<@${msg.author.id}>` : "Autor desconhecido";
      return `• ${author}: ${truncate(msg.content || "[conteúdo indisponível]", 180)}`;
    }).join("\n");

    securityDb.incrementMetric(guild.id, "deleted_messages", count);
    queuePanelRefresh(guild);
    const embed = new EmbedBuilder()
      .setColor(themeColor(guild.id, "warning"))
      .setTitle("🚨・EXCLUSÃO EM MASSA")
      .setDescription(`**${count} mensagem(ns)** foram apagadas de <#${channel.id}>.`)
      .addFields(
        { name: "👤 Responsável", value: actorId ? actorText(actorId) : "Não identificado pelos Audit Logs", inline: true },
        { name: "📍 Canal", value: `<#${channel.id}>\n\`${channel.id}\``, inline: true },
        { name: "📝 Amostra", value: truncate(samples || "Conteúdo indisponível no cache.", 1024), inline: false }
      )
      .setFooter({ text: "Agrupado automaticamente para evitar dezenas de logs separados." })
      .setTimestamp();
    await sendMonitoring(guild, "deleted", { embeds: [embed] });
  } catch (error) {
    console.error("❌ Security bulk-delete logger:", error);
  }
}

function cleanupRuntime() {
  const cutoff = Date.now() - 15000;
  for (const [key, stamp] of runtime.recentlyBulkDeleted.entries()) {
    if (stamp < cutoff) runtime.recentlyBulkDeleted.delete(key);
  }
  for (const [key, item] of runtime.deleteAuditCache.entries()) {
    if (!item || item.at < cutoff) runtime.deleteAuditCache.delete(key);
  }
}

function getMonitoringStatus(guildId) {
  const config = securityDb.getMonitoring(guildId) || {};
  const metrics = securityDb.getMetrics(guildId);
  return {
    config,
    metrics,
    watchCount: securityDb.countWatchlist(guildId, 25),
    configuredChannels: Object.values(CHANNELS).filter(def => config[def.db]).length,
    totalChannels: Object.keys(CHANNELS).length
  };
}

module.exports = {
  CATEGORY_NAME,
  CHANNELS,
  ensureMonitoringInfrastructure,
  removeMonitoringInfrastructure,
  refreshMonitoringPanels,
  queuePanelRefresh,
  getMonitoringStatus,
  logBan,
  logSuspiciousAction,
  bumpRisk,
  logNukeAttempt,
  handleMessageDelete,
  handleMessageDeleteBulk,
  isMonitoringChannelId,
  riskLabel,
  severityPoints,
  cleanupRuntime
};
