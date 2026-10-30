const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const includeDirs = ["commands", "systems", "utils", "config"];
const includeFiles = ["index.js", "database.js", "deploy-commands.js", ".env.example", "SITE-INTEGRACAO.md", "CHANGELOG-V6.7.0.md"];

function walk(p) {
  const stat = fs.statSync(p);
  if (stat.isFile()) return /\.(?:js|md|txt)$/i.test(p) || p.endsWith('.env.example') ? [p] : [];
  return fs.readdirSync(p, { withFileTypes: true }).flatMap(entry => {
    const child = path.join(p, entry.name);
    return entry.isDirectory() ? walk(child) : (/\.(?:js|md|txt)$/i.test(child) || child.endsWith('.env.example') ? [child] : []);
  });
}

const files = [
  ...includeFiles.map(name => path.join(root, name)).filter(fs.existsSync),
  ...includeDirs.flatMap(name => {
    const target = path.join(root, name);
    return fs.existsSync(target) ? walk(target) : [];
  })
];

let tables = 0;
const tablesWithoutGuild = [];
const snowflakes = [];
const suspiciousSecrets = [];
const globalTables = new Set(['nexora_web_sessions','nexora_purchase_requests','nexora_admin_users','nexora_releases']);

for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const relative = path.relative(root, file);

  for (const match of text.matchAll(/CREATE TABLE IF NOT EXISTS\s+([A-Za-z0-9_]+)\s*\((.*?)\);/gs)) {
    tables += 1;
    if (!/\bguild_id\b/.test(match[2]) && !globalTables.has(match[1])) tablesWithoutGuild.push(`${match[1]} (${relative})`);
  }

  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const ids = [...line.matchAll(/["'`]([0-9]{16,20})["'`]/g)].map(m => m[1]);
    for (const id of ids) {
      if (["123456789012345678"].includes(id)) continue;
      snowflakes.push({ file: relative, line: index + 1, id });
    }

    if (/\b(token|password|secret|api[_-]?key)\b\s*[:=]\s*["'][^"']{12,}["']/i.test(line) && !/process\.env|SEU_|example/i.test(line)) {
      suspiciousSecrets.push(`${relative}:${index + 1}`);
    }
  });
}

console.log("\nNEXORA • COMMERCIAL AUDIT");
console.log("=".repeat(44));
console.log(`Arquivos analisados: ${files.length}`);
console.log(`Tabelas SQL analisadas: ${tables}`);
console.log(`Tabelas sem guild_id: ${tablesWithoutGuild.length}`);
console.log(`IDs Discord legados hardcoded: ${snowflakes.length}`);
console.log(`Possíveis segredos hardcoded: ${suspiciousSecrets.length}`);

if (tablesWithoutGuild.length) {
  console.log("\nTabelas que exigem correção:");
  for (const item of tablesWithoutGuild) console.log(` - ${item}`);
}

if (snowflakes.length) {
  console.log("\nCompatibilidade legada ainda presente (migrar para /customizarobot ou env):");
  for (const item of snowflakes.slice(0, 80)) console.log(` - ${item.file}:${item.line} -> ${item.id}`);
  if (snowflakes.length > 80) console.log(` - ... e mais ${snowflakes.length - 80}`);
}

if (suspiciousSecrets.length) {
  console.log("\nPossíveis segredos no código:");
  for (const item of suspiciousSecrets) console.log(` - ${item}`);
}


const siteCandidates = [
  process.env.NEXORA_SITE_ROOT,
  path.resolve(root, '../site'),
  ...fs.readdirSync(path.resolve(root, '..'), { withFileTypes:true }).filter(entry => entry.isDirectory() && entry.name.startsWith('Nexora-Site-')).map(entry => path.resolve(root, '..', entry.name))
].filter(Boolean);
const siteRoot = siteCandidates.find(candidate => fs.existsSync(path.join(candidate, 'dashboard.html'))) || null;
if (siteRoot) {
  const dashboard = fs.readFileSync(path.join(siteRoot, 'assets', 'dashboard.js'), 'utf8');
  const html = fs.readFileSync(path.join(siteRoot, 'dashboard.html'), 'utf8');
  console.log(`Frontend auditado: ${path.basename(siteRoot)} (${dashboard.split(/\r?\n/).length} linhas JS; ${html.length} bytes HTML)`);
} else {
  console.log('Frontend auditado: não localizado ao lado do bot (defina NEXORA_SITE_ROOT para auditoria isolada).');
}

if (tablesWithoutGuild.length || snowflakes.length || suspiciousSecrets.length) process.exitCode = 1;
