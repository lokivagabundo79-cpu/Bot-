require("dotenv").config({ quiet: true });

const fs = require("node:fs");
const path = require("node:path");
const PRODUCT = require("./config/product");

const {
  Client,
  Collection,
  GatewayIntentBits,
  Events,
  EmbedBuilder,
  MessageFlags,
  Partials,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

require("./database");
require("./systems/teams/database");

const characterSheets = require("./systems/characters/service");
const schoolProgression = require("./systems/school-progression");
const policeService = require("./systems/police/service");
const autoMissionBoard = require("./systems/missions/auto-board");
const securityService = require("./systems/security/service");
const securityMonitoring = require("./systems/security/monitoring");
const communityService = require("./systems/community/service");
const automationService = require("./systems/automations/service");
const activityService = require("./systems/activity/service");
const wrappedService = require("./systems/wrapped/service");
const organizationDiscord = require("./systems/organizations/discord-service");
const vipRuntime = require("./systems/vip/service");
const { registerNexoraHubEvents } = require("./systems/nexora-hub/events");
const { initializeForumThread } = require("./systems/nexora-hub/service");
const supportDb = require("./systems/nexora-hub/database");
const { installServer } = require("./utils/server-installer");
const { startWebServer } = require("./systems/web/server");
const { getRuntimeLicenseStatus } = require("./utils/license-service");

const {
  installInteractionBranding,
  wrapChannelSend,
  wrapGuildChannels,
  patchGuildChannelFetch,
  patchMessageEdit,
  getCommandModule,
  isModuleEnabled,
  getGuildConfig,
  getChannelId,
  resolveCommandAlias,
  getGuildCommandNameMap,
  syncGuildCommandAliases,
  brandText
} = require("./utils/guild-customization");

const {
  logError,
  replyWithError,
  installProcessErrorHandlers
} = require("./utils/error-handler");
const { recordInteraction: recordStaffAudit } = require("./utils/staff-audit");
const { runWithModuleContext } = require("./utils/module-context");

installProcessErrorHandlers();

/*
==========================================================
                       CONFIGURAÇÃO
==========================================================
*/

if (!process.env.TOKEN) {

  console.error(
    "❌ TOKEN não configurado no .env"
  );

  process.exit(1);
}


/*
==========================================================
                 LOG ESPECIAL DE CANAL
==========================================================
*/

const SPECIAL_SOURCE_CHANNEL_ID =
  process.env.SPECIAL_SOURCE_CHANNEL_ID || null;

const SPECIAL_LOG_CHANNEL_ID =
  process.env.SPECIAL_LOG_CHANNEL_ID || null;

function commandRegistrationMode() {
  const requested = String(process.env.COMMAND_REGISTRATION_MODE || "guild")
    .trim()
    .toLowerCase();
  const allowGlobal = String(process.env.NEXORA_ALLOW_GLOBAL_COMMANDS || "false")
    .trim()
    .toLowerCase() === "true";

  // O Nexora é white-label por servidor. Comandos globais não conseguem ter
  // nomes diferentes em cada guild e acabam reaparecendo como /nexora-* por
  // cima das personalizações da dashboard. Por segurança, guild é obrigatório
  // salvo quando o operador habilita explicitamente o modo legado global.
  return requested === "global" && allowGlobal ? "global" : "guild";
}

function autoSyncCommandsEnabled() {
  return String(process.env.AUTO_SYNC_COMMANDS || "true")
    .trim()
    .toLowerCase() !== "false";
}

function canonicalCommandName(interaction) {
  const raw = String(interaction?.commandName || "").toLowerCase();
  if (!raw) return raw;

  // 1) Nome técnico já carregado no processo.
  if (client?.commands?.has?.(raw)) return raw;

  // 2) Alias configurado / alias Nexora conhecido (inclui aliases antigos
  // mantidos para tolerar propagação e sincronizações parciais do Discord).
  const alias = resolveCommandAlias(interaction?.guildId, raw);
  if (alias && client?.commands?.has?.(alias)) return alias;

  // 3) Defesa extra: calcula o mapa público atual a partir da MESMA coleção
  // de comandos que o bot realmente carregou. Isso evita que uma pequena
  // divergência entre cache/configuração e o Discord derrube a execução.
  try {
    const nameMap = getGuildCommandNameMap(interaction?.guildId, client?.commands);
    for (const [base, publicName] of Object.entries(nameMap || {})) {
      if (String(publicName || "").toLowerCase() === raw && client.commands.has(base)) {
        return base;
      }
    }
  } catch (error) {
    console.warn(`⚠️ Falha ao resolver alias do comando /${raw}:`, error?.message || error);
  }

  return raw;
}


/*
==========================================================
                        CLIENT
==========================================================
*/

const client =
  new Client({

    intents: [

      GatewayIntentBits.Guilds,

      GatewayIntentBits.GuildMembers,

      GatewayIntentBits.GuildModeration,

      GatewayIntentBits.GuildMessages,

      GatewayIntentBits.MessageContent,

      GatewayIntentBits.GuildVoiceStates,

      GatewayIntentBits.GuildMessageReactions
    ],
    partials: [
      Partials.Message,
      Partials.Channel,
      Partials.GuildMember,
      Partials.Reaction,
      Partials.User
    ]
  });

client.on(Events.Error, error => {
  logError("Discord client error", error);
});

client.on(Events.Warn, warning => {
  console.warn("⚠️ Discord client warning:", warning);
});

// API/integração do site oficial Nexora (Railway usa process.env.PORT).
const webServer = startWebServer(client);

let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`🛑 ${signal}: encerrando Nexora com segurança...`);
  try {
    const { createDatabaseBackup } = require("./utils/database-backup");
    await createDatabaseBackup("shutdown").catch(error => console.warn("⚠️ Backup de encerramento falhou:", error.message));
  } catch {}
  await new Promise(resolve => {
    if (!webServer?.listening) return resolve();
    const timer = setTimeout(resolve, 4000);
    timer.unref?.();
    webServer.close(() => { clearTimeout(timer); resolve(); });
    webServer.closeIdleConnections?.();
  });
  try { client.destroy(); } catch {}
  process.exit(0);
}
process.once("SIGTERM", () => { gracefulShutdown("SIGTERM"); });
process.once("SIGINT", () => { gracefulShutdown("SIGINT"); });


// Aplica a identidade/tema também em mensagens editadas e em canais
// buscados fora do cache.
patchMessageEdit();
patchGuildChannelFetch();

characterSheets.registerCharacterSheetEvents(
  client
);

schoolProgression.registerSchoolProgressionSystem(
  client
);

policeService.registerPoliceSystem(
  client
);

autoMissionBoard.registerAutoMissionSystem(
  client
);

securityService.registerSecuritySystem(
  client
);

registerNexoraHubEvents(
  client
);

communityService.registerCommunitySystem(client);
automationService.registerAutomationSystem(client);
activityService.registerActivitySystem(client);
wrappedService.registerWrappedSystem(client);
organizationDiscord.registerOrganizationDiscordSystem(client);


/*
==========================================================
                       COMANDOS
==========================================================
*/

client.commands =
  new Collection();


const commandsPath =
  path.join(
    __dirname,
    "commands"
  );


const commandFiles =
  fs
    .readdirSync(
      commandsPath
    )
    .filter(
      file =>
        file.endsWith(".js")
    );


for (
  const file
  of commandFiles
) {

  try {

    const command =
      require(
        path.join(
          commandsPath,
          file
        )
      );


    if (
      command.data &&
      command.execute
    ) {

      client.commands.set(
        command.data.name,
        command
      );


      console.log(
        `✅ Comando carregado: /${command.data.name}`
      );

    } else {

      console.warn(
        `⚠️ ${file} não possui data/execute válido.`
      );
    }


  } catch (
    error
  ) {

    console.error(
      `❌ Erro ao carregar ${file}:`,
      error
    );
  }
}


/*
==========================================================
                  IGNORAR ALGUNS LOGS
==========================================================
*/

function shouldSkipGlobalBotLog(
  interaction,
  command = null
) {

  /*
  --------------------------------------------------------
  O PRÓPRIO COMANDO PODE DESATIVAR LOG
  --------------------------------------------------------
  */

  if (
    command?.skipGlobalLog ===
    true
  ) {

    return true;
  }


  /*
  --------------------------------------------------------
  KUROGRAM ADMIN
  --------------------------------------------------------
  */

  if (
    interaction
      .isChatInputCommand?.() &&

    canonicalCommandName(interaction) ===
      "kurogram-admin"
  ) {

    return true;
  }


  const customId =
    interaction.customId ||
    "";


  if (customId.startsWith("nexhub:vote:")) {
    return true;
  }

  if (
    customId.startsWith(
      "kurogram_admin_"
    ) ||

    customId.startsWith(
      "kurogram-admin_"
    )
  ) {

    return true;
  }


  return false;
}


/*
==========================================================
          PRIORIDADE DOS HANDLERS DE INTERAÇÃO
==========================================================

Alguns sistemas (como Tickets) usam botões e menus próprios.
Colocamos o comando responsável no início da fila para evitar
que outro handler capture a interação antes dele.
*/

function getPreferredInteractionCommandName(interaction) {
  const customId = String(interaction?.customId || "").toLowerCase();
  if (!customId) return null;

  // IMPORTANTE: componentes do Discord vivem muito mais do que o comando que
  // criou a mensagem. O roteamento precisa ser feito pelo namespace do customId
  // antes de consultar se o módulo está ativo. Sem isso, um handler aleatório
  // (por exemplo /advertencia) podia bloquear um botão do Kurogram só porque o
  // módulo daquele handler aleatório estava desligado.
  const routes = [
    [["central:", "nexhub:"], "central"],
    [["staffhub:"], "staff"],
    [["funhub:"], "interacao"],
    [["rpstatus:"], "rpstatus"],
    [["gakuran_ticket_"], "ticket"],
    [["nexora_purchase_"], "compras"],

    // Social
    [["kga:"], "kurogram-admin"],
    [["kurogram_"], "kurogram"],
    [["kg2:"], "kurogramplus"],
    [["kurox_"], "kurox"],
    [["km:"], "kuromatch"],

    // Fichas / perfis / diário
    [["ficha:"], "ficha"],
    [["perfil:"], "perfil"],
    [["diario:"], "diario"],

    // Staff e utilidades
    [["warningpanel:"], "advertencia"],
    [["audit:"], "auditoria"],
    [["pvban_"], "banimento"],
    [["welcome:"], "boasvindas"],
    [["ucr:"], "customizarbot"],
    [["mensagem:"], "mensagem"],
    [["nsetup:"], "setup"],
    [["nstart:"], "start"],
    [["nhelp:"], "ajuda"],

    // RP
    [["mission:"], "missoes"],
    [["automissions:"], "automissoes"],
    [["police:"], "policia"],
    [["event_join_", "event_leave_"], "eventos"],
    [["sorteio_"], "sorteio"],
    [["sugestao_"], "sugestoes"],
    [["school-ranking:"], "ranking"],
    [["classes:"], "turmas"],
    [["clubrequest:"], "clube"],
    [["punishment:"], "punir"],
    [["report:"], "denuncia"],
    [["clubs:"], "clubes"],
    [["clubleader:"], "lider"],
    [["gangstaff:", "gangpanel:", "gangleader:", "ganglist:"], "gangue"],
    [["orgs:"], "organizacoes"],
    [["territories:"], "territorios"],
    [["territorypanel:"], "territorio"],
    [["business:"], "empresa"],

    // Times / VIP / segurança
    [["teams:"], "times"],
    [["team:"], "time"],
    [["vipcfg:"], "vip-configurar"],
    [["vipmember:", "vipstore:", "vipbenefit:"], "vip"],
    [["security:"], "seguranca"],
    [["universal-panel:"], "painel"]
  ];

  for (const [prefixes, commandName] of routes) {
    if (prefixes.some(prefix => customId.startsWith(prefix))) return commandName;
  }

  return null;
}

function getInteractionCommandQueue(interaction) {
  const commands = [
    ...client.commands.values()
  ];

  const preferredCommandName = getPreferredInteractionCommandName(interaction);

  if (!preferredCommandName) {
    return commands;
  }

  const preferred =
    client.commands.get(
      preferredCommandName
    );

  if (!preferred) {
    return commands;
  }

  return [
    preferred,
    ...commands.filter(
      command =>
        command !== preferred
    )
  ];
}

/*
==========================================================
              DESCOBRIR DESTINO DO LOG
==========================================================
*/

function getInteractionLogChannelId(
  interaction
) {
  const guildId =
    interaction.guildId;

  const commandName = canonicalCommandName(interaction);
  const customId = String(interaction.customId || "").toLowerCase();

  if (commandName === "economia" || customId.startsWith("economy:")) {
    const economyLogId = getChannelId(guildId, "economy_logs", null);
    if (economyLogId) return economyLogId;
  }

  if (commandName === "empresa" || customId.startsWith("business:")) {
    const businessLogId = getChannelId(guildId, "business_logs", null);
    if (businessLogId) return businessLogId;
  }

  const specialSourceId =
    getChannelId(
      guildId,
      "special_source",
      SPECIAL_SOURCE_CHANNEL_ID
    );

  const specialLogId =
    getChannelId(
      guildId,
      "special_log",
      SPECIAL_LOG_CHANNEL_ID
    );

  if (
    interaction.channelId ===
      specialSourceId ||
    interaction.channel?.parentId ===
      specialSourceId
  ) {
    return specialLogId;
  }

  return getChannelId(
    guildId,
    "logs",
    process.env.BOT_LOG_CHANNEL_ID || null
  );
}


/*
==========================================================
                    ENVIAR LOG
==========================================================
*/

function sanitizeLogValue(name, value, max = 500) {
  const fieldName = String(name || "");

  if (/token|senha|password|secret|credential|webhook/i.test(fieldName)) {
    return "[REDACTED]";
  }

  const text = String(value ?? "");
  return text.length > max
    ? `${text.slice(0, max)}...`
    : text;
}

async function sendGlobalBotLog(
  interaction,
  success = true,
  command = null
) {

  try {

    // V4: trilha interna de auditoria para ações privilegiadas.
    const staffAuditRecordId = recordStaffAudit(interaction, success);

    /*
    --------------------------------------------------------
    VERIFICAR SE DEVE IGNORAR
    --------------------------------------------------------
    */

    if (
      shouldSkipGlobalBotLog(
        interaction,
        command
      )
    ) {

      return;
    }


    /*
    --------------------------------------------------------
    INTERAÇÕES EM DM NÃO POSSUEM SERVIDOR
    --------------------------------------------------------
    */

    if (
      !interaction.guild
    ) {

      return;
    }


    /*
    --------------------------------------------------------
    ESCOLHER CANAL DE LOG
    --------------------------------------------------------
    */

    const staffAuditChannelId = staffAuditRecordId
      ? getChannelId(interaction.guildId, "staff_audit", null)
      : null;

    const channelId =
      staffAuditChannelId ||
      getInteractionLogChannelId(
        interaction
      );


    if (
      !channelId
    ) {

      return;
    }


    const channel =
      await interaction.guild.channels
        .fetch(
          channelId
        )
        .catch(
          () =>
            null
        );


    if (
      !channel ||
      !channel.isTextBased()
    ) {

      return;
    }


    /*
    --------------------------------------------------------
                  IDENTIFICAR AÇÃO
    --------------------------------------------------------
    */

    let action =
      "Interação";


    if (
      interaction
        .isChatInputCommand?.()
    ) {

      action =
        `/${interaction.commandName}`;
    }


    if (
      interaction
        .isButton?.()
    ) {

      action =
        `Botão: ${interaction.customId}`;
    }


    if (
      interaction
        .isStringSelectMenu?.()
    ) {

      action =
        `Menu: ${interaction.customId}`;
    }


    if (
      interaction
        .isModalSubmit?.()
    ) {

      action =
        `Modal: ${interaction.customId}`;
    }


    /*
    --------------------------------------------------------
                     DADOS
    --------------------------------------------------------
    */

    let optionsText =
      "Nenhum";


    /*
    ========================================================
                    SLASH COMMAND
    ========================================================
    */

    if (
      interaction
        .isChatInputCommand?.() &&

      interaction.options
        ?.data?.length
    ) {

      optionsText =
        interaction.options.data

          .map(
            option => {

              /*
              ----------------------------------------------
              SUBCOMANDO
              ----------------------------------------------
              */

              if (
                option.options
                  ?.length
              ) {

                const subcommand =
                  option.name;


                const values =
                  option.options

                    .map(
                      sub => {

                        let value;


                        if (
                          sub.user
                        ) {

                          value =
                            `<@${sub.user.id}>`;

                        } else if (
                          sub.value !==
                          undefined
                        ) {

                          value =
                            String(
                              sub.value
                            );

                        } else {

                          value =
                            "N/A";
                        }


                        return (
                          `${sub.name}: ${value}`
                        );
                      }
                    )

                    .join(
                      " • "
                    );


                return (
                  `${subcommand} → ${values}`
                );
              }


              /*
              ----------------------------------------------
              OPÇÃO NORMAL
              ----------------------------------------------
              */

              let value;


              if (
                option.user
              ) {

                value =
                  `<@${option.user.id}>`;

              } else if (
                option.value !==
                undefined
              ) {

                value =
                  String(
                    option.value
                  );

              } else {

                value =
                  "N/A";
              }


              return (
                `${option.name}: ${value}`
              );
            }
          )

          .join(
            "\n"
          );
    }


    /*
    ========================================================
                         BOTÃO
    ========================================================
    */

    if (
      interaction
        .isButton?.()
    ) {

      optionsText =
        `Custom ID: \`${interaction.customId}\``;
    }


    /*
    ========================================================
                    SELECT MENU
    ========================================================
    */

    if (
      interaction
        .isStringSelectMenu?.()
    ) {

      const values =
        interaction.values
          ?.join(", ") ||
        "Nenhum";


      optionsText =
        `Custom ID: \`${interaction.customId}\`\n` +
        `Valor: \`${values}\``;
    }


    /*
    ========================================================
                         MODAL
    ========================================================
    */

    if (
      interaction
        .isModalSubmit?.()
    ) {

      try {

        const fields =
          interaction
            .fields
            .fields;


        if (
          fields?.size
        ) {

          optionsText =
            [
              ...fields.values()
            ]

              .map(
                field => {

                  const value =
                    sanitizeLogValue(
                      field.customId,
                      field.value
                    );


                  return (
                    `${field.customId}: ${value}`
                  );
                }
              )

              .join(
                "\n"
              );
        }


      } catch {

        optionsText =
          `Custom ID: \`${interaction.customId}\``;
      }
    }


    /*
    ========================================================
                      ORIGEM
    ========================================================
    */

    const specialSourceId =
      getChannelId(
        interaction.guildId,
        "special_source",
        SPECIAL_SOURCE_CHANNEL_ID
      );

    const isSpecialChannel =
      interaction.channelId ===
        specialSourceId ||

      interaction.channel
        ?.parentId ===
        specialSourceId;


    const originText =
      isSpecialChannel
        ?
          `<#${specialSourceId}>`
        :
          interaction.channel
            ?
              `${interaction.channel}`
            :
              "Desconhecido";


    /*
    ========================================================
                         EMBED
    ========================================================
    */

    const embed =
      new EmbedBuilder()

        .setTitle(
          success
            ?
              "📋・LOG DE AÇÃO"
            :
              "🚨・ERRO EM INTERAÇÃO"
        )

        .addFields(

          {
            name:
              "👤 Usuário",

            value:
              `${interaction.user}`,

            inline:
              true
          },

          {
            name:
              "⚙️ Ação",

            value:
              `\`${action}\``,

            inline:
              true
          },

          {
            name:
              "📍 Canal",

            value:
              originText,

            inline:
              true
          },

          {
            name:
              "📝 Dados",

            value:
              optionsText
                .slice(
                  0,
                  1024
                )
          }
        )

        .setTimestamp()

        .setColor(
          isSpecialChannel
            ?
              0xD946EF
            :
              success
                ?
                  0x5865F2
                :
                  0xED4245
        );


    /*
    --------------------------------------------------------
    IDENTIFICAR LOG ESPECIAL
    --------------------------------------------------------
    */

    if (
      isSpecialChannel
    ) {

      embed.setFooter({
        text:
          "LOG PRIVADO • Canal exclusivo"
      });
    }


    await channel.send({

      embeds: [
        embed
      ]
    });


  } catch (
    error
  ) {

    console.error(
      "❌ Não consegui enviar o log:",
      error
    );
  }
}


/*
==========================================================
                     BOT ONLINE
==========================================================
*/

client.once(

  Events.ClientReady,

  async c => {

    console.log(
      `✅ Bot online como ${c.user.tag}`
    );


    // Cada servidor usa sua própria identidade visual e nomes.
    for (const guild of c.guilds.cache.values()) {
      wrapGuildChannels(guild);
      const securitySettings = require("./systems/security/database").getSettings(guild.id);
      if (Number(securitySettings.enabled) && isModuleEnabled(guild.id, "security")) {
        await securityMonitoring.ensureMonitoringInfrastructure(guild, { repair: false }).catch(error => {
          console.error(`❌ Segurança: não foi possível verificar a estrutura em ${guild.name}:`, error);
        });
      }
    }


    console.log(
      `${PRODUCT.displayName} • ${client.commands.size} comandos carregados.`
    );

    vipRuntime.startExpiryWorker(client);
    console.log('💎 Worker de expiração VIP iniciado.');

    const punishmentRuntime = client.commands.get('punir');
    punishmentRuntime?.startExpiryWatcher?.(client);
    console.log('🔨 Worker de expiração de punições iniciado.');

    require('./utils/maintenance').startMaintenanceWorker();
    console.log('🩺 Worker de manutenção e integridade iniciado.');

    require('./systems/kurogram-next/worker').startWorker(client);
    console.log('📱 Worker Kurogram 3.0 iniciado.');


    /*
    ==========================================================
                  SINCRONIZAR SLASH COMMANDS
    ==========================================================

    Atualiza automaticamente no Discord a estrutura atual de
    todos os comandos da pasta /commands sempre que o bot inicia.

    Isso evita o problema de o arquivo do comando estar novo, mas
    o Discord continuar mostrando opções antigas do /atendimento.
    */

    const autoSyncCommands = autoSyncCommandsEnabled();
    const registrationMode = commandRegistrationMode();
    const requestedRegistrationMode = String(process.env.COMMAND_REGISTRATION_MODE || "guild").trim().toLowerCase();
    if (requestedRegistrationMode === "global" && registrationMode !== "global") {
      console.warn("⚠️ COMMAND_REGISTRATION_MODE=global ignorado: o Nexora usa guild commands para permitir nomes diferentes por servidor. Defina NEXORA_ALLOW_GLOBAL_COMMANDS=true somente se quiser desativar esse comportamento white-label.");
    }

    if (autoSyncCommands) {
      if (registrationMode === "global") {
        try {
          const slashCommands =
            [...client.commands.values()]
              .filter(command => command?.data?.toJSON)
              .map(command => command.data.toJSON());

          await c.application.commands.set(slashCommands);

          console.log(
            `✅ Slash commands globais sincronizados: ${slashCommands.length}`
          );
          console.log(
            "⚠️ COMMAND_REGISTRATION_MODE=global: nomes personalizados não substituem os nomes globais. Use 'guild' para white-label completo."
          );
        } catch (error) {
          logError("Sincronização global de slash commands", error);
        }
      } else {
        // Para permitir nomes personalizados de verdade, os comandos são
        // registrados por servidor. Primeiro sincronizamos TODAS as guilds e
        // somente depois removemos os globais antigos. Isso evita que uma
        // falha de sync deixe o servidor inteiro sem slash commands.
        const clearGlobals =
          String(process.env.CLEAR_GLOBAL_COMMANDS_ON_GUILD_SYNC || "true")
            .trim()
            .toLowerCase() !== "false";

        let guildSyncFailed = false;

        for (const guild of c.guilds.cache.values()) {
          try {
            const data = await syncGuildCommandAliases(guild, client.commands);
            console.log(
              `✅ Slash commands de ${guild.name} sincronizados: ${data.length}`
            );
          } catch (error) {
            guildSyncFailed = true;
            console.error(
              `❌ Erro ao sincronizar comandos personalizados em ${guild.name}:`,
              error
            );
          }
        }

        if (clearGlobals && !guildSyncFailed && process.env.NEXORA_PHONE_ACTIVITY_ENABLED !== "true") {
          try {
            await c.application.commands.set([]);
            console.log("✅ Comandos globais antigos removidos após sync seguro das guilds.");
          } catch (error) {
            logError("Limpeza de slash commands globais", error);
          }
        } else if (clearGlobals && guildSyncFailed) {
          console.warn(
            "⚠️ Comandos globais NÃO foram removidos porque pelo menos uma guild falhou ao sincronizar."
          );
        }
      }
    } else {
      console.log(
        "ℹ️ Sincronização automática de slash commands desativada (AUTO_SYNC_COMMANDS=false)."
      );
    }


    if (SPECIAL_SOURCE_CHANNEL_ID && SPECIAL_LOG_CHANNEL_ID) {
      console.log(`🔒 Log especial configurado: ${SPECIAL_SOURCE_CHANNEL_ID} -> ${SPECIAL_LOG_CHANNEL_ID}`);
    }
  }
);


/*
==========================================================
        CANAIS NOVOS / THREADS — BRANDING POR SERVIDOR
==========================================================
*/

client.on(Events.ChannelCreate, channel => {
  wrapChannelSend(channel);
});

client.on(Events.ThreadCreate, (thread, newlyCreated) => {
  wrapChannelSend(thread);
  if (newlyCreated !== false) {
    initializeForumThread(thread).catch(error => {
      console.error("❌ Nexora forum thread:", error);
    });
  }
});

client.on(Events.GuildCreate, async guild => {
  wrapGuildChannels(guild);

  if (autoSyncCommandsEnabled() && commandRegistrationMode() === "guild") {
    await syncGuildCommandAliases(
      guild,
      client.commands
    ).catch(error => {
      console.error(
        `❌ Não foi possível sincronizar comandos em ${guild.name}:`,
        error
      );
    });
  }

  const cfg = getGuildConfig(guild.id);
  const securitySettings = require("./systems/security/database").getSettings(guild.id);
  if (Number(securitySettings.enabled) && isModuleEnabled(guild.id, "security")) {
    await securityMonitoring.ensureMonitoringInfrastructure(guild, { repair: false }).catch(error => {
      console.error(`❌ Segurança: não foi possível preparar a estrutura em ${guild.name}:`, error);
    });
  }
  if (cfg.product?.setupCompleted) return;

  const canSend = ch => Boolean(
    ch?.isTextBased?.() &&
    ch.permissionsFor(guild.members.me)?.has?.("ViewChannel") &&
    ch.permissionsFor(guild.members.me)?.has?.("SendMessages")
  );

  const channel = canSend(guild.systemChannel)
    ? guild.systemChannel
    : guild.channels.cache.find(canSend);

  const autoSetup = String(process.env.AUTO_SETUP || "false")
    .trim()
    .toLowerCase() === "true";

  if (autoSetup) {
    try {
      const result = await installServer(guild, { actorId: null });
      const created = result.roles.created.length + result.channels.created.length;
      if (created > 0) {
        supportDb.addUndoAction({
          guildId: guild.id,
          operationId: result.operationId,
          actorId: null,
          actionType: "server.setup",
          label: "Instalação automática da base Nexora",
          payload: { scope: "core", automatic: true }
        });
      }
      if (channel) {
        await channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(result.errors.length ? 0xFEE75C : 0x57F287)
              .setTitle(`🚀 ${PRODUCT.name} configurado automaticamente`)
              .setDescription([
                result.errors.length
                  ? `A estrutura foi criada com ${result.errors.length} alerta(s).`
                  : "A Central Nexora, os cargos administrativos básicos e o autorole foram preparados. Nenhum canal de RP foi criado automaticamente.",
                "",
                "Use **/central** para gerenciar, diagnosticar ou reparar a estrutura."
              ].join("\n"))
              .setFooter({ text: PRODUCT.defaultFooter })
          ]
        }).catch(() => null);
      }
      return;
    } catch (error) {
      console.error(`❌ AUTO_SETUP falhou em ${guild.name}:`, error);
    }
  }

  if (channel) {
    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle(`👋 Bem-vindo ao ${PRODUCT.name}`)
          .setDescription([
            "Instale somente a **base administrativa do Nexora**.",
            "",
            "Este botão cria apenas **cargos básicos, autorole, categoria Nexora, bugs, dúvidas, ideias, novos sistemas, novidades, recursos e logs**.",
            "",
            "🚫 **Não cria canais de RP, fichas, missões, social, polícia, gangues ou outros módulos.**",
            "Os sistemas são ativados depois, um por um, e sempre com confirmação."
          ].join("\n"))
          .setFooter({ text: PRODUCT.defaultFooter })
      ],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("central:welcome_setup")
            .setLabel("Instalar Base Nexora")
            .setEmoji("🚀")
            .setStyle(ButtonStyle.Success)
        )
      ]
    }).catch(() => null);
  }
});

// Logs de mensagens apagadas da Central de Segurança.
client.on(Events.MessageDelete, message => {
  runWithModuleContext("security", () => securityMonitoring.handleMessageDelete(message)).catch(error => {
    console.error("❌ Security MessageDelete:", error);
  });
});

client.on(Events.MessageBulkDelete, (messages, channel) => {
  runWithModuleContext("security", () => securityMonitoring.handleMessageDeleteBulk(messages, channel)).catch(error => {
    console.error("❌ Security MessageBulkDelete:", error);
  });
});

/*
==========================================================
                  INTERAÇÕES DISCORD
==========================================================
*/

function interactionHandlerHandled(result, interaction) {
  if (result === false) return false;
  if (result === true) return true;

  // Muitos handlers antigos não retornam explicitamente true, mas respondem,
  // adiam a resposta ou exibem um modal. Nesse caso a interação já foi tratada.
  if (interaction?.replied || interaction?.deferred) return true;

  // Um valor explícito diferente de null/undefined também significa "tratado".
  return result !== undefined && result !== null;
}

async function blockDisabledComponentModule(interaction) {
  if (!interaction?.guildId) return false;

  // Nunca use o comando que por acaso apareceu primeiro na fila para decidir
  // se um componente está desligado. Descobrimos primeiro o DONO do customId.
  // Isso corrige o falso "sistema desativado" em Kurogram, fichas e outros
  // painéis quando qualquer outro módulo do servidor estava OFF.
  const preferredCommandName = getPreferredInteractionCommandName(interaction);
  if (!preferredCommandName) return false;

  const moduleKey = getCommandModule(preferredCommandName);
  if (!moduleKey || isModuleEnabled(interaction.guildId, moduleKey)) return false;

  const content = brandText(
    interaction.guildId,
    '❌ Este sistema foi desativado neste servidor. Ative o módulo novamente no painel Nexora para usar este botão/menu.'
  );

  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp?.({ content, flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  } catch {}
  return true;
}

client.on(

  Events.InteractionCreate,

  async interaction => {

    // Intercepta replies, embeds, botões e modais para trocar os nomes
    // fixos pelos nomes configurados especificamente neste servidor.
    installInteractionBranding(interaction);

    let success =
      true;

    let interactionErrorId =
      null;


    /*
    ======================================================
                     COMANDO SLASH
    ======================================================
    */

    if (
      interaction
        .isChatInputCommand()
    ) {

      const resolvedCommandName =
        canonicalCommandName(interaction);

      const command =
        client.commands.get(
          resolvedCommandName
        );


      if (
        !command
      ) {
        await interaction.reply({
          content: "⚠️ Esse comando está desatualizado ou não existe mais. Aguarde alguns segundos e tente novamente; se continuar aparecendo, reinicie a sincronização dos comandos.",
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
        return;
      }


      const runtimeLicense = interaction.guildId ? getRuntimeLicenseStatus(interaction.guildId) : { active:true, enforced:false };
      const licenseExemptCommands = new Set(['ajuda','bot','central','setup','start','status']);
      if (runtimeLicense.enforced && !runtimeLicense.active && !licenseExemptCommands.has(resolvedCommandName)) {
        const reason = runtimeLicense.status === 'expired'
          ? 'A licença Nexora deste servidor expirou. Renove o plano para voltar a usar os sistemas do bot.'
          : 'Este servidor não possui uma licença Nexora ativa. Ative um plano para usar os sistemas do bot.';
        await interaction.reply({ content: `🔒 ${reason}`, flags: MessageFlags.Ephemeral }).catch(() => {});
        return;
      }

      const commandModule =
        getCommandModule(
          resolvedCommandName
        );

      if (
        commandModule &&
        !isModuleEnabled(
          interaction.guildId,
          commandModule
        )
      ) {
        const config =
          getGuildConfig(
            interaction.guildId
          );

        await interaction.reply({
          content: brandText(
            interaction.guildId,
            `❌ Esse módulo está desativado neste servidor. Use /staff → Personalizar Nexora → Sistemas → Módulos para ativá-lo novamente.`
          ),
          flags: MessageFlags.Ephemeral
        }).catch(() => {});

        return;
      }


      try {

        await runWithModuleContext(commandModule || resolvedCommandName, () => command.execute(
          interaction
        ));


      } catch (
        error
      ) {

        success =
          false;


        const errorId =
          logError(
            `Comando /${interaction.commandName}`,
            error,
            {
              guildId: interaction.guildId,
              channelId: interaction.channelId,
              userId: interaction.user?.id
            }
          );


        await replyWithError(
          interaction,
          errorId,
          "Ocorreu um erro ao executar esse comando."
        );
      }


      /*
      ------------------------------------------------------
                     LOG DO COMANDO
      ------------------------------------------------------
      */

      await sendGlobalBotLog(

        interaction,

        success,

        command
      );


      return;
    }


    /*
    ======================================================
                         BOTÕES
    ======================================================
    */

    if (
      interaction
        .isButton()
    ) {

      let handled =
        false;


      for (
        const command
        of getInteractionCommandQueue(
          interaction
        )
      ) {

        if (
          typeof command
            .handleButton !==
          "function"
        ) {

          continue;
        }


        try {

          if (await blockDisabledComponentModule(interaction)) {
            handled = true;
            break;
          }
          const handlerModule = getCommandModule(command?.data?.name || '') || command?.data?.name || '';
          const result = await runWithModuleContext(handlerModule, () => command.handleButton(interaction));


          if (
            interactionHandlerHandled(
              result,
              interaction
            )
          ) {

            handled =
              true;

            break;
          }


        } catch (
          error
        ) {

          success =
            false;


          interactionErrorId =
            logError(
            `Botão ${interaction.customId}`,
            error,
            {
              guildId: interaction.guildId,
              channelId: interaction.channelId,
              userId: interaction.user?.id
            }
          );


          break;
        }
      }


      if (
        !handled &&
        success
      ) {

        if (
          !interaction.replied &&
          !interaction.deferred
        ) {

          await interaction
            .reply({

              content:
                "❌ Esse botão não está disponível ou expirou.",

              flags:
                MessageFlags
                  .Ephemeral
            })

            .catch(
              () => {}
            );
        }
      }


      if (
        !success &&
        !interaction.replied &&
        !interaction.deferred
      ) {

        await interaction
          .reply({

            content:
              (
              "❌ Ocorreu um erro ao processar essa ação." +
              (interactionErrorId
                ? `\n> Código do erro: \`${interactionErrorId}\``
                : "")
            ),

            flags:
              MessageFlags
                .Ephemeral
          })

          .catch(
            () => {}
          );
      }


      /*
      ------------------------------------------------------
                     LOG DO BOTÃO
      ------------------------------------------------------
      */

      await sendGlobalBotLog(

        interaction,

        success
      );


      return;
    }


    /*
    ======================================================
                    STRING SELECT MENU
    ======================================================
    */

    if (
      interaction.isStringSelectMenu?.() ||
      interaction.isChannelSelectMenu?.() ||
      interaction.isRoleSelectMenu?.() ||
      interaction.isUserSelectMenu?.() ||
      interaction.isMentionableSelectMenu?.()
    ) {

      let handled =
        false;


      for (
        const command
        of getInteractionCommandQueue(
          interaction
        )
      ) {

        if (
          typeof command
            .handleSelectMenu !==
          "function"
        ) {

          continue;
        }


        try {

          if (await blockDisabledComponentModule(interaction)) {
            handled = true;
            break;
          }
          const handlerModule = getCommandModule(command?.data?.name || '') || command?.data?.name || '';
          const result = await runWithModuleContext(handlerModule, () => command.handleSelectMenu(interaction));


          if (
            interactionHandlerHandled(
              result,
              interaction
            )
          ) {

            handled =
              true;

            break;
          }


        } catch (
          error
        ) {

          success =
            false;


          interactionErrorId =
            logError(
            `Menu ${interaction.customId}`,
            error,
            {
              guildId: interaction.guildId,
              channelId: interaction.channelId,
              userId: interaction.user?.id
            }
          );


          break;
        }
      }


      if (
        !handled &&
        success
      ) {

        if (
          !interaction.replied &&
          !interaction.deferred
        ) {

          await interaction
            .reply({

              content:
                "❌ Esse menu não está disponível ou expirou.",

              flags:
                MessageFlags
                  .Ephemeral
            })

            .catch(
              () => {}
            );
        }
      }


      if (
        !success &&
        !interaction.replied &&
        !interaction.deferred
      ) {

        await interaction
          .reply({

            content:
              (
              "❌ Ocorreu um erro ao processar esse menu." +
              (interactionErrorId
                ? `\n> Código do erro: \`${interactionErrorId}\``
                : "")
            ),

            flags:
              MessageFlags
                .Ephemeral
          })

          .catch(
            () => {}
          );
      }


      /*
      ------------------------------------------------------
                     LOG DO MENU
      ------------------------------------------------------
      */

      await sendGlobalBotLog(

        interaction,

        success
      );


      return;
    }


    /*
    ======================================================
                         MODAIS
    ======================================================
    */

    if (
      interaction
        .isModalSubmit()
    ) {

      let handled =
        false;


      for (
        const command
        of getInteractionCommandQueue(
          interaction
        )
      ) {

        if (
          typeof command
            .handleModal !==
          "function"
        ) {

          continue;
        }


        try {

          if (await blockDisabledComponentModule(interaction)) {
            handled = true;
            break;
          }
          const handlerModule = getCommandModule(command?.data?.name || '') || command?.data?.name || '';
          const result = await runWithModuleContext(handlerModule, () => command.handleModal(interaction));


          if (
            interactionHandlerHandled(
              result,
              interaction
            )
          ) {

            handled =
              true;

            break;
          }


        } catch (
          error
        ) {

          success =
            false;


          interactionErrorId =
            logError(
            `Modal ${interaction.customId}`,
            error,
            {
              guildId: interaction.guildId,
              channelId: interaction.channelId,
              userId: interaction.user?.id
            }
          );


          break;
        }
      }


      if (
        !handled &&
        success
      ) {

        if (
          !interaction.replied &&
          !interaction.deferred
        ) {

          await interaction
            .reply({

              content:
                "❌ Esse formulário não está disponível ou expirou.",

              flags:
                MessageFlags
                  .Ephemeral
            })

            .catch(
              () => {}
            );
        }
      }


      if (
        !success &&
        !interaction.replied &&
        !interaction.deferred
      ) {

        await interaction
          .reply({

            content:
              (
              "❌ Ocorreu um erro ao processar esse formulário." +
              (interactionErrorId
                ? `\n> Código do erro: \`${interactionErrorId}\``
                : "")
            ),

            flags:
              MessageFlags
                .Ephemeral
          })

          .catch(
            () => {}
          );
      }


      /*
      ------------------------------------------------------
                     LOG DO MODAL
      ------------------------------------------------------
      */

      await sendGlobalBotLog(

        interaction,

        success
      );


      return;
    }
  }
);


/*
==========================================================
                    LOGIN DO BOT
==========================================================
*/

const {
  setupMessageLogs
} = require("./systems/message-logs");

setupMessageLogs(client);

client.login(
  process.env.TOKEN
).catch(error => {
  logError("Falha ao conectar no Discord", error);
  process.exitCode = 1;
});