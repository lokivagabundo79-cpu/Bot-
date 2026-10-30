// Discord aceita emoji unicode real ou ID/nome de emoji customizado.
// Alguns símbolos tipográficos (ex.: ↻) parecem emoji, mas geram COMPONENT_INVALID_EMOJI.
const FALLBACK = '🔹';

function isCustomEmoji(value) {
  return /^<a?:[A-Za-z0-9_]{2,32}:\d{15,22}>$/.test(String(value || '').trim());
}

function isLikelyUnicodeEmoji(value) {
  const text = String(value || '').trim();
  if (!text || text.length > 12) return false;
  try {
    return /\p{Extended_Pictographic}/u.test(text);
  } catch {
    return /[\u{1F000}-\u{1FAFF}]/u.test(text);
  }
}

function safeComponentEmoji(value, fallback = FALLBACK) {
  const text = String(value || '').trim();
  if (isCustomEmoji(text) || isLikelyUnicodeEmoji(text)) return text;
  return fallback || null;
}

module.exports = { safeComponentEmoji, isCustomEmoji, isLikelyUnicodeEmoji };
