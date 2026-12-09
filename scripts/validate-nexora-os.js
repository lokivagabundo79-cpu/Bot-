#!/usr/bin/env node
'use strict';
// Cross-project static preflight. It does not access the DB, Discord or Altare.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),site=process.env.NEXORA_SITE_ROOT || path.resolve(root,'../site');
const product=require('../config/product'),pkg=require('../package.json');
const errors=[];const verify=(value,message)=>{if(!value)errors.push(message)};
const read=(dir,name)=>fs.readFileSync(path.join(dir,name),'utf8');
verify(product.version===pkg.version,'Versão do bot inconsistente');
verify(!fs.existsSync(path.join(root,'.env')),'Arquivo .env real no código distribuído (NÃO PUBLICAR)');
verify(!fs.existsSync(path.join(root,'data/pontos.db')),'Banco local dentro do pacote (NÃO PUBLICAR)');
verify(read(root,'systems/web/server.js').includes("NEWS_CARD_BUILD='nexora-news-card-6.75.1'"),'Renderer Jornalismo 6.75.2 não integrado');
verify(read(root,'systems/web/community-suite-db.js').includes('deleteArticles'),'Gerenciamento de notícias não integrado');
verify(read(root,'commands/ajuda.js').includes('CENTRAL DE COMANDOS'),'Menu Discord novo não integrado');
if(fs.existsSync(path.join(site,'version.json'))){
 const v=JSON.parse(read(site,'version.json'));
 verify(v.botRequired===pkg.version,'Versão mínima do site não corresponde ao bot');
 verify(v.site===product.siteVersion,'Versão do site não corresponde ao produto');
 const pages=['dashboard.html','painel.html'];
 const htmls=pages.map(name=>read(site,name));
 verify(htmls[0]===htmls[1],'/painel e /dashboard não estão sincronizados');
 for(let i=0;i<pages.length;i++){
  const html=htmls[i],file=pages[i];
  for(const asset of [`style-v${v.site}.css`,`dashboard-v${v.site}.js`,`nexora-os-${v.site}.css`,`nexora-os-${v.site}.js`])
   verify(html.includes(`assets/${asset}`),`${file} não inclui ${asset}`);
  verify(html.includes('news-studio-5.66.2.js'),'Jornalismo carregando versão antiga');
  const ids=[...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m=>m[1]);
  verify(new Set(ids).size===ids.length,`${file}: IDs duplicados`);
  const views=[...html.matchAll(/<section class=["']dash-view(?: active)?["'] id=["']view-([^"']+)/g)].map(m=>m[1]);
  const nav=[...html.matchAll(/\bdata-view=["']([^"']+)["']/g)].map(m=>m[1]);
  verify(views.length>=35,`${file}: apenas ${views.length} telas detectadas`);
  for(const view of views)verify(nav.includes(view),`${file}: ${view} não encontrado no menu`);
  for(const m of html.matchAll(/(?:href|src)=["'](assets\/[^"'?]+)/g))verify(fs.existsSync(path.join(site,m[1])),`${file}: asset inexistente ${m[1]}`);
 }
 const worker=read(site,'_worker.js');
 verify(worker.includes(`SITE_BUILD = '${v.site}'`)&&worker.includes(`BOT_REQUIRED = '${v.botRequired}'`),'Worker fora de versão');
 verify(worker.includes("url.pathname.startsWith('/api/')")&&worker.includes('NEXORA_PROXY_SECRET'),'Worker API/segredo ausente');
 console.log(`Áreas Dashboard: ${[...htmls[0].matchAll(/<section class=["']dash-view(?: active)?["'] id=["']view-/g)].length}`);
}
const commands=fs.readdirSync(path.join(root,'commands')).filter(f=>f.endsWith('.js'));
verify(commands.length>=70,'Comandos presentes em quantidade menor que o esperado');
console.log(`Comandos JS: ${commands.length}`);
if(errors.length){console.error('❌ NEXORA OS PREFLIGHT:\n - '+errors.join('\n - '));process.exit(1)}
console.log('✅ Nexora OS: contratos visuais, catálogo, versões, assets, proxy e News Studio verificados estaticamente.');
