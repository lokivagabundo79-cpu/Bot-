const { MARKETPLACE_MODULES, COMMAND_MODULE_MAP } = require('../config/modules');
const { getGuildConfig } = require('./guild-customization');
const { getInstallStatus } = require('./server-installer');
const { getRecentErrors } = require('./error-handler');
const rolePermissions = require('../systems/permissions/database');
const { PERMISSIONS } = require('../systems/permissions/catalog');

const PERMISSION_BY_MODULE = Object.freeze({
  points:['points.add','points.mass','points.remove','points.set'],
  classes:['school.manage','points.add','points.mass'],
  missions:['missions.manage'], events:['events.manage','rpstatus.manage'],
  warnings:['warnings.manage'], punishments:['punishments.manage'], reports:['reports.manage'],
  approvals:['approvals.manage'], characters:['characters.manage','approvals.manage'],
  tickets:['tickets.manage'], security:['security.manage'], organizations:['world.manage'],
  gangs:['world.manage'], territories:['world.manage'], clubs:['clubs.manage'], police:['police.manage'],
  economy:['economy.manage'], business:['economy.manage'], vip:['vip.manage'], teams:['teams.manage'],
  social:['kurogram.manage'], microblog:['kurogram.manage'], messages:['messages.send']
});

function enabled(cfg, key) {
  return key === 'security' ? cfg.modules?.[key] !== false : cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true;
}

function commandsFor(key) {
  return Object.entries(COMMAND_MODULE_MAP).filter(([,moduleKey]) => moduleKey === key).map(([name])=>name);
}

function configuredPermissionCoverage(guildId, keys = []) {
  if (!keys.length) return { configured:true, roles:0, keys:[] };
  const rows = rolePermissions.listRolePermissions?.(guildId) || [];
  const configured = new Set();
  for (const row of rows) for (const key of row.permissions || []) configured.add(String(key));
  const missing = keys.filter(key => !configured.has(key));
  return { configured:missing.length === 0, roles:rows.length, keys, missing };
}

async function moduleQuality(guild, meta, cfg) {
  const isEnabled = enabled(cfg, meta.key);
  let install = null;
  if (isEnabled) {
    install = await getInstallStatus(guild, { scope:'module', moduleKey:meta.key }).catch(error => ({ healthy:false, error:String(error?.message || error) }));
  }
  const permissionKeys = PERMISSION_BY_MODULE[meta.key] || [];
  const permission = configuredPermissionCoverage(guild.id, permissionKeys);
  const appearance = cfg.moduleAppearance?.[meta.key] || null;
  const recentErrors = getRecentErrors({ guildId:guild.id, limit:60 }).filter(item => {
    const text = `${item.context || ''} ${item.message || ''}`.toLowerCase();
    return text.includes(meta.key.toLowerCase()) || commandsFor(meta.key).some(command => text.includes(command));
  }).slice(0,5);
  const missingResources = Number(install?.roles?.missing?.length || 0) + Number(install?.channels?.missing?.length || 0) + Number(install?.categories?.missing?.length || 0);
  const warnings = [];
  if (isEnabled && install && install.healthy === false) warnings.push('Há recursos do módulo faltando ou inconsistentes.');
  if (isEnabled && permissionKeys.length && !permission.configured) warnings.push('Nenhum cargo configurado cobre todas as permissões recomendadas.');
  if (recentErrors.length) warnings.push(`${recentErrors.length} erro(s) recente(s) relacionado(s) ao módulo.`);
  if (meta.legacy) warnings.push(`Módulo legado; migração recomendada para ${meta.supersededBy || 'substituto atual'}.`);
  let score = 100;
  if (isEnabled && missingResources) score -= Math.min(40, missingResources * 10);
  if (isEnabled && !permission.configured && permissionKeys.length) score -= 12;
  if (recentErrors.length) score -= Math.min(30, recentErrors.length * 8);
  if (meta.legacy) score -= 8;
  score = Math.max(0, score);
  return {
    key:meta.key, label:meta.webLabel || meta.label, emoji:meta.emoji || meta.icon || '🧩', category:meta.category || 'Sistema',
    enabled:isEnabled, legacy:Boolean(meta.legacy), supersededBy:meta.supersededBy || null, score,
    status:!isEnabled ? 'disabled' : score >= 90 ? 'healthy' : score >= 70 ? 'attention' : 'critical',
    commandCount:commandsFor(meta.key).length, commands:commandsFor(meta.key),
    permission, appearanceCustomized:Boolean(appearance && Object.keys(appearance).length),
    install:install ? { healthy:Boolean(install.healthy), missingResources, missingRoles:install.roles?.missing?.length || 0, missingChannels:install.channels?.missing?.length || 0, error:install.error || null } : null,
    recentErrors:recentErrors.map(item => ({ errorId:item.errorId || null, message:String(item.message || '').slice(0,200), at:item.at || item.createdAt || null })),
    warnings
  };
}

async function buildQualityReport(guild) {
  const cfg = getGuildConfig(guild.id);
  const modules = await Promise.all(MARKETPLACE_MODULES.map(meta => moduleQuality(guild, meta, cfg)));
  const enabledModules = modules.filter(item => item.enabled);
  const average = enabledModules.length ? Math.round(enabledModules.reduce((sum,item)=>sum+item.score,0)/enabledModules.length) : 100;
  const critical = enabledModules.filter(item => item.status === 'critical').length;
  const attention = enabledModules.filter(item => item.status === 'attention').length;
  return {
    generatedAt:Date.now(), score:average, healthy:critical === 0 && attention === 0,
    summary:{ total:modules.length, enabled:enabledModules.length, healthy:enabledModules.filter(item=>item.status==='healthy').length, attention, critical, disabled:modules.filter(item=>!item.enabled).length },
    modules
  };
}

module.exports = { buildQualityReport, PERMISSION_BY_MODULE };
