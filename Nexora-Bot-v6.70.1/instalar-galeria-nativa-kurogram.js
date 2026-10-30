#!/usr/bin/env node
'use strict';
/**
 * Nexora Kurogram - remover o carrossel mutavel/efemero e usar a galeria nativa.
 * Faz uma simulacao por padrao; --apply grava, somente apos verificacoes e backup.
 * Compativel com o patch NEXORA_CAROUSEL_POST_FIX_2026 e opcionalmente
 * NEXORA_PRIVATE_CAROUSEL_2026. Nao acessa tokens, banco ou Discord.
 */
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const target = path.resolve(process.cwd(), 'commands', 'kurogram.js');
const apply = process.argv.includes('--apply');
const marker = 'NEXORA_NATIVE_GALLERY_2026';

function replaceRangeOnce(text, startToken, endToken, replacement, label) {
  const start = text.indexOf(startToken);
  const end = start === -1 ? -1 : text.indexOf(endToken, start + startToken.length);
  if (start === -1 || end === -1 || text.indexOf(startToken, start + 1) !== -1) {
    throw new Error(label + ': bloco ausente, duplicado ou alterado. Nenhum arquivo sera modificado.');
  }
  return text.slice(0, start) + replacement + text.slice(end);
}

const gallery = String.raw`  // NEXORA_NATIVE_GALLERY_2026: todas as midias em uma galeria nativa do Discord.
  // Cada usuario pode abrir uma imagem e navegar na propria interface do Discord.
  // Nao existe estado de pagina compartilhado, nem mensagens efemeras.
  const mediaItems = getPostCarouselSources(guildId, post, sourceMessage, mediaRef);
  if (mediaItems.length) {
    const galleryItems = mediaItems.slice(0, 5).map((item, index) =>
      new MediaGalleryItemBuilder()
        .setURL(item.url)
        .setDescription((item.type === 'video' ? 'Video' : 'Imagem') + ' ' +
          (index + 1) + ' de ' + mediaItems.length + ' de @' + username)
    );
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(...galleryItems)
    );
  }

`;

const compatibleHandler = String.raw`    // NEXORA_NATIVE_GALLERY_2026: migracao de publicacoes antigas.
    // Apenas o primeiro clique em botoes antigos atualiza o post para o formato
    // definitivo de galeria nativa. Ninguem muda a pagina de mais ninguem.
    if (/^kurogram_carousel_(?:prev|next)_\d+_\d+$/.test(interaction.customId)) {
      const match = /^kurogram_carousel_(?:prev|next)_(\d+)_\d+$/.exec(interaction.customId);
      const postId = Number(match[1]);
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post || String(post.message_id || '') !== String(interaction.message?.id || '') ||
          !kurogramNext.isPostVisible(interaction.guildId, postId) ||
          !kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, post.user_id)) {
        await interaction.reply({ content: 'Publicacao indisponivel.', flags: MessageFlags.Ephemeral });
        return true;
      }
      try {
        await interaction.update({
          attachments: retainedAttachments(interaction.message),
          components: [buildPostContainer(interaction.guildId, post,
            resolveMediaRef(post, interaction.message), 0, interaction.message)]
        });
      } catch (error) {
        console.error('[Kurogram] Migracao de galeria nativa:', error);
        if (!interaction.deferred && !interaction.replied) {
          await interaction.reply({ content: 'Nao foi possivel atualizar a galeria. Solicite a Staff para usar reparar-post.',
            flags: MessageFlags.Ephemeral }).catch(() => {});
        }
      }
      return true;
    }
    // Uma visualizacao privada antiga pode ainda estar aberta no Discord apos o deploy.
    if (/^kurogram_pcarousel_(?:prev|next)_\d+_\d+_\d+$/.test(interaction.customId)) {
      await interaction.update({
        components: [new TextDisplayBuilder().setContent(
          'Galeria atualizada! Abra as fotos diretamente na publicacao original para navegar.'
        )]
      });
      return true;
    }

`;

function patch(source) {
  if (source.includes(marker)) return { output: source, already: true };
  if (!source.includes('NEXORA_CAROUSEL_POST_FIX_2026') ||
      !source.includes('function getPostCarouselSources(') ||
      !source.includes('function buildPostContainer(') ||
      !source.includes('async handleButton(')) {
    throw new Error('Estrutura do carrossel diferente da esperada; envie commands/kurogram.js para adaptar.');
  }
  let output = source;
  const privateStart = '// NEXORA_PRIVATE_CAROUSEL_2026\n';
  if (output.includes(privateStart)) {
    output = replaceRangeOnce(output, privateStart,
      'function buildPostContainer(guildId, post, mediaRef = null, pageIndex = 0, sourceMessage = null)',
      '', 'remocao da antiga visualizacao privada');
  }
  // O primeiro bloco de midia fica entre o carregamento e os dados textuais do post.
  output = replaceRangeOnce(output,
    '  const mediaItems = getPostCarouselSources(guildId, post, sourceMessage, mediaRef);',
    '  const lines = [];', gallery, 'troca do carrossel por galeria nativa');
  const publicHandlerStart = '    // NEXORA_PRIVATE_CAROUSEL_2026: publico nunca recebe interaction.update().';
  const originalHandlerStart = '    // Navegacao do carrossel de fotos. Atualiza somente o card da publicacao.';
  if (output.includes(publicHandlerStart)) {
    output = replaceRangeOnce(output, publicHandlerStart,
      '    // Menu privado, visível somente para quem clicou nos três pontos.',
      compatibleHandler, 'remocao dos botoes privados');
  } else if (output.includes(originalHandlerStart)) {
    output = replaceRangeOnce(output, originalHandlerStart,
      '    // Menu privado, visível somente para quem clicou nos três pontos.',
      compatibleHandler, 'remocao dos botoes de navegacao publicos');
  } else {
    throw new Error('Handler de carrossel nao reconhecido. Nenhum arquivo foi modificado.');
  }
  if (!output.includes(marker) || !output.includes('new MediaGalleryBuilder().addItems(...galleryItems)') ||
      !output.includes('kurogram_post_more_') || !output.includes('NEXORA_CLASSIC_LOCATION_CARD')) {
    throw new Error('Verificacao de recursos importantes nao passou (menu/local/galeria). Nenhuma alteracao realizada.');
  }
  return { output, already: false };
}

try {
  if (!fs.existsSync(target)) throw new Error('commands/kurogram.js nao encontrado. Abra o CMD dentro de Nexora-Bot-Atual.');
  const original = fs.readFileSync(target, 'utf8');
  const { output, already } = patch(original);
  if (already) {
    console.log('Galeria nativa ja instalada. Nenhum arquivo alterado.');
    process.exit(0);
  }
  const check = cp.spawnSync(process.execPath, ['--check', '-'], { input: output, encoding: 'utf8' });
  if (check.status !== 0) throw new Error('Falha de sintaxe na correção: ' + (check.stderr || check.stdout));
  console.log('SIMULACAO APROVADA: galeria nativa com ate 5 midias, sem botoes de paginas.');
  console.log('Preservados: formulario antigo, local, marcacoes, comentarios, menu Mais opcoes.');
  if (!apply) {
    console.log('Para instalar: node instalar-galeria-nativa-kurogram.js --apply');
    process.exit(0);
  }
  const backup = path.join(path.dirname(target), 'kurogram-backup-galeria-nativa-' + Date.now() + '.bak');
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(target, output, 'utf8');
  console.log('GALERIA INSTALADA. Backup: ' + backup);
  console.log('Agora: node --check commands\\kurogram.js && git diff --check');
  console.log('Nao rode git add . (para nao publicar backup ou .env).');
} catch (err) {
  console.error('PARADO: ' + err.message);
  process.exitCode = 1;
}
