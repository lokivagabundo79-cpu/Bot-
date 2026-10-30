const { EmbedBuilder } = require("discord.js");
const PRODUCT = require("../config/product");

const COLORS = Object.freeze({
  primary: 0x5865F2,
  success: 0x57F287,
  danger: 0xED4245,
  warning: 0xFEE75C,
  dark: 0x111827,
  purple: 0x9B59B6,
  gold: 0xF1C40F
});

// Compatibilidade com comandos antigos. O sistema de branding por guild ainda
// transforma a cor primária e os textos no momento do envio.
function baseEmbed(title, color = COLORS.primary) {
  return new EmbedBuilder()
    .setTitle(String(title || PRODUCT.name).slice(0, 256))
    .setColor(color);
}

function footer(embed, text = PRODUCT.defaultFooter) {
  return embed.setFooter({ text });
}

function line() {
  return "━━━━━━━━━━━━━━━━━━━━━━━━";
}

module.exports = { COLORS, baseEmbed, footer, line };
