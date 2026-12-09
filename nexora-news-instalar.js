#!/usr/bin/env node
'use strict';
// Nexora News Management 6.75.2 (News Card 6.75.1): safe installer and active-file verification.
// Never writes or reads the current SQLite database. Run only with the bot stopped.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const base=__dirname;
const payload=path.join(base,'news-card-payload');
const items=[
 ['systems/web/server.js','replace'],
 ['systems/web/community-suite-db.js','replace'],
 ['systems/web/news-editorial-card.js','replace'],
 ['utils/proxy-client-ip.js','missing'],
 ['utils/physical-backup-schedule.js','missing']
];
const marker='nexora-news-card-6.75.1';
const hash=buf=>crypto.createHash('sha256').update(buf).digest('hex');
function fail(msg){console.error('[NEXORA NEWS] ERRO:',msg);process.exitCode=1;}
function verify(){
 const f=path.join(base,'systems/web/server.js');
 if(!fs.existsSync(f))return fail('server.js não encontrado na pasta principal do bot.');
 const body=fs.readFileSync(f,'utf8');
 const ready=body.includes(`NEWS_CARD_BUILD='${marker}'`) && body.includes('renderEditorialCard') && body.includes('suiteNewsBulk') && body.includes('suiteDb.deleteArticles') && !body.includes(".addFields({name:'Editorias'");
 if(!ready)return fail('VERSÃO ANTIGA ATIVA: systems/web/server.js ainda contém o publicador de embeds antigo. Execute --apply com o bot parado.');
 console.log('[NEXORA NEWS] OK: publicação + gerenciamento editorial 6.75.2 instalado. Renderer:',marker);
 for(const [name] of items){const p=path.join(base,name);if(!fs.existsSync(p))return fail('Arquivo necessário ausente: '+name);console.log('[NEXORA NEWS] OK:',name);}
 try{require.resolve('sharp',{paths:[base]});console.log('[NEXORA NEWS] OK: dependência sharp instalada.');}catch{console.warn('[NEXORA NEWS] AVISO: instale sharp: npm install sharp@0.33.5 --save');}
 console.log('[NEXORA NEWS] O envio real da imagem ainda depende de teste no Discord.');
}
if(!fs.existsSync(path.join(base,'index.js')))fail('Execute o instalador na pasta do bot, ao lado do index.js, sem movê-lo para uma subpasta.');
else if(process.argv.includes('--verify'))verify();
else if(process.argv.includes('--apply')){
 try{
  const pending=[];
  for(const [relative,action] of items){
   const src=path.join(payload,relative),dst=path.join(base,relative);
   if(!fs.existsSync(src))throw Error('Pacote incompleto: '+relative);
   if(!src.startsWith(payload+path.sep)||!dst.startsWith(base+path.sep))throw Error('Caminho inválido.');
   if(relative.endsWith('.js')){
    const syntax=cp.spawnSync(process.execPath,['--check',src],{encoding:'utf8'});
    if(syntax.status!==0)throw Error('Arquivo JS inválido: '+relative+' '+syntax.stderr);
   }
   const incoming=fs.readFileSync(src);
   if(action==='missing'&&fs.existsSync(dst))continue;
   if(fs.existsSync(dst)&&hash(fs.readFileSync(dst))===hash(incoming))continue;
   pending.push({relative,dst,incoming});
  }
  const backup=path.join(base,'data','backups',`NEXORA-NEWS-CODE-${new Date().toISOString().replace(/[:.]/g,'-')}`);
  for(const file of pending){
   if(fs.existsSync(file.dst)){
    const prior=path.join(backup,file.relative);fs.mkdirSync(path.dirname(prior),{recursive:true});fs.copyFileSync(file.dst,prior);
   }
  }
  for(const file of pending){fs.mkdirSync(path.dirname(file.dst),{recursive:true});fs.writeFileSync(file.dst,file.incoming);console.log('[NEXORA NEWS] Atualizado:',file.relative);}
  if(pending.length)console.log('[NEXORA NEWS] Backup do código anterior:',backup);
  else console.log('[NEXORA NEWS] Os arquivos já estão na versão correta.');
  verify();
 }catch(err){fail(err.message);}
}else console.log('Uso: node nexora-news-instalar.js --apply  OU  node nexora-news-instalar.js --verify');
