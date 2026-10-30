const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const PRODUCT = require("../config/product");
const { getGuildConfig, hexToInt } = require("../utils/guild-customization");

module.exports = {
  data: new SlashCommandBuilder().setName("bot").setDescription("Veja informações e status da plataforma.").setDMPermission(false),
  async execute(interaction) {
    const cfg = getGuildConfig(interaction.guildId);
    const active = Object.values(cfg.modules || {}).filter(Boolean).length;
    const total = Object.keys(cfg.modules || {}).length;
    const fields = [
      { name: "Versão", value: `v${PRODUCT.version}`, inline: true },
      { name: "Módulos", value: `${active}/${total} ativos`, inline: true },
      { name: "Servidor", value: interaction.guild?.name || "Servidor atual", inline: true },
      { name: "Produto", value: `${PRODUCT.description}\n\n${PRODUCT.slogan}`, inline: false }
    ];
    if (PRODUCT.website) fields.push({ name: "Site", value: PRODUCT.website, inline: true });
    if (PRODUCT.docsUrl) fields.push({ name: "Documentação", value: PRODUCT.docsUrl, inline: true });
    if (PRODUCT.supportUrl) fields.push({ name: "Suporte", value: PRODUCT.supportUrl, inline: true });

    const embed = new EmbedBuilder()
      .setColor(hexToInt(cfg.theme?.primary || "#5865F2"))
      .setTitle(PRODUCT.displayName)
      .setDescription(PRODUCT.slogan)
      .addFields(fields)
      .setFooter({ text: cfg.identity?.footer || PRODUCT.defaultFooter });

    if (cfg.theme?.logoUrl) embed.setThumbnail(cfg.theme.logoUrl);
    if (cfg.theme?.bannerUrl) embed.setImage(cfg.theme.bannerUrl);
    return interaction.reply({ embeds: [embed] });
  }
};
