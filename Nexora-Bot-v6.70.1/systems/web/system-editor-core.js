'use strict';
const crypto = require('node:crypto');
const DEFAULTS = Object.freeze({
  useGlobalTheme: true, color: '', successColor: '', warningColor: '', errorColor: '',
  bannerUrl: '', thumbnailUrl: '', footer: '', authorName: '', emoji: '', showTimestamp: true
});
const FIELDS = Object.keys(DEFAULTS);
function validateAppearance(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Aparência inválida.');
  const invalidKeys = Object.keys(value).filter(key => !FIELDS.includes(key));
  if (invalidKeys.length) throw new Error('Campo de aparência não suportado: ' + invalidKeys.join(', '));
  const out = { ...DEFAULTS };
  for (const key of FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    const v = value[key];
    if (['useGlobalTheme', 'showTimestamp'].includes(key)) {
      if (typeof v !== 'boolean') throw new Error(`${key} precisa ser verdadeiro ou falso.`);
      out[key] = v;
    } else if (/Color$/.test(key) || key === 'color') {
      if (typeof v !== 'string' || (v.trim() && !/^#[0-9a-f]{6}$/i.test(v.trim()))) throw new Error(`Cor inválida em ${key}. Use #RRGGBB.`);
      out[key] = v.trim().toUpperCase();
    } else if (key === 'bannerUrl' || key === 'thumbnailUrl') {
      if (typeof v !== 'string' || v.length > 1500) throw new Error('URL de imagem inválida.');
      const raw = v.trim();
      if (raw) {
        let url;
        try { url = new URL(raw); } catch { throw new Error('URL de imagem inválida.'); }
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname) throw new Error('Use uma URL pública HTTP(S) válida.');
      }
      out[key] = raw;
    } else {
      const limit = key === 'footer' ? 300 : key === 'authorName' ? 120 : 20;
      if (typeof v !== 'string' || v.length > limit || /[\u0000-\u001F\u007F]/.test(v)) throw new Error(`Texto inválido em ${key}.`);
      out[key] = v.trim();
    }
  }
  return out;
}
function stableAppearance(value) {
  // Mesmo formato de comparação para dados antigos e novos. Um ajuste feito
  // por outra rota também invalida o rascunho antigo antes da publicação.
  return validateAppearance(Object.fromEntries(FIELDS.filter(k => value && Object.hasOwn(value, k)).map(k => [k, value[k]])));
}
function appearanceHash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(stableAppearance(value))).digest('hex');
}
module.exports = { DEFAULTS, FIELDS, validateAppearance, stableAppearance, appearanceHash };
