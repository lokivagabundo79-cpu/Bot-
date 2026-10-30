const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const roots = [
  "index.js",
  "database.js",
  "deploy-commands.js",
  "commands",
  "systems",
  "utils",
  "scripts"
];

function collect(target) {
  const absolute = path.join(root, target);
  if (!fs.existsSync(absolute)) return [];

  const stat = fs.statSync(absolute);
  if (stat.isFile()) {
    return absolute.endsWith(".js") ? [absolute] : [];
  }

  const files = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const child = path.join(absolute, entry.name);
    if (entry.isDirectory()) {
      files.push(...collect(path.relative(root, child)));
    } else if (entry.isFile() && child.endsWith(".js")) {
      files.push(child);
    }
  }
  return files;
}

const files = roots.flatMap(collect);
let failed = 0;

for (const file of files) {
  const result = spawnSync(
    process.execPath,
    ["--check", file],
    { encoding: "utf8" }
  );

  if (result.status !== 0) {
    failed += 1;
    console.error(`❌ ${path.relative(root, file)}`);
    console.error((result.stderr || result.stdout || "Erro desconhecido").trim());
  }
}

if (failed > 0) {
  console.error(`\n❌ ${failed} arquivo(s) de produção com erro de sintaxe.`);
  process.exit(1);
}

console.log(`✅ ${files.length} arquivos de produção passaram no check de sintaxe.`);
