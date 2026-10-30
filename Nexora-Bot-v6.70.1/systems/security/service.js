const net = require("node:net");
const { domainToASCII } = require("node:url");
const { runWithModuleContext } = require("../../utils/module-context");
const {
  Events,
  AuditLogEvent,
  PermissionFlagsBits,
  EmbedBuilder,
  ChannelType
} = require("discord.js");

const securityDb = require("./database");
const securityMonitoring = require("./monitoring");
const coreDb = require("../../database");
const { getChannelId, getGuildConfig, hexToInt, isModuleEnabled } = require("../../utils/guild-customization");

const DANGEROUS_PERMISSIONS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ManageWebhooks
];

const DEFAULT_ALLOWED_DOMAINS = new Set([
  "discord.com", "discord.gg", "youtube.com", "youtu.be", "roblox.com", "github.com"
]);
const SHORTENER_DOMAINS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "rebrand.ly", "tiny.cc", "shorturl.at"
]);
const BRAND_DOMAINS = [
  "discord.com", "discord.gg", "roblox.com", "steamcommunity.com", "steampowered.com"
];
const SUSPICIOUS_FILE_EXTENSIONS = new Set([
  "exe", "scr", "bat", "cmd", "ps1", "vbs", "msi", "jar", "com"
]);

const AUDIT_RULES = new Map([
  [AuditLogEvent.ChannelDelete, { key: "channel_delete", limitField: "channel_delete_limit", label: "Exclusão de canais", severity: "high" }],
  [AuditLogEvent.ChannelCreate, { key: "channel_create", limitField: "channel_create_limit", label: "Criação excessiva de canais", severity: "medium" }],
  [AuditLogEvent.RoleDelete, { key: "role_delete", limitField: "role_delete_limit", label: "Exclusão de cargos", severity: "high" }],
  [AuditLogEvent.RoleCreate, { key: "role_create", limitField: "role_create_limit", label: "Criação excessiva de cargos", severity: "medium" }],
  [AuditLogEvent.RoleUpdate, { key: "role_update", limitField: "role_update_limit", label: "Alterações excessivas de cargos", severity: "medium" }],
  [AuditLogEvent.ChannelOverwriteCreate, { key: "permission_update", limitField: "role_update_limit", label: "Alterações de permissões de canal", severity: "high" }],
  [AuditLogEvent.ChannelOverwriteUpdate, { key: "permission_update", limitField: "role_update_limit", label: "Alterações de permissões de canal", severity: "high" }],
  [AuditLogEvent.ChannelOverwriteDelete, { key: "permission_update", limitField: "role_update_limit", label: "Alterações de permissões de canal", severity: "high" }],
  [AuditLogEvent.MemberBanAdd, { key: "ban_add", limitField: "ban_limit", label: "Banimentos em massa", severity: "critical" }],
  [AuditLogEvent.MemberKick, { key: "member_kick", limitField: "kick_limit", label: "Expulsões em massa", severity: "critical" }],
  [AuditLogEvent.WebhookCreate, { key: "webhook_change", limitField: "webhook_limit", label: "Criação de webhooks", severity: "high" }],
  [AuditLogEvent.WebhookDelete, { key: "webhook_change", limitField: "webhook_limit", label: "Exclusão de webhooks", severity: "high" }],
  [AuditLogEvent.WebhookUpdate, { key: "webhook_change", limitField: "webhook_limit", label: "Alteração de webhooks", severity: "medium" }],
  [AuditLogEvent.GuildUpdate, { key: "guild_update", limitField: "guild_update_limit", label: "Alterações no servidor", severity: "high" }]
]);

const runtime = {
  adminWindows: new Map(),
  spamWindows: new Map(),
  linkViolations: new Map(),
  joinWindows: new Map(),
  raidUntil: new Map(),
  actionCooldown: new Map(),
  botJoinedAt: new Map(),
  cleanupTimer: null
};

function now() { return Date.now(); }
function key(...parts) { return parts.map(String).join(":"); }
function clamp(value, min, max) { return Math.max(min, Math.min(max, Number(value) || 0)); }
function safeJson(value, fallback = {}) { try { return JSON.parse(value); } catch { return fallback; } }

function getThemeColor(guildId, kind = "error") {
  const cfg = getGuildConfig(guildId);
  const fallback = kind === "warning" ? 0xFEE75C : kind === "success" ? 0x57F287 : 0xED4245;
  return hexToInt(cfg?.theme?.[kind] || cfg?.theme?.primary || "#5865F2", fallback);
}

function hasDangerousPermissions(memberOrRole) {
  const permissions = memberOrRole?.permissions;
  if (!permissions?.has) return false;
  return DANGEROUS_PERMISSIONS.some(permission => permissions.has(permission));
}

function roleIdsOf(member) {
  return member?.roles?.cache ? [...member.roles.cache.keys()] : [];
}

function isTrustedMember(member) {
  if (!member?.guild) return false;
  if (String(member.id) === String(member.guild.ownerId)) return true;
  if (member.client?.user && String(member.id) === String(member.client.user.id)) return true;
  return securityDb.isWhitelisted(member.guild.id, member.id, roleIdsOf(member));
}

function rootDomainMatch(host, domain) {
  const h = String(host || "").toLowerCase();
  const d = String(domain || "").toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

function levenshtein(a, b) {
  const x = String(a || ""); const y = String(b || "");
  const row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i += 1) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= y.length; j += 1) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = old;
    }
  }
  return row[y.length];
}

function normalizeUrlCandidate(raw) {
  let text = String(raw || "").trim().replace(/[)>\],.!?;:'\"]+$/g, "");
  if (!text) return null;
  if (!/^https?:\/\//i.test(text)) text = `https://${text.replace(/^www\./i, "")}`;
  try {
    const url = new URL(text);
    const ascii = domainToASCII(url.hostname || "").toLowerCase().replace(/^www\./, "");
    if (!ascii) return null;
    return { url, host: ascii, path: url.pathname || "/" };
  } catch {
    return null;
  }
}

function extractUrlCandidates(content) {
  const text = String(content || "");
  const found = new Set();
  const explicit = text.match(/(?:https?:\/\/|www\.)[^\s<>{}\[\]"']+/gi) || [];
  for (const item of explicit) found.add(item);
  const suspiciousNaked = text.match(/\b(?:[a-z0-9\-]{1,63}\.)+(?:com|net|org|gg|io|ru|xyz|top|click|site|app|me)(?:\/[^\s]*)?/gi) || [];
  for (const item of suspiciousNaked) {
    if (/discord|nitro|roblox|steam|bit\.ly|tinyurl|cutt\.ly|t\.co|free/i.test(item)) found.add(item);
  }
  return [...found].slice(0, 15);
}

function domainLists(guildId) {
  const rows = securityDb.listDomains(guildId);
  return {
    allow: rows.filter(r => r.list_type === "allow").map(r => String(r.domain)),
    block: rows.filter(r => r.list_type === "block").map(r => String(r.domain))
  };
}

function classifyUrl(guildId, raw, settings = securityDb.getSettings(guildId)) {
  const parsed = normalizeUrlCandidate(raw);
  if (!parsed) return { suspicious: false, reason: null, host: null };
  const { host, path } = parsed;
  const lists = domainLists(guildId);

  if (lists.block.some(domain => rootDomainMatch(host, domain))) {
    return { suspicious: true, reason: "Domínio presente na blacklist", host, confidence: "high" };
  }

  const discordInvite = rootDomainMatch(host, "discord.gg") || (rootDomainMatch(host, "discord.com") && /^\/invite\//i.test(path));
  if (discordInvite && !Number(settings.allow_discord_invites)) {
    return { suspicious: true, reason: "Convite Discord não autorizado", host, confidence: "high" };
  }

  if (lists.allow.some(domain => rootDomainMatch(host, domain)) || [...DEFAULT_ALLOWED_DOMAINS].some(domain => rootDomainMatch(host, domain))) {
    return { suspicious: false, reason: null, host, allowed: true };
  }

  if (net.isIP(host)) {
    return { suspicious: true, reason: "Link usando endereço IP", host, confidence: "high" };
  }

  if (SHORTENER_DOMAINS.has(host)) {
    return { suspicious: true, reason: "Encurtador de URL não autorizado", host, confidence: "medium" };
  }

  const ext = String(path).split(".").pop().toLowerCase().split(/[?#]/)[0];
  if (SUSPICIOUS_FILE_EXTENSIONS.has(ext)) {
    return { suspicious: true, reason: `Download potencialmente perigoso (.${ext})`, host, confidence: "high" };
  }

  const labels = host.split(".");
  const compact = labels.slice(0, -1).join("").replace(/[^a-z0-9]/g, "");
  const suspiciousWords = ["freenitro", "discordnitro", "nitrofree", "steamgift", "robuxfree", "freerobux"];
  if (suspiciousWords.some(word => compact.includes(word))) {
    return { suspicious: true, reason: "Domínio com padrão comum de phishing", host, confidence: "high" };
  }

  for (const brand of BRAND_DOMAINS) {
    const brandHost = brand.replace(/^www\./, "");
    if (host === brandHost || host.endsWith(`.${brandHost}`)) continue;
    const brandRoot = brandHost.split(".")[0];
    const candidate = labels[0].replace(/[^a-z0-9]/g, "");
    if (candidate.includes(brandRoot) || levenshtein(candidate, brandRoot) <= (brandRoot.length >= 7 ? 2 : 1)) {
      return { suspicious: true, reason: `Domínio parecido com ${brandHost}`, host, confidence: "medium" };
    }
  }

  if (/[\u0080-\uFFFF]/.test(String(raw)) || host.startsWith("xn--") || host.includes(".xn--")) {
    return { suspicious: true, reason: "Domínio internacionalizado/punycode não autorizado", host, confidence: "medium" };
  }

  return { suspicious: false, reason: null, host, allowed: false };
}

function windowPush(map, mapKey, windowMs, value = now()) {
  const cutoff = value - windowMs;
  const list = (map.get(mapKey) || []).filter(ts => ts >= cutoff);
  list.push(value);
  map.set(mapKey, list);
  return list.length;
}

function actionOnCooldown(guildId, userId, action, ms = 15000) {
  const k = key(guildId, userId, action);
  const previous = runtime.actionCooldown.get(k) || 0;
  if (now() - previous < ms) return true;
  runtime.actionCooldown.set(k, now());
  return false;
}

async function sendSecurityLog(guild, data = {}) {
  try {
    if (!guild) return false;
    const settings = securityDb.getSettings(guild.id);
    const channelId = getChannelId(guild.id, "security_logs", null) || settings.log_channel_id || getChannelId(guild.id, "logs", process.env.BOT_LOG_CHANNEL_ID || null);
    if (!channelId) return false;
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased?.()) return false;

    const severity = String(data.severity || "info");
    const color = severity === "critical" || severity === "high" ? getThemeColor(guild.id, "error") : severity === "medium" ? getThemeColor(guild.id, "warning") : getThemeColor(guild.id, "primary");
    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(data.title || "🛡️・SEGURANÇA")
      .setDescription(String(data.description || "Evento de segurança registrado.").slice(0, 4000))
      .setTimestamp();

    const fields = [];
    if (data.userId) fields.push({ name: "👤 Responsável", value: `<@${data.userId}>\n\`${data.userId}\``, inline: true });
    if (data.action) fields.push({ name: "⚙️ Ação", value: String(data.action).slice(0, 1024), inline: true });
    if (data.response) fields.push({ name: "🛡️ Resposta", value: String(data.response).slice(0, 1024), inline: true });
    if (data.details) fields.push({ name: "📋 Detalhes", value: String(data.details).slice(0, 1024), inline: false });
    if (fields.length) embed.addFields(fields);
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => null);
    return true;
  } catch (error) {
    console.error("❌ Security log error:", error);
    return false;
  }
}

function recordIncident(guild, data = {}) {
  const id = securityDb.addIncident({
    guildId: guild.id,
    userId: data.userId,
    type: data.type || "security",
    severity: data.severity || "info",
    action: data.action,
    targetId: data.targetId,
    details: data.detailsObject || {},
    response: data.response,
    blocked: data.blocked
  });
  sendSecurityLog(guild, data).catch(() => null);
  return id;
}

async function confirmAuditActor(guild, entry, executorId) {
  try {
    const logs = await guild.fetchAuditLogs({ type: entry.action, limit: 6 });
    const confirmed = logs.entries.find(item => {
      const sameExecutor = String(item.executorId || item.executor?.id || "") === String(executorId);
      const targetA = String(item.targetId || item.target?.id || "");
      const targetB = String(entry.targetId || entry.target?.id || "");
      const sameTarget = !targetB || !targetA || targetA === targetB;
      return sameExecutor && sameTarget && Math.abs(Number(item.createdTimestamp || 0) - Number(entry.createdTimestamp || now())) <= 8000;
    });
    return Boolean(confirmed);
  } catch {
    return false;
  }
}

async function removeDangerousRoles(member) {
  if (!member?.manageable) return { changed: false, text: "Sem hierarquia para remover cargos" };
  const roles = member.roles.cache.filter(role => role.id !== member.guild.id && !role.managed && role.editable && hasDangerousPermissions(role));
  if (!roles.size) return { changed: false, text: "Nenhum cargo administrativo removível encontrado" };
  let removed = 0;
  for (const role of roles.values()) {
    await member.roles.remove(role, "Nexora Security: proteção anti-nuke").then(() => { removed += 1; }).catch(() => null);
  }
  return { changed: removed > 0, text: removed ? `${removed} cargo(s) administrativo(s) removido(s)` : "Não foi possível remover cargos" };
}

async function applyConfiguredPunishment(guild, member, settings, reason) {
  if (!member) return "Usuário não encontrado no servidor";
  if (String(member.id) === String(guild.ownerId) || isTrustedMember(member)) return "Ação ignorada: usuário protegido/whitelist";

  const action = String(settings.default_punishment || "remove_roles");
  if (action === "monitor") return "Somente monitoramento";
  if (action === "remove_roles") return (await removeDangerousRoles(member)).text;

  if (action === "quarantine") {
    const role = settings.quarantine_role_id ? guild.roles.cache.get(String(settings.quarantine_role_id)) : null;
    if (!role || !role.editable || !member.manageable) return "Quarentena configurada, mas sem cargo/hierarquia válida";
    const removed = await removeDangerousRoles(member);
    await member.roles.add(role, reason).catch(() => null);
    return `${removed.text}; cargo de quarentena aplicado`;
  }
  if (action === "timeout") {
    if (!member.moderatable) return "Sem hierarquia para aplicar timeout";
    await member.timeout(60 * 60 * 1000, reason).catch(() => null);
    return "Timeout de 1 hora aplicado";
  }
  if (action === "kick") {
    if (!member.kickable) return "Sem hierarquia para expulsar";
    await member.kick(reason).catch(() => null);
    return "Usuário expulso";
  }
  if (action === "ban") {
    if (!member.bannable) return "Sem hierarquia para banir";
    await member.ban({ reason, deleteMessageSeconds: 0 }).catch(() => null);
    return "Usuário banido";
  }
  return (await removeDangerousRoles(member)).text;
}

function triStateOverwrite(overwrite, permission) {
  if (!overwrite) return null;
  if (overwrite.allow?.has(permission)) return true;
  if (overwrite.deny?.has(permission)) return false;
  return null;
}

async function activateLockdown(guild, actorId, reason = "Lockdown de segurança") {
  const existing = securityDb.getLockdownState(guild.id);
  if (existing?.active) return { ok: true, already: true, changed: 0 };
  const state = { channels: [] };
  let changed = 0;

  for (const channel of guild.channels.cache.values()) {
    if (channel.isThread?.()) continue;
    if (!channel.permissionOverwrites?.edit) continue;
    const overwrite = channel.permissionOverwrites.cache.get(guild.id) || null;
    state.channels.push({
      id: channel.id,
      sendMessages: triStateOverwrite(overwrite, PermissionFlagsBits.SendMessages),
      createInstantInvite: triStateOverwrite(overwrite, PermissionFlagsBits.CreateInstantInvite)
    });
    const patch = { CreateInstantInvite: false };
    if (channel.isTextBased?.() && channel.type !== ChannelType.GuildAnnouncement) patch.SendMessages = false;
    await channel.permissionOverwrites.edit(guild.roles.everyone, patch, { reason }).then(() => { changed += 1; }).catch(() => null);
  }

  securityDb.setLockdownState(guild.id, { active: true, actorId, reason, data: state, startedAt: now() });
  recordIncident(guild, {
    userId: actorId,
    type: "lockdown",
    severity: "critical",
    action: "Lockdown ativado",
    response: `${changed} canal(is) protegido(s)`,
    blocked: true,
    detailsObject: { changed },
    title: "🚨・LOCKDOWN ATIVADO",
    description: reason
  });
  return { ok: true, changed };
}

async function deactivateLockdown(guild, actorId, reason = "Lockdown encerrado") {
  const existing = securityDb.getLockdownState(guild.id);
  if (!existing?.active) return { ok: true, already: true, changed: 0 };
  const state = safeJson(existing.state_json, {});
  let changed = 0;
  for (const item of state.channels || []) {
    const channel = guild.channels.cache.get(String(item.id)) || await guild.channels.fetch(String(item.id)).catch(() => null);
    if (!channel?.permissionOverwrites?.edit) continue;
    await channel.permissionOverwrites.edit(guild.roles.everyone, {
      SendMessages: item.sendMessages,
      CreateInstantInvite: item.createInstantInvite
    }, { reason }).then(() => { changed += 1; }).catch(() => null);
  }
  securityDb.setLockdownState(guild.id, { active: false, actorId, reason, data: {}, startedAt: null });
  recordIncident(guild, {
    userId: actorId,
    type: "lockdown",
    severity: "info",
    action: "Lockdown desativado",
    response: `${changed} canal(is) restaurado(s)`,
    detailsObject: { changed },
    title: "✅・LOCKDOWN ENCERRADO",
    description: reason
  });
  return { ok: true, changed };
}

async function respondToNuke(guild, entry, member, rule, count, settings) {
  if (actionOnCooldown(guild.id, member.id, rule.key)) return;
  const targetId = entry.targetId || entry.target?.id || null;
  const confirmed = await confirmAuditActor(guild, entry, member.id);
  const riskScore = Number(securityDb.getRisk(guild.id, member.id)?.score || 0);

  if (!confirmed) {
    recordIncident(guild, {
      userId: member.id, type: "anti_nuke", severity: "medium", action: rule.label,
      targetId, response: "Sem punição: Audit Log não confirmou novamente a autoria",
      detailsObject: { count, auditAction: entry.action },
      title: "⚠️・AÇÃO SUSPEITA NÃO CONFIRMADA",
      description: "O limite foi atingido, mas a segunda confirmação do Audit Log falhou."
    });
    await securityMonitoring.logNukeAttempt(guild, {
      userId: member.id,
      action: rule.label,
      count,
      windowSeconds: settings.nuke_window_seconds,
      targetId,
      riskScore,
      blocked: false,
      response: "Sem punição: autoria não reconfirmada",
      description: "O limite configurado foi atingido, mas a segunda confirmação do Audit Log não validou a autoria."
    }).catch(() => null);
    return;
  }

  if (String(settings.mode) === "monitor") {
    recordIncident(guild, {
      userId: member.id, type: "anti_nuke", severity: rule.severity, action: rule.label,
      targetId, response: "Modo MONITORAR: somente alerta",
      detailsObject: { count, windowSeconds: settings.nuke_window_seconds },
      title: "🚨・AMEAÇA DETECTADA",
      description: `O limite de segurança foi atingido: **${count}** ação(ões) em **${settings.nuke_window_seconds}s**.`
    });
    await securityMonitoring.logNukeAttempt(guild, {
      userId: member.id,
      action: rule.label,
      count,
      windowSeconds: settings.nuke_window_seconds,
      targetId,
      riskScore,
      blocked: false,
      response: "Modo MONITORAR: somente alerta"
    }).catch(() => null);
    return;
  }

  const response = await applyConfiguredPunishment(guild, member, settings, `Nexora Anti-Nuke: ${rule.label}`);
  if (String(settings.mode) === "lockdown") {
    await activateLockdown(guild, member.id, `Lockdown automático: ${rule.label}`).catch(() => null);
  }
  recordIncident(guild, {
    userId: member.id, type: "anti_nuke", severity: "critical", action: rule.label,
    targetId, response,
    blocked: true,
    detailsObject: { count, windowSeconds: settings.nuke_window_seconds, mode: settings.mode },
    title: "🚨・AMEAÇA BLOQUEADA",
    description: `Ação em massa confirmada pelos Audit Logs: **${count}** ocorrência(s) em **${settings.nuke_window_seconds}s**.`
  });
  await securityMonitoring.logNukeAttempt(guild, {
    userId: member.id,
    action: rule.label,
    count,
    windowSeconds: settings.nuke_window_seconds,
    targetId,
    riskScore: Number(securityDb.getRisk(guild.id, member.id)?.score || riskScore),
    blocked: true,
    response
  }).catch(() => null);
}

function roleUpdateIsDangerous(entry, guild) {
  if (entry.action !== AuditLogEvent.RoleUpdate) return false;
  const role = guild.roles.cache.get(String(entry.targetId || entry.target?.id || ""));
  if (!role) return false;
  const permissionChange = entry.changes?.find?.(change => String(change.key) === "permissions");
  if (!permissionChange) return false;
  const oldValue = BigInt(String(permissionChange.old ?? 0));
  const newValue = BigInt(String(permissionChange.new ?? role.permissions.bitfield ?? 0));
  return DANGEROUS_PERMISSIONS.some(bit => !(oldValue & BigInt(bit)) && Boolean(newValue & BigInt(bit)));
}

function memberRoleGrantIsDangerous(entry, guild) {
  if (entry.action !== AuditLogEvent.MemberRoleUpdate) return false;
  const add = entry.changes?.find?.(change => String(change.key) === "$add")?.new;
  if (!Array.isArray(add)) return false;
  return add.some(item => {
    const role = guild.roles.cache.get(String(item?.id || ""));
    return role && hasDangerousPermissions(role);
  });
}

async function handleAuditEntry(entry, guild) {
  try {
    const settings = securityDb.getSettings(guild.id);
    if (!settings.enabled || !isModuleEnabled(guild.id, "security")) return;
    const executorId = String(entry.executorId || entry.executor?.id || "");
    if (!executorId) return;
    if (String(executorId) === String(guild.client.user?.id)) return;

    const member = guild.members.cache.get(executorId) || await guild.members.fetch(executorId).catch(() => null);
    if (!member) return;
    const trusted = isTrustedMember(member);

    let rule = AUDIT_RULES.get(entry.action) || null;
    let criticalGrant = false;
    if (entry.action === AuditLogEvent.RoleUpdate && roleUpdateIsDangerous(entry, guild)) {
      rule = { key: "dangerous_role_update", limitField: "role_update_limit", label: "Permissão administrativa adicionada a cargo", severity: "high" };
      criticalGrant = true;
    }
    if (entry.action === AuditLogEvent.MemberRoleUpdate && memberRoleGrantIsDangerous(entry, guild)) {
      rule = { key: "dangerous_member_role", limitField: "role_update_limit", label: "Cargo administrativo concedido a membro", severity: "high" };
      criticalGrant = true;
    }
    if (entry.action === AuditLogEvent.BotAdd) {
      rule = { key: "bot_add", label: "Bot adicionado ao servidor", severity: "medium", informational: true };
    }
    if (entry.action === AuditLogEvent.RoleUpdate && !rule) return;
    if (entry.action === AuditLogEvent.MemberRoleUpdate && !rule) return;
    if (!rule) return;

    // Bans sempre entram no canal dedicado enquanto a Segurança estiver ativa,
    // mesmo quando o executor é confiável ou o Anti-Nuke estiver desligado.
    if (entry.action === AuditLogEvent.MemberBanAdd) {
      const recentBans = windowPush(runtime.adminWindows, key(guild.id, executorId, "monitor_bans"), 10 * 60 * 1000);
      await securityMonitoring.logBan(guild, entry, recentBans).catch(() => null);
    }

    if (trusted) {
      recordIncident(guild, {
        userId: executorId, type: "trusted_audit", severity: "info", action: rule.label,
        targetId: entry.targetId || entry.target?.id,
        response: "Ação permitida pela whitelist",
        detailsObject: { auditAction: entry.action },
        title: "👑・AÇÃO DE WHITELIST",
        description: "A ação foi registrada, mas não entra na proteção automática."
      });
      return;
    }

    if (rule.informational) {
      const risk = await securityMonitoring.bumpRisk(guild, executorId, securityMonitoring.severityPoints(rule.severity), rule.label, {
        action: rule.label,
        details: "Um bot foi adicionado ao servidor."
      }).catch(() => null);
      await securityMonitoring.logSuspiciousAction(guild, {
        userId: executorId,
        severity: rule.severity,
        action: rule.label,
        count: 1,
        limit: 1,
        riskScore: Number(risk?.score || 0),
        targetId: entry.targetId || entry.target?.id,
        response: "Bot monitorado"
      }).catch(() => null);
      recordIncident(guild, {
        userId: executorId, type: "bot", severity: rule.severity, action: rule.label,
        targetId: entry.targetId || entry.target?.id, response: "Bot monitorado",
        detailsObject: { auditAction: entry.action },
        title: "🤖・BOT ADICIONADO",
        description: "Um bot foi adicionado ao servidor. A proteção de bots verificará permissões e autorização."
      });
      return;
    }

    const windowMs = clamp(settings.nuke_window_seconds, 2, 120) * 1000;
    const count = windowPush(runtime.adminWindows, key(guild.id, executorId, rule.key), windowMs);
    securityDb.touchCounter(guild.id, executorId, rule.key, windowMs);
    let limit = Math.max(1, Number(settings[rule.limitField]) || 1);

    // Bots recém-adicionados são tratados com mais cautela: se começarem a
    // executar ações administrativas em massa logo após entrar, o limite cai.
    const botJoinedAt = runtime.botJoinedAt.get(key(guild.id, executorId)) || 0;
    if (member.user?.bot && botJoinedAt && now() - botJoinedAt < 10 * 60 * 1000) {
      limit = Math.min(limit, 2);
    }

    const risk = await securityMonitoring.bumpRisk(
      guild,
      executorId,
      securityMonitoring.severityPoints(rule.severity),
      rule.label,
      { action: rule.label, details: `${count}/${limit} na janela do Anti-Nuke` }
    ).catch(() => securityDb.getRisk(guild.id, executorId));

    // Registra ações administrativas suspeitas no painel dedicado sem depender
    // da punição do Anti-Nuke.
    if (criticalGrant || count >= Math.max(1, limit - 1) || ["high", "critical"].includes(rule.severity)) {
      await securityMonitoring.logSuspiciousAction(guild, {
        userId: executorId,
        severity: rule.severity,
        action: rule.label,
        count,
        limit,
        riskScore: Number(risk?.score || 0),
        targetId: entry.targetId || entry.target?.id,
        response: count >= limit ? "Limite atingido" : "Monitorando"
      }).catch(() => null);
    }

    // Se o Anti-Nuke específico estiver desligado, a auditoria e a watchlist
    // continuam funcionando, mas nenhuma punição automática é aplicada.
    if (!settings.anti_nuke) return;

    if (criticalGrant && count < limit) {
      recordIncident(guild, {
        userId: executorId, type: "permission_change", severity: "high", action: rule.label,
        targetId: entry.targetId || entry.target?.id, response: "Alerta registrado; sem punição por ação isolada",
        detailsObject: { count, limit, auditAction: entry.action },
        title: "⚠️・PERMISSÃO SENSÍVEL ALTERADA",
        description: "A alteração foi registrada. A proteção automática só reage se o limite configurado for atingido."
      });
      return;
    }

    if (count >= limit) await respondToNuke(guild, entry, member, rule, count, settings);
  } catch (error) {
    console.error("❌ Anti-nuke audit handler:", error);
  }
}

function sanitizeMessageForHash(content) {
  return String(content || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 500);
}

async function warnSuspiciousMessage(message, reason) {
  const warning = await message.channel.send({
    content: `<@${message.author.id}> ⚠️ Link potencialmente perigoso detectado. **${reason}**`,
    allowedMentions: { users: [message.author.id], roles: [], repliedUser: false }
  }).catch(() => null);
  // Sem um timer por mensagem: evita acumular milhares de timers em raids/spam.
}

async function handleSuspiciousLink(message, result, settings) {
  const violationKey = key(message.guild.id, message.author.id);
  const count = windowPush(runtime.linkViolations, violationKey, 10 * 60 * 1000);
  let response = "Alerta registrado";
  if (settings.delete_suspicious_links && message.deletable) {
    await message.delete().catch(() => null);
    response = "Mensagem removida";
  }
  if (settings.warn_suspicious_links) await warnSuspiciousMessage(message, result.reason);
  if (settings.auto_warning_links) {
    try { coreDb.addWarning(message.guild.id, message.author.id, 1, `Segurança: ${result.reason}`, message.client.user.id); } catch {}
  }
  if (count >= Math.max(1, Number(settings.link_repeat_limit) || 3) && message.member?.moderatable) {
    await message.member.timeout(clamp(settings.link_timeout_minutes, 1, 10080) * 60000, "Reincidência em links potencialmente perigosos").catch(() => null);
    response += "; timeout por reincidência";
  }
  recordIncident(message.guild, {
    userId: message.author.id, type: "link", severity: result.confidence === "high" ? "high" : "medium",
    action: "Link potencialmente perigoso", targetId: message.id, response, blocked: Boolean(settings.delete_suspicious_links),
    detailsObject: { domain: result.host, reason: result.reason, channelId: message.channelId, messageId: message.id, repeatCount: count },
    title: "🔗・LINK SUSPEITO",
    description: `**Motivo:** ${result.reason}\n**Domínio:** \`${String(result.host || "desconhecido").slice(0, 253)}\``
  });
}

async function handleSpam(message, settings, raidActive = false) {
  const k = key(message.guild.id, message.author.id);
  const cutoff = now() - clamp(settings.spam_window_seconds, 2, 60) * 1000;
  const entry = runtime.spamWindows.get(k) || { messages: [] };
  entry.messages = entry.messages.filter(item => item.ts >= cutoff);
  entry.messages.push({ ts: now(), hash: sanitizeMessageForHash(message.content), channelId: message.channelId });
  runtime.spamWindows.set(k, entry);

  const total = entry.messages.length;
  const currentHash = sanitizeMessageForHash(message.content);
  const repeated = currentHash ? entry.messages.filter(item => item.hash === currentHash).length : 0;
  const mentions = (message.mentions?.users?.size || 0) + (message.mentions?.roles?.size || 0);
  const massMention = settings.block_everyone_mentions && (message.mentions?.everyone || /@everyone|@here/i.test(message.content || ""));

  const messageLimit = raidActive
    ? Math.max(3, Math.floor((Number(settings.spam_message_limit) || 7) / 2))
    : Math.max(2, Number(settings.spam_message_limit) || 7);
  const repeatLimit = raidActive
    ? Math.max(2, Math.floor((Number(settings.spam_repeat_limit) || 4) / 2))
    : Math.max(2, Number(settings.spam_repeat_limit) || 4);
  const mentionLimit = raidActive
    ? Math.max(2, Math.floor((Number(settings.spam_mention_limit) || 6) / 2))
    : Math.max(2, Number(settings.spam_mention_limit) || 6);

  const violation = total >= messageLimit
    || repeated >= repeatLimit
    || mentions >= mentionLimit
    || massMention;
  if (!violation) return false;

  if (message.deletable) await message.delete().catch(() => null);
  let response = "Mensagem removida";
  if ((total >= messageLimit || repeated >= repeatLimit) && message.member?.moderatable) {
    await message.member.timeout(clamp(settings.spam_timeout_minutes, 1, 10080) * 60000, "Nexora Security: spam").catch(() => null);
    response += "; timeout aplicado";
  }
  recordIncident(message.guild, {
    userId: message.author.id, type: "spam", severity: massMention ? "high" : "medium", action: massMention ? "Menção em massa" : "Spam de mensagens",
    targetId: message.id, response, blocked: true,
    detailsObject: { messagesInWindow: total, repeated, mentions, channelId: message.channelId, raidMode: raidActive },
    title: "💬・ANTI-SPAM",
    description: massMention ? "Menção em massa bloqueada." : "Padrão de spam detectado e bloqueado."
  });
  return true;
}

async function handleMessage(message) {
  try {
    if (!message.guild) return;
    if (String(message.author?.id || "") === String(message.client.user?.id || "")) return;
    const settings = securityDb.getSettings(message.guild.id);
    if (!settings.enabled || !isModuleEnabled(message.guild.id, "security")) return;
    if (isTrustedMember(message.member)) return;

    const raidActive = Number(settings.anti_raid) && (runtime.raidUntil.get(message.guild.id) || 0) > now();
    if (settings.anti_link || raidActive) {
      for (const raw of extractUrlCandidates(message.content)) {
        let result = classifyUrl(message.guild.id, raw, settings);
        if (raidActive && !result.suspicious && result.host && !result.allowed) {
          result = { ...result, suspicious: true, reason: "Link não autorizado durante modo anti-raid", confidence: "medium" };
        }
        if (result.suspicious) {
          await handleSuspiciousLink(message, result, settings);
          return;
        }
      }
    }
    if (settings.anti_spam) await handleSpam(message, settings, raidActive);
  } catch (error) {
    console.error("❌ Security message handler:", error);
  }
}

function accountAgeHours(user) {
  return Math.max(0, (now() - Number(user?.createdTimestamp || now())) / 3600000);
}

async function findBotAdder(guild, botId) {
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.BotAdd, limit: 8 });
    const entry = logs.entries.find(item => String(item.targetId || item.target?.id || "") === String(botId) && now() - Number(item.createdTimestamp || 0) <= 15000);
    return entry?.executorId || entry?.executor?.id || null;
  } catch { return null; }
}

async function handleBotJoin(member, settings) {
  runtime.botJoinedAt.set(key(member.guild.id, member.id), now());
  const inviterId = await findBotAdder(member.guild, member.id);
  const inviter = inviterId ? await member.guild.members.fetch(inviterId).catch(() => null) : null;
  const authorized = inviter ? isTrustedMember(inviter) : false;
  const administrator = member.permissions.has(PermissionFlagsBits.Administrator);
  let response = administrator ? "Alerta: bot possui Administrator" : "Bot monitorado";
  let blocked = false;

  if (settings.block_unauthorized_bots && !authorized && member.kickable && member.id !== member.client.user?.id) {
    await member.kick("Nexora Security: bot não autorizado").catch(() => null);
    response = "Bot não autorizado removido";
    blocked = true;
  }
  recordIncident(member.guild, {
    userId: inviterId, type: "bot", severity: administrator ? "critical" : blocked ? "high" : "medium",
    action: "Entrada de bot", targetId: member.id, response, blocked,
    detailsObject: { botId: member.id, inviterId, administrator, authorized },
    title: administrator ? "🚨・BOT COM ADMINISTRATOR" : "🤖・BOT MONITORADO",
    description: `Bot: <@${member.id}> (\`${member.id}\`)\nAdicionado por: ${inviterId ? `<@${inviterId}>` : "não identificado"}`
  });
}

async function handleRaidJoin(member, settings) {
  const windowMs = clamp(settings.raid_window_seconds, 5, 300) * 1000;
  const count = windowPush(runtime.joinWindows, member.guild.id, windowMs);
  const young = accountAgeHours(member.user) < Math.max(0, Number(settings.min_account_age_hours) || 0);
  let raidActive = (runtime.raidUntil.get(member.guild.id) || 0) > now();

  if (count >= Math.max(3, Number(settings.raid_join_limit) || 10)) {
    runtime.raidUntil.set(member.guild.id, now() + clamp(settings.raid_protection_minutes, 1, 120) * 60000);
    raidActive = true;
    if (!actionOnCooldown(member.guild.id, "raid", "alert", 30000)) {
      recordIncident(member.guild, {
        type: "raid", severity: "critical", action: "Entrada anormal de membros",
        response: String(settings.mode) === "lockdown" ? "Modo anti-raid + lockdown" : "Modo anti-raid temporário ativado",
        blocked: String(settings.mode) === "lockdown",
        detailsObject: { joins: count, windowSeconds: settings.raid_window_seconds },
        title: "🌊・POSSÍVEL RAID DETECTADA",
        description: `**${count}** entradas foram detectadas em aproximadamente **${settings.raid_window_seconds}s**.`
      });
      if (String(settings.mode) === "lockdown") await activateLockdown(member.guild, member.client.user.id, "Lockdown automático por possível raid").catch(() => null);
    }
  }

  securityDb.recordRaidJoin(member.guild.id, member.id, member.user.createdTimestamp, young, raidActive);
  if (young && raidActive) {
    recordIncident(member.guild, {
      userId: member.id, type: "raid_account", severity: "medium", action: "Conta recente durante raid",
      response: settings.punish_new_accounts_on_raid ? "Ação automática configurada" : "Somente sinalização",
      detailsObject: { accountAgeHours: Math.round(accountAgeHours(member.user) * 10) / 10 },
      title: "⚠️・CONTA RECENTE EM RAID",
      description: `Conta criada há aproximadamente **${Math.max(0, Math.floor(accountAgeHours(member.user)))}h**.`
    });
    if (settings.punish_new_accounts_on_raid && member.moderatable) {
      await member.timeout(30 * 60000, "Nexora Security: conta recente durante raid").catch(() => null);
    }
  }
}

async function handleMemberAdd(member) {
  try {
    const settings = securityDb.getSettings(member.guild.id);
    if (!settings.enabled || !isModuleEnabled(member.guild.id, "security")) return;
    if (member.user.bot) {
      if (settings.bot_protection && member.id !== member.client.user?.id) await handleBotJoin(member, settings);
      return;
    }
    if (settings.anti_raid) await handleRaidJoin(member, settings);
  } catch (error) {
    console.error("❌ Security member join handler:", error);
  }
}

function serializeOverwrites(channel) {
  return [...(channel.permissionOverwrites?.cache?.values?.() || [])].map(overwrite => ({
    id: overwrite.id,
    type: overwrite.type,
    allow: overwrite.allow.bitfield.toString(),
    deny: overwrite.deny.bitfield.toString()
  }));
}

function createSnapshot(guild) {
  const roles = guild.roles.cache
    .filter(role => role.id !== guild.id)
    .sort((a, b) => a.position - b.position)
    .map(role => ({
      id: role.id, name: role.name, color: role.color, hoist: role.hoist, mentionable: role.mentionable,
      managed: role.managed, permissions: role.permissions.bitfield.toString(), position: role.position
    }));
  const channels = guild.channels.cache
    .filter(channel => !channel.isThread?.())
    .sort((a, b) => a.rawPosition - b.rawPosition)
    .map(channel => ({
      id: channel.id, name: channel.name, type: channel.type, parentId: channel.parentId || null,
      position: channel.rawPosition, topic: channel.topic || null, nsfw: Boolean(channel.nsfw),
      rateLimitPerUser: Number(channel.rateLimitPerUser || 0), bitrate: Number(channel.bitrate || 0),
      userLimit: Number(channel.userLimit || 0), permissionOverwrites: serializeOverwrites(channel)
    }));
  return { version: 1, guildId: guild.id, guildName: guild.name, createdAt: now(), roles, channels };
}

function overwritePayload(items, roleMap, guild) {
  return (items || []).map(item => {
    let id = String(item.id);
    if (id === String(guild.id)) id = guild.id;
    else if (roleMap.has(id)) id = roleMap.get(id);
    return { id, type: Number(item.type), allow: BigInt(String(item.allow || 0)), deny: BigInt(String(item.deny || 0)) };
  }).filter(item => guild.roles.cache.has(item.id) || guild.members.cache.has(item.id) || item.id === guild.id);
}

async function restoreSnapshot(guild, snapshot) {
  const result = { rolesUpdated: 0, rolesCreated: 0, channelsUpdated: 0, channelsCreated: 0, errors: [] };
  const roleMap = new Map();
  for (const item of snapshot.roles || []) {
    let role = guild.roles.cache.get(String(item.id));
    if (role && !role.managed && role.editable) {
      await role.edit({ name: item.name, color: Number(item.color || 0), hoist: Boolean(item.hoist), mentionable: Boolean(item.mentionable), permissions: BigInt(String(item.permissions || 0)), reason: "Nexora Security: restauração de snapshot" })
        .then(() => { result.rolesUpdated += 1; roleMap.set(String(item.id), role.id); }).catch(error => result.errors.push(`Cargo ${item.name}: ${error.message}`));
    } else if (!role && !item.managed) {
      role = await guild.roles.create({ name: item.name, color: Number(item.color || 0), hoist: Boolean(item.hoist), mentionable: Boolean(item.mentionable), permissions: BigInt(String(item.permissions || 0)), reason: "Nexora Security: restauração de snapshot" })
        .catch(error => { result.errors.push(`Criar cargo ${item.name}: ${error.message}`); return null; });
      if (role) { result.rolesCreated += 1; roleMap.set(String(item.id), role.id); }
    } else if (role) roleMap.set(String(item.id), role.id);
  }

  const channelMap = new Map();
  const categories = (snapshot.channels || []).filter(item => Number(item.type) === ChannelType.GuildCategory);
  const others = (snapshot.channels || []).filter(item => Number(item.type) !== ChannelType.GuildCategory);
  for (const group of [categories, others]) {
    for (const item of group) {
      let channel = guild.channels.cache.get(String(item.id));
      const parent = item.parentId ? (channelMap.get(String(item.parentId)) || guild.channels.cache.get(String(item.parentId))?.id || null) : null;
      const common = { name: item.name, parent, permissionOverwrites: overwritePayload(item.permissionOverwrites, roleMap, guild), reason: "Nexora Security: restauração de snapshot" };
      if (channel && !channel.isThread?.()) {
        const patch = { name: item.name, parent, permissionOverwrites: common.permissionOverwrites };
        if (channel.isTextBased?.() && "topic" in channel) patch.topic = item.topic;
        await channel.edit(patch, "Nexora Security: restauração de snapshot")
          .then(updated => { result.channelsUpdated += 1; channelMap.set(String(item.id), updated.id); }).catch(error => result.errors.push(`Canal ${item.name}: ${error.message}`));
      } else {
        const supported = [ChannelType.GuildCategory, ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.GuildForum];
        if (!supported.includes(Number(item.type))) continue;
        const options = { ...common, type: Number(item.type) };
        if ([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum].includes(Number(item.type))) {
          options.topic = item.topic || undefined; options.nsfw = Boolean(item.nsfw); options.rateLimitPerUser = Number(item.rateLimitPerUser || 0);
        }
        if ([ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(Number(item.type))) {
          if (item.bitrate) options.bitrate = item.bitrate; options.userLimit = Number(item.userLimit || 0);
        }
        channel = await guild.channels.create(options).catch(error => { result.errors.push(`Criar canal ${item.name}: ${error.message}`); return null; });
        if (channel) { result.channelsCreated += 1; channelMap.set(String(item.id), channel.id); }
      }
    }
  }
  return result;
}

function cleanupRuntime() {
  const cutoff = now() - 60 * 60 * 1000;
  for (const map of [runtime.adminWindows, runtime.linkViolations, runtime.joinWindows]) {
    for (const [k, list] of map.entries()) {
      const next = Array.isArray(list) ? list.filter(ts => ts >= cutoff) : [];
      if (next.length) map.set(k, next); else map.delete(k);
    }
  }
  for (const [k, value] of runtime.spamWindows.entries()) {
    value.messages = (value.messages || []).filter(item => item.ts >= cutoff);
    if (!value.messages.length) runtime.spamWindows.delete(k);
  }
  for (const [k, ts] of runtime.actionCooldown.entries()) if (now() - ts > 60 * 60 * 1000) runtime.actionCooldown.delete(k);
  for (const [gid, until] of runtime.raidUntil.entries()) if (until < now()) runtime.raidUntil.delete(gid);
  for (const [k, ts] of runtime.botJoinedAt.entries()) if (now() - ts > 60 * 60 * 1000) runtime.botJoinedAt.delete(k);
  securityDb.pruneCounters(now() - 86400000);
}

function registerSecuritySystem(client) {
  client.on(Events.GuildAuditLogEntryCreate, (entry, guild) =>
    runWithModuleContext("security", () => handleAuditEntry(entry, guild)));
  client.on(Events.MessageCreate, message =>
    runWithModuleContext("security", () => handleMessage(message)));
  client.on(Events.GuildMemberAdd, member =>
    runWithModuleContext("security", () => handleMemberAdd(member)));
  if (!runtime.cleanupTimer) {
    runtime.cleanupTimer = setInterval(cleanupRuntime, 5 * 60 * 1000);
    runtime.cleanupTimer.unref?.();
  }
  console.log("🛡️ Nexora Security carregado: Anti-Nuke, Anti-Raid, Anti-Link e Anti-Spam.");
}

function statusForGuild(guildId) {
  const settings = securityDb.getSettings(guildId);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  return {
    settings,
    blockedToday: securityDb.countIncidentsSince(guildId, start.getTime(), { blocked: true }),
    linksToday: securityDb.countIncidentsSince(guildId, start.getTime(), { type: "link" }),
    raidsToday: securityDb.countIncidentsSince(guildId, start.getTime(), { type: "raid" }),
    lastIncident: securityDb.lastIncident(guildId),
    raidActiveUntil: runtime.raidUntil.get(String(guildId)) || runtime.raidUntil.get(guildId) || 0
  };
}

module.exports = {
  registerSecuritySystem,
  statusForGuild,
  activateLockdown,
  deactivateLockdown,
  createSnapshot,
  restoreSnapshot,
  classifyUrl,
  isTrustedMember,
  sendSecurityLog,
  hasDangerousPermissions,
  runtime
};