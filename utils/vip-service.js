const {
  getGuildConfig,
  getRoleId
} = require('./guild-customization');

const vipDb = require('../systems/vip/database');

function clampInt(value, min, max, fallback = 0) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getVipConfig(guildId) {
  const cfg = getGuildConfig(guildId);
  return {
    ...cfg.vip,
    moduleEnabled: cfg.modules?.vip !== false
  };
}

function getVipRoleId(guildId) {
  const cfg = getGuildConfig(guildId);
  const direct = String(cfg.vip?.roleId || '').trim();
  if (direct) return direct;
  return getRoleId(guildId, 'vip', null);
}

function isVipEnabled(guildId) {
  const cfg = getGuildConfig(guildId);
  return cfg.modules?.vip !== false && cfg.vip?.enabled !== false;
}

function activeMembership(guildId, userId) {
  if (!guildId || !userId || !isVipEnabled(guildId)) return null;
  return vipDb.getActiveMembership(guildId, userId);
}

function getVipPlanForUser(guildId, userId) {
  const membership = activeMembership(guildId, userId);
  if (!membership) return { membership:null, plan:null };
  const plan = membership.planId ? vipDb.getPlan(guildId, membership.planId) : null;
  if (plan) return { membership, plan };
  const fallback = vipDb.ensureDefaultPlan(guildId, getVipConfig(guildId));
  return { membership, plan:fallback || null };
}

function getBenefitConfig(guildId, userId, benefitKey) {
  const { membership, plan } = getVipPlanForUser(guildId, userId);
  if (!membership || !plan) return { enabled:false, membership, plan, config:{} };
  const normalized = vipDb.normalizeBenefits(plan.benefits || {});
  const config = normalized[benefitKey] || { enabled:false };
  return { enabled:config.enabled !== false, membership, plan, config };
}

function hasVipBenefit(guildId, userId, benefitKey) {
  return Boolean(getBenefitConfig(guildId, userId, benefitKey).enabled);
}

function isVipMember(member) {
  if (!member?.guild?.id || !isVipEnabled(member.guild.id)) return false;
  if (activeMembership(member.guild.id, member.id)) return true;
  const roleId = getVipRoleId(member.guild.id);
  return Boolean(roleId && member.roles?.cache?.has(String(roleId)));
}

function classReasonMatches(vipConfig, reason) {
  const keywords = Array.isArray(vipConfig?.classKeywords)
    ? vipConfig.classKeywords
    : String(vipConfig?.classKeywords || '')
        .split(',')
        .map(item => item.trim())
        .filter(Boolean);

  const haystack = normalizeText(reason);
  if (!haystack) return false;

  return keywords.some(keyword => {
    const needle = normalizeText(keyword).trim();
    return needle && haystack.includes(needle);
  });
}

function shouldApplyPointBonus(vipConfig, reason) {
  const mode = String(vipConfig?.pointBonusMode || 'all').toLowerCase();
  if (mode === 'classes') return classReasonMatches(vipConfig, reason);
  return true;
}

async function resolveMember(guild, userId) {
  if (!guild || !userId) return null;
  return guild.members.cache.get(String(userId)) ||
    await guild.members.fetch(String(userId)).catch(() => null);
}

async function calculateVipPointAward(guild, userId, baseAmount, reason = '') {
  const base = Math.max(0, Number(baseAmount) || 0);
  const result = {
    base,
    bonus: 0,
    total: base,
    isVip: false,
    applied: false,
    roleId: null,
    planId: null,
    planName: null,
    reason: String(reason || '')
  };

  if (!guild?.id || !userId || base <= 0 || !isVipEnabled(guild.id)) return result;

  const member = await resolveMember(guild, userId);
  if (!member) return result;

  const { membership, plan } = getVipPlanForUser(guild.id, userId);
  const roleId = getVipRoleId(guild.id);
  result.roleId = roleId;
  result.isVip = Boolean(membership || (roleId && member.roles.cache.has(String(roleId))));
  if (!result.isVip || !membership) return result;

  const benefit = getBenefitConfig(guild.id, userId, 'pointsBonus');
  if (!benefit.enabled) return result;

  const vipConfig = getVipConfig(guild.id);
  if (!shouldApplyPointBonus(vipConfig, reason)) return result;

  result.planId = plan?.id || membership?.planId || null;
  result.planName = plan?.name || membership?.planName || null;
  const configuredBonus = plan?.pointBonus === null || plan?.pointBonus === undefined ? vipConfig.pointBonus : plan.pointBonus;
  const bonus = clampInt(configuredBonus, 0, 100, 1);
  if (bonus <= 0) return result;

  result.bonus = bonus;
  result.total = base + bonus;
  result.applied = true;
  result.reason = `${String(reason || 'Pontuação escolar')} • VIP +${bonus}`.slice(0, 500);
  return result;
}

function recordVipPointBonus(guildId, userId, award, staffId) {
  if (!award?.applied || Number(award.bonus) <= 0) return null;
  return vipDb.recordBonus(guildId, userId, {
    kind: 'academic_points',
    baseAmount: award.base,
    bonusAmount: award.bonus,
    reason: award.reason,
    staffId
  });
}

function vipModeLabel(mode) {
  return String(mode || 'all') === 'classes'
    ? 'Somente aulas (por palavras-chave)'
    : 'Toda pontuação escolar positiva';
}

function giveawayVipAdvantage(guildId, userId) {
  const benefit = getBenefitConfig(guildId, userId, 'giveawayBoost');
  if (!benefit.enabled) return { enabled:false, entries:1, bypassRequirements:false, plan:null };
  return {
    enabled:true,
    entries:clampInt(benefit.config.entries, 1, 10, 2),
    bypassRequirements:benefit.config.bypassRequirements !== false,
    plan:benefit.plan
  };
}

function kurogramVipSettings(guildId, userId) {
  const cooldown = getBenefitConfig(guildId, userId, 'kurogramCooldown');
  const badge = getBenefitConfig(guildId, userId, 'kurogramBadge');
  const customization = getBenefitConfig(guildId, userId, 'kurogramCustomization');
  const saved = vipDb.getCustomization(guildId, userId);
  return {
    active:Boolean(cooldown.membership || badge.membership || customization.membership),
    cooldownEnabled:cooldown.enabled,
    cooldownMinutes:clampInt(cooldown.config.minutes, 0, 10080, 20),
    badgeEnabled:badge.enabled,
    customizationEnabled:customization.enabled,
    customization:saved,
    membership:cooldown.membership || badge.membership || customization.membership || null,
    plan:cooldown.plan || badge.plan || customization.plan || null
  };
}

module.exports = {
  getVipConfig,
  getVipRoleId,
  isVipEnabled,
  isVipMember,
  activeMembership,
  getVipPlanForUser,
  getBenefitConfig,
  hasVipBenefit,
  giveawayVipAdvantage,
  kurogramVipSettings,
  calculateVipPointAward,
  recordVipPointBonus,
  vipModeLabel
};
