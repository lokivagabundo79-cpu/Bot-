// Auditoria operacional de inicializacao (somente leitura; nunca imprime segredos).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const warnings=[], failures=[];
function check(name, valid, message, {critical=false}={}) {
  console.log(`[PREFLIGHT] ${valid?'OK':critical?'ERRO':'AVISO'} ${name}${valid?'':': '+message}`);
  if(!valid)(critical?failures:warnings).push(name);
}
function httpUrl(value){
  try {
    const url=new URL(String(value||''));
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash;
  }catch{return false;}
}
const dbFile=process.env.DATABASE_PATH?.trim() ? path.resolve(process.env.DATABASE_PATH.trim()) : path.join(__dirname,'..','data','pontos.db');
const writable=(()=>{try{fs.accessSync(path.dirname(dbFile),fs.constants.W_OK);return true;}catch{return false;}})();
console.log('[PREFLIGHT] DATABASE_PATH:',dbFile);
check('volume do banco acessivel',writable,'Diretorio do SQLite nao esta gravavel.',{critical:true});
check('banco SQLite no volume', dbFile.startsWith('/home/container/data/') || process.platform==='win32',
  'Na Altare, use DATABASE_PATH=/home/container/data/pontos.db. Confirme persistencia antes de atualizar.');
// Detecta backups físicos ausentes/antigos sem abrir ou alterar o banco.
const backupDir=path.join(path.dirname(dbFile),'backups');
let lastBackupAt=0;
try {
  for(const filename of fs.readdirSync(backupDir)) {
    if(!/^nexora-.*\.db$/i.test(filename))continue;
    const stats=fs.statSync(path.join(backupDir,filename));
    if(stats.isFile()&&stats.size>0)lastBackupAt=Math.max(lastBackupAt,stats.mtimeMs);
  }
} catch(error) {if(error.code!=='ENOENT')warnings.push('backup-dir-listing');}
check('backup fisico recente',lastBackupAt>0&&Date.now()-lastBackupAt<25*60*60*1000,
  'Nenhum backup fisico valido foi encontrado nas ultimas 24h. A nova rotina deve criar um automaticamente.');
check('CLIENT_ID configurado',Boolean(String(process.env.CLIENT_ID||'').trim()),'Discord OAuth/comandos podem falhar.');
check('proxy secret forte',String(process.env.NEXORA_PROXY_SECRET||'').trim().length>=32,
  'Use segredo aleatorio de 32+ caracteres e o mesmo valor no Cloudflare.');
check('URL publica HTTPS',httpUrl(process.env.NEXORA_PUBLIC_URL),
  'Use https://nexora-site-db1.pages.dev ou o dominio real do site.');
check('URL da Dashboard HTTPS',httpUrl(process.env.NEXORA_SITE_URL),
  'Informe URL publica atual da Dashboard.');
const legacy=Object.entries(process.env).filter(([key,value])=>
  /(URL|ORIGIN|DOMAIN)/.test(key) && /\.railway\.app/i.test(String(value||''))
  && !/^(RAILWAY_|npm_)/i.test(key)).map(([key])=>key);
check('sem destinos Railway antigos',!legacy.length,
  `Revisar variaveis: ${legacy.join(', ')} (valores nao exibidos).`);
check('ngrok autenticado',Boolean(String(process.env.NGROK_AUTHTOKEN||'').trim()),
  'A Dashboard nao tera tunel HTTPS ate configurar o ngrok.');
check('dominio ngrok definido',Boolean(String(process.env.NGROK_DOMAIN||'').trim()),
  'Recomenda-se reservar dominio para o Cloudflare nao perder a origem.');
console.log(`[PREFLIGHT] finalizado: ${failures.length} erro(s), ${warnings.length} aviso(s). Nenhum dado foi alterado.`);
if(failures.length)process.exitCode=1;
