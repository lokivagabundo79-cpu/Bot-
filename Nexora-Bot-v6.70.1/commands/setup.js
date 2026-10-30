const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const PRODUCT = require("../config/product");
const auditDb = require("../systems/audit/database");
const { getGuildConfig, updateGuildConfig, canCustomize, hexToInt } = require("../utils/guild-customization");
const { PRESETS, applyPreset } = require("../utils/presets");

const PREFIX = "nsetup";

function denied(interaction) {
  if (!interaction.guildId) return "Este comando só pode ser usado dentro de um servidor.";
  if (!canCustomize(interaction.member)) return "Você precisa de **Gerenciar Servidor** ou **Administrador** para executar o setup.";
  return null;
}

function setupEmbed(guildId) {
  const cfg = getGuildConfig(guildId);
  return new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary || "#5865F2"))
    .setTitle(`Configuração inicial • ${PRODUCT.name}`)
    .setDescription([
      "Prepare o servidor em poucos passos e depois refine tudo pelo painel de personalização.",
      "",
      "**Configuração rápida**",
      "Escolha um preset e receba uma base pronta, sem bloquear alterações futuras.",
      "",
      "**Configuração avançada**",
      "Abre a central completa para identidade, aparência, sistemas, canais, cargos e termos.",
      "",
      cfg.product?.setupCompleted
        ? `Status: **configurado** • preset atual: **${PRESETS[cfg.product?.setupPreset]?.name || "Custom"}**`
        : "Status: **aguardando configuração**"
    ].join("\n"))
    .setFooter({ text: PRODUCT.defaultFooter });
}

function setupComponents() {
  const presetMenu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:preset`)
    .setPlaceholder("Escolha uma configuração rápida")
    .addOptions(Object.entries(PRESETS).map(([value, preset]) => ({
      value,
      label: preset.name,
      description: preset.description.slice(0, 100)
    })));

  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:advanced`).setLabel("Configuração avançada").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${PREFIX}:finish`).setLabel("Concluir setup").setStyle(ButtonStyle.Success)
  );

  return [new ActionRowBuilder().addComponents(presetMenu), actions];
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Configure a identidade e os sistemas deste servidor.")
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  skipGlobalLog: true,

  async execute(interaction) {
    const error = denied(interaction);
    if (error) return interaction.reply({ content: `❌ ${error}`, flags: MessageFlags.Ephemeral });
    return interaction.reply({ embeds: [setupEmbed(interaction.guildId)], components: setupComponents(), flags: MessageFlags.Ephemeral });
  },

  async handleButton(interaction) {
    const id = String(interaction.customId || "");
    if (!id.startsWith(`${PREFIX}:`)) return false;
    const error = denied(interaction);
    if (error) {
      await interaction.reply({ content: `❌ ${error}`, flags: MessageFlags.Ephemeral });
      return true;
    }

    if (id === `${PREFIX}:advanced`) {
      const customizer = interaction.client.commands.get("customizarobot");
      if (typeof customizer?.buildPanelPayload === "function") {
        await interaction.update({
          ...customizer.buildPanelPayload(interaction.guildId),
          content: null
        });
      } else {
        await interaction.reply({
          content: "Abra **/staff → Personalizar Nexora** para acessar a configuração avançada.",
          flags: MessageFlags.Ephemeral
        });
      }
      return true;
    }

    if (id === `${PREFIX}:finish`) {
      updateGuildConfig(interaction.guildId, { product: { setupCompleted: true } });
      await interaction.update({
        embeds: [setupEmbed(interaction.guildId).setDescription("Configuração concluída. Você pode alterar qualquer item depois em **/staff → Personalizar Nexora**.")],
        components: []
      });
      return true;
    }

    return false;
  },

  async handleSelectMenu(interaction) {
    if (interaction.customId !== `${PREFIX}:preset`) return false;
    const error = denied(interaction);
    if (error) {
      await interaction.reply({ content: `❌ ${error}`, flags: MessageFlags.Ephemeral });
      return true;
    }

    const key = interaction.values?.[0];
    const preset = PRESETS[key];
    if (!preset) return false;

    const before = getGuildConfig(interaction.guildId);
    applyPreset(interaction.guildId, key);
    const after = updateGuildConfig(interaction.guildId, { product: { setupPreset: key } });
    try {
      auditDb.addConfigChange({
        guildId: interaction.guildId,
        staffId: interaction.user.id,
        actionName: `setup.preset.${key}`,
        before,
        after
      });
    } catch {}

    await interaction.update({
      embeds: [setupEmbed(interaction.guildId).setDescription([
        `Preset **${preset.name}** aplicado com sucesso.`,
        "",
        preset.description,
        "",
        "Nada foi bloqueado: todos os nomes, módulos, cores, canais e cargos continuam editáveis."
      ].join("\n"))],
      components: setupComponents()
    });
    return true;
  }
};
