const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const PRODUCT = require("../config/product");
const supportDb = require("../systems/nexora-hub/database");
const {
  canCustomize,
  getGuildConfig,
  updateGuildConfig,
  syncGuildCommandAliases,
  hexToInt
} = require("../utils/guild-customization");
const { repairServer, getInstallStatus } = require("../utils/server-installer");

const PREFIX = "nstart";

// /start bot = ligar o RP completo. Ferramentas administrativas que foram
// reunidas em painéis continuam nos painéis; os sistemas e comandos públicos
// correspondentes ficam ativos e são sincronizados no Discord.
const RP_MODULES = Object.freeze([
  "social",
  "microblog",
  "match",
  "missions",
  "points",
  "economy",
  "business",
  "territories",
  "gangs",
  "clubs",
  "classes",
  "medical",
  "police",
  "giveaways",
  "events",
  "suggestions",
  "warnings",
  "approvals",
  "reputation",
  "vip",
  "characters",
  "tickets",
  "teams"
]);

function requireAccess(interaction) {
  if (!interaction.guild) return "Use este comando dentro de um servidor.";
  if (!canCustomize(interaction.member)) return "Você precisa de **Gerenciar Servidor** ou **Administrador** para usar este comando.";
  return null;
}

function rpState(guildId) {
  const cfg = getGuildConfig(guildId);
  const active = RP_MODULES.filter(key => cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true);
  return { cfg, active, inactive: RP_MODULES.filter(key => !active.includes(key)) };
}

function snapshotModules(cfg) {
  const previousModules = {};
  const previousModuleOptIn = {};
  const modules = {};
  const moduleOptIn = {};

  for (const key of RP_MODULES) {
    previousModules[key] = cfg.modules?.[key] === true;
    previousModuleOptIn[key] = cfg.moduleOptIn?.[key] === true;
    modules[key] = true;
    moduleOptIn[key] = true;
  }

  return { previousModules, previousModuleOptIn, modules, moduleOptIn };
}

function statusEmbed(guildId, status, title = "Estrutura do servidor") {
  const cfg = getGuildConfig(guildId);
  const missing = status.roles.missing.length + status.channels.missing.length;
  const { active } = rpState(guildId);

  return new EmbedBuilder()
    .setColor(hexToInt(missing ? cfg.theme?.warning : cfg.theme?.success, missing ? 0xFEE75C : 0x57F287))
    .setTitle(title)
    .setDescription([
      status.healthy
        ? "✅ A estrutura atualmente ativa está vinculada e disponível."
        : `⚠️ Foram encontrados **${missing}** recurso(s) ausente(s). Use **/start reparar** para recriar somente o que estiver ativo.`,
      "",
      `🎮 **Sistemas RP ativos:** ${active.length}/${RP_MODULES.length}`,
      `👥 **Cargos:** ${status.roles.ready}/${status.roles.total}`,
      `📁 **Canais/categorias:** ${status.channels.ready}/${status.channels.total}`,
      `🧩 **Instalador:** v${status.schemaVersion || 0}`,
      "",
      status.roles.missing.length ? `**Cargos ausentes:** ${status.roles.missing.slice(0, 12).map(x => `\`${x}\``).join(", ")}${status.roles.missing.length > 12 ? "…" : ""}` : "",
      status.channels.missing.length ? `**Canais ausentes:** ${status.channels.missing.slice(0, 12).map(x => `\`${x}\``).join(", ")}${status.channels.missing.length > 12 ? "…" : ""}` : ""
    ].filter(Boolean).join("\n"))
    .setFooter({ text: cfg.identity?.footer || PRODUCT.defaultFooter })
    .setTimestamp();
}

function resultEmbed(guildId, result, mode) {
  const cfg = getGuildConfig(guildId);
  const created = result.roles.created.length + result.channels.created.length;
  const reused = result.roles.reused.length + result.channels.reused.length;
  const hasErrors = result.errors.length > 0;
  const { active } = rpState(guildId);

  const isRpStart = mode === "rpstart";

  return new EmbedBuilder()
    .setColor(hexToInt(hasErrors ? cfg.theme?.warning : cfg.theme?.success, hasErrors ? 0xFEE75C : 0x57F287))
    .setTitle(isRpStart ? "🎮 RP completo iniciado" : "🩹 Estrutura reparada")
    .setDescription([
      hasErrors
        ? "O processo foi concluído, mas alguns recursos não puderam ser preparados."
        : isRpStart
          ? "Todos os sistemas RP do Nexora foram ativados e os comandos disponíveis foram sincronizados neste servidor."
          : "A base e os módulos atualmente ativos foram verificados.",
      "",
      isRpStart ? `🧩 **Sistemas RP:** ${active.length}/${RP_MODULES.length} ativos` : null,
      `🆕 **Criados agora:** ${created}`,
      `♻️ **Reaproveitados:** ${reused}`,
      `👥 **Cargos prontos:** ${result.status.roles.ready}/${result.status.roles.total}`,
      `📁 **Canais/categorias prontos:** ${result.status.channels.ready}/${result.status.channels.total}`,
      "",
      isRpStart
        ? "Comandos administrativos que foram agrupados em painéis continuam nos painéis para não poluir o menu `/`. Os comandos de uso dos jogadores continuam normais."
        : "Nenhum módulo novo foi ativado pelo reparo.",
      "↩️ Se não era isso que você queria, use **CTRL Z**. Ele remove somente os recursos criados nesta ação e restaura o estado anterior dos módulos.",
      hasErrors ? `\n⚠️ **Falhas:**\n${result.errors.slice(0, 8).map(x => `• ${x}`).join("\n")}` : ""
    ].filter(Boolean).join("\n"))
    .setFooter({ text: cfg.identity?.footer || PRODUCT.defaultFooter })
    .setTimestamp();
}

function actions() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:customize`).setLabel("Personalizar").setEmoji("⚙️").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${PREFIX}:status`).setLabel("Verificar").setEmoji("🔎").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("central:undo_prepare").setLabel("CTRL Z").setEmoji("↩️").setStyle(ButtonStyle.Danger)
  );
}

function startConfirmPayload(guildId) {
  const { active, inactive } = rpState(guildId);
  const cfg = getGuildConfig(guildId);

  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary, 0x5865F2))
    .setTitle("🎮 Iniciar Nexora para RP")
    .setDescription([
      "O **/start bot** agora inicia o pacote completo de RP que construímos.",
      "",
      `🟢 Já ativos: **${active.length}/${RP_MODULES.length}**`,
      `🚀 Serão ativados agora: **${inactive.length}** sistema(s)`,
      "",
      "Isso libera os sistemas de **fichas/personagens, pontos, missões, economia, empresas, territórios, gangues, clubes, turmas, enfermaria, polícia, eventos, advertências, whitelist, VIP, tickets, times, redes sociais e demais recursos RP**.",
      "",
      "📁 Antes de criar qualquer coisa, o Nexora procura canais/cargos equivalentes no servidor (mesmo com emoji, acento ou em outra categoria). O que já existe é reaproveitado e só o que realmente falta é criado.",
      "🧹 Os comandos administrativos que transformamos em painéis **continuam escondidos do `/`** para manter o bot limpo.",
      "👤 Comandos de jogador, como **/perfil**, fichas, economia e sistemas de uso cotidiano continuam fáceis de acessar.",
      "",
      "↩️ **CTRL Z conectado:** se você confirmar e se arrepender, o Nexora consegue desfazer esta inicialização, removendo somente o que ela criou e restaurando os módulos ao estado anterior."
    ].join("\n"))
    .setFooter({ text: cfg.identity?.footer || PRODUCT.defaultFooter });

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:bot_confirm`).setLabel("Iniciar RP completo").setEmoji("🚀").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${PREFIX}:bot_cancel`).setLabel("Cancelar").setEmoji("✖️").setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("start")
    .setDescription("Inicia todos os sistemas RP, verifica ou repara o Nexora.")
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub => sub.setName("bot").setDescription("Ativa e prepara todos os sistemas/comandos RP do Nexora."))
    .addSubcommand(sub => sub.setName("reparar").setDescription("Repara somente recursos dos sistemas que já estão ativos."))
    .addSubcommand(sub => sub.setName("status").setDescription("Verifica sistemas, cargos e canais atualmente ativos.")),

  skipGlobalLog: true,

  async execute(interaction) {
    const denied = requireAccess(interaction);
    if (denied) return interaction.reply({ content: `❌ ${denied}`, flags: MessageFlags.Ephemeral });

    const sub = interaction.options.getSubcommand();

    if (sub === "status") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const status = await getInstallStatus(interaction.guild, { scope: "enabled" });
      return interaction.editReply({ embeds: [statusEmbed(interaction.guildId, status)], components: [actions()] });
    }

    if (sub === "reparar") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const status = await getInstallStatus(interaction.guild, { scope: "enabled" });
      const missing = status.roles.missing.length + status.channels.missing.length;
      return interaction.editReply({
        content: [
          "🩹 **Reparar somente o que já está ativo?**",
          "",
          "Nenhum sistema novo será ativado.",
          `O Nexora encontrou **${missing}** recurso(s) ausente(s).`,
          missing ? "Se confirmar, somente esses recursos poderão ser criados." : "Nada precisa ser criado; a verificação apenas confirmará a estrutura.",
          "",
          "Depois, use **CTRL Z** para desfazer somente a última criação automática."
        ].join("\n"),
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`${PREFIX}:repair_confirm`).setLabel(missing ? `Reparar ${missing} recurso(s)` : "Executar verificação").setEmoji("🩹").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`${PREFIX}:repair_cancel`).setLabel("Cancelar").setEmoji("✖️").setStyle(ButtonStyle.Secondary)
          )
        ]
      });
    }

    return interaction.reply({
      ...startConfirmPayload(interaction.guildId),
      flags: MessageFlags.Ephemeral
    });
  },

  async handleButton(interaction) {
    const id = String(interaction.customId || "");
    if (!id.startsWith(`${PREFIX}:`)) return false;

    const denied = requireAccess(interaction);
    if (denied) {
      await interaction.reply({ content: `❌ ${denied}`, flags: MessageFlags.Ephemeral });
      return true;
    }

    if (id === `${PREFIX}:bot_cancel`) {
      await interaction.update({ content: "✅ Inicialização cancelada. Nada foi alterado.", embeds: [], components: [] });
      return true;
    }

    if (id === `${PREFIX}:bot_confirm`) {
      await interaction.deferUpdate();
      await interaction.editReply({ content: "🚀 Ativando os sistemas RP e sincronizando os comandos...", embeds: [], components: [] }).catch(() => null);

      const before = getGuildConfig(interaction.guildId);
      const snapshot = snapshotModules(before);

      try {
        updateGuildConfig(interaction.guildId, {
          modules: snapshot.modules,
          moduleOptIn: snapshot.moduleOptIn,
          product: { setupPreset: "rp-full" }
        });

        const result = await repairServer(interaction.guild, { actorId: interaction.user.id });

        // Registra o CTRL Z antes de sincronizar os slash commands. Assim, mesmo
        // se a API do Discord falhar ao atualizar o menu /, tudo que foi criado
        // nesta inicialização continua reversível com segurança.
        supportDb.addUndoAction({
          guildId: interaction.guildId,
          operationId: result.operationId,
          actorId: interaction.user.id,
          actionType: "rp.start.all",
          label: "Inicialização completa do RP via /start bot",
          payload: {
            previousModules: snapshot.previousModules,
            previousModuleOptIn: snapshot.previousModuleOptIn,
            previousSetupPreset: before.product?.setupPreset || "custom",
            enabledModules: RP_MODULES
          }
        });

        // Publica imediatamente os comandos dos módulos recém-ativados. Uma falha
        // de sincronização não desfaz a instalação; fica registrada como alerta e
        // pode ser corrigida com /start reparar ou reiniciando o bot.
        await syncGuildCommandAliases(interaction.guild, interaction.client.commands).catch(error => {
          console.error("[start] Falha ao sincronizar comandos do RP:", error);
          result.errors.push(`comandos:${error.message}`);
        });

        await interaction.editReply({
          content: null,
          embeds: [resultEmbed(interaction.guildId, result, "rpstart")],
          components: [actions()]
        });
      } catch (error) {
        // Se falhar antes de concluir, não deixa todos os módulos ligados pela metade.
        updateGuildConfig(interaction.guildId, {
          modules: snapshot.previousModules,
          moduleOptIn: snapshot.previousModuleOptIn
        });
        await syncGuildCommandAliases(interaction.guild, interaction.client.commands).catch(() => null);

        await interaction.editReply({
          content: `❌ Não foi possível iniciar o RP completo: ${error.message}\n\nAs ativações de módulos foram restauradas para o estado anterior.`,
          embeds: [],
          components: []
        });
      }
      return true;
    }

    if (id === `${PREFIX}:repair_cancel`) {
      await interaction.update({ content: "✅ Reparo cancelado. Nada foi criado.", embeds: [], components: [actions()] });
      return true;
    }

    if (id === `${PREFIX}:repair_confirm`) {
      await interaction.deferUpdate();
      await interaction.editReply({ content: "🩹 Reparando somente a base e os sistemas já ativos...", embeds: [], components: [] }).catch(() => null);
      try {
        const result = await repairServer(interaction.guild, { actorId: interaction.user.id });
        const created = result.roles.created.length + result.channels.created.length;
        if (created > 0) {
          supportDb.addUndoAction({
            guildId: interaction.guildId,
            operationId: result.operationId,
            actorId: interaction.user.id,
            actionType: "server.repair",
            label: "Reparo da estrutura ativa via /start",
            payload: { scope: "enabled" }
          });
        }
        await interaction.editReply({
          content: null,
          embeds: [resultEmbed(interaction.guildId, result, "repair")],
          components: [actions()]
        });
      } catch (error) {
        await interaction.editReply({ content: `❌ Não foi possível reparar a estrutura: ${error.message}`, embeds: [], components: [] });
      }
      return true;
    }

    if (id === `${PREFIX}:status`) {
      await interaction.deferUpdate();
      const status = await getInstallStatus(interaction.guild, { scope: "enabled" });
      await interaction.editReply({ embeds: [statusEmbed(interaction.guildId, status)], components: [actions()] });
      return true;
    }

    if (id === `${PREFIX}:customize`) {
      const customizer = interaction.client.commands.get("customizarobot");
      if (typeof customizer?.buildPanelPayload === "function") {
        await interaction.update({ ...customizer.buildPanelPayload(interaction.guildId), content: null });
      } else {
        await interaction.reply({ content: "Use **/staff → Personalizar Nexora** para abrir a Central de Personalização.", flags: MessageFlags.Ephemeral });
      }
      return true;
    }

    return false;
  }
};
