const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const scanRoots = ["commands", "systems", "utils", "index.js"];

function collect(target) {
  const absolute = path.join(root, target);
  if (!fs.existsSync(absolute)) return [];
  const stat = fs.statSync(absolute);
  if (stat.isFile()) return absolute.endsWith(".js") ? [absolute] : [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap(entry => {
    if (entry.name === "node_modules") return [];
    return collect(path.relative(root, path.join(absolute, entry.name)));
  });
}

function literalKeys(source, functionName) {
  const pattern = new RegExp(`${functionName}\\s*\\(\\s*[^,]+,\\s*["']([^"']+)["']`, "g");
  return [...source.matchAll(pattern)].map(match => match[1]);
}

const usedChannels = new Set();
const usedRoles = new Set();
for (const file of scanRoots.flatMap(collect)) {
  const source = fs.readFileSync(file, "utf8");
  for (const key of literalKeys(source, "getChannelId")) usedChannels.add(key);
  for (const key of literalKeys(source, "getRoleId")) usedRoles.add(key);
}

const installer = fs.readFileSync(path.join(root, "utils", "server-installer.js"), "utf8");
const customizer = fs.readFileSync(path.join(root, "commands", "customizarbot.js"), "utf8");

function keysFromDefinitions(source, blockName) {
  const start = source.indexOf(`const ${blockName}`);
  if (start < 0) return new Set();
  const next = source.indexOf("const ", start + 6);
  const block = source.slice(start, next < 0 ? source.length : next);
  return new Set([...block.matchAll(/\{\s*key:\s*["']([^"']+)["']/g)].map(m => m[1]));
}

const installerChannels = new Set([
  ...keysFromDefinitions(installer, "CATEGORY_DEFINITIONS"),
  ...keysFromDefinitions(installer, "CHANNEL_DEFINITIONS")
]);

// Alguns recursos são aliases virtuais do canal único de logs. Eles continuam
// sendo chaves válidas para compatibilidade, mas não geram canais separados.
const unifiedLogBlockStart = installer.indexOf("const UNIFIED_LOG_CHANNEL_KEYS");
const unifiedLogBlockEnd = installer.indexOf("function applyUnifiedLogAliases", unifiedLogBlockStart);
if (unifiedLogBlockStart >= 0) {
  const block = installer.slice(unifiedLogBlockStart, unifiedLogBlockEnd >= 0 ? unifiedLogBlockEnd : installer.length);
  for (const match of block.matchAll(/["']([^"']+)["']/g)) installerChannels.add(match[1]);
}
const installerRoles = keysFromDefinitions(installer, "ROLE_DEFINITIONS");

const channelOptionsStart = customizer.indexOf("const CHANNEL_OPTIONS");
const channelOptionsEnd = customizer.indexOf("const CREATABLE_CHANNEL_KEYS", channelOptionsStart);
const channelOptionsBlock = customizer.slice(channelOptionsStart, channelOptionsEnd);
const customizerChannels = new Set([...channelOptionsBlock.matchAll(/\[\s*["']([^"']+)["']\s*,/g)].map(m => m[1]));

const roleOptionsStart = customizer.indexOf("const ROLE_OPTIONS");
const roleOptionsEnd = customizer.indexOf("const ROLE_MODULE_REQUIREMENTS", roleOptionsStart);
const roleOptionsBlock = customizer.slice(roleOptionsStart, roleOptionsEnd);
const customizerRoles = new Set([...roleOptionsBlock.matchAll(/\[\s*["']([^"']+)["']\s*,/g)].map(m => m[1]));

const missingInstallerChannels = [...usedChannels].filter(key => !installerChannels.has(key)).sort();
const missingInstallerRoles = [...usedRoles].filter(key => !installerRoles.has(key)).sort();
const missingCustomizerChannels = [...installerChannels].filter(key => !customizerChannels.has(key)).sort();
const missingCustomizerRoles = [...installerRoles].filter(key => !customizerRoles.has(key)).sort();

const failures = [];
if (missingInstallerChannels.length) failures.push(`Canais usados e ausentes no instalador: ${missingInstallerChannels.join(", ")}`);
if (missingInstallerRoles.length) failures.push(`Cargos usados e ausentes no instalador: ${missingInstallerRoles.join(", ")}`);
if (missingCustomizerChannels.length) failures.push(`Canais do instalador ausentes no /customizarbot: ${missingCustomizerChannels.join(", ")}`);
if (missingCustomizerRoles.length) failures.push(`Cargos do instalador ausentes no /customizarbot: ${missingCustomizerRoles.join(", ")}`);

if (failures.length) {
  console.error("❌ Validação do auto-setup falhou:\n");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log(`✅ Auto-setup consistente: ${installerRoles.size} cargos e ${installerChannels.size} canais/categorias cobertos.`);
