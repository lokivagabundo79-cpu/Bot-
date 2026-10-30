'use strict';
const {Events, ChannelType}=require('discord.js');
const db=require('./database');
const {isModuleEnabled}=require('../../utils/guild-customization');
const cooldowns=new Map();
const RULE_COOLDOWN_MS=10000;
function render(text,ctx){return String(text||'').replaceAll('{mention}',ctx.member?`<@${ctx.member.id}>`:'').replaceAll('{username}',ctx.member?.user?.username||ctx.author?.username||'').replaceAll('{server}',ctx.guild?.name||'').replaceAll('{channel}',ctx.channel?`<#${ctx.channel.id}>`:'');}
function shouldThrottle(rule,ctx){
  if(rule.triggerType!=='message_contains'||!ctx.author?.id)return false;
  const key=`${ctx.guild.id}:${rule.id}:${ctx.author.id}`,now=Date.now();
  if((cooldowns.get(key)||0)>now)return true;
  cooldowns.set(key,now+RULE_COOLDOWN_MS);
  if(cooldowns.size>2000){for(const [id,deadline] of cooldowns){if(deadline<=now)cooldowns.delete(id)}if(cooldowns.size>2000)cooldowns.clear();}
  return false;
}
async function run(rule,ctx){
 if(shouldThrottle(rule,ctx))return {ok:false,skipped:true,reason:'cooldown'};
 try{
  if(rule.actionType==='send_message'){
   const channelId=String(rule.action?.channelId||ctx.channel?.id||'');
   const channel=channelId?await ctx.guild.channels.fetch(channelId).catch(()=>null):null;
   if(!channel||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(channel.type)||typeof channel.send!=='function')throw new Error('Canal de texto indisponível');
   const content=render(rule.action?.message,ctx);
   if(!content.trim())throw new Error('Mensagem da automação vazia');
   await channel.send({content,allowedMentions:{parse:[],users:ctx.member?.id?[ctx.member.id]:[],repliedUser:false}});
  }else if(rule.actionType==='add_role'||rule.actionType==='remove_role'){
   if(!ctx.member)throw new Error('Membro não encontrado');
   const role=ctx.guild.roles.cache.get(String(rule.action?.roleId||''));
   if(!role||role.managed||!role.editable)throw new Error('Cargo inexistente ou sem permissão do bot');
   if(rule.actionType==='add_role')await ctx.member.roles.add(role,'Nexora Automation');
   else await ctx.member.roles.remove(role,'Nexora Automation');
  }else throw new Error('Ação inválida');
 }catch(err){
  const message=String(err?.message||'Falha na automação').slice(0,240);
  console.error('[Nexora automação]',rule.id,message);
  try{db.recordRun(ctx.guild.id,rule,false,message)}catch(logErr){console.error('[Nexora automação log]',logErr.message)}
  return {ok:false,error:message};
 }
 // A ação já ocorreu. Falha ao gravar o log não deve disparar a ação novamente.
 try{db.recordRun(ctx.guild.id,rule,true,'Executada com sucesso')}catch(logErr){console.error('[Nexora automação log]',logErr.message)}
 return {ok:true};
}
function registerAutomationSystem(client){
 client.on(Events.GuildMemberAdd,async member=>{
  if(!isModuleEnabled(member.guild.id,'automations'))return;
  for(const rule of db.activeByTrigger(member.guild.id,'member_join'))await run(rule,{guild:member.guild,member});
 });
 client.on(Events.MessageCreate,async message=>{
  if(!message.guildId||message.author?.bot||!isModuleEnabled(message.guildId,'automations'))return;
  const member=message.member||await message.guild.members.fetch(message.author.id).catch(()=>null);
  for(const rule of db.activeByTrigger(message.guildId,'message_contains')){
   const needle=String(rule.trigger?.text||'').toLowerCase();
   if(needle&&String(message.content||'').toLowerCase().includes(needle))await run(rule,{guild:message.guild,member,author:message.author,channel:message.channel,message});
  }
 });
}
module.exports={registerAutomationSystem,run};
