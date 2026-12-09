const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const parent = path.join(root, '..');
const errors = [];
const warnings = [];
const assert = (condition, message) => { if (!condition) errors.push(message); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const pkg = require('../package.json');
const product = require('../config/product');
assert(pkg.version === product.version, `Versão do package (${pkg.version}) diferente do produto (${product.version}).`);

const index = read('index.js');
assert(index.includes('blockDisabledComponentModule'), 'Interações persistentes não estão protegidas contra módulos desativados.');
for (const handler of ['handleButton(interaction)', 'handleSelectMenu(interaction)', 'handleModal(interaction)']) {
  assert(index.includes(handler), `Handler esperado ausente: ${handler}`);
}
const gateCalls = (index.match(/blockDisabledComponentModule\(interaction\)/g) || []).length;
assert(gateCalls >= 3, `A proteção de módulo deveria cobrir botão/menu/modal; encontrados ${gateCalls} ponto(s).`);
assert(index.includes('getPreferredInteractionCommandName(interaction)'), 'A proteção de componentes precisa resolver o dono do customId antes do módulo.');

const server = read('systems/web/server.js');
assert(server.includes('function unifiedLogChannelPatch'), 'Helper de log unificado ausente.');
assert((server.match(/unifiedLogChannelPatch\(/g) || []).length >= 3, 'Log unificado não está aplicado em Tickets e Segurança.');
assert(server.includes("const textIds = new Set(messageChannelPayload(guild).map(c => c.id));"), 'Rotas de canal ainda aceitam tipos não enviáveis.');
assert(server.includes("const valid = messageChannelPayload(guild).some(c => c.id === String(body.log_channel_id));"), 'Segurança ainda valida canal de log com lista ampla demais.');
assert(server.includes("Object.prototype.hasOwnProperty.call(body, 'log_channel_id')"), 'Limpeza explícita do canal único de logs não está persistida.');
assert(server.includes('uninstallModuleResources'), 'Desativar módulo não aciona limpeza segura de recursos gerenciados.');
assert(server.includes('rateLimitIdentity'), 'Rate limit autenticado ainda depende apenas do IP do proxy.');
assert(server.includes("safeSecretEquals(received, expected)"), 'Webhook de licença não usa comparação timing-safe.');
assert(server.includes("invalidateRuntimeLicense(guildId)"), 'Alterações de licença não invalidam o cache de runtime imediatamente.');
const licenseService = read('utils/license-service.js');
assert(licenseService.includes("NEXORA_RUNTIME_LICENSE_ENFORCEMENT"), 'Gate comercial de licença no runtime está ausente.');
const gangsDb = read('systems/gangs/database.js');
assert(gangsDb.includes('migrateLegacyGangMembersSchema'), 'Migração do schema antigo de gang_members está ausente.');
const organizationDb = read('systems/organizations/database.js');
assert(organizationDb.includes('CREATE TABLE IF NOT EXISTS nexora_organizations'), 'Banco unificado de Organizações está ausente.');
assert(organizationDb.includes('function importLegacy'), 'Importação segura de gangues/clubes legados está ausente.');
assert(organizationDb.includes('nexora_organization_members'), 'Gestão de membros de Organizações está ausente.');
assert(organizationDb.includes('nexora_organization_missions'), 'Missões de Organizações estão ausentes.');
const characterService = read('systems/characters/service.js');
assert(characterService.includes('isModuleEnabled(thread?.guildId, "characters")'), 'Auto-sync de personagens ignora módulo/licença desativados.');
const missionAutoBoard = read('systems/missions/auto-board.js');
assert(missionAutoBoard.includes('isModuleEnabled(guild.id, "missions")'), 'Rotação automática de missões ignora módulo/licença desativados.');
const schoolProgression = read('systems/school-progression.js');
assert(schoolProgression.includes("isModuleEnabled(guild?.id, 'classes')"), 'Scanner de progressão escolar ignora módulo/licença desativados.');
const wrappedService = read('systems/wrapped/service.js');
assert(wrappedService.includes('hasRuntimeLicense'), 'Wrapped continua coletando/publicando após expiração da licença.');

const ticket = read('commands/ticket.js');
assert(ticket.includes('function canSendToChannel'), 'Tickets não possuem validação explícita de canal enviável.');
assert(ticket.includes('if (canSendToChannel(channel))'), 'Log de tickets ainda pode tentar enviar em canal incompatível.');
assert(ticket.includes('if (!canSendToChannel(target))'), 'Painel de tickets ainda aceita destino incompatível.');

function routeShape(input) {
  return String(input)
    .replace(/\$\{currentGuild\.id\}/g, ':guildId')
    .replace(/\$\{encodeURIComponent\([^}]+\)\}/g, ':param')
    .replace(/\$\{[^}]+\}/g, ':param')
    .split('?')[0];
}
function routeMatches(a, b) {
  const x = a.split('/').filter(Boolean);
  const y = b.split('/').filter(Boolean);
  if (x.length !== y.length) return false;
  return x.every((part, i) => part === y[i] || part.startsWith(':') || y[i].startsWith(':'));
}

const candidateSites = [
  process.env.NEXORA_SITE_ROOT,
  path.join(parent, 'site'),
  ...(fs.existsSync(parent) ? fs.readdirSync(parent, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^Nexora-Site-/i.test(entry.name))
    .map(entry => path.join(parent, entry.name)) : [])
].filter(Boolean);
const siteDirs = [...new Set(candidateSites)]
  .filter(dir => fs.existsSync(path.join(dir, 'dashboard.html')) && fs.existsSync(path.join(dir, 'assets/dashboard.js')))
  .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);

if (siteDirs.length) {
  const site = siteDirs[0];
  const html = fs.readFileSync(path.join(site, 'dashboard.html'), 'utf8');
  const dashboard = fs.readFileSync(path.join(site, 'assets/dashboard.js'), 'utf8');
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  const counts = new Map();
  for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
  const duplicates = [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
  assert(!duplicates.length, `IDs duplicados na Dashboard: ${duplicates.join(', ')}`);

  const refs = new Set([...dashboard.matchAll(/getElementById\(["']([^"']+)["']\)/g)].map(match => match[1]));
  const dynamicIds = new Set(['demoModeBanner','clubsRetryInline','reportsRetryInline','rpcMissionDialog','rpcMissionList','rpcMissionSearch']);
  const missing = [...refs].filter(id => !counts.has(id) && !dynamicIds.has(id));
  assert(!missing.length, `IDs usados pelo JS mas ausentes no HTML: ${missing.slice(0, 20).join(', ')}`);

  assert(dashboard.includes('SMART_SELECT_THRESHOLD'), 'Select pesquisável para listas grandes não foi instalado.');
  assert(dashboard.includes("input.setAttribute('role', 'combobox')") && dashboard.includes("event.key === 'ArrowDown'"), 'Select pesquisável perdeu acessibilidade/controle por teclado.');
  assert(dashboard.includes('guild.messageChannels || guild.textChannels'), 'Dashboard não prioriza canais realmente enviáveis.');
  assert(!html.includes('1555315257646387260'), 'Dashboard ainda contém ID real de cliente/servidor em placeholder.');
  assert(!html.includes('value="exclusive"'), 'Dashboard ainda expõe o plano Exclusive.');
  assert(dashboard.includes("Number(error?.status) === 401"), 'Dashboard ainda apaga sessão em falhas transitórias.');
  const netlifyPath = path.join(site, 'netlify/functions/nexora.js');
  if (fs.existsSync(netlifyPath)) {
    const netlifyProxy = fs.readFileSync(netlifyPath, 'utf8');
    assert(netlifyProxy.includes('12 * 1024 * 1024'), 'Proxy Netlify ainda possui limite incompatível com upload do painel.');
  } else {
    const cloudflareWorker = fs.readFileSync(path.join(site, '_worker.js'), 'utf8');
    assert(cloudflareWorker.includes("url.pathname.startsWith('/api/')"), 'Cloudflare Worker não possui proxy /api.');
  }

  const frontRoutes = new Set();
  for (const match of dashboard.matchAll(/\bapi(?:WithTimeout)?\(\s*([`'"])(\/api\/.*?)\1/gs)) {
    if (!match[2].includes('\n') && match[2].length < 350) frontRoutes.add(routeShape(match[2]));
  }
  const backendRoutes = new Set([
    ...[...server.matchAll(/routeMatch\(pathname,\s*["']([^"']+)["']\)/g)].map(match => match[1]),
    ...[...server.matchAll(/pathname\s*===\s*["']([^"']+)["']/g)].map(match => match[1]).filter(route => route.startsWith('/api/'))
  ]);
  // The whitelist public API is delegated to whitelist-routes.js instead of routeMatch().
  const whitelistRouter = fs.readFileSync(path.join(root,'systems/web/whitelist-routes.js'),'utf8');
  if(server.includes('whitelistRoutes.handle(') && whitelistRouter.includes('public\\/whitelist\\/'))backendRoutes.add('/api/public/whitelist/:guildId');
  const missingRoutes = [...frontRoutes].filter(front => ![...backendRoutes].some(back => routeMatches(front, back)));
  assert(!missingRoutes.length, `Rotas usadas pelo site sem correspondente no backend: ${missingRoutes.join(', ')}`);
} else {
  warnings.push('Site não está ao lado do bot; auditoria DOM/API do frontend foi ignorada neste pacote isolado.');
}

if (errors.length) {
  console.error('❌ Deep audit encontrou problemas:');
  for (const error of errors) console.error(` - ${error}`);
  if (warnings.length) for (const warning of warnings) console.warn(` ⚠ ${warning}`);
  process.exit(1);
}

console.log(`✅ Deep audit v${pkg.version}: integridade bot/site, rotas, DOM, logs, canais e módulos aprovada.`);
for (const warning of warnings) console.warn(`⚠️ ${warning}`);
