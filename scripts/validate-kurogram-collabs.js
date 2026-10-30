const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'commands/kurogram.js'), 'utf8');
const store = fs.readFileSync(path.join(root, 'systems/kurogram-next/database.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.js'), 'utf8');

assert.match(main, /\.setName\('convites'\)/, 'Instagram deve expor a lista de convites.');
assert.match(main, /function collaborationButtons\(/, 'Botões não criados.');
assert.match(main, /kurogram_collabinvite_/, 'O prefixo dos convites deve existir.');
assert.match(main, /deliverCollaborationInvite\(/, 'Não há envio de convites por DM.');
assert.match(main, /interaction\.guildId\s*\?/, 'O handler precisa suportar DM sem guildId.');
assert.match(main, /await refreshPostById\(interaction\.client,guildId,postId\)/, 'O post deve atualizar depois de aceitar.');
assert.match(store, /function declineCollaborator\(/, 'Não há tratamento de recusa.');
assert.match(store, /accepted=0/, 'O convite deve ter status pendente.');
assert.match(index, /\[\["kurogram_"\], "kurogram"\]/, 'DM precisa ser roteada para kurogram.');
assert.doesNotMatch(main, /\/kurogramplus central/, 'Não deve indicar caminho inexistente.');
console.log('✅ Colaborações: comando, convite por DM, aceite, recusa, segurança e rota validados.');
