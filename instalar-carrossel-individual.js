#!/usr/bin/env node
'use strict';
// Nexora / Kurogram — correção incremental do carrossel já instalado.
// Nunca usa credenciais nem edita posts ou banco durante a instalação.
// Simulação por padrão; --apply cria backup e altera apenas commands/kurogram.js.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const target = path.resolve(process.cwd(), 'commands', 'kurogram.js');
const apply = process.argv.includes('--apply');
const marker = 'NEXORA_PRIVATE_CAROUSEL_2026';

const helpers = String.raw`
// NEXORA_PRIVATE_CAROUSEL_2026
// Discord nao permite que um mesmo card publico tenha pagina diferente por viewer.
// Abrimos um card Components V2 efemero e navegamos SOMENTE nele.
async function kurogramGetOriginalForPrivateCarousel(interaction, post) {
  if (String(interaction.message?.id || '') === String(post.message_id || '')) {
    return interaction.message;
  }
  if (!post.channel_id || !post.message_id) return null;
  const channel = await interaction.client.channels.fetch(String(post.channel_id)).catch(() => null);
  if (!channel?.messages?.fetch) return null;
  return channel.messages.fetch(String(post.message_id)).catch(() => null);
}

function kurogramPrivateCarouselMedias(guildId, post, sourceMessage) {
  const sources = getPostCarouselSources(guildId, post, sourceMessage, null);
  const attachments = sourceMessage?.attachments?.values
    ? [...sourceMessage.attachments.values()]
    : [];
  return sources.map(item => {
    if (!item.url?.startsWith('attachment://')) return item;
    const name = item.url.slice('attachment://'.length);
    const file = attachments.find(f => String(f.name || '') === name);
    return { ...item, url: file?.url || file?.proxyURL || null };
  }).filter(item => /^https:\/\//i.test(String(item.url || '')));
}

function kurogramBuildPrivateCarousel(guildId, post, media, pageIndex, viewerId) {
  const profile = db.kurogramGetProfile(guildId, post.user_id);
  const entity = kurogramNext.getPostEntity(guildId, post.id);
  const username = entity?.username || profile?.username || 'usuario';
  const displayName = entity?.name || profile?.display_name || username;
  const page = Math.max(0, Math.min(media.length - 1, Number(pageIndex) || 0));
  const vipStyle = kurogramVipPresentation(guildId, post.user_id);
  const card = new ContainerBuilder().setAccentColor(vipStyle.color);
  card.addTextDisplayComponents(new TextDisplayBuilder().setContent(
    '### 📷 Kurogram • @' + username + '\n' +
    '**' + truncate(displayName, 80) + '**\n' +
    '-# 🔒 Visualização individual • Post #' + post.id
  ));
  card.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
    new MediaGalleryItemBuilder()
      .setURL(media[page].url)
      .setDescription((media[page].type === 'video' ? 'Vídeo ' : 'Foto ') + (page + 1) + ' de ' + media.length)
  ));
  card.addActionRowComponents(new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('kurogram_pcarousel_prev_' + post.id + '_' + page + '_' + viewerId)
      .setLabel('Anterior').setEmoji('⬅️').setStyle(ButtonStyle.Secondary)
      .setDisabled(page === 0),
    new ButtonBuilder()
      .setCustomId('kurogram_pcarousel_count_' + post.id + '_' + page + '_' + viewerId)
      .setLabel((page + 1) + ' / ' + media.length).setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId('kurogram_pcarousel_next_' + post.id + '_' + page + '_' + viewerId)
      .setLabel('Próxima').setEmoji('➡️').setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= media.length - 1)
  ));
  if (post.caption) card.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(truncate(post.caption, 1500))
  );
  const url = messageLink(guildId, post.channel_id, post.message_id);
  if (url) card.addActionRowComponents(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Abrir publicação').setURL(url)
  ));
  return card;
}
`;

const handler = String.raw`    // NEXORA_PRIVATE_CAROUSEL_2026: publico nunca recebe interaction.update().
    // O primeiro clique abre uma copia individual; navegacao posterior edita so a copia.
    {
      const publicClick = /^kurogram_carousel_(prev|next)_(\d+)_(\d+)$/.exec(interaction.customId);
      const privateClick = /^kurogram_pcarousel_(prev|next)_(\d+)_(\d+)_(\d+)$/.exec(interaction.customId);
      if (publicClick || privateClick) {
        const click = publicClick || privateClick;
        const postId = Number(click[2]);
        const post = db.kurogramGetPost(interaction.guildId, postId);
        const isPrivate = Boolean(privateClick);
        if (!post || (publicClick && String(post.message_id || '') !== String(interaction.message?.id || ''))) {
          await interaction.reply({ content: '❌ Publicação não encontrada.', flags: MessageFlags.Ephemeral });
          return true;
        }
        if (isPrivate && String(privateClick[4]) !== String(interaction.user.id)) {
          await interaction.reply({ content: '🔒 Este carrossel pertence a outra pessoa.', flags: MessageFlags.Ephemeral });
          return true;
        }
        if (!kurogramNext.isPostVisible(interaction.guildId, postId) ||
            !kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, post.user_id)) {
          await interaction.reply({ content: '🔒 Publicação indisponível para você.', flags: MessageFlags.Ephemeral });
          return true;
        }
        // Para a pagina efemera podemos reconhecer o clique imediatamente,
        // antes de buscar a mensagem original pela API (limite de 3 s).
        if (isPrivate) await interaction.deferUpdate();
        try {
          const original = await kurogramGetOriginalForPrivateCarousel(interaction, post);
          const medias = kurogramPrivateCarouselMedias(interaction.guildId, post, original);
          if (medias.length < 2) {
            const message = { content: 'Não consegui encontrar as mídias originais. Confira se os anexos continuam disponíveis no Discord.', components: [] };
            if (isPrivate) await interaction.editReply({ components: [new TextDisplayBuilder().setContent(message.content)] });
            else await interaction.reply({ ...message, flags: MessageFlags.Ephemeral });
            return true;
          }
          const requested = Number(click[3]) || 0;
          const page = Math.min(medias.length - 1, Math.max(0, requested + (click[1] === 'next' ? 1 : -1)));
          const card = kurogramBuildPrivateCarousel(interaction.guildId, post, medias, page, interaction.user.id);
          if (isPrivate) {
            await interaction.editReply({ components: [card] });
          } else {
            await interaction.reply({ components: [card], flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2 });
          }
        } catch (error) {
          console.error('[Kurogram] Carrossel individual:', error);
          if (isPrivate) await interaction.editReply({ components: [new TextDisplayBuilder().setContent('❌ Erro ao navegar. Abra a publicação novamente.')] }).catch(() => {});
          else if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({ content: '❌ Não foi possível abrir o carrossel.', flags: MessageFlags.Ephemeral }).catch(() => {});
          }
        }
        return true;
      }
    }
`;

function replaceExactlyOnce(content, needle, replacement, label) {
  const first = content.indexOf(needle);
  if (first === -1 || content.indexOf(needle, first + 1) !== -1) {
    throw new Error(label + ': marcador ausente ou repetido. Por segurança, nada foi alterado.');
  }
  return content.slice(0, first) + replacement + content.slice(first + needle.length);
}

function patch(original) {
  if (original.includes(marker)) return {text: original, already: true};
  if (!original.includes('NEXORA_CAROUSEL_POST_FIX_2026') ||
      !original.includes('function getPostCarouselSources(') ||
      !original.includes('function buildPostContainer(') ||
      !original.includes('async handleButton(')) {
    throw new Error('Não encontrei a versão de carrossel instalada anteriormente. Envie commands/kurogram.js para adaptar com segurança.');
  }
  let s = replaceExactlyOnce(original,
    'function buildPostContainer(guildId, post, mediaRef = null, pageIndex = 0, sourceMessage = null)',
    helpers + '\nfunction buildPostContainer(guildId, post, mediaRef = null, pageIndex = 0, sourceMessage = null)',
    'inserção das funções privadas');

  const start = s.indexOf('    // Navegacao do carrossel de fotos. Atualiza somente o card da publicacao.');
  const end = s.indexOf('    // Menu privado, visível somente para quem clicou nos três pontos.', start);
  if (start < 0 || end < start || s.indexOf('    // Navegacao do carrossel de fotos.', start + 1) >= 0) {
    throw new Error('Handler do carrossel diferente da versão esperada. Nenhum arquivo alterado.');
  }
  const oldHandler = s.slice(start, end);
  if (!oldHandler.includes('interaction.update({') || !oldHandler.includes('kurogram_carousel_')) {
    throw new Error('O bloco encontrado não corresponde ao bug conhecido. Nenhum arquivo alterado.');
  }
  s = s.slice(0, start) + handler + '\n' + s.slice(end);
  // Reações e comando reparar-post devem sempre re-renderizar a FOTO 1 do post público.
  s = replaceExactlyOnce(s, 'getPostCarouselPage(interaction.message, post.id)', '0', 'reset de página nas interações públicas');
  s = replaceExactlyOnce(s, 'getPostCarouselPage(message, post.id)', '0', 'reset de página em reparar-post');
  return {text: s, already: false};
}

try {
  if (!fs.existsSync(target)) throw new Error('Arquivo commands/kurogram.js não localizado. Abra o CMD na pasta Nexora-Bot-Atual.');
  const before = fs.readFileSync(target, 'utf8');
  const {text, already} = patch(before);
  if (already) {
    console.log('✅ Carrossel individual já instalado. Nenhuma alteração feita.');
    process.exit(0);
  }
  // Verificar sintaxe ANTES de alterar arquivo do usuário.
  const check = cp.spawnSync(process.execPath, ['--check', '-'], {input: text, encoding:'utf8'});
  if (check.status !== 0) throw new Error('Falha na sintaxe da correção:\n' + check.stderr);
  console.log('✅ Verificação passou. O clique público abrirá uma cópia privada e não alterará a publicação.');
  console.log('✅ Restaura a primeira foto nos próximos reparos / atualizações de posts.');
  if (!apply) {
    console.log('SIMULAÇÃO OK. Para aplicar: node instalar-carrossel-individual.js --apply');
    process.exit(0);
  }
  const backup = path.join(path.dirname(target), 'kurogram-backup-carrossel-individual-' + Date.now() + '.bak');
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(target, text, 'utf8');
  console.log('✅ Correção instalada. Backup: ' + backup);
  console.log('Antes de publicar: node --check commands\\kurogram.js && npm run validate:kurogram');
} catch (error) {
  console.error('PARADO: ' + error.message);
  process.exitCode = 1;
}
