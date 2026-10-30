'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const assert=require('node:assert/strict');
const src=fs.readFileSync(path.resolve(__dirname,'../systems/web/phone-routes.js'),'utf8');
const guildId='123456789012345678',uid='234567890123456789';
const guild={id:guildId,name:'Gakuran',members:{fetch:async id=>id===uid?{displayName:'Tester'}:null}};
const core={kurogramGetProfile:()=>null,kurogramCountDisplayedLikes:()=>0,kurogramHasLiked:()=>false};
const db={exec:()=>{},prepare:()=>({get:()=>({phone_number:'0912345678',theme:'violet'}),all:()=>[],run:()=>({})})};
const mockRequire=(id)=>id==='node:crypto'?require(id):id==='../../database'?core:id==='../kurogram-next/database'?{db}:id==='../../commands/kurogram'?{helpers:{refreshPostById:async()=>{}}}:(()=>{throw Error(id)})();
const sandbox={require:mockRequire,module:{exports:{}},process:{env:{CLIENT_ID:'123456789012345678',DISCORD_CLIENT_SECRET:'test-secret'}},console,Date,URL,URLSearchParams,AbortSignal,Buffer,Set,Map,Number,String,Math};
sandbox.fetch=async url=>String(url).includes('/oauth2/token')?{ok:true,json:async()=>({access_token:'test-token',expires_in:1800})}:{ok:true,json:async()=>({id:uid,username:'tester'})};
vm.runInNewContext(src,sandbox,{filename:'phone-routes.js'});
const {handle}=sandbox.module.exports;
async function run(method,path,token,body){
 const out={status:null,payload:null};
 const req={method,headers:token?{authorization:`Bearer ${token}`}:{},on(){}};
 const json=(res,status,payload)=>{out.status=status;out.payload=payload; /* deliberately returns undefined */};
 const client={guilds:{cache:new Map([[guildId,guild]])}};
 const url=new URL('https://example.discordsays.com'+path);
 if(body){ req.on=(ev,fn)=>{ if(ev==='data')Promise.resolve().then(()=>fn(JSON.stringify(body))); if(ev==='end')Promise.resolve().then(fn); }; }
 const result=await handle(req,{},client,url.pathname,url,{json});
 assert.equal(result,true,'Rotas devem sinalizar que a resposta já foi tratada.');
 return out;
}
(async()=>{
 const noAuth=await run('GET',`/api/phone/me?guildId=${guildId}`);
 assert.equal(noAuth.status,401);
 const token=await run('POST','/api/phone/token',null,{code:'abc'});
 assert.equal(token.status,200);
 assert.ok(token.payload.session);
 const own=await run('GET',`/api/phone/me?guildId=${guildId}`,token.payload.session);
 assert.equal(own.status,200);
 assert.equal(own.payload.user.userId,uid);
 const otherGuild=await run('GET','/api/phone/me?guildId=444444444444444444',token.payload.session);
 assert.equal(otherGuild.status,404);
 const badContact=await run('POST',`/api/phone/contacts?guildId=${guildId}`,token.payload.session,{targetId:'invalid'});
 assert.equal(badContact.status,400);
 console.log('✅ Testes simulados da API Phone: OAuth, sessão, isolamento por servidor e retorno de rotas OK.');
})().catch(error=>{console.error(error);process.exitCode=1});
