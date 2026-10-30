const { EmbedBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const PRODUCT = require("../config/product");
const { getGuildConfig, hexToInt } = require("./guild-customization");

const FALLBACK_THEME = Object.freeze({
  primary: "#5865F2",
  secondary: "#111827",
  success: "#57F287",
  warning: "#FEE75C",
  error: "#ED4245"
});

function getGuildTheme(guildId) {
  const cfg = getGuildConfig(guildId);
  return {
    primary: cfg.theme?.primary || FALLBACK_THEME.primary,
    secondary: cfg.theme?.secondary || FALLBACK_THEME.secondary,
    success: cfg.theme?.success || FALLBACK_THEME.success,
    warning: cfg.theme?.warning || FALLBACK_THEME.warning,
    error: cfg.theme?.error || FALLBACK_THEME.error,
    logoUrl: cfg.theme?.logoUrl || "",
    bannerUrl: cfg.theme?.bannerUrl || "",
    thumbnailUrl: cfg.theme?.thumbnailUrl || "",
    currencyEmoji: cfg.theme?.currencyEmoji || "",
    pointsEmoji: cfg.theme?.pointsEmoji || ""
  };
}

function getGuildBranding(guildId) {
  const cfg = getGuildConfig(guildId);
  return {
    product: PRODUCT,
    botName: cfg.identity?.botNickname || PRODUCT.name,
    community: cfg.identity?.brandName || "Sua comunidade",
    universe: cfg.identity?.schoolName || "Seu universo",
    footer: cfg.identity?.footer || PRODUCT.defaultFooter,
    labels: cfg.labels || {},
    theme: getGuildTheme(guildId)
  };
}

function resolveColor(guildId, kind = "primary") {
  const theme = getGuildTheme(guildId);
  const key = kind === "danger" ? "error" : kind;
  return hexToInt(theme[key] || theme.primary, hexToInt(FALLBACK_THEME.primary));
}

function createEmbed(guildId, options = {}) {
  const branding = getGuildBranding(guildId);
  const embed = new EmbedBuilder()
    .setColor(resolveColor(guildId, options.kind || "primary"));

  if (options.title) embed.setTitle(String(options.title).slice(0, 256));
  if (options.description) embed.setDescription(String(options.description).slice(0, 4096));
  if (Array.isArray(options.fields) && options.fields.length) embed.addFields(options.fields.slice(0, 25));
  if (options.thumbnail !== false && (options.thumbnail || branding.theme.thumbnailUrl || branding.theme.logoUrl)) {
    embed.setThumbnail(options.thumbnail || branding.theme.thumbnailUrl || branding.theme.logoUrl);
  }
  if (options.image || (options.useBanner && branding.theme.bannerUrl)) {
    embed.setImage(options.image || branding.theme.bannerUrl);
  }
  if (options.timestamp) embed.setTimestamp();
  if (options.footer !== false) {
    embed.setFooter({ text: String(options.footer || branding.footer).slice(0, 2048) });
  }
  return embed;
}

const createSuccessEmbed = (guildId, title, description, options = {}) => createEmbed(guildId, { ...options, kind: "success", title, description });
const createErrorEmbed = (guildId, title, description, options = {}) => createEmbed(guildId, { ...options, kind: "error", title, description });
const createWarningEmbed = (guildId, title, description, options = {}) => createEmbed(guildId, { ...options, kind: "warning", title, description });
const createInfoEmbed = (guildId, title, description, options = {}) => createEmbed(guildId, { ...options, kind: "primary", title, description });
const createPanelEmbed = (guildId, title, description, options = {}) => createEmbed(guildId, { ...options, kind: "primary", title, description });

function createButton(customId, label, style = ButtonStyle.Secondary, emoji = null) {
  const button = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
  if (emoji) button.setEmoji(emoji);
  return button;
}

module.exports = {
  FALLBACK_THEME,
  getGuildTheme,
  getGuildBranding,
  resolveColor,
  createEmbed,
  createSuccessEmbed,
  createErrorEmbed,
  createWarningEmbed,
  createInfoEmbed,
  createPanelEmbed,
  createButton
};
