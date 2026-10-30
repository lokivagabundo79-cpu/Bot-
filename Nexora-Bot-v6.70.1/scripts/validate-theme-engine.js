const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const candidates = [process.env.NEXORA_SITE_ROOT, path.resolve(root, '../site'), ...fs.readdirSync(path.resolve(root, '..'), {withFileTypes:true}).filter(e=>e.isDirectory()&&e.name.startsWith('Nexora-Site-')).map(e=>path.resolve(root,'..',e.name))].filter(Boolean);
const siteRoot = candidates.find(p => fs.existsSync(path.join(p, 'assets', 'dashboard.js'))) || null;
const read = p => fs.readFileSync(p, 'utf8');
const assert = (ok, msg) => { if (!ok) { console.error(`❌ ${msg}`); process.exitCode = 1; } };

const appearance = read(path.join(root, 'utils/module-appearance.js'));
const tickets = read(path.join(root, 'commands/ticket.js'));
const dashJs = siteRoot ? read(path.join(siteRoot, 'assets/dashboard.js')) : '';
const css = siteRoot ? read(path.join(siteRoot, 'assets/style.css')) : '';
const html = siteRoot ? read(path.join(siteRoot, 'dashboard.html')) : '';

assert(/useGlobal \? \(cleanHex\(global\.primary\)/.test(appearance), 'Tema global precisa ter prioridade real na cor primária.');
assert(/useGlobal \? \(global\.thumbnailUrl \|\| global\.logoUrl\)/.test(appearance), 'Thumbnail global precisa herdar thumbnail/logo do tema.');
assert(/appearance\.useGlobalTheme !== false\) return moduleColor/.test(tickets), 'Tickets não pode deixar panelColor legado sobrepor o tema global.');
if (siteRoot) {
  assert(html.includes('id="systemStyleModuleCards"'), 'Editor de sistemas precisa usar cards pesquisáveis.');
  assert(html.includes('id="systemStyleSearch"'), 'Editor de sistemas precisa ter busca.');
  assert(dashJs.includes('const SMART_SELECT_THRESHOLD = 1'), 'Selects simples precisam usar o componente tematizável da Nexora.');
  assert(dashJs.includes('renderSystemStyleCards'), 'Renderização dos cards do Theme Engine ausente.');
  assert(css.includes('.system-style-module-card.active'), 'CSS do estado ativo dos cards ausente.');
  assert(css.includes('var(--dash-primary'), 'Componentes do Theme Engine precisam consumir tokens do tema da Dashboard.');
} else {
  console.warn('⚠️ Site não encontrado; validações visuais do Theme Engine foram puladas.');
}

if (!process.exitCode) console.log('✅ Theme Engine v2.2 validado: herança global, cards, selects e tokens visuais consistentes.');
