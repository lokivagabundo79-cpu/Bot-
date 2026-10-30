const { Events, EmbedBuilder, ChannelType } = require('discord.js');
const db = require('./database');
const activityDb = require('../activity/database');
const { hasRuntimeLicense } = require('../../utils/license-service');

const SCHEDULER_INTERVAL_MS = 60 * 1000;

function localParts(timestamp = Date.now(), timeZone = 'America/Sao_Paulo') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23', weekday: 'short'
  }).formatToParts(new Date(timestamp));
  const pick = type => parts.find(item => item.type === type)?.value || '';
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(pick('year')),
    month: Number(pick('month')),
    day: Number(pick('day')),
    hour: Number(pick('hour')),
    weekday: weekdayMap[pick('weekday')] ?? 0
  };
}

function dateKey(timestamp = Date.now(), timeZone = 'America/Sao_Paulo') {
  const p = localParts(timestamp, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function shiftDateKey(key, days) {
  const [year, month, day] = String(key).split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + Number(days || 0), 12, 0, 0));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function currentPeriod(settings, now = Date.now()) {
  const today = dateKey(now, settings.timezone);
  const p = localParts(now, settings.timezone);
  if (settings.period === 'monthly') {
    const start = `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-01`;
    return { key: `monthly:${start}`, startKey: start, endKey: today, label: 'MÊS' };
  }
  const mondayOffset = p.weekday === 0 ? 6 : p.weekday - 1;
  const start = shiftDateKey(today, -mondayOffset);
  return { key: `weekly:${start}`, startKey: start, endKey: today, label: 'SEMANA' };
}

function memberIgnored(member, settings) {
  if (!member || member.user?.bot) return true;
  return settings.ignoredRoleIds.some(id => member.roles?.cache?.has(String(id)));
}

function compactName(member, userId) {
  return member?.displayName || member?.user?.globalName || member?.user?.username || `Usuário ${userId}`;
}

function memberPayload(member, userId) {
  return {
    userId: String(userId),
    name: compactName(member, userId),
    mention: `<@${String(userId)}>`,
    avatarUrl: member?.displayAvatarURL?.({ size: 128 }) || member?.user?.displayAvatarURL?.({ size: 128 }) || ''
  };
}

function durationLabel(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}min`;
  return `${minutes}min`;
}

function daysSinceDateKey(key, nowKey) {
  if (!key) return null;
  const a = Date.parse(`${key}T12:00:00Z`);
  const b = Date.parse(`${nowKey}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((b - a) / 86400000));
}

async function buildSummary(guild, options = {}) {
  await guild.members.fetch().catch(() => null);
  const settings = { ...db.settings(guild.id), ...(options.settings || {}) };
  const period = currentPeriod(settings, options.now || Date.now());
  const rawMembers = db.memberTotals(guild.id, period.startKey, period.endKey);

  // Inclui a sessão de voz que ainda está aberta na prévia/publicação. Sem isso,
  // quem permanece em call só teria o tempo contabilizado ao sair do canal.
  const byUserId = new Map(rawMembers.map(item => [String(item.userId), item]));
  const summaryNow = Number(options.now || Date.now());
  for (const session of db.listVoiceSessions(guild.id)) {
    const joinedKey = dateKey(session.joinedAt, settings.timezone);
    if (joinedKey < period.startKey || joinedKey > period.endKey) continue;
    const seconds = Math.max(0, Math.min(7 * 86400, Math.floor((summaryNow - Number(session.joinedAt || summaryNow)) / 1000)));
    if (!seconds) continue;
    let row = byUserId.get(String(session.userId));
    if (!row) {
      row = { userId: String(session.userId), messages: 0, voiceSeconds: 0, reactionsReceived: 0 };
      rawMembers.push(row);
      byUserId.set(String(session.userId), row);
    }
    row.voiceSeconds = Number(row.voiceSeconds || 0) + seconds;
  }

  const rows = [];

  for (const item of rawMembers) {
    const member = guild.members.cache.get(item.userId) || await guild.members.fetch(item.userId).catch(() => null);
    if (!member || memberIgnored(member, settings)) continue;
    const score = Number(item.messages || 0) + Math.floor(Number(item.voiceSeconds || 0) / 300) + Number(item.reactionsReceived || 0);
    rows.push({ ...item, score, member });
  }

  rows.sort((a, b) => b.score - a.score || b.messages - a.messages || b.voiceSeconds - a.voiceSeconds);
  const byMessages = [...rows].sort((a, b) => b.messages - a.messages || b.score - a.score)[0] || null;
  const byVoice = [...rows].sort((a, b) => b.voiceSeconds - a.voiceSeconds || b.score - a.score)[0] || null;
  const mostActive = rows[0] || null;

  const channelRows = db.channelTotals(guild.id, period.startKey, period.endKey);
  let busiestChannel = null;
  for (const item of channelRows) {
    const channel = guild.channels.cache.get(item.channelId) || await guild.channels.fetch(item.channelId).catch(() => null);
    if (!channel?.isTextBased?.()) continue;
    busiestChannel = { channelId: item.channelId, name: channel.name || item.channelId, mention: `<#${item.channelId}>`, messages: item.messages };
    break;
  }

  const reaction = db.topReaction(guild.id, period.startKey, period.endKey);
  let topReaction = null;
  if (reaction && reaction.reactions > 0) {
    const author = reaction.authorId ? (guild.members.cache.get(reaction.authorId) || await guild.members.fetch(reaction.authorId).catch(() => null)) : null;
    topReaction = {
      ...reaction,
      author: reaction.authorId ? memberPayload(author, reaction.authorId) : null,
      channelMention: reaction.channelId ? `<#${reaction.channelId}>` : '',
      content: String(reaction.content || '').replace(/\s+/g, ' ').trim().slice(0, 180)
    };
  }

  const growth = db.growthTotals(guild.id, period.startKey, period.endKey);

  let mostMissing = null;
  const nowKey = dateKey(options.now || Date.now(), settings.timezone);
  const activityMap = new Map(activityDb.listMembers(guild.id).map(item => [String(item.userId), item]));
  const candidates = [...guild.members.cache.values()].filter(member => !memberIgnored(member, settings));
  for (const member of candidates) {
    const record = activityMap.get(String(member.id));
    const baseAt = Number(record?.lastActivityAt || record?.lastMessageAt || member.joinedTimestamp || 0);
    if (!baseAt) continue;
    const inactiveMs = Math.max(0, (options.now || Date.now()) - baseAt);
    if (!mostMissing || inactiveMs > mostMissing.inactiveMs) {
      mostMissing = { member, baseAt, inactiveMs, days: Math.floor(inactiveMs / 86400000) };
    }
  }

  const totalMessages = rows.reduce((sum, row) => sum + row.messages, 0);
  const totalVoiceSeconds = rows.reduce((sum, row) => sum + row.voiceSeconds, 0);
  const top5 = rows.slice(0, 5).map((row, index) => ({
    rank: index + 1,
    ...memberPayload(row.member, row.userId),
    score: row.score,
    messages: row.messages,
    voiceSeconds: row.voiceSeconds,
    voiceLabel: durationLabel(row.voiceSeconds),
    reactionsReceived: row.reactionsReceived
  }));

  return {
    generatedAt: Date.now(),
    period: { ...period, period: settings.period },
    settings,
    totals: { messages: totalMessages, voiceSeconds: totalVoiceSeconds, voiceLabel: durationLabel(totalVoiceSeconds), trackedMembers: rows.length },
    mostActive: mostActive ? { ...memberPayload(mostActive.member, mostActive.userId), score: mostActive.score, messages: mostActive.messages, voiceSeconds: mostActive.voiceSeconds, voiceLabel: durationLabel(mostActive.voiceSeconds) } : null,
    mostMessages: byMessages ? { ...memberPayload(byMessages.member, byMessages.userId), messages: byMessages.messages } : null,
    voiceKing: byVoice ? { ...memberPayload(byVoice.member, byVoice.userId), voiceSeconds: byVoice.voiceSeconds, voiceLabel: durationLabel(byVoice.voiceSeconds) } : null,
    mostMissing: mostMissing ? { ...memberPayload(mostMissing.member, mostMissing.member.id), lastActivityAt: mostMissing.baseAt, inactiveDays: mostMissing.days } : null,
    topReaction,
    busiestChannel,
    growth,
    top5,
    meta: { todayKey: nowKey }
  };
}

function summaryEmbed(guild, summary) {
  const categories = summary.settings.categories || {};
  const lines = [];
  if (categories.mostActive && summary.mostActive) lines.push(`🏆 **Mais ativo:** ${summary.mostActive.mention} • ${summary.mostActive.score.toLocaleString('pt-BR')} pts de atividade`);
  if (categories.voice && summary.voiceKing) lines.push(`🎤 **Rei da call:** ${summary.voiceKing.mention} • ${summary.voiceKing.voiceLabel}`);
  if (categories.messages && summary.mostMessages) lines.push(`💬 **Mais mensagens:** ${summary.mostMessages.mention} • ${summary.mostMessages.messages.toLocaleString('pt-BR')}`);
  if (categories.missing && summary.mostMissing) lines.push(`👻 **Mais sumido:** ${summary.mostMissing.mention} • ${summary.mostMissing.inactiveDays} dia(s)`);
  if (categories.reactions && summary.topReaction) {
    const link = summary.topReaction.messageUrl ? `[abrir mensagem](${summary.topReaction.messageUrl})` : 'mensagem registrada';
    lines.push(`😂 **Mensagem mais reagida:** ${summary.topReaction.reactions.toLocaleString('pt-BR')} reação(ões) • ${link}`);
  }
  if (categories.channel && summary.busiestChannel) lines.push(`🔥 **Canal mais movimentado:** ${summary.busiestChannel.mention} • ${summary.busiestChannel.messages.toLocaleString('pt-BR')} mensagens`);
  if (categories.growth) {
    const sign = summary.growth.net >= 0 ? '+' : '';
    lines.push(`📈 **Crescimento:** ${sign}${summary.growth.net} membro(s) • ${summary.growth.joins} entraram / ${summary.growth.leaves} saíram`);
  }
  if (!lines.length) lines.push('Ainda não há atividade suficiente registrada neste período.');

  const embed = new EmbedBuilder()
    .setColor(0x8B5CF6)
    .setTitle(`🏆 NEXORA WRAPPED — ${summary.period.label}`)
    .setDescription(lines.join('\n\n'))
    .setFooter({ text: `NEXORA • ${summary.period.startKey} → ${summary.period.endKey}` })
    .setTimestamp();

  if (categories.top5 && summary.top5?.length) {
    const medals = ['🥇','🥈','🥉','4️⃣','5️⃣'];
    embed.addFields({
      name: '👑 TOP 5 DO PERÍODO',
      value: summary.top5.map((item, index) => `${medals[index] || `${index + 1}.`} ${item.mention} • **${item.score.toLocaleString('pt-BR')}** pts`).join('\n')
    });
  }
  if (summary.topReaction?.content) {
    embed.addFields({ name: '😂 Pérola mais reagida', value: `“${summary.topReaction.content}”`.slice(0, 1024) });
  }
  return embed;
}

async function publishSummary(guild, { channelId = '', actorId = '', triggerType = 'manual', now = Date.now() } = {}) {
  const settings = db.settings(guild.id);
  const targetId = String(channelId || settings.channelId || '');
  if (!targetId) throw new Error('Escolha o canal onde o Nexora Wrapped será publicado.');
  const channel = guild.channels.cache.get(targetId) || await guild.channels.fetch(targetId).catch(() => null);
  if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) throw new Error('O canal configurado para o Wrapped não é um canal de texto válido.');
  const summary = await buildSummary(guild, { settings, now });
  const message = await channel.send({ embeds: [summaryEmbed(guild, summary)], allowedMentions: { parse: [] } });
  db.addPublication({
    guildId: guild.id,
    periodKey: summary.period.key,
    periodStart: summary.period.startKey,
    periodEnd: summary.period.endKey,
    triggerType,
    channelId: channel.id,
    messageId: message.id,
    payload: summary,
    publishedBy: actorId
  });
  return { summary, messageId: message.id, channelId: channel.id };
}

function closeVoiceSession(guildId, userId, timestamp, settings) {
  const session = db.getVoiceSession(guildId, userId);
  if (!session?.joinedAt) return 0;
  db.deleteVoiceSession(guildId, userId);
  const end = Number(timestamp) || Date.now();
  const seconds = Math.max(0, Math.min(7 * 86400, Math.floor((end - session.joinedAt) / 1000)));
  if (seconds > 0) db.bumpMember(guildId, userId, dateKey(end, settings.timezone), 'voice_seconds', seconds);
  return seconds;
}

async function reconcileVoiceSessions(guild) {
  const settings = db.settings(guild.id);
  const active = new Set([...guild.voiceStates.cache.values()].filter(state => state.channelId && !state.member?.user?.bot).map(state => String(state.id)));
  for (const session of db.listVoiceSessions(guild.id)) {
    if (!active.has(String(session.userId))) db.deleteVoiceSession(guild.id, session.userId);
  }
  for (const state of guild.voiceStates.cache.values()) {
    if (!state.channelId || state.member?.user?.bot || memberIgnored(state.member, settings)) continue;
    db.startVoiceSession(guild.id, state.id, state.channelId, Date.now(), { preserveExisting: true });
  }
}

async function handleReaction(reaction, user) {
  if (!user || user.bot) return;
  try {
    if (reaction.partial) await reaction.fetch();
    const message = reaction.message;
    if (message?.partial) await message.fetch();
    if (!message?.guildId || message.author?.bot || !hasRuntimeLicense(message.guildId)) return;
    const settings = db.settings(message.guildId);
    if (!settings.enabled) return;
    const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
    if (memberIgnored(member, settings)) return;
    const key = dateKey(Date.now(), settings.timezone);
    db.bumpReaction({
      guildId: message.guildId,
      messageId: message.id,
      dayKey: key,
      channelId: message.channelId,
      authorId: message.author.id,
      content: message.content || '',
      messageUrl: message.url || '',
      amount: 1
    });
    db.bumpMember(message.guildId, message.author.id, key, 'reactions_received', 1);
  } catch (error) {
    console.warn('⚠️ Wrapped: falha ao registrar reação:', error?.message || error);
  }
}

async function schedulerTick(client) {
  for (const guild of client.guilds.cache.values()) {
    if (!hasRuntimeLicense(guild.id)) continue;
    const settings = db.settings(guild.id);
    if (!settings.enabled || !settings.autoPublish || !settings.channelId) continue;
    const p = localParts(Date.now(), settings.timezone);
    const due = settings.period === 'monthly'
      ? p.day === settings.scheduleMonthDay && p.hour === settings.scheduleHour
      : p.weekday === settings.scheduleWeekday && p.hour === settings.scheduleHour;
    if (!due) continue;
    const period = currentPeriod(settings, Date.now());
    const autoKey = `${period.key}:${period.endKey}:${settings.scheduleHour}`;
    if (settings.lastAutoKey === autoKey) continue;
    try {
      await publishSummary(guild, { channelId: settings.channelId, actorId: 'SYSTEM', triggerType: 'auto' });
      db.setLastAutoKey(guild.id, autoKey);
    } catch (error) {
      console.error(`❌ Wrapped automático em ${guild.name}:`, error?.message || error);
    }
  }
}

function registerWrappedSystem(client) {
  if (client.__nexoraWrappedSystem) return;
  client.__nexoraWrappedSystem = true;

  client.on(Events.MessageCreate, async message => {
    if (!message?.guildId || message.author?.bot || !hasRuntimeLicense(message.guildId)) return;
    const settings = db.settings(message.guildId);
    if (!settings.enabled) return;
    const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
    if (memberIgnored(member, settings)) return;
    const key = dateKey(message.createdTimestamp || Date.now(), settings.timezone);
    db.bumpMember(message.guildId, message.author.id, key, 'message_count', 1);
    db.bumpChannel(message.guildId, message.channelId, key, 1);
  });

  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    const guild = newState.guild || oldState.guild;
    const member = newState.member || oldState.member;
    if (!guild?.id || !member || member.user?.bot || !hasRuntimeLicense(guild.id)) return;
    const settings = db.settings(guild.id);
    if (!settings.enabled || memberIgnored(member, settings)) return;
    const oldChannel = oldState.channelId;
    const newChannel = newState.channelId;
    if (oldChannel === newChannel) return;
    if (oldChannel) closeVoiceSession(guild.id, member.id, Date.now(), settings);
    if (newChannel) db.startVoiceSession(guild.id, member.id, newChannel, Date.now(), { preserveExisting: false });
  });

  client.on(Events.MessageReactionAdd, handleReaction);

  client.on(Events.GuildMemberAdd, member => {
    if (member.user?.bot || !hasRuntimeLicense(member.guild?.id)) return;
    const settings = db.settings(member.guild.id);
    if (!settings.enabled) return;
    db.bumpGrowth(member.guild.id, dateKey(Date.now(), settings.timezone), 'join', 1);
  });

  client.on(Events.GuildMemberRemove, member => {
    if (member.user?.bot) return;
    const settings = db.settings(member.guild.id);
    closeVoiceSession(member.guild.id, member.id, Date.now(), settings);
    if (!hasRuntimeLicense(member.guild?.id) || !settings.enabled) return;
    db.bumpGrowth(member.guild.id, dateKey(Date.now(), settings.timezone), 'leave', 1);
  });

  client.once(Events.ClientReady, async () => {
    for (const guild of client.guilds.cache.values()) {
      if (!hasRuntimeLicense(guild.id)) continue;
      await reconcileVoiceSessions(guild).catch(() => null);
    }
    await schedulerTick(client).catch(() => null);
    const timer = setInterval(() => schedulerTick(client).catch(() => null), SCHEDULER_INTERVAL_MS);
    if (typeof timer.unref === 'function') timer.unref();
    console.log('🏆 Nexora Wrapped ativo.');
  });
}

module.exports = {
  SCHEDULER_INTERVAL_MS,
  dateKey,
  currentPeriod,
  buildSummary,
  summaryEmbed,
  publishSummary,
  registerWrappedSystem
};
