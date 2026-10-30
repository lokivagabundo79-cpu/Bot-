const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const errors = [];
const expect = (source, pattern, message) => { if (!pattern.test(source)) errors.push(message); };

const command = read('commands/punir.js');
const modules = read('config/modules.js');
const permissions = read('systems/permissions/catalog.js');
const server = read('systems/web/server.js');
const installer = read('utils/server-installer.js');
const index = read('index.js');

expect(command, /\.setName\(["']punir["']\)/, 'slash /punir ausente');
expect(command, /addAttachmentOption/, 'anexo de evidência ausente');
expect(command, /CREATE TABLE IF NOT EXISTS punishments/, 'tabela punishments ausente');
expect(command, /CREATE TABLE IF NOT EXISTS punishment_evidence/, 'tabela de evidências ausente');
expect(command, /punishment:evidence:/, 'botão de evidência ausente');
expect(command, /punishment:edit:/, 'botão de edição ausente');
expect(command, /punishment:revoke:/, 'botão de revogação ausente');
expect(command, /punishment:history:/, 'botão de histórico ausente');
expect(command, /status='EXPIRADA'/, 'expiração automática ausente');
expect(command, /notifyTarget\(guild, updated, ["']expired["']\)/, 'DM de expiração ausente');
expect(modules, /key:\s*["']punishments["']/, 'módulo punishments ausente');
expect(modules, /punir:\s*["']punishments["']/, '/punir não está associado ao módulo');
expect(permissions, /punishments\.manage/, 'permissão punishments.manage ausente');
expect(server, /\/api\/guild\/:guildId\/punishments/, 'API de punições ausente');
expect(installer, /key:\s*["']punishments_forum["']/, 'Fórum de Punições não está no instalador');
expect(index, /startExpiryWatcher/, 'worker de expiração não inicia no boot');

if (errors.length) {
  console.error('❌ Validação de Punições falhou:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log('✅ Sistema de Punições: comando, fórum, evidências, permissões, API e expiração aprovados.');
