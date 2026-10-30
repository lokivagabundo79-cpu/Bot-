'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ChannelType } = require('discord.js');
const applicationDb = require('./whitelist-db');
const discordFormsDb = require('../ficha-forum/database');
const coreDb = require('../../database');
const { getRoleId, getChannelId } = require('../../utils/guild-customization');

const assetsDir = path.join(__dirname, 'whitelist-ui');
const FILES = Object.freeze({
  '/whitelist-assets/style.css': ['style.css','text/css; charset=utf-8'],
  '/whitelist-assets/app.js': ['app.js','application/javascript; charset=utf-8']
});
function securePage(res, pathName) {
  const asset = FILES[pathName];
  if(!asset && !/^\/whitelist\/\d{15,22}\/?$/.test(pathName))return false;
  const filename=asset?.[0]||'index.html';
  const type=asset?.[1]||'text/html; charset=utf-8';
  res.writeHead(200,{
    'content-type':type,
    'cache-control':'no-store',
    'x-content-type-options':'nosniff',
    'referrer-policy':'no-referrer',
    'x-frame-options':'DENY',
    'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' https://cdn.discordapp.com data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
  });
  fs.createReadStream(path.join(assetsDir,filename)).pipe(res);
  return true;
}
function invalid(message,status=400){const err=new Error(message);err.status=status;err.expose=true;throw err;}
function isId(id){return /^\d{15,22}$/.test(String(id||''));}
function restrictGuild(client,id,json,res){if(!isId(id))return null;const guild=client.guilds.cache.get(String(id));if(!guild)json(res,404,{ok:false,error:'O Nexora não está nesse servidor.'});return guild;}
function serializePublic(application) {
  if(!application)return null;
  const {id,status,decision_reason,created_at,updated_at,reviewed_at,answers,questions}=application;
  return {id,status,decision_reason,created_at,updated_at,reviewed_at,answers,questions};
}
const DISCORD_QUESTIONS = [
  {id:'name',label:'Nome do personagem'},
  {id:'age',label:'Idade / nascimento do personagem'},
  {id:'roblox',label:'Faixa etária no Roblox'},
  {id:'class',label:'Categoria / turma'},
  {id:'personality',label:'Personalidade'},
  {id:'lore',label:'História / lore'}
];
function normalizeDiscordForm(row) {
  return {
    id:`discord:${row.thread_id}`,source:'discord',user_id:row.user_id,
    thread_id:row.thread_id,username:row.character_name || `Usuário ${row.user_id}`,
    status:row.status,decision_reason:row.review_reason || '',
    created_at:row.created_at,updated_at:row.updated_at,reviewed_at:null,
    answers:{name:row.character_name,age:row.age_text,roblox:row.roblox_age_text,
      class:row.category_text,personality:row.personality,lore:row.lore},
    questions:DISCORD_QUESTIONS
  };
}
function mergedApplications(guildId,status) {
  const web = applicationDb.list(guildId,status,100).map(x=>({...x,source:'site'}));
  const discord = discordFormsDb.listDashboard(guildId,status,200).map(normalizeDiscordForm);
  const stats = applicationDb.stats(guildId);
  const oldStats = discordFormsDb.counts(guildId);
  for (const key of ['waiting','review','approved','rejected']) stats[key]=(stats[key]||0)+(oldStats[key]||0);
  const applications = [...web,...discord].sort((a,b)=>b.updated_at-a.updated_at).slice(0,150);
  return {applications,stats,sources:{site:web.length,discord:discord.length}};
}
function staffFlags(session,guild,guildAccess){const access=guildAccess(session,guild.id,guild);const canReview=access.allowed&&access.permissions.includes('whitelist');const canConfigure=canReview&&['owner','subowner','admin','nexora_owner'].includes(access.role);return {canReview,canConfigure,access};}
async function postForum(guild,app,base) {
  const id=getChannelId(guild.id,'whitelist_forum',null);
  const forum=id?await guild.channels.fetch(id).catch(()=>null):null;
  if(!forum||forum.type!==ChannelType.GuildForum)return {ok:false,reason:'Fórum de whitelist não configurado.'};
  const title=String(app.answers.name||app.username||'Jogador').replace(/[\r\n]+/g,' ').slice(0,70);
  const overview=[`📋 **WHITELIST PELO SITE • ${title}**`,`👤 Jogador: <@${app.user_id}>`,`🕒 Status: Aguardando análise`];
  if(base)overview.push(`🔎 Analisar na Dashboard: ${base}`);
  overview.push('As respostas completas estão disponíveis na aba Whitelist da Dashboard.');
  if(app.forum_thread_id){
    const thread=await guild.channels.fetch(app.forum_thread_id).catch(()=>null);
    if(thread){await thread.send({content:overview.join('\n'),allowedMentions:{parse:[]}});return {ok:true,id:thread.id};}
  }
  const thread=await forum.threads.create({name:`📜 Web • ${title}`,message:{content:overview.join('\n'),allowedMentions:{parse:[]}},reason:'Ficha enviada pelo site Nexora'});
  applicationDb.setThread(guild.id,app.user_id,thread.id);
  return {ok:true,id:thread.id};
}
async function discordDecision(client,guild,app,status,reason,settings){
  const note=status==='approved'?settings.approvalMessage:reason;
  const roleId=getRoleId(guild.id,'approved',null);
  const pendingId=getRoleId(guild.id,'pending',null);
  if(status==='approved' && pendingId && pendingId!==roleId){
    const member=await guild.members.fetch(app.user_id).catch(()=>null);
    if(member&&member.roles.cache.has(pendingId))await member.roles.remove(pendingId,'Whitelist concluída').catch(()=>null);
  }
  try{coreDb.setApproval(guild.id,app.user_id,status==='approved'?'approved':status==='rejected'?'rejected':'pending',note,app.reviewed_by);}catch(e){console.warn('[whitelist] Falha ao sincronizar aprovação geral:',e.message)}
  if(app.forum_thread_id){const thread=await guild.channels.fetch(app.forum_thread_id).catch(()=>null);if(thread)await thread.send({content:`${status==='approved'?'✅ Aprovada':status==='review'?'✏️ Correção solicitada':'❌ Recusada'} por <@${app.reviewed_by}>. ${reason||''}`.slice(0,1800),allowedMentions:{parse:[]}}).catch(()=>null);}
  const user=await client.users.fetch(app.user_id).catch(()=>null);
  if(user)await user.send({content:`📋 **Whitelist • ${guild.name}**\n${status==='approved'?'✅ Sua ficha foi aprovada!':status==='review'?'✏️ Sua ficha precisa de correção.':'❌ Sua ficha foi recusada.'}\n${note}\nAcesse a página de whitelist para acompanhar.`,allowedMentions:{parse:[]}}).catch(()=>null);
}
async function handle(req,res,client,pathName,url,ctx){
  const {json,readBody,getSession,guildAccess,publicBaseUrl,siteUrl,webDb}=ctx;
  if(req.method==='GET'&&securePage(res,pathName))return true;
  let match=pathName.match(/^\/api\/public\/whitelist\/(\d{15,22})$/);
  if(match){if(req.method!=='GET')return false;const guild=restrictGuild(client,match[1],json,res);if(!guild)return true;return json(res,200,{ok:true,guild:{id:guild.id,name:guild.name},settings:applicationDb.settings(guild.id),publicUrl:siteUrl()?`${siteUrl()}/whitelist.html?guildId=${guild.id}`:(publicBaseUrl()?`${publicBaseUrl()}/whitelist/${guild.id}`:null)}),true;}
  match=pathName.match(/^\/api\/whitelist\/(\d{15,22})(\/.*)?$/);
  if(!match)return false;
  const guild=restrictGuild(client,match[1],json,res);if(!guild)return true;
  const session=getSession(req);
  if(!session){json(res,401,{ok:false,error:'Sessão inválida ou expirada. Entre novamente com Discord.'});return true;}
  const suffix=match[2]||'';
  const flags=staffFlags(session,guild,guildAccess);
  if(req.method==='GET'&&suffix==='/access'){json(res,200,{ok:true,canReview:flags.canReview,canConfigure:flags.canConfigure});return true;}
  if(req.method==='GET'&&suffix==='/me'){
    json(res,200,{ok:true,user:{id:session.userId,username:session.username},application:serializePublic(applicationDb.get(guild.id,session.userId)) || (()=>{const card=discordFormsDb.getLatestByUser(guild.id,session.userId);return card ? {status:card.status,source:'discord',thread_id:card.thread_id,decision_reason:card.review_reason||''} : null})() || (coreDb.getApproval(guild.id,session.userId)?.status==='approved' ? {status:'approved',decision_reason:'Você já foi aprovado na whitelist pelo Discord.'} : null)});return true;
  }
  if(req.method==='POST'&&suffix==='/me'){
    const settings=applicationDb.settings(guild.id);
    if(!settings.enabled)invalid('Inscrições encerradas neste servidor.',403);
    if(!(session.guilds||[]).some(g=>String(g.id)===guild.id))invalid('Entre no servidor do Discord antes de enviar a whitelist.',403);
    const member=await guild.members.fetch(session.userId).catch(()=>null);
    if(!member)invalid('Não encontramos você neste servidor do Discord. Entre e tente novamente.',403);
    if(coreDb.getApproval(guild.id,session.userId)?.status==='approved')invalid('Você já foi aprovado no servidor. Não precisa enviar outra whitelist.',409);
    const body=await readBody(req,256*1024);
    const answers=applicationDb.validateAnswers(body.answers,settings.questions);
    const submitted=applicationDb.submit({guildId:guild.id,userId:session.userId,username:session.username,answers,questions:settings.questions});
    const pendingId=getRoleId(guild.id,'pending',null);
    if(pendingId&&guild.roles.cache.has(pendingId)&&!member.roles.cache.has(pendingId))await member.roles.add(pendingId,'Whitelist web aguardando análise').catch(e=>console.warn('[whitelist] Não foi possível atribuir cargo Pendente:',e.message));
    try{coreDb.setApproval(guild.id,session.userId,'pending','Whitelist web aguardando análise.',session.userId);}catch(e){console.warn('[whitelist] Erro ao sincronizar aprovação pendente:',e.message)}
    try{await postForum(guild,submitted,siteUrl()?`${siteUrl()}/whitelist.html?guildId=${guild.id}&tab=queue`:(publicBaseUrl()?`${publicBaseUrl()}/whitelist/${guild.id}?tab=queue`:''));}catch(e){console.warn('[whitelist] Falha ao notificar fórum:',guild.id,e.message)}
    json(res,201,{ok:true,application:serializePublic(applicationDb.get(guild.id,session.userId))});return true;
  }
  if(req.method==='GET'&&suffix==='/applications'){
    if(!flags.canReview)invalid('Você não tem acesso às fichas do servidor.',403);
    const status=String(url.searchParams.get('status')||'waiting');
    if(!['waiting','review','approved','rejected','all'].includes(status))invalid('Filtro inválido.');
    json(res,200,{ok:true,...mergedApplications(guild.id,status)});return true;
  }
  const historyMatch=suffix.match(/^\/applications\/(\d{15,22})\/history$/);
  if(req.method==='GET'&&historyMatch){
    if(!flags.canReview)invalid('Você não tem permissão para consultar históricos.',403);
    json(res,200,{ok:true,history:applicationDb.history(guild.id,historyMatch[1],30)});return true;
  }
  if(req.method==='PATCH'&&suffix==='/settings'){
    if(!flags.canConfigure)invalid('Só o dono ou os líderes autorizados podem configurar a whitelist.',403);
    const body=await readBody(req,120*1024);const settings=applicationDb.saveSettings(guild.id,body,session.userId);
    webDb.addGuildAudit({guildId:guild.id,actorId:session.userId,action:'whitelist.settings.update',details:{enabled:settings.enabled,questions:settings.questions.length}});
    json(res,200,{ok:true,settings});return true;
  }
  const discordDecisionPath=suffix.match(/^\/applications\/discord\/(\d{15,22})\/decision$/);
  if(req.method==='POST'&&discordDecisionPath){
    if(!flags.canReview)invalid('Você não tem permissão para analisar fichas.',403);
    const body=await readBody(req);
    const status=String(body.status||'');const reason=String(body.reason||'').trim().slice(0,1200);
    if(!['approved','review','rejected'].includes(status))invalid('Decisão inválida.');
    if(status!=='approved'&&reason.length<5)invalid('Informe o motivo da correção ou recusa.');
    const ficha=require('../../commands/ficha');
    const updated=await ficha.decideFromWhitelistWeb({client,guild,threadId:discordDecisionPath[1],
      reviewerId:session.userId,status,reason,expectedUpdatedAt:body.expectedUpdatedAt});
    try{webDb.addGuildAudit({guildId:guild.id,actorId:session.userId,action:'whitelist.discord.'+status,
      targetUserId:updated.user_id,details:{threadId:updated.thread_id}})}catch(e){console.warn('[whitelist] Audit:',e.message)}
    json(res,200,{ok:true,application:normalizeDiscordForm(updated)});return true;
  }
  const decision=suffix.match(/^\/applications\/(\d{15,22})\/decision$/);
  if(req.method==='POST'&&decision){
    if(!flags.canReview)invalid('Você não tem permissão para analisar fichas.',403);
    const body=await readBody(req);const status=String(body.status||'');const reason=String(body.reason||'').trim().slice(0,1200);
    if(!['approved','review','rejected'].includes(status))invalid('Decisão inválida.');
    if(status!=='approved'&&reason.length<5)invalid('Explique o que o jogador precisa corrigir ou por que foi recusado.');
    const app=applicationDb.get(guild.id,decision[1]);
    if(!app)invalid('Ficha não encontrada.',404);
    if(app.status!=='waiting'||Number(body.expectedUpdatedAt)!==app.updated_at)invalid('Esta ficha já foi alterada. Recarregue a fila.',409);
    // Cargos primeiro: nunca gravar "aprovado" se falhar ao atribuir o cargo.
    if(status==='approved'){
      const roleId=getRoleId(guild.id,'approved',null);
      if(!roleId||!guild.roles.cache.has(roleId))invalid('Configure o cargo Aprovado antes de aprovar.',409);
      const member=await guild.members.fetch(app.user_id).catch(()=>null);
      if(!member)invalid('O jogador precisa continuar no servidor.',409);
      try{await member.roles.add(roleId,'Whitelist aprovada pelo painel Nexora');}catch(e){invalid('Não consegui adicionar o cargo Aprovado. Confira permissões e hierarquia do bot.',409)}
    }
    const updated=applicationDb.decide(guild.id,app.user_id,status,reason,session.userId,app.updated_at);
    if(!updated)invalid('A ficha foi atualizada durante a análise. Atualize a página.',409);
    try{await discordDecision(client,guild,updated,status,reason,applicationDb.settings(guild.id));}catch(e){console.warn('[whitelist] Falha de sincronização Discord após decisão:',e.message)}
    webDb.addGuildAudit({guildId:guild.id,actorId:session.userId,action:'whitelist.'+status,targetUserId:app.user_id,details:{applicationId:app.id}});
    json(res,200,{ok:true,application:serializePublic(updated)});return true;
  }
  return false;
}
module.exports={handle,securePage};
