'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root,'systems/web/whitelist-routes.js'),'utf8');
const app = {
  id:'web-1',guild_id:'123456789012345678',user_id:'111111111111111111',username:'Pessoa no Site',
  answers:{name:'Mira'},questions:[{id:'name',label:'Nome'}],status:'waiting',updated_at:20,created_at:10
};
const discord = {
  id:17,guild_id:'123456789012345678',user_id:'222222222222222222',thread_id:'333333333333333333',
  starter_message_id:'444444444444444444',character_name:'Hana Suzuki',age_text:'17',roblox_age_text:'13+',category_text:'1º ano',personality:'Gosta de música',lore:'Veio de Osaka',
  status:'waiting',updated_at:30,created_at:15,review_reason:''
};
let decisionCalled=false;
const stubDiscordDB = {
  listDashboard:(guild,status)=> status==='all'||status==='waiting'?[discord]:[],
  counts:()=>({waiting:1,review:0,approved:0,rejected:0}),
  getLatestByUser:()=>discord
};
const fakeUser={id:'555555555555555555',username:'Staff',guilds:[]};
const stubWebDB = {
  list:(guild,status)=>status==='waiting'||status==='all'?[app]:[],
  stats:()=>({waiting:1,review:0,approved:0,rejected:0}),
  get:()=>null,
  settings:()=>({enabled:true}),
};
const mocks = {
  'node:fs':fs,'node:path':path,'discord.js':{ChannelType:{GuildForum:15}},
  './whitelist-db':stubWebDB, '../ficha-forum/database':stubDiscordDB,
  '../../database':{getApproval:()=>null},
  '../../utils/guild-customization':{getRoleId:()=>null,getChannelId:()=>null},
  '../../commands/ficha':{decideFromWhitelistWeb:async (p)=>{decisionCalled=true;assert.equal(p.threadId,discord.thread_id);return {...discord,status:'approved',updated_at:32};}}
};
const ctx={module:{exports:{}},exports:{},__dirname:path.join(root,'systems/web'),require:(name)=>{
  if(!(name in mocks))throw Error('Unexpected import '+name);
  return mocks[name];
},console};
vm.runInNewContext(source,ctx,{filename:'whitelist-routes.js'});
const {handle}=ctx.module.exports;
const guild={id:'123456789012345678',name:'Teste',roles:{cache:new Map()}};
const client={guilds:{cache:new Map([[guild.id,guild]])}};
const response={};
const context={json:(res,code,data)=>{res.code=code;res.data=data;},readBody:async()=>({status:'approved',expectedUpdatedAt:30}),getSession:()=>fakeUser,
  guildAccess:()=>({allowed:true,permissions:['whitelist'],role:'owner'}),
  webDb:{addGuildAudit:()=>{}},publicBaseUrl:()=>'',siteUrl:()=>''};
async function run(){
  await handle({method:'GET'},response,client,`/api/whitelist/${guild.id}/applications`,new URL(`https://fake.local/api/whitelist/${guild.id}/applications?status=waiting`),context);
  assert.equal(response.code,200);
  assert.equal(response.data.stats.waiting,2,'Site and Discord pending stats are merged');
  assert.equal(response.data.applications.length,2,'Both types returned');
  assert.equal(response.data.applications[0].source,'discord');
  assert.equal(response.data.applications[0].answers.personality,'Gosta de música');
  assert.equal(response.data.applications[1].source,'site');
  const myResponse={};
  await handle({method:'GET'},myResponse,client,`/api/whitelist/${guild.id}/me`,new URL('https://fake.local'),context);
  assert.equal(myResponse.data.application.source,'discord','Discord forms appear in Minha whitelist too');
  const noAccess={...context,guildAccess:()=>({allowed:false,permissions:[],role:'member'})};
  await assert.rejects(()=>handle({method:'GET'},{},client,`/api/whitelist/${guild.id}/applications`,new URL('https://fake.local'),noAccess),/Você não tem acesso/,'Unauthorized viewers cannot see queue');
  const responseDecision={};
  await handle({method:'POST'},responseDecision,client,`/api/whitelist/${guild.id}/applications/discord/${discord.thread_id}/decision`,new URL('https://fake.local'),context);
  assert.equal(responseDecision.code,200);
  assert.equal(responseDecision.data.application.source,'discord');
  assert(decisionCalled,'Decision routed to the existing Discord ficha handler');
  const ui=fs.readFileSync(path.join(root,'systems/web/whitelist-ui/app.js'),'utf8');
  assert(ui.includes('applications/discord/${encodeURIComponent(selected.thread_id)}/decision'));
  console.log('✅ Whitelist unificada: lista e totais dos 2 bancos, dados da ficha Discord, análise e origem verificados.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
