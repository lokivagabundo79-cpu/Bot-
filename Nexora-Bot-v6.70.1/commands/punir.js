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
  MessageFlags
} = require("discord.js");

const { resolveDatabasePath } = require("../utils/database-path");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { getChannelId } = require("../utils/guild-customization");
const { appearanceFor, applyModuleAppearance } = require("../utils/module-appearance");

const DB_PATH = resolveDatabasePath();
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS punishment_settings (
  guild_id TEXT PRIMARY KEY,
  forum_channel_id TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS punishments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  type_key TEXT NOT NULL,
  type_label TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  duration_label TEXT NOT NULL,
  duration_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'ATIVA',
  staff_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER,
  revoked_by TEXT,
  revocation_reason TEXT,
  forum_channel_id TEXT,
  forum_thread_id TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS punishment_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  punishment_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  added_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS punishment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  punishment_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  actor_id TEXT,
  details TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_punishment_events_case ON punishment_events(guild_id, punishment_id, created_at);
CREATE INDEX IF NOT EXISTS idx_punishments_guild_status ON punishments(guild_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_punishments_target ON punishments(guild_id, target_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_punishment_evidence_case ON punishment_evidence(guild_id, punishment_id, created_at);
`);

const pendingCreates = new Map();

const TYPE_LABELS = Object.freeze({
  WARNING: "Advertência",
  KICK: "Kick",
  BAN_OOC: "Ban OOC",
  BAN_IRP: "Ban IN-RP",
  SUSPENSION: "Suspensão",
  OTHER: "Outro"
});

function now() { return Date.now(); }
function code(id) { return `PUN-${String(id).padStart(4, "0")}`; }
function cut(value, max = 1000) {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}
function canManagePunishments(member) {
  return canManage(member) || hasNexoraPermission(member, "punishments.manage") || hasNexoraPermission(member, "moderation.manage");
}
function style(guildId) { return appearanceFor(guildId, "punishments"); }
function emoji(guildId, fallback = "🔨") { return style(guildId).emoji || fallback; }
function decorate(embed, guildId, tone = "primary", options = {}) {
  applyModuleAppearance(embed, guildId, "punishments", { tone, ...options });
  const current = style(guildId);
  if (current.authorName) embed.setAuthor({ name: current.authorName.slice(0, 256) });
  return embed;
}
function getSettings(guildId) {
  const row = db.prepare(`SELECT * FROM punishment_settings WHERE guild_id=?`).get(String(guildId)) || {};
  return { ...row, guild_id:String(guildId), forum_channel_id:row.forum_channel_id || getChannelId(guildId, "punishments_forum", null) || null };
}
function updateSettings(guildId, patch = {}) {
  const current = getSettings(guildId) || {};
  const forumChannelId = Object.prototype.hasOwnProperty.call(patch, "forumChannelId") ? (patch.forumChannelId || null) : (current.forum_channel_id || null);
  db.prepare(`
    INSERT INTO punishment_settings (guild_id, forum_channel_id, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET forum_channel_id=excluded.forum_channel_id, updated_at=excluded.updated_at
  `).run(String(guildId), forumChannelId, now());
  return getSettings(guildId);
}
function getPunishment(guildId, id) {
  return db.prepare(`SELECT * FROM punishments WHERE guild_id=? AND id=? LIMIT 1`).get(String(guildId), Number(id)) || null;
}
function evidenceFor(guildId, punishmentId) {
  return db.prepare(`SELECT * FROM punishment_evidence WHERE guild_id=? AND punishment_id=? ORDER BY created_at ASC`).all(String(guildId), Number(punishmentId));
}
function listPunishments(guildId, status = "", limit = 150) {
  const normalized = String(status || "").trim().toUpperCase();
  const safeLimit = Math.max(1, Math.min(300, Number(limit) || 150));
  if (["ATIVA", "EXPIRADA", "REVOGADA"].includes(normalized)) {
    return db.prepare(`SELECT * FROM punishments WHERE guild_id=? AND status=? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), normalized, safeLimit);
  }
  return db.prepare(`SELECT * FROM punishments WHERE guild_id=? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), safeLimit);
}
function historyFor(guildId, userId, limit = 20) {
  return db.prepare(`SELECT * FROM punishments WHERE guild_id=? AND target_user_id=? ORDER BY created_at DESC LIMIT ?`).all(String(guildId), String(userId), Math.max(1, Math.min(50, Number(limit) || 20)));
}
function eventsFor(guildId, punishmentId, limit = 40) {
  return db.prepare(`SELECT * FROM punishment_events WHERE guild_id=? AND punishment_id=? ORDER BY created_at DESC,id DESC LIMIT ?`).all(String(guildId), Number(punishmentId), Math.max(1,Math.min(100,Number(limit)||40)));
}
function logEvent(guildId, punishmentId, eventType, actorId = null, details = '') {
  db.prepare(`INSERT INTO punishment_events (guild_id,punishment_id,event_type,actor_id,details,created_at) VALUES (?,?,?,?,?,?)`).run(String(guildId),Number(punishmentId),String(eventType),actorId?String(actorId):null,cut(details,1800)||null,now());
}
function recurrenceStats(guildId, userId, excludeId = null) {
  const at=now();
  const row=db.prepare(`SELECT
    SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS d30,
    SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS d90,
    COUNT(*) AS total
    FROM punishments WHERE guild_id=? AND target_user_id=? AND (? IS NULL OR id!=?)`).get(at-30*86400000,at-90*86400000,String(guildId),String(userId),excludeId==null?null:Number(excludeId),excludeId==null?null:Number(excludeId)) || {};
  return { d30:Number(row.d30||0), d90:Number(row.d90||0), total:Number(row.total||0) };
}

function parseDuration(raw) {
  const original = String(raw || "").trim();
  const normalized = original.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");
  if (!normalized) throw new Error("Informe a duração da punição.");
  if (["permanente", "permanent", "perm", "infinito", "indefinido"].includes(normalized)) {
    return { label: "Permanente", ms: null, expiresAt: null };
  }
  const unitMs = { m:60000, min:60000, minuto:60000, minutos:60000, h:3600000, hora:3600000, horas:3600000, d:86400000, dia:86400000, dias:86400000, w:604800000, semana:604800000, semanas:604800000 };
  const re = /(\d+(?:[.,]\d+)?)\s*(semanas?|w|dias?|d|horas?|h|minutos?|min|m)\b/gi;
  let total = 0; let match; let pieces = [];
  while ((match = re.exec(normalized))) {
    const num = Number(String(match[1]).replace(",", "."));
    const unit = String(match[2]).toLowerCase();
    const factor = unitMs[unit];
    if (Number.isFinite(num) && num > 0 && factor) { total += num * factor; pieces.push(match[0]); }
  }
  if (!total || total < 60000) throw new Error("Duração inválida. Use por exemplo `30m`, `12h`, `1d`, `3 dias`, `1 semana` ou `permanente`.");
  if (total > 3650 * 86400000) throw new Error("A duração máxima é de 10 anos. Para algo sem prazo, use `permanente`.");
  return { label: cut(original, 80), ms: Math.round(total), expiresAt: now() + Math.round(total) };
}

function statusLabel(status) {
  return { ATIVA:"🔴 Ativa", EXPIRADA:"🟢 Expirada", REVOGADA:"⚪ Revogada" }[status] || String(status || "—");
}
function toneFor(status) { return status === "ATIVA" ? "error" : status === "EXPIRADA" ? "success" : "warning"; }
function timestamp(ms, mode = "f") { return ms ? `<t:${Math.floor(Number(ms)/1000)}:${mode}>` : "—"; }
function durationText(row) {
  if (!row.expires_at) return "Permanente";
  if (row.status === "EXPIRADA") return `${row.duration_label} • expirou ${timestamp(row.expires_at, "R")}`;
  if (row.status === "REVOGADA") return row.duration_label;
  return `${row.duration_label} • termina ${timestamp(row.expires_at, "R")}`;
}
function evidenceText(guildId, id) {
  const rows = evidenceFor(guildId, id);
  if (!rows.length) return "Nenhuma evidência adicionada.";
  return cut(rows.map((item, index) => `${index + 1}. ${item.content}`).join("\n"), 1024);
}
function punishmentEmbed(row) {
  const embed = new EmbedBuilder()
    .setTitle(`${emoji(row.guild_id)}・PUNIÇÃO • ${code(row.id)}`)
    .setDescription([
      `👤 **Membro:** <@${row.target_user_id}>`,
      `🧾 **Tipo:** ${row.type_label}`,
      `📋 **Status:** ${statusLabel(row.status)}`,
      `⏱️ **Duração:** ${durationText(row)}`,
      `🛡️ **Aplicada por:** <@${row.staff_id}>`,
      `📅 **Aplicada em:** ${timestamp(row.created_at)}`,
      "",
      "### 📌 MOTIVO",
      cut(row.reason, 1800),
      row.details ? `\n### 📝 OCORRIDO\n${cut(row.details, 1800)}` : ""
    ].filter(Boolean).join("\n"));
  const recurrence = recurrenceStats(row.guild_id, row.target_user_id, row.id);
  embed.addFields(
    { name:"🔁 Reincidência", value: recurrence.total ? `30 dias: **${recurrence.d30}** • 90 dias: **${recurrence.d90}** • Histórico anterior: **${recurrence.total}**` : "Nenhuma punição anterior registrada.", inline:false },
    { name:"📎 Evidências", value:evidenceText(row.guild_id, row.id), inline:false }
  );
  if (row.status === "REVOGADA") {
    embed.addFields({ name:"🔓 Revogação", value:[row.revocation_reason || "Sem motivo informado.", row.revoked_by ? `Por <@${row.revoked_by}>` : "", row.revoked_at ? timestamp(row.revoked_at) : ""].filter(Boolean).join(" • ").slice(0,1024), inline:false });
  }
  return decorate(embed, row.guild_id, toneFor(row.status));
}
function punishmentButtons(row) {
  const locked = row.status !== "ATIVA";
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`punishment:evidence:${row.id}`).setLabel("Adicionar evidência").setEmoji("📎").setStyle(ButtonStyle.Secondary).setDisabled(locked),
    new ButtonBuilder().setCustomId(`punishment:edit:${row.id}`).setLabel("Editar").setEmoji("✏️").setStyle(ButtonStyle.Secondary).setDisabled(locked),
    new ButtonBuilder().setCustomId(`punishment:revoke:${row.id}`).setLabel("Revogar punição").setEmoji("🔓").setStyle(ButtonStyle.Danger).setDisabled(locked),
    new ButtonBuilder().setCustomId(`punishment:history:${row.target_user_id}`).setLabel("Histórico").setEmoji("📜").setStyle(ButtonStyle.Primary)
  )];
}

async function resolveForum(guild, id) {
  if (!id) return null;
  const channel = guild.channels.cache.get(String(id)) || await guild.channels.fetch(String(id)).catch(() => null);
  return channel?.type === ChannelType.GuildForum ? channel : null;
}
async function updateForumPost(guild, row) {
  if (!row?.forum_thread_id) return false;
  const thread = guild.channels.cache.get(String(row.forum_thread_id)) || await guild.channels.fetch(String(row.forum_thread_id)).catch(() => null);
  if (!thread?.isThread?.()) return false;
  const starter = await thread.fetchStarterMessage().catch(() => null);
  if (!starter) return false;
  await starter.edit({ embeds:[punishmentEmbed(row)], components:punishmentButtons(row) }).catch(() => null);
  return true;
}
async function notifyTarget(guild, row, kind = "created") {
  const user = await guild.client.users.fetch(String(row.target_user_id)).catch(() => null);
  if (!user) return false;
  const titles = { created:"🔨 Você recebeu uma punição", edited:"✏️ Sua punição foi atualizada", revoked:"🔓 Sua punição foi revogada", expired:"🟢 Sua punição expirou" };
  const descriptions = { created:"Uma punição foi registrada pela Staff.", edited:"A Staff atualizou as informações da sua punição.", revoked:"A Staff revogou sua punição antes do prazo.", expired:"O prazo da sua punição terminou." };
  const tone = kind === "expired" ? "success" : kind === "revoked" ? "warning" : "error";
  const embed = new EmbedBuilder().setTitle(titles[kind] || titles.created).setDescription([
    descriptions[kind] || descriptions.created,
    "",
    `🆔 **Caso:** \`${code(row.id)}\``,
    `🧾 **Tipo:** ${row.type_label}`,
    `📌 **Motivo:** ${cut(row.reason, 900)}`,
    `⏱️ **Duração:** ${durationText(row)}`,
    `📋 **Status:** ${statusLabel(row.status)}`
  ].join("\n"));
  decorate(embed, row.guild_id, tone);
  return user.send({ embeds:[embed] }).then(() => true).catch(() => false);
}

function refreshExpiredRows(guildId = null) {
  const at = now();
  if (guildId) {
    return db.prepare(`UPDATE punishments SET status='EXPIRADA', updated_at=? WHERE guild_id=? AND status='ATIVA' AND expires_at IS NOT NULL AND expires_at<=?`).run(at, String(guildId), at).changes;
  }
  return db.prepare(`UPDATE punishments SET status='EXPIRADA', updated_at=? WHERE status='ATIVA' AND expires_at IS NOT NULL AND expires_at<=?`).run(at, at).changes;
}

async function expireDuePunishments(client) {
  const due = db.prepare(`SELECT * FROM punishments WHERE status='ATIVA' AND expires_at IS NOT NULL AND expires_at<=? ORDER BY expires_at ASC LIMIT 100`).all(now());
  for (const row of due) {
    const result = db.prepare(`UPDATE punishments SET status='EXPIRADA', updated_at=? WHERE id=? AND guild_id=? AND status='ATIVA'`).run(now(), row.id, row.guild_id);
    if (!result.changes) continue;
    const updated = getPunishment(row.guild_id, row.id);
    logEvent(row.guild_id,row.id,'expired','system','Prazo encerrado automaticamente.');
    const guild = client.guilds.cache.get(String(row.guild_id));
    if (!guild) continue;
    await updateForumPost(guild, updated).catch(() => null);
    await notifyTarget(guild, updated, "expired").catch(() => null);
  }
  return due.length;
}
let expiryTimer = null;
function startExpiryWatcher(client) {
  if (expiryTimer) return expiryTimer;
  expireDuePunishments(client).catch(() => null);
  expiryTimer = setInterval(() => expireDuePunishments(client).catch(() => null), 60 * 1000);
  expiryTimer.unref?.();
  return expiryTimer;
}

function createModal(token) {
  return new ModalBuilder().setCustomId(`punishment:new:${token}`).setTitle("Registrar punição").addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Motivo").setStyle(TextInputStyle.Short).setPlaceholder("Ex.: Anti-RP").setMaxLength(300).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("duration").setLabel("Duração").setStyle(TextInputStyle.Short).setPlaceholder("Presets: 1h, 6h, 12h, 1d, 3d, 7d, 30d ou permanente").setMaxLength(80).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("details").setLabel("O que aconteceu?").setStyle(TextInputStyle.Paragraph).setPlaceholder("Descreva o ocorrido de forma objetiva.").setMaxLength(1800).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("evidence").setLabel("Evidências (opcional)").setStyle(TextInputStyle.Paragraph).setPlaceholder("Links de prints, vídeos ou observações. Um por linha.").setMaxLength(1800).setRequired(false))
  );
}
function editModal(row) {
  return new ModalBuilder().setCustomId(`punishment:edit-submit:${row.id}`).setTitle(`Editar ${code(row.id)}`).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("type").setLabel("Tipo").setStyle(TextInputStyle.Short).setValue(cut(row.type_label,100)).setMaxLength(100).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Motivo").setStyle(TextInputStyle.Short).setValue(cut(row.reason,300)).setMaxLength(300).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("duration").setLabel("Duração").setStyle(TextInputStyle.Short).setValue(cut(row.duration_label,80)).setMaxLength(80).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("details").setLabel("Ocorrido").setStyle(TextInputStyle.Paragraph).setValue(cut(row.details || "Sem descrição adicional.",1800)).setMaxLength(1800).setRequired(true))
  );
}
function evidenceModal(row) {
  return new ModalBuilder().setCustomId(`punishment:evidence-submit:${row.id}`).setTitle(`Evidência • ${code(row.id)}`).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("evidence").setLabel("Nova evidência").setStyle(TextInputStyle.Paragraph).setPlaceholder("Cole o link do print/vídeo ou descreva a evidência.").setMaxLength(1800).setRequired(true))
  );
}
function revokeModal(row) {
  return new ModalBuilder().setCustomId(`punishment:revoke-submit:${row.id}`).setTitle(`Revogar ${code(row.id)}`).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Motivo da revogação").setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true))
  );
}

async function createPunishment(guild, { targetUserId, typeKey, typeLabel, reason, details, duration, evidence, attachmentUrl, attachmentName, staffId }) {
  const settings = getSettings(guild.id);
  const forum = await resolveForum(guild, settings?.forum_channel_id);
  if (!forum) throw new Error("Configure um Fórum de Punições na Dashboard antes de usar /punir.");
  const parsed = parseDuration(duration);
  const inserted = db.prepare(`
    INSERT INTO punishments (guild_id,target_user_id,type_key,type_label,reason,details,duration_label,duration_ms,status,staff_id,created_at,expires_at,forum_channel_id,updated_at)
    VALUES (?,?,?,?,?,?,?,?, 'ATIVA',?,?,?,?,?)
  `).run(String(guild.id), String(targetUserId), String(typeKey||"OTHER"), cut(typeLabel||TYPE_LABELS[typeKey]||"Outro",100), cut(reason,300), cut(details,1800)||null, parsed.label, parsed.ms, String(staffId), now(), parsed.expiresAt, forum.id, now());
  const id = Number(inserted.lastInsertRowid);
  logEvent(guild.id,id,'created',staffId,`Tipo: ${typeLabel||TYPE_LABELS[typeKey]||'Outro'} • Duração: ${parsed.label}`);
  if (String(evidence || "").trim()) {
    db.prepare(`INSERT INTO punishment_evidence (guild_id,punishment_id,content,added_by,created_at) VALUES (?,?,?,?,?)`).run(String(guild.id), id, cut(evidence,1800), String(staffId), now());
    logEvent(guild.id,id,'evidence.add',staffId,'Evidência adicionada na criação do caso.');
  }
  let row = getPunishment(guild.id, id);
  const thread = await forum.threads.create({
    name: cut(`${code(id)} • ${row.type_label}`, 90),
    message: { embeds:[punishmentEmbed(row)], components:punishmentButtons(row), allowedMentions:{ parse:[] }, ...(attachmentUrl ? { files:[{ attachment:attachmentUrl, name:cut(attachmentName || "evidencia", 120) }] } : {}) },
    reason: `Punição registrada por ${staffId}`
  }).catch(() => null);
  if (!thread) {
    db.prepare(`DELETE FROM punishment_evidence WHERE guild_id=? AND punishment_id=?`).run(String(guild.id), id);
    db.prepare(`DELETE FROM punishment_events WHERE guild_id=? AND punishment_id=?`).run(String(guild.id), id);
    db.prepare(`DELETE FROM punishments WHERE guild_id=? AND id=?`).run(String(guild.id), id);
    throw new Error("Não consegui criar o tópico no Fórum de Punições. Confira as permissões do bot.");
  }
  db.prepare(`UPDATE punishments SET forum_thread_id=?, updated_at=? WHERE guild_id=? AND id=?`).run(String(thread.id), now(), String(guild.id), id);
  row = getPunishment(guild.id, id);
  const dmOk = await notifyTarget(guild, row, "created");
  return { punishment:row, dmOk, threadId:thread.id };
}

async function revokePunishment(guild, id, actorId, reason) {
  await expireDuePunishments(guild.client);
  const row = getPunishment(guild.id, id);
  if (!row) throw new Error("Punição não encontrada.");
  if (row.status !== "ATIVA") throw new Error("Apenas punições ativas podem ser revogadas.");
  const cleanReason = cut(reason,1000);
  if (!cleanReason) throw new Error("Informe o motivo da revogação.");
  const result = db.prepare(`UPDATE punishments SET status='REVOGADA',revoked_at=?,revoked_by=?,revocation_reason=?,updated_at=? WHERE guild_id=? AND id=? AND status='ATIVA'`).run(now(), String(actorId), cleanReason, now(), String(guild.id), Number(id));
  if (!result.changes) throw new Error("A punição já foi alterada por outra pessoa.");
  const updated = getPunishment(guild.id,id);
  logEvent(guild.id,id,'revoked',actorId,cleanReason);
  await updateForumPost(guild,updated);
  const dmOk = await notifyTarget(guild,updated,"revoked");
  return { punishment:updated, dmOk };
}

const data = new SlashCommandBuilder()
  .setName("punir")
  .setDescription("Registra uma punição e cria o caso no Fórum de Punições.")
  .addUserOption(option => option.setName("usuario").setDescription("Pessoa que receberá a punição").setRequired(true))
  .addStringOption(option => option.setName("tipo").setDescription("Tipo de punição").setRequired(true)
    .addChoices(
      { name:"Advertência", value:"WARNING" },
      { name:"Kick", value:"KICK" },
      { name:"Ban OOC", value:"BAN_OOC" },
      { name:"Ban IN-RP", value:"BAN_IRP" },
      { name:"Suspensão (afastamento temporário)", value:"SUSPENSION" },
      { name:"Outro", value:"OTHER" }
    ))
  .addAttachmentOption(option => option.setName("evidencia").setDescription("Print ou arquivo de evidência (opcional)").setRequired(false));

async function execute(interaction) {
  if (!interaction.guild) return interaction.reply({ content:"❌ Use este comando dentro de um servidor.", flags:MessageFlags.Ephemeral });
  if (!canManagePunishments(interaction.member)) return interaction.reply({ content:"❌ Você não possui permissão para registrar punições.", flags:MessageFlags.Ephemeral });
  const target = interaction.options.getUser("usuario", true);
  if (target.bot) return interaction.reply({ content:"❌ Não é possível registrar punição para bots.", flags:MessageFlags.Ephemeral });
  const typeKey = interaction.options.getString("tipo", true);
  const attachment = interaction.options.getAttachment("evidencia", false);
  const settings = getSettings(interaction.guildId);
  const forum = await resolveForum(interaction.guild, settings?.forum_channel_id);
  if (!forum) return interaction.reply({ content:"❌ Configure o **Fórum de Punições** na Dashboard antes de usar `/punir`.", flags:MessageFlags.Ephemeral });
  const token = crypto.randomBytes(6).toString("hex");
  pendingCreates.set(token, { guildId:interaction.guildId, staffId:interaction.user.id, targetId:target.id, typeKey, attachmentUrl:attachment?.url || "", attachmentName:attachment?.name || "", createdAt:now() });
  setTimeout(() => pendingCreates.delete(token), 10 * 60 * 1000).unref?.();
  await interaction.showModal(createModal(token));
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("punishment:")) return false;
  if (!interaction.guild) return false;
  await expireDuePunishments(interaction.client);
  const history = id.match(/^punishment:history:(\d+)$/);
  if (history) {
    if (!canManagePunishments(interaction.member)) { await interaction.reply({content:"❌ Sem permissão.",flags:MessageFlags.Ephemeral}); return true; }
    const rows = historyFor(interaction.guildId, history[1], 15);
    const embed = new EmbedBuilder().setTitle(`📜・HISTÓRICO DE PUNIÇÕES`).setDescription(rows.length ? rows.map(row=>`**${code(row.id)} • ${row.type_label}** — ${statusLabel(row.status)}\n> ${cut(row.reason,220)}\n-# ${timestamp(row.created_at)} • ${durationText(row)}`).join("\n\n").slice(0,3900) : "✅ Nenhuma punição registrada para esta pessoa.");
    decorate(embed, interaction.guildId, rows.some(r=>r.status==="ATIVA")?"error":"primary");
    await interaction.reply({ embeds:[embed], flags:MessageFlags.Ephemeral }); return true;
  }
  if (!canManagePunishments(interaction.member)) { await interaction.reply({content:"❌ Sem permissão para gerenciar punições.",flags:MessageFlags.Ephemeral}); return true; }
  const match = id.match(/^punishment:(evidence|edit|revoke):(\d+)$/);
  if (!match) return false;
  const row = getPunishment(interaction.guildId, Number(match[2]));
  if (!row) { await interaction.reply({content:"❌ Punição não encontrada.",flags:MessageFlags.Ephemeral}); return true; }
  if (match[1] !== "history" && row.status !== "ATIVA") { await interaction.reply({content:"⚠️ Essa punição não está mais ativa.",flags:MessageFlags.Ephemeral}); return true; }
  if (match[1] === "evidence") await interaction.showModal(evidenceModal(row));
  if (match[1] === "edit") await interaction.showModal(editModal(row));
  if (match[1] === "revoke") await interaction.showModal(revokeModal(row));
  return true;
}

async function handleModal(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("punishment:")) return false;
  if (!interaction.guild) return false;
  if (!canManagePunishments(interaction.member)) { await interaction.reply({content:"❌ Sem permissão para gerenciar punições.",flags:MessageFlags.Ephemeral}); return true; }
  const create = id.match(/^punishment:new:([a-f0-9]{12})$/);
  if (create) {
    const pending = pendingCreates.get(create[1]);
    pendingCreates.delete(create[1]);
    if (!pending || pending.guildId !== interaction.guildId || pending.staffId !== interaction.user.id || (now() - pending.createdAt) > 10 * 60 * 1000) {
      await interaction.reply({content:"❌ Este formulário expirou. Use `/punir` novamente.",flags:MessageFlags.Ephemeral});
      return true;
    }
    try {
      const typedEvidence = interaction.fields.getTextInputValue("evidence").trim();
      const attachmentEvidence = pending.attachmentUrl ? `📎 Arquivo anexado ao tópico: ${pending.attachmentName || "evidência"}` : "";
      const result = await createPunishment(interaction.guild, {
        targetUserId:pending.targetId, typeKey:pending.typeKey, typeLabel:TYPE_LABELS[pending.typeKey] || "Outro",
        reason:interaction.fields.getTextInputValue("reason"), duration:interaction.fields.getTextInputValue("duration"),
        details:interaction.fields.getTextInputValue("details"), evidence:[attachmentEvidence,typedEvidence].filter(Boolean).join("\n"),
        attachmentUrl:pending.attachmentUrl, attachmentName:pending.attachmentName, staffId:interaction.user.id
      });
      await interaction.reply({ content:[`✅ **${code(result.punishment.id)}** registrada.`,`📚 Tópico: <#${result.threadId}>`,result.dmOk?"📩 Usuário avisado por DM.":"⚠️ Não consegui enviar DM ao usuário."].join("\n"), flags:MessageFlags.Ephemeral });
    } catch (error) { await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}); }
    return true;
  }
  const evidence = id.match(/^punishment:evidence-submit:(\d+)$/);
  if (evidence) {
    const row = getPunishment(interaction.guildId, Number(evidence[1]));
    if (!row || row.status !== "ATIVA") { await interaction.reply({content:"⚠️ Essa punição não está mais ativa.",flags:MessageFlags.Ephemeral}); return true; }
    const content = cut(interaction.fields.getTextInputValue("evidence"),1800);
    db.prepare(`INSERT INTO punishment_evidence (guild_id,punishment_id,content,added_by,created_at) VALUES (?,?,?,?,?)`).run(interaction.guildId,row.id,content,interaction.user.id,now());
    logEvent(interaction.guildId,row.id,'evidence.add',interaction.user.id,content);
    await updateForumPost(interaction.guild,getPunishment(interaction.guildId,row.id));
    await interaction.reply({content:`📎 Evidência adicionada em **${code(row.id)}**.`,flags:MessageFlags.Ephemeral}); return true;
  }
  const edit = id.match(/^punishment:edit-submit:(\d+)$/);
  if (edit) {
    const row = getPunishment(interaction.guildId,Number(edit[1]));
    if (!row || row.status !== "ATIVA") { await interaction.reply({content:"⚠️ Essa punição não está mais ativa.",flags:MessageFlags.Ephemeral}); return true; }
    try {
      const parsed = parseDuration(interaction.fields.getTextInputValue("duration"));
      db.prepare(`UPDATE punishments SET type_label=?,reason=?,details=?,duration_label=?,duration_ms=?,expires_at=?,updated_at=? WHERE guild_id=? AND id=? AND status='ATIVA'`).run(
        cut(interaction.fields.getTextInputValue("type"),100),cut(interaction.fields.getTextInputValue("reason"),300),cut(interaction.fields.getTextInputValue("details"),1800),parsed.label,parsed.ms,parsed.expiresAt,now(),interaction.guildId,row.id
      );
      const updated=getPunishment(interaction.guildId,row.id);logEvent(interaction.guildId,row.id,'edited',interaction.user.id,`Tipo: ${updated.type_label} • Duração: ${updated.duration_label}`);await updateForumPost(interaction.guild,updated);const dmOk=await notifyTarget(interaction.guild,updated,"edited");
      await interaction.reply({content:`✏️ **${code(row.id)}** atualizada.${dmOk?" Usuário avisado por DM.":" Não consegui enviar DM."}`,flags:MessageFlags.Ephemeral});
    } catch(error){await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral});}
    return true;
  }
  const revoke = id.match(/^punishment:revoke-submit:(\d+)$/);
  if (revoke) {
    try { const result=await revokePunishment(interaction.guild,Number(revoke[1]),interaction.user.id,interaction.fields.getTextInputValue("reason")); await interaction.reply({content:`🔓 **${code(result.punishment.id)}** revogada.${result.dmOk?" Usuário avisado por DM.":" Não consegui enviar DM."}`,flags:MessageFlags.Ephemeral}); }
    catch(error){await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral});}
    return true;
  }
  return false;
}

module.exports = {
  data, execute, handleButton, handleModal,
  getSettings, updateSettings, getPunishment, listPunishments, historyFor, evidenceFor, eventsFor, recurrenceStats,
  refreshExpiredRows, startExpiryWatcher, expireDuePunishments, revokePunishment, createPunishment,
  code, statusLabel, durationText
};
