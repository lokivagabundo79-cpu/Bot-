require("dotenv").config({ quiet: true });

const fs = require("node:fs");
const path = require("node:path");
const {
  Collection,
  REST,
  Routes
} = require("discord.js");

const {
  getNexoraDefaultCommandName,
  syncGuildCommands
} = require("./utils/guild-customization");
const { isSlashVisible } = require("./config/command-surface");

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

if (!TOKEN) {
  console.error('❌ TOKEN ausente neste terminal. As Variables do Railway não são carregadas automaticamente no CMD local.');
  console.error('ℹ️ AUTO_SYNC_COMMANDS=true registra comandos ao reiniciar o bot no Railway.');
  console.error('ℹ️ Para deploy manual: configure TOKEN e CLIENT_ID em .env LOCAL, não versionado (ou use Railway CLI com ambiente vinculado).');
  console.error('🔒 Não cole credenciais no chat e não envie .env ao GitHub.');
  process.exit(1);
}

if (!CLIENT_ID) {
  console.error("❌ CLIENT_ID não encontrado no .env");
  process.exit(1);
}

const commandsCollection = new Collection();
const commandsPath = path.join(__dirname, "commands");
const commandFiles = fs
  .readdirSync(commandsPath)
  .filter(file => file.endsWith(".js"));

for (const file of commandFiles) {
  const filePath = path.join(commandsPath, file);
  delete require.cache[require.resolve(filePath)];

  const command = require(filePath);
  if (command.data && command.execute) {
    commandsCollection.set(command.data.name, command);
    console.log(`✅ Comando encontrado: /${command.data.name}`);
  } else {
    console.log(`⚠️ Arquivo ignorado: ${file}`);
  }
}

const rest = new REST({ version: "10" }).setToken(TOKEN);
const requestedMode = String(process.env.COMMAND_REGISTRATION_MODE || "guild").trim().toLowerCase();
const allowGlobal = String(process.env.NEXORA_ALLOW_GLOBAL_COMMANDS || "false").trim().toLowerCase() === "true";
const mode = requestedMode === "global" && allowGlobal ? "global" : "guild";
if (requestedMode === "global" && mode !== "global") {
  console.warn("⚠️ Modo global ignorado: personalização de comandos por servidor exige registro por guild.");
}

function targetGuildIds() {
  return [
    process.env.GUILD_ID,
    ...(String(process.env.GUILD_IDS || "")
      .split(",")
      .map(value => value.trim())
      .filter(Boolean))
  ]
    .map(value => String(value || "").trim())
    .filter(Boolean)
    .filter((value, index, list) => list.indexOf(value) === index);
}

(async () => {
  try {
    console.log("==============================");
    console.log(`      DEPLOY ${mode.toUpperCase()}`);
    console.log("==============================");
    console.log(`CLIENT_ID: ${CLIENT_ID}`);

    if (mode === "global") {
      const payloads = [...commandsCollection.entries()]
        .filter(([name, command]) => isSlashVisible(name) && command?.data?.toJSON)
        .map(([name, command]) => {
          const json = command.data.toJSON();
          json.name = getNexoraDefaultCommandName(name);
          return json;
        });

      const data = await rest.put(
        Routes.applicationCommands(CLIENT_ID),
        { body: payloads }
      );

      console.log(`✅ ${data.length} comandos globais registrados.`);
      console.log("⚠️ Nomes personalizados por servidor exigem COMMAND_REGISTRATION_MODE=guild.");
      return;
    }

    const guildIds = targetGuildIds();
    if (!guildIds.length) {
      console.error("❌ COMMAND_REGISTRATION_MODE=guild exige GUILD_ID (ou GUILD_IDS) para npm run deploy.");
      console.error("ℹ️ No Railway, você também pode deixar AUTO_SYNC_COMMANDS=true e apenas iniciar o bot; ele sincroniza todas as guilds automaticamente.");
      process.exitCode = 1;
      return;
    }

    const clearGlobals = String(process.env.CLEAR_GLOBAL_COMMANDS_ON_GUILD_SYNC || "true")
      .trim()
      .toLowerCase() !== "false";

    // Sincronização incremental: comandos existentes são editados por PATCH
    // no próprio ID. Só comandos realmente ausentes consomem a cota diária de
    // creates do Discord. Isso torna `npm run deploy` seguro para uso repetido.
    for (const guildId of guildIds) {
      const fakeGuild = {
        id: guildId,
        client: {
          application: { id: CLIENT_ID },
          user: { id: CLIENT_ID },
          token: TOKEN
        }
      };
      const data = await syncGuildCommands(fakeGuild, commandsCollection);
      const meta = data?._syncMeta || {};
      console.log(
        `✅ Guild ${guildId}: ${data.length} comandos conferidos ` +
        `(${Number(meta.renamed || 0)} renomeados, ${Number(meta.edited || 0)} editados, ` +
        `${Number(meta.created || 0)} novos, ${Number(meta.deleted || 0)} removidos).`
      );
    }

    if (clearGlobals && process.env.NEXORA_PHONE_ACTIVITY_ENABLED !== "true") {
      await rest.put(
        Routes.applicationCommands(CLIENT_ID),
        { body: [] }
      );
      console.log("✅ Comandos globais antigos removidos após deploy seguro das guilds.");
    }
  } catch (error) {
    console.error("\n❌ Erro ao registrar comandos:");
    console.error(error);
    process.exitCode = 1;
  }
})();
