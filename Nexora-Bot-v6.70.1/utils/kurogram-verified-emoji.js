"use strict";

const { getGuildConfig } = require("./guild-customization");
const DEFAULT_VERIFIED_EMOJI = "☑️";

/**
 * Accept either a Discord custom emoji (e.g. <:verificado:123...>) or a compact
 * Unicode emoji. Custom badges require the actual emoji ID, not a screenshot.
 * A single guild may override the global environment default.
 */
function getKurogramVerifiedEmoji(guildId) {
  let raw = "";
  try { raw = getGuildConfig(guildId)?.socialSettings?.verifiedEmoji || ""; } catch {}
  raw = String(raw || process.env.KUROGRAM_VERIFIED_EMOJI || "").trim();
  if (/^<a?:[a-zA-Z0-9_]{2,32}:\d{17,22}>$/.test(raw)) return raw;
  if (raw && [...raw].length <= 8 && !/[<>\r\n]/.test(raw)) return raw;
  return DEFAULT_VERIFIED_EMOJI;
}

module.exports = { getKurogramVerifiedEmoji, DEFAULT_VERIFIED_EMOJI };
