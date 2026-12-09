const fs = require('node:fs');
const path = require('node:path');
const pkg = require('../package.json');
const product = require('../config/product');
const modules = require('../config/modules');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const errors = [];
const assert = (cond, msg) => { if (!cond) errors.push(msg); };

assert(pkg.version === product.version, `package.json (${pkg.version}) diverge de config/product.js (${product.version})`);
assert(product.version === pkg.version, `config/product.js (${product.version}) diverge do package (${pkg.version})`);

for (const [cmd, mod] of Object.entries({rpstatus:'events',perfil:'characters',interacao:'interactions',loja:'commerce',comunidade:'community'})) {
  assert(modules.COMMAND_MODULE_MAP[cmd] === mod, `/${cmd} deveria apontar para ${mod}`);
}
assert(modules.CORE_COMMANDS.has('mensagem'), '/mensagem deve ser comando central');

const guildCustomization = read('utils/guild-customization.js');
assert(guildCustomization.includes('COMMAND_MODULE_MAP: MODULE_BY_COMMAND'), 'guild-customization deve importar o mapa central de módulos');
assert(!guildCustomization.includes('const MODULE_BY_COMMAND = Object.freeze({'), 'guild-customization ainda contém mapa duplicado de módulos');

const welcome = read('commands/boasvindas.js');
assert(welcome.includes('cfg.welcomeSystem'), '/boasvindas deve ler welcomeSystem');
assert(!welcome.includes('cfg.welcome ||'), '/boasvindas ainda usa configuração welcome legada');
assert(!welcome.includes('const key = interaction.customId === `${PREFIX}:entry` ? "welcome_entry" : "welcome_exit"'), '/boasvindas ainda grava diretamente nos canais legados');
assert(welcome.includes('welcomeChannelId') && welcome.includes('leaveChannelId'), '/boasvindas deve usar os IDs de canal do welcomeSystem');
const welcomeService = read('systems/welcome/service.js');
assert(welcomeService.includes('isModuleEnabled(member.guild.id, "welcome") && ws.welcomeEnabled === true && ws.welcomeDmEnabled === true'), 'DM de boas-vindas deve respeitar o estado do módulo e da entrada');


const installer = read('utils/server-installer.js');
assert(installer.includes('const INSTALL_SCHEMA_VERSION = 11;'), 'schema do instalador deveria estar em 11');
assert(installer.includes('{ key: "welcome_entry"') && installer.includes('{ key: "welcome_exit"'), 'instalador não cria/repara os canais de entrada e saída');
assert(guildCustomization.includes('previousSchemaVersion < 12'), 'migração v12 de Entrada & Saída ausente');

const customOptions = read('commands/customizarbot.js');
assert(customOptions.includes('["welcome_entry", "Boas-vindas"') && customOptions.includes('["welcome_exit", "Saídas"'), 'customizarbot não expõe os canais de Entrada & Saída');

const customOfficial = read('commands/customizarbot.js');
const customAlias = read('commands/customizarobot.js');
assert(customOfficial.includes('findEquivalentChannel'), '/customizarbot não contém proteção de reaproveitamento de canal');
assert(customAlias.includes('require("./customizarbot")'), '/customizarobot não é alias da implementação oficial');

const server = read('systems/web/server.js');
assert(server.includes("['dashboard', 'pro', 'whitelist'].includes"), 'OAuth deve aceitar somente dashboard, pro e whitelist.');
assert(!server.includes("['dashboard', 'pro', 'exclusive']"), 'OAuth não deve aceitar modo Exclusive.');
assert(server.includes("studio.PLANS.filter(plan => plan.key === 'pro')"), 'API pública ainda expõe plano Exclusive');
assert(server.includes("scope: mode === 'pro' ? 'identify guilds.join' : 'identify guilds'"), 'Dashboard ainda solicita guilds.join');
assert(server.includes('/api/session/logout'), 'Rota de logout/revogação não existe');
assert(!server.includes("return json(res, 500, { ok: false, error: error.message"), 'API ainda expõe error.message em respostas 500');
assert(server.includes('function unifiedLogChannelPatch'), 'Canal único de logs precisa limpar/sincronizar aliases legados');
assert(server.includes('messageChannelPayload(guild).map(c => c.id)'), 'Tickets/boas-vindas precisam validar somente canais enviáveis');
assert(server.includes('uninstallModuleResources'), 'Desativação de módulo precisa remover recursos Nexora rastreados');
assert(server.includes('invalidateRuntimeLicense(guildId)'), 'Mudanças de licença precisam invalidar cache de runtime');
const licenseService = read('utils/license-service.js');
assert(licenseService.includes("NEXORA_RUNTIME_LICENSE_ENFORCEMENT"), 'Licenciamento em runtime ausente');
assert(read('config/product.js').includes('Object.freeze(["pro"])'), 'Catálogo comercial ainda expõe plano removido');

assert(server.includes("const organizationDb = require('../organizations/database')"), 'Backend de Organizações não foi carregado.');
assert(server.includes("/api/guild/:guildId/organizations"), 'Rotas de Organizações não foram registradas.');
assert(server.includes("role: 'organization_leader'"), 'Acesso restrito de líder de organização ausente.');
assert(server.includes('organizationLeaderGuildPayload'), 'Payload reduzido para líder de organização ausente.');
assert(server.includes('PRODUCT.siteVersion'), 'OAuth precisa usar PRODUCT.siteVersion em vez de uma build fixa do site.');
assert(modules.MODULE_KEYS.includes('organizations'), 'Módulo organizations não está no catálogo central.');

const indexSource = read('index.js');
assert(indexSource.includes('blockDisabledComponentModule'), 'Botões/menus/modais de módulos desativados ainda podem continuar funcionando');
const ticketSource = read('commands/ticket.js');
assert(ticketSource.includes('function canSendToChannel'), 'Tickets precisam validar canais realmente enviáveis');
assert(read('systems/characters/service.js').includes('isModuleEnabled(thread?.guildId, "characters")'), 'Auto-sync de personagens não respeita módulo/licença');
assert(read('systems/missions/auto-board.js').includes('isModuleEnabled(guild.id, "missions")'), 'Missões automáticas não respeitam módulo/licença');
assert(read('systems/school-progression.js').includes("isModuleEnabled(guild?.id, 'classes')"), 'Progressão escolar não respeita módulo/licença');
assert(read('systems/wrapped/service.js').includes('hasRuntimeLicense'), 'Wrapped não respeita licença comercial');

const siteCandidates = [process.env.NEXORA_SITE_ROOT, path.join(root, '..', 'site'), ...fs.readdirSync(path.join(root, '..'), { withFileTypes: true }).filter(entry => entry.isDirectory() && entry.name.startsWith('Nexora-Site-')).map(entry => path.join(root, '..', entry.name))].filter(Boolean);
const siteRoot = siteCandidates.find(candidate => fs.existsSync(path.join(candidate, 'dashboard.html'))) || null;
if (siteRoot && fs.existsSync(siteRoot)) {
  const netlifyPath = path.join(siteRoot, 'netlify/functions/nexora.js');
  const netlifyProxy = fs.existsSync(netlifyPath) ? fs.readFileSync(netlifyPath, 'utf8') : null;
  const cfProxy = fs.readFileSync(path.join(siteRoot, '_worker.js'), 'utf8');
  if (netlifyProxy) assert(netlifyProxy.includes('forwardedQuery') && netlifyProxy.includes("forwardedQuery.delete('path')"), 'proxy Netlify não preserva query string corretamente');
  else assert(cfProxy.includes("url.pathname.startsWith('/api/')"), 'Cloudflare Worker é o proxy ativo; Netlify não é necessário.');
  assert(cfProxy.includes("url.pathname.startsWith('/api/')") && cfProxy.includes('env.ASSETS.fetch(request)'), 'proxy Cloudflare Direct Upload (_worker.js) ausente ou incompleto');
  assert(cfProxy.includes('x-nexora-proxy-secret'), 'proxy Cloudflare não encaminha NEXORA_PROXY_SECRET');
  const dashboard = fs.readFileSync(path.join(siteRoot, 'assets/dashboard.js'), 'utf8');
  assert(dashboard.includes('SMART_SELECT_THRESHOLD'), 'Dashboard ainda usa dropdown nativo gigante em listas extensas');
  assert(dashboard.includes("input.setAttribute('role', 'combobox')") && dashboard.includes("event.key === 'ArrowDown'"), 'Select pesquisável perdeu acessibilidade por teclado');

  const dashboardHtml = fs.readFileSync(path.join(siteRoot, 'dashboard.html'), 'utf8');
  const painelHtml = fs.readFileSync(path.join(siteRoot, 'painel.html'), 'utf8');
  const product = require(path.join(root, 'config/product'));
  const siteVersion = String(product.siteVersion || '');
  assert(siteVersion, 'PRODUCT.siteVersion não foi definido.');
  assert(dashboardHtml.includes(`dashboard-v${siteVersion}.js`) && dashboardHtml.includes(`Painel v${siteVersion}`), `Dashboard não está na build v${siteVersion}.`);
  assert(painelHtml.includes(`dashboard-v${siteVersion}.js`) && painelHtml.includes(`Painel v${siteVersion}`), `/painel não está sincronizado com v${siteVersion}.`);
  assert(dashboardHtml.includes('id="view-organizations"'), 'Tela Organizações ausente da Dashboard.');
}

const env = read('.env.example');
assert(/AUTO_SYNC_COMMANDS=true/.test(env), 'AUTO_SYNC_COMMANDS do .env.example não está alinhado com o runtime');
assert(fs.existsSync(path.join(root,'utils/database-backup.js')), 'Serviço de backup físico do SQLite ausente');

if (errors.length) {
  console.error('❌ Smoke de estabilidade falhou:');
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}
console.log(`✅ Smoke de estabilidade v${require(path.join(root,'package.json')).version} aprovado.`);
