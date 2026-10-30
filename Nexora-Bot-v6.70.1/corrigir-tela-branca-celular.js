'use strict';
// Nexora Phone v6.62.0 — hotfix pontual, idempotente e com backups.
// Executar na raiz da pasta Nexora-Bot-Atual: node corrigir-tela-branca-celular.js
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const serverPath = path.join(root, 'systems', 'web', 'server.js');
const phonePath = path.join(root, 'systems', 'web', 'phone-routes.js');
const fail = msg => { console.error('\nERRO: '+msg); process.exitCode = 1; };

if (!fs.existsSync(serverPath) || !fs.existsSync(phonePath)) {
  fail('Execute dentro de Nexora-Bot-Atual, onde estao systems/web/server.js e systems/web/phone-routes.js.');
} else {
  try {
    const server = fs.readFileSync(serverPath, 'utf8');
    const routes = fs.readFileSync(phonePath, 'utf8');
    if (!server.includes('function sendPhoneStatic(req, res, pathname)') || !server.includes('API_SECURITY_HEADERS'))
      throw new Error('O server.js nao corresponde ao layout conhecido da v6.62.0. Nao alterei nada.');
    if (!routes.includes('async function handle(req,res,client,pathname,url,{json})'))
      throw new Error('As rotas do celular diferem da v6.62.0. Nao alterei nada.');

    // The generic API security headers are set on *all* responses before routing.
    // X-Frame-Options:DENY blocks embedding the Activity's HTML inside Discord.
    const frameFix = `  // O Discord precisa incorporar a Activity em um iframe.\n  // Remover estes headers apenas dos arquivos publicos do celular.\n  res.removeHeader('x-frame-options');\n  res.removeHeader('cross-origin-resource-policy');\n`;
    const anchor = /^([ \t]*)res\.writeHead\(200, \{\r?\n[ \t]*'content-type': contentType,/m;
    const staticStart = server.indexOf('function sendPhoneStatic(req, res, pathname)');
    const staticEnd = server.indexOf('\nfunction startWebServer(', staticStart);
    if (staticEnd === -1) throw new Error('Nao localizei o fim da funcao de arquivos estaticos.');
    const before = server.slice(0, staticStart);
    const staticBlock = server.slice(staticStart, staticEnd);
    const after = server.slice(staticEnd);
    let fixedStatic = staticBlock;
    if (!staticBlock.includes("res.removeHeader('x-frame-options')")) {
      if (!anchor.test(staticBlock)) throw new Error('Nao localizei o ponto seguro para corrigir os headers do iframe.');
      fixedStatic = staticBlock.replace(anchor, `${frameFix}$&`);
    }
    const fixedServer = before + fixedStatic + after;

    // /api/phone/config must be public; its handler is in web/server.js.
    // Previously phoneRoutes.handle() captured it and returned HTTP 401.
    const guard = "  if (!pathname.startsWith('/api/phone/')) return false;";
    const publicConfig = "  if (pathname === '/api/phone/config') return false; // configuracao publica (Client ID, sem segredo)";
    if (!routes.includes(guard)) throw new Error('Nao encontrei o guard esperado de rotas do celular.');
    const fixedRoutes = routes.includes(publicConfig) ? routes : routes.replace(guard, guard + '\n' + publicConfig);

    const changes = [[serverPath,server,fixedServer],[phonePath,routes,fixedRoutes]].filter(([,oldValue,newValue])=>oldValue!==newValue);
    if (!changes.length) { console.log('OK: correcoes ja aplicadas. Nada alterado.'); }
    else {
      for(const [file,oldValue,newValue] of changes) {
        fs.copyFileSync(file,file+'.backup-antes-celular');
        fs.writeFileSync(file,newValue,'utf8');
        console.log('Corrigido: '+path.relative(root,file));
      }
      console.log('Backups criados ao lado dos arquivos (.backup-antes-celular).');
    }
    const finalServer = fs.readFileSync(serverPath,'utf8');
    const finalRoutes = fs.readFileSync(phonePath,'utf8');
    if (!finalServer.includes("res.removeHeader('x-frame-options')") || !finalRoutes.includes("if (pathname === '/api/phone/config') return false;")) throw new Error('A validacao final falhou.');
    console.log('\nAgora execute:');
    console.log('  node --check systems/web/server.js');
    console.log('  node --check systems/web/phone-routes.js');
    console.log('  git add systems/web/server.js systems/web/phone-routes.js');
    console.log('  git commit -m "Fix tela branca Nexora Phone"');
    console.log('  git push origin main');
  } catch (error) {
    fail(error.message);
  }
}
