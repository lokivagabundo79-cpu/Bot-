#!/usr/bin/env node
"use strict";
// Restaura somente o formulario classico de /kurogram publicar.
// Em caso de divergencia estrutural, interrompe sem salvar qualquer arquivo.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const target = path.resolve(process.cwd(), 'commands', 'kurogram.js');
const apply = process.argv.includes('--apply');
const modalSnippet = "/* =========================================================\n   PUBLICAR SIMPLES — UMA TELA, SEM 14 CAMPOS\n\n   O usuário envia de 1 a 5 mídias. Se for um vídeo isolado,\n   é Reel; se forem fotos, é post ou carrossel automaticamente.\n   O formulário é privado e publica apenas ao ser enviado.\n========================================================= */\n\nfunction simplePublishModal() {\n  const upload = new FileUploadBuilder()\n    .setCustomId('kurogram_quick_media')\n    .setMinValues(1)\n    .setMaxValues(5)\n    // @discordjs/builders 1.14.1 não expõe setFileTypes().\n    // Aceita o upload no Discord e valida tipo/tamanho em validateQuickMedia().\n    .setRequired(true);\n\n  const caption = new TextInputBuilder()\n    .setCustomId('kurogram_quick_caption')\n    .setStyle(TextInputStyle.Paragraph)\n    .setRequired(false)\n    .setMaxLength(1000)\n    .setPlaceholder('O que você quer compartilhar?');\n\n  const location = new TextInputBuilder()\n    .setCustomId('kurogram_quick_location')\n    .setStyle(TextInputStyle.Short)\n    .setRequired(false)\n    .setMaxLength(100)\n    .setPlaceholder('Ex.: Colégio Kurogane');\n\n  const tags = new UserSelectMenuBuilder()\n    .setCustomId('kurogram_quick_tags')\n    .setMinValues(0)\n    .setMaxValues(5)\n    .setRequired(false)\n    .setPlaceholder('Selecione pessoas, se quiser');\n\n  return new ModalBuilder()\n    .setCustomId('kurogram_quick_publish_v1')\n    .setTitle('Nova publicação')\n    .addLabelComponents(\n      new LabelBuilder()\n        .setLabel('Fotos ou vídeo')\n        .setDescription('1 foto, até 5 fotos (carrossel) ou 1 vídeo (Reel)')\n        .setFileUploadComponent(upload),\n      new LabelBuilder()\n        .setLabel('Legenda · opcional')\n        .setTextInputComponent(caption),\n      new LabelBuilder()\n        .setLabel('Local · opcional')\n        .setTextInputComponent(location),\n      new LabelBuilder()\n        .setLabel('Marcar pessoas · opcional')\n        .setUserSelectMenuComponent(tags)\n    );\n}\n\nfunction validateQuickMedia(uploaded) {\n  const files = Array.from(uploaded || []);\n  if (files.length < 1 || files.length > 5) {\n    throw new Error('Envie entre 1 e 5 arquivos.');\n  }\n  const types = files.map(file => detectMediaType(file));\n  if (types.some(t => t == null)) {\n    throw new Error('Aceitamos fotos (PNG, JPG, WEBP etc.) ou um vídeo (MP4, MOV, WEBM).');\n  }\n  if (types.includes('video') && (files.length !== 1 || types[0] !== 'video')) {\n    throw new Error('Para postar um Reel, envie somente 1 vídeo, sem fotos junto.');\n  }\n  for (const [i, file] of files.entries()) {\n    const limit = types[i] === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;\n    if (Number(file.size) > limit) {\n      throw new Error(`Arquivo ${i + 1} é muito grande: limite de ${types[i] === 'video' ? '50 MB para vídeo' : '25 MB para foto'}.`);\n    }\n  }\n  return { files, kind: types[0] === 'video' ? 'reel' : 'post' };\n}\n\n";
const handlerSnippet = "    if (interaction.customId === 'kurogram_quick_publish_v1') {\n      // Upload de mídia pode demorar: reconheça o envio de forma privada imediatamente.\n      await interaction.deferReply({ flags: MessageFlags.Ephemeral });\n      try {\n        const uploaded = interaction.fields.getUploadedFiles('kurogram_quick_media', true);\n        const {files, kind} = validateQuickMedia(uploaded?.values());\n        const first = files[0];\n        const caption = String(interaction.fields.getTextInputValue('kurogram_quick_caption') || '').trim();\n        const location = String(interaction.fields.getTextInputValue('kurogram_quick_location') || '').trim();\n        let taggedUsers = [];\n        try {\n          taggedUsers = Array.from(interaction.fields.getSelectedUsers('kurogram_quick_tags', false)?.values() || [])\n            .filter(user => !user.bot && user.id !== interaction.user.id)\n            .slice(0, 5);\n        } catch (error) {\n          console.error('Kurogram: falha ao ler usuários marcados:', error);\n        }\n\n        const result = await publishPost(interaction, {\n          owner: interaction.user,\n          mediaUrl: first.url,\n          mediaType: kind === 'reel' ? 'video' : 'image',\n          caption: caption.slice(0, 1000),\n          location: location.slice(0, 100),\n          taggedUsers,\n          imageSize: first.size,\n          imageFileName: first.name,\n          videoBuffer: kind === 'reel' ? await downloadVideo(first.url, first.size) : null,\n          videoFileName: kind === 'reel' ? first.name : null,\n          extraMedia: kind === 'post'\n            ? files.slice(1).map(file => ({ url:file.url, type:'image', size:file.size, name:file.name }))\n            : []\n        });\n        const link = messageLink(interaction.guildId, result.message.channelId, result.message.id);\n        return interaction.editReply({\n          content: `✅ **${kind === 'reel' ? 'Reel' : files.length > 1 ? 'Carrossel' : 'Foto'} publicado!**` +\n            `\\n📸 Post #${result.post.id}` + (link ? `\\n🔗 ${link}` : `\\n<#${result.message.channelId}>`)\n        });\n      } catch (error) {\n        console.error('Kurogram: erro na publicação rápida:', error);\n        return interaction.editReply({\n          content: `❌ **Não foi possível publicar.**\\n${String(error.message || 'Erro inesperado.').slice(0, 1500)}`\n        });\n      }\n    }\n\n";

function replaceExactlyOnce(input, pattern, replacement, reason) {
  const matches = [...input.matchAll(pattern)];
  if (matches.length !== 1) throw new Error(`Nao foi possivel localizar ${reason} de forma unica (encontrados ${matches.length}). Nao alterei nada.`);
  return input.replace(pattern, replacement);
}
function patch(original) {
  let s = original;
  if (s.includes('NEXORA_RESTORE_CLASSIC_PUBLISH_2026')) return {content: s, already: true};
  if (!s.includes('FileUploadBuilder') || !s.includes('LabelBuilder') || !s.includes('UserSelectMenuBuilder')) {
    throw new Error('Este arquivo nao possui os componentes de formulario exigidos; atualizacao cancelada.');
  }
  // O formulario usado em uma versao anterior ja testada do Nexora.
  if (!s.includes('function simplePublishModal()')) {
    s = replaceExactlyOnce(s, /(?=const KUROGRAM_PUBLISH_DRAFT_TTL_MS\s*=)/g, modalSnippet, 'ponto de insercao do formulario');
  }

  const slashPattern = /([ \t]*\/\* ={10,}\s*PUBLICAR FOTO\s*={10,} \*\/[\s\S]*?)(?=[ \t]*\/\* ={10,}\s*POSTAR REEL)/g;
  const execPattern = /([ \t]*\/\* ={10,}\s*PUBLICAR FOTO\s*={10,} \*\/[\s\S]*?)(?=[ \t]*\/\* ={10,}\s*REEL\s*={10,} \*\/)/g;
  const executeStart = s.indexOf('async execute(');
  if (executeStart < 0) throw new Error('Handler de comando nao encontrado.');
  const slashMatches = [...s.slice(0, executeStart).matchAll(slashPattern)];
  const execMatches = [...s.slice(executeStart).matchAll(execPattern)];
  if (slashMatches.length !== 1 || execMatches.length !== 1) throw new Error(`Estrutura de /publicar inesperada (${slashMatches.length} builder, ${execMatches.length} handler). Nao alterei nada.`);
  const oldSlash = slashMatches[0][0];
  const oldExecute = execMatches[0][0];
  const slashReplacement = `      /* =====================================================\n         PUBLICAR — FORMULARIO CLASSICO\n      ===================================================== */\n\n      .addSubcommand(sub => sub\n        .setName("publicar")\n        .setDescription("Abre formulario com midia, legenda, local e marcacoes."))\n\n      `;
  const executeReplacement = `    /* =====================================================\n       PUBLICAR — FORMULARIO CLASSICO\n    ===================================================== */\n\n    if (sub === "publicar") {\n      return interaction.showModal(simplePublishModal());\n    }\n\n    `;
  s = s.replace(oldSlash, slashReplacement).replace(oldExecute, executeReplacement);

  if (!s.includes("if (interaction.customId === 'kurogram_quick_publish_v1')")) {
    s = replaceExactlyOnce(s, /(async handleModal\(\s*interaction\s*\)\s*\{)/g,
      `$1\n\n${handlerSnippet}`, 'receptor do formulario');
  }

  // Salvar a localizacao da publicacao, nao a do perfil.
  if (!/location\s*=\s*""\s*,\s*skipCooldown\s*=\s*false/.test(s)) {
    s = replaceExactlyOnce(s, /(extraMedia\s*=\s*\[\],\s*)(skipCooldown\s*=\s*false)/g, '$1location = "",\n    $2', 'parametro da localizacao');
  }
  if (!s.includes('kurogramNext.setPostLocation(guildId, postId, location)')) {
    s = replaceExactlyOnce(s, /(\btry\s*\{\s*)(kurogramNext\.setPostMedia\(guildId, postId, \[)/g,
      '$1if (typeof kurogramNext.setPostLocation === "function") {\n      kurogramNext.setPostLocation(guildId, postId, String(location || "").slice(0, 100));\n    }\n    $2', 'persistencia da localizacao');
  }

  // Renderizar o local nos cards da publicacao (Components V2).
  if (!s.includes('NEXORA_CLASSIC_LOCATION_CARD')) {
    const pattern = /(if \(post\.caption\) lines\.push\(truncate\(post\.caption, 1500\)\);)/g;
    s = replaceExactlyOnce(s, pattern,
      `$1\n  // NEXORA_CLASSIC_LOCATION_CARD\n  const postLocation = typeof kurogramNext.getPostLocation === 'function' ? String(kurogramNext.getPostLocation(guildId, post.id) || '') : '';\n  if (postLocation) lines.push('📍 **Local:** ' + postLocation.replace(/[@\\x60*<>]/g, ''));`,
      'linha da legenda no card');
  }
  // Anexar todas as imagens ao post; nao depender do link temporario do Discord.
  if (!s.includes('kurogram-photo-${postId}-${index + 2}')) {
    const extra = `\n    if (mediaType === "image" && extraMedia.length) {\n      for (const [index, item] of extraMedia.slice(0, 4).entries()) {\n        const imageBuffer = await downloadImage(item.url, item.size);\n        const extension = getImageExtension(item.name);\n        payload.files ||= [];\n        payload.files.push(new AttachmentBuilder(imageBuffer, {\n          name: \`kurogram-photo-\${postId}-\${index + 2}\${extension}\`\n        }));\n      }\n    }\n\n`;
    const start = s.indexOf('async function publishPost(');
    const end = s.indexOf('async function getImageForRepost(', start);
    if (start === -1 || end === -1) throw new Error('Nao foi possivel isolar publicacao para adicionar midias extras.');
    let sub = s.slice(start, end);
    const idx = sub.indexOf('    if (\n      mediaType ===\n      "video"');
    if (idx === -1) throw new Error('Nao encontrei o bloco de video para preservar o carrossel.');
    sub = sub.slice(0, idx) + extra + sub.slice(idx);
    s = s.slice(0, start) + sub + s.slice(end);
  }
  s = '/* NEXORA_RESTORE_CLASSIC_PUBLISH_2026 — restaura formulario de publicar */\n' + s;
  return {content: s, already: false};
}
try {
  if (!fs.existsSync(target)) throw new Error('Arquivo commands/kurogram.js nao encontrado. Execute na pasta do bot.');
  const original = fs.readFileSync(target, 'utf8');
  const result = patch(original);
  if (result.already || original === result.content) {
    console.log('Ja possui a restauracao do formulario antigo. Nenhuma mudanca necessaria.');
    process.exit(0);
  }
  console.log('Mudancas detectadas: /publicar abre diretamente formulario de midia, legenda, local e marcacoes.');
  console.log('Reels/carrossel podem ser enviados pelo formulario. Menu de posts e outros sistemas preservados.');
  if (!apply) {
    console.log('SIMULACAO OK. Para aplicar: node restaurar-publicacao-kurogram.js --apply');
    process.exit(0);
  }
  const backupName = `kurogram-backup-${Date.now()}.js.bak`;
  const backup = path.join(path.dirname(target), backupName);
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(target, result.content, 'utf8');
  console.log(`Aplicado. Backup: commands/${backupName}`);
  console.log('IMPORTANTE: atualize comandos do Discord via npm run deploy (mudou a opcao de anexo no /publicar).');
} catch (error) {
  console.error('PARADO:', error.message);
  process.exitCode = 1;
}
