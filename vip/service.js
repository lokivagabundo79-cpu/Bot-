const {
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder
} = require('discord.js');
const vipDb = require('./database');
const vipBenefits = require('./benefits');
const { getGuildConfig, getChannelId, hexToInt } = require('../../utils/guild-customization');

function cfg(guildId) { return getGuildConfig(guildId).vip || {}; }
function money(cents, currency = 'BRL') {
  try { return new Intl.NumberFormat('pt-BR', { style:'currency', currency: String(currency || 'BRL').toUpperCase() }).format((Number(cents)||0)/100); }
  catch { return `R$ ${((Number(cents)||0)/100).toFixed(2).replace('.', ',')}`; }
}
function durationLabel(days) {
  const n = Math.max(0, Number(days)||0);
  if (!n) return 'Vitalício';
  return `${n} dia${n === 1 ? '' : 's'}`;
}
function safeName(value) {
  return String(value || 'membro').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,32) || 'membro';
}
function activePlans(guildId) {
  const legacy = cfg(guildId);
  vipDb.ensureDefaultPlan(guildId, legacy);
  return vipDb.listPlans(guildId, { includeInactive:false });
}
function allPlans(guildId) {
  const legacy = cfg(guildId);
  vipDb.ensureDefaultPlan(guildId, legacy);
  return vipDb.listPlans(guildId, { includeInactive:true });
}
function staffRoleIds(guild) {
  const config = getGuildConfig(guild.id);
  const vip = config.vip || {};
  return [...new Set([
    vip.staffRoleId,
    config.roles?.ticket_support,
    config.roles?.staff,
    config.roles?.all_commands
  ].filter(Boolean).map(String))].filter(id => guild.roles.cache.has(id));
}
function canManageRole(guild, roleId) {
  if (!roleId) return true;
  const role = guild.roles.cache.get(String(roleId));
  const me = guild.members.me;
  return Boolean(role && !role.managed && role.id !== guild.id && me?.roles?.highest?.comparePositionTo(role) > 0);
}
function validateMembershipRoles(guild, planRoleId = null) {
  const vip = cfg(guild.id);
  const globalRoleId = String(vip.roleId || getGuildConfig(guild.id).roles?.vip || '').trim();
  for (const roleId of [globalRoleId, String(planRoleId || '').trim()].filter(Boolean)) {
    if (!canManageRole(guild, roleId)) throw new Error(`O cargo VIP <@&${roleId}> não pode ser entregue. Confira se ele existe e está abaixo do cargo do Nexora.`);
  }
  return { globalRoleId, planRoleId: String(planRoleId || '').trim() || null };
}
function publicPanelPayload(guild) {
  const vip = cfg(guild.id);
  const plans = activePlans(guild.id).slice(0,25);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(vip.color || '#F7C948', 0xF7C948))
    .setTitle(String(vip.storeTitle || vip.panelTitle || '💎 VIP').slice(0,256))
    .setDescription(String(vip.storeDescription || 'Escolha um plano VIP abaixo. O Nexora abrirá um atendimento privado para concluir sua compra ou aquisição.').slice(0,3900))
    .setFooter({ text: String(vip.panelFooter || 'Powered by Nexora').slice(0,2048) });
  if (vip.showTimestamp !== false) embed.setTimestamp();
  if (/^https?:\/\//i.test(String(vip.bannerUrl||''))) embed.setImage(String(vip.bannerUrl));
  if (/^https?:\/\//i.test(String(vip.thumbnailUrl||''))) embed.setThumbnail(String(vip.thumbnailUrl));

  for (const plan of plans.slice(0,10)) {
    const perks = String(plan.perksText || '').split('\n').map(x=>x.trim()).filter(Boolean).slice(0,3).join(' • ');
    const benefits = vipDb.normalizeBenefits(plan.benefits || {});
    const automatic = [
      benefits.customRole.enabled && 'Cargo personalizado',
      benefits.expressions.enabled && 'Emojis/figurinhas',
      benefits.colors.enabled && 'Cores VIP',
      benefits.monthlyEvent.enabled && 'Evento mensal',
      benefits.giveawayBoost.enabled && `${benefits.giveawayBoost.entries}x sorteios`,
      benefits.onRp.enabled && 'ON-RP',
      benefits.pointsBonus.enabled && `+${plan.pointBonus ?? vip.pointBonus ?? 1} ponto`,
      benefits.kurogramCooldown.enabled && `Kurogram ${benefits.kurogramCooldown.minutes}min`,
      benefits.kurogramBadge.enabled && 'Badge Kurogram',
      benefits.kurogramCustomization.enabled && 'Kurogram personalizado'
    ].filter(Boolean).slice(0,5).join(' • ');
    embed.addFields({
      name: `${plan.featured ? '⭐ ' : ''}${String(plan.name).slice(0,80)}`,
      value: [
        `**${plan.priceCents > 0 ? money(plan.priceCents, vip.currency || 'BRL') : 'Grátis / aquisição'}** • ${durationLabel(plan.durationDays)}`,
        plan.description ? String(plan.description).slice(0,300) : null,
        automatic ? `⚙️ ${automatic}`.slice(0,500) : null,
        perks ? `🎁 ${perks}`.slice(0,400) : null
      ].filter(Boolean).join('\n').slice(0,1024)
    });
  }
  if (!plans.length) embed.addFields({ name:'Sem planos disponíveis', value:'A Staff ainda não publicou nenhum plano VIP.' });

  const components = [];
  if (plans.length) {
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('vipstore:plan')
        .setPlaceholder('💎 Escolha o VIP para comprar / adquirir')
        .setMinValues(1).setMaxValues(1)
        .addOptions(plans.map(plan => ({
          label: String(plan.name).slice(0,100),
          value: plan.id,
          description: `${plan.priceCents > 0 ? money(plan.priceCents, vip.currency || 'BRL') : 'Grátis'} • ${durationLabel(plan.durationDays)}`.slice(0,100),
          emoji: plan.featured ? '⭐' : '💎'
        })))
    ));
  }
  return { embeds:[embed], components };
}

function requestEmbed(guild, request, plan, user) {
  const vip = cfg(guild.id);
  const payment = String(vip.paymentInstructions || vip.purchaseInstructions || 'Aguarde a Staff informar como concluir a aquisição.').trim();
  return new EmbedBuilder()
    .setColor(hexToInt(vip.color || '#F7C948', 0xF7C948))
    .setTitle(`💎 Solicitação VIP • ${request.code}`)
    .setDescription(`Atendimento de ${user} para **${plan.name}**.`)
    .addFields(
      { name:'👤 Cliente', value:`${user}\n\`${user.id}\``, inline:true },
      { name:'💎 Plano', value:`**${plan.name}**\n${durationLabel(plan.durationDays)}`, inline:true },
      { name:'💰 Valor', value: plan.priceCents > 0 ? `**${money(plan.priceCents, vip.currency || 'BRL')}**` : '**Grátis / aquisição**', inline:true },
      { name:'💳 Pagamento / aquisição', value: payment.slice(0,1024) || 'Aguarde a Staff.', inline:false },
      { name:'📌 Próximo passo', value:'Envie o comprovante ou as informações solicitadas. A Staff deve usar **Aprovar VIP** somente depois de validar a aquisição.', inline:false }
    )
    .setFooter({ text:'Nexora VIP • aprovação manual segura' })
    .setTimestamp();
}
function requestButtons(requestId) {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`vipstore:approve:${requestId}`).setLabel('Aprovar VIP').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`vipstore:reject:${requestId}`).setLabel('Rejeitar').setEmoji('❌').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`vipstore:close:${requestId}`).setLabel('Fechar ticket').setEmoji('🔒').setStyle(ButtonStyle.Secondary)
  )];
}

async function createPurchaseTicket(guild, user, planId) {
  const vip = cfg(guild.id);
  if (vip.purchaseEnabled === false) throw new Error('As aquisições VIP estão pausadas neste servidor.');
  const plan = vipDb.getPlan(guild.id, planId);
  if (!plan || !plan.active) throw new Error('Esse plano VIP não está mais disponível.');
  if (vip.oneOpenTicketPerUser !== false) {
    const existing = vipDb.openRequestForUser(guild.id, user.id);
    if (existing?.channelId && guild.channels.cache.has(existing.channelId)) return { request:existing, channel:guild.channels.cache.get(existing.channelId), reused:true };
    if (existing) vipDb.updateRequestStatus(guild.id, existing.id, 'cancelled', 'system', 'Solicitação órfã substituída por novo ticket.');
  }
  const request = vipDb.createPurchaseRequest(guild.id, user.id, plan);
  const categoryId = String(vip.ticketCategoryId || getChannelId(guild.id, 'ticket_category', '') || '').trim() || null;
  const overwrites = [
    { id:guild.id, deny:[PermissionFlagsBits.ViewChannel] },
    { id:user.id, allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.AttachFiles,PermissionFlagsBits.EmbedLinks] }
  ];
  if (guild.members.me?.id) overwrites.push({ id:guild.members.me.id, allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ManageMessages] });
  for (const roleId of staffRoleIds(guild)) overwrites.push({ id:roleId, allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageMessages] });
  let channel;
  try {
    channel = await guild.channels.create({
      name:`${safeName(vip.ticketPrefix || 'vip')}-${safeName(user.username)}-${request.code.toLowerCase().slice(-5)}`.slice(0,90),
      type:ChannelType.GuildText,
      parent: categoryId && guild.channels.cache.has(categoryId) ? categoryId : undefined,
      topic:`vip-request:${request.id} | vip-owner:${user.id} | vip-plan:${plan.id}`.slice(0,1024),
      permissionOverwrites:overwrites,
      reason:`Nexora VIP • ${request.code}`
    });
    vipDb.setRequestChannel(guild.id, request.id, channel.id);
  } catch (error) {
    vipDb.updateRequestStatus(guild.id, request.id, 'cancelled', 'system', `Falha ao criar canal: ${String(error.message||error).slice(0,300)}`);
    throw error;
  }
  const mentions = staffRoleIds(guild).map(id=>`<@&${id}>`).join(' ');
  await channel.send({
    content: `${user}${vip.mentionStaffOnOpen === false ? '' : (mentions ? ` • ${mentions}` : '')}`.slice(0,2000),
    embeds:[requestEmbed(guild, vipDb.getRequest(guild.id, request.id), plan, user)],
    components:requestButtons(request.id),
    allowedMentions:{ users:[user.id], roles:vip.mentionStaffOnOpen === false ? [] : staffRoleIds(guild) }
  });
  return { request:vipDb.getRequest(guild.id,request.id), channel, reused:false };
}

async function applyMembershipRoles(guild, member, membership, { previousPlanRoleId = null } = {}) {
  const { globalRoleId, planRoleId } = validateMembershipRoles(guild, membership?.planRoleId);
  if (globalRoleId && !member.roles.cache.has(globalRoleId)) await member.roles.add(globalRoleId, 'Nexora VIP');
  if (planRoleId && !member.roles.cache.has(planRoleId)) await member.roles.add(planRoleId, 'Nexora VIP • plano');
  if (previousPlanRoleId && previousPlanRoleId !== planRoleId && previousPlanRoleId !== globalRoleId && member.roles.cache.has(previousPlanRoleId) && canManageRole(guild, previousPlanRoleId)) {
    await member.roles.remove(previousPlanRoleId, 'Nexora VIP • troca de plano').catch(()=>null);
  }
}
async function removeMembershipRoles(guild, member, membership) {
  const vip = cfg(guild.id);
  const globalRoleId = String(vip.roleId || getGuildConfig(guild.id).roles?.vip || '').trim();
  for (const roleId of [membership?.planRoleId, globalRoleId].filter(Boolean)) {
    if (member.roles.cache.has(String(roleId)) && canManageRole(guild, roleId)) await member.roles.remove(String(roleId), 'Nexora VIP • encerrado').catch(()=>null);
  }
}
async function logVip(guild, embed) {
  const vip = cfg(guild.id);
  const channelId = String(vip.logChannelId || getChannelId(guild.id,'logs','') || '').trim();
  const channel = channelId ? guild.channels.cache.get(channelId) : null;
  if (channel?.isSendable?.()) await channel.send({ embeds:[embed] }).catch(()=>null);
}
async function approveRequest(guild, requestId, actorId, note = '') {
  const request = vipDb.getRequest(guild.id, requestId);
  if (!request) throw new Error('Solicitação VIP não encontrada.');
  if (!['open','review'].includes(request.status)) throw new Error(`Essa solicitação já está como ${request.status}.`);
  const plan = vipDb.getPlan(guild.id, request.planId);
  if (!plan) throw new Error('O plano dessa solicitação não existe mais.');
  const member = guild.members.cache.get(request.userId) || await guild.members.fetch(request.userId).catch(()=>null);
  if (!member) throw new Error('O membro não está mais no servidor.');
  const previous = vipDb.getMembership(guild.id, request.userId);
  const vip = cfg(guild.id);
  validateMembershipRoles(guild, plan.roleId);
  const membership = vipDb.grantMembership(guild.id, request.userId, plan, { actorId, requestId, renewalMode: vip.renewalMode === 'reset' ? 'reset' : 'extend' });
  try {
    await applyMembershipRoles(guild, member, membership, { previousPlanRoleId:previous?.planRoleId });
    await vipBenefits.syncMemberBenefits(guild, member);
  } catch (error) {
    vipDb.restoreMembershipRecord(guild.id, request.userId, previous);
    throw error;
  }
  vipDb.updateRequestStatus(guild.id, request.id, 'approved', actorId, note);
  const expires = membership.expiresAt ? `<t:${Math.floor(membership.expiresAt/1000)}:F> (<t:${Math.floor(membership.expiresAt/1000)}:R>)` : 'Vitalício';
  const embed = new EmbedBuilder().setColor(0x57F287).setTitle('✅ VIP aprovado').setDescription(`${member} recebeu **${plan.name}**.`).addFields({name:'Validade',value:expires},{name:'Solicitação',value:`${request.code}`}).setTimestamp();
  if (request.channelId) await guild.channels.cache.get(request.channelId)?.send({ embeds:[embed] }).catch(()=>null);
  if (vip.dmOnApprove !== false) await member.send({ embeds:[embed] }).catch(()=>null);
  await logVip(guild,embed);
  return { request:vipDb.getRequest(guild.id,request.id), membership, plan };
}
async function rejectRequest(guild, requestId, actorId, note = '') {
  const request = vipDb.getRequest(guild.id, requestId);
  if (!request) throw new Error('Solicitação VIP não encontrada.');
  if (!['open','review'].includes(request.status)) throw new Error(`Essa solicitação já está como ${request.status}.`);
  const updated = vipDb.updateRequestStatus(guild.id, requestId, 'rejected', actorId, note);
  const channel = updated.channelId ? guild.channels.cache.get(updated.channelId) : null;
  const embed = new EmbedBuilder().setColor(0xED4245).setTitle('❌ Solicitação VIP rejeitada').setDescription(note ? String(note).slice(0,1500) : 'A Staff encerrou esta solicitação sem ativar o VIP.').setFooter({text:updated.code}).setTimestamp();
  if (channel?.isSendable?.()) await channel.send({embeds:[embed]}).catch(()=>null);
  return updated;
}
async function closeTicket(guild, requestId, actorId) {
  const request = vipDb.getRequest(guild.id,requestId);
  if (!request) throw new Error('Solicitação VIP não encontrada.');
  if (['open','review'].includes(request.status)) vipDb.updateRequestStatus(guild.id,requestId,'closed',actorId,'Ticket fechado sem aprovação.');
  const channel = request.channelId ? guild.channels.cache.get(request.channelId) : null;
  if (channel) await channel.delete(`Nexora VIP • ticket ${request.code} fechado por ${actorId}`).catch(()=>null);
  return vipDb.getRequest(guild.id,requestId);
}
async function grantManual(guild, userId, planId, actorId, { renewalMode = null } = {}) {
  const plan = vipDb.getPlan(guild.id,planId); if(!plan) throw new Error('Plano VIP não encontrado.');
  const member = guild.members.cache.get(String(userId)) || await guild.members.fetch(String(userId)).catch(()=>null); if(!member) throw new Error('Membro não encontrado no servidor.');
  const previous = vipDb.getMembership(guild.id,userId);
  validateMembershipRoles(guild, plan.roleId);
  const membership = vipDb.grantMembership(guild.id,userId,plan,{actorId,renewalMode:renewalMode || (cfg(guild.id).renewalMode==='reset'?'reset':'extend')});
  try {
    await applyMembershipRoles(guild,member,membership,{previousPlanRoleId:previous?.planRoleId});
    await vipBenefits.syncMemberBenefits(guild,member);
    return membership;
  } catch (error) {
    vipDb.restoreMembershipRecord(guild.id,userId,previous);
    throw error;
  }
}
async function revokeManual(guild,userId,actorId,reason='Revogado pela Staff') {
  const current=vipDb.getMembership(guild.id,userId); if(!current) throw new Error('Esse membro não possui registro VIP.');
  const member=guild.members.cache.get(String(userId))||await guild.members.fetch(String(userId)).catch(()=>null);
  if(member) {
    await vipBenefits.cleanupMemberBenefitRoles(guild,member);
    await removeMembershipRoles(guild,member,current);
  }
  return vipDb.revokeMembership(guild.id,userId,{actorId,reason});
}
async function syncAllMemberships(guild, actorId = 'system', { previousGlobalRoleId = null, fetchMissing = true } = {}) {
  const expiredResult = await processExpiredGuild(guild);
  const memberships = vipDb.listMemberships(guild.id, { status:'active', limit:500 }).filter(item => !item.expiresAt || item.expiresAt > Date.now());
  const result = { total:memberships.length, synced:0, skipped:0, expired:Number(expiredResult.expired || 0), warnings:[] };
  for (const original of memberships) {
    try {
      const plan = original.planId ? vipDb.getPlan(guild.id, original.planId) : null;
      const planForSync = plan || { id:original.planId, name:original.planName, roleId:original.planRoleId };
      validateMembershipRoles(guild, planForSync.roleId);
      let member = guild.members.cache.get(original.userId) || null;
      if (!member && fetchMissing) member = await guild.members.fetch(original.userId).catch(()=>null);
      if (!member) { result.skipped++; result.warnings.push(`${original.userId}: membro não encontrado`); continue; }
      let membership = original;
      if (plan && (original.planRoleId !== (plan.roleId || null) || original.planName !== plan.name)) {
        membership = vipDb.updateMembershipPlanSnapshot(guild.id, original.userId, plan, actorId) || original;
      }
      await applyMembershipRoles(guild, member, membership, { previousPlanRoleId: original.planRoleId });
      await vipBenefits.syncMemberBenefits(guild,member);
      const currentGlobal = String(cfg(guild.id).roleId || getGuildConfig(guild.id).roles?.vip || '').trim();
      const oldGlobal = String(previousGlobalRoleId || '').trim();
      if (oldGlobal && oldGlobal !== currentGlobal && oldGlobal !== membership.planRoleId && member.roles.cache.has(oldGlobal) && canManageRole(guild, oldGlobal)) {
        await member.roles.remove(oldGlobal, 'Nexora VIP • sincronização de cargo principal').catch(()=>null);
      }
      result.synced++;
    } catch (error) {
      result.skipped++;
      result.warnings.push(`${original.userId}: ${String(error?.message || error).slice(0,180)}`);
    }
  }
  vipDb.history(guild.id, 'membership.sync-all', { actorId, details:{ total:result.total, synced:result.synced, skipped:result.skipped, expired:result.expired } });
  return result;
}

async function processExpiryNotices(guild) {
  const vip = cfg(guild.id);
  if (vip.expirationEnabled === false || vip.dmExpiryWarnings === false) return { sent:0 };
  const nowMs = Date.now();
  const memberships = vipDb.expiringMemberships(guild.id, nowMs, 7, 500);
  let sent = 0;
  for (const membership of memberships) {
    const remainingMs = Number(membership.expiresAt || 0) - nowMs;
    const remainingDays = remainingMs / 86400000;
    const threshold = remainingDays <= 1 ? 1 : remainingDays <= 3 ? 3 : remainingDays <= 7 ? 7 : null;
    if (!threshold || vipDb.hasExpiryNotice(guild.id, membership.userId, membership.expiresAt, threshold)) continue;
    const member = guild.members.cache.get(membership.userId) || await guild.members.fetch(membership.userId).catch(()=>null);
    if (!member) continue;
    const when = `<t:${Math.floor(Number(membership.expiresAt)/1000)}:F> (<t:${Math.floor(Number(membership.expiresAt)/1000)}:R>)`;
    const ok = await member.send([
      `⏳ Seu **${membership.planName}** em **${guild.name}** está perto de vencer.`,
      `**Vencimento:** ${when}`,
      threshold === 1 ? 'Seu VIP vence em menos de 24 horas.' : `Faltam aproximadamente **${threshold} dias**.`,
      'Use `/vip` para consultar as opções de renovação.'
    ].join('\n')).then(()=>true).catch(()=>false);
    if (ok) {
      vipDb.markExpiryNotice(guild.id, membership.userId, membership.expiresAt, threshold);
      vipDb.history(guild.id, 'membership.expiry-warning', { userId:membership.userId, actorId:'system', details:{ threshold, expiresAt:membership.expiresAt } });
      sent++;
    }
  }
  return { sent };
}

async function processExpiredGuild(guild) {
  const vip = cfg(guild.id);
  if (vip.expirationEnabled === false || vip.autoRemoveExpiredRole === false) return { expired:0 };
  const due=vipDb.dueMemberships(guild.id,Date.now(),250); let expired=0;
  for(const membership of due){
    const member=guild.members.cache.get(membership.userId)||await guild.members.fetch(membership.userId).catch(()=>null);
    if(member) {
      await vipBenefits.cleanupMemberBenefitRoles(guild,member);
      await removeMembershipRoles(guild,member,membership);
    }
    vipDb.expireMembership(guild.id,membership.userId,'system'); expired++;
    if(member && vip.dmOnExpire !== false){
      await member.send(`💎 Seu **${membership.planName}** em **${guild.name}** expirou. Use \`/vip\` para ver as opções de renovação.`).catch(()=>null);
    }
  }
  return {expired};
}
function startExpiryWorker(client) {
  let running=false;
  const run=async()=>{ if(running)return; running=true; try{for(const guild of client.guilds.cache.values()){ await processExpiryNotices(guild).catch(error=>console.error(`❌ VIP aviso ${guild.name}:`,error)); await processExpiredGuild(guild).catch(error=>console.error(`❌ VIP expiração ${guild.name}:`,error)); }}finally{running=false;} };
  run().catch(()=>null);
  const timer=setInterval(()=>run().catch(()=>null),5*60*1000); timer.unref?.(); return timer;
}
async function publishPanel(guild, channelId, actorId = 'dashboard') {
  const vip=cfg(guild.id); const id=String(channelId || vip.panelChannelId || '').trim();
  const channel=id ? guild.channels.cache.get(id) : null;
  if(!channel?.isSendable?.()) throw new Error('Selecione um canal de texto válido para publicar o painel VIP.');
  const payload=publicPanelPayload(guild); let message=null;
  const existingId=String(vip.panelMessageId||'').trim();
  if(existingId){ const existing=await channel.messages.fetch(existingId).catch(()=>null); if(existing) message=await existing.edit(payload).catch(()=>null); }
  if(!message) message=await channel.send(payload);
  const { updateGuildConfig } = require('../../utils/guild-customization');
  updateGuildConfig(guild.id,{vip:{panelChannelId:channel.id,panelMessageId:message.id}});
  vipDb.history(guild.id,'panel.publish',{actorId,details:{channelId:channel.id,messageId:message.id}});
  return {channelId:channel.id,messageId:message.id};
}

module.exports={
  money,durationLabel,activePlans,allPlans,staffRoleIds,publicPanelPayload,createPurchaseTicket,
  approveRequest,rejectRequest,closeTicket,grantManual,revokeManual,processExpiredGuild,startExpiryWorker,publishPanel,
  canManageRole,validateMembershipRoles,applyMembershipRoles,removeMembershipRoles,syncAllMemberships
};
