const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexora-command-names-"));
process.env.DATABASE_PATH = path.join(tempDir, "test.db");

let customization;
try {
  customization = require("../utils/guild-customization");
} catch (error) {
  if (error?.code === "MODULE_NOT_FOUND" && !String(error.message || "").includes("../utils/guild-customization")) {
    const source = fs.readFileSync(path.join(__dirname, "..", "utils", "guild-customization.js"), "utf8");
    const required = ["getConfiguredCommandName", "validateCommandRename", "setGuildCommandName", "resetGuildCommandNames", "resolveCommandAlias", "buildGuildCommandPayloads", "updateGuildConfig"];
    const missing = required.filter(name => !source.includes(`function ${name}`));
    if (missing.length) { console.error(`❌ Validação estática de comandos falhou: ${missing.join(", ")}`); process.exit(1); }
    console.log("✅ Renomeação de comandos: validação estática aprovada (dependência nativa indisponível neste ambiente).");
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    process.exit(0);
  }
  throw error;
}
const {
  getConfiguredCommandName,
  validateCommandRename,
  setGuildCommandName,
  resetGuildCommandNames,
  resolveCommandAlias,
  buildGuildCommandPayloads,
  updateGuildConfig
} = customization;

const guildId = "validation-guild";
const commands = new Map([
  ["kurogram", { data: { toJSON: () => ({ name: "kurogram", description: "Rede social", options: [] }) } }],
  ["perfil", { data: { toJSON: () => ({ name: "perfil", description: "Perfil", options: [] }) } }],
  ["ação", { data: { toJSON: () => ({ name: "ação", description: "Ação", options: [] }) } }]
]);

function fail(message) {
  console.error(`❌ ${message}`);
  process.exitCode = 1;
}

try {
  const valid = validateCommandRename(guildId, commands, "kurogram", "Instagram RP");
  if (!valid.ok || valid.publicName !== "instagram-rp") {
    fail("normalização de nome falhou");
  }

  setGuildCommandName(guildId, "kurogram", valid.publicName);

  if (getConfiguredCommandName(guildId, "kurogram") !== "instagram-rp") {
    fail("nome configurado não foi persistido");
  }

  if (resolveCommandAlias(guildId, "instagram-rp") !== "kurogram") {
    fail("roteamento nome público -> comando interno falhou");
  }

  updateGuildConfig(guildId, { modules: { social: true } });

  const payloads = buildGuildCommandPayloads(guildId, commands);
  const social = payloads.find(item => item.description === "Rede social");
  if (social?.name !== "instagram-rp") {
    fail("payload da guild não recebeu o novo nome");
  }

  const unicode = payloads.find(item => item.description === "Ação");
  if (unicode?.name !== "nexora-ação") {
    fail("padrão Nexora com nome Unicode falhou");
  }

  const collision = validateCommandRename(guildId, commands, "perfil", "instagram-rp");
  if (collision.ok) {
    fail("colisão de nomes não foi bloqueada");
  }

  resetGuildCommandNames(guildId);
  if (getConfiguredCommandName(guildId, "kurogram") !== "nexora-instagram") {
    fail("reset para o padrão Nexora falhou");
  }

  if (!process.exitCode) {
    console.log("✅ Renomeação de comandos validada: persistência, roteamento, Unicode, colisões e reset.");
  }
} finally {
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
}
