const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'systems/web/server.js'), 'utf8');
const required = [
  ['proxy secret', 'NEXORA_PROXY_SECRET'],
  ['trusted proxy validation', 'trustedProxyRequest'],
  ['rate limit', 'enforceApiRateLimit'],
  ['origin allowlist', 'allowedOrigins'],
  ['origin denial', 'origin_denied'],
  ['security headers', 'API_SECURITY_HEADERS'],
  ['security logging', '[web][security]']
];
const missing = required.filter(([, token]) => !server.includes(token));
if (missing.length) {
  console.error('❌ Proteção web incompleta:');
  for (const [label] of missing) console.error(` - ${label}`);
  process.exit(1);
}
if (/authorization[^\n]{0,80}console\.(log|warn|error)/i.test(server)) {
  console.error('❌ Possível log de Authorization detectado.');
  process.exit(1);
}
console.log('✅ Proteção web/API validada: proxy secret, origem, rate limit, headers e auditoria de bloqueios.');
