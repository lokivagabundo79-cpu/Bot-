const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require('discord.js');

const pointsDb = require('../database');
const vipDb = require('../systems/vip/database');
const vipSystem = require('../systems/vip/service');
const vipBenefits = require('../systems/vip/benefits');
const { getGuildConfig, hexToInt } = require('../utils/guild-customization');
const { getVipRoleId, isVipEnabled, isVipMember, vipModeLabel } = require('../utils/vip-service');
const { canManage, hasNexoraPermission } = require('../utils/permissions');
const { appearanceFor, moduleColor } = require('../utils/module-appearance');

const PREFIX = 'vipmember';
const STORE_PREFIX = 'vipstore';
const BENEFIT_PREFIX = 'vipbenefit';

const data = new SlashCommandBuilder()
  .setName('vip')
  .setDescription('Veja planos VIP, compre, renove e use seus benefícios.');

function formatNumber(value) { return new Intl.NumberFormat('pt-BR').format(Math.max(0, Number(value) || 0)); }
function safeUrl(value) {
  const text=String(value||'').trim(); if(!text)return null;
  try{const url=new URL(text);return ['http:','https:'].includes(url.protocol)?url.toString():null;}catch{return null;}
}
function expiryLabel(timestamp) {
  if (!timestamp) return '♾️ Vitalício';
  const unix=Math.floor(Number(timestamp)/1000);
  return `<t:${unix}:F>\n<t:${unix}:R>`;
}
function purchaseOptions(guildId) {
  const vip=getGuildConfig(guildId).vip||{};
  return vipSystem.activePlans(guildId).slice(0,25).map(plan=>({
    label:String(plan.name).slice(0,100),
    value:plan.id,
    description:`${plan.priceCents>0?vipSystem.money(plan.priceCents,vip.currency||'BRL'):'Grátis / aquisição'} • ${vipSystem.durationLabel(plan.durationDays)}`.slice(0,100),
    emoji:plan.featured?'⭐':'💎'
  }));
}
function purchaseRow(guildId, placeholder='Comprar / renovar VIP') {
  const options=purchaseOptions(guildId); if(!options.length)return null;
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`${STORE_PREFIX}:plan`).setPlaceholder(`💳 ${placeholder}`.slice(0,150)).setMinValues(1).setMaxValues(1).addOptions(options)
  );
}
function enabledBenefitCount(benefits) {
  return Object.values(benefits||{}).filter(item=>item?.enabled!==false).length;
}
function benefitLines(status,vip) {
  if(!status)return [];
  const b=status.benefits, usage=status.usage, plan=status.plan;
  return [
    b.customRole.enabled ? '🎭 Cargo personalizado — nome + cor estética' : null,
    b.expressions.enabled ? `😀 Emojis ${usage.emoji.used}/${usage.emoji.limit} • Figurinhas ${usage.sticker.used}/${usage.sticker.limit} neste mês` : null,
    b.colors.enabled ? `🎨 ${status.palette.length} cores VIP disponíveis` : null,
    b.monthlyEvent.enabled ? `🎉 Evento mensal ${usage.event.used}/${usage.event.limit}` : null,
    b.giveawayBoost.enabled ? `🎟️ ${b.giveawayBoost.entries} entradas em sorteios VIP${b.giveawayBoost.bypassRequirements?' + dispensa requisitos secundários':''}` : null,
    b.onRp.enabled ? `🎬 Benefícios ON-RP ${usage.onrp.used}/${usage.onrp.limit}` : null,
    b.pointsBonus.enabled ? `⭐ +${plan.pointBonus ?? vip.pointBonus ?? 1} ponto por aula/pontuação elegível` : null,
    b.kurogramCooldown.enabled ? `⏱️ Kurogram: cooldown de ${b.kurogramCooldown.minutes} min` : null,
    b.kurogramBadge.enabled ? '💎 Badge VIP no Kurogram' : null,
    b.kurogramCustomization.enabled ? '🌸 Kurogram: banner, cor e moldura exclusiva' : null
  ].filter(Boolean);
}
function benefitActionRows(guildId,userId) {
  const status=vipBenefits.benefitStatus(guildId,userId); if(!status)return [];
  const b=status.benefits;
  const buttons=[];
  if(b.customRole.enabled)buttons.push(new ButtonBuilder().setCustomId(`${PREFIX}:role`).setLabel('Cargo personalizado').setEmoji('🎭').setStyle(ButtonStyle.Secondary));
  if(b.colors.enabled)buttons.push(new ButtonBuilder().setCustomId(`${PREFIX}:colors`).setLabel('Cores VIP').setEmoji('🎨').setStyle(ButtonStyle.Secondary));
  if(b.kurogramCustomization.enabled)buttons.push(new ButtonBuilder().setCustomId(`${PREFIX}:kurogram`).setLabel('Personalizar Kurogram').setEmoji('🌸').setStyle(ButtonStyle.Secondary));
  if(b.expressions.enabled)buttons.push(new ButtonBuilder().setCustomId(`${PREFIX}:expressions`).setLabel('Emoji / Figurinha').setEmoji('😀').setStyle(ButtonStyle.Secondary));
  if(b.monthlyEvent.enabled)buttons.push(new ButtonBuilder().setCustomId(`${PREFIX}:event`).setLabel('Evento mensal').setEmoji('🎉').setStyle(ButtonStyle.Primary));
  if(b.onRp.enabled)buttons.push(new ButtonBuilder().setCustomId(`${PREFIX}:onrp`).setLabel('Benefício ON-RP').setEmoji('🎬').setStyle(ButtonStyle.Primary));
  buttons.push(new ButtonBuilder().setCustomId(`${PREFIX}:refresh`).setLabel('Atualizar').setEmoji('🔄').setStyle(ButtonStyle.Secondary));
  const rows=[];
  for(let i=0;i<buttons.length;i+=5)rows.push(new ActionRowBuilder().addComponents(buttons.slice(i,i+5)));
  return rows;
}

function memberPanelPayload(interaction) {
  const guildId=interaction.guildId;
  const cfg=getGuildConfig(guildId); const vip=cfg.vip||{}; const appearance=appearanceFor(guildId,'vip');
  const stats=vipDb.getStats(guildId,interaction.user.id); const points=pointsDb.getUser(guildId,interaction.user.id); const roleId=getVipRoleId(guildId);
  const membership=vipDb.getActiveMembership(guildId,interaction.user.id);
  const plan=membership?.planId?vipDb.getPlan(guildId,membership.planId):null;
  const status=vipBenefits.benefitStatus(guildId,interaction.user.id);
  const perksSource=plan?.perksText||vip.perksText||'';
  const perks=String(perksSource).split('\n').map(line=>line.trim()).filter(Boolean).slice(0,8);
  const benefitText=benefitLines(status,vip);

  const embed=new EmbedBuilder()
    .setColor(vip.color?hexToInt(vip.color,0xF7C948):moduleColor(guildId,'vip','primary',0xF7C948))
    .setTitle(String(vip.panelTitle||'💎・CENTRAL VIP').slice(0,256))
    .setDescription(String(vip.panelDescription||'Seu acesso VIP está ativo. Aqui você acompanha e usa seus benefícios exclusivos.').slice(0,4000))
    .addFields(
      {name:'💎 Status',value:`**VIP ativo**${roleId?` • <@&${roleId}>`:''}`,inline:true},
      {name:'📦 Plano',value:`**${plan?.name||membership?.planName||'VIP'}** • ${enabledBenefitCount(status?.benefits)} benefícios`,inline:true},
      {name:'⏳ Validade',value:expiryLabel(membership?.expiresAt),inline:true},
      {name:'⭐ Pontos atuais',value:`**${formatNumber(points?.points)}**`,inline:true},
      {name:'✨ Bônus acumulado',value:`**+${formatNumber(stats.totalBonus)}** em **${formatNumber(stats.timesBenefited)}** concessão(ões)`,inline:true},
      {name:'🎁 Seus benefícios automáticos',value:benefitText.map(line=>`• ${line}`).join('\n').slice(0,1024)||'Nenhum benefício automatizado habilitado neste plano.'}
    )
    .setFooter({text:String(vip.panelFooter||appearance.footer||cfg.identity?.footer||'Powered by Nexora').slice(0,2048)});
  if(perks.length)embed.addFields({name:'📌 Benefícios adicionais',value:perks.map(line=>line.startsWith('•')?line:`• ${line}`).join('\n').slice(0,1024)});
  if(appearance.showTimestamp!==false)embed.setTimestamp();
  const thumbnail=safeUrl(vip.thumbnailUrl)||safeUrl(appearance.thumbnailUrl); const banner=safeUrl(vip.bannerUrl)||safeUrl(appearance.bannerUrl);
  if(thumbnail)embed.setThumbnail(thumbnail); if(banner)embed.setImage(banner);

  const rows=benefitActionRows(guildId,interaction.user.id);
  const buy=purchaseRow(guildId,'Comprar, trocar ou renovar'); if(vip.purchaseEnabled!==false&&buy)rows.push(buy);
  return {embeds:[embed],components:rows.slice(0,5),flags:MessageFlags.Ephemeral};
}

function visitorPanelPayload(interaction) {
  const payload=vipSystem.publicPanelPayload(interaction.guild);
  const embed=payload.embeds[0];
  embed.setDescription(`${embed.data.description||''}\n\nVocê ainda não possui um VIP ativo. Selecione um plano abaixo para abrir seu atendimento privado.`.slice(0,4096));
  return {...payload,flags:MessageFlags.Ephemeral};
}

async function execute(interaction) {
  if(!interaction.guild)return interaction.reply({content:'❌ Use este comando dentro de um servidor.',flags:MessageFlags.Ephemeral});
  if(!isVipEnabled(interaction.guildId))return interaction.reply({content:'❌ O sistema VIP está desativado neste servidor.',flags:MessageFlags.Ephemeral});
  vipSystem.activePlans(interaction.guildId);
  await vipSystem.processExpiredGuild(interaction.guild).catch(()=>null);
  const membership=vipDb.getActiveMembership(interaction.guildId,interaction.user.id);
  if(membership){
    await vipSystem.applyMembershipRoles(interaction.guild,interaction.member,membership).catch(()=>null);
    await vipBenefits.syncMemberBenefits(interaction.guild,interaction.member).catch(()=>null);
  }
  return interaction.reply(isVipMember(interaction.member)?memberPanelPayload(interaction):visitorPanelPayload(interaction));
}

function isVipStaff(interaction) {
  if(!interaction.guild||!interaction.member)return false;
  if(canManage(interaction.member)||hasNexoraPermission(interaction.member,'vip.manage'))return true;
  return vipSystem.staffRoleIds(interaction.guild).some(id=>interaction.member.roles?.cache?.has(id));
}
function requireActive(interaction) {
  if(!interaction.guild||!isVipMember(interaction.member))throw new Error('Seu acesso VIP não está ativo.');
}
function roleModal(interaction) {
  const saved=vipDb.getCustomization(interaction.guildId,interaction.user.id);
  return new ModalBuilder().setCustomId(`${PREFIX}:modal:role`).setTitle('Cargo personalizado VIP').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('name').setLabel('Nome do cargo').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(String(saved.customRoleName||interaction.member.displayName||'VIP').slice(0,80))),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('color').setLabel('Cor HEX').setPlaceholder('#F4A7B9').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7).setValue(String(saved.customRoleColor||'#F4A7B9').slice(0,7)))
  );
}
function kurogramModal(interaction) {
  const saved=vipDb.getCustomization(interaction.guildId,interaction.user.id);
  return new ModalBuilder().setCustomId(`${PREFIX}:modal:kurogram`).setTitle('Kurogram VIP').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('banner').setLabel('Banner URL (opcional)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(2000).setValue(String(saved.kurogramBannerUrl||'').slice(0,2000))),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('color').setLabel('Cor do perfil HEX').setPlaceholder('#F4A7B9').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(7).setValue(String(saved.kurogramColor||'#F4A7B9').slice(0,7))),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('frame').setLabel('Moldura: sakura, gold, neon, royal, minimal').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(32).setValue(String(saved.kurogramFrame||'sakura').slice(0,32)))
  );
}
function eventModal() {
  return new ModalBuilder().setCustomId(`${PREFIX}:modal:event`).setTitle('Criar evento VIP').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Nome do evento').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('description').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1500)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('date').setLabel('Data e hora — DD/MM/AAAA HH:MM').setPlaceholder('25/10/2026 20:00').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(16)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('notes').setLabel('Observações para a Staff (opcional)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000))
  );
}
function onRpModal(index, guildId) {
  const catalog=String(getGuildConfig(guildId).vip?.onRpBenefitsText||'').split('\n').map(v=>v.trim()).filter(Boolean);
  const benefit=catalog[Number(index)]||'Benefício ON-RP';
  return new ModalBuilder().setCustomId(`${PREFIX}:modal:onrp:${Number(index)||0}`).setTitle('Benefício ON-RP VIP').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('benefit').setLabel('Benefício escolhido').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200).setValue(benefit.slice(0,200))),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Como pretende usar no RP?').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1200))
  );
}
function parseBrazilDate(value) {
  const match=String(value||'').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/);
  if(!match)return null;
  const [,d,m,y,h,min]=match; const pad=v=>String(v).padStart(2,'0');
  const timestamp=Date.parse(`${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}:00-03:00`);
  return Number.isFinite(timestamp)?timestamp:null;
}

async function handleButton(interaction) {
  const id=String(interaction.customId||'');
  if(id===`${PREFIX}:refresh`){
    try{requireActive(interaction);const payload=memberPanelPayload(interaction);delete payload.flags;await interaction.update(payload);}catch(error){await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}).catch(()=>null);}return true;
  }
  if(id.startsWith(`${PREFIX}:`)){
    try{
      requireActive(interaction);
      const action=id.split(':')[1];
      if(action==='role'){await interaction.showModal(roleModal(interaction));return true;}
      if(action==='kurogram'){await interaction.showModal(kurogramModal(interaction));return true;}
      if(action==='event'){await interaction.showModal(eventModal());return true;}
      if(action==='colors'){
        const palette=vipBenefits.colorPalette(interaction.guildId);
        if(!palette.length)throw new Error('A Staff ainda não configurou cores VIP.');
        const row=new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}:color`).setPlaceholder('🎨 Escolha sua cor VIP').addOptions(palette.slice(0,20).map(item=>({label:item.name,value:item.key,description:item.hex}))));
        await interaction.reply({content:'🎨 Escolha uma cor. O cargo é estético e **não separa** você na lista de membros.',components:[row],flags:MessageFlags.Ephemeral});return true;
      }
      if(action==='expressions'){
        const row=new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}:expression`).setPlaceholder('😀 O que você quer adicionar?').addOptions({label:'Emoji VIP',value:'emoji',emoji:'😀',description:'Enviar uma imagem para virar emoji'},{label:'Figurinha VIP',value:'sticker',emoji:'🧩',description:'Enviar uma imagem para virar figurinha'}));
        await interaction.reply({content:'Selecione o tipo. O Nexora abrirá um canal privado para você enviar a imagem.',components:[row],flags:MessageFlags.Ephemeral});return true;
      }
      if(action==='onrp'){
        const catalog=String(getGuildConfig(interaction.guildId).vip?.onRpBenefitsText||'').split('\n').map(v=>v.trim()).filter(Boolean).slice(0,25);
        if(!catalog.length){await interaction.showModal(onRpModal(0,interaction.guildId));return true;}
        const row=new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}:onrp`).setPlaceholder('🎬 Escolha o benefício ON-RP').addOptions(catalog.map((item,index)=>({label:item.slice(0,100),value:String(index),description:'Sujeito à aprovação da Staff'}))));
        await interaction.reply({content:'🎬 Escolha qual benefício ON-RP deseja solicitar neste mês.',components:[row],flags:MessageFlags.Ephemeral});return true;
      }
    }catch(error){await interaction.reply({content:`❌ ${String(error.message||error).slice(0,1800)}`,flags:MessageFlags.Ephemeral}).catch(()=>null);return true;}
  }
  if(id.startsWith(`${BENEFIT_PREFIX}:`)){
    const [,action,requestId]=id.split(':');
    if(!['approve','reject','close'].includes(action))return false;
    if(!isVipStaff(interaction)){await interaction.reply({content:'❌ Apenas a Staff VIP pode gerenciar este benefício.',flags:MessageFlags.Ephemeral}).catch(()=>null);return true;}
    try{
      if(action==='approve'){
        await interaction.deferReply({flags:MessageFlags.Ephemeral});
        const result=await vipBenefits.approveBenefitRequest(interaction.guild,requestId,interaction.user.id);
        await interaction.editReply(`✅ Benefício aprovado para <@${result.request.userId}>.`);return true;
      }
      if(action==='reject'){await vipBenefits.rejectBenefitRequest(interaction.guild,requestId,interaction.user.id,'Rejeitado pela Staff no Discord.');await interaction.reply({content:'❌ Solicitação de benefício rejeitada.',flags:MessageFlags.Ephemeral});return true;}
      await interaction.reply({content:'🔒 Atendimento de benefício encerrado.',flags:MessageFlags.Ephemeral}).catch(()=>null);await vipBenefits.closeBenefitRequest(interaction.guild,requestId,interaction.user.id);return true;
    }catch(error){const message=`❌ ${String(error?.message||error).slice(0,1800)}`;if(interaction.deferred||interaction.replied)await interaction.editReply(message).catch(()=>null);else await interaction.reply({content:message,flags:MessageFlags.Ephemeral}).catch(()=>null);return true;}
  }
  if(!id.startsWith(`${STORE_PREFIX}:`))return false;
  const [,action,requestId]=id.split(':');
  if(!['approve','reject','close'].includes(action))return false;
  if(!isVipStaff(interaction)){await interaction.reply({content:'❌ Apenas a Staff responsável pelo VIP pode usar este botão.',flags:MessageFlags.Ephemeral}).catch(()=>null);return true;}
  try{
    if(action==='approve'){
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      const result=await vipSystem.approveRequest(interaction.guild,requestId,interaction.user.id);
      await interaction.editReply(`✅ **${result.plan.name}** aprovado para <@${result.membership.userId}>. Validade: ${result.membership.expiresAt?`<t:${Math.floor(result.membership.expiresAt/1000)}:R>`:'vitalícia'}.`);
      return true;
    }
    if(action==='reject'){
      await vipSystem.rejectRequest(interaction.guild,requestId,interaction.user.id,'Rejeitado pela Staff no ticket.');
      await interaction.reply({content:'❌ Solicitação rejeitada. O histórico foi mantido.',flags:MessageFlags.Ephemeral});return true;
    }
    if(action==='close'){
      await interaction.reply({content:'🔒 Ticket VIP encerrado.',flags:MessageFlags.Ephemeral}).catch(()=>null);
      await vipSystem.closeTicket(interaction.guild,requestId,interaction.user.id);return true;
    }
  }catch(error){
    const payload={content:`❌ ${String(error?.message||error).slice(0,1800)}`,flags:MessageFlags.Ephemeral};
    if(interaction.deferred||interaction.replied)await interaction.editReply({content:payload.content}).catch(()=>null);else await interaction.reply(payload).catch(()=>null);
    return true;
  }
  return false;
}

async function handleSelectMenu(interaction) {
  const customId=String(interaction.customId||'');
  if(customId===`${STORE_PREFIX}:plan`){
    if(!interaction.guild)return true;
    const planId=interaction.values?.[0];
    try{
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      const result=await vipSystem.createPurchaseTicket(interaction.guild,interaction.user,planId);
      await interaction.editReply(result.reused?`💎 Você já possui uma solicitação VIP aberta: ${result.channel}`:`✅ Atendimento VIP criado: ${result.channel}\nEnvie o comprovante ou as informações solicitadas no ticket.`);
    }catch(error){
      const message=`❌ Não consegui abrir o atendimento VIP: ${String(error?.message||error).slice(0,1600)}`;
      if(interaction.deferred||interaction.replied)await interaction.editReply(message).catch(()=>null);else await interaction.reply({content:message,flags:MessageFlags.Ephemeral}).catch(()=>null);
    }
    return true;
  }
  if(customId===`${PREFIX}:color`){
    try{requireActive(interaction);await interaction.deferReply({flags:MessageFlags.Ephemeral});const result=await vipBenefits.setVipColor(interaction.guild,interaction.member,interaction.values?.[0]);await interaction.editReply(`🎨 Cor VIP aplicada: **${result.color.name}** (${result.color.hex}).`);}catch(error){if(interaction.deferred||interaction.replied)await interaction.editReply(`❌ ${error.message}`).catch(()=>null);else await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}).catch(()=>null);}return true;
  }
  if(customId===`${PREFIX}:expression`){
    try{requireActive(interaction);await interaction.deferReply({flags:MessageFlags.Ephemeral});const result=await vipBenefits.createExpressionRequest(interaction.guild,interaction.user,interaction.values?.[0]);await interaction.editReply(result.reused?`😀 Você já possui uma solicitação aberta: ${result.channel}`:`✅ Canal criado: ${result.channel}\nEnvie sua imagem lá para a Staff aprovar.`);}catch(error){if(interaction.deferred||interaction.replied)await interaction.editReply(`❌ ${error.message}`).catch(()=>null);else await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}).catch(()=>null);}return true;
  }
  if(customId===`${PREFIX}:onrp`){
    try{requireActive(interaction);await interaction.showModal(onRpModal(interaction.values?.[0],interaction.guildId));}catch(error){await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}).catch(()=>null);}return true;
  }
  return false;
}

async function handleModal(interaction) {
  const id=String(interaction.customId||'');
  if(!id.startsWith(`${PREFIX}:modal:`))return false;
  try{
    requireActive(interaction);
    if(id===`${PREFIX}:modal:role`){
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      const updated=await vipBenefits.setCustomRole(interaction.guild,interaction.member,{name:interaction.fields.getTextInputValue('name'),color:interaction.fields.getTextInputValue('color')});
      await interaction.editReply(`🎭 Cargo personalizado atualizado: **${updated.customRoleName}** • ${updated.customRoleColor}.`);return true;
    }
    if(id===`${PREFIX}:modal:kurogram`){
      const updated=vipBenefits.setKurogramCustomization(interaction.guildId,interaction.user.id,{bannerUrl:interaction.fields.getTextInputValue('banner'),color:interaction.fields.getTextInputValue('color'),frame:interaction.fields.getTextInputValue('frame')});
      await interaction.reply({content:`🌸 Kurogram VIP atualizado. Moldura **${updated.kurogramFrame}**${updated.kurogramColor?` • cor ${updated.kurogramColor}`:''}.`,flags:MessageFlags.Ephemeral});return true;
    }
    if(id===`${PREFIX}:modal:event`){
      const scheduledAt=parseBrazilDate(interaction.fields.getTextInputValue('date')); if(!scheduledAt)throw new Error('Data inválida. Use `DD/MM/AAAA HH:MM`, por exemplo `25/10/2026 20:00`.');
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      const result=await vipBenefits.createEventRequest(interaction.guild,interaction.user,{title:interaction.fields.getTextInputValue('title'),description:interaction.fields.getTextInputValue('description'),scheduledAt,notes:interaction.fields.getTextInputValue('notes')});
      await interaction.editReply(result.reused?`🎉 Você já possui uma solicitação de evento aberta: ${result.channel}`:`✅ Solicitação de evento criada: ${result.channel}`);return true;
    }
    if(id.startsWith(`${PREFIX}:modal:onrp:`)){
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      const result=await vipBenefits.createOnRpRequest(interaction.guild,interaction.user,{benefit:interaction.fields.getTextInputValue('benefit'),reason:interaction.fields.getTextInputValue('reason')});
      await interaction.editReply(result.reused?`🎬 Você já possui uma solicitação ON-RP aberta: ${result.channel}`:`✅ Solicitação ON-RP criada: ${result.channel}`);return true;
    }
  }catch(error){const message=`❌ ${String(error?.message||error).slice(0,1800)}`;if(interaction.deferred||interaction.replied)await interaction.editReply(message).catch(()=>null);else await interaction.reply({content:message,flags:MessageFlags.Ephemeral}).catch(()=>null);return true;}
  return false;
}

module.exports={data,execute,handleButton,handleSelectMenu,handleModal,memberPanelPayload,visitorPanelPayload,vipPanelPayload:memberPanelPayload};
