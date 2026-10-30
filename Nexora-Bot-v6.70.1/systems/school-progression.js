require('dotenv').config({ quiet: true });

const Database = require('better-sqlite3');
const { Events, EmbedBuilder } = require('discord.js');
const { resolveDatabasePath } = require('../utils/database-path');
const pointsDb = require('../database');
const { PRIMARY } = require('../utils/theme');
const { getChannelId, isModuleEnabled } = require('../utils/guild-customization');
const schoolService = require('./classes/school-service');
const schoolDb = require('./classes/school-database');

const promotionLocks = new Set();

const YEARS = {
  1: { label: '1º Ano', threshold: 80, nextYear: 2 },
  2: { label: '2º Ano', threshold: 120, nextYear: 3 },
  3: { label: '3º Ano', threshold: 180, nextYear: null }
};
const PROGRESSION_SCAN_MINUTES = Math.max(1, Math.min(1440, Number(process.env.NEXORA_PROGRESSION_SCAN_MINUTES || 15) || 15));
const CHECK_INTERVAL_MS = PROGRESSION_SCAN_MINUTES * 60 * 1000;

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.exec(`
CREATE TABLE IF NOT EXISTS school_progression_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  old_year INTEGER,
  new_year INTEGER,
  points_before INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE(guild_id, user_id, event_key)
);
`);

function eventExists(guildId, userId, eventKey) {
  return Boolean(db.prepare(`SELECT 1 FROM school_progression_events WHERE guild_id = ? AND user_id = ? AND event_key = ? LIMIT 1`).get(String(guildId), String(userId), String(eventKey)));
}

function saveEvent({ guildId, userId, eventKey, oldYear, newYear, pointsBefore }) {
  db.prepare(`
    INSERT OR IGNORE INTO school_progression_events
      (guild_id, user_id, event_key, old_year, new_year, points_before, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(String(guildId), String(userId), String(eventKey), oldYear ?? null, newYear ?? null, Number(pointsBefore) || 0, Date.now());
}

async function sendLog(guild, embed) {
  const logId = String(getChannelId(guild?.id, 'logs', process.env.LOG_CHANNEL_ID || null) || '').trim();
  if (!logId) return;
  const channel = guild.channels.cache.get(logId) || await guild.channels.fetch(logId).catch(() => null);
  if (!channel?.isTextBased?.()) return;
  await channel.send({ embeds: [embed] }).catch(() => null);
}

function progressionEmbed({ member, oldYear, newYear, pointsBefore, threshold, pointsReset, destination }) {
  return new EmbedBuilder()
    .setColor(PRIMARY)
    .setTitle('🌸・PROGRESSÃO ESCOLAR')
    .setDescription([
      `${member} concluiu o **${YEARS[oldYear]?.label || `${oldYear}º Ano`}** e avançou de ano.`,
      '',
      `📚 **Pontuação atingida:** ${pointsBefore}/${threshold}`,
      `🎓 **Novo ano:** ${YEARS[newYear]?.label || `${newYear}º Ano`}`,
      destination ? `🏫 **Nova turma:** ${destination.name}${destination.roomName ? ` • ${destination.roomName}` : ''}` : null,
      pointsReset ? '🔄 **Pontos Escolares:** resetados para **0**' : '📌 **Pontos Escolares:** mantidos',
      '',
      '-# O histórico de pontos continua salvo.'
    ].filter(Boolean).join('\n'))
    .setFooter({ text: 'NEXORA • Progressão Escolar' })
    .setTimestamp();
}

function graduationEmbed({ member, points, threshold }) {
  return new EmbedBuilder()
    .setColor(PRIMARY)
    .setTitle('🎓・APTO À FORMATURA')
    .setDescription([
      `${member} alcançou a meta final do **3º Ano**.`,
      '',
      `📚 **Pontos Escolares:** ${points}/${threshold}`,
      '🏆 **Status:** Apto à Formatura',
      '',
      'Os pontos não são resetados automaticamente na formatura.'
    ].join('\n'))
    .setFooter({ text: 'NEXORA • Progressão Escolar' })
    .setTimestamp();
}

async function promoteMember(client, member, oldYear, pointsBefore) {
  const settings = schoolService.settings(member.guild.id);
  const newYear = YEARS[oldYear]?.nextYear;
  if (!newYear) return false;
  const eventKey = `promotion:${oldYear}:${newYear}`;
  const lockKey = `${member.guild.id}:${member.id}`;
  if (promotionLocks.has(lockKey)) return false;
  promotionLocks.add(lockKey);

  try {
    // Não bloqueamos uma nova promoção só porque o aluno já passou por esta
    // transição em outra temporada. O estado atual dos cargos é a fonte da
    // verdade; o lock acima evita duas promoções simultâneas.
    const result = await schoolService.promoteStudent(member.guild, member.id, client.user?.id || 'SYSTEM', { targetYear: newYear });
    saveEvent({ guildId: member.guild.id, userId: member.id, eventKey, oldYear, newYear, pointsBefore });
    const embed = progressionEmbed({
      member,
      oldYear,
      newYear,
      pointsBefore,
      threshold: settings.thresholds[oldYear],
      pointsReset: result.pointsReset,
      destination: result.destination
    });
    await member.send({ embeds: [embed] }).catch(() => null);
    await sendLog(member.guild, embed);
    console.log(`🎓 ${member.user.tag}: ${oldYear}º -> ${newYear}º ano${result.pointsReset ? ' • pontos resetados' : ''}.`);
    return true;
  } catch (error) {
    console.error(`❌ Erro ao promover ${member.user.tag}:`, error);
    schoolDb.addAction({
      guildId: member.guild.id,
      actorId: client.user?.id || 'SYSTEM',
      action: 'promotion_failed',
      year: oldYear,
      affectedCount: 0,
      details: { userId: member.id, oldYear, newYear, pointsBefore, error: String(error?.message || error).slice(0, 500) }
    });
    return false;
  } finally {
    promotionLocks.delete(lockKey);
  }
}

async function markGraduationReady(member, points, threshold) {
  const eventKey = 'graduation:ready';
  if (eventExists(member.guild.id, member.id, eventKey)) return false;
  saveEvent({ guildId: member.guild.id, userId: member.id, eventKey, oldYear: 3, newYear: null, pointsBefore: points });
  const embed = graduationEmbed({ member, points, threshold });
  await member.send({ embeds: [embed] }).catch(() => null);
  await sendLog(member.guild, embed);
  console.log(`🎓 ${member.user.tag} ficou apto à formatura com ${points} pontos.`);
  return true;
}

async function checkMember(client, member) {
  if (!member || member.user?.bot) return false;
  if (!isModuleEnabled(member.guild?.id, 'classes')) return false;
  schoolService.ensureDefaults(member.guild);
  const settings = schoolService.settings(member.guild.id);
  if (!settings.progressionEnabled) return false;

  // Repara automaticamente cargos antigos conflitantes antes de calcular a
  // etapa. Ex.: membro com cargo de 1º Ano + Turma 2-A passa a ser tratado
  // como 2º Ano e perde o cargo antigo quando o bot tiver permissão.
  await schoolService.repairMemberSchoolRoles(member, client.user?.id || 'SYSTEM').catch(() => null);

  const year = schoolService.currentYear(member, settings);
  if (!year) return false;
  const points = Math.max(0, Number(pointsDb.getUser(member.guild.id, member.id)?.points || 0));
  const threshold = Number(settings.thresholds[year] || YEARS[year]?.threshold || 80);
  if (points < threshold) return false;
  if (year === 3) return markGraduationReady(member, points, threshold);
  return promoteMember(client, member, year, points);
}

async function checkGuild(client, guild) {
  try {
    if (!isModuleEnabled(guild?.id, 'classes')) return;
    await guild.members.fetch().catch(() => null);
    schoolService.ensureDefaults(guild);
    for (const member of guild.members.cache.values()) await checkMember(client, member);
  } catch (error) {
    console.error(`❌ Erro na progressão escolar de ${guild.name}:`, error);
  }
}

async function checkAllGuilds(client) {
  for (const guild of client.guilds.cache.values()) await checkGuild(client, guild);
}

function registerSchoolProgressionSystem(client) {
  if (client.__gakuranSchoolProgression) return;
  client.__gakuranSchoolProgression = true;
  client.once(Events.ClientReady, async () => {
    console.log('🌸 Progressão escolar ativa • metas configuráveis pela Dashboard.');
    await checkAllGuilds(client);
    const timer = setInterval(() => {
      checkAllGuilds(client).catch(error => console.error('❌ Erro no ciclo de progressão escolar:', error));
    }, CHECK_INTERVAL_MS);
    if (typeof timer.unref === 'function') timer.unref();
  });
}

module.exports = {
  YEARS,
  CHECK_INTERVAL_MS,
  registerSchoolProgressionSystem,
  checkMember,
  checkGuild,
  checkAllGuilds,
  promoteMember
};
