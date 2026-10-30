#!/usr/bin/env node
'use strict';
// Converte a galeria de varias imagens do Kurogram em carrossel navegavel.
// Preserva o formulario antigo, os handlers e o banco. Nao usa o token.
const fs = require('node:fs');
const path = require('node:path');
const target = path.resolve(process.cwd(), 'commands', 'kurogram.js');
const apply = process.argv.includes('--apply');
const marker = 'NEXORA_CAROUSEL_POST_FIX_2026';

function onlyOnce(s, re, replacement, label) {
  const occurrences = [...s.matchAll(re)];
  if (occurrences.length !== 1) throw new Error(`${label}: esperava 1 bloco, encontrei ${occurrences.length}. Nenhum arquivo alterado.`);
  return s.replace(re, replacement);
}

const helpers = String.raw`
// NEXORA_CAROUSEL_POST_FIX_2026: uma imagem por vez, com navegacao nas publicacoes.
function getPostCarouselSources(guildId, post, message = null, firstMediaRef = null) {
  const stored = kurogramNext.getPostMedia(guildId, post.id) || [];
  const attachments = message?.attachments?.values
    ? [...message.attachments.values()]
    : [];
  const findAttachment = (index) => {
    const filenamePattern = index === 0
      ? new RegExp('^kurogram-(?:photo|reel)-' + post.id + '\\.(?:png|jpe?g|webp|gif|avif|bmp|mp4|webm|mov|m4v)$', 'i')
      : new RegExp('^kurogram-photo-' + post.id + '-' + (index + 1) + '\\.(?:png|jpe?g|webp|gif|avif|bmp)$', 'i');
    return attachments.find(file => filenamePattern.test(String(file.name || ''))) || null;
  };
  const media = stored.length ? stored.slice(0, 5) : [{
    media_url: firstMediaRef || post.image_url || null,
    media_type: post.media_type || 'image'
  }];
  return media.map((item, index) => {
    const attachment = findAttachment(index);
    return {
      type: item.media_type || 'image',
      url: attachment?.name
        ? 'attachment://' + attachment.name
        : (index === 0 && firstMediaRef ? firstMediaRef : item.media_url)
    };
  }).filter(item => item.url);
}

function getPostCarouselPage(message, postId) {
  const stack = [...(message?.components || [])];
  while (stack.length) {
    const component = stack.pop();
    if (!component) continue;
    let data = component;
    try { if (typeof component.toJSON === 'function') data = component.toJSON(); }
    catch { data = component.data || component; }
    const customId = data?.custom_id || data?.customId || data?.data?.custom_id || '';
    const match = /^kurogram_carousel_(?:prev|next|counter)_(\d+)_(\d+)$/.exec(customId);
    if (match && Number(match[1]) === Number(postId)) return Number(match[2]);
    if (Array.isArray(data?.components)) stack.push(...data.components);
  }
  return 0;
}
`;

const galleryReplacement = String.raw`  const mediaItems = getPostCarouselSources(guildId, post, sourceMessage, mediaRef);
  const page = Math.max(0, Math.min(mediaItems.length - 1, Number(pageIndex) || 0));
  if (mediaItems.length) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder()
        .setURL(mediaItems[page].url)
        .setDescription((mediaItems[page].type === 'video' ? 'Vídeo' : 'Foto') + ' ' + (page + 1) + ' de ' + mediaItems.length + ' de @' + username)
    ));
  }
  // Uma imagem de cada vez, com botoes abaixo (sem mosaico).
  if (mediaItems.length > 1) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('kurogram_carousel_prev_' + post.id + '_' + page)
        .setLabel('Anterior').setEmoji('⬅️').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId('kurogram_carousel_counter_' + post.id + '_' + page)
        .setLabel((page + 1) + ' / ' + mediaItems.length).setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder().setCustomId('kurogram_carousel_next_' + post.id + '_' + page)
        .setLabel('Próxima').setEmoji('➡️').setStyle(ButtonStyle.Secondary).setDisabled(page === mediaItems.length - 1)
    ));
  }`;

const handler = String.raw`
    // Navegacao do carrossel de fotos. Atualiza somente o card da publicacao.
    if (/^kurogram_carousel_(?:prev|next)_\d+_\d+$/.test(interaction.customId)) {
      const match = /^kurogram_carousel_(prev|next)_(\d+)_(\d+)$/.exec(interaction.customId);
      const postId = Number(match[2]);
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post || String(post.message_id || '') !== String(interaction.message?.id || '')) {
        await interaction.reply({ content: '❌ Publicação não encontrada.', flags: MessageFlags.Ephemeral });
        return true;
      }
      if (!kurogramNext.isPostVisible(interaction.guildId, postId) ||
          !kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, post.user_id)) {
        await interaction.reply({ content: '🔒 Publicação indisponível para você.', flags: MessageFlags.Ephemeral });
        return true;
      }
      const medias = getPostCarouselSources(interaction.guildId, post, interaction.message, resolveMediaRef(post, interaction.message));
      if (medias.length < 2) {
        await interaction.reply({ content: 'Esta publicação possui somente uma mídia.', flags: MessageFlags.Ephemeral });
        return true;
      }
      const current = Number(match[3]);
      const next = Math.min(medias.length - 1, Math.max(0, current + (match[1] === 'next' ? 1 : -1)));
      await interaction.update({
        attachments: retainedAttachments(interaction.message),
        components: [buildPostContainer(interaction.guildId, post, resolveMediaRef(post, interaction.message), next, interaction.message)]
      });
      return true;
    }
`;

function patch(original) {
  if (original.includes(marker)) return {content: original, already: true};
  let s = original;
  if (!s.includes('function buildPostContainer(') || !s.includes('function getPostCarouselSources(') && !s.includes('new MediaGalleryBuilder()')) {
    throw new Error('Esta versao nao tem o card esperado do Kurogram; abortado.');
  }
  s = onlyOnce(s, /(?=function buildPostContainer\(\s*guildId,)/g, () => helpers + '\n', 'insercao do modulo de carrossel');
  s = onlyOnce(s,
    /function buildPostContainer\(\s*guildId,\s*post,\s*mediaRef = null\s*\)/g,
    'function buildPostContainer(guildId, post, mediaRef = null, pageIndex = 0, sourceMessage = null)',
    'assinatura do card');

  const galleryRe = /  const storedMedia = kurogramNext\.getPostMedia\(guildId, post\.id\);[\s\S]*?  if \(galleryItems\.length\) \{\s*container\.addMediaGalleryComponents\(new MediaGalleryBuilder\(\)\.addItems\(\.\.\.galleryItems\)\);\s*\}/g;
  s = onlyOnce(s, galleryRe, galleryReplacement, 'galeria com multiplas imagens');

  // Preserve o indice atual quando likes, comentarios ou administracao atualizarem o post.
  s = onlyOnce(s,
    /(resolveMediaRef\(\s*post,\s*interaction\.message\s*\))(\s*\)\s*\]\s*\}\);)/g,
    '$1,\n          getPostCarouselPage(interaction.message, post.id),\n          interaction.message$2',
    'atualizacao pelo botao');
  const editStart = s.indexOf('async function refreshMessagePost(');
  const editEnd = s.indexOf('async function getKurogramChannel(', editStart);
  if (editStart < 0 || editEnd < 0) throw new Error('Nao localizei a funcao de atualizar mensagem.');
  const editSection = s.slice(editStart, editEnd);
  s = s.slice(0, editStart) + onlyOnce(editSection,
    /(resolveMediaRef\(\s*post,\s*message\s*\))(\s*\)\s*\]\s*\}\);)/g,
    '$1,\n          getPostCarouselPage(message, post.id),\n          message$2',
    'atualizacao por message.edit') + s.slice(editEnd);

  const sendBlockStart = s.indexOf('async function publishPost(');
  const sendBlockEnd = s.indexOf('async function getImageForRepost(', sendBlockStart);
  if (sendBlockStart < 0 || sendBlockEnd < 0) throw new Error('Nao localizei publishPost para manter os anexos.');
  const before = s.slice(0, sendBlockStart), pub = s.slice(sendBlockStart, sendBlockEnd), after = s.slice(sendBlockEnd);
  const pubUpdated = onlyOnce(pub,
    /(resolveMediaRef\(\s*post,\s*message\s*\))(\s*\)\s*\]\s*\}\);)/g,
    '$1,\n            0,\n            message$2',
    'primeira edicao ao publicar');
  s = before + pubUpdated + after;

  s = onlyOnce(s, /(async handleButton\(\s*interaction\s*\)\s*\{)/g, '$1\n' + handler, 'recepcao dos botoes');
  return { content: s, already: false };
}

try {
  if (!fs.existsSync(target)) throw new Error('Nao encontrei commands/kurogram.js. Rode o CMD dentro de Nexora-Bot-Atual.');
  const before = fs.readFileSync(target, 'utf8');
  const { content, already } = patch(before);
  if (already) {
    console.log('Carrossel ja instalado. Nenhuma mudanca.');
    process.exit(0);
  }
  console.log('Detectado card de galeria. Correcao preparada: uma foto por vez, Anterior / 1 de N / Proxima.');
  console.log('Formulario antigo, local, marcacoes, demais botoes e banco permanecem inalterados.');
  if (!apply) {
    console.log('SIMULACAO OK. Para instalar: node instalar-carrossel-kurogram.js --apply');
    process.exit(0);
  }
  const backup = path.join(path.dirname(target), 'kurogram-carrossel-backup-' + Date.now() + '.bak');
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(target, content, 'utf8');
  console.log('CORRECAO APLICADA. Backup: ' + backup);
  console.log('Rode: node --check commands\\kurogram.js e git diff --check antes de publicar.');
} catch (err) {
  console.error('PARADO: ' + err.message);
  process.exitCode = 1;
}
