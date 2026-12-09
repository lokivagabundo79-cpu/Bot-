const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { clientIpFromRequest } = require('../../utils/proxy-client-ip');
const { physicalBackupDue: physicalBackupDueByTime } = require('../../utils/physical-backup-schedule');
const { URL, URLSearchParams } = require('node:url');
const {
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  AttachmentBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');
const PRODUCT = require('../../config/product');
const { MARKETPLACE_MODULES, MODULE_LABELS } = require('../../config/modules');
const MODULE_META = new Map(MARKETPLACE_MODULES.map(item => [item.key, item]));
const { createDatabaseBackup, listPhysicalBackups } = require('../../utils/database-backup');
const { getRuntimeHealth } = require('../../utils/system-health');
const { recordApiRequest, getApiMetrics } = require('../../utils/runtime-metrics');
const { maintenanceStatus } = require('../../utils/maintenance');
const { buildQualityReport } = require('../../utils/module-quality');
const { logError, getRecentErrors } = require('../../utils/error-handler');
const webDb = require('./database');
const systemEditorDb = require('./system-editor-db');
const suiteDb = require('./community-suite-db');
const {renderEditorialCard,getCoverBytes,postCaption} = require('./news-editorial-card');
const NEWS_CARD_BUILD='nexora-news-card-6.75.1';
console.info('[Nexora News] Renderer ativo:',NEWS_CARD_BUILD);
const { resolveDatabasePath: newsDatabasePath } = require('../../utils/database-path');
const {applyModuleAppearance} = require('../../utils/module-appearance');
const missionBoard = require('../missions/manual-board');
const { validateAppearance: validateEditorAppearance, appearanceHash: editorAppearanceHash } = require('./system-editor-core');
const whitelistRoutes = require('./whitelist-routes');
const phoneRoutes = require('./phone-routes');
const { invalidateRuntimeLicense } = require('../../utils/license-service');
const purchases = require('./purchases');
const {
  getGuildConfig,
  saveGuildConfig,
  updateGuildConfig,
  syncGuildCommands,
  renameGuildCommands,
  clearGlobalApplicationCommands,
  normalizeHex,
  applyGuildBotProfile,
  getChannelId,
  getConfiguredCommandName,
  getNexoraDefaultCommandName,
  getCommandModule,
  toCommandName
} = require('../../utils/guild-customization');
const { isSlashVisible } = require('../../config/command-surface');
const {
  installModule,
  uninstallModuleResources,
  getInstallStatus,
  installChannelResource,
  installRoleResource,
  ROLE_DEFINITIONS,
  CATEGORY_DEFINITIONS,
  CHANNEL_DEFINITIONS,
  UNIFIED_LOG_CHANNEL_KEYS
} = require('../../utils/server-installer');
const { findEquivalentChannel, findEquivalentRole, acceptableChannelType } = require('../../utils/resource-resolver');
const supportDb = require('../nexora-hub/database');
const securityDb = require('../security/database');
const wipeService = require('./wipe-service');
const studio = require('./studio-service');
const commerceDb = require('../commerce/database');
const communityDb = require('../community/database');
const automationDb = require('../automations/database');
const activityDb = require('../activity/database');
const wrappedDb = require('../wrapped/database');
const wrappedService = require('../wrapped/service');
const classDb = require('../classes/database');
const schoolDb = require('../classes/school-database');
const schoolService = require('../classes/school-service');
const schoolProgression = require('../school-progression');
const medicalService = require('./medical-service');
const characterDb = require('../characters/database');
const organizationDb = require('../organizations/database');
const organizationDiscord = require('../organizations/discord-service');
const liveProfiles = require('../profile-live');
const profileCommand = require('../../commands/perfil');
const kurogramAdminWeb = require('../kurogram-admin/web-service');
const kurogramCommand = require('../../commands/kurogram');
const kurogramNext = require('../kurogram-next/database');
const kurogramNextWorker = require('../kurogram-next/worker');
const { calculateVipPointAward, recordVipPointBonus } = require('../../utils/vip-service');
const vipDb = require('../vip/database');
const vipSystem = require('../vip/service');
const vipBenefits = require('../vip/benefits');
const clubProposalSystem = require('../../commands/clube');
const punishmentSystem = require('../../commands/punir');
const reportSystem = require('../../commands/denuncia');
const rolePermissionDb = require('../permissions/database');
const { GROUPS: ROLE_PERMISSION_GROUPS, PRESETS: ROLE_PERMISSION_PRESETS, PERMISSIONS: ROLE_PERMISSION_LIST, PERMISSION_KEYS: ROLE_PERMISSION_KEYS, CRITICAL_KEYS: ROLE_PERMISSION_CRITICAL_KEYS, sanitizePermissions: sanitizeRolePermissions } = require('../permissions/catalog');

const MODULE_KEYS = MARKETPLACE_MODULES.map(item => item.key);

const CENTRAL_LOG_KEYS = new Set(UNIFIED_LOG_CHANNEL_KEYS || []);
const CHANNEL_GROUPS = {
  category_nexora: 'Nexora', nexora_news: 'Nexora', nexora_bugs: 'Nexora', nexora_questions: 'Nexora', nexora_ideas: 'Nexora', nexora_features: 'Nexora', nexora_resources: 'Nexora', nexora_logs: 'Nexora',
  category_information: 'Informações', announcements: 'Informações', suggestions: 'Informações', giveaways: 'Informações', welcome_entry: 'Informações', welcome_exit: 'Informações', rp_stage: 'Informações', whitelist_panel: 'Informações', reports_panel: 'Informações',
  category_systems: 'Sistemas RP', characters: 'Sistemas RP', whitelist_forum: 'Sistemas RP', nursing_forum: 'Sistemas RP', missions_board: 'Sistemas RP', special_source: 'Sistemas RP',
  category_social: 'Social', social: 'Social', social_extra: 'Social', microblog: 'Social', microblog_extra: 'Social',
  category_staff: 'Staff', missions_review: 'Staff', ban_reports: 'Staff', punishments_forum: 'Staff', reports_forum: 'Staff', inactivity: 'Staff',
  ticket_category: 'Tickets', ticket_panel: 'Tickets',
  clubs_category: 'Clubes',
  police_category: 'Polícia', police_announcements: 'Polícia', police_reports: 'Polícia', police_wanted: 'Polícia', police_seizures: 'Polícia', police_arrests: 'Polícia', police_panel: 'Polícia'
};


const ROLE_GROUPS = {
  admin: 'Nexora', staff: 'Nexora', member: 'Nexora', updates: 'Nexora', all_commands: 'Nexora',
  approved: 'Whitelist', pending: 'Whitelist',
  vip: 'Comunidade',
  professor: 'Escola', year_1: 'Escola', year_2: 'Escola', year_3: 'Escola',
  world_manager: 'RP & Gestão', economy_manager: 'RP & Gestão', business_manager: 'RP & Gestão', mission_manager: 'RP & Gestão',
  medical: 'Enfermaria',
  police: 'Polícia', prisoner: 'Polícia',
  leader: 'Gangues', club_leader: 'Clubes', social_admin: 'Social', territory_ticket_view: 'Territórios',
  blessing_manager: 'RP & Gestão', ticket_support: 'Tickets'
};

const ROLE_LABEL_OVERRIDES = {
  admin: 'Administração',
  staff: 'Staff',
  member: 'Membro / Autorole',
  updates: 'Atualizações',
  approved: 'Aprovado',
  pending: 'Pendente',
  vip: 'VIP',
  professor: 'Professor',
  all_commands: 'Gerência do Bot',
  world_manager: 'Gerência de Mundo',
  economy_manager: 'Gerência Econômica',
  business_manager: 'Gerência Empresarial',
  mission_manager: 'Gerência de Missões',
  medical: 'Equipe Médica / Enfermaria',
  police: 'Polícia',
  prisoner: 'Prisioneiro',
  leader: 'Líder de Gangue',
  club_leader: 'Líder de Clube',
  social_admin: 'Admin Social',
  territory_ticket_view: 'Gestão de Territórios',
  blessing_manager: 'Gerência de Bênçãos',
  ticket_support: 'Suporte / Tickets',
  year_1: '1º Ano',
  year_2: '2º Ano',
  year_3: '3º Ano'
};

const CHANNEL_LABEL_OVERRIDES = {
  nexora_logs: 'Logs centralizados',
  social: 'Rede social',
  social_extra: 'Rede social extra',
  microblog: 'Microblog',
  microblog_extra: 'Microblog extra',
  characters: 'Personagens / fichas RP',
  whitelist_forum: 'Whitelist / análise',
  whitelist_panel: 'Painel da whitelist',
  nursing_forum: 'Prontuários / Enfermaria',
  missions_board: 'Quadro de missões',
  missions_review: 'Revisão de missões',
  ticket_panel: 'Painel de tickets',
  ticket_category: 'Categoria de tickets',
  rp_stage: 'Palco / RP Status',
  ban_reports: 'Denúncias / Banimentos',
  punishments_forum: 'Fórum de Punições', reports_panel: 'Painel de Denúncias', reports_forum: 'Fórum de Denúncias',
  special_source: 'Canal especial'
};

function definitionModules(def) {
  if (def?.module) return [String(def.module)];
  if (Array.isArray(def?.modulesAny)) return def.modulesAny.map(String);
  return [];
}

function channelDefinitionKind(def) {
  if (!def || def.type === undefined || def.type === ChannelType.GuildCategory) return 'category';
  if (def.type === ChannelType.GuildStageVoice) return 'stage';
  if (def.type === ChannelType.GuildForum) return 'forum';
  return 'text';
}

function channelDisplayLabel(def) {
  return CHANNEL_LABEL_OVERRIDES[def.key]
    || String(def.name || def.key).replace(/^[^\p{L}\p{N}]+/u, '').replace(/・/g, ' ').trim();
}

function webChannelDefinitions(cfg) {
  const defs = [...CATEGORY_DEFINITIONS, ...CHANNEL_DEFINITIONS];
  return defs.filter(def => {
    if (CENTRAL_LOG_KEYS.has(def.key) && def.key !== 'nexora_logs') return false;
    return true;
  }).map(def => {
    const modules = definitionModules(def);
    const active = def.core === true || modules.length === 0 || modules.some(key => cfg.modules?.[key] === true && (key === 'security' || cfg.moduleOptIn?.[key] === true));
    return {
      key: def.key,
      label: channelDisplayLabel(def),
      defaultName: def.name,
      group: CHANNEL_GROUPS[def.key] || (def.core ? 'Nexora' : 'Outros'),
      kind: channelDefinitionKind(def),
      module: modules[0] || null,
      modules,
      active,
      policy: def.policy || (def.type === ChannelType.GuildCategory ? 'category' : 'interactive')
    };
  });
}

function allChannelPayload(guild) {
  return [...guild.channels.cache.values()]
    .filter(channel => !channel?.isThread?.())
    .sort((a, b) => (a.rawPosition || 0) - (b.rawPosition || 0))
    .slice(0, 250)
    .map(channel => ({
      id: channel.id,
      name: channel.name,
      type: channel.type,
      parentId: channel.parentId || null,
      kind: channel.type === ChannelType.GuildCategory ? 'category' : channel.type === ChannelType.GuildStageVoice ? 'stage' : channel.type === ChannelType.GuildForum ? 'forum' : 'text'
    }));
}

function channelBindingsPayload(guild, cfg) {
  return webChannelDefinitions(cfg).map(def => {
    const channelId = String(cfg.channels?.[def.key] || '');
    const channel = channelId ? guild.channels.cache.get(channelId) : null;
    return {
      ...def,
      channelId,
      channelName: channel?.name || null,
      exists: Boolean(channel)
    };
  });
}

function channelDefinitionMap(cfg) {
  return new Map(webChannelDefinitions(cfg).map(item => [item.key, item]));
}

function rawDefinitionByKey(key) {
  return CATEGORY_DEFINITIONS.find(def => def.key === key) || CHANNEL_DEFINITIONS.find(def => def.key === key) || null;
}

function isChannelCompatible(channel, def) {
  if (!channel || !def) return false;
  if (def.type === undefined || def.type === ChannelType.GuildCategory) return channel.type === ChannelType.GuildCategory;
  return acceptableChannelType(channel, def.type, def.fallbackType);
}


function webRoleDefinitions(cfg) {
  return ROLE_DEFINITIONS
    .filter(def => !String(def.key || '').startsWith('class_'))
    .map(def => {
      const modules = definitionModules(def);
      const active = def.core === true || modules.length === 0 || modules.some(key => cfg.modules?.[key] === true && (key === 'security' || cfg.moduleOptIn?.[key] === true));
      return {
        key: def.key,
        label: ROLE_LABEL_OVERRIDES[def.key] || String(def.name || def.key).replace(/^[^\p{L}\p{N}]+/u, '').trim(),
        defaultName: def.name,
        group: ROLE_GROUPS[def.key] || (def.core ? 'Nexora' : 'Outros'),
        module: modules[0] || null,
        modules,
        active,
        dynamic: false,
        requiresEditable: ['member','vip','approved','pending','prisoner','year_1','year_2','year_3'].includes(def.key)
      };
    });
}

function roleBindingsPayload(guild, cfg) {
  const staticBindings = webRoleDefinitions(cfg).map(def => {
    const roleId = String(cfg.roles?.[def.key] || '');
    const role = roleId ? guild.roles.cache.get(roleId) : null;
    return {
      ...def,
      roleId,
      roleName: role?.name || null,
      exists: Boolean(role),
      editable: Boolean(role?.editable)
    };
  });

  schoolService.ensureDefaults(guild);
  const classBindings = schoolDb.listClasses(guild.id, { activeOnly: true }).map(item => {
    const roleId = String(item.roleId || '');
    const role = roleId ? guild.roles.cache.get(roleId) : null;
    return {
      key: `school_class:${item.id}`,
      label: item.name,
      defaultName: `🏫 ${item.name}`,
      group: 'Turmas',
      module: 'classes',
      modules: ['classes'],
      active: Boolean(cfg.modules?.classes === true),
      dynamic: true,
      classId: item.id,
      year: item.year,
      roomName: item.roomName || '',
      roleId,
      roleName: role?.name || null,
      exists: Boolean(role),
      editable: Boolean(role?.editable),
      requiresEditable: true
    };
  });

  return [...staticBindings, ...classBindings];
}

function roleDefinitionMap(cfg) {
  return new Map(webRoleDefinitions(cfg).map(item => [item.key, item]));
}

function rawRoleDefinitionByKey(key) {
  return ROLE_DEFINITIONS.find(def => def.key === key) || null;
}

function unifiedLogPatch(channelId) {
  const patch = {};
  for (const key of UNIFIED_LOG_CHANNEL_KEYS || []) patch[key] = String(channelId || '');
  return patch;
}

const API_SECURITY_HEADERS = Object.freeze({
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'cross-origin-resource-policy': 'same-site',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
});

function json(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...API_SECURITY_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers
  });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(302, {
    ...API_SECURITY_HEADERS,
    location,
    'cache-control': 'no-store'
  });
  res.end();
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = Number(status);
  error.expose = true;
  return error;
}

function readBody(req, limit = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    let exceeded = false;
    const chunks = [];
    req.on('data', chunk => {
      if (exceeded) return;
      total += chunk.length;
      if (total > limit) {
        exceeded = true;
        chunks.length = 0;
        // Não destruir a conexão: o chamador precisa conseguir responder HTTP 413
        // em vez de fazer o navegador receber 'Network error' / Cloudflare 502.
        reject(httpError(413, 'Payload muito grande.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(httpError(400, 'JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

function publicBaseUrl() {
  const explicit = String(process.env.NEXORA_PUBLIC_URL || '').trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const railway = String(process.env.RAILWAY_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return railway ? `https://${railway}` : '';
}

function siteUrl() {
  return String(process.env.NEXORA_SITE_URL || '').trim().replace(/\/$/, '');
}

function normalizeOrigin(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try { return new URL(raw).origin.toLowerCase(); } catch { return raw.replace(/\/$/, '').toLowerCase(); }
}

function allowedOrigins() {
  const values = [siteUrl(), publicBaseUrl(), ...(process.env.CLIENT_ID ? [`https://${process.env.CLIENT_ID}.discordsays.com`] : []), process.env.NEXORA_PHONE_ACTIVITY_ORIGIN, ...String(process.env.NEXORA_ALLOWED_ORIGINS || '').split(',')]
    .map(normalizeOrigin)
    .filter(Boolean);
  return new Set(values);
}

function safeSecretEquals(received, expected) {
  const a = Buffer.from(String(received || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  return Boolean(a.length && a.length === b.length && crypto.timingSafeEqual(a, b));
}

function trustedProxyRequest(req) {
  const expected = String(process.env.NEXORA_PROXY_SECRET || '').trim();
  if (!expected) return false;
  return safeSecretEquals(req.headers['x-nexora-proxy-secret'], expected);
}

function clientIp(req) {
  return clientIpFromRequest(req, trustedProxyRequest(req));
}

function securityLog(req, pathname, reason, extra = {}) {
  const payload = {
    reason,
    ip: clientIp(req),
    method: req.method,
    path: pathname,
    origin: String(req.headers.origin || '').slice(0, 200) || null,
    ua: String(req.headers['user-agent'] || '').slice(0, 160) || null,
    ...extra
  };
  console.warn('[web][security]', JSON.stringify(payload));
}

const apiRateBuckets = new Map();
let lastRateSweep = 0;
function rateLimitPolicy(pathname, method) {
  if (pathname === '/api/license/webhook') return { limit: 20, windowMs: 60_000, key: 'webhook' };
  if (pathname.startsWith('/api/auth/')) return { limit: 40, windowMs: 10 * 60_000, key: 'auth' };
  if (pathname.startsWith('/api/public/')) return { limit: 180, windowMs: 60_000, key: 'public' };
  if (['POST','PATCH','DELETE'].includes(String(method || '').toUpperCase())) return { limit: 90, windowMs: 60_000, key: 'write' };
  return { limit: 300, windowMs: 60_000, key: 'read' };
}

function rateLimitIdentity(req, pathname) {
  // Discord proxies requests from many Activity users through shared IPs.
  // Rate-limit authenticated Phone requests per random session token instead.
  if (pathname.startsWith('/api/phone/')) {
    const token = bearer(req);
    if (token) return `phone:${crypto.createHash('sha256').update(token).digest('hex').slice(0,24)}`;
  }
  if (proxySecretRequiredPath(pathname)) {
    const token = bearer(req);
    if (token) return `session:${crypto.createHash('sha256').update(token).digest('hex').slice(0,24)}`;
  }
  return `ip:${clientIp(req)}`;
}

function enforceApiRateLimit(req, res, pathname) {
  const policy = rateLimitPolicy(pathname, req.method);
  const now = Date.now();
  const key = `${rateLimitIdentity(req, pathname)}:${policy.key}`;
  let bucket = apiRateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) bucket = { count: 0, resetAt: now + policy.windowMs };
  bucket.count += 1;
  apiRateBuckets.set(key, bucket);

  res.setHeader('x-ratelimit-limit', String(policy.limit));
  res.setHeader('x-ratelimit-remaining', String(Math.max(0, policy.limit - bucket.count)));
  res.setHeader('x-ratelimit-reset', String(Math.ceil(bucket.resetAt / 1000)));

  if (now - lastRateSweep > 5 * 60_000) {
    lastRateSweep = now;
    for (const [bucketKey, value] of apiRateBuckets) if (now > value.resetAt + 60_000) apiRateBuckets.delete(bucketKey);
  }

  if (bucket.count <= policy.limit) return true;
  const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  securityLog(req, pathname, 'rate_limit', { bucket: policy.key, retryAfter });
  json(res, 429, { ok: false, error: 'Muitas solicitações. Aguarde alguns segundos e tente novamente.' }, { 'retry-after': String(retryAfter) });
  return false;
}

function proxySecretRequiredPath(pathname) {
  if (!pathname.startsWith('/api/')) return false;
  if (pathname.startsWith('/api/public/')) return false;
  // Portal independente, autenticado por sessão Discord + permissões por servidor.
  if (pathname.startsWith('/api/whitelist/')) return false;
  // Nexora Phone usa sessão OAuth própria e valida cada guild na API.
  if (pathname.startsWith('/api/phone/')) return false;
  if (pathname.startsWith('/api/auth/discord')) return false;
  if (pathname === '/api/license/webhook') return false;
  return true;
}

function stateSecret() {
  return String(process.env.WEB_SESSION_SECRET || process.env.TOKEN || 'nexora-local-dev');
}

function signState(payload) {
  const data = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 10 * 60 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', stateSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyState(value) {
  const [data, sig] = String(value || '').split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', stateSecret()).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')); } catch { return null; }
  if (!payload?.exp || Number(payload.exp) < Date.now()) return null;
  return payload;
}

function discordRedirectUri() {
  const base = publicBaseUrl();
  return base ? `${base}/api/auth/discord/callback` : '';
}

function avatarUrl(user) {
  if (!user?.avatar) return null;
  const ext = String(user.avatar).startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
}

async function discordJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    const err = new Error(`Discord API ${response.status}`);
    err.details = data;
    throw err;
  }
  return data;
}

async function exchangeCode(code) {
  const clientId = String(process.env.CLIENT_ID || '').trim();
  const clientSecret = String(process.env.DISCORD_CLIENT_SECRET || '').trim();
  const redirectUri = discordRedirectUri();
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('OAuth do site ainda não está configurado no Railway.');
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri
  });
  return discordJson('https://discord.com/api/v10/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body
  });
}

async function oauthUser(accessToken) {
  return discordJson('https://discord.com/api/v10/users/@me', {
    headers: { authorization: `Bearer ${accessToken}` }
  });
}

async function oauthGuilds(accessToken) {
  return discordJson('https://discord.com/api/v10/users/@me/guilds', {
    headers: { authorization: `Bearer ${accessToken}` }
  });
}

async function joinSupportGuild(accessToken, userId) {
  const guildId = String(process.env.NEXORA_SUPPORT_GUILD_ID || process.env.GUILD_ID || '').trim();
  if (!guildId) throw new Error('NEXORA_SUPPORT_GUILD_ID não configurado.');
  const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${userId}`, {
    method: 'PUT',
    headers: {
      authorization: `Bot ${process.env.TOKEN}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ access_token: accessToken })
  });
  if (![201, 204].includes(response.status)) {
    const text = await response.text();
    const err = new Error(`Não consegui adicionar o usuário ao servidor de suporte (${response.status}).`);
    err.details = text;
    throw err;
  }
  return guildId;
}

function bearer(req) {
  const value = String(req.headers.authorization || '');
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match?.[1] || '';
}

function getSession(req) {
  const token = bearer(req);
  return token ? webDb.getSession(token) : null;
}

const TEAM_PERMISSION_KEYS = ['whitelist','modules','channels','autorole','security','tickets','welcome','messages','customization','studio','commerce','vip','community','automations','activity','classes','medical','organizations','clubs','punishments','reports','permissions','team','journalism','sports'];
const TEAM_ROLE_DEFAULTS = {
  subowner: [...TEAM_PERMISSION_KEYS],
  admin: ['whitelist','modules','channels','autorole','security','tickets','welcome','messages','customization','studio','commerce','vip','community','automations','activity','classes','medical','organizations','clubs','punishments','reports','permissions','journalism','sports'],
  moderator: ['autorole','tickets','welcome','punishments','reports'],
  viewer: []
};

function oauthGuildMembership(session, guildId) {
  return (session?.guilds || []).find(g => String(g.id) === String(guildId)) || null;
}

function oauthCanManageGuild(session, guildId) {
  const item = oauthGuildMembership(session, guildId);
  if (!item) return false;
  try {
    const p = BigInt(item.permissions || '0');
    return (p & BigInt(PermissionFlagsBits.Administrator)) !== 0n || (p & BigInt(PermissionFlagsBits.ManageGuild)) !== 0n;
  } catch { return false; }
}

function sanitizeTeamPermissions(role, permissions) {
  const base = TEAM_ROLE_DEFAULTS[String(role || 'viewer')] || [];
  const source = Array.isArray(permissions) ? permissions : base;
  return [...new Set(source.map(String).filter(value => TEAM_PERMISSION_KEYS.includes(value)))];
}

function guildAccess(session, guildId, guild = null) {
  const id = String(session?.userId || '');
  const targetGuild = guild || null;
  if (!id) return { allowed: false, role: null, permissions: [], owner: false, source: null };

  // Os proprietários globais da NEXORA podem prestar suporte em qualquer servidor
  // onde o bot esteja instalado, mesmo sem fazer parte da guild no Discord.
  if (targetGuild && isSiteOwner(id)) {
    return { allowed: true, role: 'nexora_owner', permissions: [...TEAM_PERMISSION_KEYS], owner: true, source: 'nexora_owner' };
  }

  const membership = oauthGuildMembership(session, guildId);
  if (!membership) return { allowed: false, role: null, permissions: [], owner: false, source: null };

  const license = webDb.getLicense(guildId);
  const isOwner = Boolean(targetGuild && String(targetGuild.ownerId) === id);
  const isLicensedOwner = Boolean(license?.customerDiscordId && String(license.customerDiscordId) === id);
  if (isOwner || isLicensedOwner) {
    return { allowed: true, role: 'owner', permissions: [...TEAM_PERMISSION_KEYS], owner: true, source: isOwner ? 'discord_owner' : 'license_owner' };
  }

  const team = webDb.getGuildTeamMember(guildId, id);
  if (team?.active) {
    const permissions = sanitizeTeamPermissions(team.role, team.permissions);
    return { allowed: true, role: team.role, permissions, owner: false, source: 'team' };
  }

  // Líderes e vice-líderes de Organizações ganham acesso somente à central
  // das organizações que administram. As rotas filtram novamente por ID para
  // que esse acesso nunca permita editar grupos de terceiros.
  const managedOrganizations = organizationDb.listOrganizationsForManager(guildId, id);
  if (managedOrganizations.length) {
    return { allowed: true, role: 'organization_leader', permissions: ['organizations'], owner: false, source: 'organization_leader' };
  }

  // Professores cadastrados pelo dono ganham acesso somente à área de aulas.
  if (classDb.isTeacher(guildId, id)) {
    return { allowed: true, role: 'teacher', permissions: ['classes'], owner: false, source: 'teacher' };
  }

  // A administração do Discord, sozinha, não libera o painel web. Isso evita que
  // qualquer cargo com Administrador/Gerenciar Servidor herde acesso comercial.
  // A equipe interna do Nexora pode prestar suporte quando também estiver no servidor.
  const nexoraAdmin = adminAccess(id);
  if (nexoraAdmin.authorized) {
    return { allowed: true, role: 'nexora_admin', permissions: [...TEAM_PERMISSION_KEYS], owner: false, source: 'nexora_admin' };
  }

  return { allowed: false, role: null, permissions: [], owner: false, source: null };
}

function guildAccessPayload(access) {
  return {
    allowed: Boolean(access?.allowed),
    owner: Boolean(access?.owner),
    role: access?.role || null,
    source: access?.source || null,
    permissions: Array.isArray(access?.permissions) ? access.permissions : [],
    can: Object.fromEntries(TEAM_PERMISSION_KEYS.map(key => [key, Boolean(access?.permissions?.includes(key))]))
  };
}

function requireGuildAccess(req, res, client, guildId, permission = null) {
  const session = getSession(req);
  if (!session) {
    json(res, 401, { ok: false, error: 'Sessão inválida ou expirada.' });
    return null;
  }
  const guild = client.guilds.cache.get(String(guildId));
  if (!guild) {
    json(res, 404, { ok: false, error: 'O Nexora não está neste servidor.' });
    return null;
  }
  const access = guildAccess(session, guildId, guild);
  if (!access.allowed) {
    json(res, 403, { ok: false, error: 'Você não possui acesso ao painel deste servidor.' });
    return null;
  }
  if (permission && !access.permissions.includes(permission)) {
    json(res, 403, { ok: false, error: `Seu acesso não permite alterar ${permission === 'team' ? 'a equipe' : 'esta área'} neste servidor.` });
    return null;
  }
  return { session, guild, access };
}


function organizationCanManage(auth, organization) {
  if (!auth || !organization) return false;
  if (auth.access?.role !== 'organization_leader') return true;
  const userId = String(auth.session?.userId || '');
  return String(organization.leader_id || '') === userId || String(organization.co_leader_id || '') === userId;
}

function requireOrganizationAccess(auth, res, organizationId) {
  const organization = organizationDb.getOrganization(auth.guild.id, organizationId);
  if (!organization) {
    json(res, 404, { ok:false, error:'Organização não encontrada.' });
    return null;
  }
  if (!organizationCanManage(auth, organization)) {
    json(res, 403, { ok:false, error:'Você só pode gerenciar a sua própria organização.' });
    return null;
  }
  return organization;
}

function organizationLeaderPatch(body = {}) {
  const allowed = [
    'name','tag','description','lore','recruitmentStatus','capacity','location',
    'color','secondaryColor','logoUrl','bannerUrl','gifUrl','thumbnailUrl',
    'announcementChannelId','visibility','settings'
  ];
  return Object.fromEntries(allowed.filter(key => Object.prototype.hasOwnProperty.call(body,key)).map(key => [key,body[key]]));
}

async function organizationMemberDirectory(guild) {
  await guild.members.fetch().catch(() => null);
  return [...guild.members.cache.values()]
    .filter(member => !member.user?.bot)
    .sort((a,b) => String(a.displayName || a.user?.username || '').localeCompare(String(b.displayName || b.user?.username || ''), 'pt-BR'))
    .slice(0, 600)
    .map(member => ({
      id: member.id,
      username: member.user?.username || member.id,
      displayName: member.displayName || member.user?.globalName || member.user?.username || member.id,
      avatarUrl: member.displayAvatarURL?.({ size:64 }) || null
    }));
}

function organizationDisplayMember(guild, memberRow) {
  if (!memberRow) return null;
  const member = guild.members.cache.get(String(memberRow.user_id));
  return {
    ...memberRow,
    username: member?.user?.username || String(memberRow.user_id),
    displayName: member?.displayName || member?.user?.globalName || member?.user?.username || String(memberRow.user_id),
    avatarUrl: member?.displayAvatarURL?.({ size:64 }) || null
  };
}

async function organizationDetailPayload(guild, organizationId) {
  await guild.members.fetch().catch(() => null);
  const data = organizationDb.detail(guild.id, organizationId);
  if (!data) return null;
  const decorateUser = userId => {
    if (!userId) return null;
    const member = guild.members.cache.get(String(userId));
    return {
      id:String(userId),
      username:member?.user?.username || String(userId),
      displayName:member?.displayName || member?.user?.globalName || member?.user?.username || String(userId),
      avatarUrl:member?.displayAvatarURL?.({ size:64 }) || null
    };
  };
  return {
    ...data,
    members: data.members.map(row => organizationDisplayMember(guild,row)),
    leader: decorateUser(data.organization.leader_id),
    coLeader: decorateUser(data.organization.co_leader_id),
    advisor: decorateUser(data.organization.advisor_id),
    applications: data.applications.map(item => ({ ...item, applicant:decorateUser(item.user_id) })),
    logs: data.logs.map(item => ({ ...item, actor:decorateUser(item.actor_id), target:decorateUser(item.target_user_id) }))
  };
}

function organizationRoleValidation(guild, roleId, label) {
  const id = String(roleId || '').trim();
  if (!id) return '';
  const role = guild.roles.cache.get(id);
  if (!role || role.managed || role.id === guild.roles.everyone.id) throw new Error(`${label} inválido.`);
  return id;
}

function organizationChannelValidation(guild, channelId) {
  const id = String(channelId || '').trim();
  if (!id) return '';
  const channel = guild.channels.cache.get(id);
  if (!channel?.isTextBased?.() || channel?.isThread?.()) throw new Error('Canal de anúncios inválido.');
  return id;
}

function organizationLeadershipValidation(body = {}) {
  const entries = [
    ['leaderId', String(body.leaderId || '').trim()],
    ['coLeaderId', String(body.coLeaderId || '').trim()],
    ['advisorId', String(body.advisorId || '').trim()]
  ].filter(([, id]) => id);
  const seen = new Map();
  for (const [key, id] of entries) {
    if (seen.has(id)) throw new Error('Líder, vice-líder e orientador precisam ser pessoas diferentes.');
    seen.set(id, key);
  }
  return true;
}

async function syncOrganizationMemberRoles(guild, organization, userId, { remove = false, leader = false, includeMember = true } = {}) {
  const member = await guild.members.fetch(String(userId)).catch(() => null);
  if (!member) return { ok:false, warning:'Membro não encontrado no Discord.' };
  const ids = [includeMember ? organization.discord_member_role_id : null, leader ? organization.discord_leader_role_id : null].filter(Boolean);
  const editable = [...new Set(ids)].filter(id => guild.roles.cache.get(String(id))?.editable);
  if (!editable.length) return { ok:true, changed:0 };
  try {
    if (remove) await member.roles.remove(editable, 'Nexora • Organizações');
    else await member.roles.add(editable, 'Nexora • Organizações');
    return { ok:true, changed:editable.length };
  } catch (error) {
    return { ok:false, warning:`Não consegui sincronizar o cargo no Discord: ${error.message}` };
  }
}

function organizationSummaryRow(guildId, organization) {
  const detail = organizationDb.detail(guildId, organization.id);
  return {
    ...organization,
    memberCount: detail?.stats?.members || 0,
    activeMissions: detail?.stats?.missionsActive || 0,
    completedMissions: detail?.stats?.missionsCompleted || 0,
    pendingApplications: detail?.stats?.pendingApplications || 0
  };
}


async function organizationLeaderGuildPayload(guild) {
  const cfg = getGuildConfig(guild.id);
  const organizationEnabled = cfg.modules?.organizations === true && cfg.moduleOptIn?.organizations === true;
  return {
    id: guild.id,
    name: guild.name,
    icon: guild.iconURL({ size: 128 }) || null,
    memberCount: guild.memberCount,
    license: licensePayload(guild.id),
    channels: 0,
    rolesCount: 0,
    modules: {
      organizations: {
        key: 'organizations',
        label: MODULE_LABELS.organizations || 'Organizações',
        enabled: organizationEnabled
      }
    },
    identity: {
      brandName: cfg.identity?.brandName || 'Sua comunidade',
      schoolName: cfg.identity?.schoolName || 'Seu universo',
      primary: cfg.theme?.primary || '#5865F2'
    },
    customization: {
      theme: cfg.theme || {},
      dashboardTheme: cfg.dashboardTheme || {},
      themeEngine: cfg.themeEngine || {}
    },
    messageChannels: [],
    textChannels: [],
    roles: [],
    commands: [],
    organizationLeaderView: true
  };
}

function organizationVisibleChannels(guild, userId) {
  const member = guild.members.cache.get(String(userId || ''));
  return messageChannelPayload(guild).filter(item => {
    if (!member) return false;
    const channel = guild.channels.cache.get(String(item.id));
    try { return Boolean(channel?.permissionsFor?.(member)?.has?.(PermissionFlagsBits.ViewChannel)); }
    catch { return false; }
  });
}

function wipeAccessPayload(session, guild) {
  const userId = String(session?.userId || '');
  const discordOwner = Boolean(guild && String(guild.ownerId) === userId);
  const siteOwner = isSiteOwner(userId);
  return {
    allowed: discordOwner || siteOwner,
    discordOwner,
    siteOwner,
    reason: discordOwner ? 'discord_owner' : (siteOwner ? 'nexora_owner' : null)
  };
}

function requireWipeAccess(req, res, client, guildId) {
  const session = getSession(req);
  if (!session) {
    json(res, 401, { ok: false, error: 'Sessão inválida ou expirada.' });
    return null;
  }
  const guild = client.guilds.cache.get(String(guildId));
  if (!guild) {
    json(res, 404, { ok: false, error: 'O Nexora não está neste servidor.' });
    return null;
  }
  const access = wipeAccessPayload(session, guild);
  if (!access.allowed) {
    json(res, 403, { ok: false, error: 'Somente o dono real do servidor ou um proprietário da NEXORA pode gerenciar wipes.' });
    return null;
  }
  return { session, guild, access };
}

function rolePayload(guild) {
  const me = guild.members.me;
  const highest = me?.roles?.highest?.position ?? 0;
  return [...guild.roles.cache.values()]
    .filter(role => role.id !== guild.roles.everyone.id)
    .filter(role => !role.managed)
    .filter(role => role.position < highest)
    .sort((a, b) => b.position - a.position)
    .slice(0, 100)
    .map(role => ({ id: role.id, name: role.name, position: role.position }));
}

function permissionRolePayload(guild) {
  return [...guild.roles.cache.values()]
    .filter(role => role.id !== guild.roles.everyone.id)
    .filter(role => !role.managed)
    .sort((a, b) => b.position - a.position)
    .slice(0, 200)
    .map(role => ({
      id: role.id,
      name: role.name,
      position: role.position,
      color: role.hexColor || '#000000',
      administrator: Boolean(role.permissions?.has?.(PermissionFlagsBits.Administrator)),
      editable: Boolean(role.editable)
    }));
}

function rolePermissionCatalogPayload() {
  return {
    groups: ROLE_PERMISSION_GROUPS,
    permissionKeys: ROLE_PERMISSION_KEYS,
    criticalKeys: ROLE_PERMISSION_CRITICAL_KEYS,
    presets: Object.fromEntries(Object.entries(ROLE_PERMISSION_PRESETS).map(([key, value]) => [key, {
      label: value.label,
      description: value.description,
      permissions: sanitizeRolePermissions(value.permissions)
    }]))
  };
}


function channelPayload(guild, mode = 'text') {
  return [...guild.channels.cache.values()]
    .filter(channel => {
      if (mode === 'category') return channel.type === ChannelType.GuildCategory;
      return channel.isTextBased?.() && channel.type !== ChannelType.GuildCategory;
    })
    .sort((a, b) => (a.rawPosition || 0) - (b.rawPosition || 0))
    .slice(0, 150)
    .map(channel => ({ id: channel.id, name: channel.name, type: channel.type }));
}

function messageChannelPayload(guild) {
  return [...guild.channels.cache.values()]
    .filter(channel => channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement)
    .sort((a, b) => (a.rawPosition || 0) - (b.rawPosition || 0))
    .slice(0, 150)
    .map(channel => ({ id: channel.id, name: channel.name, type: channel.type }));
}

function unifiedLogChannelPatch(channelId = '') {
  const value = String(channelId || '');
  return Object.fromEntries((UNIFIED_LOG_CHANNEL_KEYS || []).map(key => [String(key), value]));
}

function activityRolePayload(guild) {
  return [...guild.roles.cache.values()]
    .filter(role => role.id !== guild.roles.everyone.id && !role.managed)
    .sort((a,b) => b.position - a.position)
    .slice(0, 200)
    .map(role => ({ id: role.id, name: role.name, position: role.position }));
}

function activityMemberTracked(member, cfg) {
  if (!member || member.user?.bot) return false;
  const roles = member.roles?.cache;
  if (!roles) return true;
  if ((cfg.ignoredRoleIds || []).some(id => roles.has(id))) return false;
  if ((cfg.monitoredRoleIds || []).length && !(cfg.monitoredRoleIds || []).some(id => roles.has(id))) return false;
  return true;
}

async function activityDashboardPayload(guild, url) {
  const cfg = activityDb.settings(guild.id);
  await guild.members.fetch().catch(() => null);
  activityDb.cleanupExpiredAbsences(guild.id);
  const absences = new Map(activityDb.listAbsences(guild.id).map(item => [item.userId, item]));
  const search = cleanText(url?.searchParams?.get('q') || '', 80).toLowerCase();
  const statusFilter = cleanText(url?.searchParams?.get('status') || 'all', 20);
  const rows = [];
  const counts = { active:0, attention:0, inactive:0, critical:0, removal:0, excused:0, total:0 };
  for (const member of guild.members.cache.values()) {
    if (!activityMemberTracked(member, cfg)) continue;
    const record = activityDb.ensureMember(guild.id, member.id, Date.now());
    const absence = absences.get(member.id) || null;
    const status = activityDb.statusFor(record, cfg, absence);
    counts[status.key] = (counts[status.key] || 0) + 1;
    counts.total += 1;
    const displayName = member.displayName || member.user?.globalName || member.user?.username || member.id;
    const username = member.user?.username || member.id;
    if (search && !`${displayName} ${username} ${member.id}`.toLowerCase().includes(search)) continue;
    if (statusFilter !== 'all' && status.key !== statusFilter) continue;
    rows.push({
      userId: member.id,
      username,
      displayName,
      avatarUrl: member.displayAvatarURL?.({ size:64 }) || null,
      joinedAt: member.joinedTimestamp || null,
      status: status.key,
      statusLabel: status.label,
      statusEmoji: status.emoji,
      inactiveForMs: status.inactiveForMs,
      baseAt: status.baseAt,
      lastMessageAt: record.lastMessageAt,
      lastCommandAt: record.lastCommandAt,
      lastVoiceAt: record.lastVoiceAt,
      lastActivityAt: record.lastActivityAt,
      lastRpActivityAt: record.lastRpActivityAt,
      absence,
      roleIds: [...member.roles.cache.keys()].filter(id => id !== guild.roles.everyone.id)
    });
  }
  const rank = { removal:5, critical:4, inactive:3, attention:2, excused:1, active:0 };
  rows.sort((a,b) => (rank[b.status]||0)-(rank[a.status]||0) || Number(b.inactiveForMs||0)-Number(a.inactiveForMs||0) || a.displayName.localeCompare(b.displayName,'pt-BR'));
  return {
    settings: cfg,
    stats: counts,
    members: rows.slice(0, 300),
    roles: activityRolePayload(guild),
    channels: messageChannelPayload(guild),
    totalMatched: rows.length
  };
}

function classMemberDisplay(member) {
  if (!member) return null;
  return {
    userId: String(member.id),
    username: member.user?.username || String(member.id),
    displayName: member.displayName || member.user?.globalName || member.user?.username || String(member.id),
    avatarUrl: member.displayAvatarURL?.({ size: 64 }) || null,
    roleIds: [...(member.roles?.cache?.keys?.() || [])].filter(id => id !== member.guild?.roles?.everyone?.id)
  };
}

function canManageTeachers(access) {
  return Boolean(access?.owner || (access?.role !== 'teacher' && access?.permissions?.includes('classes')));
}

function enrichClassSession(guild, session) {
  if (!session) return null;
  const teacher = guild.members.cache.get(String(session.teacherId));
  return {
    ...session,
    teacherName: teacher?.displayName || teacher?.user?.globalName || teacher?.user?.username || session.teacherId,
    attendance: (session.attendance || []).map(item => {
      const member = guild.members.cache.get(String(item.studentId));
      return {
        ...item,
        studentName: member?.displayName || member?.user?.globalName || member?.user?.username || item.studentId
      };
    })
  };
}

async function classesDashboardPayload(guild, access) {
  await guild.members.fetch().catch(() => null);
  const settings = classDb.settings(guild.id);
  const teacherRecords = classDb.listTeachers(guild.id);
  const teacherIds = new Set(teacherRecords.map(item => String(item.userId)));
  const teachers = teacherRecords.map(record => {
    const member = guild.members.cache.get(String(record.userId));
    return {
      ...record,
      username: member?.user?.username || record.userId,
      displayName: member?.displayName || member?.user?.globalName || member?.user?.username || record.userId,
      avatarUrl: member?.displayAvatarURL?.({ size: 64 }) || null,
      inGuild: Boolean(member)
    };
  });

  const members = [...guild.members.cache.values()]
    .filter(member => !member.user?.bot)
    .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'pt-BR'));

  const studentRoleId = String(settings.studentRoleId || '');
  const studentMembers = members.filter(member => {
    if (teacherIds.has(String(member.id))) return false;
    if (!studentRoleId) return true;
    return member.roles?.cache?.has(studentRoleId);
  }).slice(0, 800);

  const points = classDb.pointsForUsers(guild.id, studentMembers.map(member => member.id));
  const students = studentMembers.map(member => ({
    ...classMemberDisplay(member),
    points: Number(points.get(String(member.id)) || 0)
  }));

  const candidateTeachers = members.slice(0, 800).map(classMemberDisplay);
  const sessions = classDb.listSessions(guild.id, 30).map(session => enrichClassSession(guild, session));

  return {
    settings,
    roles: permissionRolePayload(guild),
    teachers,
    candidateTeachers,
    students,
    sessions,
    canManage: canManageTeachers(access),
    viewerIsTeacher: access?.role === 'teacher'
  };
}

async function wrappedDashboardPayload(guild) {
  await guild.members.fetch().catch(() => null);
  const settings = wrappedDb.settings(guild.id);
  const summary = await wrappedService.buildSummary(guild, { settings });
  const channels = [...guild.channels.cache.values()]
    .filter(channel => [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type))
    .sort((a, b) => (a.rawPosition || 0) - (b.rawPosition || 0))
    .map(channel => ({ id: channel.id, name: channel.name }));
  const roles = [...guild.roles.cache.values()]
    .filter(role => !role.managed && role.id !== guild.roles.everyone.id)
    .sort((a, b) => b.position - a.position)
    .map(role => ({ id: role.id, name: role.name }));
  return {
    settings,
    summary,
    channels,
    roles,
    history: wrappedDb.listPublications(guild.id, 12)
  };
}

async function schoolDashboardPayload(guild, access) {
  await guild.members.fetch().catch(() => null);
  schoolService.ensureDefaults(guild);
  const schoolSettings = schoolService.settings(guild.id);
  const academicSettings = classDb.settings(guild.id);
  const classes = schoolDb.listClasses(guild.id).map(item => {
    const role = item.roleId ? guild.roles.cache.get(String(item.roleId)) : null;
    return {
      ...item,
      roleName: role?.name || null,
      roleExists: Boolean(role),
      roleEditable: Boolean(role?.editable),
      studentCount: role ? role.members.filter(member => !member.user?.bot).size : 0
    };
  });
  const members = [...guild.members.cache.values()]
    .filter(member => !member.user?.bot)
    .filter(member => !academicSettings.studentRoleId || member.roles?.cache?.has(String(academicSettings.studentRoleId)))
    .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'pt-BR'))
    .slice(0, 1000);
  const points = classDb.pointsForUsers(guild.id, members.map(member => member.id));
  const students = members.map(member => {
    const year = schoolService.currentYear(member, schoolSettings);
    const memberClasses = schoolService.currentClasses(member, classes);
    const pointTotal = Number(points.get(String(member.id)) || 0);
    const threshold = year ? Number(schoolSettings.thresholds?.[year] || 0) : 0;
    return {
      ...classMemberDisplay(member),
      points: pointTotal,
      year,
      classIds: memberClasses.map(item => item.id),
      classId: memberClasses[0]?.id || null,
      className: memberClasses[0]?.name || null,
      eligible: Boolean(year && threshold > 0 && pointTotal >= threshold),
      threshold
    };
  });
  const assigned = students.filter(item => item.classId).length;
  const recognized = students.filter(item => item.year).length;
  return {
    settings: schoolSettings,
    academicSettings,
    roles: permissionRolePayload(guild),
    classes,
    students,
    history: schoolDb.listActions(guild.id, 40),
    metrics: {
      classes: classes.length,
      students: students.length,
      assigned,
      unassigned: Math.max(0, recognized - assigned),
      eligible: students.filter(item => item.eligible).length
    },
    canManage: canManageTeachers(access),
    viewerIsTeacher: access?.role === 'teacher'
  };
}

async function medicalDashboardPayload(guild, url) {
  await guild.members.fetch().catch(() => null);
  const q = cleanText(url?.searchParams?.get('q') || '', 100);
  const status = cleanText(url?.searchParams?.get('status') || 'all', 30);
  const cfg = getGuildConfig(guild.id);
  const records = medicalService.listAttendances(guild.id, { q: '', status, limit: 300 });
  const memberInfo = userId => {
    const member = guild.members.cache.get(String(userId));
    return {
      userId: String(userId || ''),
      displayName: member?.displayName || member?.user?.globalName || member?.user?.username || String(userId || '—'),
      username: member?.user?.username || null,
      avatarUrl: member?.displayAvatarURL?.({ size: 64 }) || null
    };
  };
  let attendances = records.map(item => ({ ...item, patient: memberInfo(item.patient_user_id), attendant: memberInfo(item.attendant_user_id) }));
  if (q) {
    const needle = q.toLowerCase();
    attendances = attendances.filter(item => `${item.id} ${item.character_name || ''} ${item.patient_user_id || ''} ${item.patient?.displayName || ''} ${item.patient?.username || ''} ${item.incident_description || ''}`.toLowerCase().includes(needle));
  }
  attendances = attendances.slice(0, 160);
  const members = [...guild.members.cache.values()]
    .filter(member => !member.user?.bot)
    .sort((a,b) => (a.displayName || '').localeCompare(b.displayName || '', 'pt-BR'))
    .slice(0, 1200)
    .map(classMemberDisplay);
  const medicalRoleId = String(cfg.roles?.medical || '');
  const medicalRole = medicalRoleId ? guild.roles.cache.get(medicalRoleId) : null;
  const forumChannelId = String(cfg.channels?.nursing_forum || '');
  const forum = forumChannelId ? guild.channels.cache.get(forumChannelId) : null;
  return {
    metrics: medicalService.metrics(guild.id), attendances, members, moduleEnabled: Boolean(cfg.modules?.medical),
    binding: {
      medicalRoleId, medicalRoleName: medicalRole?.name || null, medicalRoleExists: Boolean(medicalRole),
      forumChannelId, forumChannelName: forum?.name || null, forumChannelExists: Boolean(forum)
    }
  };
}

function enrichMedicalDetails(guild, payload) {
  if (!payload?.attendance) return payload;
  const memberInfo = userId => {
    const member = guild.members.cache.get(String(userId));
    return { userId:String(userId||''), displayName:member?.displayName || member?.user?.globalName || member?.user?.username || String(userId||'—'), username:member?.user?.username || null, avatarUrl:member?.displayAvatarURL?.({size:64}) || null };
  };
  return { ...payload, attendance:{ ...payload.attendance, patient:memberInfo(payload.attendance.patient_user_id), attendant:memberInfo(payload.attendance.attendant_user_id) } };
}

function cleanText(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

function isSensitiveAssignableRole(role) {
  if (!role || role.managed || !role.editable) return true;
  const dangerous = [PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageRoles, PermissionFlagsBits.BanMembers, PermissionFlagsBits.KickMembers];
  return dangerous.some(flag => role.permissions?.has?.(flag));
}

function cleanOptionalUrl(value) {
  const text = cleanText(value, 2000);
  if (!text) return '';
  let parsed;
  try { parsed = new URL(text); } catch { throw new Error('URL inválida.'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('A URL precisa começar com http:// ou https://');
  return parsed.toString();
}

const MESSAGE_MEDIA_MAX_BYTES = 8 * 1024 * 1024;
const MESSAGE_MEDIA_TYPES = new Map([
  ['image/gif', 'gif'],
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp']
]);

function safeMediaFilename(value, mimeType) {
  const ext = MESSAGE_MEDIA_TYPES.get(mimeType) || 'img';
  const raw = cleanText(value, 120)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = raw || `nexora-media.${ext}`;
  return /\.[a-zA-Z0-9]{2,5}$/.test(base) ? base : `${base}.${ext}`;
}

function parseMessageMediaData(value, fileName = '') {
  const raw = String(value || '');
  if (!raw) return null;
  const match = raw.match(/^data:(image\/(?:gif|png|jpeg|webp));base64,([a-zA-Z0-9+/=\r\n]+)$/i);
  if (!match) throw new Error('Arquivo de imagem inválido. Use GIF, PNG, JPG ou WEBP.');
  const mimeType = match[1].toLowerCase();
  if (!MESSAGE_MEDIA_TYPES.has(mimeType)) throw new Error('Formato de imagem não suportado.');
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buffer.length) throw new Error('O arquivo de imagem está vazio.');
  if (buffer.length > MESSAGE_MEDIA_MAX_BYTES) throw new Error('A imagem/GIF deve ter no máximo 8 MB.');
  return {
    buffer,
    mimeType,
    name: safeMediaFilename(fileName, mimeType)
  };
}


function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);
}

function mergeConfigPatch(base, patch) {
  const result = JSON.parse(JSON.stringify(base || {}));
  if (!isPlainObject(patch)) return result;
  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(result[key])) result[key] = mergeConfigPatch(result[key], value);
    else result[key] = value;
  }
  return result;
}

function studioSnapshotState(guildId) {
  const config = getGuildConfig(guildId);
  config.__nexoraStudio = {
    security: securityDb.getSettings(guildId),
    commerceSettings: commerceDb.getSettings(guildId),
    communitySettings: communityDb.settings(guildId),
    automations: automationDb.list(guildId),
    activitySettings: activityDb.settings(guildId),
    vipPlans: vipDb.listPlans(guildId, { includeInactive:true })
  };
  return config;
}

async function restoreStudioSnapshot(guild, storedConfig, actorId = null) {
  const guildId = String(guild.id);
  const current = getGuildConfig(guildId);
  const config = JSON.parse(JSON.stringify(storedConfig || {}));
  const security = config.__nexoraStudio?.security || null;
  const commerceSettings = config.__nexoraStudio?.commerceSettings || null;
  const communitySettings = config.__nexoraStudio?.communitySettings || null;
  const automations = Array.isArray(config.__nexoraStudio?.automations) ? config.__nexoraStudio.automations : null;
  const activitySettings = config.__nexoraStudio?.activitySettings || null;
  const vipPlans = Array.isArray(config.__nexoraStudio?.vipPlans) ? config.__nexoraStudio.vipPlans : null;
  delete config.__nexoraStudio;

  // Remove somente recursos que o próprio Nexora marcou como criados por ele
  // depois do snapshot. Canais/cargos reaproveitados nunca entram aqui.
  const targetChannelIds = new Set([
    ...Object.values(config.channels || {}).map(String),
    ...Object.values(config.managedChannels || {}).map(item => String(item?.channelId || '')).filter(Boolean)
  ]);
  const targetRoleIds = new Set([
    ...Object.values(config.roles || {}).map(String),
    ...Object.values(config.managedRoles || {}).map(item => String(item?.roleId || '')).filter(Boolean)
  ]);
  const cleanup = { channels: [], roles: [], skipped: [] };

  const managedChannels = Object.entries(current.managedChannels || {})
    .map(([key, item]) => ({ key, id: String(item?.channelId || ''), created: item?.createdByNexora === true }))
    .filter(item => item.id && item.created && !targetChannelIds.has(item.id));
  const channelRows = managedChannels.map(item => ({ ...item, resource: guild.channels.cache.get(item.id) || null }))
    .sort((a, b) => Number(a.resource?.type === ChannelType.GuildCategory) - Number(b.resource?.type === ChannelType.GuildCategory));
  for (const item of channelRows) {
    const channel = item.resource || await guild.channels.fetch(item.id).catch(() => null);
    if (!channel) { supportDb.removeManagedResource(guildId, item.id); continue; }
    try {
      await channel.delete(`Nexora Studio • restaurar snapshot${actorId ? ` • ${actorId}` : ''}`);
      cleanup.channels.push(item.key);
      supportDb.removeManagedResource(guildId, item.id);
    } catch (error) { cleanup.skipped.push(`${item.key}: ${error.message}`); }
  }

  for (const [key, item] of Object.entries(current.managedRoles || {})) {
    const id = String(item?.roleId || '');
    if (!id || item?.createdByNexora !== true || targetRoleIds.has(id)) continue;
    const role = guild.roles.cache.get(id) || await guild.roles.fetch(id).catch(() => null);
    if (!role) { supportDb.removeManagedResource(guildId, id); continue; }
    if (role.managed || !role.editable) { cleanup.skipped.push(`${key}: cargo não editável`); continue; }
    try {
      await role.delete(`Nexora Studio • restaurar snapshot${actorId ? ` • ${actorId}` : ''}`);
      cleanup.roles.push(key);
      supportDb.removeManagedResource(guildId, id);
    } catch (error) { cleanup.skipped.push(`${key}: ${error.message}`); }
  }

  saveGuildConfig(guildId, config);
  if (security) securityDb.updateSettings(guildId, security);
  if (commerceSettings) commerceDb.updateSettings(guildId, commerceSettings);
  if (communitySettings) communityDb.updateSettings(guildId, communitySettings);
  if (automations) automationDb.replaceAll(guildId, automations);
  if (activitySettings) activityDb.updateSettings(guildId, activitySettings);
  if (vipPlans) vipDb.replacePlans(guildId, vipPlans, actorId || 'snapshot');
  supportDb.syncFromCustomization(guildId, config, Boolean(config.product?.setupCompleted));
  return { config, cleanup };
}

function snapshotBefore(guildId, actorId, reason, label = '') {
  return studio.snapshotConfig(guildId, studioSnapshotState(guildId), { actorId, reason, label });
}

async function commandSyncHealth(guild) {
  const expectedNames = [...(guild.client?.commands || new Map()).entries()]
    .filter(([base, command]) => command?.data?.toJSON && isSlashVisible(base))
    .map(([base]) => getConfiguredCommandName(guild.id, base))
    .map(name => String(name || '').toLowerCase())
    .filter(Boolean)
    .sort();

  try {
    const fetchPromise = guild.commands.fetch();
    const timeoutPromise = new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error('Tempo limite ao consultar comandos do Discord.')), 8000);
      timer.unref?.();
    });
    const registered = await Promise.race([fetchPromise, timeoutPromise]);
    const registeredNames = [...registered.values()].map(command => String(command.name || '').toLowerCase()).filter(Boolean).sort();
    const expectedSet = new Set(expectedNames);
    const registeredSet = new Set(registeredNames);
    const missing = expectedNames.filter(name => !registeredSet.has(name));
    const stale = registeredNames.filter(name => !expectedSet.has(name));
    return {
      ok: missing.length === 0 && stale.length === 0 && registeredNames.length === expectedNames.length,
      expected: expectedNames.length,
      registered: registeredNames.length,
      missing,
      stale,
      error: null
    };
  } catch (error) {
    return { ok:false, expected:expectedNames.length, registered:null, missing:[], stale:[], error:String(error?.message || error) };
  }
}

async function repairGuildFoundation(guild, client, actorId = 'system') {
  const cfg = getGuildConfig(guild.id);
  const fixed = { modules:[], channels:[], roles:[], commands:false, organizations:false, warnings:[] };

  for (const [key, on] of Object.entries(cfg.modules || {})) {
    const active = key === 'security' ? on !== false : (on === true && cfg.moduleOptIn?.[key] === true);
    if (!active || key === 'security') continue;
    try {
      const result = await installModule(guild, key, { actorId });
      if (result) fixed.modules.push(key);
    } catch (error) {
      fixed.warnings.push(`${key}: ${error.message}`);
    }
  }

  const freshCfg = getGuildConfig(guild.id);
  for (const def of channelBindingsPayload(guild, freshCfg).filter(item => item.active && !item.exists)) {
    try {
      const result = await installChannelResource(guild, def.key, { actorId });
      if (result) fixed.channels.push(def.key);
    } catch (error) {
      fixed.warnings.push(`canal ${def.key}: ${error.message}`);
    }
  }
  for (const def of roleBindingsPayload(guild, getGuildConfig(guild.id)).filter(item => item.active && !item.exists)) {
    try {
      const result = await installRoleResource(guild, def.key, { actorId });
      if (result) fixed.roles.push(def.key);
    } catch (error) {
      fixed.warnings.push(`cargo ${def.key}: ${error.message}`);
    }
  }

  try {
    await syncGuildCommands(guild, client.commands);
    fixed.commands = true;
  } catch (error) {
    fixed.warnings.push(`comandos: ${error.message}`);
  }

  const orgCfg = getGuildConfig(guild.id);
  const organizationsEnabled = orgCfg.modules?.organizations === true && orgCfg.moduleOptIn?.organizations === true;
  if (organizationsEnabled) {
    const panel = organizationDb.getDiscordPanel(guild.id);
    if (panel.enabled) {
      try {
        await organizationDiscord.ensureCatalog(guild, { actorId, force:true });
        fixed.organizations = true;
      } catch (error) {
        fixed.warnings.push(`organizações: ${error.message}`);
      }
    }
  }

  return fixed;
}

async function diagnosticsPayload(guild, { checkCommands = true } = {}) {
  const cfg = getGuildConfig(guild.id);
  const status = await getInstallStatus(guild, { scope: 'enabled' }).catch(() => null);
  const me = guild.members.me;
  const permissions = me?.permissions;
  const issues = [];
  const requirePermission = (flag, title, description) => {
    if (!permissions?.has(flag)) issues.push({ id:`perm-${String(flag)}`, severity:'critical', title, description, fixable:false });
  };

  requirePermission(PermissionFlagsBits.ViewChannel, 'Falta Ver canais', 'O bot precisa enxergar os canais que administra.');
  requirePermission(PermissionFlagsBits.SendMessages, 'Falta Enviar mensagens', 'Painéis, logs e respostas podem falhar sem essa permissão.');
  requirePermission(PermissionFlagsBits.EmbedLinks, 'Falta Incorporar links', 'Embeds do Nexora precisam dessa permissão.');
  requirePermission(PermissionFlagsBits.ManageChannels, 'Falta Gerenciar canais', 'A criação e o reparo automático de canais ficam limitados.');
  requirePermission(PermissionFlagsBits.ManageRoles, 'Falta Gerenciar cargos', 'Autorole, VIP e módulos que criam cargos podem falhar.');

  const dbHealth = supportDb.getHealth();
  if (!dbHealth.ok) issues.push({ id:'database', severity:'critical', title:'Banco de dados com falha', description:`SQLite quick_check: ${dbHealth.quickCheck || 'falhou'}.`, fixable:false });

  const license = licensePayload(guild.id);
  if (!license.active) issues.push({ id:'license', severity:'warning', title:'Licença inativa', description:'Alterações comerciais do Dashboard ficam bloqueadas.', fixable:false });
  if (status?.channels?.missing?.length) issues.push({ id:'missing-channels', severity:'warning', title:`${status.channels.missing.length} canal(is) faltando`, description:'Há recursos esperados pelos módulos ativos que não foram encontrados.', fixable:true });
  if (status?.roles?.missing?.length) issues.push({ id:'missing-roles', severity:'warning', title:`${status.roles.missing.length} cargo(s) faltando`, description:'Alguns módulos ativos esperam cargos que não existem mais.', fixable:true });

  const bindings = channelBindingsPayload(guild, cfg);
  const brokenBindings = bindings.filter(item => item.active && item.channelId && !item.exists);
  if (brokenBindings.length) issues.push({ id:'broken-bindings', severity:'warning', title:`${brokenBindings.length} vínculo(s) de canal quebrado(s)`, description:'IDs configurados apontam para canais que já não existem.', fixable:true });

  const roleBindings = roleBindingsPayload(guild, cfg);
  const brokenRoleBindings = roleBindings.filter(item => item.active && item.roleId && !item.exists);
  if (brokenRoleBindings.length) issues.push({ id:'broken-role-bindings', severity:'warning', title:`${brokenRoleBindings.length} vínculo(s) de cargo quebrado(s)`, description:'IDs configurados apontam para cargos que já não existem.', fixable:true });

  const vipEnabled = cfg.modules?.vip === true && cfg.moduleOptIn?.vip === true;
  const vipCfg = cfg.vip || {};
  const vipRoleId = String(vipCfg.roleId || cfg.roles?.vip || '');
  const vipRole = vipRoleId ? guild.roles.cache.get(vipRoleId) : null;
  const vipRoleOk = !vipEnabled || Boolean(vipRole && vipSystem.canManageRole(guild, vipRoleId));
  if (!vipRoleOk) issues.push({ id:'vip-role', severity:'warning', title:'Cargo VIP indisponível', description:'O módulo VIP está ativo, mas o cargo principal não existe, está acima do Nexora ou não pode ser gerenciado.', fixable:true });
  let vipPlanCount = 0;
  let vipPlanRoleIssues = 0;
  let vipTicketCategoryOk = true;
  let vipStaffRoleOk = true;
  let vipPendingOrphans = 0;
  if (vipEnabled) {
    vipDb.ensureDefaultPlan(guild.id, vipCfg);
    const vipPlans = vipDb.listPlans(guild.id, { includeInactive:false });
    vipPlanCount = vipPlans.length;
    if (!vipPlans.length) issues.push({ id:'vip-plans', severity:'warning', title:'VIP sem plano ativo', description:'O /vip não tem nenhum plano disponível para compra ou aquisição.', fixable:false });
    vipPlanRoleIssues = vipPlans.filter(plan => plan.roleId && !vipSystem.canManageRole(guild, plan.roleId)).length;
    if (vipPlanRoleIssues) issues.push({ id:'vip-plan-roles', severity:'warning', title:`${vipPlanRoleIssues} plano(s) VIP com cargo inválido`, description:'Há planos apontando para cargos apagados, gerenciados ou acima do cargo do Nexora.', fixable:false });
    if (vipCfg.purchaseEnabled !== false && vipCfg.ticketCategoryId) {
      vipTicketCategoryOk = guild.channels.cache.get(String(vipCfg.ticketCategoryId))?.type === ChannelType.GuildCategory;
      if (!vipTicketCategoryOk) issues.push({ id:'vip-ticket-category', severity:'warning', title:'Categoria de tickets VIP inválida', description:'A categoria configurada para os tickets de compra foi removida ou alterada.', fixable:false });
    }
    if (vipCfg.staffRoleId) {
      vipStaffRoleOk = Boolean(guild.roles.cache.get(String(vipCfg.staffRoleId)));
      if (!vipStaffRoleOk) issues.push({ id:'vip-staff-role', severity:'warning', title:'Cargo da Staff VIP não encontrado', description:'Tickets VIP podem abrir sem uma equipe específica com acesso.', fixable:false });
    }
    vipPendingOrphans = vipDb.listRequests(guild.id,{status:'open',limit:300}).filter(item => item.channelId && !guild.channels.cache.has(String(item.channelId))).length;
    if (vipPendingOrphans) issues.push({ id:'vip-orphan-tickets', severity:'info', title:`${vipPendingOrphans} ticket(s) VIP órfão(s)`, description:'Existem solicitações abertas cujo canal não existe mais. Uma nova tentativa do membro substituirá a solicitação órfã.', fixable:false });
  }

  const socialEnabled = cfg.modules?.social === true && cfg.moduleOptIn?.social === true;
  const socialChannelId = String(getChannelId(guild.id, 'social', '') || '');
  const socialChannelOk = !socialEnabled || Boolean(socialChannelId && guild.channels.cache.has(socialChannelId));
  if (!socialChannelOk) issues.push({ id:'social-channel', severity:'warning', title:'Canal do Kurogram não configurado', description:'O módulo social está ativo, mas o canal principal do Kurogram não está disponível.', fixable:true });

  const organizationsEnabled = cfg.modules?.organizations === true && cfg.moduleOptIn?.organizations === true;
  const organizationPanel = organizationsEnabled ? organizationDb.getDiscordPanel(guild.id) : null;
  const organizationSyncOk = !organizationsEnabled || !organizationPanel?.enabled || !organizationPanel?.lastError;
  if (!organizationSyncOk) issues.push({ id:'organizations-sync', severity:'warning', title:'Organizações fora de sincronização', description:String(organizationPanel.lastError || 'O catálogo do Discord precisa ser reconciliado.').slice(0,300), fixable:true });

  const commandSync = checkCommands ? await commandSyncHealth(guild) : { ok:null, expected:null, registered:null, missing:[], stale:[], error:null };
  if (checkCommands && commandSync.ok === false) {
    const detail = commandSync.error
      ? commandSync.error
      : `${commandSync.missing.length} faltando e ${commandSync.stale.length} antigo(s).`;
    issues.push({ id:'commands-sync', severity:'warning', title:'Comandos fora de sincronização', description:`O estado real do Discord não bate com a Dashboard: ${detail}`, fixable:true });
  }

  const apiMetrics = getApiMetrics({ minutes:30, limit:8 });
  const maintenance = maintenanceStatus();
  if (apiMetrics.requests >= 5 && apiMetrics.p95Ms >= 5000) issues.push({ id:'api-latency', severity:'warning', title:'API respondendo devagar', description:`p95 de ${apiMetrics.p95Ms}ms nos últimos ${apiMetrics.windowMinutes} min. Abra Qualidade para identificar a rota lenta.`, fixable:false });
  if (apiMetrics.errors >= 3) issues.push({ id:'api-errors', severity:'warning', title:'Erros recentes na API', description:`${apiMetrics.errors} resposta(s) 5xx/erro registradas nos últimos ${apiMetrics.windowMinutes} min.`, fixable:false });
  if (maintenance.health?.ok === false) issues.push({ id:'maintenance-db', severity:'critical', title:'Manutenção detectou problema no banco', description:`SQLite quick_check: ${maintenance.health.quickCheck || 'falhou'}.`, fixable:false });

  const modulesEnabled = Object.entries(cfg.modules || {}).filter(([key,enabled]) => enabled === true && (key === 'security' || cfg.moduleOptIn?.[key] === true)).length;
  const score = Math.max(0, 100 - issues.reduce((sum,item) => sum + (item.severity === 'critical' ? 22 : item.severity === 'warning' ? 10 : 4), 0));
  return {
    score,
    healthy: issues.length === 0,
    issues,
    checks: {
      botOnline: true,
      databaseConnected: Boolean(dbHealth.ok),
      databaseQuickCheck: dbHealth.quickCheck || 'unknown',
      licenseActive: license.active,
      modulesEnabled,
      missingChannels: status?.channels?.missing?.length || 0,
      missingRoles: status?.roles?.missing?.length || 0,
      brokenBindings: brokenBindings.length,
      brokenRoleBindings: brokenRoleBindings.length,
      vipRole: vipRoleOk,
      vipPlans: vipPlanCount,
      vipPlanRoleIssues,
      vipTicketCategory: vipTicketCategoryOk,
      vipStaffRole: vipStaffRoleOk,
      vipOrphanTickets: vipPendingOrphans,
      kurogramChannel: socialChannelOk,
      organizationsSync: organizationSyncOk,
      commandSync: commandSync.ok,
      commandsExpected: commandSync.expected,
      commandsRegistered: commandSync.registered,
      apiP95Ms: apiMetrics.p95Ms,
      apiErrors: apiMetrics.errors,
      maintenanceRunning: maintenance.running,
      lastAutomaticBackupAt: maintenance.lastBackupAt || null
    },
    performance: apiMetrics,
    maintenance
  };
}

function vipMemberSummary(guild, userId) {
  const member = guild.members.cache.get(String(userId));
  return {
    userId: String(userId || ''),
    displayName: member?.displayName || member?.user?.globalName || member?.user?.username || String(userId || '—'),
    username: member?.user?.username || null,
    avatarUrl: member?.displayAvatarURL?.({ size: 64 }) || null,
    present: Boolean(member)
  };
}

function clubProposalDashboardPayload(guild, access = null, status = "") {
  const settings = clubProposalSystem.getSettings(guild.id) || {};
  const proposals = clubProposalSystem.listProposals(guild.id, status, 150);
  const allProposals = status ? clubProposalSystem.listProposals(guild.id, "", 250) : proposals;
  const pending = allProposals.filter(item => item.status === 'PENDENTE').length;
  const reviewing = allProposals.filter(item => item.status === 'REVISAO').length;
  const approved = allProposals.filter(item => item.status === 'APROVADA').length;
  const rejected = allProposals.filter(item => item.status === 'RECUSADA').length;
  return {
    access: access ? guildAccessPayload(access) : null,
    settings: {
      reviewChannelId: settings.review_channel_id || '',
      forumChannelId: settings.forum_channel_id || ''
    },
    proposals,
    metrics: { total: allProposals.length, pending, reviewing, approved, rejected },
    textChannels: messageChannelPayload(guild),
    forumChannels: [...guild.channels.cache.values()].filter(channel => channel.type === ChannelType.GuildForum).map(channel => ({ id: channel.id, name: channel.name })).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
  };
}

function punishmentDashboardPayload(guild, access = null, status = "") {
  const settings = punishmentSystem.getSettings(guild.id) || {};
  const rows = punishmentSystem.listPunishments(guild.id, status, 200);
  const allRows = status ? punishmentSystem.listPunishments(guild.id, "", 300) : rows;
  const active = allRows.filter(item => item.status === 'ATIVA').length;
  const expired = allRows.filter(item => item.status === 'EXPIRADA').length;
  const revoked = allRows.filter(item => item.status === 'REVOGADA').length;
  return {
    access: access ? guildAccessPayload(access) : null,
    settings: { forumChannelId: settings.forum_channel_id || '' },
    punishments: rows.map(item => ({ ...item, evidence: punishmentSystem.evidenceFor(guild.id, item.id), events: punishmentSystem.eventsFor(guild.id,item.id,20), recurrence: punishmentSystem.recurrenceStats(guild.id,item.target_user_id,item.id) })),
    metrics: { total: allRows.length, active, expired, revoked },
    forumChannels: [...guild.channels.cache.values()]
      .filter(channel => channel.type === ChannelType.GuildForum)
      .map(channel => ({ id:channel.id, name:channel.name }))
      .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
  };
}

function reportsDashboardPayload(guild, access = null, status = "") {
  const settings = reportSystem.getSettings(guild.id) || {};
  const rows = reportSystem.listReports(guild.id, status, 250);
  const allRows = status ? reportSystem.listReports(guild.id, "", 400) : rows;
  const pending = allRows.filter(item => item.status === 'PENDENTE' && !item.closed_at).length;
  const reviewing = allRows.filter(item => ['ANALISE','EVIDENCIA'].includes(item.status) && !item.closed_at).length;
  const procedent = allRows.filter(item => item.status === 'PROCEDENTE').length;
  const improcedent = allRows.filter(item => item.status === 'IMPROCEDENTE').length;
  const closed = allRows.filter(item => item.closed_at).length;
  const stale = allRows.filter(item => !item.closed_at && reportSystem.agePriority(item).stale).length;
  return {
    access: access ? guildAccessPayload(access) : null,
    settings: {
      panelChannelId: settings.panel_channel_id || '',
      forumChannelId: settings.forum_channel_id || '',
      cooldownMinutes: Number(settings.cooldown_minutes ?? 15),
      maxOpenReports: Number(settings.max_open_reports ?? 3),
      dmUpdates: Boolean(settings.dm_updates),
      panelTitle: settings.panel_title || '',
      panelDescription: settings.panel_description || '',
      helpText: settings.help_text || ''
    },
    reports: rows.map(item => ({ ...item, evidence: reportSystem.evidenceFor(guild.id, item.id), events: reportSystem.eventsFor(guild.id,item.id,30), priority: reportSystem.agePriority(item) })),
    metrics: { total: allRows.length, pending, reviewing, procedent, improcedent, closed, stale },
    textChannels: messageChannelPayload(guild),
    forumChannels: [...guild.channels.cache.values()]
      .filter(channel => channel.type === ChannelType.GuildForum)
      .map(channel => ({ id:channel.id, name:channel.name }))
      .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
  };
}

function vipDashboardPayload(guild, access = null) {
  const config = getGuildConfig(guild.id);
  const vip = config.vip || {};
  vipDb.ensureDefaultPlan(guild.id, vip);
  const memberships = vipDb.listMemberships(guild.id, { limit: 250 }).map(item => ({ ...item, member: vipMemberSummary(guild, item.userId) }));
  const requests = vipDb.listRequests(guild.id, { limit: 180 }).map(item => ({
    ...item,
    member: vipMemberSummary(guild, item.userId),
    channelName: item.channelId ? (guild.channels.cache.get(String(item.channelId))?.name || null) : null
  }));
  const benefitRequests = vipDb.listBenefitRequests(guild.id, { limit: 180 }).map(item => ({
    ...item,
    member: vipMemberSummary(guild, item.userId),
    channelName: item.channelId ? (guild.channels.cache.get(String(item.channelId))?.name || null) : null,
    typeLabel: vipBenefits.TYPE_LABELS?.[item.type] || item.type
  }));
  return {
    settings: vip,
    moduleEnabled: config.modules?.vip === true && config.moduleOptIn?.vip === true,
    plans: vipDb.listPlans(guild.id, { includeInactive: true }),
    memberships,
    requests,
    benefitRequests,
    history: vipDb.listHistory(guild.id, 160),
    metrics: vipDb.metrics(guild.id),
    roles: [...guild.roles.cache.values()].filter(role => role.id !== guild.id && !role.managed).sort((a,b)=>b.position-a.position).map(role => ({ id:role.id, name:role.name, editable:Boolean(role.editable), sensitive:isSensitiveAssignableRole(role) })),
    textChannels: [...guild.channels.cache.values()].filter(channel => [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)).sort((a,b)=>a.rawPosition-b.rawPosition).map(channel => ({ id:channel.id, name:channel.name, type:channel.type })),
    categories: [...guild.channels.cache.values()].filter(channel => channel.type === ChannelType.GuildCategory).sort((a,b)=>a.rawPosition-b.rawPosition).map(channel => ({ id:channel.id, name:channel.name })),
    access: access ? guildAccessPayload(access) : null
  };
}

function securityPayload(guildId) {
  const settings = securityDb.getSettings(guildId);
  settings.log_channel_id = getChannelId(guildId, 'security_logs', settings.log_channel_id || null);
  const metrics = securityDb.getMetrics(guildId);
  return {
    settings,
    metrics,
    watchCount: securityDb.countWatchlist(guildId, 25)
  };
}

function licensePayload(guildId) {
  const license = webDb.getLicense(guildId);
  if (!license) return { active: false, status: 'unlicensed', plan: null, startsAt: null, expiresAt: null };
  return {
    active: Boolean(license.active),
    status: license.status,
    plan: license.plan,
    startsAt: license.startsAt,
    expiresAt: license.expiresAt
  };
}

function requireActiveLicense(res, guildId) {
  const license = licensePayload(guildId);
  if (license.active) return license;
  json(res, 402, {
    ok: false,
    error: license.status === 'expired'
      ? 'A licença NEXORA deste servidor expirou.'
      : 'Este servidor não possui uma licença NEXORA ativa.',
    license
  });
  return null;
}

function masterOwnerId() {
  // v6.17+: apenas um ID mestre precisa ficar no Railway.
  // NEXORA_OWNER_ID continua aceito como fallback para instalações antigas.
  return String(process.env.NEXORA_MASTER_OWNER_ID || process.env.NEXORA_OWNER_ID || '').trim();
}

function storedOwnerIds() {
  return webDb.listAdminUsers()
    .filter(item => item.active && item.role === 'owner')
    .map(item => String(item.userId));
}

function legacyEnvOwnerIds() {
  // Compatibilidade temporária com a configuração antiga. Novos proprietários
  // devem ser cadastrados diretamente pelo Dashboard.
  return String(process.env.NEXORA_OWNER_IDS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
}

function ownerIds() {
  return [...new Set([masterOwnerId(), ...storedOwnerIds(), ...legacyEnvOwnerIds()].filter(Boolean))];
}

function ownerId() {
  return masterOwnerId() || ownerIds()[0] || '';
}

function isMasterOwner(userId) {
  const id = String(userId || '').trim();
  return Boolean(id && masterOwnerId() && id === masterOwnerId());
}

function isSiteOwner(userId) {
  const id = String(userId || '').trim();
  if (!id) return false;
  if (isMasterOwner(id)) return true;
  const stored = webDb.getAdminUser(id);
  if (stored?.active && stored.role === 'owner') return true;
  return legacyEnvOwnerIds().includes(id);
}

function envAdminIds() {
  return String(process.env.NEXORA_ADMIN_IDS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
}

function adminAccess(userId) {
  const id = String(userId || '').trim();
  if (!id) return { authorized: false, owner: false, masterOwner: false, role: null };
  if (isSiteOwner(id)) return { authorized: true, owner: true, masterOwner: isMasterOwner(id), role: 'owner' };
  if (envAdminIds().includes(id)) return { authorized: true, owner: false, masterOwner: false, role: 'admin' };
  const stored = webDb.getAdminUser(id);
  if (stored?.active) return { authorized: true, owner: stored.role === 'owner', masterOwner: false, role: stored.role || 'admin' };
  return { authorized: false, owner: false, masterOwner: false, role: null };
}

function requireAdmin(req, res, { ownerOnly = false } = {}) {
  const session = getSession(req);
  if (!session) {
    json(res, 401, { ok: false, error: 'Sessão inválida ou expirada.' });
    return null;
  }
  const access = adminAccess(session.userId);
  if (!access.authorized || (ownerOnly && !access.owner)) {
    json(res, 403, { ok: false, error: ownerOnly ? 'Apenas o proprietário do Nexora pode fazer isso.' : 'Você não possui acesso administrativo ao Nexora.' });
    return null;
  }
  return { session, access };
}

function isDiscordId(value) {
  return /^\d{15,22}$/.test(String(value || '').trim());
}

function parseDateValue(value, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 1_000_000_000_000) return numeric;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function addMonths(timestamp, months) {
  const d = new Date(Number(timestamp));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + Number(months || 0));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

function adminLicenseRow(client, license) {
  const guild = client.guilds.cache.get(String(license.guildId));
  return {
    ...license,
    guildName: guild?.name || null,
    guildIcon: guild?.iconURL({ size: 128 }) || null,
    installed: Boolean(guild),
    memberCount: guild?.memberCount || null
  };
}

function adminSummary(licenses) {
  const active = licenses.filter(item => item.active);
  const pro = active.filter(item => item.plan === 'pro').length;
  const exclusive = active.filter(item => item.plan === 'exclusive').length;
  return {
    total: licenses.length,
    active: active.length,
    expired: licenses.filter(item => item.status === 'expired').length,
    suspended: licenses.filter(item => item.status === 'suspended').length,
    pro,
    exclusive,
    monthlyRevenue: pro * 50 + exclusive * 80
  };
}

async function adminServerRow(guild) {
  const cfg = getGuildConfig(guild.id);
  const diagnostics = await diagnosticsPayload(guild, { checkCommands:false });
  const license = licensePayload(guild.id);
  const recentErrors = getRecentErrors({ guildId:guild.id, limit:10 });
  return {
    id:guild.id,
    name:guild.name,
    icon:guild.iconURL({ size:128 }) || null,
    memberCount:guild.memberCount || 0,
    online:Boolean(guild.available !== false),
    license,
    setupCompleted:Boolean(cfg.product?.setupCompleted),
    setupPreset:cfg.product?.setupPreset || null,
    modulesEnabled:Number(diagnostics.checks?.modulesEnabled || 0),
    healthScore:Number(diagnostics.score || 0),
    healthy:Boolean(diagnostics.healthy),
    issues:Number(diagnostics.issues?.length || 0),
    errorCount:recentErrors.length,
    lastError:recentErrors[0] || null,
    botVersion:PRODUCT.version,
    siteVersion:PRODUCT.siteVersion
  };
}

async function adminServersPayload(client) {
  const servers=[];
  for (const guild of client.guilds.cache.values()) {
    try { servers.push(await adminServerRow(guild)); }
    catch (error) {
      const errorId=logError('Admin server summary', error, { guildId:guild.id });
      servers.push({id:guild.id,name:guild.name,icon:guild.iconURL({size:128})||null,memberCount:guild.memberCount||0,online:true,license:licensePayload(guild.id),healthScore:0,healthy:false,issues:1,errorCount:1,lastError:{errorId,message:error.message,at:new Date().toISOString()},botVersion:PRODUCT.version,siteVersion:PRODUCT.siteVersion});
    }
  }
  servers.sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
  const runtime=getRuntimeHealth(client);
  return {
    servers,
    runtime:{...runtime,version:PRODUCT.version,siteVersion:PRODUCT.siteVersion,startedAt:Date.now()-Number(runtime.uptimeSeconds||0)*1000},
    summary:{
      total:servers.length,
      licensed:servers.filter(item=>item.license?.active).length,
      suspended:servers.filter(item=>item.license?.status==='suspended').length,
      unhealthy:servers.filter(item=>!item.healthy).length,
      withErrors:servers.filter(item=>item.errorCount>0).length
    },
    errors:getRecentErrors({limit:30})
  };
}

async function guildPayload(guild) {
  const cfg = getGuildConfig(guild.id);
  const status = await getInstallStatus(guild, { scope: 'enabled' }).catch(() => null);
  const modules = {};
  const synchronizedModuleLabels = {
    social: cfg.labels?.social,
    microblog: cfg.labels?.microblog,
    match: cfg.labels?.match,
    missions: cfg.labels?.missions,
    points: cfg.labels?.academicPoints,
    territories: cfg.labels?.territories,
    gangs: cfg.labels?.gangs,
    clubs: cfg.labels?.clubs,
    classes: cfg.labels?.classes,
    reputation: cfg.labels?.reputation,
    events: cfg.labels?.events
  };
  for (const key of MODULE_KEYS) {
    const meta = MODULE_META.get(key) || {};
    modules[key] = {
      key,
      label: synchronizedModuleLabels[key] || MODULE_LABELS[key] || key,
      description: meta.description || '',
      category: meta.category || '',
      legacy: meta.legacy === true,
      supersededBy: meta.supersededBy || null,
      enabled: key === 'security'
        ? cfg.modules?.[key] !== false
        : cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true
    };
  }

  const commands = [...(guild.client?.commands || new Map()).entries()]
    .filter(([base, command]) => command?.data?.toJSON && isSlashVisible(base))
    .map(([base, command]) => {
      const moduleKey = getCommandModule(base);
      const json = command.data.toJSON();
      return {
        base,
        currentName: getConfiguredCommandName(guild.id, base),
        defaultName: getNexoraDefaultCommandName(base),
        description: String(json.description || '').slice(0, 100),
        module: moduleKey || null,
        moduleEnabled: moduleKey ? Boolean(modules[moduleKey]?.enabled) : true
      };
    })
    .sort((a, b) => a.currentName.localeCompare(b.currentName, 'pt-BR'));

  return {
    id: guild.id,
    name: guild.name,
    icon: guild.iconURL({ size: 128 }) || null,
    memberCount: guild.memberCount,
    license: licensePayload(guild.id),
    channels: guild.channels.cache.size,
    rolesCount: guild.roles.cache.size,
    modules,
    identity: {
      botNickname: cfg.identity?.botNickname || '',
      brandName: cfg.identity?.brandName || 'Sua comunidade',
      schoolName: cfg.identity?.schoolName || 'Seu universo',
      primary: cfg.theme?.primary || '#5865F2'
    },
    autoRole: {
      enabled: cfg.autoRole?.enabled !== false,
      roleId: cfg.autoRole?.roleId || ''
    },
    customization: {
      identity: cfg.identity || {},
      theme: cfg.theme || {},
      dashboardTheme: cfg.dashboardTheme || {},
      labels: cfg.labels || {},
      moduleAppearance: cfg.moduleAppearance || {}
    },
    commands: {
      prefix: 'nexora',
      items: commands
    },
    welcomeSystem: cfg.welcomeSystem || {},
    tickets: {
      settings: cfg.ticketSettings || {},
      panelChannelId: cfg.channels?.ticket_panel || '',
      logsChannelId: getChannelId(guild.id, 'ticket_logs', '') || '',
      categoryId: cfg.channels?.ticket_category || '',
      staffRoleId: cfg.roles?.ticket_support || cfg.roles?.staff || ''
    },
    security: securityPayload(guild.id),
    commerce: { settings: commerceDb.getSettings(guild.id), stats: commerceDb.stats(guild.id) },
    community: { settings: communityDb.settings(guild.id), stats: communityDb.stats(guild.id) },
    automations: { stats: automationDb.stats(guild.id) },
    activity: { settings: activityDb.settings(guild.id) },
    roles: rolePayload(guild),
    allRoles: permissionRolePayload(guild),
    roleBindings: roleBindingsPayload(guild, cfg),
    textChannels: channelPayload(guild, 'text'),
    messageChannels: messageChannelPayload(guild),
    categories: channelPayload(guild, 'category'),
    allChannels: allChannelPayload(guild),
    channelBindings: channelBindingsPayload(guild, cfg),
    install: status ? {
      healthy: Boolean(status.healthy),
      missingRoles: status.roles?.missing?.length || 0,
      missingChannels: status.channels?.missing?.length || 0
    } : null,
    setup: {
      completed: Boolean(cfg.product?.setupCompleted),
      preset: cfg.product?.setupPreset || null
    }
  };
}

function normalizeGuildConfirmation(value = '') {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function guildConfirmationMatches(input, guildName) {
  return normalizeGuildConfirmation(input) === normalizeGuildConfirmation(guildName);
}

function routeMatch(pathname, pattern) {
  const p = pathname.split('/').filter(Boolean);
  const q = pattern.split('/').filter(Boolean);
  if (p.length !== q.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i += 1) {
    if (q[i].startsWith(':')) params[q[i].slice(1)] = decodeURIComponent(p[i]);
    else if (p[i] !== q[i]) return null;
  }
  return params;
}

// Nexora Phone Activity static files are compiled with Vite before starting the bot.
const PHONE_DIST = path.resolve(__dirname, 'phone-ui');
function sendPhoneStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (!['/', '/phone', '/phone/'].includes(pathname) && !pathname.startsWith('/assets/') && !pathname.startsWith('/phone/assets/')) return false;
  const filePart = ['/','/phone','/phone/'].includes(pathname) ? 'index.html' : pathname.replace(/^\/(?:phone\/)?/, '');
  const target = path.resolve(PHONE_DIST, filePart);
  if (target !== PHONE_DIST && !target.startsWith(PHONE_DIST + path.sep)) { json(res,403,{ok:false,error:'Caminho inválido.'}); return true; }
  let stats;
  try { stats = fs.statSync(target); } catch { stats = null; }
  if (!stats?.isFile()) {
    json(res, 503, {ok:false,error:'O frontend do celular ainda não foi compilado. Faça o build da Activity.'});
    return true;
  }
  const ext = path.extname(target);
  const contentType = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.css' ? 'text/css; charset=utf-8' : ext === '.js' ? 'text/javascript; charset=utf-8' : ext === '.svg' ? 'image/svg+xml' : 'application/octet-stream';
  // Discord Activities need embedding; only static Phone files override global headers.
  res.removeHeader('x-frame-options');
  res.removeHeader('cross-origin-resource-policy');
  res.writeHead(200, {
    'content-type': contentType,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': ext === '.html' ? 'no-store' : 'public, max-age=86400',
    'content-security-policy': "default-src 'self'; script-src 'self'; connect-src 'self' https://discord.com https://*.discordsays.com; img-src 'self' data: https:; media-src https:; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors https://discord.com https://*.discord.com https://*.discordsays.com",
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (req.method === 'HEAD') return res.end(), true;
  fs.createReadStream(target).on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); }).pipe(res);
  return true;
}

// Nexora News Studio — all ping decisions checked server-side, never trust the UI.
// Media uploads are stored on the persistent data volume, outside code ZIPs.
const NEWS_MAX_IMAGE_BYTES=4*1024*1024;
function newsMediaDirectory(guildId){return path.join(path.dirname(newsDatabasePath()),'news-media',String(guildId));}
function newsMediaType(buffer){
 if(buffer.length>=8&&buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return {type:'image/png',ext:'png'};
 if(buffer.length>=3&&buffer.subarray(0,3).equals(Buffer.from('ffd8ff','hex')))return {type:'image/jpeg',ext:'jpg'};
 if(buffer.length>=12&&buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')return {type:'image/webp',ext:'webp'};
 if(buffer.length>=6&&['GIF87a','GIF89a'].includes(buffer.toString('ascii',0,6)))return {type:'image/gif',ext:'gif'};
 return null;
}
function newsMediaIsPublished(guildId,fileName){return suiteDb.articles(guildId,'published',1000).some(a=>String(a.cover_url||'').includes('/'+fileName)||String(a.blocks_json||'').includes('/'+fileName));}
function newsPublicPayload(a){return {id:a.id,guild_id:a.guild_id,author_id:a.author_id,title:a.title,subtitle:a.subtitle,body:a.body,cover_url:a.cover_url,category:a.category,blocks_json:a.blocks_json,template_key:a.template_key,published_at:a.published_at,featured:a.featured};}
function newsMentionPlan(guild,actorId,item){
 const kind=String(item.mention_kind||'none');
 if(kind==='none')return {content:'',allowedMentions:{parse:[]}};
 const member=guild.members.cache.get(String(actorId));
 const actorIsOwner=String(guild.ownerId)===String(actorId);
 const userMayMention=actorIsOwner||Boolean(member?.permissions?.has(PermissionFlagsBits.MentionEveryone));
 const bot=guild.members.me;
 const botMayMention=Boolean(bot?.permissions?.has(PermissionFlagsBits.MentionEveryone));
 if(!userMayMention)throw Error('Somente responsáveis com permissão de mencionar @everyone/cargos podem enviar notificações.');
 if(kind==='everyone'){
  if(!botMayMention)throw Error('Conceda ao Nexora a permissão Mencionar @everyone, @here e todos os cargos.');
  return {content:'@everyone',allowedMentions:{parse:['everyone']}};
 }
 if(kind==='role'){
  const role=guild.roles.cache.get(String(item.mention_role_id||''));
  if(!role || role.id===guild.id || role.managed)throw Error('O cargo selecionado não existe ou não pode ser mencionado.');
  if(!role.mentionable&&!botMayMention)throw Error('O cargo precisa ser mencionável ou o Nexora precisa de permissão para mencioná-lo.');
  return {content:`<@&${role.id}>`,allowedMentions:{parse:[],roles:[role.id]}};
 }
 throw Error('Tipo de menção não suportado.');
}
async function newsPost(guild,item,actorId){
 const cfg=suiteDb.settings(guild.id);
 const channel=cfg.channel_id?await guild.channels.fetch(cfg.channel_id).catch(()=>null):null;
 if(!channel?.isTextBased?.()||channel.type===ChannelType.GuildForum)throw Error('Configure um canal de notícias válido no News Studio.');
 const bot=await guild.members.fetchMe();
 const perms=channel.permissionsFor(bot);
 if(!perms?.has(PermissionFlagsBits.SendMessages)||!perms?.has(PermissionFlagsBits.EmbedLinks)||!perms?.has(PermissionFlagsBits.AttachFiles))throw Error('O Nexora precisa das permissões Enviar mensagens, Anexar arquivos e Inserir links no canal.');
 const ping=newsMentionPlan(guild,actorId,item);
 const base=siteUrl();
 if(!/^https:\/\//i.test(base))throw Error('Configure NEXORA_SITE_URL com a URL HTTPS da Dashboard para ativar o botão Ler reportagem completa.');
 const link=`${base}/jornal.html?guild=${encodeURIComponent(guild.id)}&id=${Number(item.id)}`;
 // Versão 6.75.1: o antigo embed não é mais aceito, mesmo em matérias salvas antes da atualização.
 const mode=item.discord_style==='photo'?'photo':'editorial';
 const payload={content:ping.content,allowedMentions:ping.allowedMentions,
   components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel('Ler reportagem completa').setStyle(ButtonStyle.Link).setURL(link))]};
 if(mode==='classic'){
   const post=new EmbedBuilder().setTitle(`📰 ${item.title}`).setDescription([item.subtitle||'',String(item.body||'').slice(0,850)].filter(Boolean).join('\n\n')||'Leia no portal.');
   applyModuleAppearance(post,guild.id,'journalism',{tone:'success'});
   if(item.cover_url)post.setImage(suiteDb.imageUrl(item.cover_url));
   payload.embeds=[post];
 }else{
   // Um anexo PNG comum ocupa toda a largura da postagem; não há moldura de embed.
   const dataDir=path.dirname(newsDatabasePath());
   let bytes;
   if(mode==='editorial')bytes=await renderEditorialCard({article:item,guild,dataDir});
   else{
     if(!item.cover_url)throw Error('O modo Só foto precisa de uma imagem de capa.');
     bytes=await getCoverBytes(item.cover_url,guild.id,dataDir);
   }
   if(!bytes||bytes.length>8*1024*1024)throw Error('Imagem muito grande para enviar ao Discord. Envie outra foto menor no News Studio.');
   const ext=mode==='editorial'?'png':(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'png':bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))?'jpg':bytes.toString('ascii',0,4)==='RIFF'?'webp':bytes.toString('ascii',0,3)==='GIF'?'gif':'jpg');
   const file=`nexora-news-${guild.id}-${item.id}.${ext}`;
   payload.files=[new AttachmentBuilder(bytes,{name:file})];
   payload.content=[ping.content,postCaption(item)].filter(Boolean).join('\n\n');
 }
 console.info('[Nexora News] Enviando',NEWS_CARD_BUILD,'guild='+guild.id,'article='+item.id,'format='+mode,'attachment='+Boolean(payload.files?.length));
 if(payload.embeds?.length)throw Error('Proteção de versão: tentativa de enviar embed antigo foi bloqueada.');
 const message=await channel.send(payload);
 console.info('[Nexora News] Mensagem enviada',NEWS_CARD_BUILD,'channel='+channel.id,'message='+message.id);
 // Reações são nativas do Discord (sem fabricar contagens). Falhas não impedem a notícia.
 if(mode==='editorial' && perms.has(PermissionFlagsBits.AddReactions) && typeof message.react==='function'){
   for(const emoji of ['🔥','😂','👀','💀']){
     try{await message.react(emoji);}catch{break;}
   }
 }
 return suiteDb.finalizePublication(guild.id,item.id,actorId,channel.id,message.id);
}
function startWebServer(client) {
  webDb.ensureLegacyLicenses();
  const port = Number(process.env.PORT || 3000);
  const server = http.createServer(async (req, res) => {
    const requestStartedAt = Date.now();
    let metricPath = String(req.url || '/').split('?')[0] || '/';
    let requestFailed = false;
    res.once('finish', () => {
      const metric = recordApiRequest({ method:req.method, pathname:metricPath, status:res.statusCode, durationMs:Date.now()-requestStartedAt, error:requestFailed });
      if (metric.durationMs >= 5000 && metricPath.startsWith('/api/')) {
        console.warn(`⚠️ API lenta: ${metric.method} ${metric.route} • ${metric.durationMs}ms • ${metric.status}`);
      }
    });
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const { pathname } = url;
      metricPath = pathname;
      const origins = allowedOrigins();
      const requestOrigin = normalizeOrigin(req.headers.origin);
      const originAllowed = Boolean(requestOrigin && origins.has(requestOrigin));

      for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) res.setHeader(name, value);
      if (String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https') {
        res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
      }

      if (requestOrigin && originAllowed) {
        res.setHeader('access-control-allow-origin', requestOrigin);
        res.setHeader('vary', 'Origin');
        res.setHeader('access-control-allow-headers', 'authorization, content-type, x-requested-with');
        res.setHeader('access-control-allow-methods', 'GET, PATCH, POST, DELETE, OPTIONS');
      }

      if (pathname.startsWith('/api/') && requestOrigin && !originAllowed) {
        securityLog(req, pathname, 'origin_denied');
        return json(res, 403, { ok: false, error: 'Origem não autorizada.' });
      }

      if (req.method === 'OPTIONS') {
        if (requestOrigin && !originAllowed) return json(res, 403, { ok: false, error: 'Origem não autorizada.' });
        res.writeHead(204, API_SECURITY_HEADERS);
        res.end();
        return;
      }

      const proxySecret = String(process.env.NEXORA_PROXY_SECRET || '').trim();
      if (proxySecret && proxySecretRequiredPath(pathname) && !trustedProxyRequest(req)) {
        securityLog(req, pathname, 'proxy_secret_denied');
        return json(res, 403, { ok: false, code: 'NEXORA_PROXY_DENIED', error: 'Acesso à API permitido somente pelo painel oficial.', expectedBotVersion: require('../../package.json').version });
      }

      if (pathname.startsWith('/api/') && !enforceApiRateLimit(req, res, pathname)) return;

      if (await phoneRoutes.handle(req, res, client, pathname, url, { json })) return;
      if (req.method === 'GET' && pathname === '/api/phone/config') {
        const clientId = String(process.env.CLIENT_ID || '').trim();
        if (!/^\d{15,22}$/.test(clientId)) return json(res, 503, {ok:false,error:'CLIENT_ID não configurado para a Activity.'});
        return json(res,200,{ok:true,clientId});
      }
      if (sendPhoneStatic(req, res, pathname)) return;
      if (await whitelistRoutes.handle(req, res, client, pathname, url, { json, readBody, getSession, guildAccess, publicBaseUrl, siteUrl, webDb })) return;

      if (req.method === 'GET' && pathname === '/health') {
        return json(res, 200, { ok: true, product: PRODUCT.displayName || 'Nexora', ready: client.isReady?.() || false });
      }

      const publicMedia=routeMatch(pathname,'/api/public/news-media/:guildId/:fileName');
      if(req.method==='GET'&&publicMedia){
        const {guildId,fileName}=publicMedia;
        if(!/^\d{15,22}$/.test(guildId)||!/^[a-f0-9]{32}\.(png|jpg|webp|gif)$/.test(fileName))return json(res,404,{ok:false,error:'Imagem não encontrada.'});
        const g=client.guilds.cache.get(guildId);if(!g)return json(res,404,{ok:false,error:'Imagem não encontrada.'});
        const session=getSession(req);const access=session?guildAccess(session,guildId,g):null;
        const editor=Boolean(access?.permissions?.includes('journalism'));
        const isPublished=newsMediaIsPublished(guildId,fileName);
        if(!editor&&!isPublished)return json(res,404,{ok:false,error:'Imagem não publicada.'});
        const mediaFile=path.join(newsMediaDirectory(guildId),fileName);
        let stat;try{stat=fs.statSync(mediaFile);}catch{return json(res,404,{ok:false,error:'Imagem não encontrada.'});}
        if(!stat.isFile()||stat.size>NEWS_MAX_IMAGE_BYTES)return json(res,404,{ok:false,error:'Imagem indisponível.'});
        const ext=fileName.split('.').pop();const mime={png:'image/png',jpg:'image/jpeg',webp:'image/webp',gif:'image/gif'}[ext];
        res.writeHead(200,{'content-type':mime,'content-length':stat.size,'x-content-type-options':'nosniff','cache-control':isPublished?'public, max-age=3600':'private, no-store'});
        fs.createReadStream(mediaFile).on('error',()=>res.destroy()).pipe(res);return;
      }
      // Public newspaper: expose only published articles and never draft/role/secret data.
      const publicNews=routeMatch(pathname,'/api/public/news/:guildId');
      const publicStory=routeMatch(pathname,'/api/public/news/:guildId/:articleId');
      if(req.method==='GET'&&(publicNews||publicStory)){
        const hit=publicStory||publicNews;
        if(!/^\d{15,22}$/.test(hit.guildId) || !client.guilds.cache.has(hit.guildId))return json(res,404,{ok:false,error:'Jornal não encontrado.'});
        if(publicStory){
          const a=suiteDb.published(hit.guildId,Number(hit.articleId));
          return a?json(res,200,{ok:true,article:newsPublicPayload(a)}):json(res,404,{ok:false,error:'Matéria não publicada.'});
        }
        return json(res,200,{ok:true,articles:suiteDb.publicArticles(hit.guildId).map(newsPublicPayload)});
      }
      if (req.method === 'GET' && pathname === '/api/public/status') {
        const guilds = client.guilds?.cache?.size || 0;
        const users = [...(client.guilds?.cache?.values?.() || [])].reduce((sum, g) => sum + Number(g.memberCount || 0), 0);
        const databaseHealth = supportDb.getHealth();
        return json(res, 200, {
          ok: true,
          online: Boolean(client.isReady?.()),
          name: client.user?.username || 'Nexora',
          version: require('../../package.json').version,
          uptimeSeconds: Math.floor(process.uptime()),
          ping: Number.isFinite(client.ws?.ping) ? Math.round(client.ws.ping) : null,
          guilds,
          users,
          commands: client.commands?.size || 0,
          components: {
            api: { ok: true, label: 'API' },
            bot: { ok: Boolean(client.isReady?.()), label: 'Bot Discord' },
            database: { ok: Boolean(databaseHealth?.ok), label: 'Banco de dados' },
            dashboard: { ok: true, label: 'Dashboard' }
          },
          updatedAt: new Date().toISOString()
        });
      }


      if (req.method === 'GET' && pathname === '/api/public/plans') {
        return json(res, 200, { ok: true, plans: studio.PLANS.filter(plan => plan.key === 'pro') });
      }

      if (req.method === 'POST' && pathname === '/api/license/webhook') {
        const expected = String(process.env.NEXORA_LICENSE_WEBHOOK_SECRET || '').trim();
        const received = String(req.headers['x-nexora-webhook-secret'] || '').trim();
        if (!expected || !safeSecretEquals(received, expected)) return json(res, 401, { ok:false, error:'Webhook não autorizado.' });
        const body = await readBody(req);
        const guildId = String(body.guildId || '').trim();
        const plan = 'pro';
        if (!/^\d{16,22}$/.test(guildId)) return json(res, 400, { ok:false, error:'guildId inválido.' });
        const startsAt = Number(body.startsAt || Date.now());
        let expiresAt = Number(body.expiresAt || 0);
        if (!expiresAt) {
          const months = Math.max(1, Math.min(24, Number(body.months || 1)));
          expiresAt = addMonths(startsAt, months);
        }
        const license = webDb.upsertLicense({
          guildId, plan, status:'active', startsAt, expiresAt,
          customerDiscordId: body.customerDiscordId ? String(body.customerDiscordId) : null,
          note: cleanText(body.note || 'Licença ativada automaticamente por webhook.', 500)
        });
        invalidateRuntimeLicense(guildId);
        webDb.addAdminAudit({ actorId:'license-webhook', action:'license.webhook', guildId, details:{ plan, expiresAt } });
        studio.addNotification(guildId,{type:'success',title:'Licença ativada',message:`O plano ${plan.toUpperCase()} foi ativado automaticamente.`});
        return json(res, 200, { ok:true, license });
      }

      if (req.method === 'GET' && pathname === '/api/auth/discord') {
        const mode = ['dashboard', 'pro', 'whitelist'].includes(url.searchParams.get('mode'))
          ? url.searchParams.get('mode')
          : 'dashboard';
        const clientId = String(process.env.CLIENT_ID || '').trim();
        const redirectUri = discordRedirectUri();
        if (!clientId || !redirectUri || !process.env.DISCORD_CLIENT_SECRET) {
          return json(res, 503, { ok: false, error: 'OAuth do Discord não configurado no Railway.' });
        }
        const guildId = String(url.searchParams.get('guildId') || '');
        if (mode === 'whitelist' && !/^\d{15,22}$/.test(guildId)) return json(res, 400, { ok:false, error:'Servidor de whitelist inválido.' });
        const tab = ['apply','queue','config'].includes(url.searchParams.get('tab')) ? url.searchParams.get('tab') : 'apply';
        const state = signState({ mode, ...(mode === 'whitelist' ? { guildId, tab } : {}) });
        const params = new URLSearchParams({
          client_id: clientId,
          response_type: 'code',
          redirect_uri: redirectUri,
          scope: mode === 'pro' ? 'identify guilds.join' : 'identify guilds',
          state,
          prompt: 'consent'
        });
        return redirect(res, `https://discord.com/oauth2/authorize?${params.toString()}`);
      }

      if (req.method === 'GET' && pathname === '/api/auth/discord/callback') {
        const state = verifyState(url.searchParams.get('state'));
        const code = String(url.searchParams.get('code') || '');
        if (!state || !code) return json(res, 400, { ok: false, error: 'Autorização inválida ou expirada.' });

        const token = await exchangeCode(code);
        const user = await oauthUser(token.access_token);

        if (state.mode === 'pro') {
          await joinSupportGuild(token.access_token, user.id);
          const result = await purchases.createPurchaseTicket(client, user, state.mode);
          return redirect(res, `https://discord.com/channels/${result.channel.guild.id}/${result.channel.id}`);
        }

        const guilds = await oauthGuilds(token.access_token);
        const sessionToken = webDb.createSession({
          userId: user.id,
          username: user.global_name || user.username,
          avatarUrl: avatarUrl(user),
          guilds
        });
        if (state.mode === 'whitelist') {
          if (!/^\d{15,22}$/.test(String(state.guildId || '')) || !client.guilds.cache.has(String(state.guildId))) return json(res, 404, { ok:false, error:'Servidor de whitelist não encontrado.' });
          const destination = siteUrl() ? `${siteUrl()}/whitelist.html?guildId=${state.guildId}&tab=${encodeURIComponent(state.tab || 'apply')}` : `${publicBaseUrl()}/whitelist/${state.guildId}?tab=${encodeURIComponent(state.tab || 'apply')}`;
          return redirect(res, `${destination}#session=${encodeURIComponent(sessionToken)}`);
        }
        const site = siteUrl();
        if (!site) return json(res, 200, { ok: true, session: sessionToken, user: { id: user.id, username: user.global_name || user.username } });
        return redirect(res, `${site}/painel?v=${encodeURIComponent(PRODUCT.siteVersion || '5.14.0')}#session=${encodeURIComponent(sessionToken)}`);
      }

      if (req.method === 'GET' && pathname === '/api/session') {
        const session = getSession(req);
        if (!session) return json(res, 401, { ok: false, error: 'Sessão inválida ou expirada.' });
        return json(res, 200, {
          ok: true,
          user: { id: session.userId, username: session.username, avatarUrl: session.avatarUrl },
          expiresAt: session.expiresAt
        });
      }

      if (req.method === 'POST' && pathname === '/api/session/logout') {
        const token = bearer(req);
        if (token) webDb.revokeSession(token);
        return json(res, 200, { ok: true });
      }


      if (req.method === 'GET' && pathname === '/api/admin/me') {
        const session = getSession(req);
        if (!session) return json(res, 401, { ok: false, error: 'Sessão inválida ou expirada.' });
        const access = adminAccess(session.userId);
        return json(res, 200, {
          ok: true,
          authorized: access.authorized,
          owner: access.owner,
          masterOwner: Boolean(access.masterOwner),
          role: access.role,
          user: { id: session.userId, username: session.username, avatarUrl: session.avatarUrl }
        });
      }

      if (req.method === 'GET' && pathname === '/api/admin/licenses') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const licenses = webDb.listLicenses().map(item => adminLicenseRow(client, item));
        return json(res, 200, { ok: true, licenses, summary: adminSummary(licenses) });
      }

      if (req.method === 'POST' && pathname === '/api/admin/licenses') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const body = await readBody(req);
        const guildId = String(body.guildId || '').trim();
        if (!isDiscordId(guildId)) return json(res, 400, { ok: false, error: 'ID do servidor inválido.' });
        const plan = 'pro';
        const status = ['active', 'suspended'].includes(String(body.status || '').toLowerCase()) ? String(body.status).toLowerCase() : 'active';
        const startsAt = parseDateValue(body.startsAt, Date.now());
        const durationMonths = Math.max(0, Math.min(36, Number(body.durationMonths || 0)));
        const expiresAt = parseDateValue(body.expiresAt, durationMonths ? addMonths(startsAt, durationMonths) : null);
        if (!startsAt || !expiresAt || expiresAt <= startsAt) return json(res, 400, { ok: false, error: 'Informe um período de licença válido.' });
        const customerDiscordId = String(body.customerDiscordId || '').trim();
        if (customerDiscordId && !isDiscordId(customerDiscordId)) return json(res, 400, { ok: false, error: 'Discord ID do cliente inválido.' });
        const license = webDb.upsertLicense({
          guildId,
          plan,
          status,
          startsAt,
          expiresAt,
          customerDiscordId: customerDiscordId || null,
          note: cleanText(body.note, 500) || null
        });
        invalidateRuntimeLicense(guildId);
        webDb.addAdminAudit({ actorId: auth.session.userId, action: 'license.create', guildId, details: { plan, status, startsAt, expiresAt } });
        return json(res, 201, { ok: true, license: adminLicenseRow(client, license) });
      }

      const adminLicensePatch = routeMatch(pathname, '/api/admin/licenses/:guildId');
      if (req.method === 'PATCH' && adminLicensePatch) {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(adminLicensePatch.guildId || '').trim();
        const current = webDb.getLicense(guildId);
        if (!current) return json(res, 404, { ok: false, error: 'Licença não encontrada.' });
        const body = await readBody(req);
        let plan = current.plan;
        let status = current.status === 'expired' ? 'active' : current.status;
        let startsAt = current.startsAt;
        let expiresAt = current.expiresAt;
        let customerDiscordId = current.customerDiscordId;
        let note = current.note;
        const action = String(body.action || '').toLowerCase();
        if (action === 'renew') {
          const days = Math.max(1, Math.min(730, Number(body.days || 30)));
          const base = Math.max(Date.now(), Number(current.expiresAt || 0));
          expiresAt = base + days * 24 * 60 * 60 * 1000;
          if (startsAt > Date.now()) startsAt = Date.now();
          status = 'active';
        } else if (action === 'suspend') {
          status = 'suspended';
        } else if (action === 'reactivate') {
          status = 'active';
          if (expiresAt <= Date.now()) expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
        } else {
          if (Object.prototype.hasOwnProperty.call(body, 'plan')) {
            if (String(body.plan).toLowerCase() !== 'pro') return json(res, 400, { ok: false, error: 'O único plano comercial atual é o Nexora Pro.' });
            plan = 'pro';
          }
          if (Object.prototype.hasOwnProperty.call(body, 'status')) {
            if (!['active', 'suspended'].includes(String(body.status).toLowerCase())) return json(res, 400, { ok: false, error: 'Status inválido.' });
            status = String(body.status).toLowerCase();
          }
          if (Object.prototype.hasOwnProperty.call(body, 'startsAt')) startsAt = parseDateValue(body.startsAt, startsAt);
          if (Object.prototype.hasOwnProperty.call(body, 'expiresAt')) expiresAt = parseDateValue(body.expiresAt, expiresAt);
          if (Object.prototype.hasOwnProperty.call(body, 'customerDiscordId')) {
            const id = String(body.customerDiscordId || '').trim();
            if (id && !isDiscordId(id)) return json(res, 400, { ok: false, error: 'Discord ID do cliente inválido.' });
            customerDiscordId = id || null;
          }
          if (Object.prototype.hasOwnProperty.call(body, 'note')) note = cleanText(body.note, 500) || null;
        }
        if (!startsAt || !expiresAt || expiresAt <= startsAt) return json(res, 400, { ok: false, error: 'Período de licença inválido.' });
        const updated = webDb.upsertLicense({ guildId, plan, status, startsAt, expiresAt, customerDiscordId, note });
        invalidateRuntimeLicense(guildId);
        webDb.addAdminAudit({ actorId: auth.session.userId, action: action ? `license.${action}` : 'license.update', guildId, details: { plan, status, startsAt, expiresAt } });
        return json(res, 200, { ok: true, license: adminLicenseRow(client, updated) });
      }

      const adminLicenseDelete = routeMatch(pathname, '/api/admin/licenses/:guildId');
      if (req.method === 'DELETE' && adminLicenseDelete) {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(adminLicenseDelete.guildId || '').trim();
        if (!isDiscordId(guildId)) return json(res, 400, { ok: false, error: 'ID do servidor inválido.' });
        const existing = webDb.getLicense(guildId);
        if (!existing) return json(res, 404, { ok: false, error: 'Licença não encontrada.' });
        const removed = webDb.removeLicense(guildId);
        if (!removed) return json(res, 500, { ok: false, error: 'Não foi possível remover a licença.' });
        invalidateRuntimeLicense(guildId);
        webDb.addAdminAudit({ actorId: auth.session.userId, action: 'license.remove', guildId, details: { plan: existing.plan } });
        return json(res, 200, { ok: true, guildId });
      }

      // ==========================================================
      // KUROGRAM • ADMIN WEB
      // ==========================================================
      if (req.method === 'GET' && pathname === '/api/admin/servers') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        return json(res, 200, { ok:true, ...(await adminServersPayload(client)) });
      }

      const adminServerAction = routeMatch(pathname, '/api/admin/servers/:guildId/action');
      if (req.method === 'POST' && adminServerAction) {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guild = client.guilds.cache.get(String(adminServerAction.guildId));
        if (!guild) return json(res, 404, { ok:false, error:'Servidor não está conectado ao bot.' });
        const body = await readBody(req);
        const action = String(body.action || '').trim().toLowerCase();
        if (!['diagnose','repair','sync','backup'].includes(action)) return json(res, 400, { ok:false, error:'Ação operacional inválida.' });

        if (action === 'diagnose') {
          const diagnostics = await diagnosticsPayload(guild, { checkCommands:true });
          webDb.addAdminAudit({ actorId:auth.session.userId, action:'server.diagnose', guildId:guild.id, details:{ score:diagnostics.score, issues:diagnostics.issues.length } });
          return json(res, 200, { ok:true, action, diagnostics, server:await adminServerRow(guild) });
        }

        if (action === 'backup') {
          const id = studio.snapshotConfig(guild.id, studioSnapshotState(guild.id), { actorId:auth.session.userId, reason:'admin.backup', label:'Backup pela Central Nexora' });
          const physical = await createDatabaseBackup(`admin-${guild.id}`).catch(error => { logError('Admin physical backup', error, {guildId:guild.id,userId:auth.session.userId}); return null; });
          webDb.addAdminAudit({ actorId:auth.session.userId, action:'server.backup', guildId:guild.id, details:{ backupId:id, physical:Boolean(physical) } });
          return json(res, 200, { ok:true, action, backupId:id, physical:physical ? {name:require('node:path').basename(physical.path),size:physical.size,createdAt:physical.createdAt} : null, server:await adminServerRow(guild) });
        }

        if (action === 'sync') {
          let organizations=false;
          await syncGuildCommands(guild, client.commands);
          const cfg=getGuildConfig(guild.id);
          if (cfg.modules?.organizations === true && cfg.moduleOptIn?.organizations === true) {
            const panel=organizationDb.getDiscordPanel(guild.id);
            if (panel.enabled) {
              await organizationDiscord.ensureCatalog(guild,{actorId:auth.session.userId,force:true}).catch(error=>{ throw new Error(`Comandos sincronizados, mas Organizações falhou: ${error.message}`); });
              organizations=true;
            }
          }
          webDb.addAdminAudit({ actorId:auth.session.userId, action:'server.sync', guildId:guild.id, details:{ commands:true, organizations } });
          return json(res, 200, { ok:true, action, organizations, diagnostics:await diagnosticsPayload(guild,{checkCommands:true}), server:await adminServerRow(guild) });
        }

        snapshotBefore(guild.id, auth.session.userId, 'admin.repair', 'Antes do reparo pela Central Nexora');
        const fixed = await repairGuildFoundation(guild, client, auth.session.userId);
        const diagnostics = await diagnosticsPayload(guild, { checkCommands:true });
        webDb.addAdminAudit({ actorId:auth.session.userId, action:'server.repair', guildId:guild.id, details:{ fixed, score:diagnostics.score } });
        return json(res, 200, { ok:true, action, fixed, diagnostics, server:await adminServerRow(guild) });
      }


      if (req.method === 'GET' && pathname === '/api/admin/kurogram-next') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(url.searchParams.get('guildId') || '').trim();
        if (!isDiscordId(guildId)) return json(res, 400, { ok:false, error:'ID do servidor inválido.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return json(res, 404, { ok:false, error:'O bot não está neste servidor.' });
        const overview = kurogramNext.adminOverview(guildId);
        const reports = kurogramNext.listContentReports(guildId, 'open', 50);
        const scheduled = kurogramNext.db.prepare(`SELECT * FROM kurogram_scheduled_posts WHERE guild_id=? ORDER BY scheduled_at DESC LIMIT 40`).all(guildId);
        const entities = kurogramNext.listEntities(guildId, 100);
        const settings = kurogramNext.getModerationSettings(guildId);
        return json(res, 200, { ok:true, overview, reports, scheduled, entities, settings });
      }

      const adminKurogramNextReport = routeMatch(pathname, '/api/admin/kurogram-next/:guildId/report/:reportId');
      if (req.method === 'POST' && adminKurogramNextReport) {
        const auth = requireAdmin(req, res); if (!auth) return;
        const guildId=String(adminKurogramNextReport.guildId||'').trim();
        const reportId=Number(adminKurogramNextReport.reportId);
        if (!isDiscordId(guildId) || !Number.isSafeInteger(reportId) || reportId<1) return json(res,400,{ok:false,error:'Denúncia inválida.'});
        const body=await readBody(req);
        const action=String(body.action||'resolve').toLowerCase();
        kurogramNext.resolveContentReport(guildId, reportId, auth.session.userId, action==='dismiss'?'dismissed':'resolved');
        webDb.addAdminAudit({ actorId:auth.session.userId, action:`kurogram.content_report.${action}`, guildId, details:{reportId,note:cleanText(body.note||'',500)} });
        return json(res,200,{ok:true,reports:kurogramNext.listContentReports(guildId,'open',50),overview:kurogramNext.adminOverview(guildId)});
      }

      const adminKurogramNextSettings = routeMatch(pathname, '/api/admin/kurogram-next/:guildId/settings');
      if (req.method === 'POST' && adminKurogramNextSettings) {
        const auth=requireAdmin(req,res); if(!auth) return;
        const guildId=String(adminKurogramNextSettings.guildId||'').trim();
        if(!isDiscordId(guildId)) return json(res,400,{ok:false,error:'Servidor inválido.'});
        const body=await readBody(req);
        const settings=kurogramNext.updateModerationSettings(guildId, {
          max_mentions:body.maxMentions, blacklist:body.blacklist, duplicate_window_minutes:body.duplicateWindowMinutes,
          anonymous_qna_enabled:body.qnaEnabled, rankings_enabled:body.rankingsEnabled, dms_enabled:body.dmsEnabled
        });
        webDb.addAdminAudit({actorId:auth.session.userId,action:'kurogram.settings.update',guildId,details:settings});
        return json(res,200,{ok:true,settings});
      }

      const adminKurogramNextPostState = routeMatch(pathname, '/api/admin/kurogram-next/:guildId/post/:postId/state');
      if (req.method === 'POST' && adminKurogramNextPostState) {
        const auth=requireAdmin(req,res); if(!auth) return;
        const guildId=String(adminKurogramNextPostState.guildId||'').trim(); const postId=Number(adminKurogramNextPostState.postId);
        if(!isDiscordId(guildId)||!Number.isSafeInteger(postId)||postId<1) return json(res,400,{ok:false,error:'Publicação inválida.'});
        const body=await readBody(req);
        kurogramNext.setPostState(guildId,postId,{hidden_by_staff:Boolean(body.hidden),hidden_reason:cleanText(body.reason||'',500)});
        const refresher=kurogramCommand?.helpers?.refreshPostById;
        const discordRefreshed=typeof refresher==='function'?await refresher(client,guildId,postId).then(()=>true).catch(()=>false):false;
        webDb.addAdminAudit({actorId:auth.session.userId,action:body.hidden?'kurogram.post.hide':'kurogram.post.unhide',guildId,details:{postId,reason:cleanText(body.reason||'',500)}});
        return json(res,200,{ok:true,state:kurogramNext.getPostState(guildId,postId),discordRefreshed});
      }

      const adminKurogramNextSyncEntities = routeMatch(pathname, '/api/admin/kurogram-next/:guildId/sync-entities');
      if (req.method === 'POST' && adminKurogramNextSyncEntities) {
        const auth=requireAdmin(req,res); if(!auth) return;
        const guildId=String(adminKurogramNextSyncEntities.guildId||'').trim();
        if(!isDiscordId(guildId)) return json(res,400,{ok:false,error:'Servidor inválido.'});
        let count=0; try{count=kurogramNextWorker.syncEntitiesForGuild(guildId);}catch(error){return json(res,500,{ok:false,error:error.message||'Falha ao sincronizar perfis oficiais.'});}
        webDb.addAdminAudit({actorId:auth.session.userId,action:'kurogram.entities.sync',guildId,details:{count}});
        return json(res,200,{ok:true,count,entities:kurogramNext.listEntities(guildId,100)});
      }

      if (req.method === 'GET' && pathname === '/api/admin/kurogram') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(url.searchParams.get('guildId') || '').trim();
        if (!isDiscordId(guildId)) return json(res, 400, { ok:false, error:'ID do servidor inválido.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return json(res, 404, { ok:false, error:'O bot não está neste servidor.' });
        const query = cleanText(url.searchParams.get('query') || '', 100);
        const profiles = kurogramAdminWeb.searchProfiles(guildId, query, 60);
        return json(res, 200, {
          ok:true,
          guild:{ id:guild.id, name:guild.name, icon:guild.iconURL({size:128}) || null },
          stats:kurogramAdminWeb.guildStats(guildId),
          profiles
        });
      }

      if (req.method === 'GET' && pathname === '/api/admin/kurogram/profile') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(url.searchParams.get('guildId') || '').trim();
        const userId = String(url.searchParams.get('userId') || '').trim();
        if (!isDiscordId(guildId) || !isDiscordId(userId)) return json(res, 400, { ok:false, error:'Servidor ou usuário inválido.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return json(res, 404, { ok:false, error:'O bot não está neste servidor.' });
        const detail = kurogramAdminWeb.profileDetail(guildId, userId);
        if (!detail) return json(res, 404, { ok:false, error:'Perfil do Kurogram não encontrado.' });
        const member = await guild.members.fetch(userId).catch(() => null);
        return json(res, 200, {
          ok:true,
          detail,
          discord:{
            id:userId,
            name:member?.displayName || member?.user?.globalName || member?.user?.username || null,
            avatar:member?.displayAvatarURL?.({size:128}) || null
          }
        });
      }

      if (req.method === 'GET' && pathname === '/api/admin/kurogram/post') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(url.searchParams.get('guildId') || '').trim();
        const postId = Number(url.searchParams.get('postId'));
        if (!isDiscordId(guildId) || !Number.isSafeInteger(postId) || postId < 1) return json(res, 400, { ok:false, error:'Servidor ou publicação inválida.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return json(res, 404, { ok:false, error:'O bot não está neste servidor.' });
        let detail = kurogramAdminWeb.postDetail(guildId, postId);
        let recovered = false;
        if (!detail && typeof kurogramCommand?.helpers?.recoverPostById === 'function') {
          const recovery = await kurogramCommand.helpers.recoverPostById(client, guildId, postId, { maxMessages:1000 }).catch(() => null);
          recovered = Boolean(recovery?.recovered);
          detail = recovery?.post ? kurogramAdminWeb.postDetail(guildId, postId) : null;
          if (!detail && recovery?.reason === 'profile_missing') {
            return json(res, 409, {
              ok:false,
              error:`A mensagem do Post #${postId} existe no Discord, mas o perfil ${recovery.username ? `@${recovery.username}` : 'do autor'} não existe no banco atual. O post ficou órfão e não pode ser reindexado com segurança.`,
              discordMessageId:recovery.message?.id || null,
              discordChannelId:recovery.message?.channelId || null
            });
          }
        }
        if (!detail) return json(res, 404, { ok:false, error:`Publicação #${postId} não encontrada no banco nem nas mensagens recentes do Kurogram.` });
        if (recovered) {
          webDb.addAdminAudit({
            actorId:auth.session.userId,
            action:'kurogram.post.recover',
            guildId,
            targetUserId:detail.post?.user_id || null,
            details:{ postId, source:'discord_message' }
          });
          await kurogramAdminWeb.logWebAction(guild, `<@${auth.session.userId}>`, {
            action:`Publicação #${postId} reindexada pela Dashboard`,
            targetId:detail.post?.user_id || null,
            details:['♻️ Registro reconstruído a partir da mensagem existente no Discord.']
          });
        }
        return json(res, 200, { ok:true, detail, recovered });
      }

      const adminKurogramProfileLikes = routeMatch(pathname, '/api/admin/kurogram/:guildId/profile/:userId/likes');
      if (req.method === 'POST' && adminKurogramProfileLikes) {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(adminKurogramProfileLikes.guildId || '').trim();
        const userId = String(adminKurogramProfileLikes.userId || '').trim();
        if (!isDiscordId(guildId) || !isDiscordId(userId)) return json(res, 400, { ok:false, error:'Servidor ou usuário inválido.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return json(res, 404, { ok:false, error:'O bot não está neste servidor.' });
        const body = await readBody(req);
        let changed;
        try {
          changed = kurogramAdminWeb.adjustProfileLikes(guildId, userId, body.action, body.amount, auth.session.userId);
        } catch (error) {
          return json(res, 400, { ok:false, error:error.message || 'Não foi possível alterar os likes.' });
        }
        webDb.addAdminAudit({
          actorId:auth.session.userId,
          action:`kurogram.profile.likes.${String(body.action || '').toLowerCase()}`,
          guildId,
          targetUserId:userId,
          details:{ amount:body.amount ?? null, before:changed.before, after:changed.after }
        });
        await kurogramAdminWeb.logWebAction(guild, `<@${auth.session.userId}>`, {
          action:'Likes do perfil alterados pela Dashboard',
          targetId:userId,
          details:[
            `💗 **${changed.before.displayed}** → **${changed.after.displayed}**`,
            `📊 Automático: **${changed.after.automatic}**`,
            `🌐 Origem: **Dashboard Admin**`
          ]
        });
        return json(res, 200, { ok:true, detail:kurogramAdminWeb.profileDetail(guildId, userId) });
      }

      const adminKurogramProfileDelete = routeMatch(pathname, '/api/admin/kurogram/:guildId/profile/:userId');
      if (req.method === 'DELETE' && adminKurogramProfileDelete) {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(adminKurogramProfileDelete.guildId || '').trim();
        const userId = String(adminKurogramProfileDelete.userId || '').trim();
        if (!isDiscordId(guildId) || !isDiscordId(userId)) return json(res, 400, { ok:false, error:'Servidor ou usuário inválido.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return json(res, 404, { ok:false, error:'O bot não está neste servidor.' });
        let deleted;
        try { deleted = await kurogramAdminWeb.deleteProfile(guild, userId); }
        catch (error) { return json(res, 404, { ok:false, error:error.message || 'Não foi possível excluir o perfil.' }); }
        webDb.addAdminAudit({
          actorId:auth.session.userId,
          action:'kurogram.profile.delete',
          guildId,
          targetUserId:userId,
          details:{ username:deleted.profile?.username || null, postsDeleted:deleted.result?.postsDeleted || 0, cleanup:deleted.cleanup }
        });
        await kurogramAdminWeb.logWebAction(guild, `<@${auth.session.userId}>`, {
          action:'Perfil excluído pela Dashboard',
          targetId:userId,
          color:0xED4245,
          details:[
            `🏷️ Perfil: **@${deleted.profile.username}**`,
            `📸 Registros removidos: **${deleted.result?.postsDeleted || 0}**`,
            `🧹 Mensagens removidas: **${deleted.cleanup.messagesDeleted}**`,
            `💬 Tópicos removidos: **${deleted.cleanup.threadsDeleted}**`
          ]
        });
        return json(res, 200, { ok:true, deleted });
      }

      const adminKurogramPostLikes = routeMatch(pathname, '/api/admin/kurogram/:guildId/post/:postId/likes');
      if (req.method === 'POST' && adminKurogramPostLikes) {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const guildId = String(adminKurogramPostLikes.guildId || '').trim();
        const postId = Number(adminKurogramPostLikes.postId);
        if (!isDiscordId(guildId) || !Number.isSafeInteger(postId) || postId < 1) return json(res, 400, { ok:false, error:'Servidor ou publicação inválida.' });
        const guild = client.guilds.cache.get(guildId);
        if (!guild) return json(res, 404, { ok:false, error:'O bot não está neste servidor.' });
        const body = await readBody(req);
        let recovered = false;
        if (!kurogramAdminWeb.postDetail(guildId, postId) && typeof kurogramCommand?.helpers?.recoverPostById === 'function') {
          const recovery = await kurogramCommand.helpers.recoverPostById(client, guildId, postId, { maxMessages:1000 }).catch(() => null);
          recovered = Boolean(recovery?.recovered);
          if (!recovery?.post && recovery?.reason === 'profile_missing') {
            return json(res, 409, {
              ok:false,
              error:`A mensagem do Post #${postId} existe, mas o perfil ${recovery.username ? `@${recovery.username}` : 'do autor'} não está no banco. Não é seguro reconstruir o dono automaticamente.`
            });
          }
        }
        let changed;
        try {
          changed = kurogramAdminWeb.adjustPostLikes(guildId, postId, body.action, body.amount, auth.session.userId);
        } catch (error) {
          return json(res, 400, { ok:false, error:error.message || 'Não foi possível alterar os likes da publicação.' });
        }
        const refresher = kurogramCommand?.helpers?.refreshPostById;
        const discordRefreshed = typeof refresher === 'function'
          ? await refresher(client, guildId, postId).then(() => true).catch(() => false)
          : false;
        webDb.addAdminAudit({
          actorId:auth.session.userId,
          action:`kurogram.post.likes.${String(body.action || '').toLowerCase()}`,
          guildId,
          targetUserId:changed.post.user_id,
          details:{ postId, amount:body.amount ?? null, before:changed.before, after:changed.after, discordRefreshed, recovered }
        });
        await kurogramAdminWeb.logWebAction(guild, `<@${auth.session.userId}>`, {
          action:`Likes da publicação #${postId} alterados pela Dashboard`,
          targetId:changed.post.user_id,
          details:[
            `💗 Exibidos: **${changed.before.displayed}** → **${changed.after.displayed}**`,
            `👤 Reais: **${changed.after.real}**`,
            `🎭 Manipulados: **${changed.after.manipulated}**`
          ]
        });
        return json(res, 200, { ok:true, detail:kurogramAdminWeb.postDetail(guildId, postId), discordRefreshed, recovered });
      }

      if (req.method === 'GET' && pathname === '/api/admin/audit') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        return json(res, 200, { ok: true, audit: webDb.listAdminAudit(url.searchParams.get('limit') || 100) });
      }


      if (req.method === 'GET' && pathname === '/api/admin/releases') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        return json(res, 200, { ok:true, releases:studio.listReleases(40) });
      }

      if (req.method === 'POST' && pathname === '/api/admin/releases') {
        const auth = requireAdmin(req, res);
        if (!auth) return;
        const body = await readBody(req);
        const title = cleanText(body.title, 140);
        const content = cleanText(body.body, 4000);
        if (!title || !content) return json(res, 400, {ok:false,error:'Título e conteúdo são obrigatórios.'});
        const audience = ['all','pro'].includes(String(body.audience || '').toLowerCase()) ? String(body.audience).toLowerCase() : 'all';
        const sendDiscord = body.discord === true;
        const id = studio.addRelease({version:cleanText(body.version,40),title,body:content,audience,createdBy:auth.session.userId});
        let notified = 0;
        let posted = 0;
        for (const guild of client.guilds.cache.values()) {
          const license = licensePayload(guild.id);
          if (audience !== 'all' && license.plan !== audience) continue;
          studio.addNotification(guild.id,{type:'update',title:`Novidade: ${title}`,message:content.slice(0,500)});
          notified += 1;
          if (sendDiscord) {
            const cfg = getGuildConfig(guild.id);
            const channelId = getChannelId(guild.id, 'nexora_news', cfg.channels?.announcements || '');
            const channel = channelId ? guild.channels.cache.get(channelId) : null;
            if (channel?.isTextBased?.() && typeof channel.send === 'function') {
              const color = Number.parseInt(String(cfg.theme?.primary || '#5865F2').replace('#',''),16);
              const embed = new EmbedBuilder().setColor(Number.isFinite(color)?color:0x5865F2).setTitle(`✨ ${title}`).setDescription(content).setFooter({text:`NEXORA ${cleanText(body.version,40) || ''}`.trim()}).setTimestamp();
              if (await channel.send({embeds:[embed]}).then(()=>true).catch(()=>false)) posted += 1;
            }
          }
        }
        webDb.addAdminAudit({actorId:auth.session.userId,action:'release.create',details:{id,title,audience,sendDiscord,notified,posted}});
        return json(res,201,{ok:true,id,notified,posted,releases:studio.listReleases(40)});
      }

      if (req.method === 'GET' && pathname === '/api/admin/access') {
        const auth = requireAdmin(req, res, { ownerOnly: true });
        if (!auth) return;
        const masterId = masterOwnerId();
        const users = webDb.listAdminUsers().filter(item => String(item.userId) !== String(masterId || ''));
        return json(res, 200, {
          ok: true,
          masterOwnerId: masterId || null,
          ownerId: ownerId() || null,
          ownerIds: ownerIds(),
          users,
          envAdmins: envAdminIds(),
          legacyOwnerIds: legacyEnvOwnerIds(),
          canManageOwners: Boolean(auth.access.masterOwner)
        });
      }

      if (req.method === 'POST' && pathname === '/api/admin/access') {
        const auth = requireAdmin(req, res, { ownerOnly: true });
        if (!auth) return;
        const body = await readBody(req);
        const userId = String(body.userId || '').trim();
        const role = String(body.role || 'admin').toLowerCase() === 'owner' ? 'owner' : 'admin';
        if (!isDiscordId(userId)) return json(res, 400, { ok: false, error: 'Discord ID inválido.' });
        if (isMasterOwner(userId)) return json(res, 400, { ok: false, error: 'O Master Owner já possui acesso total e é gerenciado pelo Railway.' });
        if (role === 'owner' && !auth.access.masterOwner) {
          return json(res, 403, { ok: false, error: 'Somente o Master Owner pode adicionar ou promover proprietários da NEXORA.' });
        }
        const current = webDb.getAdminUser(userId);
        if (current?.role === 'owner' && role !== 'owner' && !auth.access.masterOwner) {
          return json(res, 403, { ok: false, error: 'Somente o Master Owner pode alterar o acesso de outro proprietário.' });
        }
        const record = webDb.upsertAdminUser({ userId, role, active: true, addedBy: auth.session.userId });
        const action = role === 'owner' ? 'owner.add' : 'admin.add';
        webDb.addAdminAudit({ actorId: auth.session.userId, action, targetUserId: userId, details: { role } });
        return json(res, 201, { ok: true, user: record });
      }

      const adminAccessDelete = routeMatch(pathname, '/api/admin/access/:userId');
      if (req.method === 'DELETE' && adminAccessDelete) {
        const auth = requireAdmin(req, res, { ownerOnly: true });
        if (!auth) return;
        const userId = String(adminAccessDelete.userId || '').trim();
        if (isMasterOwner(userId)) return json(res, 400, { ok: false, error: 'O Master Owner não pode ser removido pelo Dashboard.' });
        const current = webDb.getAdminUser(userId);
        if (!current) return json(res, 404, { ok: false, error: 'Acesso não encontrado.' });
        if (current.role === 'owner' && !auth.access.masterOwner) {
          return json(res, 403, { ok: false, error: 'Somente o Master Owner pode remover outro proprietário da NEXORA.' });
        }
        const removed = webDb.removeAdminUser(userId);
        webDb.addAdminAudit({ actorId: auth.session.userId, action: current.role === 'owner' ? 'owner.remove' : 'admin.remove', targetUserId: userId });
        return json(res, 200, { ok: true, removed });
      }

      if (req.method === 'GET' && pathname === '/api/guilds') {
        const session = getSession(req);
        if (!session) return json(res, 401, { ok: false, error: 'Sessão inválida ou expirada.' });
        const visible = [];
        const source = adminAccess(session.userId).authorized
          ? [...client.guilds.cache.values()].map(guild => ({ id: guild.id }))
          : (session.guilds || []);
        for (const item of source) {
          const guild = client.guilds.cache.get(String(item.id));
          if (!guild) continue;
          const access = guildAccess(session, guild.id, guild);
          if (!access.allowed) continue;
          visible.push({
            id: guild.id,
            name: guild.name,
            icon: guild.iconURL({ size: 128 }) || null,
            memberCount: guild.memberCount,
            license: licensePayload(guild.id),
            access: guildAccessPayload(access),
            wipeAccess: wipeAccessPayload(session, guild)
          });
        }
        visible.sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
        return json(res, 200, { ok: true, guilds: visible });
      }

      const licenseGet = routeMatch(pathname, '/api/guild/:guildId/license');
      if (req.method === 'GET' && licenseGet) {
        const auth = requireGuildAccess(req, res, client, licenseGet.guildId);
        if (!auth) return;
        return json(res, 200, { ok: true, license: licensePayload(licenseGet.guildId), access: guildAccessPayload(auth.access) });
      }

      const guildGet = routeMatch(pathname, '/api/guild/:guildId');
      if (req.method === 'GET' && guildGet) {
        const auth = requireGuildAccess(req, res, client, guildGet.guildId);
        if (!auth) return;
        return json(res, 200, { ok: true, guild: auth.access.role === 'organization_leader' ? await organizationLeaderGuildPayload(auth.guild) : await guildPayload(auth.guild), access: guildAccessPayload(auth.access), wipeAccess: wipeAccessPayload(auth.session, auth.guild) });
      }


      const organizationsRoute = routeMatch(pathname, '/api/guild/:guildId/organizations');
      if (req.method === 'GET' && organizationsRoute) {
        const auth = requireGuildAccess(req, res, client, organizationsRoute.guildId, 'organizations');
        if (!auth) return;
        const type = cleanText(url.searchParams.get('type') || '', 24).toLowerCase();
        const status = cleanText(url.searchParams.get('status') || '', 24).toLowerCase();
        const q = cleanText(url.searchParams.get('q') || '', 100);
        const includeArchived = url.searchParams.get('archived') === '1';
        let organizations = auth.access.role === 'organization_leader'
          ? organizationDb.listOrganizationsForManager(auth.guild.id, auth.session.userId, { includeArchived })
          : organizationDb.listOrganizations(auth.guild.id, { type, status, q, includeArchived });
        if (auth.access.role === 'organization_leader') {
          if (type) organizations = organizations.filter(item => item.type === type);
          if (status) organizations = organizations.filter(item => item.status === status);
          if (q) {
            const query = q.toLowerCase();
            organizations = organizations.filter(item => `${item.name} ${item.tag || ''} ${item.description || ''}`.toLowerCase().includes(query));
          }
        }
        organizations = organizations.map(item => organizationSummaryRow(auth.guild.id, item));
        const directory = await organizationMemberDirectory(auth.guild);
        const cfg = getGuildConfig(auth.guild.id);
        const moduleEnabled = cfg.modules?.organizations === true && cfg.moduleOptIn?.organizations === true;
        const scopedStats = auth.access.role === 'organization_leader'
          ? {
              total: organizations.length,
              recruiting: organizations.filter(item => item.recruitment_status !== 'closed').length,
              members: organizations.reduce((sum, item) => sum + Number(item.memberCount || 0), 0),
              activeMissions: organizations.reduce((sum, item) => sum + Number(item.activeMissions || 0), 0),
              pendingApplications: organizations.reduce((sum, item) => sum + Number(item.pendingApplications || 0), 0)
            }
          : organizationDb.stats(auth.guild.id);
        return json(res, 200, {
          ok:true,
          settings:organizationDb.getSettings(auth.guild.id),
          stats:scopedStats,
          organizations,
          directory,
          channels:auth.access.role === 'organization_leader' ? organizationVisibleChannels(auth.guild, auth.session.userId) : messageChannelPayload(auth.guild),
          legacy:auth.access.role === 'organization_leader' ? null : organizationDb.legacyPreview(auth.guild.id),
          moduleEnabled,
          canCreate:auth.access.role !== 'organization_leader',
          access:guildAccessPayload(auth.access)
        });
      }

      if (req.method === 'POST' && organizationsRoute) {
        const auth = requireGuildAccess(req, res, client, organizationsRoute.guildId, 'organizations');
        if (!auth) return;
        if (auth.access.role === 'organization_leader') return json(res, 403, { ok:false, error:'Líderes podem gerenciar a própria organização, mas não criar novas.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          if (body.discordMemberRoleId) body.discordMemberRoleId = organizationRoleValidation(auth.guild, body.discordMemberRoleId, 'Cargo de membro');
          if (body.discordLeaderRoleId) body.discordLeaderRoleId = organizationRoleValidation(auth.guild, body.discordLeaderRoleId, 'Cargo de líder');
          if (body.announcementChannelId) body.announcementChannelId = organizationChannelValidation(auth.guild, body.announcementChannelId);
          organizationLeadershipValidation(body);
          for (const key of ['leaderId','coLeaderId','advisorId']) {
            if (!body[key]) continue;
            const member = await auth.guild.members.fetch(String(body[key])).catch(() => null);
            if (!member || member.user?.bot) return json(res, 400, { ok:false, error:`${key === 'leaderId' ? 'Líder' : key === 'coLeaderId' ? 'Vice-líder' : 'Orientador'} inválido.` });
          }
          const organization = organizationDb.createOrganization({ ...body, guildId:auth.guild.id, createdBy:auth.session.userId });
          const sync = organization.leader_id ? await syncOrganizationMemberRoles(auth.guild, organization, organization.leader_id, { leader:true }) : { ok:true, changed:0 };
          webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'organizations.create', details:{ organizationId:organization.id, name:organization.name, type:organization.type } });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 201, { ok:true, organization:await organizationDetailPayload(auth.guild, organization.id), sync });
        } catch (error) {
          return json(res, 400, { ok:false, error:error.message });
        }
      }

      const organizationSettingsRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/settings');
      if (req.method === 'PATCH' && organizationSettingsRoute) {
        const auth = requireGuildAccess(req, res, client, organizationSettingsRoute.guildId, 'organizations');
        if (!auth) return;
        if (auth.access.role === 'organization_leader') return json(res, 403, { ok:false, error:'Somente a administração pode alterar as configurações globais de Organizações.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const settings = organizationDb.setSettings(auth.guild.id, body, auth.session.userId);
        webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'organizations.settings.update', details:settings });
        return json(res, 200, { ok:true, settings });
      }


      const organizationDiscordRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/discord');
      if (req.method === 'GET' && organizationDiscordRoute) {
        const auth = requireGuildAccess(req, res, client, organizationDiscordRoute.guildId, 'organizations');
        if (!auth) return;
        const state = organizationDb.getDiscordPanel(auth.guild.id);
        const channel = state.channelId ? auth.guild.channels.cache.get(String(state.channelId)) : null;
        let messageExists = false;
        if (channel?.isTextBased?.() && state.messageId) {
          messageExists = Boolean(await channel.messages.fetch(String(state.messageId)).catch(() => null));
        }
        return json(res, 200, {
          ok:true,
          discordPanel:{
            ...state,
            channelExists:Boolean(channel),
            channelName:channel?.name || null,
            messageExists,
            cardCount:organizationDb.listDiscordCards(auth.guild.id).length
          }
        });
      }
      if (req.method === 'POST' && organizationDiscordRoute) {
        const auth = requireGuildAccess(req, res, client, organizationDiscordRoute.guildId, 'organizations');
        if (!auth) return;
        if (auth.access.role === 'organization_leader') return json(res, 403, { ok:false, error:'Somente a administração pode alterar o catálogo global do Discord.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const cfg = getGuildConfig(auth.guild.id);
        if (!(cfg.modules?.organizations === true && cfg.moduleOptIn?.organizations === true)) return json(res, 409, { ok:false, error:'Ative o módulo Organizações antes de sincronizar o catálogo do Discord.' });
        const body = await readBody(req);
        let channelId = body.channelId;
        try { if (channelId) channelId = organizationChannelValidation(auth.guild, channelId); }
        catch (error) { return json(res, 400, { ok:false, error:error.message }); }
        const previousState = organizationDb.getDiscordPanel(auth.guild.id);
        let state = organizationDb.setDiscordPanel(auth.guild.id, {
          enabled: body.enabled,
          autoSync: body.autoSync,
          channelId: body.channelId === undefined ? undefined : (channelId || null),
          messageId: body.channelId === undefined ? undefined : null
        }, auth.session.userId);
        if (state.enabled && body.sync !== false) {
          try {
            const result = await organizationDiscord.ensureCatalog(auth.guild, { actorId:auth.session.userId, force:true });
            state = result.state || organizationDb.getDiscordPanel(auth.guild.id);
            if (previousState.messageId && previousState.channelId && String(previousState.channelId) !== String(result.channel?.id || state.channelId || '')) {
              const oldChannel = auth.guild.channels.cache.get(String(previousState.channelId));
              const oldMessage = oldChannel?.isTextBased?.() ? await oldChannel.messages.fetch(String(previousState.messageId)).catch(() => null) : null;
              if (oldMessage) await oldMessage.delete().catch(() => null);
            }
          } catch (error) {
            return json(res, 502, { ok:false, error:error.message, discordPanel:organizationDb.getDiscordPanel(auth.guild.id) });
          }
        }
        return json(res, 200, { ok:true, discordPanel:state });
      }

      const organizationLegacyImportRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/import-legacy');
      if (req.method === 'POST' && organizationLegacyImportRoute) {
        const auth = requireGuildAccess(req, res, client, organizationLegacyImportRoute.guildId, 'organizations');
        if (!auth) return;
        if (auth.access.role === 'organization_leader') return json(res, 403, { ok:false, error:'Somente a administração pode importar sistemas antigos.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        try {
          const result = organizationDb.importLegacy(auth.guild.id, auth.session.userId);
          webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'organizations.legacy.import', details:{ count:result.count } });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 200, { ok:true, ...result });
        } catch (error) {
          return json(res, 400, { ok:false, error:error.message });
        }
      }

      const organizationItemRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId');
      if (req.method === 'GET' && organizationItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationItemRoute.organizationId);
        if (!organization) return;
        const detail = await organizationDetailPayload(auth.guild, organization.id);
        return json(res, 200, { ok:true, ...detail, access:guildAccessPayload(auth.access) });
      }

      if (req.method === 'PATCH' && organizationItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationItemRoute.guildId, 'organizations');
        if (!auth) return;
        const current = requireOrganizationAccess(auth, res, organizationItemRoute.organizationId);
        if (!current) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const raw = await readBody(req);
        const body = auth.access.role === 'organization_leader' ? organizationLeaderPatch(raw) : raw;
        try {
          if (body.discordMemberRoleId !== undefined) body.discordMemberRoleId = organizationRoleValidation(auth.guild, body.discordMemberRoleId, 'Cargo de membro');
          if (body.discordLeaderRoleId !== undefined) body.discordLeaderRoleId = organizationRoleValidation(auth.guild, body.discordLeaderRoleId, 'Cargo de líder');
          if (body.announcementChannelId !== undefined) body.announcementChannelId = organizationChannelValidation(auth.guild, body.announcementChannelId);
          if (auth.access.role !== 'organization_leader') {
            organizationLeadershipValidation({
              leaderId: body.leaderId === undefined ? current.leader_id : body.leaderId,
              coLeaderId: body.coLeaderId === undefined ? current.co_leader_id : body.coLeaderId,
              advisorId: body.advisorId === undefined ? current.advisor_id : body.advisorId
            });
            for (const key of ['leaderId','coLeaderId','advisorId']) {
              if (!body[key]) continue;
              const member = await auth.guild.members.fetch(String(body[key])).catch(() => null);
              if (!member || member.user?.bot) return json(res, 400, { ok:false, error:`${key === 'leaderId' ? 'Líder' : key === 'coLeaderId' ? 'Vice-líder' : 'Orientador'} inválido.` });
            }
          }
          const updated = organizationDb.updateOrganization(auth.guild.id, current.id, body, auth.session.userId);
          const syncResults = [];
          const leaderChanged = String(current.leader_id || '') !== String(updated?.leader_id || '');
          const leaderRoleChanged = String(current.discord_leader_role_id || '') !== String(updated?.discord_leader_role_id || '');
          if (current.leader_id && (leaderChanged || leaderRoleChanged)) {
            syncResults.push(await syncOrganizationMemberRoles(auth.guild, current, current.leader_id, { remove:true, leader:true, includeMember:false }));
          }
          if (updated?.leader_id) {
            syncResults.push(await syncOrganizationMemberRoles(auth.guild, updated, updated.leader_id, { leader:true }));
          }
          const sync = {
            ok: syncResults.every(item => item?.ok !== false),
            changed: syncResults.reduce((sum,item) => sum + Number(item?.changed || 0), 0),
            warnings: syncResults.map(item => item?.warning).filter(Boolean)
          };
          webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'organizations.update', details:{ organizationId:current.id, fields:Object.keys(body), leaderChanged } });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 200, { ok:true, ...(await organizationDetailPayload(auth.guild, current.id)), sync });
        } catch (error) {
          return json(res, 400, { ok:false, error:error.message });
        }
      }

      if (req.method === 'DELETE' && organizationItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationItemRoute.guildId, 'organizations');
        if (!auth) return;
        if (auth.access.role === 'organization_leader') return json(res, 403, { ok:false, error:'Somente a administração pode arquivar uma organização.' });
        const organization = requireOrganizationAccess(auth, res, organizationItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const archived = organizationDb.archiveOrganization(auth.guild.id, organization.id, auth.session.userId);
        webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'organizations.archive', details:{ organizationId:organization.id, name:organization.name } });
        organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
        return json(res, 200, { ok:true, organization:archived });
      }

      const organizationRolesRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/roles');
      if (req.method === 'POST' && organizationRolesRoute) {
        const auth = requireGuildAccess(req, res, client, organizationRolesRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationRolesRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const role = organizationDb.upsertRole({ ...body, guildId:auth.guild.id, organizationId:organization.id, actorId:auth.session.userId });
          return json(res, 201, { ok:true, role, roles:organizationDb.listRoles(auth.guild.id, organization.id) });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationRoleItemRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/roles/:roleId');
      if (req.method === 'PATCH' && organizationRoleItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationRoleItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationRoleItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const role = organizationDb.upsertRole({ ...body, roleId:organizationRoleItemRoute.roleId, guildId:auth.guild.id, organizationId:organization.id, actorId:auth.session.userId });
          return json(res, 200, { ok:true, role, roles:organizationDb.listRoles(auth.guild.id, organization.id) });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }
      if (req.method === 'DELETE' && organizationRoleItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationRoleItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationRoleItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        try {
          const removed = organizationDb.deleteRole(auth.guild.id, organization.id, organizationRoleItemRoute.roleId, auth.session.userId);
          return json(res, 200, { ok:true, removed, roles:organizationDb.listRoles(auth.guild.id, organization.id) });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationMembersRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/members');
      if (req.method === 'POST' && organizationMembersRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMembersRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMembersRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const member = await auth.guild.members.fetch(String(body.userId || '')).catch(() => null);
        if (!member || member.user?.bot) return json(res, 400, { ok:false, error:'Selecione um membro válido do servidor.' });
        try {
          const record = organizationDb.upsertMember({ ...body, guildId:auth.guild.id, organizationId:organization.id, userId:member.id, actorId:auth.session.userId });
          const sync = await syncOrganizationMemberRoles(auth.guild, organization, member.id, { leader:String(organization.leader_id||'') === member.id });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 201, { ok:true, member:organizationDisplayMember(auth.guild,record), members:(await organizationDetailPayload(auth.guild,organization.id)).members, sync });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationMemberItemRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/members/:userId');
      if (req.method === 'PATCH' && organizationMemberItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMemberItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMemberItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const member = await auth.guild.members.fetch(String(organizationMemberItemRoute.userId)).catch(() => null);
        if (!member || member.user?.bot) return json(res, 400, { ok:false, error:'Membro não encontrado no servidor.' });
        const body = await readBody(req);
        try {
          const record = organizationDb.upsertMember({ ...body, guildId:auth.guild.id, organizationId:organization.id, userId:member.id, actorId:auth.session.userId });
          const sync = await syncOrganizationMemberRoles(auth.guild, organization, member.id, { leader:String(organization.leader_id||'') === member.id });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 200, { ok:true, member:organizationDisplayMember(auth.guild,record), sync });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }
      if (req.method === 'DELETE' && organizationMemberItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMemberItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMemberItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        try {
          const removed = organizationDb.removeMember(auth.guild.id, organization.id, organizationMemberItemRoute.userId, auth.session.userId);
          const sync = removed ? await syncOrganizationMemberRoles(auth.guild, organization, organizationMemberItemRoute.userId, { remove:true, leader:false }) : { ok:true, changed:0 };
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 200, { ok:true, removed, sync });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationMissionsRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/missions');
      if (req.method === 'POST' && organizationMissionsRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMissionsRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMissionsRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const mission = organizationDb.createMission({ ...body, guildId:auth.guild.id, organizationId:organization.id, actorId:auth.session.userId });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 201, { ok:true, mission });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationMissionItemRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/missions/:missionId');
      if (req.method === 'PATCH' && organizationMissionItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMissionItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMissionItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const mission = organizationDb.updateMission(auth.guild.id, organization.id, organizationMissionItemRoute.missionId, body, auth.session.userId);
          if (!mission) return json(res, 404, { ok:false, error:'Missão não encontrada.' });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 200, { ok:true, mission });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }
      if (req.method === 'DELETE' && organizationMissionItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMissionItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMissionItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const removed = organizationDb.deleteMission(auth.guild.id, organization.id, organizationMissionItemRoute.missionId, auth.session.userId);
        organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
        return json(res, 200, { ok:true, removed });
      }


      const organizationMissionParticipantRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/missions/:missionId/participants/:userId');
      if (['PUT','DELETE'].includes(req.method) && organizationMissionParticipantRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMissionParticipantRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMissionParticipantRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const member = await auth.guild.members.fetch(String(organizationMissionParticipantRoute.userId)).catch(() => null);
        if (!member || member.user?.bot) return json(res, 400, { ok:false, error:'Participante não encontrado no servidor.' });
        try {
          const participants = organizationDb.setMissionParticipant(auth.guild.id, organization.id, organizationMissionParticipantRoute.missionId, member.id, req.method === 'PUT', auth.session.userId);
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 200, { ok:true, participants });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationMediaRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/media');
      if (req.method === 'POST' && organizationMediaRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMediaRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMediaRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const media = organizationDb.addMedia({ ...body, guildId:auth.guild.id, organizationId:organization.id, actorId:auth.session.userId });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 201, { ok:true, media });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationMediaItemRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/media/:mediaId');
      if (req.method === 'DELETE' && organizationMediaItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationMediaItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationMediaItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const removed = organizationDb.deleteMedia(auth.guild.id, organization.id, organizationMediaItemRoute.mediaId, auth.session.userId);
        organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
        return json(res, 200, { ok:true, removed });
      }

      const organizationApplicationsRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/applications');
      if (req.method === 'POST' && organizationApplicationsRoute) {
        const auth = requireGuildAccess(req, res, client, organizationApplicationsRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationApplicationsRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const member = await auth.guild.members.fetch(String(body.userId || '')).catch(() => null);
        if (!member || member.user?.bot) return json(res, 400, { ok:false, error:'Candidato inválido.' });
        try {
          const application = organizationDb.createApplication({ ...body, guildId:auth.guild.id, organizationId:organization.id, userId:member.id, actorId:auth.session.userId });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 201, { ok:true, application });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationApplicationItemRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/applications/:applicationId');
      if (req.method === 'PATCH' && organizationApplicationItemRoute) {
        const auth = requireGuildAccess(req, res, client, organizationApplicationItemRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationApplicationItemRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const application = organizationDb.reviewApplication(auth.guild.id, organization.id, organizationApplicationItemRoute.applicationId, { ...body, reviewedBy:auth.session.userId });
          if (!application) return json(res, 404, { ok:false, error:'Candidatura não encontrada.' });
          let sync = { ok:true, changed:0 };
          if (application.status === 'approved') sync = await syncOrganizationMemberRoles(auth.guild, organization, application.user_id, { leader:false });
          organizationDiscord.scheduleGuildRefresh(auth.guild, { actorId:auth.session.userId });
          return json(res, 200, { ok:true, application, sync });
        } catch (error) { return json(res, 400, { ok:false, error:error.message }); }
      }

      const organizationPublishRoute = routeMatch(pathname, '/api/guild/:guildId/organizations/:organizationId/publish');
      if (req.method === 'POST' && organizationPublishRoute) {
        const auth = requireGuildAccess(req, res, client, organizationPublishRoute.guildId, 'organizations');
        if (!auth) return;
        const organization = requireOrganizationAccess(auth, res, organizationPublishRoute.organizationId);
        if (!organization) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const cfg = getGuildConfig(auth.guild.id);
        const moduleEnabled = cfg.modules?.organizations === true && cfg.moduleOptIn?.organizations === true;
        if (!moduleEnabled) return json(res, 409, { ok:false, error:'Ative o módulo Organizações antes de publicar o painel no Discord.' });
        const body = await readBody(req);
        let channelId;
        try { channelId = organizationChannelValidation(auth.guild, body.channelId || organization.announcement_channel_id); }
        catch (error) { return json(res, 400, { ok:false, error:error.message }); }
        if (!channelId) return json(res, 400, { ok:false, error:'Escolha um canal de anúncios.' });
        const channel = auth.guild.channels.cache.get(channelId);
        const detail = organizationDb.detail(auth.guild.id, organization.id);
        const typeLabel = ({gang:'Gangue',group:'Grupo',club:'Clube',race:'Raça',faction:'Facção',team:'Equipe',family:'Família',guild:'Guilda',custom:'Organização'})[organization.type] || 'Organização';
        const recruitmentLabel = ({open:'Aberto',approval:'Por aprovação',invite:'Somente convite',closed:'Fechado'})[organization.recruitment_status] || organization.recruitment_status;
        const color = Number.parseInt(String(organization.color || '#5865F2').replace('#',''),16) || 0x5865F2;
        const embed = new EmbedBuilder()
          .setColor(color)
          .setTitle(`${organization.tag ? `[${organization.tag}] ` : ''}${organization.name}`)
          .setDescription((organization.description || organization.lore || 'Sem descrição.').slice(0,3900))
          .addFields(
            { name:'Tipo', value:typeLabel, inline:true },
            { name:'Líder', value:organization.leader_id ? `<@${organization.leader_id}>` : 'Não definido', inline:true },
            { name:'Membros', value:`${Number(detail?.stats?.members || 0)}${organization.capacity ? ` / ${organization.capacity}` : ''}`, inline:true },
            { name:'Recrutamento', value:recruitmentLabel, inline:true },
            { name:'Missões ativas', value:String(detail?.stats?.missionsActive || 0), inline:true },
            { name:'Local / base', value:organization.location || 'Não definido', inline:true }
          )
          .setFooter({ text:'Nexora • Organizações' })
          .setTimestamp();
        if (organization.logo_url) { try { embed.setThumbnail(new URL(organization.logo_url).toString()); } catch {} }
        const banner = organization.banner_url || organization.gif_url;
        if (banner) { try { embed.setImage(new URL(banner).toString()); } catch {} }
        const sent = await channel.send({ embeds:[embed] }).catch(error => ({ error }));
        if (sent?.error) return json(res, 502, { ok:false, error:`Não consegui publicar no Discord: ${sent.error.message}` });
        organizationDb.log({ guildId:auth.guild.id, organizationId:organization.id, actorId:auth.session.userId, action:'discord.publish', details:{ channelId, messageId:sent.id } });
        return json(res, 200, { ok:true, channelId, messageId:sent.id });
      }

      const rolePermissionsRoute = routeMatch(pathname, '/api/guild/:guildId/permissions');
      if (req.method === 'GET' && rolePermissionsRoute) {
        const auth = requireGuildAccess(req, res, client, rolePermissionsRoute.guildId);
        if (!auth) return;
        const assignments = rolePermissionDb.listRolePermissions(auth.guild.id)
          .filter(item => auth.guild.roles.cache.has(String(item.roleId)));
        return json(res, 200, {
          ok: true,
          roles: permissionRolePayload(auth.guild),
          assignments,
          catalog: rolePermissionCatalogPayload(),
          access: guildAccessPayload(auth.access)
        });
      }

      const rolePermissionItem = routeMatch(pathname, '/api/guild/:guildId/permissions/:roleId');
      if (req.method === 'PATCH' && rolePermissionItem) {
        const auth = requireGuildAccess(req, res, client, rolePermissionItem.guildId, 'permissions');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const roleId = String(rolePermissionItem.roleId || '').trim();
        const role = auth.guild.roles.cache.get(roleId);
        if (!role || role.id === auth.guild.roles.everyone.id || role.managed) {
          return json(res, 400, { ok: false, error: 'Escolha um cargo normal e válido do servidor.' });
        }
        const body = await readBody(req);
        const preset = Object.prototype.hasOwnProperty.call(ROLE_PERMISSION_PRESETS, String(body.preset || '').toLowerCase())
          ? String(body.preset).toLowerCase()
          : 'custom';
        const permissions = sanitizeRolePermissions(body.permissions);
        const previous = rolePermissionDb.getRolePermissions(auth.guild.id, roleId);
        const previousSet = new Set(previous?.permissions || []);
        const newlyCritical = permissions.filter(key => ROLE_PERMISSION_CRITICAL_KEYS.includes(key) && !previousSet.has(key));
        if (newlyCritical.length && body.confirmCritical !== true) {
          return json(res, 409, {
            ok: false,
            error: 'Esta alteração libera permissões críticas. Confirme novamente para salvar.',
            confirmationRequired: true,
            criticalPermissions: newlyCritical
          });
        }
        const assignment = rolePermissionDb.setRolePermissions({
          guildId: auth.guild.id, roleId, permissions, preset, updatedBy: auth.session.userId
        });
        webDb.addGuildAudit({
          guildId: auth.guild.id,
          actorId: auth.session.userId,
          action: 'permissions.role.update',
          details: { roleId, roleName: role.name, preset, permissions }
        });
        return json(res, 200, { ok: true, assignment });
      }

      if (req.method === 'DELETE' && rolePermissionItem) {
        const auth = requireGuildAccess(req, res, client, rolePermissionItem.guildId, 'permissions');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const roleId = String(rolePermissionItem.roleId || '').trim();
        const role = auth.guild.roles.cache.get(roleId);
        const removed = rolePermissionDb.removeRolePermissions(auth.guild.id, roleId);
        webDb.addGuildAudit({
          guildId: auth.guild.id,
          actorId: auth.session.userId,
          action: 'permissions.role.remove',
          details: { roleId, roleName: role?.name || null }
        });
        return json(res, 200, { ok: true, removed });
      }

      const rolePermissionClone = routeMatch(pathname, '/api/guild/:guildId/permissions/:roleId/clone');
      if (req.method === 'POST' && rolePermissionClone) {
        const auth=requireGuildAccess(req,res,client,rolePermissionClone.guildId,'permissions'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const targetRole=auth.guild.roles.cache.get(String(rolePermissionClone.roleId||''));
        if(!targetRole || targetRole.managed || targetRole.id===auth.guild.roles.everyone.id) return json(res,400,{ok:false,error:'Cargo de destino inválido.'});
        const body=await readBody(req);
        const sourceRoleId=String(body.sourceRoleId||'');
        const sourceRole=auth.guild.roles.cache.get(sourceRoleId);
        if(!sourceRole) return json(res,404,{ok:false,error:'Cargo de origem não encontrado.'});
        const source=rolePermissionDb.getRolePermissions(auth.guild.id,sourceRoleId);
        if(!source) return json(res,404,{ok:false,error:'O cargo de origem ainda não possui configuração explícita.'});
        const assignment=rolePermissionDb.setRolePermissions({guildId:auth.guild.id,roleId:targetRole.id,permissions:source.permissions||[],preset:'custom',updatedBy:auth.session.userId});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'permissions.role.clone',details:{sourceRoleId,targetRoleId:targetRole.id,permissions:source.permissions||[]}});
        return json(res,200,{ok:true,assignment});
      }
      const rolePermissionSimulate = routeMatch(pathname, '/api/guild/:guildId/permissions/:roleId/simulate');
      if (req.method === 'GET' && rolePermissionSimulate) {
        const auth=requireGuildAccess(req,res,client,rolePermissionSimulate.guildId); if(!auth) return;
        const roleId=String(rolePermissionSimulate.roleId||'');
        const role=auth.guild.roles.cache.get(roleId);
        if(!role) return json(res,404,{ok:false,error:'Cargo não encontrado.'});
        const assignment=rolePermissionDb.getRolePermissions(auth.guild.id,roleId);
        const granted=new Set(assignment?.permissions||[]);
        const permissionDetails=ROLE_PERMISSION_LIST.map(item=>({key:item.key,label:item.label,group:item.group,granted:granted.has(item.key),critical:Boolean(item.critical)}));
        const commands=[...(client.commands||new Map()).entries()].filter(([name])=>{const module=getCommandModule(name);return module ? true : false;}).map(([name])=>({name,module:getCommandModule(name)}));
        return json(res,200,{ok:true,role:{id:role.id,name:role.name},assignment:assignment||{roleId,permissions:[],preset:'custom'},permissions:permissionDetails,commands});
      }

      const classesRoute = routeMatch(pathname, '/api/guild/:guildId/classes');
      if (req.method === 'GET' && classesRoute) {
        const auth = requireGuildAccess(req, res, client, classesRoute.guildId, 'classes');
        if (!auth) return;
        const payload = await classesDashboardPayload(auth.guild, auth.access);
        return json(res, 200, { ok: true, ...payload, access: guildAccessPayload(auth.access) });
      }

      if (req.method === 'PATCH' && classesRoute) {
        const auth = requireGuildAccess(req, res, client, classesRoute.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Professores podem registrar aulas, mas não alterar a configuração da área.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const studentRoleId = String(body.studentRoleId || '').trim();
        if (studentRoleId) {
          const role = auth.guild.roles.cache.get(studentRoleId);
          if (!role || role.managed || role.id === auth.guild.roles.everyone.id) return json(res, 400, { ok: false, error: 'Cargo de aluno inválido.' });
        }
        const defaultPoints = Math.max(0, Math.min(100, Number.parseInt(body.defaultPoints, 10) || 0));
        const defaultSubject = cleanText(body.defaultSubject || 'Aula', 100) || 'Aula';
        const settings = classDb.setSettings(auth.guild.id, { studentRoleId, defaultPoints, defaultSubject }, auth.session.userId);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'classes.settings.update', details: settings });
        return json(res, 200, { ok: true, settings });
      }

      const classTeachersRoute = routeMatch(pathname, '/api/guild/:guildId/classes/teachers');
      if (req.method === 'POST' && classTeachersRoute) {
        const auth = requireGuildAccess(req, res, client, classTeachersRoute.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração do servidor pode adicionar professores.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const userId = String(body.userId || '').trim();
        if (!/^\d{16,22}$/.test(userId)) return json(res, 400, { ok: false, error: 'Selecione um membro válido do Discord.' });
        const member = await auth.guild.members.fetch(userId).catch(() => null);
        if (!member || member.user?.bot) return json(res, 400, { ok: false, error: 'O professor precisa ser uma pessoa que esteja no servidor.' });
        const teacher = classDb.addTeacher(auth.guild.id, userId, auth.session.userId);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'classes.teacher.add', targetUserId: userId, details: { displayName: member.displayName || member.user?.username } });
        return json(res, 201, { ok: true, teacher: { ...teacher, ...classMemberDisplay(member) } });
      }

      const classTeacherItem = routeMatch(pathname, '/api/guild/:guildId/classes/teachers/:userId');
      if (req.method === 'DELETE' && classTeacherItem) {
        const auth = requireGuildAccess(req, res, client, classTeacherItem.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração do servidor pode remover professores.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const userId = String(classTeacherItem.userId || '').trim();
        const removed = classDb.removeTeacher(auth.guild.id, userId);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'classes.teacher.remove', targetUserId: userId });
        return json(res, 200, { ok: true, removed });
      }

      const classSessionRoute = routeMatch(pathname, '/api/guild/:guildId/classes/sessions');
      if (req.method === 'POST' && classSessionRoute) {
        const auth = requireGuildAccess(req, res, client, classSessionRoute.guildId, 'classes');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const subject = cleanText(body.subject || 'Aula', 100) || 'Aula';
        const notes = cleanText(body.notes || '', 500);
        const basePoints = Math.max(0, Math.min(100, Number.parseInt(body.points, 10) || 0));
        if (basePoints <= 0) return json(res, 400, { ok: false, error: 'Defina pelo menos 1 ponto para a aula.' });
        const ids = [...new Set((Array.isArray(body.participantIds) ? body.participantIds : []).map(String).filter(id => /^\d{16,22}$/.test(id)))].slice(0, 200);
        if (!ids.length) return json(res, 400, { ok: false, error: 'Marque pelo menos um aluno que participou da aula.' });

        await auth.guild.members.fetch().catch(() => null);
        const settings = classDb.settings(auth.guild.id);
        const allowed = [];
        for (const id of ids) {
          const member = auth.guild.members.cache.get(id);
          if (!member || member.user?.bot) continue;
          if (settings.studentRoleId && !member.roles?.cache?.has(String(settings.studentRoleId))) continue;
          if (classDb.isTeacher(auth.guild.id, id)) continue;
          allowed.push(member);
        }
        if (!allowed.length) return json(res, 400, { ok: false, error: 'Nenhum dos membros selecionados corresponde à lista atual de alunos.' });

        const participants = [];
        const awards = [];
        for (const member of allowed) {
          const baseReason = `Aula • ${subject}`;
          const award = await calculateVipPointAward(auth.guild, member.id, basePoints, baseReason);
          participants.push({ studentId: member.id, basePoints, awardedPoints: award.total, vipBonus: award.bonus, reason: award.reason || baseReason });
          awards.push({ userId: member.id, award });
        }

        const session = classDb.createClassSession({
          guildId: auth.guild.id,
          teacherId: auth.session.userId,
          subject,
          notes,
          basePoints,
          participants
        });
        for (const item of awards) recordVipPointBonus(auth.guild.id, item.userId, item.award, auth.session.userId);

        const progression = [];
        for (const member of allowed) {
          const promoted = await schoolProgression.checkMember(client, member).catch(() => false);
          if (promoted) progression.push(member.id);
        }

        // Atualiza imediatamente os /perfil públicos que já foram publicados
        // para os alunos pontuados nesta aula. Assim o Discord não fica com
        // um snapshot antigo depois que o professor registra a presença no site.
        const profileRefresh = await liveProfiles.refreshProfileMessages(
          auth.guild,
          allowed.map(member => member.id),
          profileCommand.renderProfileMessage,
          auth.session.userId
        ).catch(() => ({ updated: 0, removed: 0, users: 0 }));

        webDb.addGuildAudit({
          guildId: auth.guild.id,
          actorId: auth.session.userId,
          action: 'classes.session.create',
          details: { sessionId: session.id, subject, basePoints, participants: session.participantCount, awardedTotal: session.awardedTotal }
        });
        return json(res, 201, {
          ok: true,
          session: enrichClassSession(auth.guild, session),
          profileRefresh,
          progression: { promotedUserIds: progression, promotedCount: progression.length }
        });
      }

      const schoolRoute = routeMatch(pathname, '/api/guild/:guildId/school');
      if (req.method === 'GET' && schoolRoute) {
        const auth = requireGuildAccess(req, res, client, schoolRoute.guildId, 'classes');
        if (!auth) return;
        const payload = await schoolDashboardPayload(auth.guild, auth.access);
        return json(res, 200, { ok: true, ...payload, access: guildAccessPayload(auth.access) });
      }

      if (req.method === 'PATCH' && schoolRoute) {
        const auth = requireGuildAccess(req, res, client, schoolRoute.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode alterar turmas e progressão.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const yearRoles = {};
        const thresholds = {};
        for (const year of [1, 2, 3]) {
          const roleId = String(body?.yearRoles?.[year] ?? body?.yearRoles?.[String(year)] ?? '').trim();
          if (roleId) {
            const role = auth.guild.roles.cache.get(roleId);
            if (!role || role.managed || role.id === auth.guild.roles.everyone.id) {
              return json(res, 400, { ok: false, error: `Cargo do ${year}º ano inválido.` });
            }
            if (!role.editable) return json(res, 400, { ok: false, error: `O cargo do Nexora precisa ficar acima do cargo do ${year}º ano.` });
          }
          yearRoles[year] = roleId;
          thresholds[year] = Math.max(1, Math.min(1000000, Number.parseInt(body?.thresholds?.[year] ?? body?.thresholds?.[String(year)], 10) || ({1:80,2:120,3:180})[year]));
        }
        const schoolSettings = schoolDb.setSettings(auth.guild.id, {
          progressionEnabled: body.progressionEnabled !== false,
          resetPointsOnPromotion: body.resetPointsOnPromotion !== false,
          autoAssignClass: body.autoAssignClass !== false,
          yearRoles,
          thresholds
        }, auth.session.userId, schoolService.settings(auth.guild.id).yearRoles);
        updateGuildConfig(auth.guild.id, { roles: { year_1: yearRoles[1], year_2: yearRoles[2], year_3: yearRoles[3] } });
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'school.settings.update', details: schoolSettings });
        schoolDb.addAction({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'settings', affectedCount: 0, details: { thresholds: schoolSettings.thresholds, progressionEnabled: schoolSettings.progressionEnabled, resetPointsOnPromotion: schoolSettings.resetPointsOnPromotion } });
        return json(res, 200, { ok: true, settings: schoolSettings });
      }

      const schoolClasses = routeMatch(pathname, '/api/guild/:guildId/school/classes');
      if (req.method === 'POST' && schoolClasses) {
        const auth = requireGuildAccess(req, res, client, schoolClasses.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode criar turmas.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const name = cleanText(body.name, 80);
        const year = Math.max(1, Math.min(3, Number.parseInt(body.year, 10) || 1));
        if (!name) return json(res, 400, { ok: false, error: 'Informe o nome da turma.' });
        let roleId = String(body.roleId || '').trim();
        let createdRole = null;
        if (roleId) {
          const role = auth.guild.roles.cache.get(roleId);
          if (!role || role.managed || role.id === auth.guild.roles.everyone.id) return json(res, 400, { ok: false, error: 'Cargo da turma inválido.' });
          if (!role.editable) return json(res, 400, { ok: false, error: 'O cargo do Nexora precisa ficar acima do cargo escolhido para a turma.' });
        } else if (body.createRole !== false) {
          createdRole = await auth.guild.roles.create({ name: `🏫 ${name}`.slice(0, 100), reason: `Nexora • nova turma • ${auth.session.userId}` });
          roleId = createdRole.id;
        }
        const schoolClass = schoolDb.createClass(auth.guild.id, {
          name, year, roomName: cleanText(body.roomName, 80), roleId,
          capacity: Math.max(0, Math.min(10000, Number.parseInt(body.capacity, 10) || 0))
        });
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'school.class.create', details: { ...schoolClass, createdDiscordRole: Boolean(createdRole) } });
        schoolDb.addAction({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'class_create', year: schoolClass.year, affectedCount: 0, details: { classId: schoolClass.id, className: schoolClass.name, roomName: schoolClass.roomName, roleId: schoolClass.roleId } });
        return json(res, 201, { ok: true, class: schoolClass, createdRole: createdRole ? { id: createdRole.id, name: createdRole.name } : null });
      }

      const schoolClassItem = routeMatch(pathname, '/api/guild/:guildId/school/classes/:classId');
      if (req.method === 'PATCH' && schoolClassItem) {
        const auth = requireGuildAccess(req, res, client, schoolClassItem.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode editar turmas.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const current = schoolDb.getClass(auth.guild.id, schoolClassItem.classId);
        if (!current) return json(res, 404, { ok: false, error: 'Turma não encontrada.' });
        const body = await readBody(req);
        const patch = {};
        if (Object.prototype.hasOwnProperty.call(body, 'name')) patch.name = cleanText(body.name, 80);
        if (Object.prototype.hasOwnProperty.call(body, 'year')) patch.year = Math.max(1, Math.min(3, Number.parseInt(body.year, 10) || current.year));
        if (Object.prototype.hasOwnProperty.call(body, 'roomName')) patch.roomName = cleanText(body.roomName, 80);
        if (Object.prototype.hasOwnProperty.call(body, 'capacity')) patch.capacity = Math.max(0, Math.min(10000, Number.parseInt(body.capacity, 10) || 0));
        if (Object.prototype.hasOwnProperty.call(body, 'roleId')) {
          const roleId = String(body.roleId || '').trim();
          if (roleId) {
            const role = auth.guild.roles.cache.get(roleId);
            if (!role || role.managed || role.id === auth.guild.roles.everyone.id) return json(res, 400, { ok: false, error: 'Cargo da turma inválido.' });
            if (!role.editable) return json(res, 400, { ok: false, error: 'O cargo do Nexora precisa ficar acima do cargo escolhido.' });
          }
          patch.roleId = roleId;
        }
        const updated = schoolDb.updateClass(auth.guild.id, schoolClassItem.classId, patch);
        if (body.syncRoleName !== false && updated?.roleId && updated.name) {
          const role = auth.guild.roles.cache.get(String(updated.roleId));
          if (role?.editable) await role.setName(`🏫 ${updated.name}`.slice(0, 100), `Nexora • edição de turma • ${auth.session.userId}`).catch(() => null);
        }
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'school.class.update', details: updated });
        schoolDb.addAction({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'class_update', year: updated?.year || current.year, affectedCount: 0, details: { classId: updated?.id || current.id, className: updated?.name || current.name, roomName: updated?.roomName || '', roleId: updated?.roleId || '' } });
        return json(res, 200, { ok: true, class: updated });
      }

      if (req.method === 'DELETE' && schoolClassItem) {
        const auth = requireGuildAccess(req, res, client, schoolClassItem.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode remover turmas.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const current = schoolDb.getClass(auth.guild.id, schoolClassItem.classId);
        if (!current) return json(res, 404, { ok: false, error: 'Turma não encontrada.' });
        const removed = schoolDb.removeClass(auth.guild.id, schoolClassItem.classId);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'school.class.remove', details: { classId: current.id, name: current.name, roleId: current.roleId } });
        schoolDb.addAction({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'class_remove', year: current.year, affectedCount: 0, details: { classId: current.id, className: current.name, roleId: current.roleId } });
        return json(res, 200, { ok: true, removed });
      }

      const schoolPlan = routeMatch(pathname, '/api/guild/:guildId/school/plan');
      if (req.method === 'POST' && schoolPlan) {
        const auth = requireGuildAccess(req, res, client, schoolPlan.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode reorganizar turmas.' });
        const body = await readBody(req);
        await auth.guild.members.fetch().catch(() => null);
        schoolService.ensureDefaults(auth.guild);
        const action = String(body.action || '').trim();
        const year = Number(body.year || 1);
        const seed = String(body.seed || crypto.randomUUID());
        const plan = schoolService.buildPlan(auth.guild, action, year, seed);
        return json(res, 200, { ok: true, preview: schoolService.planSummary(plan) });
      }

      const schoolActions = routeMatch(pathname, '/api/guild/:guildId/school/actions');
      if (req.method === 'POST' && schoolActions) {
        const auth = requireGuildAccess(req, res, client, schoolActions.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode reorganizar turmas.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        await auth.guild.members.fetch().catch(() => null);
        schoolService.ensureDefaults(auth.guild);
        const action = String(body.action || '').trim();
        const year = Number(body.year || 1);
        const seed = String(body.seed || crypto.randomUUID());
        const plan = schoolService.buildPlan(auth.guild, action, year, seed);
        const result = await schoolService.executePlan(auth.guild, plan, auth.session.userId);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: `school.${action}`, details: { year, changed: result.changed, failed: result.failed.length, seed } });
        return json(res, 200, { ok: true, result, preview: schoolService.planSummary(plan) });
      }

      const schoolMove = routeMatch(pathname, '/api/guild/:guildId/school/students/:userId/move');
      if (req.method === 'POST' && schoolMove) {
        const auth = requireGuildAccess(req, res, client, schoolMove.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode mover alunos.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const classId = String(body.classId || '').trim();
        if (!classId) return json(res, 400, { ok: false, error: 'Selecione a turma de destino.' });
        const result = await schoolService.moveStudent(auth.guild, schoolMove.userId, classId, auth.session.userId);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'school.student.move', targetUserId: schoolMove.userId, details: { classId: result.destination.id, className: result.destination.name } });
        return json(res, 200, { ok: true, destination: result.destination });
      }

      const schoolPromote = routeMatch(pathname, '/api/guild/:guildId/school/students/:userId/promote');
      if (req.method === 'POST' && schoolPromote) {
        const auth = requireGuildAccess(req, res, client, schoolPromote.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode promover alunos manualmente.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const result = await schoolService.promoteStudent(auth.guild, schoolPromote.userId, auth.session.userId, { classId: String(body.classId || '').trim() || null });
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'school.student.promote', targetUserId: schoolPromote.userId, details: { oldYear: result.oldYear, newYear: result.newYear, pointsBefore: result.pointsBefore, pointsReset: result.pointsReset, classId: result.destination?.id || null } });
        return json(res, 200, { ok: true, promotion: { oldYear: result.oldYear, newYear: result.newYear, pointsBefore: result.pointsBefore, pointsReset: result.pointsReset, destination: result.destination } });
      }

      const schoolProgressionRun = routeMatch(pathname, '/api/guild/:guildId/school/progression/run');
      if (req.method === 'POST' && schoolProgressionRun) {
        const auth = requireGuildAccess(req, res, client, schoolProgressionRun.guildId, 'classes');
        if (!auth) return;
        if (!canManageTeachers(auth.access)) return json(res, 403, { ok: false, error: 'Somente a administração pode executar a progressão.' });
        if (!requireActiveLicense(res, auth.guild.id)) return;
        await schoolProgression.checkGuild(client, auth.guild);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'school.progression.run', details: {} });
        schoolDb.addAction({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'progression_run', affectedCount: 0, details: {} });
        const payload = await schoolDashboardPayload(auth.guild, auth.access);
        return json(res, 200, { ok: true, ...payload, access: guildAccessPayload(auth.access) });
      }

      // ==========================================================
      // ENFERMARIA / PRONTUÁRIOS WEB
      // Usa as mesmas tabelas hospital_* do /atendimento do Discord.
      // ==========================================================
      const medicalRoute = routeMatch(pathname, '/api/guild/:guildId/medical');
      if (req.method === 'GET' && medicalRoute) {
        const auth = requireGuildAccess(req, res, client, medicalRoute.guildId, 'medical');
        if (!auth) return;
        const payload = await medicalDashboardPayload(auth.guild, url);
        return json(res, 200, { ok:true, ...payload });
      }
      if (req.method === 'POST' && medicalRoute) {
        const auth = requireGuildAccess(req, res, client, medicalRoute.guildId, 'medical');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const patientUserId = cleanText(body.patientUserId, 32);
        const member = patientUserId ? await auth.guild.members.fetch(patientUserId).catch(() => null) : null;
        if (!member || member.user?.bot) return json(res, 400, { ok:false, error:'Selecione um jogador válido do servidor.' });
        let characterName = cleanText(body.characterName, 100);
        let characterId = body.characterId == null || body.characterId === '' ? null : Number(body.characterId);
        if (characterId != null) {
          const character = characterDb.getCharacter(auth.guild.id, characterId);
          if (!character || String(character.user_id) !== patientUserId) return json(res, 400, { ok:false, error:'Esse personagem não pertence ao jogador selecionado.' });
          characterId = character.character_id;
          characterName = character.character_name;
        }
        if (!characterName) characterName = member.displayName || member.user?.globalName || member.user?.username || patientUserId;
        const result = medicalService.createAttendance(auth.guild.id, auth.session.userId, { ...body, patientUserId, characterId, characterName });
        webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'medical.attendance.create', targetUserId:patientUserId, details:{ attendanceId:result.attendance.id, characterId, characterName, severity:result.attendance.severity } });
        return json(res, 201, { ok:true, record:enrichMedicalDetails(auth.guild, result) });
      }

      const medicalCharacters = routeMatch(pathname, '/api/guild/:guildId/medical/characters/:userId');
      if (req.method === 'GET' && medicalCharacters) {
        const auth = requireGuildAccess(req, res, client, medicalCharacters.guildId, 'medical');
        if (!auth) return;
        const member = await auth.guild.members.fetch(medicalCharacters.userId).catch(() => null);
        if (!member || member.user?.bot) return json(res, 404, { ok:false, error:'Jogador não encontrado.' });
        const characters = characterDb.listSyncedByUser(auth.guild.id, medicalCharacters.userId).map(item => ({ characterId:item.character_id, characterName:item.character_name, age:item.age || '' }));
        return json(res, 200, { ok:true, characters });
      }

      const medicalItem = routeMatch(pathname, '/api/guild/:guildId/medical/:attendanceId');
      if (req.method === 'GET' && medicalItem) {
        const auth = requireGuildAccess(req, res, client, medicalItem.guildId, 'medical');
        if (!auth) return;
        const detail = medicalService.details(auth.guild.id, medicalItem.attendanceId);
        if (!detail) return json(res, 404, { ok:false, error:'Atendimento não encontrado.' });
        return json(res, 200, { ok:true, record:enrichMedicalDetails(auth.guild, detail) });
      }
      if (req.method === 'PATCH' && medicalItem) {
        const auth = requireGuildAccess(req, res, client, medicalItem.guildId, 'medical');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const detail = medicalService.updateAttendance(auth.guild.id, medicalItem.attendanceId, auth.session.userId, body);
        if (!detail) return json(res, 404, { ok:false, error:'Atendimento não encontrado.' });
        webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'medical.attendance.update', targetUserId:detail.attendance.patient_user_id, details:{ attendanceId:detail.attendance.id, status:detail.attendance.status } });
        return json(res, 200, { ok:true, record:enrichMedicalDetails(auth.guild, detail) });
      }

      const medicalEntry = routeMatch(pathname, '/api/guild/:guildId/medical/:attendanceId/entry');
      if (req.method === 'POST' && medicalEntry) {
        const auth = requireGuildAccess(req, res, client, medicalEntry.guildId, 'medical');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const detail = medicalService.addItem(auth.guild.id, medicalEntry.attendanceId, auth.session.userId, body);
        if (!detail) return json(res, 404, { ok:false, error:'Atendimento não encontrado.' });
        webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:`medical.entry.${cleanText(body.type,30) || 'unknown'}`, targetUserId:detail.attendance.patient_user_id, details:{ attendanceId:detail.attendance.id } });
        return json(res, 201, { ok:true, record:enrichMedicalDetails(auth.guild, detail) });
      }

      const medicalClose = routeMatch(pathname, '/api/guild/:guildId/medical/:attendanceId/close');
      if (req.method === 'POST' && medicalClose) {
        const auth = requireGuildAccess(req, res, client, medicalClose.guildId, 'medical');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const detail = medicalService.closeAttendance(auth.guild.id, medicalClose.attendanceId, auth.session.userId, { status:body.status, notes:body.notes });
        if (!detail) return json(res, 404, { ok:false, error:'Atendimento não encontrado.' });
        webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:detail.attendance.status === 'CANCELADO' ? 'medical.attendance.cancel' : 'medical.attendance.close', targetUserId:detail.attendance.patient_user_id, details:{ attendanceId:detail.attendance.id } });
        return json(res, 200, { ok:true, record:enrichMedicalDetails(auth.guild, detail) });
      }

      const wipeOverview = routeMatch(pathname, '/api/guild/:guildId/wipe');
      if (req.method === 'GET' && wipeOverview) {
        const auth = requireWipeAccess(req, res, client, wipeOverview.guildId);
        if (!auth) return;
        const categories = wipeService.listCategories();
        const preview = wipeService.preview(auth.guild.id, ['all']);
        return json(res, 200, {
          ok: true,
          access: auth.access,
          categories,
          preview,
          backups: wipeService.listBackups(auth.guild.id, 12),
          history: wipeService.listHistory(auth.guild.id, 30)
        });
      }

      const wipePreview = routeMatch(pathname, '/api/guild/:guildId/wipe/preview');
      if (req.method === 'POST' && wipePreview) {
        const auth = requireWipeAccess(req, res, client, wipePreview.guildId);
        if (!auth) return;
        const body = await readBody(req);
        const preview = wipeService.preview(auth.guild.id, body.categories);
        if (!preview.categories.length) return json(res, 400, { ok: false, error: 'Selecione pelo menos uma categoria.' });
        return json(res, 200, { ok: true, preview });
      }

      if (req.method === 'POST' && wipeOverview) {
        const auth = requireWipeAccess(req, res, client, wipeOverview.guildId);
        if (!auth) return;
        const body = await readBody(req);
        const confirmation = String(body.confirmGuildName || '');
        if (!guildConfirmationMatches(confirmation, auth.guild.name)) {
          return json(res, 400, { ok: false, error: 'Confirmação inválida. Digite exatamente o nome do servidor.' });
        }
        const before = wipeService.preview(auth.guild.id, body.categories);
        if (!before.categories.length) return json(res, 400, { ok: false, error: 'Selecione pelo menos uma categoria.' });
        const result = wipeService.executeWipe({ guildId: auth.guild.id, actorId: auth.session.userId, categories: body.categories });
        webDb.addGuildAudit({
          guildId: auth.guild.id,
          actorId: auth.session.userId,
          action: 'data.wipe',
          details: { categories: result.categories, deletedRows: result.deletedRows, backupId: result.backupId }
        });
        if (auth.access.siteOwner) {
          webDb.addAdminAudit({ actorId: auth.session.userId, action: 'data.wipe', guildId: auth.guild.id, details: { categories: result.categories, deletedRows: result.deletedRows, backupId: result.backupId } });
        }
        return json(res, 200, {
          ok: true,
          result,
          backups: wipeService.listBackups(auth.guild.id, 12),
          history: wipeService.listHistory(auth.guild.id, 30)
        });
      }

      const wipeRestore = routeMatch(pathname, '/api/guild/:guildId/wipe/backups/:backupId/restore');
      if (req.method === 'POST' && wipeRestore) {
        const auth = requireWipeAccess(req, res, client, wipeRestore.guildId);
        if (!auth) return;
        const body = await readBody(req);
        const confirmation = String(body.confirmGuildName || '');
        if (!guildConfirmationMatches(confirmation, auth.guild.name)) {
          return json(res, 400, { ok: false, error: 'Confirmação inválida. Digite exatamente o nome do servidor.' });
        }
        const result = wipeService.restoreBackup({ guildId: auth.guild.id, actorId: auth.session.userId, backupId: wipeRestore.backupId });
        webDb.addGuildAudit({
          guildId: auth.guild.id,
          actorId: auth.session.userId,
          action: 'data.restore',
          details: { backupId: result.backupId, restoredRows: result.restoredRows }
        });
        if (auth.access.siteOwner) {
          webDb.addAdminAudit({ actorId: auth.session.userId, action: 'data.restore', guildId: auth.guild.id, details: { backupId: result.backupId, restoredRows: result.restoredRows } });
        }
        return json(res, 200, {
          ok: true,
          result,
          backups: wipeService.listBackups(auth.guild.id, 12),
          history: wipeService.listHistory(auth.guild.id, 30)
        });
      }


      const studioOverview = routeMatch(pathname, '/api/guild/:guildId/studio');
      if (studioOverview && req.method === 'GET') {
        const auth = requireGuildAccess(req, res, client, studioOverview.guildId);
        if (!auth) return;
        const cfg = getGuildConfig(auth.guild.id);
        return json(res, 200, {
          ok:true,
          setup:{completed:Boolean(cfg.product?.setupCompleted),preset:cfg.product?.setupPreset||'custom'},
          presets:Object.values(studio.PRESETS),
          marketplace:studio.marketplace(cfg),
          backups:studio.listBackups(auth.guild.id,20),
          backupPolicy:studio.getBackupPolicy(auth.guild.id),
          notifications:studio.listNotifications(auth.guild.id,20),
          analytics:studio.analytics(auth.guild.id,30),
          diagnostics:await diagnosticsPayload(auth.guild),
          releases:studio.listReleases(12),
          sandbox:studio.getSandbox(auth.guild.id),
          plans:studio.PLANS.filter(plan => plan.key === 'pro'),
          audit:webDb.listGuildAudit(auth.guild.id,25),
          access:guildAccessPayload(auth.access)
        });
      }

      const studioBackups = routeMatch(pathname, '/api/guild/:guildId/backups');
      if (studioBackups && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,studioBackups.guildId); if(!auth) return;
        return json(res,200,{ok:true,backups:studio.listBackups(auth.guild.id,80),policy:studio.getBackupPolicy(auth.guild.id),databaseBackups:listPhysicalBackups().slice(0,12).map(item=>({name:item.name,size:item.size,createdAt:item.createdAt}))});
      }
      if (studioBackups && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,studioBackups.guildId,'studio'); if(!auth) return;
        const id=studio.snapshotConfig(auth.guild.id,studioSnapshotState(auth.guild.id),{actorId:auth.session.userId,reason:'manual',label:'Backup manual'});
        const databaseBackup = await createDatabaseBackup('manual').catch(error => { console.error('[web] Falha no backup físico manual:', error.message); return null; });
        studio.recordMetric(auth.guild.id,'backup.manual');
        studio.addNotification(auth.guild.id,{type:'success',title:'Backup criado',message:'A configuração atual foi salva manualmente.'});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'backup.create',details:{backupId:id}});
        return json(res,201,{ok:true,id,databaseBackup:databaseBackup?{name:require('node:path').basename(databaseBackup.path),size:databaseBackup.size,createdAt:databaseBackup.createdAt}:null,backups:studio.listBackups(auth.guild.id,80)});
      }

      const studioBackupRestore = routeMatch(pathname, '/api/guild/:guildId/backups/:backupId/restore');
      if (studioBackupRestore && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,studioBackupRestore.guildId,'studio'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const backup=studio.getBackup(auth.guild.id,studioBackupRestore.backupId);
        if(!backup) return json(res,404,{ok:false,error:'Backup não encontrado.'});
        snapshotBefore(auth.guild.id,auth.session.userId,'before.restore','Antes de restaurar backup');
        const restored = await restoreStudioSnapshot(auth.guild, backup.config, auth.session.userId);
        await syncGuildCommands(auth.guild,client.commands).catch(()=>null);
        studio.recordMetric(auth.guild.id,'backup.restore');
        studio.addNotification(auth.guild.id,{type:'success',title:'Backup restaurado',message:`A configuração foi restaurada para o estado de ${new Date(backup.createdAt).toLocaleString('pt-BR')}.`});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'backup.restore',details:{backupId:backup.id}});
        return json(res,200,{ok:true,guild:await guildPayload(auth.guild),backups:studio.listBackups(auth.guild.id,80),cleanup:restored.cleanup});
      }

      const backupPolicyRoute = routeMatch(pathname, '/api/guild/:guildId/backups/policy');
      if (backupPolicyRoute && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,backupPolicyRoute.guildId,'studio'); if(!auth) return;
        const body=await readBody(req);
        const policy=studio.setBackupPolicy(auth.guild.id,{enabled:body.enabled!==false,intervalHours:body.intervalHours});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'backup.policy',details:policy});
        return json(res,200,{ok:true,policy});
      }

      const setupApply = routeMatch(pathname, '/api/guild/:guildId/setup/apply');
      if (setupApply && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,setupApply.guildId,'studio'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        const presetKey=studio.PRESETS[String(body.preset||'custom')]?String(body.preset||'custom'):'custom';
        const preset=studio.presetPatch(presetKey);
        snapshotBefore(auth.guild.id,auth.session.userId,'setup.apply','Antes da configuração guiada');
        let patch=mergeConfigPatch({},preset||{});
        if(cleanText(body.brandName,80)) patch=mergeConfigPatch(patch,{identity:{brandName:cleanText(body.brandName,80)}});
        if(cleanText(body.schoolName,80)) patch=mergeConfigPatch(patch,{identity:{schoolName:cleanText(body.schoolName,80)}});
        if(Object.prototype.hasOwnProperty.call(body,'autoRoleEnabled')) patch=mergeConfigPatch(patch,{autoRole:{enabled:Boolean(body.autoRoleEnabled),roleId:cleanText(body.autoRoleRoleId,30)}});
        updateGuildConfig(auth.guild.id,patch);
        const created=[];
        for(const key of studio.PRESETS[presetKey].modules.filter(k=>k!=='security')){
          const result=await installModule(auth.guild,key,{actorId:auth.session.userId}).catch(()=>null);
          if(result) created.push({key,resources:(result.roles?.created?.length||0)+(result.channels?.created?.length||0)});
        }
        await syncGuildCommands(auth.guild,client.commands).catch(()=>null);
        studio.recordMetric(auth.guild.id,'setup.apply');
        studio.addNotification(auth.guild.id,{type:'success',title:'Configuração concluída',message:`Preset ${studio.PRESETS[presetKey].name} aplicado com sucesso.`});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'setup.apply',details:{preset:presetKey,created}});
        return json(res,200,{ok:true,created,guild:await guildPayload(auth.guild),diagnostics:await diagnosticsPayload(auth.guild)});
      }

      const presetApply = routeMatch(pathname, '/api/guild/:guildId/presets/:presetKey/apply');
      if (presetApply && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,presetApply.guildId,'studio'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const patch=studio.presetPatch(presetApply.presetKey);
        const preset=studio.PRESETS[presetApply.presetKey];
        if(!patch||!preset) return json(res,404,{ok:false,error:'Preset não encontrado.'});
        snapshotBefore(auth.guild.id,auth.session.userId,'preset.apply',`Antes do preset ${preset.name}`);
        updateGuildConfig(auth.guild.id,patch);
        for(const key of preset.modules.filter(k=>k!=='security')) await installModule(auth.guild,key,{actorId:auth.session.userId}).catch(()=>null);
        await syncGuildCommands(auth.guild,client.commands).catch(()=>null);
        studio.recordMetric(auth.guild.id,'preset.apply');
        studio.addNotification(auth.guild.id,{type:'success',title:'Preset aplicado',message:`${preset.name} foi aplicado ao servidor.`});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'preset.apply',details:{preset:preset.key}});
        return json(res,200,{ok:true,guild:await guildPayload(auth.guild)});
      }

      const assistantRoute = routeMatch(pathname, '/api/guild/:guildId/assistant');
      if (assistantRoute && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,assistantRoute.guildId,'studio'); if(!auth) return;
        const body=await readBody(req);
        const proposal=studio.assistantProposal(body.text,getGuildConfig(auth.guild.id));
        if(body.apply===true){
          if(!requireActiveLicense(res,auth.guild.id)) return;
          if(proposal.special==='backup'){
            const id=studio.snapshotConfig(auth.guild.id,studioSnapshotState(auth.guild.id),{actorId:auth.session.userId,reason:'assistant.backup',label:'Backup pelo Assistente'});
            studio.recordMetric(auth.guild.id,'assistant.backup');
            return json(res,200,{ok:true,proposal,applied:true,backupId:id});
          }
          if(proposal.special==='diagnostics') return json(res,200,{ok:true,proposal,applied:false,diagnostics:await diagnosticsPayload(auth.guild)});
          if(proposal.patch){
            snapshotBefore(auth.guild.id,auth.session.userId,'assistant.apply','Antes da alteração pelo Assistente');
            updateGuildConfig(auth.guild.id,proposal.patch);
            for(const [key,on] of Object.entries(proposal.patch.modules||{})) if(on&&key!=='security') await installModule(auth.guild,key,{actorId:auth.session.userId}).catch(()=>null);
            await syncGuildCommands(auth.guild,client.commands).catch(()=>null);
            studio.recordMetric(auth.guild.id,'assistant.apply');
            webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'assistant.apply',details:{text:cleanText(body.text,300),actions:proposal.actions}});
            return json(res,200,{ok:true,proposal,applied:true,guild:await guildPayload(auth.guild)});
          }
        }
        return json(res,200,{ok:true,proposal,applied:false});
      }

      const notificationRoute = routeMatch(pathname, '/api/guild/:guildId/notifications');
      if (notificationRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,notificationRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,notifications:studio.listNotifications(auth.guild.id,80)});
      }
      const notificationRead = routeMatch(pathname, '/api/guild/:guildId/notifications/:notificationId/read');
      if (notificationRead && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,notificationRead.guildId); if(!auth) return;
        return json(res,200,{ok:true,updated:studio.markNotificationRead(auth.guild.id,notificationRead.notificationId)});
      }

      const analyticsRoute = routeMatch(pathname, '/api/guild/:guildId/analytics');
      if (analyticsRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,analyticsRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,analytics:studio.analytics(auth.guild.id,url.searchParams.get('days')||30)});
      }

      const marketplaceRoute = routeMatch(pathname, '/api/guild/:guildId/marketplace');
      if (marketplaceRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,marketplaceRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,modules:studio.marketplace(getGuildConfig(auth.guild.id))});
      }
      const marketplaceInstall = routeMatch(pathname, '/api/guild/:guildId/marketplace/:moduleKey/install');
      if (marketplaceInstall && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,marketplaceInstall.guildId,'studio'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const item=studio.MARKETPLACE.find(x=>x.key===marketplaceInstall.moduleKey);
        if(!item) return json(res,404,{ok:false,error:'Módulo não encontrado no marketplace.'});
        snapshotBefore(auth.guild.id,auth.session.userId,'marketplace.install',`Antes de instalar ${item.name}`);
        // Só liga o módulo depois da instalação completar sem erros reportados.
        // O instalador persiste vínculos válidos de canais/cargos mesmo em falhas parciais.
        let result=null;
        try {
          if(item.key!=='security') result=await installModule(auth.guild,item.key,{actorId:auth.session.userId});
          if(result?.errors?.length || result?.status?.healthy === false)
            throw new Error((result.errors || []).slice(0,3).join('; ') || 'Estrutura incompleta.');
        } catch(error) {
          logError('web.marketplace.install',error,{guildId:auth.guild.id,moduleKey:item.key});
          return json(res,502,{ok:false,code:'NEXORA_MODULE_INSTALL_INCOMPLETE',
            error:'Não foi possível instalar todos os canais/cargos. O módulo continua desativado. Confira o Diagnóstico do servidor.'});
        }
        updateGuildConfig(auth.guild.id,{modules:{[item.key]:true},moduleOptIn:{[item.key]:true}});
        let commandSyncWarning=null;
        try { await syncGuildCommands(auth.guild,client.commands); }
        catch(error) {
          logError('web.marketplace.command-sync',error,{guildId:auth.guild.id,moduleKey:item.key});
          commandSyncWarning='O módulo foi ativado, mas os comandos não sincronizaram. Tente sincronizar novamente.';
        }
        studio.recordMetric(auth.guild.id,'marketplace.install');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'marketplace.install',details:{moduleKey:item.key,commandSyncFailed:Boolean(commandSyncWarning)}});
        return json(res,200,{ok:true,module:item,guild:await guildPayload(auth.guild),commandSyncWarning,
          createdResources:result?(result.roles?.created?.length||0)+(result.channels?.created?.length||0):0});
      }

      const diagnosticsRoute = routeMatch(pathname, '/api/guild/:guildId/diagnostics');
      if (diagnosticsRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,diagnosticsRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,diagnostics:await diagnosticsPayload(auth.guild)});
      }
      const diagnosticsFix = routeMatch(pathname, '/api/guild/:guildId/diagnostics/fix');
      if (diagnosticsFix && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,diagnosticsFix.guildId,'studio'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        snapshotBefore(auth.guild.id,auth.session.userId,'diagnostics.fix','Antes do reparo automático');
        const fixed=await repairGuildFoundation(auth.guild,client,auth.session.userId);
        const diagnostics=await diagnosticsPayload(auth.guild,{checkCommands:true});
        studio.recordMetric(auth.guild.id,'diagnostics.fix');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'diagnostics.fix',details:{fixed,score:diagnostics.score}});
        return json(res,200,{ok:true,fixed,diagnostics,guild:await guildPayload(auth.guild)});
      }

      const qualityRoute = routeMatch(pathname, '/api/guild/:guildId/quality');
      if (qualityRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,qualityRoute.guildId); if(!auth) return;
        const report=await buildQualityReport(auth.guild);
        return json(res,200,{ok:true,quality:report,performance:getApiMetrics({minutes:30,limit:12}),maintenance:maintenanceStatus()});
      }
      const qualityRepair = routeMatch(pathname, '/api/guild/:guildId/quality/:moduleKey/repair');
      if (qualityRepair && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,qualityRepair.guildId,'studio'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const moduleKey=String(qualityRepair.moduleKey||'').trim();
        if(!MODULE_KEYS.includes(moduleKey)) return json(res,400,{ok:false,error:'Módulo inválido.'});
        snapshotBefore(auth.guild.id,auth.session.userId,'quality.repair',`Antes de reparar ${MODULE_LABELS[moduleKey]||moduleKey}`);
        const result=moduleKey==='security' ? await repairGuildFoundation(auth.guild,client,auth.session.userId) : await installModule(auth.guild,moduleKey,{actorId:auth.session.userId});
        await syncGuildCommands(auth.guild,client.commands).catch(()=>null);
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'quality.module.repair',details:{moduleKey}});
        return json(res,200,{ok:true,result,quality:await buildQualityReport(auth.guild)});
      }

      const sandboxRoute = routeMatch(pathname, '/api/guild/:guildId/sandbox');
      if (sandboxRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,sandboxRoute.guildId); if(!auth) return;
        const saved=studio.getSandbox(auth.guild.id);
        return json(res,200,{ok:true,sandbox:saved||{config:getGuildConfig(auth.guild.id),updatedBy:null,updatedAt:null},isDraft:Boolean(saved)});
      }
      if (sandboxRoute && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,sandboxRoute.guildId,'studio'); if(!auth) return;
        const body=await readBody(req);
        const current=studio.getSandbox(auth.guild.id)?.config||getGuildConfig(auth.guild.id);
        const next=body.reset===true?getGuildConfig(auth.guild.id):mergeConfigPatch(current,body.patch||{});
        const sandbox=studio.saveSandbox(auth.guild.id,next,auth.session.userId);
        return json(res,200,{ok:true,sandbox});
      }
      const sandboxApply = routeMatch(pathname, '/api/guild/:guildId/sandbox/apply');
      if (sandboxApply && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,sandboxApply.guildId,'studio'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const saved=studio.getSandbox(auth.guild.id);
        if(!saved) return json(res,404,{ok:false,error:'Nenhum rascunho Sandbox foi criado.'});
        snapshotBefore(auth.guild.id,auth.session.userId,'sandbox.apply','Antes de aplicar Sandbox');
        saveGuildConfig(auth.guild.id,saved.config);
        studio.clearSandbox(auth.guild.id);
        await syncGuildCommands(auth.guild,client.commands).catch(()=>null);
        studio.recordMetric(auth.guild.id,'sandbox.apply');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'sandbox.apply'});
        return json(res,200,{ok:true,guild:await guildPayload(auth.guild)});
      }

      const releasesRoute = routeMatch(pathname, '/api/guild/:guildId/releases');
      if (releasesRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,releasesRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,releases:studio.listReleases(40)});
      }


      // ==========================================================
      // NEXORA VIP SUITE
      // ==========================================================

      // Community Suite: approved club registry, journalism workflow and audited sports results.
      const suiteClubList = routeMatch(pathname, '/api/guild/:guildId/clubs/official');
      const suiteClubItem = routeMatch(pathname, '/api/guild/:guildId/clubs/official/:proposalId');
      if (suiteClubList && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,suiteClubList.guildId);if(!auth)return;
        return json(res,200,{ok:true,clubs:suiteDb.officialClubs(auth.guild.id),recentNews:suiteDb.articles(auth.guild.id,'published',100).filter(a=>a.club_proposal_id).map(a=>({id:a.id,title:a.title,clubProposalId:a.club_proposal_id}))});
      }
      if (suiteClubItem && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,suiteClubItem.guildId,'clubs');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try { const body=await readBody(req);const club=suiteDb.updateClub(auth.guild.id,suiteClubItem.proposalId,auth.session.userId,body);
          let discordSynced=null;
          if(club.forum_thread_id){
            const thread=await auth.guild.channels.fetch(club.forum_thread_id).catch(()=>null);
            const starter=await thread?.fetchStarterMessage?.().catch(()=>null);
            if(starter?.author?.id===client.user?.id&&starter.embeds?.length){
              try{
                const embed=EmbedBuilder.from(starter.embeds[0]);
                embed.setImage(club.banner_url||null);
                embed.setThumbnail(club.logo_url||null);
                await starter.edit({embeds:[embed]});discordSynced=true;
              }catch(err){discordSynced=false;logError('club forum media sync',err,{guildId:auth.guild.id,proposalId:club.id});}
            }else discordSynced=false;
          }
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'clubs.official.update',details:{proposalId:club.id,discordSynced}});
          return json(res,200,{ok:true,club,discordSynced});
        } catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      const suiteNewsMedia=routeMatch(pathname,'/api/guild/:guildId/journalism/media');
      if(suiteNewsMedia && req.method==='POST'){
        const auth=requireGuildAccess(req,res,client,suiteNewsMedia.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try{
          const input=await readBody(req,6*1024*1024);
          const data=String(input.dataUri||'').match(/^data:image\/(png|jpeg|webp|gif);base64,([a-zA-Z0-9+/=]+)$/);
          if(!data)return json(res,400,{ok:false,error:'Envie uma imagem PNG, JPG, WEBP ou GIF.'});
          const buffer=Buffer.from(data[2],'base64');
          if(!buffer.length||buffer.length>NEWS_MAX_IMAGE_BYTES)return json(res,413,{ok:false,error:'A imagem deve ter até 4 MB.'});
          const image=newsMediaType(buffer);if(!image)return json(res,400,{ok:false,error:'Formato de imagem não reconhecido.'});
          const base=siteUrl();if(!/^https:\/\//.test(base))throw Error('Configure NEXORA_SITE_URL para enviar imagens.');
          const directory=newsMediaDirectory(auth.guild.id);fs.mkdirSync(directory,{recursive:true});
          if(fs.readdirSync(directory).length>=400)return json(res,429,{ok:false,error:'Limite de imagens do jornal atingido. Solicite limpeza da biblioteca.'});
          const fileName=crypto.randomBytes(16).toString('hex')+'.'+image.ext;
          fs.writeFileSync(path.join(directory,fileName),buffer,{flag:'wx',mode:0o600});
          return json(res,201,{ok:true,url:`${base}/api/public/news-media/${auth.guild.id}/${fileName}`,bytes:buffer.length});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      // Acesso editorial por autor; gestor controla canais e revisões de outros.
      const newsCanManage=auth=>Boolean(auth.access.owner||(['subowner','admin','nexora_admin'].includes(auth.access.role)&&auth.access.permissions.includes('journalism')));
      const newsOwns=(auth,a)=>String(a?.author_id||'')===String(auth.session.userId);
      const newsWritable=(auth,a)=>newsCanManage(auth)||newsOwns(auth,a);
      const suiteNews = routeMatch(pathname, '/api/guild/:guildId/journalism');
      const suiteNewsSettings = routeMatch(pathname, '/api/guild/:guildId/journalism/settings');
      const suiteNewsBulk = routeMatch(pathname,'/api/guild/:guildId/journalism/bulk');
      const suiteNewsRevisions = routeMatch(pathname,'/api/guild/:guildId/journalism/:articleId/revisions');
      const suiteNewsDuplicate = routeMatch(pathname,'/api/guild/:guildId/journalism/:articleId/duplicate');
      const suiteNewsItem = routeMatch(pathname, '/api/guild/:guildId/journalism/:articleId');
      const suiteNewsAction = routeMatch(pathname, '/api/guild/:guildId/journalism/:articleId/action');
      if(suiteNews && req.method==='GET') {
        const auth=requireGuildAccess(req,res,client,suiteNews.guildId);if(!auth)return;
        try{
          let clubs=[];
          try{clubs=suiteDb.officialClubs(auth.guild.id);}catch(e){logError('news studio: list clubs',e,{guildId:auth.guild.id});}
          // Refresh text channels from Discord API: guild.channels.cache can be empty or stale after migration/restart.
          if(url.searchParams.get('refreshChannels')==='1'||messageChannelPayload(auth.guild).length===0){
            try { await auth.guild.channels.fetch(); }
            catch (channelError) { logError('news studio: discord channel fetch',channelError,{guildId:auth.guild.id}); }
          }
          const botMember=await auth.guild.members.fetchMe().catch(()=>auth.guild.members.me);
          const channels=messageChannelPayload(auth.guild).map(c=>{
            const channel=auth.guild.channels.cache.get(c.id);
            const perms=botMember&&channel?.permissionsFor?.(botMember);
            const canSend=Boolean(perms?.has(PermissionFlagsBits.ViewChannel)&&perms?.has(PermissionFlagsBits.SendMessages)&&perms?.has(PermissionFlagsBits.EmbedLinks));
            return {...c,canSend};
          });
          return json(res,200,{ok:true,newsRenderer:{id:NEWS_CARD_BUILD,mode:'image',ready:true},guildId:auth.guild.id,guildName:auth.guild.name,viewerId:auth.session.userId,canManage:newsCanManage(auth),articles:suiteDb.articles(auth.guild.id),settings:suiteDb.settings(auth.guild.id),categories:suiteDb.categories,clubs,channels,roles:[...auth.guild.roles.cache.values()].filter(r=>r.id!==auth.guild.id&&!r.managed).sort((a,b)=>b.position-a.position).slice(0,120).map(r=>({id:r.id,name:r.name,mentionable:r.mentionable}))});
        }catch(e){logError('news studio: load',e,{guildId:auth.guild.id});return json(res,503,{ok:false,error:'Não foi possível carregar o jornal. Confira o banco de dados e o console da Altare.'});}
      }
      // Exclusão e arquivamento editoriais: staff gestora somente. Não confie em controles do navegador.
      async function removeNewsDiscordMessages(guild,articles){
        const warnings=[];
        for(const article of articles){
          const channelId=String(article?.published_channel_id||'');
          const messageId=String(article?.published_message_id||'');
          if(!/^\d{15,22}$/.test(channelId)||!/^\d{15,22}$/.test(messageId))continue;
          try{
            const channel=await guild.channels.fetch(channelId);
            if(!channel?.messages?.fetch)throw Error('Canal do Discord indisponível');
            const msg=await channel.messages.fetch(messageId);
            await msg.delete();
          }catch(err){
            // A mensagem já pode ter sido apagada por um moderador; isso não é erro.
            if([10008,10003].includes(Number(err?.code)))continue;
            logError('news studio: discord delete warning',err,{guildId:guild.id,articleId:article.id});
            warnings.push({id:article.id,message:'Não foi possível remover a mensagem do Discord. Verifique as permissões do bot.'});
          }
        }
        return warnings;
      }
      if(suiteNewsBulk && req.method==='DELETE'){
        const auth=requireGuildAccess(req,res,client,suiteNewsBulk.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        if(!newsCanManage(auth))return json(res,403,{ok:false,error:'Apenas gestores autorizados podem excluir matérias.'});
        try{
          const body=await readBody(req);const ids=body.ids;
          if(!Array.isArray(ids)||ids.length<1||ids.length>50||ids.some(id=>!Number.isSafeInteger(Number(id))||Number(id)<1)||new Set(ids.map(Number)).size!==ids.length)return json(res,400,{ok:false,error:'Selecione de 1 a 50 matérias válidas, sem repetição.'});
          const articles=ids.map(id=>suiteDb.article(auth.guild.id,id));
          if(articles.some(a=>!a))return json(res,404,{ok:false,error:'Uma das matérias não existe neste servidor.'});
          if(articles.some(a=>a.status==='publishing'))return json(res,409,{ok:false,error:'Aguarde a publicação em andamento antes de excluir.'});
          // Primeiro retira anúncios do Discord e depois confirma exclusão local em transação.
          const discordWarnings=await removeNewsDiscordMessages(auth.guild,articles);
          return json(res,200,{ok:true,...suiteDb.deleteArticles(auth.guild.id,ids,auth.session.userId),discordWarnings});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteNewsItem && req.method==='DELETE'){
        const auth=requireGuildAccess(req,res,client,suiteNewsItem.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        if(!newsCanManage(auth))return json(res,403,{ok:false,error:'Apenas gestores autorizados podem excluir matérias.'});
        try{
          const id=Number(suiteNewsItem.articleId);
          if(!Number.isSafeInteger(id)||id<1)return json(res,400,{ok:false,error:'ID de reportagem inválido.'});
          const article=suiteDb.article(auth.guild.id,id);
          if(!article)return json(res,404,{ok:false,error:'Reportagem não encontrada.'});
          if(article.status==='publishing')return json(res,409,{ok:false,error:'A publicação está em andamento. Tente depois.'});
          const discordWarnings=await removeNewsDiscordMessages(auth.guild,[article]);
          return json(res,200,{ok:true,...suiteDb.deleteArticles(auth.guild.id,[id],auth.session.userId),discordWarnings});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteNewsItem && req.method==='POST'){
        const auth=requireGuildAccess(req,res,client,suiteNewsItem.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        if(!newsCanManage(auth))return json(res,403,{ok:false,error:'Apenas gestores autorizados podem arquivar/restaurar matérias.'});
        try{
          const id=Number(suiteNewsItem.articleId);if(!Number.isSafeInteger(id)||id<1)return json(res,400,{ok:false,error:'ID inválido.'});
          const body=await readBody(req);
          if(body.action==='archive')return json(res,200,{ok:true,article:suiteDb.archiveArticle(auth.guild.id,id,auth.session.userId)});
          if(body.action==='restore')return json(res,200,{ok:true,article:suiteDb.restoreArticle(auth.guild.id,id,auth.session.userId)});
          return json(res,400,{ok:false,error:'Ação desconhecida.'});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteNewsRevisions && req.method==='GET'){
        const auth=requireGuildAccess(req,res,client,suiteNewsRevisions.guildId,'journalism');if(!auth)return;
        return json(res,200,{ok:true,revisions:suiteDb.articleRevisions(auth.guild.id,suiteNewsRevisions.articleId)});
      }
      if(suiteNewsDuplicate && req.method==='POST'){
        const auth=requireGuildAccess(req,res,client,suiteNewsDuplicate.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try{
          const article=suiteDb.article(auth.guild.id,suiteNewsDuplicate.articleId);
          if(!article)return json(res,404,{ok:false,error:'Reportagem não encontrada.'});
          if(!newsWritable(auth,article))return json(res,403,{ok:false,error:'Você só pode duplicar suas próprias reportagens.'});
          return json(res,201,{ok:true,article:suiteDb.copyArticle(auth.guild.id,suiteNewsDuplicate.articleId,auth.session.userId)});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteNewsSettings && req.method==='PATCH') {
        const auth=requireGuildAccess(req,res,client,suiteNewsSettings.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        if(!newsCanManage(auth))return json(res,403,{ok:false,error:'Somente gestores do jornal podem configurar o canal e a publicação.'});
        try{const body=await readBody(req);
          if(body.channelId){
            const ch=await auth.guild.channels.fetch(String(body.channelId)).catch(()=>null);
            if(!ch||ch.guildId!==auth.guild.id||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type))return json(res,400,{ok:false,error:'Selecione um canal de texto deste servidor.'});
            const me=await auth.guild.members.fetchMe().catch(()=>null);
            const perms=me&&ch.permissionsFor(me);
            if(!perms?.has(PermissionFlagsBits.ViewChannel)||!perms?.has(PermissionFlagsBits.SendMessages)||!perms?.has(PermissionFlagsBits.EmbedLinks))return json(res,403,{ok:false,error:'O Nexora precisa de Ver canal, Enviar mensagens e Inserir links nesse canal.'});
          }
          return json(res,200,{ok:true,settings:suiteDb.setSettings(auth.guild.id,auth.session.userId,body)});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteNews && req.method==='POST') {
        const auth=requireGuildAccess(req,res,client,suiteNews.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try{return json(res,201,{ok:true,article:suiteDb.createArticle(auth.guild.id,auth.session.userId,await readBody(req))});}
        catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteNewsItem && req.method==='PATCH') {
        const auth=requireGuildAccess(req,res,client,suiteNewsItem.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try{
          const article=suiteDb.article(auth.guild.id,suiteNewsItem.articleId);
          if(!article)return json(res,404,{ok:false,error:'Reportagem não encontrada.'});
          if(!newsWritable(auth,article))return json(res,403,{ok:false,error:'Você só pode editar suas próprias reportagens.'});
          if(!['draft','changes'].includes(article.status))return json(res,409,{ok:false,status:article.status,code:'NEWS_REOPEN_REQUIRED',error:article.status==='published'?'Matéria já publicada. Duplique para criar nova versão.':'Esta matéria precisa voltar a rascunho antes de ser editada.'});
          return json(res,200,{ok:true,article:suiteDb.updateArticle(auth.guild.id,suiteNewsItem.articleId,auth.session.userId,await readBody(req))});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteNewsAction && req.method==='POST') {
        const auth=requireGuildAccess(req,res,client,suiteNewsAction.guildId,'journalism');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        const guild=auth.guild,actor=auth.session.userId,id=suiteNewsAction.articleId;
        const canDirectNewsPublish=newsCanManage(auth);
        try {
          const body=await readBody(req);const action=String(body.action||'');
          if(!['submit','approve','return','publish','audience','schedule','cancel_schedule','reopen'].includes(action))return json(res,400,{ok:false,error:'Ação inválida.'});
          const target=suiteDb.article(guild.id,id);
          if(!target)return json(res,404,{ok:false,error:'Matéria não encontrada.'});
          const owns=newsOwns(auth,target),manager=canDirectNewsPublish;
          if(['approve','return','schedule','cancel_schedule'].includes(action)&&!manager)
            return json(res,403,{ok:false,error:'Apenas gestores do jornal podem aprovar, revisar ou agendar reportagens.'});
          if(['submit','audience','publish','reopen'].includes(action)&&!manager&&!owns)
            return json(res,403,{ok:false,error:'Você só pode publicar ou alterar suas próprias reportagens.'});
          if(action==='approve'&&owns)return json(res,403,{ok:false,error:'Outro editor precisa aprovar sua matéria.'});
          if(action==='reopen')return json(res,200,{ok:true,article:suiteDb.reopenArticle(guild.id,id,actor)});
          if(action==='cancel_schedule')return json(res,200,{ok:true,article:suiteDb.cancelSchedule(guild.id,id,actor)});
          if(action==='audience'){
            if(String(body.kind||'none')!=='none')await guild.members.fetch(actor).catch(()=>null);
            const current=suiteDb.article(guild.id,id);if(!current)return json(res,404,{ok:false,error:'Matéria não encontrada.'});
            const kind=String(body.kind||'none');const roleId=String(body.roleId||'');
            if(current.status==='pending'&&!manager&&!owns)return json(res,403,{ok:false,error:'Você não pode alterar o público desta reportagem.'});
            // Only someone with native Discord mention permission can select a ping audience.
            if(kind!=='none')newsMentionPlan(guild,actor,{mention_kind:kind,mention_role_id:roleId});
            return json(res,200,{ok:true,article:suiteDb.setAudience(guild.id,id,actor,kind,roleId)});
          }
          if(action==='schedule'){
            await guild.members.fetch(actor).catch(()=>null);
            const current=suiteDb.article(guild.id,id);if(!current)return json(res,404,{ok:false,error:'Matéria não encontrada.'});
            newsMentionPlan(guild,actor,current); // validates staff notification rights now
            return json(res,200,{ok:true,article:suiteDb.scheduleArticle(guild.id,id,actor,body.scheduledAt)});
          }
          if(action==='publish'){
            await guild.members.fetchMe().catch(()=>null);
            await guild.members.fetch(actor).catch(()=>null);
            const current=suiteDb.article(guild.id,id);if(!current)return json(res,404,{ok:false,error:'Matéria não encontrada.'});
            newsMentionPlan(guild,actor,current); // preflight before state transition
            const reporterCanPublish=owns&&Number(suiteDb.settings(guild.id).reporters_can_publish)!==0;
            if(!manager&&!reporterCanPublish&&current.status!=='approved')return json(res,403,{ok:false,error:'A gestão exige aprovação editorial antes da publicação.'});
            const item=(manager||reporterCanPublish)?suiteDb.beginOwnerPublication(guild.id,id,actor):suiteDb.articleStatus(guild.id,id,actor,'publish');
            try{return json(res,200,{ok:true,article:await newsPost(guild,item,actor)});}
            catch(error){suiteDb.undoPublication(guild.id,id,actor,current.status);throw error;}
          }
          return json(res,200,{ok:true,article:suiteDb.articleStatus(guild.id,id,actor,action,body.note||'')});
        }catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      const suiteSports = routeMatch(pathname, '/api/guild/:guildId/sports');
      const suiteAthletes = routeMatch(pathname, '/api/guild/:guildId/sports/athletes');
      const suiteEvents = routeMatch(pathname, '/api/guild/:guildId/sports/events');
      const suiteSeasons = routeMatch(pathname, '/api/guild/:guildId/sports/seasons');
      if(suiteSports && req.method==='GET') {
        const auth=requireGuildAccess(req,res,client,suiteSports.guildId);if(!auth)return;
        const sport=cleanText(url.searchParams.get('sport'),50).toLowerCase();
        return json(res,200,{ok:true,season:suiteDb.activeSeason(auth.guild.id),athletes:suiteDb.listAthletes(auth.guild.id),leaderboard:suiteDb.leaderboard(auth.guild.id,sport),events:suiteDb.recentEvents(auth.guild.id)});
      }
      if(suiteAthletes && req.method==='POST') {
        const auth=requireGuildAccess(req,res,client,suiteAthletes.guildId,'sports');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try{return json(res,201,{ok:true,athlete:suiteDb.upsertAthlete(auth.guild.id,auth.session.userId,await readBody(req))});}
        catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteEvents && req.method==='POST') {
        const auth=requireGuildAccess(req,res,client,suiteEvents.guildId,'sports');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try{const body=await readBody(req);const event=suiteDb.registerEvent(auth.guild.id,auth.session.userId,body);
          let suggestedArticle=null;
          if(body.suggestNews===true&&!event.alreadyRegistered){
            try{suggestedArticle=suiteDb.createArticle(auth.guild.id,auth.session.userId,{title:`Esportes • ${event.title}`.slice(0,160),subtitle:event.result,body:`Uma nova competição foi registrada no servidor. Modalidade: ${event.sport}. Resultado: ${event.result||'Acompanhe o ranking oficial dos participantes.'} Os resultados e estatísticas podem ser consultados na Central de Atletas.`,category:'Esportes'});}
            catch(e){logError('sports journal suggestion',e,{guildId:auth.guild.id,eventId:event.id});}
          }
          return json(res,201,{ok:true,event,suggestedArticle});}

        catch(e){return json(res,400,{ok:false,error:e.message});}
      }
      if(suiteSeasons && req.method==='POST') {
        const auth=requireGuildAccess(req,res,client,suiteSeasons.guildId,'sports');if(!auth)return;
        if(!requireActiveLicense(res,auth.guild.id))return;
        try{return json(res,201,{ok:true,season:suiteDb.createSeason(auth.guild.id,auth.session.userId,(await readBody(req)).name)});}
        catch(e){return json(res,400,{ok:false,error:e.message});}
      }

      const clubsRoute = routeMatch(pathname, '/api/guild/:guildId/clubs');
      if (clubsRoute && req.method === 'GET') {
        const auth = requireGuildAccess(req, res, client, clubsRoute.guildId);
        if (!auth) return;
        return json(res, 200, { ok:true, ...clubProposalDashboardPayload(auth.guild, auth.access, url.searchParams.get('status') || '') });
      }
      if (clubsRoute && req.method === 'PATCH') {
        const auth = requireGuildAccess(req, res, client, clubsRoute.guildId, 'clubs');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const reviewChannelId = cleanText(body.reviewChannelId, 32);
        const forumChannelId = cleanText(body.forumChannelId, 32);
        if (reviewChannelId) {
          const ch = auth.guild.channels.cache.get(reviewChannelId);
          if (!ch?.isTextBased?.() || ch.type === ChannelType.GuildForum) return json(res,400,{ok:false,error:'Canal da Staff inválido.'});
        }
        if (forumChannelId) {
          const ch = auth.guild.channels.cache.get(forumChannelId);
          if (!ch || ch.type !== ChannelType.GuildForum) return json(res,400,{ok:false,error:'Fórum de clubes inválido.'});
        }
        clubProposalSystem.updateSettings(auth.guild.id, { reviewChannelId, forumChannelId });
        webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'clubs.settings.update', details:{reviewChannelId,forumChannelId} });
        return json(res,200,{ok:true,...clubProposalDashboardPayload(auth.guild,auth.access)});
      }

      const clubsPublishRoute = routeMatch(pathname, '/api/guild/:guildId/clubs/publish');
      if (clubsPublishRoute && req.method === 'POST') {
        const auth = requireGuildAccess(req, res, client, clubsPublishRoute.guildId, 'clubs');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const published = await clubProposalSystem.publishPanel(auth.guild, cleanText(body.channelId,32));
          webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:'clubs.panel.publish', details:published });
          return json(res,200,{ok:true,published,...clubProposalDashboardPayload(auth.guild,auth.access)});
        } catch (error) { return json(res,400,{ok:false,error:error.message}); }
      }

      const clubProposalItem = routeMatch(pathname, '/api/guild/:guildId/clubs/proposals/:proposalId');
      if (clubProposalItem && req.method === 'PATCH') {
        const auth = requireGuildAccess(req, res, client, clubProposalItem.guildId, 'clubs');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const action = String(body.action || '').toLowerCase();
        try {
          let result;
          if (action === 'approve') result = await clubProposalSystem.approveProposal(auth.guild, Number(clubProposalItem.proposalId), auth.session.userId, cleanText(body.reason,1000) || 'Proposta aprovada pela Staff.');
          else if (action === 'review') result = await clubProposalSystem.reviewProposal(auth.guild, Number(clubProposalItem.proposalId), auth.session.userId, cleanText(body.reason,1000) || 'Proposta colocada em revisão pela Staff.');
          else if (action === 'reject') result = await clubProposalSystem.rejectProposal(auth.guild, Number(clubProposalItem.proposalId), auth.session.userId, cleanText(body.reason,1000));
          else return json(res,400,{ok:false,error:'Ação inválida. Use approve, review ou reject.'});
          webDb.addGuildAudit({ guildId:auth.guild.id, actorId:auth.session.userId, action:`clubs.proposal.${action}`, details:{proposalId:Number(clubProposalItem.proposalId)} });
          return json(res,200,{ok:true,result,...clubProposalDashboardPayload(auth.guild,auth.access)});
        } catch (error) { return json(res,400,{ok:false,error:error.message}); }
      }

      const punishmentsRoute = routeMatch(pathname, '/api/guild/:guildId/punishments');
      if (punishmentsRoute && req.method === 'GET') {
        const auth = requireGuildAccess(req,res,client,punishmentsRoute.guildId);
        if (!auth) return;
        await punishmentSystem.expireDuePunishments(client).catch(() => null);
        const status = cleanText(url.searchParams.get('status'),16).toUpperCase();
        return json(res,200,{ok:true,...punishmentDashboardPayload(auth.guild,auth.access,status)});
      }
      if (punishmentsRoute && req.method === 'PATCH') {
        const auth = requireGuildAccess(req,res,client,punishmentsRoute.guildId,'punishments');
        if (!auth) return;
        if (!requireActiveLicense(res,auth.guild.id)) return;
        const body = await readBody(req);
        const forumChannelId = cleanText(body.forumChannelId,32);
        if (forumChannelId) {
          const channel = auth.guild.channels.cache.get(forumChannelId);
          if (!channel || channel.type !== ChannelType.GuildForum) return json(res,400,{ok:false,error:'Fórum de punições inválido.'});
        }
        punishmentSystem.updateSettings(auth.guild.id,{forumChannelId});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'punishments.settings.update',details:{forumChannelId}});
        return json(res,200,{ok:true,...punishmentDashboardPayload(auth.guild,auth.access)});
      }

      const punishmentItem = routeMatch(pathname, '/api/guild/:guildId/punishments/:punishmentId');
      if (punishmentItem && req.method === 'PATCH') {
        const auth = requireGuildAccess(req,res,client,punishmentItem.guildId,'punishments');
        if (!auth) return;
        if (!requireActiveLicense(res,auth.guild.id)) return;
        const body = await readBody(req);
        const action = String(body.action || '').toLowerCase();
        try {
          if (action !== 'revoke') return json(res,400,{ok:false,error:'Ação inválida. Use revoke.'});
          const result = await punishmentSystem.revokePunishment(auth.guild,Number(punishmentItem.punishmentId),auth.session.userId,cleanText(body.reason,1000));
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'punishments.revoke',details:{punishmentId:Number(punishmentItem.punishmentId)}});
          return json(res,200,{ok:true,result,...punishmentDashboardPayload(auth.guild,auth.access)});
        } catch(error) { return json(res,400,{ok:false,error:error.message}); }
      }

      const reportsRoute = routeMatch(pathname, '/api/guild/:guildId/reports');
      if (reportsRoute && req.method === 'GET') {
        const auth = requireGuildAccess(req,res,client,reportsRoute.guildId);
        if (!auth) return;
        const status = cleanText(url.searchParams.get('status'),20).toUpperCase();
        return json(res,200,{ok:true,...reportsDashboardPayload(auth.guild,auth.access,status)});
      }
      if (reportsRoute && req.method === 'PATCH') {
        const auth = requireGuildAccess(req,res,client,reportsRoute.guildId,'reports');
        if (!auth) return;
        if (!requireActiveLicense(res,auth.guild.id)) return;
        const body = await readBody(req);
        const panelChannelId = cleanText(body.panelChannelId,32);
        const forumChannelId = cleanText(body.forumChannelId,32);
        if (panelChannelId) {
          const channel = auth.guild.channels.cache.get(panelChannelId);
          if (!channel?.isTextBased?.() || channel.type === ChannelType.GuildForum) return json(res,400,{ok:false,error:'Canal do painel de denúncias inválido.'});
        }
        if (forumChannelId) {
          const channel = auth.guild.channels.cache.get(forumChannelId);
          if (!channel || channel.type !== ChannelType.GuildForum) return json(res,400,{ok:false,error:'Fórum de denúncias inválido.'});
        }
        reportSystem.updateSettings(auth.guild.id,{
          panelChannelId, forumChannelId,
          cooldownMinutes: Math.max(0,Math.min(1440,Number(body.cooldownMinutes)||0)),
          maxOpenReports: Math.max(1,Math.min(20,Number(body.maxOpenReports)||3)),
          dmUpdates: body.dmUpdates !== false,
          panelTitle: cleanText(body.panelTitle,200),
          panelDescription: cleanText(body.panelDescription,3500),
          helpText: cleanText(body.helpText,1800)
        });
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'reports.settings.update',details:{panelChannelId,forumChannelId}});
        return json(res,200,{ok:true,...reportsDashboardPayload(auth.guild,auth.access)});
      }

      const reportsPublish = routeMatch(pathname, '/api/guild/:guildId/reports/publish');
      if (reportsPublish && req.method === 'POST') {
        const auth = requireGuildAccess(req,res,client,reportsPublish.guildId,'reports');
        if (!auth) return;
        if (!requireActiveLicense(res,auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const published = await reportSystem.publishPanel(auth.guild, cleanText(body.channelId,32));
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'reports.panel.publish',details:published});
          return json(res,200,{ok:true,published,...reportsDashboardPayload(auth.guild,auth.access)});
        } catch(error) { return json(res,400,{ok:false,error:error.message}); }
      }

      const reportItem = routeMatch(pathname, '/api/guild/:guildId/reports/:reportId');
      if (reportItem && req.method === 'PATCH') {
        const auth = requireGuildAccess(req,res,client,reportItem.guildId,'reports');
        if (!auth) return;
        if (!requireActiveLicense(res,auth.guild.id)) return;
        const body = await readBody(req);
        const action = String(body.action || '').toLowerCase();
        try {
          let result;
          const id = Number(reportItem.reportId);
          if (action === 'claim') result = await reportSystem.claimReport(auth.guild,id,auth.session.userId);
          else if (action === 'review') result = await reportSystem.reviewReport(auth.guild,id,auth.session.userId);
          else if (action === 'request_evidence') result = await reportSystem.requestEvidence(auth.guild,id,auth.session.userId,cleanText(body.message,1000));
          else if (action === 'procedent') result = await reportSystem.decideReport(auth.guild,id,auth.session.userId,'PROCEDENTE',cleanText(body.note,1000));
          else if (action === 'improcedent') result = await reportSystem.decideReport(auth.guild,id,auth.session.userId,'IMPROCEDENTE',cleanText(body.note,1000));
          else if (action === 'close') result = await reportSystem.closeReport(auth.guild,id,auth.session.userId,cleanText(body.note,1000));
          else if (action === 'punish') result = await reportSystem.punishFromReport(auth.guild,id,auth.session.userId,{typeLabel:cleanText(body.typeLabel,100),reason:cleanText(body.reason,300),duration:cleanText(body.duration,80),details:cleanText(body.details,1800)});
          else return json(res,400,{ok:false,error:'Ação inválida para denúncia.'});
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:`reports.${action}`,details:{reportId:id}});
          return json(res,200,{ok:true,result,...reportsDashboardPayload(auth.guild,auth.access)});
        } catch(error) { return json(res,400,{ok:false,error:error.message}); }
      }

      const vipRoute = routeMatch(pathname, '/api/guild/:guildId/vip');
      if (vipRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,vipRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,...vipDashboardPayload(auth.guild,auth.access)});
      }
      if (vipRoute && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,vipRoute.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        const roleId=cleanText(body.roleId,32);
        if(roleId){const role=auth.guild.roles.cache.get(roleId);if(isSensitiveAssignableRole(role))return json(res,400,{ok:false,error:'O cargo VIP precisa ser um cargo seguro e editável pelo Nexora.'});}
        const staffRoleId=cleanText(body.staffRoleId,32);
        if(staffRoleId && !auth.guild.roles.cache.has(staffRoleId)) return json(res,400,{ok:false,error:'Cargo da Staff VIP não encontrado.'});
        const ticketCategoryId=cleanText(body.ticketCategoryId,32);
        if(ticketCategoryId && auth.guild.channels.cache.get(ticketCategoryId)?.type !== ChannelType.GuildCategory) return json(res,400,{ok:false,error:'A categoria dos tickets VIP é inválida.'});
        for(const [key,label] of [['logChannelId','canal de logs'],['panelChannelId','canal do painel']]){
          const id=cleanText(body[key],32); const ch=id?auth.guild.channels.cache.get(id):null;
          if(id && (!ch || ![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type))) return json(res,400,{ok:false,error:`O ${label} VIP é inválido.`});
        }
        const pointBonus=Math.max(0,Math.min(100,Number.parseInt(body.pointBonus,10)||0));
        const currency=['BRL','USD','EUR'].includes(String(body.currency||'').toUpperCase())?String(body.currency).toUpperCase():'BRL';
        const color=normalizeHex(cleanText(body.color,7),null); if(body.color && !color)return json(res,400,{ok:false,error:'Cor HEX inválida.'});
        const classKeywords=Array.isArray(body.classKeywords)?body.classKeywords.map(v=>cleanText(v,60)).filter(Boolean).slice(0,30):String(body.classKeywords||'').split(',').map(v=>cleanText(v,60)).filter(Boolean).slice(0,30);
        const next={
          enabled: body.enabled !== false,
          roleId,
          staffRoleId,
          ticketCategoryId,
          logChannelId:cleanText(body.logChannelId,32),
          panelChannelId:cleanText(body.panelChannelId,32),
          purchaseEnabled:body.purchaseEnabled !== false,
          oneOpenTicketPerUser:body.oneOpenTicketPerUser !== false,
          mentionStaffOnOpen:body.mentionStaffOnOpen !== false,
          ticketPrefix:cleanText(body.ticketPrefix,24)||'vip',
          currency,
          paymentInstructions:cleanText(body.paymentInstructions,1800),
          renewalMode:String(body.renewalMode)==='reset'?'reset':'extend',
          expirationEnabled:body.expirationEnabled !== false,
          autoRemoveExpiredRole:body.autoRemoveExpiredRole !== false,
          dmOnApprove:body.dmOnApprove !== false,
          dmOnExpire:body.dmOnExpire !== false,
          pointBonus,
          pointBonusMode:String(body.pointBonusMode)==='classes'?'classes':'all',
          classKeywords,
          storeTitle:cleanText(body.storeTitle,160)||'💎・VIP DO SERVIDOR',
          storeDescription:cleanText(body.storeDescription,3500),
          panelTitle:cleanText(body.panelTitle,160)||'💎・CENTRAL VIP',
          panelDescription:cleanText(body.panelDescription,3500),
          panelFooter:cleanText(body.panelFooter,200),
          perksText:cleanText(body.perksText,3000),
          color:color||'#F7C948',
          bannerUrl:cleanOptionalUrl(body.bannerUrl||''),
          thumbnailUrl:cleanOptionalUrl(body.thumbnailUrl||''),
          benefitTicketCategoryId:cleanText(body.benefitTicketCategoryId,32),
          eventChannelId:cleanText(body.eventChannelId,32),
          customRolePrefix:cleanText(body.customRolePrefix,40)||'VIP',
          onRpBenefitsText:cleanText(body.onRpBenefitsText,3500),
          colorPalette:Array.isArray(body.colorPalette)?body.colorPalette.slice(0,20).map((item,index)=>({
            key:cleanText(item?.key,32)||`cor-${index+1}`,
            name:cleanText(item?.name,40)||`Cor ${index+1}`,
            hex:normalizeHex(cleanText(item?.hex,7),null)||'#F4A7B9',
            roleId:cleanText(item?.roleId,32)
          })):undefined
        };
        if(next.benefitTicketCategoryId && auth.guild.channels.cache.get(next.benefitTicketCategoryId)?.type !== ChannelType.GuildCategory) return json(res,400,{ok:false,error:'A categoria de benefícios VIP é inválida.'});
        if(next.eventChannelId){const eventChannel=auth.guild.channels.cache.get(next.eventChannelId);if(!eventChannel||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(eventChannel.type))return json(res,400,{ok:false,error:'O canal de eventos VIP é inválido.'});}
        if(next.colorPalette===undefined) delete next.colorPalette;
        const previousGlobalRoleId=String(getGuildConfig(auth.guild.id).vip?.roleId || getGuildConfig(auth.guild.id).roles?.vip || '');
        snapshotBefore(auth.guild.id,auth.session.userId,'vip.settings','Antes de alterar o VIP');
        updateGuildConfig(auth.guild.id,{vip:next,roles:{vip:roleId}});
        let sync=null;
        try{sync=await vipSystem.syncAllMemberships(auth.guild,auth.session.userId,{previousGlobalRoleId});}catch(error){sync={total:0,synced:0,skipped:0,warnings:[error.message]};}
        studio.recordMetric(auth.guild.id,'vip.settings');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'vip.settings',details:{roleId,staffRoleId,purchaseEnabled:next.purchaseEnabled,sync}});
        return json(res,200,{ok:true,sync,...vipDashboardPayload(auth.guild,auth.access)});
      }

      const vipPlans = routeMatch(pathname, '/api/guild/:guildId/vip/plans');
      if (vipPlans && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,vipPlans.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req); const name=cleanText(body.name,80);
        if(!name)return json(res,400,{ok:false,error:'Nome do plano VIP é obrigatório.'});
        const price=Number(body.price); if(!Number.isFinite(price)||price<0)return json(res,400,{ok:false,error:'Preço inválido.'});
        const durationDays=Number.parseInt(body.durationDays,10); if(!Number.isInteger(durationDays)||durationDays<0||durationDays>3650)return json(res,400,{ok:false,error:'Duração deve ficar entre 0 e 3650 dias. Use 0 para vitalício.'});
        const roleId=cleanText(body.roleId,32); if(roleId){const role=auth.guild.roles.cache.get(roleId);if(isSensitiveAssignableRole(role))return json(res,400,{ok:false,error:'O cargo desse plano é sensível ou não pode ser entregue automaticamente.'});}
        const pointBonus=body.pointBonus===''||body.pointBonus===null||body.pointBonus===undefined?null:Number.parseInt(body.pointBonus,10);
        if(pointBonus!==null&&(!Number.isInteger(pointBonus)||pointBonus<0||pointBonus>100))return json(res,400,{ok:false,error:'Bônus do plano precisa ficar entre 0 e 100.'});
        if(body.active!==false && vipDb.listPlans(auth.guild.id,{includeInactive:false}).length>=25)return json(res,400,{ok:false,error:'O Discord permite até 25 opções no seletor. Desative um plano antes de ativar outro.'});
        snapshotBefore(auth.guild.id,auth.session.userId,'vip.plan.create','Antes de criar plano VIP');
        const benefits=vipDb.normalizeBenefits(body.benefits&&typeof body.benefits==='object'?body.benefits:{});
        const plan=vipDb.createPlan(auth.guild.id,{name,description:cleanText(body.description,1200),priceCents:Math.round(price*100),durationDays,roleId,pointBonus,perksText:cleanText(body.perksText,3000),benefits,active:body.active!==false,featured:Boolean(body.featured),sortOrder:Number(body.sortOrder)||0,actorId:auth.session.userId});
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'vip.plan.create',details:{planId:plan.id,name:plan.name}});
        return json(res,201,{ok:true,plan,...vipDashboardPayload(auth.guild,auth.access)});
      }

      const vipPlanItem = routeMatch(pathname, '/api/guild/:guildId/vip/plans/:planId');
      if (vipPlanItem && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,vipPlanItem.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req); const patch={actorId:auth.session.userId};
        if(body.name!==undefined)patch.name=cleanText(body.name,80);
        if(body.description!==undefined)patch.description=cleanText(body.description,1200);
        if(body.price!==undefined){const price=Number(body.price);if(!Number.isFinite(price)||price<0)return json(res,400,{ok:false,error:'Preço inválido.'});patch.priceCents=Math.round(price*100);}
        if(body.durationDays!==undefined){const d=Number.parseInt(body.durationDays,10);if(!Number.isInteger(d)||d<0||d>3650)return json(res,400,{ok:false,error:'Duração inválida.'});patch.durationDays=d;}
        if(body.roleId!==undefined){const roleId=cleanText(body.roleId,32);if(roleId){const role=auth.guild.roles.cache.get(roleId);if(isSensitiveAssignableRole(role))return json(res,400,{ok:false,error:'O cargo desse plano é sensível ou não pode ser entregue automaticamente.'});}patch.roleId=roleId;}
        if(body.pointBonus!==undefined){const b=body.pointBonus===''||body.pointBonus===null?null:Number.parseInt(body.pointBonus,10);if(b!==null&&(!Number.isInteger(b)||b<0||b>100))return json(res,400,{ok:false,error:'Bônus do plano inválido.'});patch.pointBonus=b;}
        if(body.perksText!==undefined)patch.perksText=cleanText(body.perksText,3000);
        if(body.benefits!==undefined)patch.benefits=vipDb.normalizeBenefits(body.benefits&&typeof body.benefits==='object'?body.benefits:{});
        for(const key of ['active','featured'])if(body[key]!==undefined)patch[key]=Boolean(body[key]);
        if(body.active===true){const currentPlan=vipDb.getPlan(auth.guild.id,vipPlanItem.planId);if(currentPlan && !currentPlan.active && vipDb.listPlans(auth.guild.id,{includeInactive:false}).length>=25)return json(res,400,{ok:false,error:'O Discord permite até 25 planos ativos no seletor.'});}
        if(body.sortOrder!==undefined)patch.sortOrder=Number(body.sortOrder)||0;
        snapshotBefore(auth.guild.id,auth.session.userId,'vip.plan.update','Antes de alterar plano VIP');
        const plan=vipDb.updatePlan(auth.guild.id,vipPlanItem.planId,patch); if(!plan)return json(res,404,{ok:false,error:'Plano VIP não encontrado.'});
        const sync=await vipSystem.syncAllMemberships(auth.guild,auth.session.userId).catch(error=>({total:0,synced:0,skipped:0,warnings:[error.message]}));
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'vip.plan.update',details:{planId:plan.id,sync}});
        return json(res,200,{ok:true,plan,sync,...vipDashboardPayload(auth.guild,auth.access)});
      }

      const vipMemberships = routeMatch(pathname, '/api/guild/:guildId/vip/memberships');
      if (vipMemberships && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,vipMemberships.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req); const userId=cleanText(body.userId,32); const planId=cleanText(body.planId,64);
        if(!/^\d{15,22}$/.test(userId))return json(res,400,{ok:false,error:'Informe um ID Discord válido do membro.'});
        try{const membership=await vipSystem.grantManual(auth.guild,userId,planId,auth.session.userId,{renewalMode:body.renewalMode});webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'vip.membership.grant',details:{userId,planId}});return json(res,200,{ok:true,membership,...vipDashboardPayload(auth.guild,auth.access)});}catch(error){return json(res,400,{ok:false,error:error.message});}
      }
      const vipMembershipItem = routeMatch(pathname, '/api/guild/:guildId/vip/memberships/:userId');
      if (vipMembershipItem && req.method === 'DELETE') {
        const auth=requireGuildAccess(req,res,client,vipMembershipItem.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        try{const membership=await vipSystem.revokeManual(auth.guild,vipMembershipItem.userId,auth.session.userId,'Revogado pela Dashboard');webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'vip.membership.revoke',details:{userId:vipMembershipItem.userId}});return json(res,200,{ok:true,membership,...vipDashboardPayload(auth.guild,auth.access)});}catch(error){return json(res,400,{ok:false,error:error.message});}
      }

      const vipRequestItem = routeMatch(pathname, '/api/guild/:guildId/vip/requests/:requestId');
      if (vipRequestItem && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,vipRequestItem.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req); const action=String(body.action||''); const note=cleanText(body.note,1000);
        try{
          let result;
          if(action==='approve')result=await vipSystem.approveRequest(auth.guild,vipRequestItem.requestId,auth.session.userId,note);
          else if(action==='reject')result=await vipSystem.rejectRequest(auth.guild,vipRequestItem.requestId,auth.session.userId,note);
          else if(action==='close')result=await vipSystem.closeTicket(auth.guild,vipRequestItem.requestId,auth.session.userId);
          else return json(res,400,{ok:false,error:'Ação VIP inválida.'});
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:`vip.request.${action}`,details:{requestId:vipRequestItem.requestId}});
          return json(res,200,{ok:true,result,...vipDashboardPayload(auth.guild,auth.access)});
        }catch(error){return json(res,400,{ok:false,error:error.message});}
      }

      const vipBenefitRequestItem = routeMatch(pathname, '/api/guild/:guildId/vip/benefit-requests/:requestId');
      if (vipBenefitRequestItem && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,vipBenefitRequestItem.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req); const action=String(body.action||''); const note=cleanText(body.note,1000);
        try{
          let result;
          if(action==='approve')result=await vipBenefits.approveBenefitRequest(auth.guild,vipBenefitRequestItem.requestId,auth.session.userId,note);
          else if(action==='reject')result=await vipBenefits.rejectBenefitRequest(auth.guild,vipBenefitRequestItem.requestId,auth.session.userId,note);
          else if(action==='close')result=await vipBenefits.closeBenefitRequest(auth.guild,vipBenefitRequestItem.requestId,auth.session.userId);
          else return json(res,400,{ok:false,error:'Ação de benefício VIP inválida.'});
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:`vip.benefit-request.${action}`,details:{requestId:vipBenefitRequestItem.requestId}});
          return json(res,200,{ok:true,result,...vipDashboardPayload(auth.guild,auth.access)});
        }catch(error){return json(res,400,{ok:false,error:error.message});}
      }

      const vipPublish = routeMatch(pathname, '/api/guild/:guildId/vip/publish');
      if (vipPublish && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,vipPublish.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        try{const published=await vipSystem.publishPanel(auth.guild,cleanText(body.channelId,32),auth.session.userId);webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'vip.panel.publish',details:published});return json(res,200,{ok:true,published,...vipDashboardPayload(auth.guild,auth.access)});}catch(error){return json(res,400,{ok:false,error:error.message});}
      }

      const vipSync = routeMatch(pathname, '/api/guild/:guildId/vip/sync');
      if (vipSync && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,vipSync.guildId,'vip'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        try{const sync=await vipSystem.syncAllMemberships(auth.guild,auth.session.userId);webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'vip.memberships.sync',details:sync});return json(res,200,{ok:true,sync,...vipDashboardPayload(auth.guild,auth.access)});}catch(error){return json(res,400,{ok:false,error:error.message});}
      }

      // ==========================================================
      // NEXORA COMMERCE
      // ==========================================================
      const commerceRoute = routeMatch(pathname, '/api/guild/:guildId/commerce');
      if (commerceRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,commerceRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,
          settings:commerceDb.getSettings(auth.guild.id),
          stats:commerceDb.stats(auth.guild.id),
          products:commerceDb.listProducts(auth.guild.id,{limit:150}),
          orders:commerceDb.listOrders(auth.guild.id,{limit:100}),
          coupons:commerceDb.listCoupons(auth.guild.id,100),
          access:guildAccessPayload(auth.access)
        });
      }
      if (commerceRoute && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,commerceRoute.guildId,'commerce'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        snapshotBefore(auth.guild.id,auth.session.userId,'commerce.settings','Antes de alterar a Loja');
        const settings=commerceDb.updateSettings(auth.guild.id,{
          storeName:cleanText(body.storeName,80),
          currency:cleanText(body.currency,8),
          paymentInstructions:cleanText(body.paymentInstructions,1800),
          orderChannelId:cleanText(body.orderChannelId,32),
          logChannelId:cleanText(body.logChannelId,32),
          autoDelivery:body.autoDelivery
        });
        studio.recordMetric(auth.guild.id,'commerce.settings');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'commerce.settings',details:{storeName:settings.storeName,currency:settings.currency}});
        return json(res,200,{ok:true,settings});
      }

      const commerceProducts = routeMatch(pathname, '/api/guild/:guildId/commerce/products');
      if (commerceProducts && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,commerceProducts.guildId,'commerce'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        const price=Number(body.price);
        if(!cleanText(body.name,100)) return json(res,400,{ok:false,error:'Nome do produto é obrigatório.'});
        if(!Number.isFinite(price)||price<0) return json(res,400,{ok:false,error:'Preço inválido.'});
        const roleId=cleanText(body.roleId,32);
        if(roleId){const role=auth.guild.roles.cache.get(roleId);if(isSensitiveAssignableRole(role))return json(res,400,{ok:false,error:'Esse cargo é sensível ou não pode ser entregue automaticamente.'});}
        const product=commerceDb.createProduct({guildId:auth.guild.id,name:body.name,description:body.description||'',priceCents:Math.round(price*100),stock:body.stock===undefined?-1:Number(body.stock),roleId,imageUrl:body.imageUrl||'',createdBy:auth.session.userId});
        studio.recordMetric(auth.guild.id,'commerce.product.create');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'commerce.product.create',details:{productId:product.id,name:product.name}});
        return json(res,201,{ok:true,product,stats:commerceDb.stats(auth.guild.id)});
      }

      const commerceProduct = routeMatch(pathname, '/api/guild/:guildId/commerce/products/:productId');
      if (commerceProduct && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,commerceProduct.guildId,'commerce'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req); const patch={};
        for(const key of ['name','description','stock','active','roleId','imageUrl']) if(body[key]!==undefined) patch[key]=body[key];
        if(body.price!==undefined){const price=Number(body.price);if(!Number.isFinite(price)||price<0)return json(res,400,{ok:false,error:'Preço inválido.'});patch.priceCents=Math.round(price*100);}
        if(patch.roleId){const role=auth.guild.roles.cache.get(String(patch.roleId));if(isSensitiveAssignableRole(role))return json(res,400,{ok:false,error:'Esse cargo é sensível ou não pode ser entregue automaticamente.'});}
        const product=commerceDb.updateProduct(auth.guild.id,commerceProduct.productId,patch);
        if(!product)return json(res,404,{ok:false,error:'Produto não encontrado.'});
        studio.recordMetric(auth.guild.id,'commerce.product.update');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'commerce.product.update',details:{productId:product.id}});
        return json(res,200,{ok:true,product,stats:commerceDb.stats(auth.guild.id)});
      }

      const commerceCoupons = routeMatch(pathname, '/api/guild/:guildId/commerce/coupons');
      if (commerceCoupons && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,commerceCoupons.guildId,'commerce'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req); const kind=body.kind==='fixed'?'fixed':'percent'; let value=Number(body.value);
        if(!Number.isFinite(value)||value<0)return json(res,400,{ok:false,error:'Valor do cupom inválido.'});
        if(kind==='fixed')value=Math.round(value*100);
        try{
          const coupon=commerceDb.createCoupon({guildId:auth.guild.id,code:body.code,kind,value,maxUses:body.maxUses||0,expiresAt:body.expiresAt||null,createdBy:auth.session.userId});
          studio.recordMetric(auth.guild.id,'commerce.coupon.create');
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'commerce.coupon.create',details:{code:coupon.code}});
          return json(res,201,{ok:true,coupon,coupons:commerceDb.listCoupons(auth.guild.id,100)});
        }catch(error){return json(res,400,{ok:false,error:error.message||'Não foi possível criar o cupom.'});}
      }

      const commerceOrder = routeMatch(pathname, '/api/guild/:guildId/commerce/orders/:orderId');
      if (commerceOrder && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,commerceOrder.guildId,'commerce'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        let order;
        try{order=commerceDb.setOrderStatus(auth.guild.id,commerceOrder.orderId,String(body.status||''),auth.session.userId);}catch(error){return json(res,400,{ok:false,error:error.message});}
        if(!order)return json(res,404,{ok:false,error:'Pedido não encontrado.'});
        let roleDelivered=false;
        if(order.status==='delivered'&&order.productRoleId&&commerceDb.getSettings(auth.guild.id).autoDelivery){
          const member=await auth.guild.members.fetch(order.userId).catch(()=>null); const role=auth.guild.roles.cache.get(order.productRoleId);
          if(member&&role&&!isSensitiveAssignableRole(role)){roleDelivered=await member.roles.add(role,'Nexora Commerce • pedido entregue').then(()=>true).catch(()=>false);}
        }
        studio.recordMetric(auth.guild.id,'commerce.order.update');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'commerce.order.update',details:{orderId:order.id,status:order.status,roleDelivered}});
        return json(res,200,{ok:true,order,roleDelivered,stats:commerceDb.stats(auth.guild.id)});
      }

      // ==========================================================
      // COMUNIDADE / LEVELS
      // ==========================================================
      const communityRoute = routeMatch(pathname, '/api/guild/:guildId/community');
      if (communityRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,communityRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,settings:communityDb.settings(auth.guild.id),stats:communityDb.stats(auth.guild.id),ranking:communityDb.ranking(auth.guild.id,25),access:guildAccessPayload(auth.access)});
      }
      if (communityRoute && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,communityRoute.guildId,'community'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        snapshotBefore(auth.guild.id,auth.session.userId,'community.settings','Antes de alterar Comunidade & XP');
        const settings=communityDb.updateSettings(auth.guild.id,body);
        studio.recordMetric(auth.guild.id,'community.settings');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'community.settings',details:settings});
        return json(res,200,{ok:true,settings,stats:communityDb.stats(auth.guild.id)});
      }

      // ==========================================================
      // AUTOMAÇÕES UNIVERSAIS
      // ==========================================================
      const automationsRoute = routeMatch(pathname, '/api/guild/:guildId/automations');
      if (automationsRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,automationsRoute.guildId); if(!auth) return;
        return json(res,200,{ok:true,rules:automationDb.list(auth.guild.id),stats:automationDb.stats(auth.guild.id),access:guildAccessPayload(auth.access)});
      }
      if (automationsRoute && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,automationsRoute.guildId,'automations'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        if(['add_role','remove_role'].includes(String(body.actionType||''))){const role=auth.guild.roles.cache.get(String(body.action?.roleId||''));if(isSensitiveAssignableRole(role))return json(res,400,{ok:false,error:'A automação não pode gerenciar cargos administrativos sensíveis.'});}
        snapshotBefore(auth.guild.id,auth.session.userId,'automations.create','Antes de criar automação');
        try{
          const rule=automationDb.create({guildId:auth.guild.id,name:body.name,triggerType:body.triggerType,trigger:body.trigger||{},actionType:body.actionType,action:body.action||{},createdBy:auth.session.userId});
          studio.recordMetric(auth.guild.id,'automations.create');
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'automations.create',details:{ruleId:rule.id,name:rule.name}});
          return json(res,201,{ok:true,rule,rules:automationDb.list(auth.guild.id),stats:automationDb.stats(auth.guild.id)});
        }catch(error){return json(res,400,{ok:false,error:error.message||'Automação inválida.'});}
      }

      const automationRoute = routeMatch(pathname, '/api/guild/:guildId/automations/:automationId');
      if (automationRoute && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,automationRoute.guildId,'automations'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        const existingAutomation=automationDb.get(auth.guild.id,automationRoute.automationId);
        const nextActionType=String(body.actionType||existingAutomation?.actionType||'');
        const nextAction=body.action||existingAutomation?.action||{};
        if(['add_role','remove_role'].includes(nextActionType)){const role=auth.guild.roles.cache.get(String(nextAction?.roleId||''));if(isSensitiveAssignableRole(role))return json(res,400,{ok:false,error:'A automação não pode gerenciar cargos administrativos sensíveis.'});}
        snapshotBefore(auth.guild.id,auth.session.userId,'automations.update','Antes de alterar automação');
        try{const rule=automationDb.update(auth.guild.id,automationRoute.automationId,body);if(!rule)return json(res,404,{ok:false,error:'Automação não encontrada.'});studio.recordMetric(auth.guild.id,'automations.update');webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'automations.update',details:{ruleId:rule.id}});return json(res,200,{ok:true,rule,rules:automationDb.list(auth.guild.id),stats:automationDb.stats(auth.guild.id)});}catch(error){return json(res,400,{ok:false,error:error.message});}
      }
      if (automationRoute && req.method === 'DELETE') {
        const auth=requireGuildAccess(req,res,client,automationRoute.guildId,'automations'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        snapshotBefore(auth.guild.id,auth.session.userId,'automations.delete','Antes de excluir automação');
        const removed=automationDb.remove(auth.guild.id,automationRoute.automationId);
        if(!removed)return json(res,404,{ok:false,error:'Automação não encontrada.'});
        studio.recordMetric(auth.guild.id,'automations.delete');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'automations.delete',details:{ruleId:automationRoute.automationId}});
        return json(res,200,{ok:true,rules:automationDb.list(auth.guild.id),stats:automationDb.stats(auth.guild.id)});
      }

      // ==========================================================
      // MONITOR DE ATIVIDADE / INATIVIDADE
      // ==========================================================
      const wrappedRoute = routeMatch(pathname, '/api/guild/:guildId/wrapped');
      if (wrappedRoute && req.method === 'GET') {
        const auth = requireGuildAccess(req, res, client, wrappedRoute.guildId, 'activity');
        if (!auth) return;
        const payload = await wrappedDashboardPayload(auth.guild);
        return json(res, 200, { ok: true, ...payload, access: guildAccessPayload(auth.access) });
      }
      if (wrappedRoute && req.method === 'PATCH') {
        const auth = requireGuildAccess(req, res, client, wrappedRoute.guildId, 'activity');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        const channelId = String(body.channelId || '').trim();
        if (channelId) {
          const channel = auth.guild.channels.cache.get(channelId) || await auth.guild.channels.fetch(channelId).catch(() => null);
          if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
            return json(res, 400, { ok: false, error: 'Selecione um canal de texto válido para o Wrapped.' });
          }
        }
        const ignoredRoleIds = [...new Set((Array.isArray(body.ignoredRoleIds) ? body.ignoredRoleIds : []).map(String))]
          .filter(id => auth.guild.roles.cache.has(id)).slice(0, 100);
        const settings = wrappedDb.updateSettings(auth.guild.id, {
          enabled: body.enabled !== false,
          period: body.period === 'monthly' ? 'monthly' : 'weekly',
          channelId,
          autoPublish: Boolean(body.autoPublish),
          scheduleWeekday: body.scheduleWeekday,
          scheduleHour: body.scheduleHour,
          scheduleMonthDay: body.scheduleMonthDay,
          ignoredRoleIds,
          categories: body.categories || {}
        });
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'wrapped.settings.update', details: settings });
        return json(res, 200, { ok: true, settings });
      }

      const wrappedPreview = routeMatch(pathname, '/api/guild/:guildId/wrapped/preview');
      if (wrappedPreview && req.method === 'POST') {
        const auth = requireGuildAccess(req, res, client, wrappedPreview.guildId, 'activity');
        if (!auth) return;
        const summary = await wrappedService.buildSummary(auth.guild, { settings: wrappedDb.settings(auth.guild.id) });
        return json(res, 200, { ok: true, summary });
      }

      const wrappedPublish = routeMatch(pathname, '/api/guild/:guildId/wrapped/publish');
      if (wrappedPublish && req.method === 'POST') {
        const auth = requireGuildAccess(req, res, client, wrappedPublish.guildId, 'activity');
        if (!auth) return;
        if (!requireActiveLicense(res, auth.guild.id)) return;
        const body = await readBody(req);
        try {
          const result = await wrappedService.publishSummary(auth.guild, {
            channelId: String(body.channelId || ''),
            actorId: auth.session.userId,
            triggerType: 'manual'
          });
          webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'wrapped.publish', details: { channelId: result.channelId, messageId: result.messageId, period: result.summary.period } });
          return json(res, 201, { ok: true, ...result });
        } catch (error) {
          return json(res, 400, { ok: false, error: String(error?.message || error) });
        }
      }

      const activityRoute = routeMatch(pathname, '/api/guild/:guildId/activity');
      if (activityRoute && req.method === 'GET') {
        const auth=requireGuildAccess(req,res,client,activityRoute.guildId); if(!auth) return;
        const payload=await activityDashboardPayload(auth.guild,url);
        return json(res,200,{ok:true,...payload,access:guildAccessPayload(auth.access)});
      }
      if (activityRoute && req.method === 'PATCH') {
        const auth=requireGuildAccess(req,res,client,activityRoute.guildId,'activity'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        snapshotBefore(auth.guild.id,auth.session.userId,'activity.settings','Antes de alterar o Monitor de Atividade');
        const settings=activityDb.updateSettings(auth.guild.id,{
          enabled:body.enabled,statusBasis:body.statusBasis,trackMessages:body.trackMessages,trackCommands:body.trackCommands,trackVoice:body.trackVoice,
          attentionDays:body.attentionDays,inactiveDays:body.inactiveDays,criticalDays:body.criticalDays,removalDays:body.removalDays,
          notifyInactive:body.notifyInactive,notifyChannelId:body.notifyChannelId,monitoredRoleIds:body.monitoredRoleIds,ignoredRoleIds:body.ignoredRoleIds
        });
        studio.recordMetric(auth.guild.id,'activity.settings');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'activity.settings',details:settings});
        return json(res,200,{ok:true,settings});
      }

      const activityAbsence = routeMatch(pathname, '/api/guild/:guildId/activity/absence');
      if (activityAbsence && req.method === 'POST') {
        const auth=requireGuildAccess(req,res,client,activityAbsence.guildId,'activity'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const body=await readBody(req);
        const userId=cleanText(body.userId,32);
        if(!/^\d{16,22}$/.test(userId) || !auth.guild.members.cache.has(userId)) return json(res,400,{ok:false,error:'Membro inválido.'});
        try{
          const absence=activityDb.setAbsence(auth.guild.id,userId,{reason:body.reason||'',untilAt:body.untilAt,createdBy:auth.session.userId});
          studio.recordMetric(auth.guild.id,'activity.absence.create');
          webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'activity.absence.create',targetUserId:userId,details:{untilAt:absence.untilAt,reason:absence.reason}});
          return json(res,201,{ok:true,absence});
        }catch(error){return json(res,400,{ok:false,error:error.message});}
      }

      const activityAbsenceUser = routeMatch(pathname, '/api/guild/:guildId/activity/absence/:userId');
      if (activityAbsenceUser && req.method === 'DELETE') {
        const auth=requireGuildAccess(req,res,client,activityAbsenceUser.guildId,'activity'); if(!auth) return;
        if(!requireActiveLicense(res,auth.guild.id)) return;
        const removed=activityDb.clearAbsence(auth.guild.id,activityAbsenceUser.userId);
        studio.recordMetric(auth.guild.id,'activity.absence.clear');
        webDb.addGuildAudit({guildId:auth.guild.id,actorId:auth.session.userId,action:'activity.absence.clear',targetUserId:activityAbsenceUser.userId,details:{removed}});
        return json(res,200,{ok:true,removed});
      }

      // Central RP: indicadores derivados dos módulos reais, sem valores simulados.
      const rpCenterRoute = routeMatch(pathname, '/api/guild/:guildId/rp-center');
      if (rpCenterRoute && req.method === 'GET') {
        const auth = requireGuildAccess(req,res,client,rpCenterRoute.guildId);
        if (!auth) return;
        const {guild,access}=auth;
        const cfg=getGuildConfig(guild.id);
        const keys=['classes','medical','organizations','tickets','commerce','missions','vip'];
        const permission={classes:'classes',medical:'medical',organizations:'organizations',tickets:'tickets',commerce:'commerce',missions:'modules',vip:'vip'};
        const can=key=>access.owner||access.permissions.includes(permission[key]);
        const modules=Object.fromEntries(keys.map(key=>[key,cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true]));
        const results={};
        if(can('classes')) {
          const rows=schoolDb.listClasses(guild.id);
          results.classes={classes:rows.length,missingRoles:rows.filter(x=>x.roleId && !guild.roles.cache.has(String(x.roleId))).length};
        }
        if(can('medical')) {
          const metrics=medicalService.metrics(guild.id);
          results.medical={...metrics,roleBound:Boolean(cfg.roles?.medical && guild.roles.cache.has(String(cfg.roles.medical))),
            forumBound:Boolean(cfg.channels?.nursing_forum && guild.channels.cache.has(String(cfg.channels.nursing_forum)))};
        }
        if(can('organizations')) {
          const leaderOnly=access.role==='organization_leader';
          if(leaderOnly){
            const organizations=organizationDb.listOrganizationsForManager(guild.id,auth.session.userId);
            results.organizations={total:organizations.length,members:null,recruiting:null,pendingApplications:0,ownOnly:true};
          }else results.organizations={...organizationDb.stats(guild.id),ownOnly:false};
        }
        if(can('tickets')) {
          const category=cfg.channels?.ticket_category?guild.channels.cache.get(String(cfg.channels.ticket_category)):null;
          const ticketCategory=category?.type===ChannelType.GuildCategory?category:null;
          results.tickets={categoryChannels:ticketCategory?guild.channels.cache.filter(x=>x.parentId===ticketCategory.id).size:0,
            categoryBound:Boolean(ticketCategory),panelBound:Boolean(cfg.channels?.ticket_panel && guild.channels.cache.has(String(cfg.channels.ticket_panel))),
            staffBound:Boolean((cfg.roles?.ticket_support||cfg.roles?.staff) && guild.roles.cache.has(String(cfg.roles?.ticket_support||cfg.roles?.staff)))};
        }
        if(can('commerce'))results.commerce=commerceDb.stats(guild.id);
        if(can('missions')){
          try{
            const items=missionBoard.listAllMissions(guild.id,{limit:200}).map(item=>({id:item.id,title:item.title,category:item.category,difficulty:item.difficulty}));
            results.missions={templates:items.length,items,truncated:items.length===200};
          }catch(error){logError('RP Center missions',error,{guildId:guild.id});results.missions={unavailable:true,items:[]};}
        }
        if(can('vip')){
          const metrics=vipDb.metrics(guild.id);
          results.vip={...metrics,plans:vipDb.listPlans(guild.id,{includeInactive:false}).length};
        }
        return json(res,200,{ok:true,generatedAt:new Date().toISOString(),modules,results});
      }

      // Editor de Sistemas: rascunhos por usuário, publicação validada e histórico
      // por guild/módulo. A aparência publicada usa a MESMA configuração que
      // os embeds reais de Discord (utils/module-appearance.js).
      const systemEditorCatalog = routeMatch(pathname, '/api/guild/:guildId/system-editor');
      if (systemEditorCatalog && req.method === 'GET') {
        const auth = requireGuildAccess(req, res, client, systemEditorCatalog.guildId);
        if (!auth) return;
        if (!auth.access.owner && !['modules','customization'].some(p => auth.access.permissions.includes(p)))
          return json(res, 403, {ok:false,error:'Você não tem acesso ao Editor de Sistemas.'});
        const cfg = getGuildConfig(auth.guild.id);
        // Escopo honesto da integração visual: cobertura observada nos módulos
        // de comandos que usam o motor de aparência, não uma promessa de suporte universal.
        const fullStyle = new Set(['clubs','events','punishments','reports','journalism','sports']);
        const partialStyle = new Set(['points','warnings','vip','tickets','messages','police','classes']);
        const modules = MARKETPLACE_MODULES.map(m => ({
          key: m.key, label: MODULE_LABELS[m.key] || m.label, category:m.category,
          description:m.description || '', emoji:m.emoji || m.icon || '⚙️',
          styleCoverage:fullStyle.has(m.key)?'full':partialStyle.has(m.key)?'partial':'pending',
          enabled: m.key === 'security' ? cfg.modules?.[m.key] !== false
            : cfg.modules?.[m.key] === true && cfg.moduleOptIn?.[m.key] === true,
          appearance: cfg.moduleAppearance?.[m.key] || {},
          lastPublished: systemEditorDb.history(auth.guild.id,m.key)[0] || null
        }));
        return json(res,200,{ok:true,modules,canEdit:Boolean(auth.access.owner || ['modules','customization'].some(p=>auth.access.permissions.includes(p)))});
      }
      const editorDraftRoute = routeMatch(pathname, '/api/guild/:guildId/system-editor/:moduleKey/draft');
      const editorPublishRoute = routeMatch(pathname, '/api/guild/:guildId/system-editor/:moduleKey/publish');
      const editorRestoreRoute = routeMatch(pathname, '/api/guild/:guildId/system-editor/:moduleKey/restore');
      const editorDetailRoute = routeMatch(pathname, '/api/guild/:guildId/system-editor/:moduleKey');
      const editorRoute = editorDraftRoute || editorPublishRoute || editorRestoreRoute || editorDetailRoute;
      if (editorRoute && ['GET','PATCH','POST'].includes(req.method)) {
        const moduleKey = String(editorRoute.moduleKey || '').toLowerCase();
        if (!MODULE_KEYS.includes(moduleKey)) return json(res,400,{ok:false,error:'Sistema inválido.'});
        const auth = requireGuildAccess(req,res,client,editorRoute.guildId);
        if (!auth) return;
        const {session,guild,access} = auth;
        if (!access.owner && !['modules','customization'].some(p=>access.permissions.includes(p)))
          return json(res,403,{ok:false,error:'Permissão insuficiente para o editor.'});
        const existingAppearance = getGuildConfig(guild.id).moduleAppearance?.[moduleKey] || {};
        const currentHash = editorAppearanceHash(existingAppearance);
        if (editorDetailRoute && req.method==='GET') {
          return json(res,200,{ok:true,moduleKey,appearance:existingAppearance,hash:currentHash,
            draft:systemEditorDb.draft(guild.id,moduleKey,session.userId),history:systemEditorDb.history(guild.id,moduleKey)});
        }
        if (!requireActiveLicense(res,guild.id)) return;
        if (editorDraftRoute && req.method==='PATCH') {
          const body=await readBody(req);
          if (!/^[0-9a-f]{64}$/.test(String(body.baseHash||''))) return json(res,400,{ok:false,error:'Abra o editor novamente para obter a revisão atual.'});
          // A proteção contra edição concorrente também se aplica AO SALVAR,
          // não apenas ao publicar. Assim ninguém acumula um rascunho obsoleto.
          if (body.baseHash !== currentHash) return json(res,409,{ok:false,error:'As configurações mudaram desde que você abriu o editor. Recarregue o módulo para evitar sobrescrever alterações.'});
          try {
            const result=systemEditorDb.saveDraft(guild.id,moduleKey,session.userId,body.appearance,body.baseHash);
            return json(res,200,{ok:true,draft:result});
          } catch(error) {return json(res,400,{ok:false,error:error.message});}
        }
        if (editorPublishRoute && req.method==='POST') {
          const draft=systemEditorDb.draft(guild.id,moduleKey,session.userId);
          if (!draft) return json(res,400,{ok:false,error:'Salve um rascunho antes de publicar.'});
          if (draft.baseHash !== currentHash) return json(res,409,{ok:false,error:'O sistema foi alterado em outra tela. Reabra o editor antes de publicar.'});
          const clean=validateEditorAppearance(draft.appearance);
          snapshotBefore(guild.id,session.userId,'system-editor.publish',`Antes de publicar visual de ${moduleKey}`);
          updateGuildConfig(guild.id,{moduleAppearance:{[moduleKey]:clean}});
          const revision=systemEditorDb.recordPublish(guild.id,moduleKey,session.userId,existingAppearance,clean);
          webDb.addGuildAudit({guildId:guild.id,actorId:session.userId,action:'system-editor.publish',details:{moduleKey,revision}});
          return json(res,200,{ok:true,revision,appearance:clean,hash:editorAppearanceHash(clean),guild:await guildPayload(guild)});
        }
        if (editorRestoreRoute && req.method==='POST') {
          const body=await readBody(req);
          if (body.expectedHash !== currentHash) return json(res,409,{ok:false,error:'O visual mudou desde sua última leitura. Atualize o histórico.'});
          if (!Number.isSafeInteger(body.version)||body.version<0) return json(res,400,{ok:false,error:'Versão inválida.'});
          const earlier=systemEditorDb.version(guild.id,moduleKey,body.version);
          if (!earlier) return json(res,404,{ok:false,error:'Versão não encontrada.'});
          const clean=validateEditorAppearance(earlier);
          snapshotBefore(guild.id,session.userId,'system-editor.restore',`Antes de restaurar visual de ${moduleKey}`);
          updateGuildConfig(guild.id,{moduleAppearance:{[moduleKey]:clean}});
          const revision=systemEditorDb.recordPublish(guild.id,moduleKey,session.userId,existingAppearance,clean,'restore');
          webDb.addGuildAudit({guildId:guild.id,actorId:session.userId,action:'system-editor.restore',details:{moduleKey,sourceVersion:body.version,revision}});
          return json(res,200,{ok:true,revision,hash:editorAppearanceHash(clean),guild:await guildPayload(guild)});
        }
      }

      const modulePatch = routeMatch(pathname, '/api/guild/:guildId/module/:moduleKey');
      if (req.method === 'PATCH' && modulePatch) {
        const auth = requireGuildAccess(req, res, client, modulePatch.guildId, 'modules');
        if (!auth) return;
        const { session, guild } = auth;
        if (!MODULE_KEYS.includes(modulePatch.moduleKey)) return json(res, 400, { ok: false, error: 'Módulo inválido.' });
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        // Evita desativação acidental quando o cliente omite o campo ou envia "false" em texto.
        if (typeof body.enabled !== 'boolean') return json(res, 400, { ok: false, error: 'Envie enabled como true ou false (booleano).' });
        const enabled = body.enabled;
        const before = getGuildConfig(guild.id);
        const wasEnabled = before.modules?.[modulePatch.moduleKey] === true && before.moduleOptIn?.[modulePatch.moduleKey] === true;

        // O instalador exige Gerenciar Canais e Gerenciar Cargos. Verificar antes de
        // alterar o banco evita registrar como ativo um módulo que não pode ser instalado.
        if (enabled && !wasEnabled && modulePatch.moduleKey !== 'security') {
          const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
          if (!me?.permissions?.has(PermissionFlagsBits.ManageChannels) ||
              !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
            return json(res, 409, { ok: false, code: 'NEXORA_INSTALL_PERMISSIONS',
              error: 'Antes de ativar, conceda ao Nexora Gerenciar Canais e Gerenciar Cargos no Discord. Nada foi alterado.' });
          }
        }

        snapshotBefore(guild.id, session.userId, 'module.update', `Antes de ${enabled ? 'ativar' : 'desativar'} ${MODULE_LABELS[modulePatch.moduleKey] || modulePatch.moduleKey}`);
        updateGuildConfig(guild.id, {
          modules: { [modulePatch.moduleKey]: enabled },
          moduleOptIn: { [modulePatch.moduleKey]: enabled }
        });

        let installResult = null;
        let uninstallResult = null;
        try {
          if (enabled && modulePatch.moduleKey !== 'security') {
            installResult = await installModule(guild, modulePatch.moduleKey, { actorId: session.userId });
            // O instalador acumula erros em `errors` sem necessariamente lançar exceção.
            // Não anunciar sucesso nem manter o módulo ativo se sua estrutura ficou incompleta.
            if (installResult.errors?.length || installResult.status?.healthy === false) {
              const details = (installResult.errors || []).slice(0, 4).join('; ');
              const failure = new Error(details || 'Canais ou cargos obrigatórios ausentes após instalar.');
              failure.code = 'NEXORA_MODULE_INSTALL_INCOMPLETE';
              throw failure;
            }
            const created = installResult.roles.created.length + installResult.channels.created.length;
            if (created > 0) {
              supportDb.addUndoAction({
                guildId: guild.id,
                operationId: installResult.operationId,
                actorId: session.userId,
                actionType: 'module.enable',
                label: `Módulo ${MODULE_LABELS[modulePatch.moduleKey] || modulePatch.moduleKey} ativado pelo site`,
                payload: { moduleKey: modulePatch.moduleKey }
              });
            }
          } else if (!enabled && wasEnabled) {
            uninstallResult = await uninstallModuleResources(guild, modulePatch.moduleKey, { actorId: session.userId });
          }
        } catch (error) {
          // Não deixar o status de ativação mudar quando o instalador falha.
          // Recursos já criados podem requerer revisão, por isso o aviso é explícito.
          updateGuildConfig(guild.id, {
            modules: { [modulePatch.moduleKey]: before.modules?.[modulePatch.moduleKey] === true },
            moduleOptIn: { [modulePatch.moduleKey]: before.moduleOptIn?.[modulePatch.moduleKey] === true }
          });
          logError('web.module.update', error, { guildId: guild.id, moduleKey: modulePatch.moduleKey });
          return json(res, 502, { ok: false, code: 'NEXORA_MODULE_OPERATION_FAILED',
            error: 'Não foi possível concluir a operação. O estado anterior foi restaurado. Confira permissões e diagnóstico; recursos parcialmente criados devem ser revisados.' });
        }

        const installationWarnings = (installResult?.errors || []).slice(0, 10);
        const cleanupWarnings = uninstallResult ? [...uninstallResult.skipped, ...uninstallResult.errors].slice(0, 10) : [];
        let commandSyncWarning = null;
        try {
          await syncGuildCommands(guild, client.commands);
        } catch (error) {
          commandSyncWarning = 'O estado foi salvo, mas a sincronização dos comandos no Discord falhou. Verifique as permissões do aplicativo e tente sincronizar novamente.';
          logError('web.module.command-sync', error, { guildId: guild.id, moduleKey: modulePatch.moduleKey });
        }
        if (modulePatch.moduleKey === 'organizations' && enabled) {
          const panel = organizationDb.getDiscordPanel(guild.id);
          if (panel.enabled && panel.autoSync) organizationDiscord.scheduleGuildRefresh(guild, { actorId: session.userId, delay: 150 });
        }
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'module.update', details: {
          moduleKey: modulePatch.moduleKey, enabled,
          installationWarnings: installationWarnings.length,
          cleanupWarnings: cleanupWarnings.length,
          commandSyncFailed: Boolean(commandSyncWarning)
        }});
        return json(res, 200, {
          ok: true,
          module: modulePatch.moduleKey,
          enabled,
          createdResources: installResult ? installResult.roles.created.length + installResult.channels.created.length : 0,
          removedResources: uninstallResult ? uninstallResult.deleted.length + uninstallResult.missing.length : 0,
          preservedResources: uninstallResult ? uninstallResult.preserved.length : 0,
          installationWarnings,
          cleanupWarnings,
          commandSyncWarning,
          installHealthy: installResult?.status?.healthy ?? null,
          guild: await guildPayload(guild)
        });
      }

      const channelsPatch = routeMatch(pathname, '/api/guild/:guildId/channels');
      if (req.method === 'PATCH' && channelsPatch) {
        const auth = requireGuildAccess(req, res, client, channelsPatch.guildId, 'channels');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const cfg = getGuildConfig(guild.id);
        const defs = channelDefinitionMap(cfg);
        const input = body?.mappings && typeof body.mappings === 'object' ? body.mappings : {};
        const patch = {};
        const changed = [];
        for (const [key, rawId] of Object.entries(input)) {
          if (!defs.has(key)) continue;
          const id = cleanText(rawId, 32);
          if (!id) {
            patch[key] = '';
            if (key === 'nexora_logs') Object.assign(patch, unifiedLogPatch(''));
            changed.push(key);
            continue;
          }
          const channel = guild.channels.cache.get(id);
          const rawDef = rawDefinitionByKey(key);
          if (!channel || !isChannelCompatible(channel, rawDef)) {
            return json(res, 400, { ok: false, error: `Canal incompatível para ${defs.get(key).label}.` });
          }
          patch[key] = id;
          if (key === 'nexora_logs') Object.assign(patch, unifiedLogPatch(id));
          changed.push(key);
        }
        snapshotBefore(guild.id, session.userId, 'channels.update', 'Antes de alterar canais');
        updateGuildConfig(guild.id, { channels: patch });
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'channels.update', details: { changed } });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }

      const channelsDetect = routeMatch(pathname, '/api/guild/:guildId/channels/autodetect');
      if (req.method === 'POST' && channelsDetect) {
        const auth = requireGuildAccess(req, res, client, channelsDetect.guildId, 'channels');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const cfg = getGuildConfig(guild.id);
        const patch = {};
        const detected = [];
        const definitions = [...CATEGORY_DEFINITIONS, ...CHANNEL_DEFINITIONS].filter(def => !CENTRAL_LOG_KEYS.has(def.key) || def.key === 'nexora_logs');
        for (const def of definitions) {
          const parentId = def.parent ? (patch[def.parent] || cfg.channels?.[def.parent] || null) : null;
          const found = findEquivalentChannel(guild, def, { parentId, allowAnyParent: true });
          if (!found) continue;
          patch[def.key] = found.id;
          if (def.key === 'nexora_logs') Object.assign(patch, unifiedLogPatch(found.id));
          detected.push({ key: def.key, channelId: found.id, channelName: found.name });
        }
        if (Object.keys(patch).length) {
          snapshotBefore(guild.id, session.userId, 'channels.autodetect', 'Antes da detecção automática de canais');
          updateGuildConfig(guild.id, { channels: patch });
        }
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'channels.autodetect', details: { count: detected.length } });
        return json(res, 200, { ok: true, detected, guild: await guildPayload(guild) });
      }

      const channelCreate = routeMatch(pathname, '/api/guild/:guildId/channels/:channelKey/create');
      if (req.method === 'POST' && channelCreate) {
        const auth = requireGuildAccess(req, res, client, channelCreate.guildId, 'channels');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const cfg = getGuildConfig(guild.id);
        const defs = channelDefinitionMap(cfg);
        if (!defs.has(channelCreate.channelKey)) return json(res, 404, { ok: false, error: 'Recurso de canal desconhecido.' });
        snapshotBefore(guild.id, session.userId, 'channels.ensure', `Antes de garantir o canal ${channelCreate.channelKey}`);
        const result = await installChannelResource(guild, channelCreate.channelKey, { actorId: session.userId });
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'channels.ensure', details: { key: channelCreate.channelKey, created: result.created } });
        return json(res, 200, { ok: true, result, guild: await guildPayload(guild) });
      }


      const rolesPatch = routeMatch(pathname, '/api/guild/:guildId/roles');
      if (req.method === 'PATCH' && rolesPatch) {
        const auth = requireGuildAccess(req, res, client, rolesPatch.guildId, 'channels');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const cfg = getGuildConfig(guild.id);
        const defs = roleDefinitionMap(cfg);
        const input = body?.mappings && typeof body.mappings === 'object' ? body.mappings : {};
        const rolePatch = {};
        const changed = [];
        const schoolSettingsPatch = { yearRoles: {} };

        for (const [key, rawId] of Object.entries(input)) {
          const id = cleanText(rawId, 32);

          if (String(key).startsWith('school_class:')) {
            const classId = String(key).slice('school_class:'.length);
            const schoolClass = schoolDb.getClass(guild.id, classId);
            if (!schoolClass) continue;
            if (id) {
              const role = guild.roles.cache.get(id) || await guild.roles.fetch(id).catch(() => null);
              if (!role || role.managed || role.id === guild.roles.everyone.id) return json(res, 400, { ok: false, error: `Cargo inválido para ${schoolClass.name}.` });
              if (!role.editable) return json(res, 400, { ok: false, error: `O cargo escolhido para ${schoolClass.name} está acima do Nexora. Mova o cargo do bot para cima.` });
            }
            schoolDb.updateClass(guild.id, classId, { roleId: id });
            changed.push(key);
            continue;
          }

          if (!defs.has(key)) continue;
          if (id) {
            const role = guild.roles.cache.get(id) || await guild.roles.fetch(id).catch(() => null);
            if (!role || role.managed || role.id === guild.roles.everyone.id) return json(res, 400, { ok: false, error: `Cargo inválido para ${defs.get(key).label}.` });
            if (defs.get(key).requiresEditable && !role.editable) {
              return json(res, 400, { ok: false, error: `O cargo de ${defs.get(key).label} precisa ficar abaixo do cargo do Nexora.` });
            }
          }
          rolePatch[key] = id;
          const yearMatch = /^year_([123])$/.exec(key);
          if (yearMatch) schoolSettingsPatch.yearRoles[Number(yearMatch[1])] = id;
          changed.push(key);
        }

        snapshotBefore(guild.id, session.userId, 'roles.update', 'Antes de alterar vínculos de cargos');
        if (Object.keys(rolePatch).length) {
          const parallelPatch = { roles: rolePatch };
          if (Object.prototype.hasOwnProperty.call(rolePatch, 'member')) {
            parallelPatch.autoRole = { enabled: cfg.autoRole?.enabled !== false, roleId: rolePatch.member || '' };
          }
          if (Object.prototype.hasOwnProperty.call(rolePatch, 'vip')) {
            parallelPatch.vip = { ...(cfg.vip || {}), roleId: rolePatch.vip || '' };
          }
          updateGuildConfig(guild.id, parallelPatch);
        }
        if (Object.keys(schoolSettingsPatch.yearRoles).length) {
          schoolDb.setSettings(guild.id, schoolSettingsPatch, session.userId, schoolService.settings(guild.id).yearRoles);
        }
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'roles.update', details: { changed } });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }

      const rolesDetect = routeMatch(pathname, '/api/guild/:guildId/roles/autodetect');
      if (req.method === 'POST' && rolesDetect) {
        const auth = requireGuildAccess(req, res, client, rolesDetect.guildId, 'channels');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const cfg = getGuildConfig(guild.id);
        const rolePatch = {};
        const detected = [];
        const schoolYearRoles = {};

        for (const def of webRoleDefinitions(cfg)) {
          const rawDef = rawRoleDefinitionByKey(def.key);
          const found = rawDef ? findEquivalentRole(guild, rawDef) : null;
          if (!found) continue;
          rolePatch[def.key] = found.id;
          const yearMatch = /^year_([123])$/.exec(def.key);
          if (yearMatch) schoolYearRoles[Number(yearMatch[1])] = found.id;
          detected.push({ key: def.key, roleId: found.id, roleName: found.name });
        }

        schoolService.ensureDefaults(guild);
        for (const schoolClass of schoolDb.listClasses(guild.id, { activeOnly: true })) {
          const found = findEquivalentRole(guild, { name: `🏫 ${schoolClass.name}`, aliases: [schoolClass.name] });
          if (!found || !found.editable) continue;
          schoolDb.updateClass(guild.id, schoolClass.id, { roleId: found.id });
          detected.push({ key: `school_class:${schoolClass.id}`, roleId: found.id, roleName: found.name });
        }

        if (Object.keys(rolePatch).length) {
          snapshotBefore(guild.id, session.userId, 'roles.autodetect', 'Antes da detecção automática de cargos');
          const parallelPatch = { roles: rolePatch };
          if (rolePatch.member) parallelPatch.autoRole = { enabled: cfg.autoRole?.enabled !== false, roleId: rolePatch.member };
          if (rolePatch.vip) parallelPatch.vip = { ...(cfg.vip || {}), roleId: rolePatch.vip };
          updateGuildConfig(guild.id, parallelPatch);
        }
        if (Object.keys(schoolYearRoles).length) {
          schoolDb.setSettings(guild.id, { yearRoles: schoolYearRoles }, session.userId, schoolService.settings(guild.id).yearRoles);
        }
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'roles.autodetect', details: { count: detected.length } });
        return json(res, 200, { ok: true, detected, guild: await guildPayload(guild) });
      }

      const roleCreate = routeMatch(pathname, '/api/guild/:guildId/roles/:roleKey/create');
      if (req.method === 'POST' && roleCreate) {
        const auth = requireGuildAccess(req, res, client, roleCreate.guildId, 'channels');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const key = String(roleCreate.roleKey || '');

        if (key.startsWith('school_class:')) {
          const classId = key.slice('school_class:'.length);
          const schoolClass = schoolDb.getClass(guild.id, classId);
          if (!schoolClass) return json(res, 404, { ok: false, error: 'Turma não encontrada.' });
          const current = schoolClass.roleId ? guild.roles.cache.get(String(schoolClass.roleId)) : null;
          if (current) return json(res, 200, { ok: true, result: { created: false, roleId: current.id, roleName: current.name }, guild: await guildPayload(guild) });
          const me = guild.members.me || await guild.members.fetchMe();
          if (!me?.permissions?.has?.(PermissionFlagsBits.ManageRoles)) return json(res, 400, { ok: false, error: 'O Nexora precisa de Gerenciar Cargos.' });
          const role = await guild.roles.create({ name: `🏫 ${schoolClass.name}`.slice(0, 100), reason: `Nexora • cargo da turma • ${session.userId}` });
          schoolDb.updateClass(guild.id, classId, { roleId: role.id });
          webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'roles.ensure.class', details: { classId, roleId: role.id } });
          return json(res, 200, { ok: true, result: { created: true, roleId: role.id, roleName: role.name }, guild: await guildPayload(guild) });
        }

        if (!roleDefinitionMap(getGuildConfig(guild.id)).has(key)) return json(res, 404, { ok: false, error: 'Recurso de cargo desconhecido.' });
        snapshotBefore(guild.id, session.userId, 'roles.ensure', `Antes de garantir o cargo ${key}`);
        const result = await installRoleResource(guild, key, { actorId: session.userId });
        const yearMatch = /^year_([123])$/.exec(key);
        if (yearMatch) {
          schoolDb.setSettings(guild.id, { yearRoles: { [Number(yearMatch[1])]: result.roleId } }, session.userId, schoolService.settings(guild.id).yearRoles);
        }
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'roles.ensure', details: { key, created: result.created } });
        return json(res, 200, { ok: true, result, guild: await guildPayload(guild) });
      }

      const autorolePatch = routeMatch(pathname, '/api/guild/:guildId/autorole');
      if (req.method === 'PATCH' && autorolePatch) {
        const auth = requireGuildAccess(req, res, client, autorolePatch.guildId, 'autorole');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const enabled = Boolean(body.enabled);
        const roleId = String(body.roleId || '').trim();

        if (enabled) {
          const role = guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId).catch(() => null);
          if (!role || role.managed || role.id === guild.roles.everyone.id) return json(res, 400, { ok: false, error: 'Escolha um cargo válido.' });
          const me = guild.members.me || await guild.members.fetchMe();
          if (role.position >= me.roles.highest.position) return json(res, 400, { ok: false, error: 'O cargo do Nexora precisa ficar acima do cargo automático.' });
        }

        snapshotBefore(guild.id, session.userId, 'autorole.update', 'Antes de alterar Autorole');
        updateGuildConfig(guild.id, { autoRole: { enabled, roleId: enabled ? roleId : '' } });
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'autorole.update', details: { enabled, roleId: enabled ? roleId : null } });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }


      const dashboardThemePatch = routeMatch(pathname, '/api/guild/:guildId/dashboard-theme');
      if (req.method === 'PATCH' && dashboardThemePatch) {
        const auth = requireGuildAccess(req, res, client, dashboardThemePatch.guildId, 'customization');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const dashboardTheme = body.dashboardTheme && typeof body.dashboardTheme === 'object' ? body.dashboardTheme : {};
        const clampInt = (value, min, max, fallback) => {
          const number = Number(value);
          return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : fallback;
        };
        const allowedPresets = new Set(['midnight','purple','oled','cyber','crimson','sakura','ice','matrix','custom']);
        const allowedDensity = new Set(['compact','normal','comfortable']);
        const preset = cleanText(dashboardTheme.preset, 24).toLowerCase();
        const density = cleanText(dashboardTheme.density, 24).toLowerCase();
        const safeTheme = {
          preset: allowedPresets.has(preset) ? preset : 'custom',
          primary: normalizeHex(dashboardTheme.primary, '#5865F2'),
          accent: normalizeHex(dashboardTheme.accent, '#8C84FF'),
          background: normalizeHex(dashboardTheme.background, '#080B12'),
          backgroundSecondary: normalizeHex(dashboardTheme.backgroundSecondary, '#0C111A'),
          sidebar: normalizeHex(dashboardTheme.sidebar, '#0A0F17'),
          surface: normalizeHex(dashboardTheme.surface, '#101722'),
          surfaceAlt: normalizeHex(dashboardTheme.surfaceAlt, '#131B29'),
          border: normalizeHex(dashboardTheme.border, '#242D3C'),
          text: normalizeHex(dashboardTheme.text, '#F6F7FB'),
          muted: normalizeHex(dashboardTheme.muted, '#97A0B2'),
          radius: clampInt(dashboardTheme.radius, 0, 32, 14),
          blur: clampInt(dashboardTheme.blur, 0, 36, 16),
          surfaceOpacity: clampInt(dashboardTheme.surfaceOpacity, 45, 100, 94),
          glow: clampInt(dashboardTheme.glow, 0, 40, 18),
          density: allowedDensity.has(density) ? density : 'normal',
          animations: dashboardTheme.animations !== false,
          grid: dashboardTheme.grid !== false,
          backgroundImageUrl: cleanOptionalUrl(dashboardTheme.backgroundImageUrl),
          backgroundImageOpacity: clampInt(dashboardTheme.backgroundImageOpacity, 0, 60, 12),
          backgroundImageBlur: clampInt(dashboardTheme.backgroundImageBlur, 0, 24, 0)
        };
        const patch = { dashboardTheme: safeTheme };
        if (body.applyToDiscord === true) {
          patch.theme = {
            primary: safeTheme.primary,
            secondary: safeTheme.surface
          };
        }
        snapshotBefore(guild.id, session.userId, 'dashboard-theme.update', 'Antes de alterar tema da Dashboard');
        updateGuildConfig(guild.id, patch);
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'dashboard-theme.update', details: { preset: safeTheme.preset, applyToDiscord: body.applyToDiscord === true } });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }

      const customizationPatch = routeMatch(pathname, '/api/guild/:guildId/customization');
      if (req.method === 'PATCH' && customizationPatch) {
        const auth = requireGuildAccess(req, res, client, customizationPatch.guildId, 'customization');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const identity = body.identity || {};
        const theme = body.theme || {};
        const dashboardTheme = body.dashboardTheme || null;
        const labels = body.labels || {};
        const patch = {
          identity: {
            botNickname: cleanText(identity.botNickname, 32),
            brandName: cleanText(identity.brandName, 80) || 'Sua comunidade',
            schoolName: cleanText(identity.schoolName, 80) || 'Seu universo',
            footer: cleanText(identity.footer, 120) || 'Powered by Nexora',
            avatarUrl: cleanOptionalUrl(identity.avatarUrl),
            bannerUrl: cleanOptionalUrl(identity.bannerUrl),
            bio: cleanText(identity.bio, 190)
          },
          theme: {
            primary: normalizeHex(theme.primary, '#5865F2'),
            secondary: normalizeHex(theme.secondary, '#111827'),
            success: normalizeHex(theme.success, '#57F287'),
            warning: normalizeHex(theme.warning, '#FEE75C'),
            error: normalizeHex(theme.error, '#ED4245'),
            logoUrl: cleanOptionalUrl(theme.logoUrl),
            bannerUrl: cleanOptionalUrl(theme.bannerUrl),
            thumbnailUrl: cleanOptionalUrl(theme.thumbnailUrl)
          },
          labels: {
            social: cleanText(labels.social, 32) || 'Nexora Instagram',
            microblog: cleanText(labels.microblog, 32) || 'Nexora Twitter',
            match: cleanText(labels.match, 32) || 'Nexora Match',
            missions: cleanText(labels.missions, 32) || 'Missões',
            academicPoints: cleanText(labels.academicPoints, 40) || 'Pontos de Aluno',
            delinquentPoints: cleanText(labels.delinquentPoints, 40) || 'Pontos de Delinquente',
            currency: cleanText(labels.currency, 8) || '¥',
            territories: cleanText(labels.territories, 32) || 'Territórios',
            gangs: cleanText(labels.gangs, 32) || 'Gangues',
            clubs: cleanText(labels.clubs, 32) || 'Clubes',
            classes: cleanText(labels.classes, 32) || 'Turmas',
            reputation: cleanText(labels.reputation, 32) || 'Reputação',
            events: cleanText(labels.events, 32) || 'Eventos'
          }
        };
        if (dashboardTheme && typeof dashboardTheme === 'object') {
          const clampInt = (value, min, max, fallback) => {
            const number = Number(value);
            return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : fallback;
          };
          const allowedPresets = new Set(['midnight','purple','oled','cyber','crimson','sakura','ice','matrix','custom']);
          const allowedDensity = new Set(['compact','normal','comfortable']);
          const preset = cleanText(dashboardTheme.preset, 24).toLowerCase();
          const density = cleanText(dashboardTheme.density, 24).toLowerCase();
          patch.dashboardTheme = {
            preset: allowedPresets.has(preset) ? preset : 'custom',
            primary: normalizeHex(dashboardTheme.primary, '#5865F2'),
            accent: normalizeHex(dashboardTheme.accent, '#8C84FF'),
            background: normalizeHex(dashboardTheme.background, '#080B12'),
            backgroundSecondary: normalizeHex(dashboardTheme.backgroundSecondary, '#0C111A'),
            sidebar: normalizeHex(dashboardTheme.sidebar, '#0A0F17'),
            surface: normalizeHex(dashboardTheme.surface, '#101722'),
            surfaceAlt: normalizeHex(dashboardTheme.surfaceAlt, '#131B29'),
            border: normalizeHex(dashboardTheme.border, '#242D3C'),
            text: normalizeHex(dashboardTheme.text, '#F6F7FB'),
            muted: normalizeHex(dashboardTheme.muted, '#97A0B2'),
            radius: clampInt(dashboardTheme.radius, 0, 32, 14),
            blur: clampInt(dashboardTheme.blur, 0, 36, 16),
            surfaceOpacity: clampInt(dashboardTheme.surfaceOpacity, 45, 100, 94),
            glow: clampInt(dashboardTheme.glow, 0, 40, 18),
            density: allowedDensity.has(density) ? density : 'normal',
            animations: dashboardTheme.animations !== false,
            grid: dashboardTheme.grid !== false,
            backgroundImageUrl: cleanOptionalUrl(dashboardTheme.backgroundImageUrl),
            backgroundImageOpacity: clampInt(dashboardTheme.backgroundImageOpacity, 0, 60, 12),
            backgroundImageBlur: clampInt(dashboardTheme.backgroundImageBlur, 0, 24, 0)
          };
        }
        snapshotBefore(guild.id, session.userId, 'customization.update', 'Antes de alterar personalização');
        updateGuildConfig(guild.id, patch);
        let profile = null;
        if (body.applyProfile === true) {
          profile = await applyGuildBotProfile(guild).catch(error => ({ warnings: [error.message] }));
        }
        // Alterações visuais/labels não mexem nos slash commands.
        // Sincronizar aqui causava dois guild.commands.set() seguidos quando a
        // tela Identidade & Comandos salvava aparência + nomes, gerando rate
        // limit e deixando o botão preso em ‘Sincronizando...’. O sync de
        // comandos agora acontece exclusivamente na rota /commands abaixo.
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'customization.update', details: { applyProfile: body.applyProfile === true } });
        return json(res, 200, { ok: true, profile, guild: await guildPayload(guild) });
      }


      const moduleAppearancePatch = routeMatch(pathname, '/api/guild/:guildId/module-appearance/:moduleKey');
      if (req.method === 'PATCH' && moduleAppearancePatch) {
        const moduleKey = String(moduleAppearancePatch.moduleKey || '').trim().toLowerCase();
        const allowedKeys = new Set([...MODULE_KEYS, 'welcome', 'messages']);
        if (!allowedKeys.has(moduleKey)) return json(res, 400, { ok: false, error: 'Sistema visual inválido.' });
        const permission = moduleKey === 'tickets' ? 'tickets'
          : moduleKey === 'welcome' ? 'welcome'
            : moduleKey === 'messages' ? 'messages'
              : 'customization';
        const auth = requireGuildAccess(req, res, client, moduleAppearancePatch.guildId, permission);
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const normalizeColor = (value, fallback = '') => {
          const text = cleanText(value, 16);
          if (!text) return fallback;
          try { return normalizeHex(text); } catch { throw new Error('Cor inválida. Use HEX no formato #5865F2.'); }
        };
        let bannerUrl = '';
        let thumbnailUrl = '';
        try {
          bannerUrl = cleanOptionalUrl(body.bannerUrl);
          thumbnailUrl = cleanOptionalUrl(body.thumbnailUrl);
        } catch (error) {
          return json(res, 400, { ok: false, error: error.message });
        }
        const reset = body.reset === true;
        const appearance = reset ? {
          useGlobalTheme: true, color: '', successColor: '', warningColor: '', errorColor: '',
          bannerUrl: '', thumbnailUrl: '', footer: '', authorName: '', emoji: '', showTimestamp: true
        } : {
          useGlobalTheme: body.useGlobalTheme !== false,
          color: normalizeColor(body.color),
          successColor: normalizeColor(body.successColor),
          warningColor: normalizeColor(body.warningColor),
          errorColor: normalizeColor(body.errorColor),
          bannerUrl,
          thumbnailUrl,
          footer: cleanText(body.footer, 300),
          authorName: cleanText(body.authorName, 120),
          emoji: cleanText(body.emoji, 20),
          showTimestamp: body.showTimestamp !== false
        };
        snapshotBefore(guild.id, session.userId, 'appearance.update', `Antes de alterar aparência de ${moduleKey}`);
        updateGuildConfig(guild.id, { moduleAppearance: { [moduleKey]: appearance } });
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'appearance.update', details: { moduleKey, reset } });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }

      const commandsPatch = routeMatch(pathname, '/api/guild/:guildId/commands');
      if (req.method === 'PATCH' && commandsPatch) {
        const auth = requireGuildAccess(req, res, client, commandsPatch.guildId, 'customization');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const cfg = getGuildConfig(guild.id);
        const visibleBases = [...(client.commands || new Map()).entries()]
          .filter(([base, command]) => command?.data?.toJSON && isSlashVisible(base))
          .map(([base]) => String(base).toLowerCase());

        const requested = body?.preset === 'nexora' ? {} : (body?.commandNames || {});
        const overrides = {};
        const used = new Map();

        for (const base of visibleBases) {
          const defaultName = getNexoraDefaultCommandName(base);
          const currentName = getConfiguredCommandName(guild.id, base);
          const hasRequested = Object.prototype.hasOwnProperty.call(requested, base);
          const normalized = toCommandName(hasRequested ? requested[base] : currentName, defaultName);

          if (!normalized) return json(res, 400, { ok: false, error: `Nome inválido para /${base}.` });
          if (used.has(normalized)) {
            return json(res, 400, { ok: false, error: `O nome /${normalized} está repetido em ${used.get(normalized)} e ${base}.` });
          }
          used.set(normalized, base);
          if (normalized !== defaultName) overrides[base] = normalized;
        }

        snapshotBefore(guild.id, session.userId, 'commands.update', 'Antes de alterar nomes dos comandos');
        const previousCommandNames = { ...(cfg.commandNames || {}) };
        cfg.commandNames = overrides;
        saveGuildConfig(guild.id, cfg);

        // Sincroniza e CONFERE o estado real dos comandos da guild no Discord.
        // Se a API do Discord falhar, desfazemos a alteração no banco para o
        // site nunca ficar mostrando um nome que não existe no Discord.
        let registeredCommands;
        try {
          registeredCommands = await renameGuildCommands(guild, client.commands, { previousCommandNames });
        } catch (error) {
          cfg.commandNames = previousCommandNames;
          saveGuildConfig(guild.id, cfg);
          console.error(`[COMMAND SYNC] Guild ${guild.id}:`, error);
          return json(res, 502, {
            ok: false,
            error: `Não foi possível publicar os nomes no Discord: ${error.message}. A alteração foi desfeita no painel.`,
            sync: { verified: false, method: 'guild-rest-incremental' }
          });
        }
        const registeredNames = registeredCommands.map(command => String(command?.name || '').toLowerCase()).filter(Boolean).sort();
        const syncMeta = registeredCommands?._syncMeta || { mode: 'incremental', created: 0, edited: 0, renamed: 0, deleted: 0, unchanged: 0 };
        const expectedNames = visibleBases.map(base => getConfiguredCommandName(guild.id, base)).sort();
        const registeredSet = new Set(registeredNames);
        const expectedSet = new Set(expectedNames);
        const missing = expectedNames.filter(name => !registeredSet.has(name));
        const stale = registeredNames.filter(name => !expectedSet.has(name));

        if (missing.length || stale.length || registeredNames.length !== expectedNames.length) {
          cfg.commandNames = previousCommandNames;
          saveGuildConfig(guild.id, cfg);
          return json(res, 502, {
            ok: false,
            error: 'O Discord não confirmou os novos nomes dos comandos. A alteração foi desfeita no painel.',
            sync: { verified: false, registered: registeredNames.length, expected: expectedNames.length, missing, stale }
          });
        }

        // A Dashboard renomeia apenas a guild atual. Como AUTO_SYNC_COMMANDS
        // pode ficar desligado, limpamos também aliases globais antigos com um
        // único bulk overwrite vazio. Isso não cria comandos e não consome a
        // cota diária de 200 creates. Falha nessa limpeza não desfaz o rename
        // da guild; apenas vira aviso para o painel.
        let globalCommandsCleared = 0;
        let globalCleanupWarning = null;
        const clearGlobals = String(process.env.CLEAR_GLOBAL_COMMANDS_ON_GUILD_SYNC || 'true')
          .trim().toLowerCase() !== 'false';
        if (clearGlobals) {
          try {
            globalCommandsCleared = await clearGlobalApplicationCommands(guild, { timeoutMs: 8000 });
          } catch (error) {
            globalCleanupWarning = String(error?.message || error);
            console.warn(`[COMMAND SYNC] Global cleanup ${guild.id}:`, globalCleanupWarning);
          }
        }

        webDb.addGuildAudit({
          guildId: guild.id,
          actorId: session.userId,
          action: 'commands.update',
          details: {
            preset: body?.preset === 'nexora' ? 'nexora' : 'custom',
            customized: Object.keys(overrides).length,
            registered: registeredNames.length,
            globalCommandsCleared,
            syncMode: syncMeta.mode,
            globalCleanupWarning,
            created: Number(syncMeta.created || 0),
            edited: Number(syncMeta.edited || 0),
            renamed: Number(syncMeta.renamed || 0),
            deleted: Number(syncMeta.deleted || 0)
          }
        });
        return json(res, 200, {
          ok: true,
          sync: {
            verified: true,
            method: syncMeta.mode === 'rename-only' ? 'guild-rest-rename-only' : (syncMeta.mode === 'bootstrap' ? 'guild-rest-bootstrap' : 'guild-rest-incremental'),
            registered: registeredNames.length,
            expected: expectedNames.length,
            globalCommandsCleared,
            globalCleanupWarning,
            stats: {
              created: Number(syncMeta.created || 0),
              edited: Number(syncMeta.edited || 0),
              renamed: Number(syncMeta.renamed || 0),
              deleted: Number(syncMeta.deleted || 0),
              unchanged: Number(syncMeta.unchanged || 0),
              temporaryRenames: Number(syncMeta.temporaryRenames || 0)
            },
            registeredNames
          },
          guild: await guildPayload(guild)
        });
      }

      const welcomePatch = routeMatch(pathname, '/api/guild/:guildId/welcome');
      if (req.method === 'PATCH' && welcomePatch) {
        const auth = requireGuildAccess(req, res, client, welcomePatch.guildId, 'welcome');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const textIds = new Set(messageChannelPayload(guild).map(c => c.id));
        const welcomeChannelId = cleanText(body.welcomeChannelId, 32);
        const leaveChannelId = cleanText(body.leaveChannelId, 32);
        if (welcomeChannelId && !textIds.has(welcomeChannelId)) return json(res, 400, { ok: false, error: 'Canal de boas-vindas inválido.' });
        if (leaveChannelId && !textIds.has(leaveChannelId)) return json(res, 400, { ok: false, error: 'Canal de saída inválido.' });
        let welcomeBannerUrl = '';
        let leaveBannerUrl = '';
        let welcomeThumbnailUrl = '';
        let leaveThumbnailUrl = '';
        try {
          // bannerUrl é aceito apenas para compatibilidade com versões anteriores do site.
          const legacyBannerUrl = cleanOptionalUrl(body.bannerUrl);
          welcomeBannerUrl = cleanOptionalUrl(body.welcomeBannerUrl) || legacyBannerUrl;
          leaveBannerUrl = cleanOptionalUrl(body.leaveBannerUrl) || legacyBannerUrl;
          welcomeThumbnailUrl = cleanOptionalUrl(body.welcomeThumbnailUrl);
          leaveThumbnailUrl = cleanOptionalUrl(body.leaveThumbnailUrl);
        } catch (error) {
          return json(res, 400, { ok: false, error: error.message });
        }
        let welcomeColor = '#5865F2';
        let leaveColor = '#ED4245';
        try {
          welcomeColor = normalizeHex(cleanText(body.welcomeColor, 16) || '#5865F2');
          leaveColor = normalizeHex(cleanText(body.leaveColor, 16) || '#ED4245');
        } catch {
          return json(res, 400, { ok: false, error: 'Cor inválida. Use HEX no formato #5865F2.' });
        }
        const welcomeModuleEnabled = Boolean(body.welcomeEnabled) || Boolean(body.leaveEnabled);
        snapshotBefore(guild.id, session.userId, 'welcome.update', 'Antes de alterar Entrada & Saída');
        updateGuildConfig(guild.id, {
          modules: { welcome: welcomeModuleEnabled },
          moduleOptIn: { welcome: welcomeModuleEnabled },
          welcomeSystem: {
            welcomeEnabled: Boolean(body.welcomeEnabled),
            leaveEnabled: Boolean(body.leaveEnabled),
            welcomeChannelId,
            leaveChannelId,
            welcomeTitle: cleanText(body.welcomeTitle, 120) || '👋 Bem-vindo(a)!',
            welcomeMessage: cleanText(body.welcomeMessage, 1800),
            leaveTitle: cleanText(body.leaveTitle, 120) || '👋 Até mais!',
            leaveMessage: cleanText(body.leaveMessage, 1800),
            welcomeColor,
            leaveColor,
            welcomeFooter: cleanText(body.welcomeFooter, 300),
            leaveFooter: cleanText(body.leaveFooter, 300),
            welcomeThumbnailUrl,
            leaveThumbnailUrl,
            welcomeShowAvatar: body.welcomeShowAvatar !== false,
            leaveShowAvatar: body.leaveShowAvatar !== false,
            showTimestamp: body.showTimestamp !== false,
            welcomeDmEnabled: body.welcomeDmEnabled === true,
            welcomeDmMessage: cleanText(body.welcomeDmMessage, 1800),
            welcomeBannerUrl,
            leaveBannerUrl,
            // Mantém o legado vazio para que cada evento use seu próprio banner.
            bannerUrl: ''
          }
        });
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'welcome.update' });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }

      const ticketsPatch = routeMatch(pathname, '/api/guild/:guildId/tickets');
      if (req.method === 'PATCH' && ticketsPatch) {
        const auth = requireGuildAccess(req, res, client, ticketsPatch.guildId, 'tickets');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const textIds = new Set(messageChannelPayload(guild).map(c => c.id));
        const categoryIds = new Set(channelPayload(guild, 'category').map(c => c.id));
        const roleIds = new Set(rolePayload(guild).map(r => r.id));
        const panelChannelId = cleanText(body.panelChannelId, 32);
        const logsChannelId = cleanText(body.logsChannelId, 32);
        const categoryId = cleanText(body.categoryId, 32);
        const staffRoleId = cleanText(body.staffRoleId, 32);
        if (panelChannelId && !textIds.has(panelChannelId)) return json(res, 400, { ok: false, error: 'Canal do painel inválido.' });
        if (logsChannelId && !textIds.has(logsChannelId)) return json(res, 400, { ok: false, error: 'Canal de logs inválido.' });
        if (categoryId && !categoryIds.has(categoryId)) return json(res, 400, { ok: false, error: 'Categoria de tickets inválida.' });
        if (staffRoleId && !roleIds.has(staffRoleId)) return json(res, 400, { ok: false, error: 'Cargo da equipe inválido.' });
        let panelBannerUrl = '';
        let panelThumbnailUrl = '';
        try {
          panelBannerUrl = cleanOptionalUrl(body.panelBannerUrl);
          panelThumbnailUrl = cleanOptionalUrl(body.panelThumbnailUrl);
        } catch (error) {
          return json(res, 400, { ok: false, error: error.message });
        }
        let panelColor = '#D946EF';
        try { panelColor = normalizeHex(cleanText(body.panelColor, 16) || '#D946EF'); }
        catch { return json(res, 400, { ok: false, error: 'Cor do ticket inválida. Use HEX, ex.: #D946EF.' }); }
        const buttonStyles = new Set(['primary','secondary','success','danger']);
        const claimButtonStyle = buttonStyles.has(String(body.claimButtonStyle || '').toLowerCase()) ? String(body.claimButtonStyle).toLowerCase() : 'secondary';
        const closeButtonStyle = buttonStyles.has(String(body.closeButtonStyle || '').toLowerCase()) ? String(body.closeButtonStyle).toLowerCase() : 'danger';
        snapshotBefore(guild.id, session.userId, 'tickets.update', 'Antes de alterar Tickets');
        updateGuildConfig(guild.id, {
          channels: {
            ticket_panel: panelChannelId,
            ticket_category: categoryId,
            ...unifiedLogChannelPatch(logsChannelId)
          },
          roles: { ticket_support: staffRoleId },
          ticketSettings: {
            panelTitle: cleanText(body.panelTitle, 120) || '📨 CENTRAL DE ATENDIMENTO',
            panelDescription: cleanText(body.panelDescription, 1800),
            panelFooter: cleanText(body.panelFooter, 120) || 'Atendimento da Staff',
            panelColor,
            panelBannerUrl,
            panelThumbnailUrl,
            menuPlaceholder: cleanText(body.menuPlaceholder, 100) || '📩 Selecione o motivo do seu atendimento...',
            openMessage: cleanText(body.openMessage, 1800),
            closeMessage: cleanText(body.closeMessage, 1000),
            channelPrefix: cleanText(body.channelPrefix, 24).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'ticket',
            claimButtonLabel: cleanText(body.claimButtonLabel, 80) || 'Assumir',
            closeButtonLabel: cleanText(body.closeButtonLabel, 80) || 'Fechar Ticket',
            reopenButtonLabel: cleanText(body.reopenButtonLabel, 80) || 'Reabrir',
            deleteButtonLabel: cleanText(body.deleteButtonLabel, 80) || 'Excluir Ticket',
            claimButtonStyle,
            closeButtonStyle,
            mentionStaffOnOpen: body.mentionStaffOnOpen !== false,
            showTimestamp: body.showTimestamp !== false,
            onePerUser: body.onePerUser !== false
          }
        });
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'tickets.update' });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }

      const messagePost = routeMatch(pathname, '/api/guild/:guildId/messages');
      if (req.method === 'POST' && messagePost) {
        const auth = requireGuildAccess(req, res, client, messagePost.guildId, 'messages');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;

        // O limite maior é usado somente nesta rota para permitir upload de GIF/imagem em base64.
        const body = await readBody(req, 12 * 1024 * 1024);
        const channelId = cleanText(body.channelId, 32);
        const title = cleanText(body.title, 256);
        const content = cleanText(body.content, 4000);
        const authorName = cleanText(body.authorName, 120);
        const footer = cleanText(body.footer, 300);
        const buttonLabel = cleanText(body.buttonLabel, 80);
        let imageUrl = '';
        let thumbnailUrl = '';
        let buttonUrl = '';
        let uploadedMedia = null;
        try {
          imageUrl = cleanOptionalUrl(body.imageUrl);
          thumbnailUrl = cleanOptionalUrl(body.thumbnailUrl);
          buttonUrl = cleanOptionalUrl(body.buttonUrl);
          uploadedMedia = parseMessageMediaData(body.imageData, body.imageName);
        } catch (error) {
          return json(res, 400, { ok: false, error: error.message });
        }

        if (!channelId || !title || !content) {
          return json(res, 400, { ok: false, error: 'Canal, título e conteúdo são obrigatórios.' });
        }

        const validChannelIds = new Set(messageChannelPayload(guild).map(item => item.id));
        if (!validChannelIds.has(channelId)) {
          return json(res, 400, { ok: false, error: 'Canal de destino inválido.' });
        }

        const channel = guild.channels.cache.get(channelId);
        if (!channel?.isTextBased?.() || typeof channel.send !== 'function') {
          return json(res, 400, { ok: false, error: 'O canal escolhido não aceita mensagens.' });
        }

        const permissions = channel.permissionsFor?.(guild.members.me);
        const canSend = Boolean(
          permissions?.has(PermissionFlagsBits.ViewChannel) &&
          permissions?.has(PermissionFlagsBits.SendMessages) &&
          permissions?.has(PermissionFlagsBits.EmbedLinks)
        );
        if (!canSend) {
          return json(res, 400, { ok: false, error: 'O Nexora precisa de Ver canal, Enviar mensagens e Incorporar links nesse canal.' });
        }
        if (uploadedMedia && !permissions?.has(PermissionFlagsBits.AttachFiles)) {
          return json(res, 400, { ok: false, error: 'Para enviar um GIF/arquivo, o Nexora também precisa da permissão Anexar arquivos nesse canal.' });
        }

        const cfg = getGuildConfig(guild.id);
        const appearance = cfg.moduleAppearance?.messages || {};
        let colorHex = cleanText(body.color, 16) || appearance.color || cfg.theme?.primary || '#5865F2';
        try { colorHex = normalizeHex(colorHex); }
        catch { return json(res, 400, { ok: false, error: 'Cor inválida. Use HEX no formato #5865F2.' }); }
        const parsedColor = Number.parseInt(String(colorHex).replace('#', ''), 16);
        const embed = new EmbedBuilder()
          .setColor(Number.isFinite(parsedColor) ? parsedColor : 0x5865F2)
          .setTitle(title)
          .setDescription(content);
        const finalAuthor = authorName || appearance.authorName || '';
        const finalFooter = footer || appearance.footer || cfg.identity?.footer || PRODUCT.defaultFooter || 'Powered by Nexora';
        const finalThumb = thumbnailUrl || appearance.thumbnailUrl || '';
        if (finalAuthor) embed.setAuthor({ name: finalAuthor.slice(0, 256) });
        if (finalFooter) embed.setFooter({ text: finalFooter.slice(0, 2048) });
        if (/^https?:\/\//i.test(finalThumb)) embed.setThumbnail(finalThumb);
        if (body.showTimestamp !== false && appearance.showTimestamp !== false) embed.setTimestamp();

        const files = [];
        if (uploadedMedia) {
          // Anexo preserva GIF animado sem depender de uma URL pública externa.
          embed.setImage(`attachment://${uploadedMedia.name}`);
          files.push(new AttachmentBuilder(uploadedMedia.buffer, { name: uploadedMedia.name }));
        } else if (imageUrl) {
          // URLs diretas de GIF (ex.: media.tenor.com / CDN do Discord) continuam animadas no embed.
          embed.setImage(imageUrl);
        }

        const components = [];
        if (buttonLabel && buttonUrl) {
          components.push(new ActionRowBuilder().addComponents(
            new ButtonBuilder().setLabel(buttonLabel).setStyle(ButtonStyle.Link).setURL(buttonUrl)
          ));
        }
        const sent = await channel.send({ embeds: [embed], ...(files.length ? { files } : {}), ...(components.length ? { components } : {}) });
        webDb.addGuildAudit({
          guildId: guild.id,
          actorId: session.userId,
          action: 'messages.send',
          details: { channelId, messageId: sent.id, title }
        });
        return json(res, 201, {
          ok: true,
          message: { id: sent.id, channelId, url: sent.url, title }
        });
      }


      const securityPatch = routeMatch(pathname, '/api/guild/:guildId/security');
      if (req.method === 'PATCH' && securityPatch) {
        const auth = requireGuildAccess(req, res, client, securityPatch.guildId, 'security');
        if (!auth) return;
        const { session, guild } = auth;
        if (!requireActiveLicense(res, guild.id)) return;
        const body = await readBody(req);
        const allowed = [
          'enabled','anti_nuke','anti_raid','anti_link','anti_spam','bot_protection',
          'block_unauthorized_bots','allow_discord_invites','block_everyone_mentions',
          'delete_suspicious_links','warn_suspicious_links','auto_warning_links',
          'nuke_window_seconds','channel_delete_limit','channel_create_limit','role_delete_limit',
          'role_create_limit','ban_limit','kick_limit','raid_join_limit','raid_window_seconds',
          'min_account_age_hours','spam_message_limit','spam_window_seconds','spam_timeout_minutes',
          'link_repeat_limit','link_timeout_minutes','mode','default_punishment'
        ];
        const patch = {};
        for (const key of allowed) if (Object.prototype.hasOwnProperty.call(body, key)) patch[key] = body[key];
        if (body.log_channel_id) {
          const valid = messageChannelPayload(guild).some(c => c.id === String(body.log_channel_id));
          if (!valid) return json(res, 400, { ok: false, error: 'Canal de logs de segurança inválido.' });
          patch.log_channel_id = String(body.log_channel_id);
        } else if (Object.prototype.hasOwnProperty.call(body, 'log_channel_id')) patch.log_channel_id = null;
        snapshotBefore(guild.id, session.userId, 'security.update', 'Antes de alterar Segurança');
        const settings = securityDb.updateSettings(guild.id, patch);
        updateGuildConfig(guild.id, {
          modules: { security: Boolean(settings.enabled) },
          ...(Object.prototype.hasOwnProperty.call(body, 'log_channel_id')
            ? { channels: unifiedLogChannelPatch(body.log_channel_id || '') }
            : {})
        });
        webDb.addGuildAudit({ guildId: guild.id, actorId: session.userId, action: 'security.update' });
        return json(res, 200, { ok: true, guild: await guildPayload(guild) });
      }


      const guildTeam = routeMatch(pathname, '/api/guild/:guildId/team');
      if (guildTeam && req.method === 'GET') {
        const auth = requireGuildAccess(req, res, client, guildTeam.guildId);
        if (!auth) return;
        const guild = auth.guild;
        const license = webDb.getLicense(guild.id);
        const owners = [];
        const ownerUser = await client.users.fetch(guild.ownerId).catch(() => null);
        owners.push({
          userId: guild.ownerId,
          username: ownerUser?.globalName || ownerUser?.username || 'Dono do servidor',
          avatarUrl: ownerUser?.displayAvatarURL?.({ size: 128 }) || null,
          role: 'owner', permissions: [...TEAM_PERMISSION_KEYS], locked: true, source: 'discord_owner'
        });
        if (license?.customerDiscordId && String(license.customerDiscordId) !== String(guild.ownerId)) {
          const customer = await client.users.fetch(license.customerDiscordId).catch(() => null);
          owners.push({
            userId: license.customerDiscordId,
            username: customer?.globalName || customer?.username || 'Responsável da licença',
            avatarUrl: customer?.displayAvatarURL?.({ size: 128 }) || null,
            role: 'owner', permissions: [...TEAM_PERMISSION_KEYS], locked: true, source: 'license_owner'
          });
        }
        const members = await Promise.all(webDb.listGuildTeam(guild.id).filter(item => item.active).map(async item => {
          const user = await client.users.fetch(item.userId).catch(() => null);
          return {
            ...item,
            permissions: sanitizeTeamPermissions(item.role, item.permissions),
            username: user?.globalName || user?.username || null,
            avatarUrl: user?.displayAvatarURL?.({ size: 128 }) || null,
            locked: false
          };
        }));
        return json(res, 200, {
          ok: true,
          access: guildAccessPayload(auth.access),
          owners,
          members,
          roleDefaults: TEAM_ROLE_DEFAULTS,
          permissionKeys: TEAM_PERMISSION_KEYS
        });
      }

      if (guildTeam && req.method === 'POST') {
        const auth = requireGuildAccess(req, res, client, guildTeam.guildId, 'team');
        if (!auth) return;
        const body = await readBody(req);
        const userId = String(body.userId || '').trim();
        if (!isDiscordId(userId)) return json(res, 400, { ok: false, error: 'Discord ID inválido.' });
        if (userId === String(auth.guild.ownerId)) return json(res, 400, { ok: false, error: 'O dono do servidor já possui acesso total.' });
        const license = webDb.getLicense(auth.guild.id);
        if (license?.customerDiscordId && userId === String(license.customerDiscordId)) return json(res, 400, { ok: false, error: 'O responsável da licença já possui acesso total.' });
        const member = await auth.guild.members.fetch(userId).catch(() => null);
        if (!member) return json(res, 400, { ok: false, error: 'Essa pessoa precisa estar no servidor Discord antes de ser adicionada à equipe.' });
        if (member.user?.bot) return json(res, 400, { ok: false, error: 'Bots não podem ser adicionados à equipe do painel.' });
        const role = ['subowner','admin','moderator','viewer'].includes(String(body.role || '').toLowerCase()) ? String(body.role).toLowerCase() : 'viewer';
        const permissions = sanitizeTeamPermissions(role, body.permissions);
        const record = webDb.upsertGuildTeamMember({ guildId: auth.guild.id, userId, role, permissions, active: true, addedBy: auth.session.userId });
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'team.add', targetUserId: userId, details: { role, permissions } });
        return json(res, 201, { ok: true, member: record });
      }

      const guildTeamMember = routeMatch(pathname, '/api/guild/:guildId/team/:userId');
      if (guildTeamMember && req.method === 'PATCH') {
        const auth = requireGuildAccess(req, res, client, guildTeamMember.guildId, 'team');
        if (!auth) return;
        const targetUserId = String(guildTeamMember.userId || '').trim();
        const current = webDb.getGuildTeamMember(auth.guild.id, targetUserId);
        if (!current) return json(res, 404, { ok: false, error: 'Pessoa não encontrada na equipe.' });
        const body = await readBody(req);
        const role = ['subowner','admin','moderator','viewer'].includes(String(body.role || '').toLowerCase()) ? String(body.role).toLowerCase() : current.role;
        const permissions = sanitizeTeamPermissions(role, Object.prototype.hasOwnProperty.call(body, 'permissions') ? body.permissions : current.permissions);
        const record = webDb.upsertGuildTeamMember({ guildId: auth.guild.id, userId: targetUserId, role, permissions, active: body.active !== false, addedBy: current.addedBy || auth.session.userId });
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'team.update', targetUserId, details: { role, permissions } });
        return json(res, 200, { ok: true, member: record });
      }

      if (guildTeamMember && req.method === 'DELETE') {
        const auth = requireGuildAccess(req, res, client, guildTeamMember.guildId, 'team');
        if (!auth) return;
        const targetUserId = String(guildTeamMember.userId || '').trim();
        if (targetUserId === auth.session.userId && auth.access.role === 'subowner') return json(res, 400, { ok: false, error: 'Peça ao dono para remover seu acesso de Subdono.' });
        const removed = webDb.removeGuildTeamMember(auth.guild.id, targetUserId);
        webDb.addGuildAudit({ guildId: auth.guild.id, actorId: auth.session.userId, action: 'team.remove', targetUserId });
        return json(res, 200, { ok: true, removed });
      }

      const guildAudit = routeMatch(pathname, '/api/guild/:guildId/audit');
      if (guildAudit && req.method === 'GET') {
        const auth = requireGuildAccess(req, res, client, guildAudit.guildId);
        if (!auth) return;
        return json(res, 200, { ok: true, audit: webDb.listGuildAudit(auth.guild.id, url.searchParams.get('limit') || 100) });
      }

      return json(res, 404, { ok: false, error: 'Rota não encontrada.' });
    } catch (error) {
      requestFailed = true;
      const status = Number(error?.status || 0);
      if (error?.expose && status >= 400 && status < 500) {
        return json(res, status, { ok:false, error:String(error.message || 'Requisição inválida.') });
      }
      const guildId = String(req.url || '').match(/\/api\/(?:guild|admin\/servers)\/(\d{15,22})/)?.[1] || null;
      const errorId = logError('Web API', error, { guildId, route:req.url, method:req.method });
      return json(res, 500, { ok: false, error: 'Erro interno. Tente novamente; se persistir, consulte os logs do Nexora.', errorId });
    }
  });


  const autoBackupPass = async () => {
    const now = Date.now();
    let physicalBackupDue = false;
    for (const guild of client.guilds.cache.values()) {
      try {
        const policy = studio.getBackupPolicy(guild.id);
        if (!policy.enabled) continue;
        const dueMs = Math.max(1, Number(policy.intervalHours || 6)) * 60 * 60 * 1000;
        if (policy.lastRunAt && now - Number(policy.lastRunAt) < dueMs) continue;
        studio.snapshotConfig(guild.id, studioSnapshotState(guild.id), { actorId:'system', reason:'automatic', label:`Backup automático (${policy.intervalHours}h)` });
        studio.markBackupRun(guild.id, now);
        studio.recordMetric(guild.id, 'backup.automatic');
        physicalBackupDue = true;
      } catch (error) {
        console.error(`[web] Falha no backup automático da guild ${guild.id}:`, error.message);
      }
    }
    // Proteção extra: cópia SQLite periódica mesmo se nenhuma guild tiver
    // habilitado o backup de configuração. É independente das políticas por guild.
    const dueByTime = physicalBackupDueByTime(listPhysicalBackups(), now,
      process.env.NEXORA_PHYSICAL_BACKUP_HOURS || 6);
    if (physicalBackupDue || dueByTime) {
      await createDatabaseBackup('automatic').catch(error => console.error('[web] Falha no backup físico automático:', error.message));
    }
  };
  // Scheduled publishing is idempotent: atomic scheduled->publishing transition.
  let newsScheduleRunning=false;
  const publishScheduledNews=async()=>{
    if(newsScheduleRunning || !client.isReady?.())return;
    newsScheduleRunning=true;
    try{
      for(const pending of suiteDb.scheduledDue(8)){
        const guild=client.guilds.cache.get(pending.guild_id);
        if(!guild)continue;
        const article=suiteDb.beginScheduled(guild.id,pending.id);
        if(!article)continue;
        const actor=article.reviewed_by||article.author_id;
        try{await guild.members.fetch(actor).catch(()=>null);await newsPost(guild,article,actor);}
        catch(e){suiteDb.undoScheduled(guild.id,article.id,actor);console.warn('[News Studio] Agendamento',article.id,'falhou:',e.message);}
      }
    }finally{newsScheduleRunning=false;}
  };
  const newsTimer=setInterval(()=>{publishScheduledNews().catch(e=>console.warn('[News Studio]',e.message));},60*1000);
  newsTimer.unref?.();
  setTimeout(()=>{publishScheduledNews().catch(e=>console.warn('[News Studio]',e.message));},25000).unref?.();
  const autoBackupTimer = setInterval(() => { autoBackupPass().catch(error => console.error('[web] Auto backup:', error.message)); }, 15 * 60 * 1000);
  autoBackupTimer.unref?.();
  setTimeout(() => { autoBackupPass().catch(error => console.error('[web] Auto backup inicial:', error.message)); }, 20 * 1000).unref?.();

  server.listen(port, '0.0.0.0', () => {
    console.log(`🌐 Nexora Web API online na porta ${port}`);
    if (String(process.env.NEXORA_PROXY_SECRET || '').trim()) {
      console.log('🔐 API protegida por proxy secret + rate limit + validação de origem.');
    } else {
      console.warn('⚠️ [web][security] NEXORA_PROXY_SECRET não configurado. A API continua compatível, mas sem bloqueio de acesso direto ao Railway.');
    }
    webDb.cleanupSessions();
  });
  return server;
}

module.exports = { startWebServer };
