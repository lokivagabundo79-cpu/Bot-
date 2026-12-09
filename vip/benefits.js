const {
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');
const vipDb = require('./database');
const { getGuildConfig, getChannelId, updateGuildConfig, hexToInt } = require('../../utils/guild-customization');
const { getBenefitConfig, getVipPlanForUser } = require('../../utils/vip-service');
const eventDb = require('../events/database');

const DEFAULT_COLORS = Object.freeze([
  { key:'sakura', name:'Rosa Sakura', hex:'#F4A7B9' },
  { key:'vinho', name:'Vinho', hex:'#8B1E3F' },
  { key:'lilas', name:'Lilás', hex:'#B692F6' },
  { key:'azul', name:'Azul', hex:'#5B8FF9' },
  { key:'ciano', name:'Ciano', hex:'#38BDF8' },
  { key:'verde', name:'Verde', hex:'#55D187' },
  { key:'dourado', name:'Dourado', hex:'#F7C948' },
  { key:'vermelho', name:'Vermelho', hex:'#ED4245' }
]);
const KUROGRAM_FRAMES = Object.freeze(['sakura','gold','neon','royal','minimal']);
const TYPE_LABELS = Object.freeze({ emoji:'Emoji', sticker:'Figurinha', event:'Evento mensal', onrp:'Benefício ON-RP' });

function vipCfg(guildId) { return getGuildConfig(guildId).vip || {}; }
function cleanName(value, fallback = 'VIP') {
  const text = String(value || '').replace(/[@`\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0,80);
  return text || fallback;
}
function cleanExpressionName(value, fallback = 'vip') {
  let text = String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_]/g,'_').replace(/_+/g,'_').replace(/^_+|_+$/g,'').slice(0,32);
  if (text.length < 2) text = `${fallback}_${Math.random().toString(36).slice(2,6)}`;
  return text.slice(0,32);
}
function validHex(value) { return /^#[0-9A-Fa-f]{6}$/.test(String(value || '').trim()); }
function validUrl(value) {
  if (!value) return true;
  try { const url = new URL(String(value)); return ['http:','https:'].includes(url.protocol); } catch { return false; }
}
function safeChannelName(value) {
  return String(value || 'vip').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,36) || 'vip';
}
function memberContext(guildId, userId, benefitKey) {
  const ctx = getBenefitConfig(guildId, userId, benefitKey);
  if (!ctx.membership || !ctx.plan) throw new Error('Você precisa possuir um VIP ativo para usar este benefício.');
  if (!ctx.enabled) throw new Error('Seu plano VIP não inclui este benefício.');
  return ctx;
}
function staffRoleIds(guild) {
  const config = getGuildConfig(guild.id);
  const vip = config.vip || {};
  return [...new Set([vip.staffRoleId, config.roles?.ticket_support, config.roles?.staff, config.roles?.all_commands].filter(Boolean).map(String))]
    .filter(roleId => guild.roles.cache.has(roleId));
}
function roleManageable(guild, role) {
  const me = guild.members.me;
  return Boolean(role && !role.managed && role.id !== guild.id && me?.roles?.highest?.comparePositionTo(role) > 0);
}

function colorPalette(guildId) {
  const configured = vipCfg(guildId).colorPalette;
  const source = Array.isArray(configured) && configured.length ? configured : DEFAULT_COLORS;
  const seen = new Set();
  return source.map((item,index) => {
    const name = cleanName(item?.name || item?.label || `Cor ${index + 1}`, `Cor ${index + 1}`).slice(0,40);
    const key = safeChannelName(item?.key || name).slice(0,32) || `color-${index + 1}`;
    return { key, name, hex:validHex(item?.hex) ? String(item.hex).toUpperCase() : '#F4A7B9', roleId:String(item?.roleId || '') };
  }).filter(item => !seen.has(item.key) && seen.add(item.key)).slice(0,20);
}

async function setCustomRole(guild, member, { name, color }) {
  memberContext(guild.id, member.id, 'customRole');
  if (!validHex(color)) throw new Error('Use uma cor HEX válida, por exemplo `#F4A7B9`.');
  const cfg = vipCfg(guild.id);
  const safeName = cleanName(name, `${cfg.customRolePrefix || 'VIP'} ${member.displayName}`);
  const stored = vipDb.getCustomization(guild.id, member.id);
  let role = stored.customRoleId ? guild.roles.cache.get(stored.customRoleId) : null;
  if (role && !roleManageable(guild, role)) role = null;
  const payload = { name:safeName, color:hexToInt(color,0xF4A7B9), hoist:false, mentionable:false, permissions:[], reason:`Nexora VIP • cargo personalizado de ${member.user.username}` };
  if (role) await role.edit(payload);
  else role = await guild.roles.create(payload);
  if (!member.roles.cache.has(role.id)) await member.roles.add(role, 'Nexora VIP • cargo personalizado');
  const updated = vipDb.updateCustomization(guild.id, member.id, { customRoleId:role.id, customRoleName:safeName, customRoleColor:String(color).toUpperCase(), actorId:member.id });
  vipDb.history(guild.id,'benefit.custom-role.apply',{userId:member.id,actorId:member.id,details:{roleId:role.id,name:safeName,color:String(color).toUpperCase()}});
  return updated;
}

async function ensurePaletteRole(guild, color) {
  let role = color.roleId ? guild.roles.cache.get(color.roleId) : null;
  if (!role) role = guild.roles.cache.find(item => !item.managed && item.name === `VIP Cor • ${color.name}`) || null;
  const payload = { name:`VIP Cor • ${color.name}`.slice(0,100), color:hexToInt(color.hex,0xF4A7B9), hoist:false, mentionable:false, permissions:[], reason:'Nexora VIP • paleta de cores' };
  if (role && roleManageable(guild, role)) await role.edit(payload).catch(()=>null);
  else if (!role) role = await guild.roles.create(payload);
  if (!role) throw new Error('Não consegui criar o cargo da cor VIP.');
  if (String(color.roleId || '') !== role.id) {
    const palette = colorPalette(guild.id).map(item => item.key === color.key ? { ...item, roleId:role.id } : item);
    updateGuildConfig(guild.id,{vip:{colorPalette:palette}});
  }
  return role;
}

async function setVipColor(guild, member, colorKey) {
  memberContext(guild.id, member.id, 'colors');
  const palette = colorPalette(guild.id);
  const color = palette.find(item => item.key === String(colorKey));
  if (!color) throw new Error('Essa cor VIP não existe mais.');
  const stored = vipDb.getCustomization(guild.id, member.id);
  const role = await ensurePaletteRole(guild,color);
  if (stored.colorRoleId && stored.colorRoleId !== role.id) {
    const previous = guild.roles.cache.get(stored.colorRoleId);
    if (previous && member.roles.cache.has(previous.id) && roleManageable(guild,previous)) await member.roles.remove(previous,'Nexora VIP • troca de cor').catch(()=>null);
  }
  for (const item of colorPalette(guild.id)) {
    if (!item.roleId || item.roleId === role.id) continue;
    if (member.roles.cache.has(item.roleId)) await member.roles.remove(item.roleId,'Nexora VIP • cor exclusiva').catch(()=>null);
  }
  if (!member.roles.cache.has(role.id)) await member.roles.add(role,'Nexora VIP • cor escolhida');
  const updated = vipDb.updateCustomization(guild.id,member.id,{colorKey:color.key,colorRoleId:role.id,actorId:member.id});
  vipDb.history(guild.id,'benefit.color.apply',{userId:member.id,actorId:member.id,details:{key:color.key,hex:color.hex,roleId:role.id}});
  return { customization:updated, color, role };
}

function setKurogramCustomization(guildId, userId, data = {}) {
  memberContext(guildId,userId,'kurogramCustomization');
  const bannerUrl=String(data.bannerUrl||'').trim();
  const color=String(data.color||'').trim().toUpperCase();
  const frame=String(data.frame||'sakura').toLowerCase();
  if(!validUrl(bannerUrl)) throw new Error('O banner precisa ser uma URL http/https válida.');
  if(color && !validHex(color)) throw new Error('A cor do Kurogram precisa estar em HEX, como `#F4A7B9`.');
  if(!KUROGRAM_FRAMES.includes(frame)) throw new Error(`Moldura inválida. Use: ${KUROGRAM_FRAMES.join(', ')}.`);
  return vipDb.updateCustomization(guildId,userId,{kurogramBannerUrl:bannerUrl,kurogramColor:color,kurogramFrame:frame,actorId:userId});
}

function monthlyAllowance(guildId,userId,benefitKey,limit) {
  const key=vipDb.currentMonthKey();
  const used=vipDb.usageTotal(guildId,userId,benefitKey,key);
  return {periodKey:key,limit:Math.max(0,Number(limit)||0),used,remaining:Math.max(0,(Math.max(0,Number(limit)||0))-used)};
}
function assertAllowance(guildId,userId,benefitKey,limit,label) {
  const info=monthlyAllowance(guildId,userId,benefitKey,limit);
  if(info.limit<=0) throw new Error(`${label} está desativado para este plano.`);
  if(info.used>=info.limit) throw new Error(`Você já usou sua cota de **${label}** deste mês (${info.used}/${info.limit}).`);
  return info;
}

async function createRequestChannel(guild,user,request,{title,description,instructions}) {
  const vip=vipCfg(guild.id);
  const categoryId=String(vip.benefitTicketCategoryId || vip.ticketCategoryId || getChannelId(guild.id,'ticket_category','') || '').trim();
  const overwrites=[
    {id:guild.id,deny:[PermissionFlagsBits.ViewChannel]},
    {id:user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.AttachFiles,PermissionFlagsBits.EmbedLinks]}
  ];
  if(guild.members.me?.id)overwrites.push({id:guild.members.me.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ManageMessages]});
  for(const roleId of staffRoleIds(guild))overwrites.push({id:roleId,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageMessages]});
  const channel=await guild.channels.create({
    name:`vip-${safeChannelName(request.type)}-${safeChannelName(user.username)}-${request.code.toLowerCase().slice(-4)}`.slice(0,90),
    type:ChannelType.GuildText,
    parent:categoryId && guild.channels.cache.has(categoryId)?categoryId:undefined,
    topic:`vip-benefit:${request.id} | vip-owner:${user.id} | vip-type:${request.type}`.slice(0,1024),
    permissionOverwrites:overwrites,
    reason:`Nexora VIP benefício • ${request.code}`
  });
  vipDb.setBenefitRequestChannel(guild.id,request.id,channel.id);
  const embed=new EmbedBuilder().setColor(hexToInt(vip.color||'#F4A7B9',0xF4A7B9)).setTitle(title).setDescription(description).addFields({name:'📋 Instruções',value:String(instructions||'Aguarde a Staff.').slice(0,1024)},{name:'🆔 Solicitação',value:`${request.code} • ${TYPE_LABELS[request.type]||request.type}`}).setFooter({text:'Nexora VIP Benefits'}).setTimestamp();
  const row=new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`vipbenefit:approve:${request.id}`).setLabel(request.type==='emoji'?'Criar emoji':request.type==='sticker'?'Criar figurinha':'Aprovar benefício').setStyle(ButtonStyle.Success).setEmoji('✅'),
    new ButtonBuilder().setCustomId(`vipbenefit:reject:${request.id}`).setLabel('Rejeitar').setStyle(ButtonStyle.Danger).setEmoji('❌'),
    new ButtonBuilder().setCustomId(`vipbenefit:close:${request.id}`).setLabel('Fechar').setStyle(ButtonStyle.Secondary).setEmoji('🔒')
  );
  const mentions=staffRoleIds(guild);
  await channel.send({content:`${user}${mentions.length?` • ${mentions.map(id=>`<@&${id}>`).join(' ')}`:''}`.slice(0,2000),embeds:[embed],components:[row],allowedMentions:{users:[user.id],roles:mentions}});
  return channel;
}

async function createExpressionRequest(guild,user,type) {
  const key=type==='sticker'?'sticker':'emoji';
  const ctx=memberContext(guild.id,user.id,'expressions');
  const limit=key==='emoji'?ctx.config.emojiLimit:ctx.config.stickerLimit;
  const allowance=assertAllowance(guild.id,user.id,key,limit,key==='emoji'?'emojis VIP':'figurinhas VIP');
  const existing=vipDb.openBenefitRequest(guild.id,user.id,key);
  if(existing?.channelId&&guild.channels.cache.has(existing.channelId)) return {request:existing,channel:guild.channels.cache.get(existing.channelId),reused:true,allowance};
  const request=vipDb.createBenefitRequest(guild.id,user.id,ctx.plan.id,key,{},{periodKey:allowance.periodKey});
  try {
    const channel=await createRequestChannel(guild,user,request,{
      title:key==='emoji'?'😀 Solicitação de emoji VIP':'🧩 Solicitação de figurinha VIP',
      description:`${user}, envie **uma imagem** neste canal para usar sua cota VIP.`,
      instructions:[
        '1. Envie a imagem como anexo neste canal.',
        '2. Na mesma mensagem, se quiser, escreva `nome: seu_nome`.',
        `3. Sua cota atual é **${allowance.used}/${allowance.limit}** neste mês.`,
        '4. A Staff clica no botão verde e o Nexora cria no servidor automaticamente.'
      ].join('\n')
    });
    return {request:vipDb.getBenefitRequest(guild.id,request.id),channel,reused:false,allowance};
  } catch(error) {
    vipDb.updateBenefitRequestStatus(guild.id,request.id,'cancelled','system',`Falha ao criar canal: ${String(error.message||error).slice(0,300)}`);
    throw error;
  }
}

async function createEventRequest(guild,user,data) {
  const ctx=memberContext(guild.id,user.id,'monthlyEvent');
  const allowance=assertAllowance(guild.id,user.id,'event',ctx.config.limit,'eventos VIP');
  const existing=vipDb.openBenefitRequest(guild.id,user.id,'event');
  if(existing?.channelId&&guild.channels.cache.has(existing.channelId)) return {request:existing,channel:guild.channels.cache.get(existing.channelId),reused:true,allowance};
  const payload={title:cleanName(data.title,'Evento VIP'),description:String(data.description||'').trim().slice(0,1500),scheduledAt:Number(data.scheduledAt)||0,notes:String(data.notes||'').trim().slice(0,1000)};
  if(!payload.scheduledAt || payload.scheduledAt < Date.now()+5*60*1000) throw new Error('Escolha uma data/hora futura para o evento.');
  const request=vipDb.createBenefitRequest(guild.id,user.id,ctx.plan.id,'event',payload,{periodKey:allowance.periodKey});
  const channel=await createRequestChannel(guild,user,request,{
    title:'🎉 Evento mensal VIP',description:`**${payload.title}**\n${payload.description||'Sem descrição.'}`,
    instructions:`Data sugerida: <t:${Math.floor(payload.scheduledAt/1000)}:F>\nA Staff pode conversar com você aqui e depois aprovar. Ao aprovar, o Nexora publica o evento automaticamente.`
  });
  return {request:vipDb.getBenefitRequest(guild.id,request.id),channel,reused:false,allowance};
}

async function createOnRpRequest(guild,user,data) {
  const ctx=memberContext(guild.id,user.id,'onRp');
  const allowance=assertAllowance(guild.id,user.id,'onrp',ctx.config.claimsPerMonth,'benefícios ON-RP');
  const existing=vipDb.openBenefitRequest(guild.id,user.id,'onrp');
  if(existing?.channelId&&guild.channels.cache.has(existing.channelId)) return {request:existing,channel:guild.channels.cache.get(existing.channelId),reused:true,allowance};
  const catalog=String(vipCfg(guild.id).onRpBenefitsText||'').split('\n').map(v=>v.trim()).filter(Boolean);
  const selected=String(data.benefit||'').trim().slice(0,200);
  if(catalog.length && !catalog.includes(selected)) throw new Error('Esse benefício ON-RP não está mais disponível.');
  const payload={benefit:selected||'Benefício ON-RP',reason:String(data.reason||'').trim().slice(0,1200)};
  const request=vipDb.createBenefitRequest(guild.id,user.id,ctx.plan.id,'onrp',payload,{periodKey:allowance.periodKey});
  const channel=await createRequestChannel(guild,user,request,{
    title:'🎭 Benefício ON-RP VIP',description:`**${payload.benefit}**\n${payload.reason||'Sem observações adicionais.'}`,
    instructions:`Uso do mês: **${allowance.used}/${allowance.limit}**. A Staff deve conferir se a solicitação respeita as regras do RP antes de aprovar.`
  });
  return {request:vipDb.getBenefitRequest(guild.id,request.id),channel,reused:false,allowance};
}

async function fetchExpressionAttachment(channel,userId) {
  const messages=await channel.messages.fetch({limit:50});
  const message=[...messages.values()].filter(msg=>msg.author?.id===String(userId)&&msg.attachments?.size).sort((a,b)=>b.createdTimestamp-a.createdTimestamp)[0];
  if(!message) throw new Error('Não encontrei uma imagem enviada pelo VIP neste ticket.');
  const attachment=[...message.attachments.values()].find(file=>!file.contentType||String(file.contentType).startsWith('image/'));
  if(!attachment) throw new Error('O anexo precisa ser uma imagem.');
  if(Number(attachment.size||0)>2*1024*1024) throw new Error('A imagem está muito grande. Envie uma imagem de até 2 MB.');
  const nameMatch=String(message.content||'').match(/(?:nome\s*:\s*)([a-zA-Z0-9_\-]{2,40})/i);
  const baseName=nameMatch?.[1]||String(attachment.name||'vip').replace(/\.[^.]+$/,'');
  const response=await fetch(attachment.url);
  if(!response.ok) throw new Error('Não consegui baixar o anexo do Discord.');
  return {buffer:Buffer.from(await response.arrayBuffer()),name:cleanExpressionName(baseName),message,attachment};
}

async function publishVipEvent(guild,request) {
  const payload=request.payload||{};
  const vip=vipCfg(guild.id);
  const channelId=String(vip.eventChannelId||getChannelId(guild.id,'events','')||'').trim();
  const channel=channelId?guild.channels.cache.get(channelId):null;
  if(!channel?.isSendable?.()) throw new Error('Configure o canal de eventos antes de aprovar este benefício VIP.');
  const event=eventDb.createEvent(guild.id,String(payload.title||'Evento VIP').slice(0,120),String(payload.description||'').slice(0,1500),Number(payload.scheduledAt),request.userId,'none',0);
  const unix=Math.floor(Number(event.scheduled_at)/1000);
  const embed=new EmbedBuilder().setColor(hexToInt(vip.color||'#F4A7B9',0xF4A7B9)).setTitle(`💎🎉 ${event.title}`).setDescription(`${event.description||'Evento VIP do servidor.'}\n\n> Evento criado por benefício VIP e aprovado pela Staff.`).addFields({name:'📅 Data',value:`<t:${unix}:F>\n<t:${unix}:R>`},{name:'👤 Organizador',value:`<@${event.creator_id}>`,inline:true},{name:'💎 Origem',value:'Evento mensal VIP',inline:true}).setFooter({text:`Evento #${event.id} • Nexora VIP`}).setTimestamp();
  const buttons=new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`event_join_${event.id}`).setLabel('Participar').setEmoji('🎟️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`event_leave_${event.id}`).setLabel('Sair').setEmoji('🚪').setStyle(ButtonStyle.Secondary)
  );
  const message=await channel.send({content:`🎉 Evento VIP de <@${request.userId}>`,embeds:[embed],components:[buttons],allowedMentions:{users:[request.userId]}});
  eventDb.setDiscordData(guild.id,event.id,channel.id,message.id);
  return {eventId:event.id,channelId:channel.id,messageId:message.id};
}

async function approveBenefitRequest(guild,requestId,actorId,note='') {
  const request=vipDb.getBenefitRequest(guild.id,requestId);
  if(!request) throw new Error('Solicitação de benefício VIP não encontrada.');
  if(!['open','review'].includes(request.status)) throw new Error(`Essa solicitação já está como ${request.status}.`);
  const member=guild.members.cache.get(request.userId)||await guild.members.fetch(request.userId).catch(()=>null);
  if(!member) throw new Error('O VIP não está mais no servidor.');
  const {membership,plan}=getVipPlanForUser(guild.id,request.userId);
  if(!membership||!plan) throw new Error('O VIP não possui mais uma assinatura ativa.');
  let result={};
  if(request.type==='emoji'||request.type==='sticker'){
    const ctx=memberContext(guild.id,request.userId,'expressions');
    const limit=request.type==='emoji'?ctx.config.emojiLimit:ctx.config.stickerLimit;
    assertAllowance(guild.id,request.userId,request.type,limit,request.type==='emoji'?'emojis VIP':'figurinhas VIP');
    const channel=request.channelId?guild.channels.cache.get(request.channelId):null;
    if(!channel?.isTextBased?.()) throw new Error('O canal da solicitação não existe mais.');
    const file=await fetchExpressionAttachment(channel,request.userId);
    if(request.type==='emoji'){
      const emoji=await guild.emojis.create({attachment:file.buffer,name:file.name,reason:`Nexora VIP • ${request.code}`});
      result={emojiId:emoji.id,name:emoji.name};
    }else{
      const sticker=await guild.stickers.create({file:file.buffer,name:cleanName(file.name,'VIP').slice(0,30),tags:'💎',description:`VIP • ${member.user.username}`.slice(0,100),reason:`Nexora VIP • ${request.code}`});
      result={stickerId:sticker.id,name:sticker.name};
    }
    vipDb.recordUsage(guild.id,request.userId,request.type,{periodKey:request.periodKey,details:{requestId:request.id,...result}});
  }else if(request.type==='event'){
    const ctx=memberContext(guild.id,request.userId,'monthlyEvent');
    assertAllowance(guild.id,request.userId,'event',ctx.config.limit,'eventos VIP');
    result=await publishVipEvent(guild,request);
    vipDb.recordUsage(guild.id,request.userId,'event',{periodKey:request.periodKey,details:{requestId:request.id,...result}});
  }else if(request.type==='onrp'){
    const ctx=memberContext(guild.id,request.userId,'onRp');
    assertAllowance(guild.id,request.userId,'onrp',ctx.config.claimsPerMonth,'benefícios ON-RP');
    result={benefit:request.payload?.benefit||'Benefício ON-RP'};
    vipDb.recordUsage(guild.id,request.userId,'onrp',{periodKey:request.periodKey,details:{requestId:request.id,...result}});
  }else throw new Error('Tipo de benefício VIP desconhecido.');
  const updated=vipDb.updateBenefitRequestStatus(guild.id,request.id,'approved',actorId,note);
  const channel=updated.channelId?guild.channels.cache.get(updated.channelId):null;
  const embed=new EmbedBuilder().setColor(0x57F287).setTitle('✅ Benefício VIP aprovado').setDescription(`<@${request.userId}>, sua solicitação **${TYPE_LABELS[request.type]||request.type}** foi aprovada.`).setFooter({text:request.code}).setTimestamp();
  if(channel?.isSendable?.())await channel.send({embeds:[embed],allowedMentions:{users:[request.userId]}}).catch(()=>null);
  await member.send({embeds:[embed]}).catch(()=>null);
  return {request:updated,result};
}

async function rejectBenefitRequest(guild,requestId,actorId,note='') {
  const request=vipDb.getBenefitRequest(guild.id,requestId);if(!request)throw new Error('Solicitação de benefício VIP não encontrada.');
  if(!['open','review'].includes(request.status))throw new Error(`Essa solicitação já está como ${request.status}.`);
  const updated=vipDb.updateBenefitRequestStatus(guild.id,requestId,'rejected',actorId,note);
  const channel=updated.channelId?guild.channels.cache.get(updated.channelId):null;
  if(channel?.isSendable?.())await channel.send({embeds:[new EmbedBuilder().setColor(0xED4245).setTitle('❌ Benefício VIP rejeitado').setDescription(String(note||'A Staff rejeitou esta solicitação.').slice(0,1500)).setFooter({text:updated.code}).setTimestamp()]}).catch(()=>null);
  return updated;
}
async function closeBenefitRequest(guild,requestId,actorId) {
  const request=vipDb.getBenefitRequest(guild.id,requestId);if(!request)throw new Error('Solicitação de benefício VIP não encontrada.');
  if(['open','review'].includes(request.status))vipDb.updateBenefitRequestStatus(guild.id,requestId,'closed',actorId,'Ticket fechado sem aprovação.');
  const channel=request.channelId?guild.channels.cache.get(request.channelId):null;
  if(channel)await channel.delete(`Nexora VIP benefício • ${request.code} fechado por ${actorId}`).catch(()=>null);
  return vipDb.getBenefitRequest(guild.id,requestId);
}

async function cleanupMemberBenefitRoles(guild,member,{deleteCustomRole=true}={}) {
  const stored=vipDb.getCustomization(guild.id,member.id);
  if(stored.colorRoleId&&member.roles.cache.has(stored.colorRoleId))await member.roles.remove(stored.colorRoleId,'Nexora VIP • benefício encerrado').catch(()=>null);
  if(stored.customRoleId){
    const role=guild.roles.cache.get(stored.customRoleId);
    if(role&&member.roles.cache.has(role.id))await member.roles.remove(role,'Nexora VIP • benefício encerrado').catch(()=>null);
    if(deleteCustomRole&&role&&roleManageable(guild,role))await role.delete('Nexora VIP • assinatura encerrada').catch(()=>null);
  }
  vipDb.updateCustomization(guild.id,member.id,{customRoleId:deleteCustomRole?null:stored.customRoleId,colorRoleId:null,actorId:'system'});
}

async function syncMemberBenefits(guild,member) {
  const stored=vipDb.getCustomization(guild.id,member.id);
  const {membership}=getVipPlanForUser(guild.id,member.id);
  if(!membership){await cleanupMemberBenefitRoles(guild,member);return {synced:false};}
  const custom=getBenefitConfig(guild.id,member.id,'customRole');
  if(custom.enabled&&stored.customRoleName&&stored.customRoleColor){
    await setCustomRole(guild,member,{name:stored.customRoleName,color:stored.customRoleColor}).catch(()=>null);
  }else if(stored.customRoleId){
    const role=guild.roles.cache.get(stored.customRoleId);if(role&&member.roles.cache.has(role.id))await member.roles.remove(role,'Nexora VIP • plano sem cargo personalizado').catch(()=>null);
  }
  const colors=getBenefitConfig(guild.id,member.id,'colors');
  if(colors.enabled&&stored.colorKey)await setVipColor(guild,member,stored.colorKey).catch(()=>null);
  else if(stored.colorRoleId&&member.roles.cache.has(stored.colorRoleId))await member.roles.remove(stored.colorRoleId,'Nexora VIP • plano sem cores').catch(()=>null);
  return {synced:true};
}

function benefitStatus(guildId,userId) {
  const {membership,plan}=getVipPlanForUser(guildId,userId);
  if(!membership||!plan)return null;
  const benefits=vipDb.normalizeBenefits(plan.benefits||{});
  const usage={
    emoji:monthlyAllowance(guildId,userId,'emoji',benefits.expressions.emojiLimit),
    sticker:monthlyAllowance(guildId,userId,'sticker',benefits.expressions.stickerLimit),
    event:monthlyAllowance(guildId,userId,'event',benefits.monthlyEvent.limit),
    onrp:monthlyAllowance(guildId,userId,'onrp',benefits.onRp.claimsPerMonth)
  };
  return {membership,plan,benefits,usage,customization:vipDb.getCustomization(guildId,userId),palette:colorPalette(guildId)};
}

module.exports={
  DEFAULT_COLORS,KUROGRAM_FRAMES,TYPE_LABELS,colorPalette,memberContext,benefitStatus,monthlyAllowance,
  setCustomRole,setVipColor,setKurogramCustomization,createExpressionRequest,createEventRequest,createOnRpRequest,
  approveBenefitRequest,rejectBenefitRequest,closeBenefitRequest,cleanupMemberBenefitRoles,syncMemberBenefits
};
