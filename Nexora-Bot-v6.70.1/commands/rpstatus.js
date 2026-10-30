const {
  SlashCommandBuilder,
  ChannelType,
  MessageFlags,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const { getChannelId } = require("../utils/guild-customization");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { baseEmbed, footer, COLORS } = require("../utils/style");

const PREFIX = "rpstatus";

const STATUS = Object.freeze({
  online: {
    label: "ON RP",
    emoji: "🟢",
    channelName: "【 RP Status 】 🟢 ON RP",
    color: COLORS.success,
    description: "O RP está **ABERTO**. Os jogadores podem entrar e seguir o RP normalmente."
  },
  livre: {
    label: "LIVRE",
    emoji: "🟡",
    channelName: "【 RP Status 】 🟡 LIVRE",
    color: COLORS.warning,
    description: "O servidor está em período **LIVRE**. O palco permanece disponível sem o RP principal em andamento."
  },
  offline: {
    label: "OFF RP",
    emoji: "🔴",
    channelName: "【 RP Status 】 🔴 OFF RP",
    color: COLORS.danger,
    description: "O RP está **FECHADO** no momento."
  }
});

function canChangeStatus(member) {
  return Boolean(
    canManage(member) ||
    hasNexoraPermission(member, "rpstatus.manage")
  );
}

function statusRow(active = null) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:set:online`)
      .setLabel("ON RP")
      .setEmoji("🟢")
      .setStyle(ButtonStyle.Success)
      .setDisabled(active === "online"),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:set:livre`)
      .setLabel("LIVRE")
      .setEmoji("🟡")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(active === "livre"),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:set:offline`)
      .setLabel("OFF RP")
      .setEmoji("🔴")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(active === "offline")
  );
}

function inferStatus(channel) {
  const name = String(channel?.name || "").toLowerCase();
  if (name.includes("on rp") || name.includes("online")) return "online";
  if (name.includes("livre")) return "livre";
  if (name.includes("off rp") || name.includes("offline")) return "offline";
  return null;
}

async function resolveStage(guild) {
  if (!guild) return null;

  const ids = [
    getChannelId(guild.id, "rp_stage", null),
    process.env.RP_STAGE_CHANNEL_ID || null
  ]
    .map(value => String(value || "").trim())
    .filter(Boolean)
    .filter((value, index, list) => list.indexOf(value) === index);

  for (const id of ids) {
    const channel = guild.channels.cache.get(id)
      || await guild.channels.fetch(id).catch(() => null);

    if (channel?.type === ChannelType.GuildStageVoice) {
      return channel;
    }
  }

  // Recuperação automática para servidores antigos que já possuem o canal,
  // mas ainda não salvaram o ID na personalização da Nexora.
  const cached = [...guild.channels.cache.values()].find(channel => {
    if (channel.type !== ChannelType.GuildStageVoice) return false;
    const name = String(channel.name || "").toLowerCase();
    return name.includes("rp status") || (name.includes("rp") && name.includes("status"));
  });

  return cached || null;
}

function panelEmbed(stage) {
  const current = inferStatus(stage);
  const currentText = current
    ? `${STATUS[current].emoji} **${STATUS[current].label}**`
    : "Não identificado";

  return footer(
    baseEmbed("🎭 RP Status", COLORS.primary)
      .setDescription([
        "Controle o estado do RP pelos botões abaixo.",
        "",
        `**Status atual:** ${currentText}`,
        stage ? `**Canal:** <#${stage.id}>` : "**Canal:** não configurado",
        "",
        "Você também pode usar diretamente `/rpstatus status:...`."
      ].join("\n"))
      .setTimestamp()
  );
}

function resultEmbed(status, stage) {
  const cfg = STATUS[status];
  return footer(
    baseEmbed("🎭 RP Status atualizado", cfg.color)
      .setDescription([
        `${cfg.emoji} **${cfg.label}**`,
        "",
        cfg.description,
        "",
        `**Canal:** <#${stage.id}>`,
        `**Nome atual:** ${cfg.channelName}`
      ].join("\n"))
      .setTimestamp()
  );
}

async function applyStatus(interaction, status) {
  const cfg = STATUS[status];
  if (!cfg) {
    return { ok: false, message: "❌ Status inválido." };
  }

  const stage = await resolveStage(interaction.guild);
  if (!stage) {
    return {
      ok: false,
      message: [
        "❌ Não encontrei o canal de **RP Status**.",
        "",
        "Configure **Palco / RP** na Dashboard/Personalização da Nexora ou defina `RP_STAGE_CHANNEL_ID` no Railway.",
        "O canal precisa ser do tipo **Palco (Stage)**."
      ].join("\n")
    };
  }

  await stage.setName(
    cfg.channelName,
    `RP Status alterado por ${interaction.user?.tag || interaction.user?.id || "Staff"}`
  );

  return { ok: true, stage, embed: resultEmbed(status, stage) };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("rpstatus")
    .setDescription("Abre o controle de status do RP.")
    .addStringOption(option =>
      option
        .setName("status")
        .setDescription("Opcional: altere o status imediatamente.")
        .setRequired(false)
        .addChoices(
          { name: "🟢 ON RP", value: "online" },
          { name: "🟡 LIVRE", value: "livre" },
          { name: "🔴 OFF RP", value: "offline" }
        )
    ),

  async execute(interaction) {
    try {
      if (!canChangeStatus(interaction.member)) {
        return interaction.reply({
          content: "❌ Você não tem permissão para alterar o status do RP.",
          flags: MessageFlags.Ephemeral
        });
      }

      const requested = interaction.options.getString("status");

      if (!requested) {
        const stage = await resolveStage(interaction.guild);
        return interaction.reply({
          embeds: [panelEmbed(stage)],
          components: [statusRow(inferStatus(stage))],
          flags: MessageFlags.Ephemeral
        });
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await applyStatus(interaction, requested);

      if (!result.ok) {
        return interaction.editReply({ content: result.message, components: [] });
      }

      return interaction.editReply({
        embeds: [result.embed],
        components: [statusRow(requested)]
      });
    } catch (error) {
      console.error("[RPSTATUS] Erro inesperado:", error);
      const message = "❌ Não consegui alterar o status do RP. Verifique se o bot possui **Gerenciar Canais** e acesso ao Palco.";

      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content: message, embeds: [], components: [] }).catch(() => {});
      }

      return interaction.reply({
        content: message,
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
    }
  },

  async handleButton(interaction) {
    const id = String(interaction.customId || "");
    if (!id.startsWith(`${PREFIX}:set:`)) return false;

    if (!canChangeStatus(interaction.member)) {
      await interaction.reply({
        content: "❌ Você não tem permissão para alterar o status do RP.",
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
      return true;
    }

    const status = id.split(":")[2];
    if (!STATUS[status]) {
      await interaction.reply({
        content: "❌ Status inválido.",
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
      return true;
    }

    try {
      await interaction.deferUpdate();
      const result = await applyStatus(interaction, status);

      if (!result.ok) {
        await interaction.editReply({
          content: result.message,
          embeds: [],
          components: [statusRow(null)]
        }).catch(() => {});
        return true;
      }

      await interaction.editReply({
        content: null,
        embeds: [result.embed],
        components: [statusRow(status)]
      }).catch(() => {});
      return true;
    } catch (error) {
      console.error("[RPSTATUS] Erro no botão:", error);
      await interaction.editReply({
        content: "❌ Não consegui alterar o status. Verifique a permissão **Gerenciar Canais** do bot.",
        embeds: [],
        components: [statusRow(null)]
      }).catch(() => {});
      return true;
    }
  }
};
