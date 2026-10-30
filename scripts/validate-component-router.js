const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
function assert(ok, msg) { if (!ok) { console.error(`❌ ${msg}`); process.exitCode = 1; } }
assert(index.includes('function getPreferredInteractionCommandName(interaction)'), 'roteador de componentes ausente');
assert(index.includes('[["kurogram_"], "kurogram"]'), 'Kurogram não está roteado para /kurogram');
assert(index.includes('[["kg2:"], "kurogramplus"]'), 'Kurogram 3.0 não está roteado para /kurogramplus');
assert(index.includes('[["ficha:"], "ficha"]'), 'Fichas não estão roteadas para /ficha');
assert(index.includes('[["warningpanel:"], "advertencia"]'), 'Advertências não estão roteadas');
assert(index.includes('[["orgs:"], "organizacoes"]'), 'Organizações não estão roteadas para o comando técnico /organizacoes');
assert(index.includes('[["report:"], "denuncia"]'), 'Denúncias não estão roteadas para /denuncia');
assert(index.includes('const preferredCommandName = getPreferredInteractionCommandName(interaction);'), 'bloqueio não resolve o dono do componente');
assert(!index.includes('const moduleKey = getCommandModule(commandName);\n  if (!moduleKey || !interaction?.guildId'), 'bloqueio legado por handler arbitrário ainda existe');
assert(!index.includes('blockDisabledComponentModule(interaction, command)'), 'callsites ainda passam handler arbitrário ao bloqueio');
if (!process.exitCode) console.log('✅ Component router: namespaces conhecidos roteados sem falso bloqueio de módulo.');
