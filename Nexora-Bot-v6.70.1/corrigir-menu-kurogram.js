'use strict';
// Patch seguro e idempotente para recuperar o menu '•••' no Kurogram.
// Rode na raiz do projeto: node corrigir-menu-kurogram.js [--apply]
const fs = require('node:fs');
const path = require('node:path');
const file = path.resolve(process.cwd(), 'commands/kurogram.js');
const apply = process.argv.includes('--apply');
if (!fs.existsSync(file)) {
  console.error('ERRO: commands/kurogram.js não encontrado. Execute na raiz do bot.');
  process.exit(1);
}
const initial = fs.readFileSync(file, 'utf8');
let next = initial;
let changes = [];
function fail(reason) { console.error(`PARADO: ${reason}\nNenhum arquivo foi alterado.`); process.exit(1); }

// O conteúdo principal deve preservar o menu compacto e o handler.
const functionStart = next.indexOf('function buildPostActionRows(');
const functionEnd = next.indexOf('/* =========================================================\n   REFERÊNCIA DA MÍDIA NO CARD', functionStart);
if (functionStart === -1 || functionEnd === -1) fail('A função dos botões mudou. Precisa de análise manual para não perder funções.');
let section = next.slice(functionStart, functionEnd);
if (!section.includes('kurogram_more_')) {
  const oldRowPattern = /const row2\s*=\s*buildPostMoreOptionsRow\(\s*guildId,\s*post\s*\)\s*;/;
  if (oldRowPattern.test(section)) {
    section = section.replace(oldRowPattern, `const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(\`kurogram_more_\${post.id}\`).setLabel('•••').setStyle(ButtonStyle.Secondary)
  );`);
    changes.push('Menu de opções compacto nas novas publicações');
  } else fail('Formato de botões desconhecido; não é seguro substituir automaticamente.');
  next = next.slice(0, functionStart) + section + next.slice(functionEnd);
}
if (!next.includes('interaction.customId.startsWith("kurogram_more_")') && !next.includes("interaction.customId.startsWith('kurogram_more_')")) {
  fail('Handler do menu \'•••\' não encontrado. Não é seguro criar botão sem resposta.');
}

// Ferramenta restrita a Staff para atualizar publicações antigas, sem tocar na mídia ou no banco.
if (!next.includes('.setName("reparar-post")')) {
  const marker = '      /* =====================================================\n         RANKING FAMOSOS';
  const pos = next.indexOf(marker);
  if (pos === -1) fail('Não encontrei o ponto seguro para registrar o subcomando.');
  const command = `      /* RESTAURAR MENU COMPACTO EM PUBLICAÇÃO ANTIGA */
      .addSubcommand(sub => sub
        .setName("reparar-post")
        .setDescription("Staff: restaura os botões e o menu de uma publicação antiga.")
        .addIntegerOption(option => option
          .setName("id")
          .setDescription("Número da publicação, ex.: 2512")
          .setMinValue(1)
          .setRequired(true)))

`;
  next = next.slice(0, pos) + command + next.slice(pos);
  changes.push('Subcomando administrativo reparar-post');
}
if (!next.includes('if (sub === "reparar-post")')) {
  const pattern = /(const sub\s*=\s*interaction\.options\s*\.getSubcommand\(\s*\)\s*;)/;
  if (!pattern.test(next)) fail('Não encontrei o início do executor do comando Kurogram.');
  const handler = `

    // Ação limitada à Staff. Reutiliza a rotina de refresh existente.
    if (sub === "reparar-post") {
      if (!interaction.guildId || !canManageSocial(interaction.member, interaction.guildId)) {
        return interaction.reply({
          content: "❌ Apenas a Staff autorizada pode reparar publicações.",
          flags: MessageFlags.Ephemeral
        });
      }
      const postId = interaction.options.getInteger("id", true);
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const success = await refreshPostById(interaction.client, interaction.guildId, postId);
        return interaction.editReply({
          content: success
            ? \`✅ Publicação #\${postId} atualizada! O botão ••• deve voltar a aparecer.\`
            : \`❌ Não encontrei a mensagem da publicação #\${postId} neste servidor.\`
        });
      } catch (error) {
        console.error(\`[Kurogram] Falha ao reparar a publicação #\${postId}:\`, error);
        return interaction.editReply({ content: "❌ Não foi possível atualizar a publicação. Verifique os logs do Railway." });
      }
    }
`;
  next = next.replace(pattern, '$1' + handler);
  changes.push('Rotina de restauração do post existente (sem duplicar)');
}
if (changes.length === 0) {
  console.log('✅ O menu ••• e o comando de reparo já estão instalados nesta pasta.');
  process.exit(0);
}
console.log('Alterações propostas: ' + changes.join('; '));
if (!apply) {
  console.log('Verificação concluída. Para aplicar: node corrigir-menu-kurogram.js --apply');
  process.exit(0);
}
const cp = require('node:child_process');
// Antes de gravar, valide a sintaxe em arquivo temporário no MESMO diretório.
const temp = path.join(path.dirname(file), `.kurogram-menu-check-${process.pid}.js`);
try {
  fs.writeFileSync(temp, next, 'utf8');
  cp.execFileSync(process.execPath, ['--check', temp], { stdio: 'pipe' });
} catch (error) {
  fail('Nova sintaxe não passou na verificação: ' + String(error.stderr || error.message).slice(0, 1200));
} finally { try { fs.unlinkSync(temp); } catch {} }
const backup = `${file}.backup-menu-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
fs.copyFileSync(file, backup);
fs.writeFileSync(file, next, 'utf8');
console.log('✅ Correção aplicada. Backup: ' + path.basename(backup));
console.log('Próximos passos: npm run validate:kurogram (se existir); git diff -- commands/kurogram.js; git add commands/kurogram.js; git commit; git push.');
