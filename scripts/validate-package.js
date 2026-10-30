const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const forbiddenDirs = new Set(["node_modules", ".git"]);
const forbiddenFiles = new Set([".env"]);
const problems = [];

function walk(dir, relative = "") {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = path.join(relative, entry.name);
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (forbiddenDirs.has(entry.name)) {
        problems.push(`${rel}/ não deve entrar no pacote comercial`);
        continue;
      }
      walk(full, rel);
      continue;
    }

    if (forbiddenFiles.has(entry.name)) {
      problems.push(`${rel} contém configuração/segredo local`);
    }

    if (/\.db(?:-wal|-shm)?$/i.test(entry.name)) {
      problems.push(`${rel} contém banco SQLite de ambiente`);
    }
  }
}

walk(root);

if (problems.length) {
  console.error("❌ Pacote ainda contém arquivos que não devem ser distribuídos:\n");
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}

console.log("✅ Pacote limpo: sem .env, .git, node_modules ou bancos SQLite locais.");
