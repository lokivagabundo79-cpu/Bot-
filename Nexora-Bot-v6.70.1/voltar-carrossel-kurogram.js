#!/usr/bin/env node
'use strict';
/**
 * NEXORA - Voltar para carrossel antigo na publicacao.
 * Troca apenas a galeria nativa pelo carrossel publico (uma midia de cada vez).
 * O estado da foto e compartilhado porque a mensagem do Discord e publica.
 * Uso: node voltar-carrossel-kurogram.js [--apply]
 */
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const file = path.resolve(process.cwd(), 'commands', 'kurogram.js');
const apply = process.argv.includes('--apply');
const marker = 'NEXORA_RESTORE_PUBLIC_CAROUSEL_2026';
function replaceBlock(text, start, end, replacement, title) {
  const at = text.indexOf(start);
  if (at < 0 || text.indexOf(start, at + 1) !== -1) {
    throw new Error(title + ': estrutura diferente ou duplicada. Nao alterado.');
  }
  const finish = text.indexOf(end, at + start.length);
  if (finish < 0) throw new Error(title + ': nao encontrei fim do bloco. Nao alterado.');
  return text.slice(0, at) + replacement + text.slice(finish);
}
const mediaBlock = "  // NEXORA_RESTORE_PUBLIC_CAROUSEL_2026: uma imagem por vez na propria publicacao.\n  const mediaItems = getPostCarouselSources(guildId, post, sourceMessage, mediaRef);\n  const page = Math.max(0, Math.min(mediaItems.length - 1, Number(pageIndex) || 0));\n  if (mediaItems.length) {\n    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(\n      new MediaGalleryItemBuilder()\n        .setURL(mediaItems[page].url)\n        .setDescription((mediaItems[page].type === 'video' ? 'Vídeo' : 'Foto') + ' ' + (page + 1) + ' de ' + mediaItems.length + ' de @' + username)\n    ));\n  }\n  // Uma imagem de cada vez, com botoes abaixo (sem mosaico).\n  if (mediaItems.length > 1) {\n    container.addActionRowComponents(new ActionRowBuilder().addComponents(\n      new ButtonBuilder().setCustomId('kurogram_carousel_prev_' + post.id + '_' + page)\n        .setLabel('Anterior').setEmoji('⬅️').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),\n      new ButtonBuilder().setCustomId('kurogram_carousel_counter_' + post.id + '_' + page)\n        .setLabel((page + 1) + ' / ' + mediaItems.length).setStyle(ButtonStyle.Secondary).setDisabled(true),\n      new ButtonBuilder().setCustomId('kurogram_carousel_next_' + post.id + '_' + page)\n        .setLabel('Próxima').setEmoji('➡️').setStyle(ButtonStyle.Secondary).setDisabled(page === mediaItems.length - 1)\n    ));\n  }";
const buttonBlock = "\n    // Navegacao do carrossel de fotos. Atualiza somente o card da publicacao.\n    if (/^kurogram_carousel_(?:prev|next)_\\d+_\\d+$/.test(interaction.customId)) {\n      const match = /^kurogram_carousel_(prev|next)_(\\d+)_(\\d+)$/.exec(interaction.customId);\n      const postId = Number(match[2]);\n      const post = db.kurogramGetPost(interaction.guildId, postId);\n      if (!post || String(post.message_id || '') !== String(interaction.message?.id || '')) {\n        await interaction.reply({ content: '❌ Publicação não encontrada.', flags: MessageFlags.Ephemeral });\n        return true;\n      }\n      if (!kurogramNext.isPostVisible(interaction.guildId, postId) ||\n          !kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, post.user_id)) {\n        await interaction.reply({ content: '🔒 Publicação indisponível para você.', flags: MessageFlags.Ephemeral });\n        return true;\n      }\n      const medias = getPostCarouselSources(interaction.guildId, post, interaction.message, resolveMediaRef(post, interaction.message));\n      if (medias.length < 2) {\n        await interaction.reply({ content: 'Esta publicação possui somente uma mídia.', flags: MessageFlags.Ephemeral });\n        return true;\n      }\n      const current = Number(match[3]);\n      const next = Math.min(medias.length - 1, Math.max(0, current + (match[1] === 'next' ? 1 : -1)));\n      await interaction.update({\n        attachments: retainedAttachments(interaction.message),\n        components: [buildPostContainer(interaction.guildId, post, resolveMediaRef(post, interaction.message), next, interaction.message)]\n      });\n      return true;\n    }\n\n    // Compatibilidade: visualizadores privados de versoes antigas (nao criamos novos).\n    if (/^kurogram_pcarousel_(?:prev|next)_\\d+_\\d+_\\d+$/.test(interaction.customId)) {\n      await interaction.reply({\n        content: 'Essa visualizacao antiga foi desativada. Abra a publicacao original.',\n        flags: MessageFlags.Ephemeral\n      });\n      return true;\n    }\n";
function transform(original) {
  if (original.includes(marker)) return {source: original, already: true};
  if (!original.includes('NEXORA_NATIVE_GALLERY_2026') ||
      !original.includes('NEXORA_CAROUSEL_POST_FIX_2026') ||
      !original.includes('function getPostCarouselSources(') ||
      !original.includes('NEXORA_CLASSIC_LOCATION_CARD') ||
      !original.includes('kurogram_post_more_')) {
    throw new Error('Esta nao parece ser a ultima versao com galeria nativa, formulario antigo, local e menu Mais opcoes. Envie commands/kurogram.js para ajuste seguro.');
  }
  let s = replaceBlock(original,
    '  // NEXORA_NATIVE_GALLERY_2026: todas as midias em uma galeria nativa do Discord.',
    '  const lines = [];', mediaBlock + '\n\n', 'galeria');
  s = replaceBlock(s,
    '    // NEXORA_NATIVE_GALLERY_2026: migracao de publicacoes antigas.',
    '    // Menu privado, visível somente para quem clicou nos três pontos.',
    buttonBlock + '\n', 'botoes do carrossel');
  // Preserva indice nas atualizacoes do post (like, comentario, etc.)
  s = s.replace(/resolveMediaRef\(post, interaction\.message\),\s*0,\s*interaction\.message/g,
    'resolveMediaRef(post, interaction.message), getPostCarouselPage(interaction.message, post.id), interaction.message');
  s = s.replace(/resolveMediaRef\(post, message\),\s*0,\s*message/g,
    'resolveMediaRef(post, message), getPostCarouselPage(message, post.id), message');
  if (!s.includes(marker) || s.includes('NEXORA_NATIVE_GALLERY_2026') ||
      !s.includes('kurogram_carousel_next_') || !s.includes('interaction.update({') ||
      !s.includes('NEXORA_CLASSIC_LOCATION_CARD') || !s.includes('kurogram_post_more_')) {
    throw new Error('Falha nas verificacoes de preservacao. Nenhum arquivo alterado.');
  }
  return {source: s, already: false};
}
try {
  if (!fs.existsSync(file)) throw new Error('Nao achei commands/kurogram.js. Rode dentro de Nexora-Bot-Atual.');
  const input = fs.readFileSync(file, 'utf8');
  const {source, already} = transform(input);
  if (already) { console.log('Carrossel antigo ja restaurado. Nenhuma mudanca.'); process.exit(0); }
  const check = cp.spawnSync(process.execPath, ['--check','-'], {input: source, encoding: 'utf8'});
  if (check.status !== 0) throw new Error('Erro de sintaxe: ' + (check.stderr || check.stdout));
  console.log('Verificacao OK: carrossel de uma foto por vez, botao Anterior/Proxima na publicacao.');
  console.log('Mantidos formulario antigo, Local, Marcacoes, curtidas, comentarios, Mais opcoes e anexos.');
  console.log('Atencao: a troca de foto volta a ser GLOBAL para quem visualizar a publicacao.');
  if (!apply) { console.log('Para aplicar: node voltar-carrossel-kurogram.js --apply'); process.exit(0); }
  const backup = path.join(path.dirname(file), 'kurogram-antes-voltar-carrossel-' + Date.now() + '.bak');
  fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(file, source, 'utf8');
  console.log('Pronto. Backup: ' + backup);
  console.log('Teste: node --check commands\\kurogram.js && git diff --check');
} catch(e) {
  console.error('PARADO: ' + e.message);
  process.exitCode = 1;
}
