const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const errors=[]; const must=(v,m)=>{if(!v)errors.push(m)};
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const custom = read('commands/customizarbot.js');
must(custom.includes('module:disable:confirm:'), 'Desativação pelo Discord não possui confirmação.');
must(custom.includes('uninstallModuleResources(interaction.guild, key'), 'Desativação pelo Discord não usa limpeza rastreada segura.');
must(!custom.includes('actionType: "module.disable"'), 'Desativação está criando entrada de CTRL Z sem suporte de rollback.');
const server = read('systems/web/server.js');
must(server.includes('legacy: meta.legacy === true'), 'API não sinaliza módulos legados.');
must(server.includes('supersededBy: meta.supersededBy || null'), 'API não informa substituto de módulos legados.');
must(server.includes('PRODUCT.siteVersion'), 'OAuth não usa a versão central do Site.');

const candidates=[process.env.NEXORA_SITE_ROOT,path.resolve(root,'../site')].filter(Boolean);
const site=candidates.find(p=>fs.existsSync(path.join(p,'painel.html')));
if(site){
  const js=fs.readFileSync(path.join(site,'assets','dashboard.js'),'utf8');
  const html=fs.readFileSync(path.join(site,'painel.html'),'utf8');
  const worker=fs.readFileSync(path.join(site,'_worker.js'),'utf8');
  const headers=fs.readFileSync(path.join(site,'_headers'),'utf8');
  const demo=fs.readFileSync(path.join(site,'demo','index.html'),'utf8');
  must(html.includes('id="moduleSearch"') && html.includes('id="moduleStatusFilter"'), 'Busca/filtro de módulos não está no painel.');
  must(js.includes("localStorage.setItem('nexora_last_guild'"), 'Painel não lembra último servidor.');
  must(js.includes('nexora_last_view_'), 'Painel não lembra última tela por servidor.');
  must(js.includes('A API demorou mais de 20 segundos'), 'Timeout padrão da API não está ativo.');
  must(js.includes('data-org-role-edit') && js.includes('data-org-member-edit') && js.includes('data-org-mission-edit'), 'Organizações perdeu edição rápida.');
  must(js.includes('data-org-mission-participant-add') && js.includes('/participants/'), 'Gestão de participantes de quests ausente.');
  must(worker.includes('upstreamReachable') && worker.includes('proxyAuthorized'), 'Diagnóstico do proxy não testa o Railway/segredo.');
  must(headers.includes('max-age=31536000, immutable'), 'Assets versionados não usam cache imutável.');
  must(demo.includes('href="/status.html"'), 'Demo aponta para status relativo quebrado.');
}
if(errors.length){console.error('❌ Qualidade de vida:\n - '+errors.join('\n - '));process.exit(1)}
console.log('✅ Qualidade de vida: fluxos, confirmações, memória de navegação, proxy e Organizações validados.');
