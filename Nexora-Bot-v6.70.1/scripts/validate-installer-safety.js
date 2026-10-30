const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const installer = fs.readFileSync(path.join(root, "utils", "server-installer.js"), "utf8");
const customization = fs.readFileSync(path.join(root, "utils", "guild-customization.js"), "utf8");
const central = fs.readFileSync(path.join(root, "commands", "central.js"), "utf8");

const failures = [];
const forbiddenCoreKeys = [
  "characters", "whitelist_forum", "whitelist_panel", "nursing_forum",
  "missions_board", "missions_review", "social", "social_extra", "microblog",
  "microblog_extra", "ticket_panel", "ticket_logs", "rp_stage", "special_source",
  "special_log", "category_information", "category_systems", "category_social",
  "category_staff", "ticket_category", "clubs_category", "police_category"
];

for (const key of forbiddenCoreKeys) {
  const pattern = new RegExp(`key:\\s*["']${key}["'][^\\n}]*core:\\s*true`);
  if (pattern.test(installer)) failures.push(`Recurso de módulo marcado como core: ${key}`);
}

if (!/function\s+installServer[\s\S]*scope:\s*["']core["']/.test(installer)) {
  failures.push("installServer não está limitado ao escopo core");
}
if (!/function\s+repairServer[\s\S]*scope:\s*["']enabled["']/.test(installer)) {
  failures.push("repairServer não está limitado a core + módulos ativados");
}
if (!/cfg\.moduleOptIn\?\.\[key\]\s*===\s*true/.test(installer)) {
  failures.push("reparo não exige ativação explícita (moduleOptIn)");
}
if (!/rollbackInstallation/.test(installer) || !/rollback_confirm/.test(central)) {
  failures.push("fluxo seguro de reversão não está disponível na /central");
}
if (!/moduleOptIn:\s*\{\}/.test(customization)) {
  failures.push("DEFAULT_CONFIG não possui moduleOptIn");
}

if (failures.length) {
  console.error("❌ Segurança do instalador falhou:\n");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log("✅ Instalador seguro: núcleo isolado, módulos opt-in e reversão rastreada.");
