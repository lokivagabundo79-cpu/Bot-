require("dotenv").config({ quiet: true });

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const Database = require("better-sqlite3");
const {
  SlashCommandBuilder,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  MessageFlags
} = require("discord.js");

const { resolveDatabasePath } = require("../utils/database-path");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { getChannelId } = require("../utils/guild-customization");
const { appearanceFor, applyModuleAppearance } = require("../utils/module-appearance");
const punishmentSystem = require("./punir");

const DB_PATH = resolveDatabasePath();
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS report_settings (
  guild_id TEXT PRIMARY KEY,
  panel_channel_id TEXT,
  panel_message_id TEXT,
  forum_channel_id TEXT,
  cooldown_minutes INTEGER NOT NULL DEFAULT 15,
  max_open_reports INTEGER NOT NULL DEFAULT 3,
  dm_updates INTEGER NOT NULL DEFAULT 1,
  panel_title TEXT,
  panel_description TEXT,
  help_text TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  reporter_user_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  place_time TEXT,
  witnesses TEXT,
  status TEXT NOT NULL DEFAULT 'PENDENTE',
  assigned_staff_id TEXT,
  staff_note TEXT,
  forum_channel_id TEXT,
  forum_thread_id TEXT,
  punishment_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER,
  closed_by TEXT
);

CREATE TABLE IF NOT EXISTS report_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  report_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  added_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS report_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  report_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  actor_id TEXT,
  details TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_report_events_case ON report_events(guild_id, report_id, created_at);
CREATE INDEX IF NOT EXISTS idx_player_reports_guild_status ON player_reports(guild_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_player_reports_reporter ON player_reports(guild_id, reporter_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_player_reports_target ON player_reports(guild_id, target_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_report_evidence_case ON report_evidence(guild_id, report_id, created_at);
`);

const pendingCreates = new Map();
const DEFAULT_PANEL_TITLE = "🚨・CENTRAL DE DENÚNCIAS";
const DEFAULT_PANEL_DESCRIPTION = [
  "Use este painel para denunciar jogadores que quebraram as regras do servidor.",
  "",
  "🔒 **Sua denúncia é enviada de forma privada para a Staff.**",
  "📎 Inclua prints, vídeos ou links sempre que possível.",
  "📩 Você receberá atualizações por DM durante a análise.",
  "",
  "Denúncias falsas, spam ou uso de má-fé também podem resultar em medidas da Staff."
].join("\n");
const DEFAULT_HELP = "Descreva os fatos com clareza, informe quando e onde aconteceu e envie evidências. Evite abrir denúncias duplicadas sobre o mesmo caso.";

function now() { return Date.now(); }
function code(id) { return `DEN-${String(id).padStart(4, "0")}`; }
function cut(value, max = 1000) {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}
function canManageReports(member) {
  return canManage(member) || hasNexoraPermission(member, "reports.manage") || hasNexoraPermission(member, "moderation.manage");
}
function style(guildId) { return appearanceFor(guildId, "reports"); }
function decorate(embed, guildId, tone = "primary", options = {}) {
  applyModuleAppearance(embed, guildId, "reports", { tone, ...options });
  const current = style(guildId);
  if (current.authorName) embed.setAuthor({ name: current.authorName.slice(0, 256) });
  return embed;
}
function reportEmoji(guildId, fallback = "🚨") { return style(guildId).emoji || fallback; }
function timestamp(ms, mode = "f") { return ms ? `<t:${Math.floor(Number(ms) / 1000)}:${mode}>` : "—"; }
function statusLabel(status, closedAt = null) {
  const label = {
    PENDENTE: "🟡 Aguardando análise",
    ANALISE: "🟠 Em análise",
    EVIDENCIA: "📎 Aguardando evidências",
    PROCEDENTE: "✅ Procedente",
    IMPROCEDENTE: "❌ Improcedente"
  }[status] || String(status || "—");
  return closedAt ? `${label} • 🔒 Encerrada` : label;
}
function toneFor(status) {
  if (status === "PROCEDENTE") return "success";
  if (status === "IMPROCEDENTE") return "error";
  if (["ANALISE", "EVIDENCIA"].includes(status)) return "warning";
  return "primary";
}
function getSettings(guildId) {
  const row = db.prepare(`SELECT * FROM report_settings WHERE guild_id=?`).get(String(guildId)) || {};
  return {
    guild_id: String(guildId),
    panel_channel_id: row.panel_channel_id || getChannelId(guildId, "reports_panel", null) || null,
    panel_message_id: row.panel_message_id || null,
    forum_channel_id: row.forum_channel_id || getChannelId(guildId, "reports_forum", null) || null,
    cooldown_minutes: Math.max(0, Number(row.cooldown_minutes ?? 15)),
    max_open_reports: Math.max(1, Number(row.max_open_reports ?? 3)),
    dm_updates: Number(row.dm_updates ?? 1) ? 1 : 0,
    panel_title: row.panel_title || DEFAULT_PANEL_TITLE,
    panel_description: row.panel_description || DEFAULT_PANEL_DESCRIPTION,
    help_text: row.help_text || DEFAULT_HELP,
    updated_at: row.updated_at || 0
  };
}
function updateSettings(guildId, patch = {}) {
  const current = getSettings(guildId);
  const next = {
    panelChannelId: Object.prototype.hasOwnProperty.call(patch, "panelChannelId") ? (patch.panelChannelId || null) : current.panel_channel_id,
    panelMessageId: Object.prototype.hasOwnProperty.call(patch, "panelMessageId") ? (patch.panelMessageId || null) : current.panel_message_id,
    forumChannelId: Object.prototype.hasOwnProperty.call(patch, "forumChannelId") ? (patch.forumChannelId || null) : current.forum_channel_id,
    cooldownMinutes: Object.prototype.hasOwnProperty.call(patch, "cooldownMinutes") ? Math.max(0, Math.min(1440, Number(patch.cooldownMinutes) || 0)) : current.cooldown_minutes,
    maxOpenReports: Object.prototype.hasOwnProperty.call(patch, "maxOpenReports") ? Math.max(1, Math.min(20, Number(patch.maxOpenReports) || 3)) : current.max_open_reports,
    dmUpdates: Object.prototype.hasOwnProperty.call(patch, "dmUpdates") ? (patch.dmUpdates ? 1 : 0) : current.dm_updates,
    panelTitle: Object.prototype.hasOwnProperty.call(patch, "panelTitle") ? (cut(patch.panelTitle, 200) || DEFAULT_PANEL_TITLE) : current.panel_title,
    panelDescription: Object.prototype.hasOwnProperty.call(patch, "panelDescription") ? (cut(patch.panelDescription, 3500) || DEFAULT_PANEL_DESCRIPTION) : current.panel_description,
    helpText: Object.prototype.hasOwnProperty.call(patch, "helpText") ? (cut(patch.helpText, 1800) || DEFAULT_HELP) : current.help_text
  };
  db.prepare(`
    INSERT INTO report_settings (guild_id,panel_channel_id,panel_message_id,forum_channel_id,cooldown_minutes,max_open_reports,dm_updates,panel_title,panel_description,help_text,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(guild_id) DO UPDATE SET
      panel_channel_id=excluded.panel_channel_id,
      panel_message_id=excluded.panel_message_id,
      forum_channel_id=excluded.forum_channel_id,
      cooldown_minutes=excluded.cooldown_minutes,
      max_open_reports=excluded.max_open_reports,
      dm_updates=excluded.dm_updates,
      panel_title=excluded.panel_title,
      panel_description=excluded.panel_description,
      help_text=excluded.help_text,
      updated_at=excluded.updated_at
  `).run(String(guildId), next.panelChannelId, next.panelMessageId, next.forumChannelId, next.cooldownMinutes, next.maxOpenReports, next.dmUpdates, next.panelTitle, next.panelDescription, next.helpText, now());
  return getSettings(guildId);
}
function getReport(guildId, id) {
  return db.prepare(`SELECT * FROM player_reports WHERE guild_id=? AND id=? LIMIT 1`).get(String(guildId), Number(id)) || null;
}
function listReports(guildId, status = "", limit = 200) {
  const normalized = String(status || "").trim().toUpperCase();
  const safeLimit = Math.max(1, Math.min(400, Number(limit) || 200));
  if (["PENDENTE", "ANALISE", "EVIDENCIA", "PROCEDENTE", "IMPROCEDENTE"].includes(normalized)) {
    return db.prepare(`SELECT * FROM player_reports WHERE guild_id=? AND status=? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), normalized, safeLimit);
  }
  if (normalized === "ENCERRADA") {
    return db.prepare(`SELECT * FROM player_reports WHERE guild_id=? AND closed_at IS NOT NULL ORDER BY created_at DESC LIMIT ?`).all(String(guildId), safeLimit);
  }
  return db.prepare(`SELECT * FROM player_reports WHERE guild_id=? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), safeLimit);
}
function reportsForUser(guildId, userId, limit = 20) {
  return db.prepare(`SELECT * FROM player_reports WHERE guild_id=? AND reporter_user_id=? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), String(userId), Math.max(1, Math.min(50, Number(limit) || 20)));
}
function evidenceFor(guildId, reportId) {
  return db.prepare(`SELECT * FROM report_evidence WHERE guild_id=? AND report_id=? ORDER BY created_at ASC`).all(String(guildId), Number(reportId));
}
function eventsFor(guildId, reportId, limit = 60) {
  return db.prepare(`SELECT * FROM report_events WHERE guild_id=? AND report_id=? ORDER BY created_at DESC,id DESC LIMIT ?`).all(String(guildId),Number(reportId),Math.max(1,Math.min(100,Number(limit)||60)));
}
function logReportEvent(guildId, reportId, eventType, actorId = null, details = '') {
  db.prepare(`INSERT INTO report_events (guild_id,report_id,event_type,actor_id,details,created_at) VALUES (?,?,?,?,?,?)`).run(String(guildId),Number(reportId),String(eventType),actorId?String(actorId):null,cut(details,1800)||null,now());
}
function agePriority(row) {
  if (row.closed_at) return {key:'CLOSED',label:'⚪ Encerrada',rank:0,stale:false};
  const age=now()-Number(row.updated_at||row.created_at||now());
  if (age>=48*3600000) return {key:'URGENT',label:'🔴 Urgente • parada há +48h',rank:3,stale:true};
  if (age>=24*3600000) return {key:'HIGH',label:'🟠 Alta • parada há +24h',rank:2,stale:true};
  if (age>=6*3600000) return {key:'ATTENTION',label:'🟡 Atenção • +6h sem atualização',rank:1,stale:false};
  return {key:'NORMAL',label:'🟢 Normal',rank:0,stale:false};
}
function openCountFor(guildId, reporterId) {
  return Number(db.prepare(`SELECT COUNT(*) AS total FROM player_reports WHERE guild_id=? AND reporter_user_id=? AND closed_at IS NULL AND status IN ('PENDENTE','ANALISE','EVIDENCIA')`).get(String(guildId), String(reporterId))?.total || 0);
}
function lastReportAt(guildId, reporterId) {
  return Number(db.prepare(`SELECT created_at FROM player_reports WHERE guild_id=? AND reporter_user_id=? ORDER BY created_at DESC LIMIT 1`).get(String(guildId), String(reporterId))?.created_at || 0);
}
function parseProtocol(raw) {
  const match = String(raw || "").toUpperCase().match(/(?:DEN-)?0*(\d+)/);
  return match ? Number(match[1]) : 0;
}
function reportEvidenceText(guildId, id) {
  const rows = evidenceFor(guildId, id);
  if (!rows.length) return "Nenhuma evidência adicionada.";
  return cut(rows.map((item, index) => `${index + 1}. ${item.content}`).join("\n"), 1024);
}

function panelEmbed(guildId) {
  const settings = getSettings(guildId);
  const embed = new EmbedBuilder().setTitle(settings.panel_title).setDescription(settings.panel_description);
  return decorate(embed, guildId, "primary");
}
function panelComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("report:new").setLabel("Denunciar player").setEmoji("🚨").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("report:mine").setLabel("Minhas denúncias").setEmoji("📂").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("report:evidence").setLabel("Enviar evidência").setEmoji("📎").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("report:help").setLabel("Como funciona").setEmoji("❓").setStyle(ButtonStyle.Secondary)
    )
  ];
}
function staffEmbed(row) {
  const embed = new EmbedBuilder()
    .setTitle(`${reportEmoji(row.guild_id)}・DENÚNCIA • ${code(row.id)}`)
    .setDescription([
      `👤 **Denunciante:** <@${row.reporter_user_id}>`,
      `🚨 **Denunciado:** <@${row.target_user_id}>`,
      `📋 **Status:** ${statusLabel(row.status, row.closed_at)}`,
      `⏳ **Prioridade:** ${agePriority(row).label}`,
      row.assigned_staff_id ? `🛡️ **Responsável:** <@${row.assigned_staff_id}>` : "🛡️ **Responsável:** Não assumida",
      `📅 **Enviada em:** ${timestamp(row.created_at)}`,
      "",
      "### 📌 MOTIVO",
      cut(row.reason, 1000),
      "",
      "### 📝 RELATO",
      cut(row.details, 1800)
    ].join("\n"))
    .addFields(
      { name: "📍 Local / horário", value: cut(row.place_time, 1024) || "Não informado", inline: false },
      { name: "👥 Testemunhas", value: cut(row.witnesses, 1024) || "Não informado", inline: false },
      { name: "📎 Evidências", value: reportEvidenceText(row.guild_id, row.id), inline: false }
    );
  if (row.staff_note) embed.addFields({ name: "🛡️ Observação da Staff", value: cut(row.staff_note, 1024), inline: false });
  if (row.punishment_id) embed.addFields({ name: "🔨 Punição relacionada", value: `\`${punishmentSystem.code(row.punishment_id)}\``, inline: true });
  if (row.closed_at) embed.addFields({ name: "🔒 Encerramento", value: `${timestamp(row.closed_at)}${row.closed_by ? ` • por <@${row.closed_by}>` : ""}`, inline: false });
  return decorate(embed, row.guild_id, toneFor(row.status));
}
function staffButtons(row) {
  const closed = Boolean(row.closed_at);
  const assigned = Boolean(row.assigned_staff_id);
  const decided = ["PROCEDENTE", "IMPROCEDENTE"].includes(row.status);
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`report:claim:${row.id}`).setLabel(assigned ? "Assumida" : "Assumir").setEmoji("🔍").setStyle(ButtonStyle.Secondary).setDisabled(closed || assigned),
      new ButtonBuilder().setCustomId(`report:review:${row.id}`).setLabel("Em análise").setEmoji("🟠").setStyle(ButtonStyle.Primary).setDisabled(closed || row.status === "ANALISE"),
      new ButtonBuilder().setCustomId(`report:request:${row.id}`).setLabel("Pedir evidência").setEmoji("📩").setStyle(ButtonStyle.Secondary).setDisabled(closed || decided),
      new ButtonBuilder().setCustomId(`report:procedent:${row.id}`).setLabel("Procedente").setEmoji("✅").setStyle(ButtonStyle.Success).setDisabled(closed || row.status === "PROCEDENTE"),
      new ButtonBuilder().setCustomId(`report:improcedent:${row.id}`).setLabel("Improcedente").setEmoji("❌").setStyle(ButtonStyle.Danger).setDisabled(closed || row.status === "IMPROCEDENTE")
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`report:punish:${row.id}`).setLabel(row.punishment_id ? "Punição criada" : "Punir player").setEmoji("🔨").setStyle(ButtonStyle.Danger).setDisabled(closed || row.status !== "PROCEDENTE" || Boolean(row.punishment_id)),
      new ButtonBuilder().setCustomId(`report:close:${row.id}`).setLabel("Encerrar").setEmoji("🔒").setStyle(ButtonStyle.Secondary).setDisabled(closed)
    )
  ];
}
async function resolveForum(guild, id) {
  if (!id) return null;
  const channel = guild.channels.cache.get(String(id)) || await guild.channels.fetch(String(id)).catch(() => null);
  return channel?.type === ChannelType.GuildForum ? channel : null;
}
async function resolveTextChannel(guild, id) {
  if (!id) return null;
  const channel = guild.channels.cache.get(String(id)) || await guild.channels.fetch(String(id)).catch(() => null);
  return channel?.isTextBased?.() && channel.type !== ChannelType.GuildForum ? channel : null;
}
async function updateForumPost(guild, row) {
  if (!row?.forum_thread_id) return false;
  const thread = guild.channels.cache.get(String(row.forum_thread_id)) || await guild.channels.fetch(String(row.forum_thread_id)).catch(() => null);
  if (!thread?.isThread?.()) return false;
  const starter = await thread.fetchStarterMessage().catch(() => null);
  if (!starter) return false;
  await starter.edit({ embeds: [staffEmbed(row)], components: staffButtons(row) }).catch(() => null);
  return true;
}
async function notifyReporter(guild, row, title, description, tone = "primary", force = false) {
  const settings = getSettings(guild.id);
  if (!force && !settings.dm_updates) return false;
  const user = await guild.client.users.fetch(String(row.reporter_user_id)).catch(() => null);
  if (!user) return false;
  const embed = new EmbedBuilder().setTitle(title).setDescription([
    description,
    "",
    `🆔 **Protocolo:** \`${code(row.id)}\``,
    `🚨 **Denunciado:** <@${row.target_user_id}>`,
    `📋 **Status:** ${statusLabel(row.status, row.closed_at)}`,
    row.staff_note ? `📌 **Observação:** ${cut(row.staff_note, 900)}` : ""
  ].filter(Boolean).join("\n"));
  decorate(embed, row.guild_id, tone);
  return user.send({ embeds: [embed], allowedMentions: { parse: [] } }).then(() => true).catch(() => false);
}
function enforceReporterLimits(guildId, reporterId, targetId = null) {
  const settings = getSettings(guildId);
  if (targetId) {
    const duplicate=db.prepare(`SELECT id,created_at FROM player_reports WHERE guild_id=? AND reporter_user_id=? AND target_user_id=? AND closed_at IS NULL AND created_at>=? ORDER BY created_at DESC LIMIT 1`).get(String(guildId),String(reporterId),String(targetId),now()-6*3600000);
    if (duplicate) throw new Error(`Você já possui uma denúncia aberta recente contra essa pessoa (\`${code(duplicate.id)}\`). Use o botão de enviar evidência para complementar o caso.`);
  }
  const open = openCountFor(guildId, reporterId);
  if (open >= settings.max_open_reports) throw new Error(`Você já possui ${open} denúncia(s) aberta(s). Aguarde a Staff concluir uma delas antes de abrir outra.`);
  const last = lastReportAt(guildId, reporterId);
  const cooldownMs = settings.cooldown_minutes * 60000;
  if (cooldownMs > 0 && last && (now() - last) < cooldownMs) {
    const remaining = Math.ceil((cooldownMs - (now() - last)) / 60000);
    throw new Error(`Aguarde aproximadamente ${remaining} minuto(s) antes de abrir outra denúncia.`);
  }
}
async function createReport(guild, { reporterUserId, targetUserId, reason, details, placeTime, witnesses, evidence, attachmentUrl, attachmentName }) {
  if (String(reporterUserId) === String(targetUserId)) throw new Error("Você não pode denunciar a si mesmo.");
  enforceReporterLimits(guild.id, reporterUserId, targetUserId);
  const target = await guild.client.users.fetch(String(targetUserId)).catch(() => null);
  if (!target || target.bot) throw new Error("Escolha um jogador válido para denunciar.");
  const settings = getSettings(guild.id);
  const forum = await resolveForum(guild, settings.forum_channel_id);
  if (!forum) throw new Error("O Fórum de Denúncias ainda não foi configurado pela Staff.");
  const at = now();
  const inserted = db.prepare(`
    INSERT INTO player_reports (guild_id,reporter_user_id,target_user_id,reason,details,place_time,witnesses,status,forum_channel_id,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,'PENDENTE',?,?,?)
  `).run(String(guild.id), String(reporterUserId), String(targetUserId), cut(reason, 300), cut(details, 1800), cut(placeTime, 500) || null, cut(witnesses, 500) || null, String(forum.id), at, at);
  const id = Number(inserted.lastInsertRowid);
  logReportEvent(guild.id,id,'created',reporterUserId,`Denúncia criada contra ${targetUserId}.`);
  const items = [];
  if (String(evidence || "").trim()) items.push(cut(evidence, 1800));
  if (attachmentUrl) items.push(`📎 Arquivo: ${attachmentName || "evidência"} — ${attachmentUrl}`);
  for (const item of items) db.prepare(`INSERT INTO report_evidence (guild_id,report_id,content,added_by,created_at) VALUES (?,?,?,?,?)`).run(String(guild.id), id, item, String(reporterUserId), now());
  if (items.length) logReportEvent(guild.id,id,'evidence.add',reporterUserId,`${items.length} evidência(s) enviada(s) na abertura.`);
  let row = getReport(guild.id, id);
  const thread = await forum.threads.create({
    name: cut(`${code(id)} • denúncia de player`, 90),
    message: { embeds: [staffEmbed(row)], components: staffButtons(row), allowedMentions: { parse: [] } },
    reason: `Denúncia criada por ${reporterUserId}`
  }).catch(() => null);
  if (!thread) {
    db.prepare(`DELETE FROM report_evidence WHERE guild_id=? AND report_id=?`).run(String(guild.id), id);
    db.prepare(`DELETE FROM report_events WHERE guild_id=? AND report_id=?`).run(String(guild.id), id);
    db.prepare(`DELETE FROM player_reports WHERE guild_id=? AND id=?`).run(String(guild.id), id);
    throw new Error("Não consegui criar o tópico privado da denúncia. Avise a Staff para conferir as permissões do bot.");
  }
  db.prepare(`UPDATE player_reports SET forum_thread_id=?, updated_at=? WHERE guild_id=? AND id=?`).run(String(thread.id), now(), String(guild.id), id);
  row = getReport(guild.id, id);
  const dmOk = await notifyReporter(guild, row, "📩 Denúncia enviada", "Sua denúncia foi recebida e enviada de forma privada para a Staff. Você será avisado quando houver atualizações.", "primary", true);
  return { report: row, threadId: thread.id, dmOk };
}
async function addEvidence(guild, reportId, actorId, content, attachmentUrl = "", attachmentName = "") {
  const row = getReport(guild.id, reportId);
  if (!row) throw new Error("Denúncia não encontrada.");
  const isReporter = String(row.reporter_user_id) === String(actorId);
  const member = guild.members.cache.get(String(actorId)) || await guild.members.fetch(String(actorId)).catch(() => null);
  if (!isReporter && !canManageReports(member)) throw new Error("Você não pode adicionar evidências nesta denúncia.");
  if (row.closed_at) throw new Error("Essa denúncia já foi encerrada.");
  const pieces = [];
  if (String(content || "").trim()) pieces.push(cut(content, 1800));
  if (attachmentUrl) pieces.push(`📎 Arquivo: ${attachmentName || "evidência"} — ${attachmentUrl}`);
  if (!pieces.length) throw new Error("Envie um link, descrição ou arquivo de evidência.");
  for (const piece of pieces) db.prepare(`INSERT INTO report_evidence (guild_id,report_id,content,added_by,created_at) VALUES (?,?,?,?,?)`).run(String(guild.id), Number(reportId), piece, String(actorId), now());
  if (isReporter && row.status === "EVIDENCIA") db.prepare(`UPDATE player_reports SET status='ANALISE',updated_at=? WHERE guild_id=? AND id=?`).run(now(), String(guild.id), Number(reportId));
  const updated = getReport(guild.id, reportId);
  await updateForumPost(guild, updated);
  return updated;
}
async function claimReport(guild, id, staffId) {
  const row = getReport(guild.id, id); if (!row) throw new Error("Denúncia não encontrada.");
  if (row.closed_at) throw new Error("Essa denúncia já foi encerrada.");
  if (row.assigned_staff_id && row.assigned_staff_id !== String(staffId)) throw new Error("Essa denúncia já foi assumida por outro membro da Staff.");
  db.prepare(`UPDATE player_reports SET assigned_staff_id=COALESCE(assigned_staff_id,?),status=CASE WHEN status='PENDENTE' THEN 'ANALISE' ELSE status END,updated_at=? WHERE guild_id=? AND id=?`).run(String(staffId), now(), String(guild.id), Number(id));
  const updated = getReport(guild.id, id); await updateForumPost(guild, updated); await notifyReporter(guild, updated, "🔍 Denúncia assumida", "Um membro da Staff assumiu sua denúncia e iniciou a análise.", "warning"); return updated;
}
async function reviewReport(guild, id, staffId) {
  const row = getReport(guild.id, id); if (!row) throw new Error("Denúncia não encontrada."); if (row.closed_at) throw new Error("Essa denúncia já foi encerrada.");
  db.prepare(`UPDATE player_reports SET status='ANALISE',assigned_staff_id=COALESCE(assigned_staff_id,?),updated_at=? WHERE guild_id=? AND id=?`).run(String(staffId), now(), String(guild.id), Number(id));
  const updated = getReport(guild.id, id); await updateForumPost(guild, updated); await notifyReporter(guild, updated, "🟠 Denúncia em análise", "A Staff está analisando sua denúncia.", "warning"); return updated;
}
async function requestEvidence(guild, id, staffId, message) {
  const row = getReport(guild.id, id); if (!row) throw new Error("Denúncia não encontrada."); if (row.closed_at) throw new Error("Essa denúncia já foi encerrada.");
  const note = cut(message, 1000) || "A Staff solicitou evidências adicionais.";
  db.prepare(`UPDATE player_reports SET status='EVIDENCIA',assigned_staff_id=COALESCE(assigned_staff_id,?),staff_note=?,updated_at=? WHERE guild_id=? AND id=?`).run(String(staffId), note, now(), String(guild.id), Number(id));
  const updated = getReport(guild.id, id); await updateForumPost(guild, updated); await notifyReporter(guild, updated, "📎 Precisamos de mais evidências", note, "warning"); return updated;
}
async function decideReport(guild, id, staffId, decision, note = "") {
  const normalized = String(decision || "").toUpperCase();
  if (!["PROCEDENTE", "IMPROCEDENTE"].includes(normalized)) throw new Error("Decisão inválida.");
  const row = getReport(guild.id, id); if (!row) throw new Error("Denúncia não encontrada."); if (row.closed_at) throw new Error("Essa denúncia já foi encerrada.");
  const cleanNote = cut(note, 1000) || (normalized === "PROCEDENTE" ? "A denúncia foi considerada procedente após análise da Staff." : "Não foram encontradas evidências suficientes para prosseguir com a denúncia.");
  db.prepare(`UPDATE player_reports SET status=?,assigned_staff_id=COALESCE(assigned_staff_id,?),staff_note=?,updated_at=? WHERE guild_id=? AND id=?`).run(normalized, String(staffId), cleanNote, now(), String(guild.id), Number(id));
  const updated = getReport(guild.id, id); await updateForumPost(guild, updated); await notifyReporter(guild, updated, normalized === "PROCEDENTE" ? "✅ Denúncia procedente" : "❌ Denúncia improcedente", cleanNote, normalized === "PROCEDENTE" ? "success" : "error"); return updated;
}
async function closeReport(guild, id, staffId, note = "") {
  const row = getReport(guild.id, id); if (!row) throw new Error("Denúncia não encontrada."); if (row.closed_at) throw new Error("Essa denúncia já foi encerrada.");
  const finalNote = cut(note, 1000) || row.staff_note || "Caso encerrado pela Staff.";
  db.prepare(`UPDATE player_reports SET closed_at=?,closed_by=?,staff_note=?,updated_at=? WHERE guild_id=? AND id=?`).run(now(), String(staffId), finalNote, now(), String(guild.id), Number(id)); logReportEvent(guild.id,id,'closed',staffId,finalNote);
  const updated = getReport(guild.id, id); await updateForumPost(guild, updated); await notifyReporter(guild, updated, "🔒 Denúncia encerrada", "A análise da sua denúncia foi encerrada pela Staff.", toneFor(updated.status)); return updated;
}
async function punishFromReport(guild, id, staffId, { typeLabel, reason, duration, details }) {
  const row = getReport(guild.id, id); if (!row) throw new Error("Denúncia não encontrada.");
  if (row.closed_at) throw new Error("Essa denúncia já foi encerrada.");
  if (row.status !== "PROCEDENTE") throw new Error("Marque a denúncia como Procedente antes de gerar uma punição.");
  if (row.punishment_id) throw new Error(`Esta denúncia já está ligada à punição ${punishmentSystem.code(row.punishment_id)}.`);
  const evidence = evidenceFor(guild.id, id).map(item => item.content).join("\n");
  const result = await punishmentSystem.createPunishment(guild, {
    targetUserId: row.target_user_id,
    typeKey: "OTHER",
    typeLabel: cut(typeLabel, 100) || "Punição por denúncia",
    reason: cut(reason, 300) || row.reason,
    details: cut(details, 1800) || `${row.details}\n\nOrigem: ${code(row.id)}`,
    duration,
    evidence: [`Origem: ${code(row.id)}`, evidence].filter(Boolean).join("\n"),
    staffId: String(staffId)
  });
  db.prepare(`UPDATE player_reports SET punishment_id=?,closed_at=?,closed_by=?,staff_note=?,updated_at=? WHERE guild_id=? AND id=?`).run(result.punishment.id, now(), String(staffId), `Denúncia procedente. Medidas administrativas aplicadas pela Staff.`, now(), String(guild.id), Number(id)); logReportEvent(guild.id,id,'punishment.created',staffId,punishmentSystem.code(result.punishment.id));
  const updated = getReport(guild.id, id); await updateForumPost(guild, updated); await notifyReporter(guild, updated, "✅ Denúncia concluída", "Sua denúncia foi considerada procedente e a Staff tomou as medidas necessárias.", "success");
  return { report: updated, punishment: result.punishment, punishmentDmOk: result.dmOk };
}
async function publishPanel(guild, channelId) {
  const channel = await resolveTextChannel(guild, channelId || getSettings(guild.id).panel_channel_id);
  if (!channel) throw new Error("Escolha um canal de texto válido para publicar o painel de denúncias.");
  const message = await channel.send({ embeds: [panelEmbed(guild.id)], components: panelComponents(), allowedMentions: { parse: [] } });
  updateSettings(guild.id, { panelChannelId: channel.id, panelMessageId: message.id });
  return { channelId: channel.id, messageId: message.id };
}

function createReportModal(targetId, token = "") {
  const suffix = token || String(targetId);
  return new ModalBuilder().setCustomId(`report:new-submit:${suffix}`).setTitle("Denunciar player").addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Motivo da denúncia").setStyle(TextInputStyle.Short).setPlaceholder("Ex.: Anti-RP, RDM, abuso de bug...").setMaxLength(300).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("details").setLabel("O que aconteceu?").setStyle(TextInputStyle.Paragraph).setPlaceholder("Explique os fatos de forma objetiva.").setMaxLength(1800).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("place_time").setLabel("Local e horário aproximado").setStyle(TextInputStyle.Short).setPlaceholder("Ex.: Telhado da escola, por volta de 20:30").setMaxLength(500).setRequired(false)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("witnesses").setLabel("Testemunhas (opcional)").setStyle(TextInputStyle.Short).setPlaceholder("Nomes, IDs ou menções").setMaxLength(500).setRequired(false)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("evidence").setLabel("Evidências / links (opcional)").setStyle(TextInputStyle.Paragraph).setPlaceholder("Links de prints, vídeos ou outras evidências.").setMaxLength(1800).setRequired(false))
  );
}
function evidenceModal() {
  return new ModalBuilder().setCustomId("report:evidence-submit").setTitle("Enviar evidência").addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("protocol").setLabel("Protocolo da denúncia").setStyle(TextInputStyle.Short).setPlaceholder("DEN-0042").setMaxLength(30).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("evidence").setLabel("Nova evidência").setStyle(TextInputStyle.Paragraph).setPlaceholder("Cole o link do print/vídeo ou descreva a evidência.").setMaxLength(1800).setRequired(true))
  );
}
function requestEvidenceModal(row) {
  return new ModalBuilder().setCustomId(`report:request-submit:${row.id}`).setTitle(`Pedir evidência • ${code(row.id)}`).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("message").setLabel("O que o denunciante precisa enviar?").setStyle(TextInputStyle.Paragraph).setPlaceholder("Ex.: Envie um vídeo mostrando o momento anterior ao ocorrido.").setMaxLength(1000).setRequired(true))
  );
}
function decisionModal(row, decision) {
  const procedent = decision === "PROCEDENTE";
  return new ModalBuilder().setCustomId(`report:decision-submit:${row.id}:${decision}`).setTitle(`${procedent ? "Procedente" : "Improcedente"} • ${code(row.id)}`).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("note").setLabel(procedent ? "Observação da decisão" : "Motivo / observação").setStyle(TextInputStyle.Paragraph).setPlaceholder(procedent ? "Explique brevemente a conclusão da Staff." : "Explique por que a denúncia foi considerada improcedente.").setMaxLength(1000).setRequired(!procedent))
  );
}
function punishModal(row) {
  return new ModalBuilder().setCustomId(`report:punish-submit:${row.id}`).setTitle(`Punir • ${code(row.id)}`).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("type").setLabel("Tipo da punição").setStyle(TextInputStyle.Short).setPlaceholder("Ex.: Ban IN-RP").setMaxLength(100).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Motivo").setStyle(TextInputStyle.Short).setValue(cut(row.reason, 300)).setMaxLength(300).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("duration").setLabel("Duração").setStyle(TextInputStyle.Short).setPlaceholder("Ex.: 1d, 12h ou permanente").setMaxLength(80).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("details").setLabel("Descrição da punição").setStyle(TextInputStyle.Paragraph).setValue(cut(`${row.details}\n\nOrigem: ${code(row.id)}`, 1800)).setMaxLength(1800).setRequired(true))
  );
}
function closeModal(row) {
  return new ModalBuilder().setCustomId(`report:close-submit:${row.id}`).setTitle(`Encerrar • ${code(row.id)}`).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("note").setLabel("Observação final (opcional)").setStyle(TextInputStyle.Paragraph).setPlaceholder("Ex.: Caso concluído e arquivado.").setMaxLength(1000).setRequired(false))
  );
}
function mineEmbed(guildId, userId) {
  const rows = reportsForUser(guildId, userId, 15);
  const embed = new EmbedBuilder().setTitle("📂・MINHAS DENÚNCIAS").setDescription(rows.length ? rows.map(row => `**${code(row.id)}** — ${statusLabel(row.status, row.closed_at)}\n> ${cut(row.reason, 180)}\n-# ${timestamp(row.created_at)}`).join("\n\n").slice(0, 3900) : "Você ainda não enviou nenhuma denúncia neste servidor.");
  return decorate(embed, guildId, "primary");
}
function helpEmbed(guildId) {
  const settings = getSettings(guildId);
  const embed = new EmbedBuilder().setTitle("❓・COMO FUNCIONAM AS DENÚNCIAS").setDescription([
    settings.help_text,
    "",
    "### Fluxo",
    "1. Clique em **Denunciar player** e escolha a pessoa.",
    "2. Explique o ocorrido e envie evidências.",
    "3. A Staff recebe um protocolo privado no fórum de análise.",
    "4. Você recebe atualizações por DM conforme o caso avança.",
    "5. Se pedirem novas evidências, use **Enviar evidência** ou `/denuncia evidencia`.",
    "",
    "🔒 O denunciado não recebe o nome de quem denunciou por este sistema."
  ].join("\n"));
  return decorate(embed, guildId, "primary");
}

const data = new SlashCommandBuilder()
  .setName("denuncia")
  .setDescription("Painel e acompanhamento do sistema de denúncias.")
  .addSubcommand(sub => sub.setName("painel").setDescription("Publica o painel de denúncias.").addChannelOption(option => option.setName("canal").setDescription("Canal onde o painel será publicado").addChannelTypes(ChannelType.GuildText).setRequired(false)))
  .addSubcommand(sub => sub.setName("criar").setDescription("Abre uma denúncia diretamente.").addUserOption(option => option.setName("usuario").setDescription("Jogador denunciado").setRequired(true)).addAttachmentOption(option => option.setName("evidencia").setDescription("Print ou arquivo inicial (opcional)").setRequired(false)))
  .addSubcommand(sub => sub.setName("evidencia").setDescription("Adiciona evidência a uma denúncia sua.").addStringOption(option => option.setName("protocolo").setDescription("Ex.: DEN-0042").setRequired(true)).addAttachmentOption(option => option.setName("arquivo").setDescription("Print, vídeo ou arquivo").setRequired(false)).addStringOption(option => option.setName("texto").setDescription("Link ou observação complementar").setMaxLength(1000).setRequired(false)))
  .addSubcommand(sub => sub.setName("minhas").setDescription("Mostra suas denúncias e status."));

async function execute(interaction) {
  if (!interaction.guild) return interaction.reply({ content: "❌ Use este comando dentro de um servidor.", flags: MessageFlags.Ephemeral });
  const sub = interaction.options.getSubcommand();
  if (sub === "painel") {
    if (!canManageReports(interaction.member)) return interaction.reply({ content: "❌ Você não possui permissão para publicar o painel de denúncias.", flags: MessageFlags.Ephemeral });
    const channel = interaction.options.getChannel("canal") || interaction.channel;
    try { const published = await publishPanel(interaction.guild, channel?.id); return interaction.reply({ content: `✅ Painel de denúncias publicado em <#${published.channelId}>.`, flags: MessageFlags.Ephemeral }); }
    catch (error) { return interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); }
  }
  if (sub === "minhas") return interaction.reply({ embeds: [mineEmbed(interaction.guildId, interaction.user.id)], flags: MessageFlags.Ephemeral });
  if (sub === "evidencia") {
    const id = parseProtocol(interaction.options.getString("protocolo", true));
    const attachment = interaction.options.getAttachment("arquivo", false);
    const text = interaction.options.getString("texto", false) || "";
    try { const updated = await addEvidence(interaction.guild, id, interaction.user.id, text, attachment?.url || "", attachment?.name || ""); return interaction.reply({ content: `📎 Evidência adicionada à **${code(updated.id)}**. A Staff já consegue vê-la no tópico.`, flags: MessageFlags.Ephemeral }); }
    catch (error) { return interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); }
  }
  if (sub === "criar") {
    const target = interaction.options.getUser("usuario", true);
    const attachment = interaction.options.getAttachment("evidencia", false);
    if (target.bot || target.id === interaction.user.id) return interaction.reply({ content: "❌ Escolha outro jogador válido para denunciar.", flags: MessageFlags.Ephemeral });
    try { enforceReporterLimits(interaction.guildId, interaction.user.id); }
    catch (error) { return interaction.reply({ content: `⚠️ ${error.message}`, flags: MessageFlags.Ephemeral }); }
    const token = crypto.randomBytes(6).toString("hex");
    pendingCreates.set(token, { guildId: interaction.guildId, reporterId: interaction.user.id, targetId: target.id, attachmentUrl: attachment?.url || "", attachmentName: attachment?.name || "", createdAt: now() });
    setTimeout(() => pendingCreates.delete(token), 10 * 60 * 1000).unref?.();
    return interaction.showModal(createReportModal(target.id, token));
  }
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("report:")) return false;
  if (!interaction.guild) return false;
  if (id === "report:new") {
    try { enforceReporterLimits(interaction.guildId, interaction.user.id); }
    catch (error) { await interaction.reply({ content: `⚠️ ${error.message}`, flags: MessageFlags.Ephemeral }); return true; }
    const menu = new UserSelectMenuBuilder().setCustomId("report:target").setPlaceholder("Selecione o jogador que deseja denunciar").setMinValues(1).setMaxValues(1);
    await interaction.reply({ content: "🚨 **Quem você deseja denunciar?**\nA seleção e a denúncia serão visíveis somente para você e para a Staff.", components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral }); return true;
  }
  if (id === "report:mine") { await interaction.reply({ embeds: [mineEmbed(interaction.guildId, interaction.user.id)], flags: MessageFlags.Ephemeral }); return true; }
  if (id === "report:evidence") { await interaction.showModal(evidenceModal()); return true; }
  if (id === "report:help") { await interaction.reply({ embeds: [helpEmbed(interaction.guildId)], flags: MessageFlags.Ephemeral }); return true; }
  if (!canManageReports(interaction.member)) { await interaction.reply({ content: "❌ Sem permissão para gerenciar denúncias.", flags: MessageFlags.Ephemeral }); return true; }
  const match = id.match(/^report:(claim|review|request|procedent|improcedent|punish|close):(\d+)$/);
  if (!match) return false;
  const row = getReport(interaction.guildId, Number(match[2]));
  if (!row) { await interaction.reply({ content: "❌ Denúncia não encontrada.", flags: MessageFlags.Ephemeral }); return true; }
  try {
    if (match[1] === "claim") { await claimReport(interaction.guild, row.id, interaction.user.id); await interaction.reply({ content: `🔍 Você assumiu **${code(row.id)}**. O denunciante foi avisado por DM.`, flags: MessageFlags.Ephemeral }); }
    else if (match[1] === "review") { await reviewReport(interaction.guild, row.id, interaction.user.id); await interaction.reply({ content: `🟠 **${code(row.id)}** está em análise.`, flags: MessageFlags.Ephemeral }); }
    else if (match[1] === "request") await interaction.showModal(requestEvidenceModal(row));
    else if (match[1] === "procedent") await interaction.showModal(decisionModal(row, "PROCEDENTE"));
    else if (match[1] === "improcedent") await interaction.showModal(decisionModal(row, "IMPROCEDENTE"));
    else if (match[1] === "punish") await interaction.showModal(punishModal(row));
    else if (match[1] === "close") await interaction.showModal(closeModal(row));
  } catch (error) { if (!interaction.replied && !interaction.deferred) await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); }
  return true;
}

async function handleSelectMenu(interaction) {
  if (String(interaction.customId || "") !== "report:target") return false;
  if (!interaction.guild) return false;
  const targetId = String(interaction.values?.[0] || "");
  if (!targetId || targetId === interaction.user.id) { await interaction.reply({ content: "❌ Você não pode denunciar a si mesmo.", flags: MessageFlags.Ephemeral }); return true; }
  const target = await interaction.client.users.fetch(targetId).catch(() => null);
  if (!target || target.bot) { await interaction.reply({ content: "❌ Escolha um jogador válido.", flags: MessageFlags.Ephemeral }); return true; }
  try { enforceReporterLimits(interaction.guildId, interaction.user.id); }
  catch (error) { await interaction.reply({ content: `⚠️ ${error.message}`, flags: MessageFlags.Ephemeral }); return true; }
  await interaction.showModal(createReportModal(targetId));
  return true;
}

async function handleModal(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("report:")) return false;
  if (!interaction.guild) return false;
  if (id === "report:evidence-submit") {
    const reportId = parseProtocol(interaction.fields.getTextInputValue("protocol"));
    try { const updated = await addEvidence(interaction.guild, reportId, interaction.user.id, interaction.fields.getTextInputValue("evidence")); await interaction.reply({ content: `📎 Evidência adicionada à **${code(updated.id)}**.`, flags: MessageFlags.Ephemeral }); }
    catch (error) { await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); }
    return true;
  }
  const create = id.match(/^report:new-submit:([a-zA-Z0-9]+)$/);
  if (create) {
    let targetId = create[1]; let attachmentUrl = ""; let attachmentName = "";
    if (/^[a-f0-9]{12}$/.test(create[1]) && pendingCreates.has(create[1])) {
      const pending = pendingCreates.get(create[1]); pendingCreates.delete(create[1]);
      if (!pending || pending.guildId !== interaction.guildId || pending.reporterId !== interaction.user.id || (now() - pending.createdAt) > 10 * 60 * 1000) { await interaction.reply({ content: "❌ Este formulário expirou. Tente novamente.", flags: MessageFlags.Ephemeral }); return true; }
      targetId = pending.targetId; attachmentUrl = pending.attachmentUrl; attachmentName = pending.attachmentName;
    }
    try {
      const result = await createReport(interaction.guild, {
        reporterUserId: interaction.user.id, targetUserId: targetId,
        reason: interaction.fields.getTextInputValue("reason"), details: interaction.fields.getTextInputValue("details"),
        placeTime: interaction.fields.getTextInputValue("place_time"), witnesses: interaction.fields.getTextInputValue("witnesses"), evidence: interaction.fields.getTextInputValue("evidence"),
        attachmentUrl, attachmentName
      });
      await interaction.reply({ content: [`✅ Denúncia enviada com sucesso.`, `🆔 **Protocolo:** \`${code(result.report.id)}\``, `📩 ${result.dmOk ? "Também enviei a confirmação por DM." : "Não consegui enviar a DM, mas sua denúncia foi registrada."}`].join("\n"), flags: MessageFlags.Ephemeral });
    } catch (error) { await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); }
    return true;
  }
  if (!canManageReports(interaction.member)) { await interaction.reply({ content: "❌ Sem permissão para gerenciar denúncias.", flags: MessageFlags.Ephemeral }); return true; }
  const request = id.match(/^report:request-submit:(\d+)$/);
  if (request) { try { const row = await requestEvidence(interaction.guild, Number(request[1]), interaction.user.id, interaction.fields.getTextInputValue("message")); await interaction.reply({ content: `📩 Evidência solicitada em **${code(row.id)}** e denunciante avisado.`, flags: MessageFlags.Ephemeral }); } catch (error) { await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); } return true; }
  const decision = id.match(/^report:decision-submit:(\d+):(PROCEDENTE|IMPROCEDENTE)$/);
  if (decision) { try { const row = await decideReport(interaction.guild, Number(decision[1]), interaction.user.id, decision[2], interaction.fields.getTextInputValue("note")); await interaction.reply({ content: `${decision[2] === "PROCEDENTE" ? "✅" : "❌"} **${code(row.id)}** atualizada e denunciante avisado.`, flags: MessageFlags.Ephemeral }); } catch (error) { await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); } return true; }
  const punish = id.match(/^report:punish-submit:(\d+)$/);
  if (punish) { try { const result = await punishFromReport(interaction.guild, Number(punish[1]), interaction.user.id, { typeLabel: interaction.fields.getTextInputValue("type"), reason: interaction.fields.getTextInputValue("reason"), duration: interaction.fields.getTextInputValue("duration"), details: interaction.fields.getTextInputValue("details") }); await interaction.reply({ content: `🔨 Punição **${punishmentSystem.code(result.punishment.id)}** criada a partir de **${code(result.report.id)}**. O caso foi encerrado.`, flags: MessageFlags.Ephemeral }); } catch (error) { await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); } return true; }
  const close = id.match(/^report:close-submit:(\d+)$/);
  if (close) { try { const row = await closeReport(interaction.guild, Number(close[1]), interaction.user.id, interaction.fields.getTextInputValue("note")); await interaction.reply({ content: `🔒 **${code(row.id)}** encerrada.`, flags: MessageFlags.Ephemeral }); } catch (error) { await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral }); } return true; }
  return false;
}

module.exports = {
  data, execute, handleButton, handleSelectMenu, handleModal,
  getSettings, updateSettings, getReport, listReports, reportsForUser, evidenceFor, eventsFor, agePriority,
  createReport, addEvidence, claimReport, reviewReport, requestEvidence, decideReport, closeReport, punishFromReport, publishPanel,
  code, statusLabel
};
