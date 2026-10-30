const webDb = require('../systems/web/database');

const CACHE_TTL_MS = 15_000;
const cache = new Map();
let legacySeedChecked = false;

function runtimeLicenseEnforced() {
  const raw = String(process.env.NEXORA_RUNTIME_LICENSE_ENFORCEMENT ?? 'true').trim().toLowerCase();
  return !['0','false','off','dashboard-only','disabled'].includes(raw);
}

function ensureLegacySeed() {
  if (legacySeedChecked) return;
  legacySeedChecked = true;
  try { webDb.ensureLegacyLicenses(); } catch {}
}

function getRuntimeLicenseStatus(guildId, { fresh = false } = {}) {
  const id = String(guildId || '').trim();
  if (!id) return { enforced: runtimeLicenseEnforced(), active: false, status: 'invalid', plan: null, expiresAt: null };
  if (!runtimeLicenseEnforced()) return { enforced: false, active: true, status: 'bypass', plan: null, expiresAt: null };
  ensureLegacySeed();
  const now = Date.now();
  const cached = cache.get(id);
  if (!fresh && cached && cached.until > now) return cached.value;
  const license = webDb.getLicense(id);
  const value = {
    enforced: true,
    active: Boolean(license?.active),
    status: license?.status || 'unlicensed',
    plan: license?.plan || null,
    expiresAt: license?.expiresAt || null
  };
  cache.set(id, { until: now + CACHE_TTL_MS, value });
  return value;
}

function hasRuntimeLicense(guildId, options) {
  return getRuntimeLicenseStatus(guildId, options).active;
}

function invalidateRuntimeLicense(guildId = null) {
  if (guildId) cache.delete(String(guildId));
  else cache.clear();
}

module.exports = { CACHE_TTL_MS, runtimeLicenseEnforced, getRuntimeLicenseStatus, hasRuntimeLicense, invalidateRuntimeLicense };
