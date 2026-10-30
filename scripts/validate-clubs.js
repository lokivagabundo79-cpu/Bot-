const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const errors = [];
const must = (cond, msg) => { if (!cond) errors.push(msg); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const leader = read('commands/lider.js');
const clubs = read('commands/clubes.js');
const imageUtil = read('utils/discord-image-url.js');

must(leader.includes('String(club.leader_id)') && leader.includes('String(interaction.user?.id)'), 'Líder cadastrado não é validado diretamente por leader_id.');
must(!leader.includes('Esse painel é exclusivo para <@&${clubLeaderRoleId'), 'Mensagem <@&null> ainda pode ser emitida pelo painel do líder.');
must(!leader.includes('!hasLeaderRole(\n        interaction.member\n      ) &&\n      !isClubManager'), 'Painel ainda possui pré-bloqueio pelo cargo global de líder.');
must(leader.includes('safeImageUrl'), 'Painel do líder não protege imagens expiradas.');
must(clubs.includes('safeImageUrl'), 'Catálogo de clubes não protege imagens expiradas.');
must(imageUtil.includes("url.searchParams.get('ex')"), 'Detecção de expiração de CDN do Discord ausente.');
must(imageUtil.includes("['http:', 'https:']"), 'Validação HTTP(S) de imagem ausente.');
must(leader.includes('installChannelResource') && leader.includes('\"clubs_category\"'), 'Painel do líder não repara automaticamente a categoria de clubes.');
must(leader.includes('Gerenciar Canais'), 'Erro de permissão ao recriar categoria de clubes não está claro.');

if (errors.length) {
  console.error('❌ Clubes:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log('✅ Clubes: liderança, permissões e fallback de imagens validados.');
