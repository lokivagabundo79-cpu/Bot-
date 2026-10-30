const { getGuildConfig, hexToInt } = require('./guild-customization');

const DEFAULT_APPEARANCE = Object.freeze({
  useGlobalTheme: true,
  color: '',
  successColor: '',
  warningColor: '',
  errorColor: '',
  bannerUrl: '',
  thumbnailUrl: '',
  footer: '',
  authorName: '',
  emoji: '',
  showTimestamp: true
});

function cleanHex(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const normalized = raw.startsWith('#') ? raw : `#${raw}`;
  return /^#[0-9a-fA-F]{6}$/.test(normalized) ? normalized.toUpperCase() : '';
}

function appearanceFor(guildId, moduleKey) {
  const cfg = getGuildConfig(guildId);
  const saved = cfg.moduleAppearance?.[String(moduleKey || '')] || {};
  const style = { ...DEFAULT_APPEARANCE, ...saved };
  const global = cfg.theme || {};
  const identity = cfg.identity || {};

  const useGlobal = style.useGlobalTheme !== false;
  // v6.34.1: "Herdar tema" agora é uma herança real. Valores antigos do módulo
  // ficam preservados no banco para quando a personalização for reativada, mas
  // não conseguem mais sobrepor silenciosamente o tema global.
  return {
    ...style,
    useGlobalTheme: useGlobal,
    color: useGlobal ? (cleanHex(global.primary) || '#5865F2') : (cleanHex(style.color) || '#5865F2'),
    successColor: useGlobal ? (cleanHex(global.success) || '#57F287') : (cleanHex(style.successColor) || '#57F287'),
    warningColor: useGlobal ? (cleanHex(global.warning) || '#FEE75C') : (cleanHex(style.warningColor) || '#FEE75C'),
    errorColor: useGlobal ? (cleanHex(global.error) || '#ED4245') : (cleanHex(style.errorColor) || '#ED4245'),
    bannerUrl: String((useGlobal ? global.bannerUrl : style.bannerUrl) || '').trim(),
    thumbnailUrl: String((useGlobal ? (global.thumbnailUrl || global.logoUrl) : style.thumbnailUrl) || '').trim(),
    footer: String((useGlobal ? identity.footer : style.footer) || 'Powered by Nexora').trim(),
    authorName: String((useGlobal ? identity.brandName : style.authorName) || '').trim(),
    emoji: String(useGlobal ? '' : (style.emoji || '')).trim(),
    showTimestamp: style.showTimestamp !== false
  };
}

function moduleColor(guildId, moduleKey, tone = 'primary', fallback = 0x5865F2) {
  const style = appearanceFor(guildId, moduleKey);
  const key = tone === 'success' ? 'successColor'
    : tone === 'warning' ? 'warningColor'
      : tone === 'error' ? 'errorColor'
        : 'color';
  return hexToInt(style[key], fallback);
}

function validUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

function applyModuleAppearance(embed, guildId, moduleKey, options = {}) {
  if (!embed || !guildId || !moduleKey) return embed;
  const style = appearanceFor(guildId, moduleKey);
  const tone = options.tone || 'primary';
  const fallback = Number(options.fallbackColor || 0x5865F2);

  if (options.color !== false) embed.setColor(moduleColor(guildId, moduleKey, tone, fallback));
  if (options.banner !== false && validUrl(style.bannerUrl)) embed.setImage(style.bannerUrl);
  if (options.thumbnail !== false && validUrl(style.thumbnailUrl)) embed.setThumbnail(style.thumbnailUrl);
  if (options.footer !== false && style.footer) embed.setFooter({ text: style.footer.slice(0, 2048) });
  if (style.showTimestamp && options.timestamp !== false) embed.setTimestamp();
  return embed;
}

module.exports = {
  DEFAULT_APPEARANCE,
  cleanHex,
  appearanceFor,
  moduleColor,
  applyModuleAppearance
};
