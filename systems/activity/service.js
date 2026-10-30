const { Events, EmbedBuilder, ChannelType } = require('discord.js');
const db = require('./database');
const { isModuleEnabled } = require('../../utils/guild-customization');

const CHECK_INTERVAL_MS = 30 * 60 * 1000;

function memberIsTracked(member, cfg) {
  if (!member || member.user?.bot) return false;
  const roles = member.roles?.cache;
  if (!roles) return true;
  if (cfg.ignoredRoleIds.some(id => roles.has(id))) return false;
  if (cfg.monitoredRoleIds.length && !cfg.monitoredRoleIds.some(id => roles.has(id))) return false;
  return true;
}

async function seedGuild(guild) {
  if (!isModuleEnabled(guild.id, 'activity')) return;
  const cfg = db.settings(guild.id);
  if (!cfg.enabled) return;
  await guild.members.fetch().catch(() => null);
  for (const member of guild.members.cache.values()) {
    if (!memberIsTracked(member, cfg)) continue;
    db.ensureMember(guild.id, member.id, Date.now());
  }
}

async function alertInactive(guild, member, record, status, cfg) {
  if (!cfg.notifyInactive || !cfg.notifyChannelId || record.inactiveAlertedAt) return false;
  if (!['inactive','critical','removal'].includes(status.key)) return false;
  const channel = guild.channels.cache.get(cfg.notifyChannelId) || await guild.channels.fetch(cfg.notifyChannelId).catch(() => null);
  if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) return false;
  const baseUnix = Math.floor(Number(status.baseAt || Date.now()) / 1000);
  const embed = new EmbedBuilder()
    .setColor(status.key === 'inactive' ? 0xF59E0B : 0xED4245)
    .setTitle(`${status.emoji} Inatividade detectada`)
    .setDescription(`${member} entrou no status **${status.label}**.`)
    .addFields(
      { name: 'Última atividade considerada', value: `<t:${baseUnix}:F>\n<t:${baseUnix}:R>`, inline: true },
      { name: 'Critério', value: cfg.statusBasis === 'message' ? 'Última mensagem' : 'Qualquer atividade', inline: true }
    )
    .setFooter({ text: 'Nexora • Monitor de Atividade' })
    .setTimestamp();
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => null);
  db.markInactiveAlerted(guild.id, member.id);
  return true;
}

async function checkGuild(guild) {
  if (!isModuleEnabled(guild.id, 'activity')) return;
  const cfg = db.settings(guild.id);
  if (!cfg.enabled) return;
  db.cleanupExpiredAbsences(guild.id);
  await guild.members.fetch().catch(() => null);
  const absences = new Map(db.listAbsences(guild.id).map(a => [a.userId, a]));
  for (const member of guild.members.cache.values()) {
    if (!memberIsTracked(member, cfg)) continue;
    const record = db.ensureMember(guild.id, member.id, Date.now());
    const status = db.statusFor(record, cfg, absences.get(member.id));
    await alertInactive(guild, member, record, status, cfg);
  }
}

async function checkAllGuilds(client) {
  for (const guild of client.guilds.cache.values()) await checkGuild(guild).catch(() => null);
}

function registerActivitySystem(client) {
  if (client.__nexoraActivitySystem) return;
  client.__nexoraActivitySystem = true;

  client.on(Events.MessageCreate, message => {
    if (!message?.guildId || message.author?.bot || !isModuleEnabled(message.guildId, 'activity')) return;
    const cfg = db.settings(message.guildId);
    if (!cfg.enabled || !cfg.trackMessages || !memberIsTracked(message.member, cfg)) return;
    db.record(message.guildId, message.author.id, 'message', message.createdTimestamp || Date.now());
  });

  client.on(Events.InteractionCreate, interaction => {
    if (!interaction?.guildId || !interaction.user || interaction.user.bot || !interaction.isChatInputCommand?.() || !isModuleEnabled(interaction.guildId, 'activity')) return;
    const cfg = db.settings(interaction.guildId);
    if (!cfg.enabled || !cfg.trackCommands || !memberIsTracked(interaction.member, cfg)) return;
    db.record(interaction.guildId, interaction.user.id, 'command', Date.now());
  });

  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    const state = newState?.guild ? newState : oldState;
    const member = state?.member;
    if (!state?.guild?.id || !member || member.user?.bot || !isModuleEnabled(state.guild.id, 'activity')) return;
    if (!newState?.channelId || newState.channelId === oldState?.channelId) return;
    const cfg = db.settings(state.guild.id);
    if (!cfg.enabled || !cfg.trackVoice || !memberIsTracked(member, cfg)) return;
    db.record(state.guild.id, member.id, 'voice', Date.now());
  });

  client.on(Events.GuildMemberAdd, member => {
    if (!isModuleEnabled(member.guild.id, 'activity')) return;
    const cfg = db.settings(member.guild.id);
    if (!cfg.enabled || !memberIsTracked(member, cfg)) return;
    db.ensureMember(member.guild.id, member.id, Date.now());
  });

  client.once(Events.ClientReady, async () => {
    for (const guild of client.guilds.cache.values()) await seedGuild(guild).catch(() => null);
    await checkAllGuilds(client).catch(() => null);
    const timer = setInterval(() => checkAllGuilds(client).catch(() => null), CHECK_INTERVAL_MS);
    if (typeof timer.unref === 'function') timer.unref();
    console.log('👤 Nexora Activity Monitor ativo.');
  });
}

module.exports = { registerActivitySystem, checkAllGuilds, checkGuild, memberIsTracked };
