const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const warnings = [];
const errors = [];

function loadLocalEnv() {
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const index = trimmed.indexOf("=");
    if (index <= 0) continue;

    const key = trimmed.slice(0, index).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (Object.prototype.hasOwnProperty.call(process.env, key)) continue;

    let value = trimmed.slice(index + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
       (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    process.env[key] = value;
  }
}

loadLocalEnv();

console.log("\n╔══════════════════════════════════════╗");
console.log("║        NEXORA • DIAGNÓSTICO          ║");
console.log("╚══════════════════════════════════════╝\n");

for (const key of ["TOKEN", "CLIENT_ID"]) {
  if (!process.env[key]) {
    errors.push(`Variável obrigatória ausente: ${key}`);
  }
}

if (!process.env.DATABASE_PATH) {
  console.log("ℹ️ DATABASE_PATH não definido; usando data/pontos.db.");
}

const commandsDir = path.join(root, "commands");
const commandFiles = fs
  .readdirSync(commandsDir)
  .filter(name => name.endsWith(".js"));

let syntaxFailures = 0;
for (const file of commandFiles) {
  const result = spawnSync(
    process.execPath,
    ["--check", path.join(commandsDir, file)],
    { encoding: "utf8" }
  );

  if (result.status !== 0) {
    syntaxFailures += 1;
    errors.push(`${file}: erro de sintaxe.`);
  }
}

if (!syntaxFailures) {
  console.log(`✅ Sintaxe dos comandos: ${commandFiles.length}/${commandFiles.length}`);
}

const setupValidation = spawnSync(
  process.execPath,
  [path.join(root, "scripts", "validate-setup.js")],
  { encoding: "utf8" }
);

if (setupValidation.status === 0) {
  const line = String(setupValidation.stdout || "").trim();
  if (line) console.log(line);
} else {
  errors.push(
    `Auto-setup: ${String(setupValidation.stderr || setupValidation.stdout || "falha desconhecida").trim()}`
  );
}

let discordReady = false;
let Database = null;

try {
  require.resolve("discord.js", { paths: [root] });
  discordReady = true;
} catch {
  warnings.push("discord.js ainda não está instalado. Rode `npm ci` antes de iniciar o bot.");
}

try {
  Database = require("better-sqlite3");
  const probe = new Database(":memory:");
  probe.close();
} catch (error) {
  const message = String(error?.message || error);
  Database = null;

  if (/Cannot find module|MODULE_NOT_FOUND/i.test(message)) {
    warnings.push("better-sqlite3 ainda não está instalado. Rode `npm ci` antes de iniciar o bot.");
  } else if (/invalid ELF header|wrong ELF class|not a valid Win32 application/i.test(message)) {
    warnings.push(
      "better-sqlite3 foi compilado para outro sistema operacional. Apague `node_modules` e rode `npm ci` no ambiente atual."
    );
  } else {
    errors.push(`better-sqlite3 não carregou: ${message}`);
  }
}

if (Database && discordReady) {
  const commandNames = new Map();
  let validCommands = 0;

  for (const file of commandFiles) {
    try {
      const mod = require(path.join(commandsDir, file));
      if (!mod?.data?.toJSON || typeof mod.execute !== "function") {
        warnings.push(`${file}: não possui data/execute válido.`);
        continue;
      }

      const json = mod.data.toJSON();
      validCommands += 1;

      if (commandNames.has(json.name)) {
        errors.push(
          `Comando duplicado /${json.name}: ${commandNames.get(json.name)} e ${file}`
        );
      } else {
        commandNames.set(json.name, file);
      }
    } catch (error) {
      errors.push(`${file}: falhou ao carregar (${error.message})`);
    }
  }

  console.log(`✅ Comandos carregáveis: ${validCommands}`);

  try {
    const dbPath = process.env.DATABASE_PATH
      ? path.resolve(process.env.DATABASE_PATH)
      : path.join(root, "data", "pontos.db");

    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const database = new Database(dbPath);
    const quick = database.pragma("quick_check", { simple: true });
    const journal = database.pragma("journal_mode", { simple: true });
    database.close();

    if (String(quick).toLowerCase() !== "ok") {
      errors.push(`SQLite quick_check retornou: ${quick}`);
    } else {
      console.log(`✅ Banco SQLite íntegro • journal=${journal}`);
    }
  } catch (error) {
    errors.push(`Banco SQLite: ${error.message}`);
  }
} else {
  console.log("ℹ️ Carga completa de comandos/SQLite será testada depois de `npm ci`.");
}

const major = Number(process.versions.node.split(".")[0]);
if (major < 20) {
  warnings.push(`Node ${process.version}: recomendado Node 20 ou superior.`);
} else {
  console.log(`✅ Node ${process.version}`);
}

if (warnings.length) {
  console.log("\n⚠️ Avisos:");
  for (const warning of warnings) console.log(`  • ${warning}`);
}

if (errors.length) {
  console.log("\n❌ Problemas:");
  for (const error of errors) console.log(`  • ${error}`);
  process.exitCode = 1;
} else {
  console.log("\n🚀 Diagnóstico concluído sem erros críticos.");
}
