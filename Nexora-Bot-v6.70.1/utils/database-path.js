const fs = require("node:fs");
const path = require("node:path");

/**
 * Retorna um único caminho de banco para todo o bot.
 *
 * Em produção, defina DATABASE_PATH para o arquivo do volume persistente
 * (ex.: /data/pontos.db no Railway). Sem essa variável o bot usa
 * <raiz>/data/pontos.db, independentemente do diretório de execução.
 */
function resolveDatabasePath() {
  const configured = String(process.env.DATABASE_PATH || "").trim();
  const dbPath = configured
    ? path.resolve(configured)
    : path.join(__dirname, "..", "data", "pontos.db");

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  return dbPath;
}

module.exports = { resolveDatabasePath };
