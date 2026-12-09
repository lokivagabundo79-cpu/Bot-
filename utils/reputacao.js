const db = require("../database");

// Barra visual de 10 blocos
function barra(valor, max = 100) {
  const atual = Math.max(0, Math.min(Number(valor) || 0, max));
  const preenchidos = Math.round((atual / max) * 10);
  const vazios = 10 - preenchidos;

  return "▰".repeat(preenchidos) + "▱".repeat(vazios);
}

// Busca os pontos reais do aluno
function getReputacaoEscolar(guildId, userId) {
  const usuario = db
    .prepare(`
      SELECT points
      FROM users
      WHERE guild_id = ? AND user_id = ?
    `)
    .get(guildId, userId);

  return usuario?.points ?? 0;
}

// Retorna o bloco pronto para colocar na ficha
function reputacaoEscolar(guildId, userId) {
  const pontos = getReputacaoEscolar(guildId, userId);

  return [
    `⭐ **REPUTAÇÃO**`,
    ``,
    `🏫 **Escolar • ${pontos}/100**`,
    `\`${barra(pontos)}\``
  ].join("\n");
}

module.exports = {
  barra,
  getReputacaoEscolar,
  reputacaoEscolar
};