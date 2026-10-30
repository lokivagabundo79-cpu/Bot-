require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags,
  ChannelType,
} = require('discord.js');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require("../utils/database-path");
const { getChannelId, getRoleId } = require("../utils/guild-customization");

const SERVER_COLOR = 0xFCD1D7;
const LEGACY_REPORT_CHANNEL_ID = String(process.env.BAN_REPORT_CHANNEL_ID || "").trim() || null;
const LEGACY_LOG_CHANNEL_ID = String(process.env.BAN_LOG_CHANNEL_ID || "").trim() || null;
const LEGACY_STAFF_ROLE_ID = String(process.env.BAN_STAFF_ROLE_ID || "").trim() || null;

const DB_PATH = resolveDatabasePath();

const DB_DIR = path.dirname(DB_PATH);
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS pv_ban_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  reporter_user_id TEXT NOT NULL,
  accused_user_id TEXT NOT NULL,
  description TEXT NOT NULL,
  proof_url TEXT NOT NULL,
  proof_name TEXT,
  status TEXT NOT NULL DEFAULT 'PENDENTE',
  report_channel_id TEXT,
  report_message_id TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT,
  review_reason TEXT,
  banned_at INTEGER,
  banned_by TEXT,
  unbanned_at INTEGER,
  unbanned_by TEXT,
  unban_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_pv_reports_guild
ON pv_ban_reports(guild_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_pv_reports_accused
ON pv_ban_reports(guild_id, accused_user_id, created_at);

CREATE TABLE IF NOT EXISTS pv_ban_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  case_id INTEGER,
  action TEXT NOT NULL,
  target_user_id TEXT,
  staff_user_id TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL
);
`);

const now = () => Date.now();
const discordTime = (ms, style = 'f') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const caseCode = (id) => `PV-${String(id).padStart(4, '0')}`;

function statusText(status) {
  return {
    PENDENTE: '🟡 Aguardando análise',
    BANIDO: '🔨 Banido',
    ABSOLVIDO: '✅ Absolvido',
    ARQUIVADO: '📁 Arquivado',
    DESBANIDO: '🔓 Desbanido',
  }[status] || status;
}

const { hasNexoraPermission } = require("../utils/permissions");

function isStaff(member) {
  if (!member) return false;
  if (hasNexoraPermission(member, "moderation.manage")) return true;
  if (member.permissions?.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions?.has(PermissionFlagsBits.BanMembers)) return true;

  const staffRoleId = getRoleId(
    member.guild?.id,
    "staff",
    LEGACY_STAFF_ROLE_ID
  );

  if (staffRoleId && member.roles?.cache?.has(staffRoleId)) return true;
  return false;
}

function getCase(guildId, id) {
  return db.prepare(`
    SELECT * FROM pv_ban_reports
    WHERE guild_id = ? AND id = ?
    LIMIT 1
  `).get(String(guildId), Number(id)) || null;
}

function logAction({ guildId, caseId = null, action, targetUserId = null, staffUserId, details = null }) {
  db.prepare(`
    INSERT INTO pv_ban_logs
    (guild_id, case_id, action, target_user_id, staff_user_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(guildId),
    caseId ? Number(caseId) : null,
    String(action),
    targetUserId ? String(targetUserId) : null,
    String(staffUserId),
    details ? String(details) : null,
    now()
  );
}

async function resolveReportChannel(interaction) {
  const configuredId = getChannelId(
    interaction.guildId,
    "ban_reports",
    LEGACY_REPORT_CHANNEL_ID
  );

  if (configuredId) {
    const channel =
      interaction.guild.channels.cache.get(configuredId) ||
      await interaction.guild.channels.fetch(configuredId).catch(() => null);
    if (channel?.isTextBased?.() && !channel.isDMBased?.()) return channel;
  }

  // Compatibilidade segura com instalações antigas: só reaproveita um canal
  // por nome quando @everyone está explicitamente sem acesso de visualização.
  const candidates = interaction.guild.channels.cache.filter((channel) => {
    if (channel.type !== ChannelType.GuildText) return false;

    const name = channel.name.toLowerCase();
    const looksLikeReport =
      name.includes("denuncia") ||
      name.includes("banimento");

    const everyoneOverwrite =
      channel.permissionOverwrites?.cache?.get(interaction.guild.roles.everyone.id);

    const isPrivate =
      everyoneOverwrite?.deny?.has?.(PermissionFlagsBits.ViewChannel);

    return looksLikeReport && Boolean(isPrivate);
  });

  return (
    candidates.find((c) => c.name.toLowerCase().includes("pv")) ||
    candidates.first() ||
    null
  );
}

async function sendPunishmentLog(guild, embed) {
  const channelId = getChannelId(
    guild?.id,
    "ban_logs",
    LEGACY_LOG_CHANNEL_ID
  );
  if (!channelId) return;

  const channel =
    guild.channels.cache.get(channelId) ||
    await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased?.() || channel.isDMBased?.()) return;
  await channel.send({ embeds: [embed] }).catch(() => null);
}

function buildButtons(report) {
  const disabled = report.status !== 'PENDENTE';
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pvban_ban_${report.id}`)
      .setLabel('Banir')
      .setEmoji('🔨')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`pvban_absolve_${report.id}`)
      .setLabel('Absolver')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`pvban_archive_${report.id}`)
      .setLabel('Arquivar')
      .setEmoji('📁')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled)
  );
}

function buildCaseEmbed(report) {
  const embed = new EmbedBuilder()
    .setColor(SERVER_COLOR)
    .setTitle(`🚨 DENÚNCIA DE CONTATO NO PV • #${caseCode(report.id)}`)
    .setDescription([
      `👤 **Denunciado:** <@${report.accused_user_id}>`,
      `📨 **Denunciante:** <@${report.reporter_user_id}>`,
      `📅 **Criada:** ${discordTime(report.created_at)}`,
      '',
      '### ⚠️ MOTIVO / RELATO',
      report.description,
      '',
      '### 📎 EVIDÊNCIA',
      `[Abrir prova anexada](${report.proof_url})`,
      '',
      '### 🔎 SITUAÇÃO',
      `**${statusText(report.status)}**`,
    ].join('\n'))
    .setFooter({ text: `Caso #${caseCode(report.id)} • Análise da Staff` })
    .setTimestamp(new Date(report.created_at));

  if (/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(report.proof_url)) {
    embed.setImage(report.proof_url);
  }

  if (report.reviewed_at && report.reviewed_by) {
    embed.addFields({
      name: '⚖️ ANÁLISE DA STAFF',
      value: [
        `Responsável: <@${report.reviewed_by}>`,
        `Data: ${discordTime(report.reviewed_at)}`,
        report.review_reason ? `Observação: ${report.review_reason}` : null,
      ].filter(Boolean).join('\n'),
    });
  }

  if (report.unbanned_at && report.unbanned_by) {
    embed.addFields({
      name: '🔓 REVOGAÇÃO',
      value: [
        `Responsável: <@${report.unbanned_by}>`,
        `Data: ${discordTime(report.unbanned_at)}`,
        report.unban_reason ? `Motivo: ${report.unban_reason}` : null,
      ].filter(Boolean).join('\n'),
    });
  }

  return embed;
}

async function updateReportMessage(guild, report) {
  if (!report.report_channel_id || !report.report_message_id) return;
  const channel =
    guild.channels.cache.get(report.report_channel_id) ||
    await guild.channels.fetch(report.report_channel_id).catch(() => null);
  if (!channel?.isTextBased?.()) return;
  const message = await channel.messages.fetch(report.report_message_id).catch(() => null);
  if (!message) return;
  await message.edit({
    embeds: [buildCaseEmbed(report)],
    components: [buildButtons(report)],
  }).catch(() => null);
}

const staffOnlyReply = () => ({
  content: '❌ Essa função é exclusiva da Staff com permissão de banimento.',
  flags: MessageFlags.Ephemeral,
});

const data = new SlashCommandBuilder()
  .setName('banimento')
  .setDescription('Denúncias de contato no PV e gerenciamento de banimentos.')

  .addSubcommand((sub) =>
    sub
      .setName('denunciar')
      .setDescription('Denuncia uma pessoa que chamou você no privado.')
      .addUserOption((o) =>
        o.setName('usuario').setDescription('Pessoa que entrou em contato pelo PV.').setRequired(true)
      )
      .addAttachmentOption((o) =>
        o.setName('prova').setDescription('Print ou arquivo comprovando a conversa.').setRequired(true)
      )
      .addStringOption((o) =>
        o.setName('descricao').setDescription('Explique resumidamente o que aconteceu.').setRequired(true).setMaxLength(1000)
      )
  )

  .addSubcommand((sub) =>
    sub
      .setName('caso')
      .setDescription('Visualiza um caso de denúncia.')
      .addIntegerOption((o) =>
        o.setName('id').setDescription('Número do caso.').setRequired(true).setMinValue(1)
      )
  )

  .addSubcommand((sub) =>
    sub
      .setName('historico')
      .setDescription('Mostra o histórico de denúncias de um usuário.')
      .addUserOption((o) =>
        o.setName('usuario').setDescription('Usuário que deseja consultar.').setRequired(true)
      )
  )

  .addSubcommand((sub) =>
    sub
      .setName('desbanir')
      .setDescription('Revoga um banimento aplicado pelo sistema.')
      .addUserOption((o) =>
        o.setName('usuario').setDescription('Usuário que será desbanido.').setRequired(true)
      )
      .addStringOption((o) =>
        o.setName('motivo').setDescription('Motivo da revogação.').setRequired(true).setMaxLength(500)
      )
  );

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: '❌ Use este comando dentro do servidor.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const sub = interaction.options.getSubcommand();

  if (sub === 'denunciar') {
    const accused = interaction.options.getUser('usuario', true);
    const proof = interaction.options.getAttachment('prova', true);
    const description = interaction.options.getString('descricao', true);

    if (accused.id === interaction.user.id) {
      return interaction.reply({ content: '❌ Você não pode denunciar a si mesmo.', flags: MessageFlags.Ephemeral });
    }
    if (accused.bot) {
      return interaction.reply({ content: '❌ Esse sistema é destinado a denúncias contra usuários reais.', flags: MessageFlags.Ephemeral });
    }

    const existing = db.prepare(`
      SELECT * FROM pv_ban_reports
      WHERE guild_id = ? AND reporter_user_id = ? AND accused_user_id = ? AND status = 'PENDENTE'
      ORDER BY id DESC LIMIT 1
    `).get(interaction.guildId, interaction.user.id, accused.id);

    if (existing) {
      return interaction.reply({
        content: `⚠️ Você já possui uma denúncia pendente contra esse usuário: **#${caseCode(existing.id)}**.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const reportChannel = await resolveReportChannel(interaction);
    if (!reportChannel) {
      return interaction.reply({ content: '❌ O canal privado de denúncias não está configurado. Use `/central → Instalação → Reparar só ativos` ou vincule **Denúncias / Banimentos** em `/staff → Personalizar Nexora`.', flags: MessageFlags.Ephemeral });
    }

    const createdAt = now();
    const insert = db.prepare(`
      INSERT INTO pv_ban_reports
      (guild_id, reporter_user_id, accused_user_id, description, proof_url, proof_name, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDENTE', ?)
    `).run(
      interaction.guildId,
      interaction.user.id,
      accused.id,
      description.trim(),
      proof.url,
      proof.name || null,
      createdAt
    );

    const caseId = Number(insert.lastInsertRowid);
    let report = getCase(interaction.guildId, caseId);

    try {
      const message = await reportChannel.send({
        embeds: [buildCaseEmbed(report)],
        components: [buildButtons(report)],
        allowedMentions: { parse: [] },
      });

      db.prepare(`
        UPDATE pv_ban_reports
        SET report_channel_id = ?, report_message_id = ?
        WHERE guild_id = ? AND id = ?
      `).run(reportChannel.id, message.id, interaction.guildId, caseId);

      logAction({
        guildId: interaction.guildId,
        caseId,
        action: 'DENUNCIA_CRIADA',
        targetUserId: accused.id,
        staffUserId: interaction.user.id,
        details: description,
      });

      return interaction.reply({
        content: [
          '✅ **DENÚNCIA ENVIADA PARA ANÁLISE**',
          '',
          `🆔 **Caso:** #${caseCode(caseId)}`,
          `👤 **Denunciado:** ${accused}`,
          '',
          'A Staff irá analisar a prova antes de aplicar qualquer punição.',
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    } catch (error) {
      db.prepare(`DELETE FROM pv_ban_reports WHERE guild_id = ? AND id = ?`).run(interaction.guildId, caseId);
      console.error('❌ Erro ao publicar denúncia:', error);
      return interaction.reply({
        content: '❌ Não consegui publicar a denúncia no canal configurado. Confira as permissões do bot.',
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  if (sub === 'caso') {
    if (!isStaff(interaction.member)) return interaction.reply(staffOnlyReply());
    const id = interaction.options.getInteger('id', true);
    const report = getCase(interaction.guildId, id);
    if (!report) return interaction.reply({ content: '❌ Caso não encontrado.', flags: MessageFlags.Ephemeral });
    return interaction.reply({
      embeds: [buildCaseEmbed(report)],
      components: [buildButtons(report)],
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'historico') {
    if (!isStaff(interaction.member)) return interaction.reply(staffOnlyReply());
    const user = interaction.options.getUser('usuario', true);
    const rows = db.prepare(`
      SELECT * FROM pv_ban_reports
      WHERE guild_id = ? AND accused_user_id = ?
      ORDER BY id DESC LIMIT 15
    `).all(interaction.guildId, user.id);

    if (!rows.length) {
      return interaction.reply({ content: '📚 Nenhum caso encontrado para esse usuário.', flags: MessageFlags.Ephemeral });
    }

    const embed = new EmbedBuilder()
      .setColor(SERVER_COLOR)
      .setTitle(`📚 HISTÓRICO DE DENÚNCIAS — ${user.username}`)
      .setDescription(rows.map((r) => [
        `**#${caseCode(r.id)}** • ${statusText(r.status)}`,
        `${discordTime(r.created_at, 'd')} • Denunciante: <@${r.reporter_user_id}>`,
        `> ${r.description.slice(0, 180)}`,
      ].join('\n')).join('\n\n'))
      .setFooter({ text: 'Mostrando até 15 casos' })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (sub === 'desbanir') {
    if (!isStaff(interaction.member)) return interaction.reply(staffOnlyReply());
    const user = interaction.options.getUser('usuario', true);
    const reason = interaction.options.getString('motivo', true);

    const activeCase = db.prepare(`
      SELECT * FROM pv_ban_reports
      WHERE guild_id = ? AND accused_user_id = ? AND status = 'BANIDO'
      ORDER BY id DESC LIMIT 1
    `).get(interaction.guildId, user.id);

    try {
      await interaction.guild.members.unban(
        user.id,
        `Revogação por ${interaction.user.tag}: ${reason}`
      );
    } catch (error) {
      return interaction.reply({
        content: `❌ Não consegui desbanir esse usuário.\n\`${String(error?.message || error).slice(0, 500)}\``,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (activeCase) {
      db.prepare(`
        UPDATE pv_ban_reports
        SET status = 'DESBANIDO', unbanned_at = ?, unbanned_by = ?, unban_reason = ?
        WHERE guild_id = ? AND id = ?
      `).run(now(), interaction.user.id, reason, interaction.guildId, activeCase.id);

      const updated = getCase(interaction.guildId, activeCase.id);
      await updateReportMessage(interaction.guild, updated);

      logAction({
        guildId: interaction.guildId,
        caseId: activeCase.id,
        action: 'USUARIO_DESBANIDO',
        targetUserId: user.id,
        staffUserId: interaction.user.id,
        details: reason,
      });
    }

    const logEmbed = new EmbedBuilder()
      .setColor(SERVER_COLOR)
      .setTitle('🔓 BANIMENTO REVOGADO')
      .addFields(
        { name: '👤 Usuário', value: `${user}`, inline: true },
        { name: '👮 Staff', value: `${interaction.user}`, inline: true },
        { name: '📝 Motivo', value: reason }
      )
      .setTimestamp();

    await sendPunishmentLog(interaction.guild, logEmbed);
    return interaction.reply({ content: `🔓 ${user} foi desbanido com sucesso.`, flags: MessageFlags.Ephemeral });
  }
}

async function handleButton(interaction) {
  if (!interaction.customId?.startsWith('pvban_')) return false;
  if (!interaction.guild) return false;

  if (!isStaff(interaction.member)) {
    await interaction.reply(staffOnlyReply());
    return true;
  }

  const match = interaction.customId.match(/^pvban_(ban|absolve|archive)_(\d+)$/);
  if (!match) return false;

  const action = match[1];
  const caseId = Number(match[2]);
  let report = getCase(interaction.guildId, caseId);

  if (!report) {
    await interaction.reply({ content: '❌ Esse caso não existe mais.', flags: MessageFlags.Ephemeral });
    return true;
  }

  if (report.status !== 'PENDENTE') {
    await interaction.reply({
      content: `⚠️ Esse caso já foi encerrado como **${statusText(report.status)}**.`,
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const ts = now();

  if (action === 'ban') {
    try {
      await interaction.guild.members.ban(report.accused_user_id, {
        reason: `Contato no PV sem autorização • Caso #${caseCode(report.id)} • Staff: ${interaction.user.tag}`,
      });
    } catch (error) {
      await interaction.reply({
        content: [
          '❌ Não consegui banir esse usuário.',
          '',
          `\`${String(error?.message || error).slice(0, 800)}\``,
          '',
          'Confira se o cargo do bot está acima do cargo do usuário e se ele possui **Banir Membros**.',
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    db.prepare(`
      UPDATE pv_ban_reports
      SET status = 'BANIDO', reviewed_at = ?, reviewed_by = ?, review_reason = ?, banned_at = ?, banned_by = ?
      WHERE guild_id = ? AND id = ?
    `).run(
      ts,
      interaction.user.id,
      'Denúncia aprovada pela Staff.',
      ts,
      interaction.user.id,
      interaction.guildId,
      report.id
    );

    report = getCase(interaction.guildId, report.id);
    logAction({
      guildId: interaction.guildId,
      caseId: report.id,
      action: 'USUARIO_BANIDO',
      targetUserId: report.accused_user_id,
      staffUserId: interaction.user.id,
      details: 'Contato no PV sem autorização.',
    });

    await updateReportMessage(interaction.guild, report);

    const logEmbed = new EmbedBuilder()
      .setColor(SERVER_COLOR)
      .setTitle('🔨 USUÁRIO BANIDO')
      .addFields(
        { name: '👤 Usuário', value: `<@${report.accused_user_id}>`, inline: true },
        { name: '🆔 Caso', value: `#${caseCode(report.id)}`, inline: true },
        { name: '👮 Staff', value: `${interaction.user}`, inline: true },
        { name: '⚖️ Motivo', value: 'Contato no PV sem autorização.' }
      )
      .setTimestamp();

    await sendPunishmentLog(interaction.guild, logEmbed);

    await interaction.reply({
      content: `🔨 <@${report.accused_user_id}> foi banido.\n🆔 Caso **#${caseCode(report.id)}**.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    return true;
  }

  if (action === 'absolve') {
    db.prepare(`
      UPDATE pv_ban_reports
      SET status = 'ABSOLVIDO', reviewed_at = ?, reviewed_by = ?, review_reason = ?
      WHERE guild_id = ? AND id = ?
    `).run(ts, interaction.user.id, 'Denúncia rejeitada pela Staff.', interaction.guildId, report.id);

    report = getCase(interaction.guildId, report.id);
    logAction({
      guildId: interaction.guildId,
      caseId: report.id,
      action: 'DENUNCIA_ABSOLVIDA',
      targetUserId: report.accused_user_id,
      staffUserId: interaction.user.id,
      details: 'Denúncia rejeitada.',
    });
    await updateReportMessage(interaction.guild, report);
    await interaction.reply({ content: `✅ Caso **#${caseCode(report.id)}** marcado como absolvido.`, flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === 'archive') {
    db.prepare(`
      UPDATE pv_ban_reports
      SET status = 'ARQUIVADO', reviewed_at = ?, reviewed_by = ?, review_reason = ?
      WHERE guild_id = ? AND id = ?
    `).run(ts, interaction.user.id, 'Caso arquivado pela Staff.', interaction.guildId, report.id);

    report = getCase(interaction.guildId, report.id);
    logAction({
      guildId: interaction.guildId,
      caseId: report.id,
      action: 'DENUNCIA_ARQUIVADA',
      targetUserId: report.accused_user_id,
      staffUserId: interaction.user.id,
      details: 'Caso arquivado.',
    });
    await updateReportMessage(interaction.guild, report);
    await interaction.reply({ content: `📁 Caso **#${caseCode(report.id)}** arquivado.`, flags: MessageFlags.Ephemeral });
    return true;
  }

  return false;
}

module.exports = {
  data,
  execute,
  handleButton,
};
