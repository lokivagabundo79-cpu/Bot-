/**
 * Nexora Kurogram: layout do menu Mais opcoes nas publicacoes.
 * PATCH MINIMO: apenas buildPostActionRows(). Sem editar posts ou banco.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const target = path.join(process.cwd(), 'commands', 'kurogram.js');
const apply = process.argv.includes('--apply');
const stop = msg => { console.error('PARADO: ' + msg); process.exitCode = 1; };

const revised = "function buildPostActionRows(guildId, post) {\n  const { likes, dislikes, reposts } = postStats(guildId, post);\n  const comments = typeof db.kurogramCountComments === \"function\"\n    ? db.kurogramCountComments(guildId, post.id)\n    : 0;\n\n  // Reacoes em uma linha; publicar comentarios e abrir Mais opcoes na outra.\n  // Nao passa do limite de cinco botoes por linha do Discord.\n  const row1 = new ActionRowBuilder().addComponents(\n    new ButtonBuilder().setCustomId(`kurogram_like_${post.id}`).setLabel(String(likes)).setEmoji(\"💗\").setStyle(ButtonStyle.Secondary),\n    new ButtonBuilder().setCustomId(`kurogram_dislike_${post.id}`).setLabel(String(dislikes)).setEmoji(\"👎\").setStyle(ButtonStyle.Secondary),\n    new ButtonBuilder().setCustomId(`kurogram_repost_${post.id}`).setLabel(String(reposts)).setEmoji(\"🔁\").setStyle(ButtonStyle.Secondary)\n  );\n\n  const row2 = new ActionRowBuilder().addComponents(\n    new ButtonBuilder().setCustomId(`kurogram_comment_${post.id}`).setLabel(\"Comentar\").setEmoji(\"💬\").setStyle(ButtonStyle.Primary)\n  );\n\n  const commentsUrl = threadLink(guildId, post.thread_id);\n  if (commentsUrl) {\n    row2.addComponents(\n      new ButtonBuilder().setLabel(`Comentários (${comments})`).setEmoji(\"📖\").setStyle(ButtonStyle.Link).setURL(commentsUrl)\n    );\n  } else {\n    row2.addComponents(\n      new ButtonBuilder().setCustomId(`kurogram_comments_${post.id}`).setLabel(`Comentários (${comments})`).setEmoji(\"📖\").setStyle(ButtonStyle.Secondary)\n    );\n  }\n\n  // Mesmo texto do botao do rascunho; mostra as acoes em menu privado.\n  row2.addComponents(\n    new ButtonBuilder().setCustomId(`kurogram_post_more_${post.id}`).setLabel(\"••• Mais opções\").setStyle(ButtonStyle.Secondary)\n  );\n\n  return [row1, row2];\n}\n\n";
// o placeholder acima sera substituido pela string crua armazenada como JSON literal.
if (!fs.existsSync(target)) {
  stop('Nao encontrei commands/kurogram.js. Entre na pasta Nexora-Bot-Atual.');
} else {
  const source = fs.readFileSync(target, 'utf8');
  const begin = source.indexOf('function buildPostActionRows(');
  const end = source.indexOf('/** Menu privado:', begin);
  if (begin < 0 || end < 0 || source.indexOf('function buildPostActionRows(', begin + 1) >= 0) {
    stop('Formato do Kurogram desconhecido. Nenhum arquivo modificado.');
  } else if (!source.includes('kurogram_post_more_') || !source.includes('function buildPostMoreMenu(')) {
    stop('Menu privado nao encontrado. Instale primeiro a correcao dos tres pontos.');
  } else {
    const existing = source.slice(begin, end);
    if (existing.trim() === revised.trim()) {
      console.log('OK: layout de Mais opcoes ja instalado.');
    } else if (!existing.includes('const row1') || !existing.includes('const row2') || !existing.includes('kurogram_like_') || !existing.includes('kurogram_comment_') || !existing.includes('kurogram_post_more_') || !existing.includes('return [row1, row2]')) {
      stop('A estrutura atual e diferente; nenhuma alteracao foi feita.');
    } else {
      const replacement = source.slice(0, begin) + revised + source.slice(end);
      const backup = target + '.bak-layout-mais-opcoes-' + new Date().toISOString().replace(/[:.]/g, '-');
      const temp = path.join(path.dirname(target), '.kurogram-layout-' + process.pid + '.js');
      try {
        fs.writeFileSync(temp, replacement, {flag:'wx'});
        execFileSync(process.execPath, ['--check', temp], {stdio:'pipe'});
        if (!apply) {
          console.log('OK: arquivo compatível; alteracao disponivel:');
          console.log('  Reacoes: 💗 / 👎 / 🔁');
          console.log('  Acoes: Comentar / Comentários / ••• Mais opções');
          console.log('Para instalar: node corrigir-layout-mais-opcoes.js --apply');
        } else {
          fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
          try {
            fs.writeFileSync(target, replacement, 'utf8');
          } catch(err) {
            fs.copyFileSync(backup, target);
            throw err;
          }
          console.log('OK: Layout corrigido. Backup: ' + backup);
          console.log('Execute: node --check commands/kurogram.js');
        }
      } catch (err) {
        stop('Nao foi possivel aplicar com seguranca: ' + err.message);
      } finally {
        try { fs.unlinkSync(temp); } catch {}
      }
    }
  }
}
