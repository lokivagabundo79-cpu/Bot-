const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const fail = [];
const requireText = (file, pattern, label) => {
  const text = read(file);
  if (!pattern.test(text)) fail.push(`${label} (${file})`);
};

requireText('config/product.js', /version:\s*["']6\.60\.0["']/, 'versão do bot não está em 6.60.1');
requireText('config/product.js', /siteVersion:\s*["']5\.60\.0["']/, 'versão do site não está em 5.60.0');
requireText('systems/web/server.js', /\/api\/admin\/servers/, 'Central Operacional não expõe lista de servidores');
requireText('systems/web/server.js', /server\.repair/, 'reparo administrativo não está auditado');
requireText('systems/web/server.js', /databaseConnected/, 'diagnóstico não verifica banco');
requireText('systems/web/server.js', /commands-sync/, 'diagnóstico não verifica sincronização de comandos');
requireText('systems/web/server.js', /vip-role/, 'diagnóstico não verifica VIP');
requireText('systems/web/server.js', /social-channel/, 'diagnóstico não verifica Kurogram');
requireText('systems/web/server.js', /organizations-sync/, 'diagnóstico não verifica Organizações');
requireText('utils/error-handler.js', /getRecentErrors/, 'erros recentes não estão disponíveis para a Central');
requireText('systems/web/server.js', /adminAccess\(session\.userId\)\.authorized/, 'admins Nexora não recebem modo suporte global');

if (fail.length) {
  console.error('❌ Foundation v6.60.1:', fail.join('\n- '));
  process.exit(1);
}
console.log('✅ Foundation + VIP Benefits Engine v6.60.1: contratos estruturais aprovados.');
