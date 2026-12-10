require("dotenv").config({ quiet: true });

const { hasRuntimeLicense } = require("./license-service");
const dns = require("node:dns").promises;
const net = require("node:net");

const Database = require("better-sqlite3");
const {
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits
} = require("discord.js");

const { resolveDatabasePath } = require("./database-path");
const { isSlashVisible } = require("../config/command-surface");
const { COMMAND_MODULE_MAP: MODULE_BY_COMMAND, MODULE_DEFAULTS } = require("../config/modules");
const { getModuleContext } = require("./module-context");
const dbPath = resolveDatabasePath();

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS guild_customization (
  guild_id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);
`);

const DEFAULT_CONFIG = Object.freeze({
  identity: {
    botNickname: "",
    brandName: "Sua comunidade",
    schoolName: "Seu universo",
    footer: "Powered by Nexora",
    avatarUrl: "",
    bannerUrl: "",
    bio: ""
  },
  labels: {
    social: "Nexora Instagram",
    microblog: "Nexora Twitter",
    match: "Nexora Match",
    missions: "Missões",
    mission: "Missão",
    academicPoints: "Pontos de Aluno",
    delinquentPoints: "Pontos de Delinquente",
    currency: "¥",
    territories: "Territórios",
    gangs: "Gangues",
    clubs: "Clubes",
    classes: "Turmas",
    reputation: "Reputação",
    events: "Eventos"
  },
  theme: {
    primary: "#5865F2",
    secondary: "#111827",
    success: "#57F287",
    warning: "#FEE75C",
    error: "#ED4245",
    logoUrl: "",
    bannerUrl: "",
    thumbnailUrl: "",
    currencyEmoji: "",
    pointsEmoji: ""
  },
  dashboardTheme: {
    preset: "midnight",
    primary: "#5865F2",
    accent: "#8C84FF",
    background: "#080B12",
    backgroundSecondary: "#0C111A",
    sidebar: "#0A0F17",
    surface: "#101722",
    surfaceAlt: "#131B29",
    border: "#242D3C",
    text: "#F6F7FB",
    muted: "#97A0B2",
    radius: 14,
    blur: 16,
    surfaceOpacity: 94,
    glow: 18,
    density: "normal",
    animations: true,
    grid: true,
    backgroundImageUrl: "",
    backgroundImageOpacity: 12,
    backgroundImageBlur: 0
  },
  product: {
    plan: "pro",
    setupCompleted: false,
    setupPreset: "custom",
    schemaVersion: 12
  },
  socialSettings: {
    postCooldownMinutes: 60
  },
  channels: {},
  channelPostRoles: {},
  managedChannels: {},
  managedRoles: {},
  roles: {},
  moduleOptIn: {},
  modules: {
    // Módulos de produto são opt-in. A instalação inicial cria somente o
    // núcleo Nexora; cada sistema passa a existir quando o administrador o ativa.
    social: false,
    microblog: false,
    match: false,
    missions: false,
    points: false,
    economy: false,
    business: false,
    territories: false,
    gangs: false,
    clubs: false,
    classes: false,
    medical: false,
    police: false,
    giveaways: false,
    events: false,
    suggestions: false,
    warnings: false,
    approvals: false,
    reputation: false,
    vip: false,
    characters: false,
    teams: false,
    tickets: false,
    commerce: false,
    community: false,
    automations: false,
    activity: false,
    interactions: true,
    welcome: true,
    // Segurança possui configuração própria e continua disponível por padrão.
    security: true
  },
  autoRole: {
    enabled: true,
    roleId: ""
  },
  welcomeSystem: {
    welcomeEnabled: false,
    leaveEnabled: false,
    welcomeChannelId: "",
    leaveChannelId: "",
    welcomeTitle: "👋 Bem-vindo(a)!",
    welcomeMessage: "Bem-vindo(a), {mention}, ao **{server}**! Você é o membro **#{members}**.",
    leaveTitle: "👋 Até mais!",
    leaveMessage: "**{username}** saiu de **{server}**. Agora somos **{members}** membros.",
    welcomeColor: "#5865F2",
    leaveColor: "#ED4245",
    welcomeFooter: "",
    leaveFooter: "",
    welcomeThumbnailUrl: "",
    leaveThumbnailUrl: "",
    welcomeShowAvatar: true,
    leaveShowAvatar: true,
    showTimestamp: true,
    welcomeDmEnabled: false,
    welcomePingUser: true,
    welcomeDmMessage: "Bem-vindo(a) ao **{server}**! Leia as regras e aproveite a comunidade.",
    // Campos separados a partir da v6.20.2. bannerUrl continua como fallback legado.
    welcomeBannerUrl: "",
    leaveBannerUrl: "",
    bannerUrl: ""
  },
  moduleAppearance: {},
  ticketSettings: {
    panelTitle: "📨 CENTRAL DE ATENDIMENTO",
    panelDescription: "Abra um atendimento privado com a equipe do servidor.\nSelecione o motivo no menu abaixo e o sistema encaminhará seu ticket para a Staff correta.",
    panelFooter: "Atendimento da Staff",
    panelColor: "#D946EF",
    panelBannerUrl: "",
    panelThumbnailUrl: "",
    menuPlaceholder: "📩 Selecione o motivo do seu atendimento...",
    openMessage: "Olá {user}, seu atendimento foi criado com sucesso.\n\nExplique abaixo o que aconteceu e envie todas as informações necessárias.",
    closeMessage: "O atendimento foi encerrado por {staff}.",
    channelPrefix: "ticket",
    claimButtonLabel: "Assumir",
    closeButtonLabel: "Fechar Ticket",
    reopenButtonLabel: "Reabrir",
    deleteButtonLabel: "Excluir Ticket",
    claimButtonStyle: "secondary",
    closeButtonStyle: "danger",
    mentionStaffOnOpen: true,
    showTimestamp: true,
    onePerUser: true
  },
  vip: {
    enabled: true,
    roleId: "",
    pointBonus: 1,
    pointBonusMode: "all",
    classKeywords: ["aula", "presença", "presenca", "chamada", "matéria", "materia", "professor"],
    currency: "BRL",
    purchaseEnabled: true,
    oneOpenTicketPerUser: true,
    mentionStaffOnOpen: true,
    staffRoleId: "",
    ticketCategoryId: "",
    logChannelId: "",
    panelChannelId: "",
    panelMessageId: "",
    ticketPrefix: "vip",
    paymentInstructions: "Envie o comprovante neste ticket e aguarde a validação da Staff.",
    renewalMode: "extend",
    expirationEnabled: true,
    autoRemoveExpiredRole: true,
    dmOnApprove: true,
    dmOnExpire: true,
    storeTitle: "💎・VIP DO SERVIDOR",
    storeDescription: "Escolha um plano abaixo. O Nexora abrirá um atendimento privado para concluir sua compra ou aquisição.",
    price: "",
    duration: "30 dias",
    showPrice: true,
    purchaseInstructions: "Abra um ticket para comprar ou renovar seu VIP.",
    purchaseUrl: "",
    panelTitle: "💎・CENTRAL VIP",
    panelDescription: "Seu acesso VIP está ativo. Aqui você acompanha seus benefícios exclusivos.",
    panelFooter: "Powered by Nexora",
    perksText: "Prioridade em ações e eventos exclusivos",
    color: "#F7C948",
    thumbnailUrl: "",
    bannerUrl: ""
  },
  replacements: {},
  commandNames: {},
  installation: {
    schemaVersion: 0,
    completedAt: null,
    lastRepairAt: null,
    lastActorId: null,
    lastErrors: []
  }
});

const NEXORA_COMMAND_NAME_OVERRIDES = Object.freeze({
  celular: "celular",
  kurogram: "nexora-instagram",
  "kurogram-admin": "nexora-instagram-admin",
  "kurogram-likes": "nexora-instagram-likes",
  kurogramplus: "nexora-instagram-plus",
  kurox: "nexora-twitter",
  kuroxadmin: "nexora-twitter-admin",
  kuromatch: "nexora-match"
});

const COMMAND_ALIAS_SOURCES = Object.freeze([
  { base: "kurogram", path: "labels.social", defaultValue: DEFAULT_CONFIG.labels.social },
  { base: "kurox", path: "labels.microblog", defaultValue: DEFAULT_CONFIG.labels.microblog },
  { base: "kuromatch", path: "labels.match", defaultValue: DEFAULT_CONFIG.labels.match },
  { base: "missoes", path: "labels.missions", defaultValue: DEFAULT_CONFIG.labels.missions },
  { base: "pontos", path: "labels.academicPoints", defaultValue: DEFAULT_CONFIG.labels.academicPoints },
  { base: "territorios", path: "labels.territories", defaultValue: DEFAULT_CONFIG.labels.territories },
  { base: "gangue", path: "labels.gangs", defaultValue: DEFAULT_CONFIG.labels.gangs },
  { base: "clubes", path: "labels.clubs", defaultValue: DEFAULT_CONFIG.labels.clubs },
  { base: "turmas", path: "labels.classes", defaultValue: DEFAULT_CONFIG.labels.classes },
  { base: "eventos", path: "labels.events", defaultValue: DEFAULT_CONFIG.labels.events },
  { base: "reputacao", path: "labels.reputation", defaultValue: DEFAULT_CONFIG.labels.reputation }
]);


const THEME_COLOR_MAP = new Map([
  [0xF4A7B9, "primary"],
  [0xFCD1D7, "primary"],
  [0xD946EF, "primary"],
  [0x5865F2, "primary"],
  [0x57F287, "success"],
  [0xFEE75C, "warning"],
  [0xED4245, "error"],
  [0x2B2D31, "secondary"],
  [0x000000, "secondary"]
]);

const getStmt = db.prepare(`
  SELECT config_json
  FROM guild_customization
  WHERE guild_id = ?
  LIMIT 1
`);

const upsertStmt = db.prepare(`
  INSERT INTO guild_customization (guild_id, config_json, updated_at)
  VALUES (?, ?, ?)
  ON CONFLICT(guild_id) DO UPDATE SET
    config_json = excluded.config_json,
    updated_at = excluded.updated_at
`);

const deleteStmt = db.prepare(`
  DELETE FROM guild_customization
  WHERE guild_id = ?
`);

const cache = new Map();

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function deepMerge(base, patch) {
  const result = clone(base);

  if (!isPlainObject(patch)) return result;

  for (const [key, value] of Object.entries(patch)) {
    if (
      isPlainObject(value) &&
      isPlainObject(result[key])
    ) {
      result[key] = deepMerge(result[key], value);
    } else {
      result[key] = value;
    }
  }

  return result;
}

function sanitizeConfig(config) {
  const source = isPlainObject(config) ? config : {};
  const previousSchemaVersion = Number(source?.product?.schemaVersion || 0);
  const merged = deepMerge(DEFAULT_CONFIG, source);

  for (const section of ["identity", "labels", "theme", "dashboardTheme", "product", "socialSettings", "channels", "channelPostRoles", "managedChannels", "managedRoles", "roles", "moduleOptIn", "modules", "autoRole", "welcomeSystem", "moduleAppearance", "ticketSettings", "vip", "replacements", "commandNames", "installation"]) {
    if (!isPlainObject(merged[section])) merged[section] = clone(DEFAULT_CONFIG[section] || {});
  }

  // v9: remove os nomes genéricos antigos (Pulse/Echo/Link) somente quando
  // eles ainda são exatamente os defaults legados. Personalizações reais
  // continuam intocadas.
  if (previousSchemaVersion < 9) {
    if (merged.labels.social === "Pulse") merged.labels.social = DEFAULT_CONFIG.labels.social;
    if (merged.labels.microblog === "Echo") merged.labels.microblog = DEFAULT_CONFIG.labels.microblog;
    if (merged.labels.match === "Link") merged.labels.match = DEFAULT_CONFIG.labels.match;
  }

  // v10: camada universal de aparência por sistema.
  if (previousSchemaVersion < 10) {
    merged.product.schemaVersion = 10;
  }

  // v11: tema visual independente da Dashboard Web.
  if (previousSchemaVersion < 11) {
    merged.product.schemaVersion = 11;
  }

  // v12: Entrada & Saída passa a ter uma única fonte de verdade em
  // welcomeSystem. Importa automaticamente configurações legadas do antigo
  // bloco welcome/channels sem sobrescrever valores já salvos no sistema novo.
  if (previousSchemaVersion < 12) {
    const legacyWelcome = isPlainObject(source.welcome) ? source.welcome : {};
    const explicitWelcomeSystem = isPlainObject(source.welcomeSystem) ? source.welcomeSystem : {};
    const legacyChannels = isPlainObject(source.channels) ? source.channels : {};
    const migrated = {};
    const copyIfMissing = (targetKey, sourceKey, transform = value => value) => {
      if (Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, targetKey)) return;
      if (!Object.prototype.hasOwnProperty.call(legacyWelcome, sourceKey)) return;
      const value = legacyWelcome[sourceKey];
      if (value === undefined || value === null || value === '') return;
      migrated[targetKey] = transform(value);
    };

    copyIfMissing('welcomeEnabled', 'enabled', Boolean);
    copyIfMissing('leaveEnabled', 'leaveEnabled', Boolean);
    // O comando legado usava modules.welcome como único ON/OFF. Quando há
    // configuração legada e nenhum estado novo explícito, preserva o estado
    // histórico ativando entrada e saída juntas.
    if (Object.keys(legacyWelcome).length && source?.modules?.welcome === true) {
      if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'welcomeEnabled')) migrated.welcomeEnabled = true;
      if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'leaveEnabled')) migrated.leaveEnabled = true;
    }
    copyIfMissing('welcomeTitle', 'welcomeTitle');
    copyIfMissing('welcomeTitle', 'title');
    copyIfMissing('welcomeMessage', 'message');
    copyIfMissing('leaveTitle', 'leaveTitle');
    copyIfMissing('leaveMessage', 'leaveMessage');
    copyIfMissing('welcomeColor', 'color');
    copyIfMissing('leaveColor', 'leaveColor');
    copyIfMissing('welcomeDmEnabled', 'dmEnabled', Boolean);
    copyIfMissing('welcomeDmMessage', 'dmMessage');
    copyIfMissing('welcomePingUser', 'pingUser', Boolean);
    copyIfMissing('showTimestamp', 'showTimestamp', Boolean);

    if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'welcomeShowAvatar') && Object.prototype.hasOwnProperty.call(legacyWelcome, 'showAvatar')) {
      migrated.welcomeShowAvatar = Boolean(legacyWelcome.showAvatar);
    }
    if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'leaveShowAvatar') && Object.prototype.hasOwnProperty.call(legacyWelcome, 'showAvatar')) {
      migrated.leaveShowAvatar = Boolean(legacyWelcome.showAvatar);
    }
    if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'welcomeBannerUrl') && legacyWelcome.bannerUrl) {
      migrated.welcomeBannerUrl = legacyWelcome.bannerUrl;
    }
    if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'leaveBannerUrl') && legacyWelcome.bannerUrl) {
      migrated.leaveBannerUrl = legacyWelcome.bannerUrl;
    }
    if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'welcomeChannelId') && legacyChannels.welcome_entry) {
      migrated.welcomeChannelId = String(legacyChannels.welcome_entry);
    }
    if (!Object.prototype.hasOwnProperty.call(explicitWelcomeSystem, 'leaveChannelId') && legacyChannels.welcome_exit) {
      migrated.leaveChannelId = String(legacyChannels.welcome_exit);
    }

    merged.welcomeSystem = deepMerge(merged.welcomeSystem, migrated);
    merged.product.schemaVersion = 12;
    if (Object.prototype.hasOwnProperty.call(merged, 'welcome')) delete merged.welcome;
  } else {
    merged.product.schemaVersion = Math.max(Number(merged.product.schemaVersion || 0), 12);
  }

  return merged;
}

function applyModuleAppearanceContext(config) {
  const moduleKey = getModuleContext();
  if (!moduleKey) return config;
  const style = config?.moduleAppearance?.[moduleKey];
  if (!style || typeof style !== "object") return config;
  const next = clone(config);
  next.theme = { ...(next.theme || {}) };
  next.identity = { ...(next.identity || {}) };

  if (style.useGlobalTheme === false) {
    // Tema isolado: campos vazios deixam de herdar a identidade global.
    next.theme.primary = style.color || "#5865F2";
    next.theme.success = style.successColor || "#57F287";
    next.theme.warning = style.warningColor || "#FEE75C";
    next.theme.error = style.errorColor || "#ED4245";
    next.theme.bannerUrl = style.bannerUrl || "";
    next.theme.thumbnailUrl = style.thumbnailUrl || "";
    next.identity.footer = style.footer || "Powered by Nexora";
  } else {
    if (style.color) next.theme.primary = style.color;
    if (style.successColor) next.theme.success = style.successColor;
    if (style.warningColor) next.theme.warning = style.warningColor;
    if (style.errorColor) next.theme.error = style.errorColor;
    if (style.bannerUrl) next.theme.bannerUrl = style.bannerUrl;
    if (style.thumbnailUrl) next.theme.thumbnailUrl = style.thumbnailUrl;
    if (style.footer) next.identity.footer = style.footer;
  }
  return next;
}

function getBaseGuildConfig(guildId) {
  if (!guildId) return clone(DEFAULT_CONFIG);

  const id = String(guildId);
  if (cache.has(id)) return clone(cache.get(id));

  const row = getStmt.get(id);
  let parsed = {};

  if (row?.config_json) {
    try {
      parsed = JSON.parse(row.config_json);
    } catch {
      parsed = {};
    }
  }

  const config = sanitizeConfig(parsed);
  // Persiste migrações de schema ao carregar uma configuração antiga. Assim a
  // conversão (especialmente Entrada & Saída v12) acontece uma vez só e não
  // depende de o administrador salvar alguma outra opção depois do deploy.
  if (row?.config_json && Number(parsed?.product?.schemaVersion || 0) < Number(config?.product?.schemaVersion || 0)) {
    upsertStmt.run(id, JSON.stringify(config), Date.now());
  }
  cache.set(id, config);
  return clone(config);
}

function getGuildConfig(guildId) {
  return applyModuleAppearanceContext(getBaseGuildConfig(guildId));
}

function saveGuildConfig(guildId, config) {
  if (!guildId) throw new Error("guildId obrigatório");

  const id = String(guildId);
  const safe = sanitizeConfig(config);

  upsertStmt.run(
    id,
    JSON.stringify(safe),
    Date.now()
  );

  cache.set(id, safe);
  return clone(safe);
}

function updateGuildConfig(guildId, patch) {
  // Writes must always start from the persisted base config. Using getGuildConfig()
  // here would persist a temporary per-module visual overlay when an interaction
  // is running inside module-context.
  const current = getBaseGuildConfig(guildId);
  return saveGuildConfig(
    guildId,
    deepMerge(current, patch || {})
  );
}

function resetGuildConfig(guildId) {
  if (!guildId) return clone(DEFAULT_CONFIG);
  deleteStmt.run(String(guildId));
  cache.delete(String(guildId));
  return clone(DEFAULT_CONFIG);
}

function getPath(object, dottedPath, fallback = null) {
  const parts = String(dottedPath || "")
    .split(".")
    .filter(Boolean);

  let current = object;

  for (const part of parts) {
    if (!current || typeof current !== "object" || !(part in current)) {
      return fallback;
    }
    current = current[part];
  }

  return current ?? fallback;
}

function getSetting(guildId, dottedPath, fallback = null) {
  return getPath(getGuildConfig(guildId), dottedPath, fallback);
}

function canUseLegacyFallback(guildId) {
  const legacyGuildId = String(process.env.LEGACY_GUILD_ID || "").trim();
  return Boolean(legacyGuildId && guildId && String(guildId) === legacyGuildId);
}

const UNIFIED_LOG_CHANNEL_KEYS = new Set([
  "logs",
  "nexora_logs",
  "social_logs",
  "ticket_logs",
  "ban_logs",
  "staff_audit",
  "economy_logs",
  "business_logs",
  "approval_logs",
  "delinquent_logs",
  "message_logs",
  "security_logs",
  "special_log",
  "police_logs"
]);

function getChannelId(guildId, key, fallback = null) {
  if (UNIFIED_LOG_CHANNEL_KEYS.has(String(key))) {
    const unified = getSetting(guildId, "channels.nexora_logs", null)
      || getSetting(guildId, "channels.logs", null);
    if (unified) return String(unified);
  }

  const value = getSetting(guildId, `channels.${key}`, null);
  if (value) return String(value);
  return fallback && canUseLegacyFallback(guildId) ? String(fallback) : null;
}

function getRoleId(guildId, key, fallback = null) {
  const value = getSetting(guildId, `roles.${key}`, null);
  if (value) return String(value);
  return fallback && canUseLegacyFallback(guildId) ? String(fallback) : null;
}

function normalizeHex(input, fallback = "#F4A7B9") {
  let text = String(input || "").trim();
  if (!text) return fallback;
  if (!text.startsWith("#")) text = `#${text}`;
  if (!/^#[0-9a-fA-F]{6}$/.test(text)) return fallback;
  return text.toUpperCase();
}

function hexToInt(input, fallback = 0xF4A7B9) {
  const normalized = normalizeHex(input, null);
  return normalized ? parseInt(normalized.slice(1), 16) : fallback;
}

function escaped(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceLiteral(text, from, to) {
  if (!from || to === undefined || to === null) return text;
  return text.replace(new RegExp(escaped(from), "g"), String(to));
}

function brandText(guildId, input) {
  if (typeof input !== "string" || !guildId) return input;

  const config = getGuildConfig(guildId);
  const identity = config.identity;
  const labels = config.labels;

  let text = input;

  const customPairs = Object.entries(config.replacements || {})
    .filter(([from]) => String(from || "").trim())
    .sort((a, b) => String(b[0]).length - String(a[0]).length);

  for (const [from, to] of customPairs) {
    text = replaceLiteral(text, from, to);
  }

  const brand = identity.brandName || DEFAULT_CONFIG.identity.brandName;
  const school = identity.schoolName || DEFAULT_CONFIG.identity.schoolName;

  const footerDefault = DEFAULT_CONFIG.identity.footer;
  if (identity.footer && identity.footer !== footerDefault) {
    text = replaceLiteral(text, footerDefault, identity.footer);
  }

  const pairs = [
    ["GAKURAN RP: IMPACT BR", String(brand).toUpperCase()],
    ["GAKURAN RP IMPACT BR", String(brand).toUpperCase()],
    ["GAKURAN RP", String(brand).toUpperCase()],
    ["Gakuran RP", brand],
    ["GAKURAN", String(brand).toUpperCase()],
    ["Gakuran", brand],

    ["COLÉGIO KUROGANE", String(school).toUpperCase()],
    ["Colégio Kurogane", school],
    ["KUROGANE", String(school).toUpperCase()],
    ["Kurogane", school],

    ["KUROGRAM", String(labels.social).toUpperCase()],
    ["Kurogram", labels.social],
    ["kurogram", labels.social],

    ["KUROX", String(labels.microblog).toUpperCase()],
    ["KuroX", labels.microblog],
    ["kuroX", labels.microblog],
    ["kurox", labels.microblog],

    ["KUROMATCH", String(labels.match).toUpperCase()],
    ["KuroMatch", labels.match],
    ["kuromatch", labels.match],

    ["Pontos de Aluno", labels.academicPoints],
    ["Pontos Escolares", labels.academicPoints],
    ["pontos escolares", String(labels.academicPoints).toLowerCase()],
    ["Pontos de Delinquente", labels.delinquentPoints],
    ["Pontos Delinquente", labels.delinquentPoints],

    ["MISSÕES", String(labels.missions).toUpperCase()],
    ["Missões", labels.missions],
    ["missões", String(labels.missions).toLowerCase()],
    ["MISSÃO", String(labels.mission).toUpperCase()],
    ["Missão", labels.mission],
    ["missão", String(labels.mission).toLowerCase()],

    ["TERRITÓRIOS", String(labels.territories).toUpperCase()],
    ["Territórios", labels.territories],
    ["territórios", String(labels.territories).toLowerCase()],
    ["GANGUES", String(labels.gangs).toUpperCase()],
    ["Gangues", labels.gangs],
    ["gangues", String(labels.gangs).toLowerCase()],
    ["CLUBES", String(labels.clubs).toUpperCase()],
    ["Clubes", labels.clubs],
    ["clubes", String(labels.clubs).toLowerCase()],
    ["TURMAS", String(labels.classes).toUpperCase()],
    ["Turmas", labels.classes],
    ["turmas", String(labels.classes).toLowerCase()],
    ["REPUTAÇÃO", String(labels.reputation).toUpperCase()],
    ["Reputação", labels.reputation],
    ["reputação", String(labels.reputation).toLowerCase()],
    ["EVENTOS", String(labels.events).toUpperCase()],
    ["Eventos", labels.events],
    ["eventos", String(labels.events).toLowerCase()]
  ];

  for (const [from, to] of pairs) {
    text = replaceLiteral(text, from, to);
  }

  return text;
}

function transformObject(guildId, value, parent = null, parentKey = "") {
  // Arquivos/anexos precisam manter os objetos originais do discord.js.
  // Converter AttachmentBuilder/Buffer em JSON quebra o upload e gera:
  // "The resource must be a string, Buffer or a valid file stream."
  if (parentKey === "files" || parentKey === "attachments") {
    return value;
  }

  if (Buffer.isBuffer(value)) {
    return value;
  }

  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    return value;
  }

  if (value && typeof value.pipe === "function") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(item => transformObject(guildId, item, value, parentKey));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  if (typeof value.toJSON === "function") {
    return transformObject(guildId, value.toJSON(), parent, parentKey);
  }

  const config = getGuildConfig(guildId);
  const result = {};

  for (const [key, raw] of Object.entries(value)) {
    if (raw === undefined) continue;

    if (key === "color" && Number.isInteger(raw)) {
      const themeKey = THEME_COLOR_MAP.get(raw);
      const activeModule = getModuleContext();
      const moduleStyle = activeModule ? config.moduleAppearance?.[activeModule] : null;
      if (themeKey) {
        // Cores semânticas conhecidas (sucesso/atenção/erro/principal) usam o
        // tema já sobreposto pela aparência do módulo.
        result[key] = hexToInt(config.theme?.[themeKey], raw);
      } else if (moduleStyle?.color) {
        // Cores estéticas legadas passam a obedecer a cor principal escolhida
        // para o sistema.
        result[key] = hexToInt(moduleStyle.color, raw);
      } else {
        result[key] = raw;
      }
      continue;
    }

    if (typeof raw === "string") {
      const protectedKey = new Set([
        "custom_id",
        "url",
        "proxy_url",
        "attachment",
        "filename",
        "id",
        "sku_id"
      ]).has(key);

      const looksLikeSelectValue =
        key === "value" &&
        parent &&
        (Object.prototype.hasOwnProperty.call(value, "label") ||
         Object.prototype.hasOwnProperty.call(value, "custom_id"));

      if (protectedKey || looksLikeSelectValue) {
        result[key] = raw;
      } else {
        result[key] = brandText(guildId, raw);
      }

      continue;
    }

    result[key] = transformObject(guildId, raw, value, key);
  }

  return result;
}

function applyEmbedDefaults(guildId, payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.embeds)) {
    return payload;
  }

  const cfg = getGuildConfig(guildId);
  const moduleKey = getModuleContext();
  const moduleStyle = moduleKey ? cfg.moduleAppearance?.[moduleKey] : null;
  const defaultThumbnail = cfg.theme?.thumbnailUrl || cfg.theme?.logoUrl || null;
  const defaultBanner = moduleStyle ? (cfg.theme?.bannerUrl || null) : null;
  const footerText = cfg.identity?.footer || "Powered by Nexora";

  payload.embeds = payload.embeds.map(raw => {
    if (!raw || typeof raw !== "object") return raw;
    const embed = { ...raw };

    // transformObject() já converte cores conhecidas para os tons semânticos
    // do módulo e cores legadas para a cor principal. Aqui só preenchemos
    // embeds que não definiram cor alguma.
    if (!Number.isInteger(embed.color)) {
      embed.color = hexToInt(cfg.theme?.primary, 0x5865F2);
    }

    if (!embed.footer && footerText) embed.footer = { text: footerText };
    if (!embed.thumbnail && defaultThumbnail) embed.thumbnail = { url: defaultThumbnail };
    // Banner universal é fallback: nunca substitui imagem funcional do módulo
    // (ex.: foto de post, comprovante, produto ou personagem).
    if (!embed.image && defaultBanner) embed.image = { url: defaultBanner };
    if (!embed.author && moduleStyle?.authorName) embed.author = { name: String(moduleStyle.authorName).slice(0, 256) };
    if (moduleStyle?.emoji && embed.title && !/^\p{Extended_Pictographic}/u.test(String(embed.title))) {
      embed.title = `${String(moduleStyle.emoji).trim()} ${String(embed.title)}`.trim().slice(0, 256);
    }

    if (moduleStyle) {
      if (moduleStyle.showTimestamp === false) delete embed.timestamp;
      else if (!embed.timestamp) embed.timestamp = new Date().toISOString();
    }

    return embed;
  });

  return payload;
}

function brandPayload(guildId, payload) {
  if (!guildId || payload == null) return payload;

  if (typeof payload === "string") {
    return brandText(guildId, payload);
  }

  const transformed = transformObject(guildId, payload);
  return applyEmbedDefaults(guildId, transformed);
}

function installInteractionBranding(interaction) {
  if (!interaction?.guildId || interaction.__guildBrandingInstalled) return interaction;

  Object.defineProperty(interaction, "__guildBrandingInstalled", {
    value: true,
    enumerable: false,
    configurable: false
  });

  for (const method of ["reply", "followUp", "editReply", "update"]) {
    if (typeof interaction[method] !== "function") continue;

    const original = interaction[method].bind(interaction);
    interaction[method] = (payload, ...rest) =>
      original(brandPayload(interaction.guildId, payload), ...rest);
  }

  if (typeof interaction.showModal === "function") {
    const originalShowModal = interaction.showModal.bind(interaction);

    interaction.showModal = (modal, ...rest) => {
      const data = brandPayload(
        interaction.guildId,
        typeof modal?.toJSON === "function" ? modal.toJSON() : modal
      );

      return originalShowModal(new ModalBuilder(data), ...rest);
    };
  }

  return interaction;
}

function wrapChannelSend(channel) {
  if (!channel?.guildId || typeof channel.send !== "function" || channel.__guildBrandingSendWrapped) {
    return channel;
  }

  const original = channel.send.bind(channel);

  Object.defineProperty(channel, "__guildBrandingSendWrapped", {
    value: true,
    enumerable: false,
    configurable: false
  });

  channel.send = (payload, ...rest) =>
    original(brandPayload(channel.guildId, payload), ...rest);

  return channel;
}

function wrapGuildChannels(guild) {
  for (const channel of guild?.channels?.cache?.values?.() || []) {
    wrapChannelSend(channel);
  }
}

let guildChannelFetchPatched = false;
function patchGuildChannelFetch() {
  if (guildChannelFetchPatched) return;

  const { GuildChannelManager } = require("discord.js");
  const proto = GuildChannelManager?.prototype;
  if (!proto?.fetch || proto.__guildBrandingFetchWrapped) return;

  const original = proto.fetch;

  Object.defineProperty(proto, "__guildBrandingFetchWrapped", {
    value: true,
    enumerable: false,
    configurable: false
  });

  proto.fetch = async function(...args) {
    const result = await original.apply(this, args);

    if (result && typeof result.values === "function" && !result.guildId) {
      for (const channel of result.values()) wrapChannelSend(channel);
    } else {
      wrapChannelSend(result);
    }

    return result;
  };

  guildChannelFetchPatched = true;
}

let messageEditPatched = false;
function patchMessageEdit() {
  if (messageEditPatched) return;

  const { Message } = require("discord.js");
  if (!Message?.prototype?.edit || Message.prototype.__guildBrandingEditWrapped) return;

  const original = Message.prototype.edit;

  Object.defineProperty(Message.prototype, "__guildBrandingEditWrapped", {
    value: true,
    enumerable: false,
    configurable: false
  });

  Message.prototype.edit = function(payload, ...rest) {
    return original.call(this, brandPayload(this.guildId, payload), ...rest);
  };

  messageEditPatched = true;
}

function toCommandName(value, fallback = "comando") {
  const normalized = String(value || "")
    .normalize("NFC")
    .toLowerCase()
    .trim()
    // O Discord aceita letras Unicode minúsculas em slash commands.
    // Preservamos acentos (ex.: /bença) e transformamos apenas espaços/
    // símbolos incompatíveis em hífen.
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 32);

  return normalized || fallback;
}

function shouldPublishGuildCommand(guildId, commandName) {
  const base = toCommandName(commandName, "");
  if (!base || !isSlashVisible(base)) return false;

  // IMPORTANTE: disponibilidade do slash command e estado do módulo são
  // coisas diferentes. O sync usa guild.commands.set(...), portanto omitir
  // um comando porque o módulo está OFF APAGA o slash command do Discord.
  //
  // Mantemos todos os comandos públicos registrados de forma estável. Se o
  // módulo estiver desativado, o InteractionCreate já bloqueia a execução e
  // explica ao usuário como ativá-lo. Assim ligar/desligar RP, editar nomes
  // ou sincronizar a dashboard nunca mais apaga comandos do servidor.
  return true;
}

function getNexoraDefaultCommandName(baseName) {
  const base = toCommandName(baseName, "");
  if (!base) return "";
  return NEXORA_COMMAND_NAME_OVERRIDES[base] || toCommandName(`nexora-${base}`, base);
}

function getConfiguredCommandName(guildId, baseName) {
  const base = toCommandName(baseName, "comando");
  const cfg = getGuildConfig(guildId);
  const configured = cfg.commandNames?.[base];
  return configured
    ? toCommandName(configured, getNexoraDefaultCommandName(base))
    : getNexoraDefaultCommandName(base);
}

function getGuildCommandAliases(guildId) {
  const cfg = getGuildConfig(guildId);
  const aliases = {};

  // Overrides escolhidos pelo dono do servidor.
  for (const [baseRaw, publicRaw] of Object.entries(cfg.commandNames || {})) {
    const base = toCommandName(baseRaw, "");
    const publicName = toCommandName(publicRaw, "");
    if (!base || !publicName || base === publicName) continue;
    aliases[publicName] = base;
  }

  // Nomes Nexora especiais que substituem os nomes legados Kuro*.
  //
  // IMPORTANTE: mantenha estes aliases SEMPRE, mesmo quando o dono renomeou
  // o comando. O Discord pode continuar exibindo por alguns instantes (ou até
  // a próxima sincronização) o nome público anterior. Se removermos o alias
  // antigo assim que a configuração muda, uma interação enviada por esse
  // comando ainda visível cairia como "comando desatualizado".
  //
  // Ex.: /nexora-instagram -> kurogram precisa continuar resolvendo mesmo se
  // a dashboard acabou de trocar o nome para outro alias.
  for (const [base, publicName] of Object.entries(NEXORA_COMMAND_NAME_OVERRIDES)) {
    if (!aliases[publicName]) aliases[publicName] = base;
  }

  return aliases;
}

function resolveCommandAlias(guildId, commandName) {
  const incoming = toCommandName(commandName, "");
  if (!incoming) return null;

  const direct = getGuildCommandAliases(guildId)[incoming];
  if (direct) return direct;

  // A maioria dos comandos segue /nexora-<nome-tecnico>. Isso permite
  // resolver o slash publicado sem manter uma lista manual de dezenas de itens.
  if (incoming.startsWith("nexora-")) {
    const candidate = toCommandName(incoming.slice("nexora-".length), "");
    return candidate || null;
  }

  return null;
}

function getGuildCommandNameMap(guildId, commandsCollection) {
  const result = {};
  const used = new Set();

  for (const [baseRaw, command] of commandsCollection || []) {
    if (!command?.data?.toJSON) continue;

    const base = toCommandName(baseRaw, "");
    if (!base || !shouldPublishGuildCommand(guildId, base)) continue;

    let publicName = getConfiguredCommandName(guildId, base);

    // Configuração editada manualmente no banco nunca pode quebrar o deploy.
    // Em colisão, preservamos o nome técnico desse comando; a Central impede
    // novas colisões antes de salvar.
    if (used.has(publicName)) {
      publicName = base;
    }

    // Se até o fallback colidir (config extremamente corrompida), cria um
    // nome estável dentro do limite de 32 caracteres.
    if (used.has(publicName)) {
      let suffix = 2;
      const stem = base.slice(0, 28);
      while (used.has(`${stem}-${suffix}`.slice(0, 32))) suffix += 1;
      publicName = `${stem}-${suffix}`.slice(0, 32);
    }

    used.add(publicName);
    result[base] = publicName;
  }

  return result;
}

function validateCommandRename(guildId, commandsCollection, baseName, requestedName) {
  const base = toCommandName(baseName, "");
  const publicName = toCommandName(requestedName, "");

  if (!base || !commandsCollection?.has?.(base)) {
    return { ok: false, error: "Comando original inválido." };
  }

  if (!publicName) {
    return { ok: false, error: "Informe um nome válido para o comando." };
  }

  if (publicName.length < 1 || publicName.length > 32) {
    return { ok: false, error: "O nome precisa ter entre 1 e 32 caracteres." };
  }

  const cfg = getGuildConfig(guildId);

  for (const [otherBase] of commandsCollection) {
    if (otherBase === base) continue;
    const otherPublic = getConfiguredCommandName(guildId, otherBase);
    if (otherPublic === publicName) {
      return {
        ok: false,
        error: `Esse nome já está sendo usado pelo comando /${otherBase}. Renomeie esse comando primeiro.`
      };
    }
  }

  return { ok: true, base, publicName };
}

function setGuildCommandName(guildId, baseName, publicName) {
  const cfg = getGuildConfig(guildId);
  const base = toCommandName(baseName, "");
  const defaultName = getNexoraDefaultCommandName(base);
  const normalized = toCommandName(publicName, defaultName);

  cfg.commandNames = { ...(cfg.commandNames || {}) };
  if (!normalized || normalized === defaultName) {
    delete cfg.commandNames[base];
  } else {
    cfg.commandNames[base] = normalized;
  }

  return saveGuildConfig(guildId, cfg);
}

function resetGuildCommandNames(guildId) {
  const cfg = getGuildConfig(guildId);
  cfg.commandNames = {};
  return saveGuildConfig(guildId, cfg);
}

function brandCommandJson(guildId, value) {
  if (Array.isArray(value)) {
    return value.map(item => brandCommandJson(guildId, item));
  }

  if (!value || typeof value !== "object") return value;

  const result = {};
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw === "string" && (key === "description" || key === "name_localized")) {
      result[key] = brandText(guildId, raw);
    } else if (key === "name_localizations" || key === "description_localizations") {
      result[key] = raw;
    } else {
      result[key] = brandCommandJson(guildId, raw);
    }
  }
  return result;
}

function buildGuildCommandPayloads(guildId, commandsCollection) {
  if (!commandsCollection) return [];

  const names = getGuildCommandNameMap(guildId, commandsCollection);
  const payloads = [];

  for (const [baseRaw, command] of commandsCollection) {
    if (!command?.data?.toJSON) continue;
    const base = toCommandName(baseRaw, "");
    if (!base || !shouldPublishGuildCommand(guildId, base)) continue;

    const json = brandCommandJson(guildId, command.data.toJSON());
    json.name = names[base] || base;
    json.description = brandText(
      guildId,
      json.description || `Comando /${json.name}`
    ).slice(0, 100);
    payloads.push(json);
  }

  return payloads;
}

const guildCommandSyncLocks = new Map();

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function discordCommandErrorMessage(error) {
  const parts = [];
  if (error?.message) parts.push(String(error.message));
  if (error?.code) parts.push(`código ${error.code}`);
  if (error?.status) parts.push(`HTTP ${error.status}`);

  const errors = error?.rawError?.errors;
  if (errors && typeof errors === "object") {
    try {
      const flat = [];
      const walk = (value, path = "") => {
        if (!value || typeof value !== "object" || flat.length >= 6) return;
        if (Array.isArray(value._errors)) {
          for (const item of value._errors) {
            const msg = item?.message || item?.code;
            if (msg) flat.push(`${path || "payload"}: ${msg}`);
            if (flat.length >= 6) break;
          }
        }
        for (const [key, child] of Object.entries(value)) {
          if (key === "_errors") continue;
          walk(child, path ? `${path}.${key}` : key);
          if (flat.length >= 6) break;
        }
      };
      walk(errors);
      if (flat.length) parts.push(flat.join(" | "));
    } catch {}
  }

  return parts.filter(Boolean).join(" • ") || "erro desconhecido da API do Discord";
}

function commandSyncHttpTimeoutMs() {
  const parsed = Number(process.env.NEXORA_COMMAND_SYNC_TIMEOUT_MS || 12000);
  if (!Number.isFinite(parsed)) return 12000;
  return Math.max(5000, Math.min(20000, Math.trunc(parsed)));
}

function discordApiErrorFromResponse(status, data, fallback = "A API do Discord recusou a solicitação.") {
  const dailyCreateLimit = Number(data?.code) === 30034;
  const message = dailyCreateLimit
    ? "O Discord atingiu o limite diário de criação de application commands (200). Renomear comandos existentes continua permitido; apenas comandos realmente novos precisam esperar a cota renovar."
    : String(data?.message || fallback);
  const error = new Error(message);
  error.status = Number(status) || undefined;
  error.code = data?.code;
  error.rawError = data && typeof data === "object" ? data : undefined;
  return error;
}

async function discordCommandHttpRequest(url, { method = "GET", token, body, timeoutMs = commandSyncHttpTimeoutMs(), retryRateLimit = true } = {}) {
  if (!token) throw new Error("TOKEN do Discord não está disponível para sincronizar comandos.");

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    let data = null;

    try {
      response = await fetch(url, {
        method,
        headers: {
          authorization: `Bot ${token}`,
          "content-type": "application/json"
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal
      });

      const raw = await response.text();
      if (raw) {
        try { data = JSON.parse(raw); }
        catch { data = { message: raw.slice(0, 500) }; }
      }
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new Error(`A API do Discord não respondeu em ${Math.round(timeoutMs / 1000)}s. A sincronização foi cancelada para não travar a Dashboard.`);
      }
      throw new Error(`Falha de rede ao falar com o Discord: ${error?.message || error}`);
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 429 && Number(data?.code) !== 30034 && retryRateLimit && attempt < 4) {
      const bodyRetrySeconds = Number(data?.retry_after);
      const headerRetrySeconds = Number(
        response.headers.get("retry-after") || response.headers.get("x-ratelimit-reset-after") || 0
      );
      const retrySeconds = Number.isFinite(bodyRetrySeconds) && bodyRetrySeconds > 0
        ? bodyRetrySeconds
        : headerRetrySeconds;
      const retryAfterMs = Math.ceil(retrySeconds * 1000);
      if (Number.isFinite(retryAfterMs) && retryAfterMs > 0 && retryAfterMs <= 30000) {
        await sleep(retryAfterMs + 250 + Math.floor(Math.random() * 250));
        continue;
      }
    }

    if (!response.ok) {
      throw discordApiErrorFromResponse(response.status, data);
    }

    return data;
  }

  throw new Error("Não foi possível concluir a sincronização com o Discord.");
}

function buildGuildCommandEntries(guildId, commandsCollection) {
  const names = getGuildCommandNameMap(guildId, commandsCollection);
  const entries = [];

  for (const [baseRaw, command] of commandsCollection || []) {
    if (!command?.data?.toJSON) continue;
    const base = toCommandName(baseRaw, "");
    if (!base || !shouldPublishGuildCommand(guildId, base)) continue;

    const payload = brandCommandJson(guildId, command.data.toJSON());
    payload.name = names[base] || base;
    payload.description = brandText(
      guildId,
      payload.description || `Comando /${payload.name}`
    ).slice(0, 100);
    entries.push({ base, payload });
  }

  return entries;
}

function previousPublicName(base, previousCommandNames = {}) {
  const defaultName = getNexoraDefaultCommandName(base);
  if (Object.prototype.hasOwnProperty.call(previousCommandNames || {}, base)) {
    return toCommandName(previousCommandNames[base], defaultName);
  }
  return defaultName;
}

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function editableCommandPayload(payload) {
  const allowed = [
    "name",
    "name_localizations",
    "description",
    "description_localizations",
    "options",
    "default_member_permissions",
    "dm_permission",
    "nsfw",
    "integration_types",
    "contexts"
  ];
  const result = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(payload || {}, key)) result[key] = cloneJson(payload[key]);
  }
  return result;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const key of Object.keys(value).sort()) out[key] = canonicalize(value[key]);
  return out;
}

function comparableExpected(existing, payload) {
  const editable = editableCommandPayload(payload);
  const current = {};
  for (const key of Object.keys(editable)) {
    if (Object.prototype.hasOwnProperty.call(existing || {}, key)) current[key] = cloneJson(existing[key]);
    else current[key] = undefined;
  }
  return JSON.stringify(canonicalize(current)) === JSON.stringify(canonicalize(editable));
}

function commandShapeFingerprint(command) {
  const value = {
    type: Number(command?.type || 1),
    options: cloneJson(command?.options || []),
    default_member_permissions: command?.default_member_permissions ?? null,
    dm_permission: command?.dm_permission ?? null,
    nsfw: Boolean(command?.nsfw),
    integration_types: cloneJson(command?.integration_types || null),
    contexts: cloneJson(command?.contexts || null)
  };
  return JSON.stringify(canonicalize(value));
}

function verifyGuildCommands(raw, expectedEntries) {
  const values = Array.isArray(raw) ? raw : [];
  const chat = values.filter(item => Number(item?.type || 1) === 1);
  const expectedNames = expectedEntries.map(item => String(item.payload?.name || "").toLowerCase()).filter(Boolean).sort();
  const registeredNames = chat.map(item => String(item?.name || "").toLowerCase()).filter(Boolean).sort();
  const expectedSet = new Set(expectedNames);
  const registeredSet = new Set(registeredNames);
  const missing = expectedNames.filter(name => !registeredSet.has(name));
  const stale = registeredNames.filter(name => !expectedSet.has(name));
  return {
    ok: registeredNames.length === expectedNames.length && missing.length === 0 && stale.length === 0,
    values,
    chat,
    registeredNames,
    expectedNames,
    missing,
    stale
  };
}


async function clearGlobalApplicationCommands(guild, options = {}) {
  const applicationId = guild?.client?.application?.id || guild?.client?.user?.id;
  const token = process.env.TOKEN || process.env.DISCORD_TOKEN || guild?.client?.token;
  if (!applicationId || !token) return 0;

  const endpoint = `https://discord.com/api/v10/applications/${encodeURIComponent(applicationId)}/commands`;
  const timeoutMs = Math.max(4000, Math.min(12000, Number(options.timeoutMs || 8000)));

  let current;
  try {
    current = await discordCommandHttpRequest(endpoint, {
      method: "GET",
      token,
      retryRateLimit: false,
      timeoutMs
    });
  } catch (error) {
    throw new Error(`Não foi possível conferir comandos globais antigos: ${discordCommandErrorMessage(error)}`);
  }

  const existing = Array.isArray(current) ? current : [];
  if (!existing.length) return 0;

  try {
    await discordCommandHttpRequest(endpoint, {
      method: "PUT",
      token,
      body: [],
      retryRateLimit: false,
      timeoutMs
    });
  } catch (error) {
    throw new Error(`Não foi possível remover comandos globais antigos: ${discordCommandErrorMessage(error)}`);
  }

  return existing.length;
}

async function renameGuildCommandsUnlocked(guild, commandsCollection, options = {}) {
  if (!guild?.id || !commandsCollection) return [];

  const entries = buildGuildCommandEntries(guild.id, commandsCollection);
  const expectedVisible = [...commandsCollection.entries()]
    .filter(([name, command]) => command?.data?.toJSON && isSlashVisible(name))
    .length;

  if (entries.length !== expectedVisible) {
    throw new Error(`Sincronização abortada por segurança: ${entries.length}/${expectedVisible} comandos públicos preparados.`);
  }

  const applicationId = guild.client?.application?.id || guild.client?.user?.id;
  const token = process.env.TOKEN || process.env.DISCORD_TOKEN || guild.client?.token;
  if (!applicationId || !token) {
    throw new Error("Credenciais do Discord não estão disponíveis para sincronizar comandos.");
  }

  const endpoint = `https://discord.com/api/v10/applications/${encodeURIComponent(applicationId)}/guilds/${encodeURIComponent(guild.id)}/commands`;
  const previousNames = options?.previousCommandNames || {};
  const stats = { created: 0, edited: 0, renamed: 0, deleted: 0, unchanged: 0, temporaryRenames: 0 };

  let existing;
  try {
    existing = await discordCommandHttpRequest(endpoint, { method: "GET", token, retryRateLimit: false });
  } catch (error) {
    throw new Error(`Não foi possível ler os comandos atuais do Discord: ${discordCommandErrorMessage(error)}`);
  }

  const existingAll = Array.isArray(existing) ? existing : [];
  const existingChat = existingAll.filter(item => Number(item?.type || 1) === 1);
  const byName = new Map(existingChat.map(item => [String(item?.name || "").toLowerCase(), item]));
  const matchedIds = new Set();
  const pairs = [];
  const unresolved = [];

  for (const entry of entries) {
    const targetName = String(entry.payload?.name || "").toLowerCase();
    const exact = byName.get(targetName);
    if (exact && !matchedIds.has(String(exact.id))) {
      matchedIds.add(String(exact.id));
      pairs.push({ entry, existing: exact });
      continue;
    }

    const candidateNames = [...new Set([
      previousPublicName(entry.base, previousNames),
      getNexoraDefaultCommandName(entry.base),
      entry.base
    ].map(name => String(name || "").toLowerCase()).filter(Boolean))];

    const oldCommand = candidateNames
      .map(name => byName.get(name))
      .find(item => item && !matchedIds.has(String(item.id)));

    if (oldCommand) {
      matchedIds.add(String(oldCommand.id));
      pairs.push({ entry, existing: oldCommand });
      continue;
    }

    const fp = commandShapeFingerprint(entry.payload);
    const shapeCandidates = existingChat.filter(item =>
      !matchedIds.has(String(item.id)) && commandShapeFingerprint(item) === fp
    );
    if (shapeCandidates.length === 1) {
      const item = shapeCandidates[0];
      matchedIds.add(String(item.id));
      pairs.push({ entry, existing: item });
      continue;
    }

    unresolved.push(entry);
  }

  if (unresolved.length) {
    const names = unresolved.slice(0, 8).map(item => `/${item.payload.name}`).join(", ");
    throw new Error(
      `Alguns comandos não existem na guild e exigiriam criação (${names}${unresolved.length > 8 ? ", ..." : ""}). ` +
      "Como esta tela agora é rename-only, nenhum comando novo foi criado. Aguarde a cota diária do Discord renovar e faça um deploy completo uma única vez."
    );
  }

  const renamePairs = pairs.filter(pair =>
    String(pair.existing?.name || "").toLowerCase() !== String(pair.entry.payload?.name || "").toLowerCase()
  );

  if (renamePairs.length) {
    const currentNameOwner = new Map(existingChat.map(item => [String(item?.name || "").toLowerCase(), String(item.id)]));
    const collision = renamePairs.some(pair => {
      const owner = currentNameOwner.get(String(pair.entry.payload.name || "").toLowerCase());
      return owner && owner !== String(pair.existing.id);
    });

    if (collision) {
      let tempIndex = 0;
      for (const pair of renamePairs) {
        tempIndex += 1;
        const idTail = String(pair.existing.id || tempIndex).slice(-8);
        const tempName = toCommandName(`nx-tmp-${idTail}-${tempIndex}`, `nx-tmp-${tempIndex}`);
        try {
          await discordCommandHttpRequest(`${endpoint}/${encodeURIComponent(pair.existing.id)}`, {
            method: "PATCH",
            token,
            body: { name: tempName }
          });
          pair.existing = { ...pair.existing, name: tempName };
          stats.temporaryRenames += 1;
        } catch (error) {
          throw new Error(`Falha ao preparar troca de nomes: ${discordCommandErrorMessage(error)}`);
        }
      }
    }
  }

  for (const pair of pairs) {
    const targetName = String(pair.entry.payload?.name || "").toLowerCase();
    const currentName = String(pair.existing?.name || "").toLowerCase();
    if (currentName === targetName) {
      stats.unchanged += 1;
      continue;
    }

    try {
      await discordCommandHttpRequest(`${endpoint}/${encodeURIComponent(pair.existing.id)}`, {
        method: "PATCH",
        token,
        body: { name: targetName }
      });
    } catch (error) {
      throw new Error(`Falha ao renomear /${currentName || pair.entry.base}: ${discordCommandErrorMessage(error)}`);
    }
    stats.edited += 1;
    stats.renamed += 1;
  }

  let verified;
  try {
    const fetched = await discordCommandHttpRequest(endpoint, { method: "GET", token, retryRateLimit: false });
    verified = verifyGuildCommands(fetched, entries);
  } catch (error) {
    throw new Error(`Os nomes foram enviados, mas a conferência falhou: ${discordCommandErrorMessage(error)}`);
  }

  if (verified.stale.length) {
    const expectedSet = new Set(entries.map(item => String(item.payload.name || "").toLowerCase()));
    const staleItems = verified.chat.filter(item => !expectedSet.has(String(item?.name || "").toLowerCase()));
    for (const item of staleItems) {
      try {
        await discordCommandHttpRequest(`${endpoint}/${encodeURIComponent(item.id)}`, {
          method: "DELETE",
          token,
          retryRateLimit: false
        });
        stats.deleted += 1;
      } catch (error) {
        throw new Error(`Falha ao remover comando antigo /${item.name}: ${discordCommandErrorMessage(error)}`);
      }
    }

    try {
      const fetched = await discordCommandHttpRequest(endpoint, { method: "GET", token, retryRateLimit: false });
      verified = verifyGuildCommands(fetched, entries);
    } catch (error) {
      throw new Error(`A limpeza foi enviada, mas a conferência falhou: ${discordCommandErrorMessage(error)}`);
    }
  }

  if (!verified?.ok) {
    const parts = [];
    if (verified?.missing?.length) parts.push(`faltando: ${verified.missing.map(name => `/${name}`).join(", ")}`);
    if (verified?.stale?.length) parts.push(`antigos: ${verified.stale.map(name => `/${name}`).join(", ")}`);
    throw new Error(`Discord não confirmou os nomes${parts.length ? ` (${parts.join(" • ")})` : ""}.`);
  }

  verified.values._syncMeta = { ...stats, mode: "rename-only" };
  return verified.values;
}

async function syncGuildCommandsUnlocked(guild, commandsCollection, options = {}) {
  if (!guild?.id || !commandsCollection) return [];

  const entries = buildGuildCommandEntries(guild.id, commandsCollection);
  const expectedVisible = [...commandsCollection.entries()]
    .filter(([name, command]) => command?.data?.toJSON && isSlashVisible(name))
    .length;

  if (entries.length !== expectedVisible) {
    throw new Error(`Sincronização abortada por segurança: ${entries.length}/${expectedVisible} comandos públicos preparados.`);
  }
  if (entries.length > 100) {
    throw new Error(`Sincronização abortada: ${entries.length} comandos excedem o limite de 100 slash commands do Discord.`);
  }

  const applicationId = guild.client?.application?.id || guild.client?.user?.id;
  const token = process.env.TOKEN || process.env.DISCORD_TOKEN || guild.client?.token;
  if (!applicationId || !token) {
    throw new Error("Credenciais do Discord não estão disponíveis para sincronizar comandos.");
  }

  const endpoint = `https://discord.com/api/v10/applications/${encodeURIComponent(applicationId)}/guilds/${encodeURIComponent(guild.id)}/commands`;
  const previousNames = options?.previousCommandNames || {};
  const stats = { created: 0, edited: 0, renamed: 0, deleted: 0, unchanged: 0, temporaryRenames: 0 };

  let existing;
  try {
    existing = await discordCommandHttpRequest(endpoint, { method: "GET", token, retryRateLimit: false });
  } catch (error) {
    throw new Error(`Não foi possível ler os comandos atuais do Discord: ${discordCommandErrorMessage(error)}`);
  }

  const existingAll = Array.isArray(existing) ? existing : [];
  const existingChat = existingAll.filter(item => Number(item?.type || 1) === 1);

  // Primeiro bootstrap de uma guild: um único bulk overwrite é muito mais
  // rápido do que dezenas de POSTs. Depois disso, nunca usamos PUT para
  // renomear: alterações passam a ser PATCH por ID e não consomem a cota
  // diária de criação de application commands.
  if (existingChat.length === 0 && entries.length > 0) {
    let applied;
    try {
      applied = await discordCommandHttpRequest(endpoint, {
        method: "PUT",
        token,
        body: entries.map(item => item.payload)
      });
    } catch (error) {
      throw new Error(`Discord recusou o bootstrap dos comandos: ${discordCommandErrorMessage(error)}`);
    }
    const verifiedBootstrap = verifyGuildCommands(applied, entries);
    if (!verifiedBootstrap.ok) {
      throw new Error("Discord não confirmou o bootstrap inicial dos comandos.");
    }
    stats.created = entries.length;
    verifiedBootstrap.values._syncMeta = { ...stats, mode: "bootstrap" };
    return verifiedBootstrap.values;
  }

  const byName = new Map(existingChat.map(item => [String(item?.name || "").toLowerCase(), item]));
  const matchedIds = new Set();
  const pairs = [];
  const pending = [];

  // 1) O nome alvo já existe: reutiliza o ID atual.
  for (const entry of entries) {
    const target = String(entry.payload.name || "").toLowerCase();
    const exact = byName.get(target);
    if (exact && !matchedIds.has(String(exact.id))) {
      matchedIds.add(String(exact.id));
      pairs.push({ entry, existing: exact });
    } else {
      pending.push(entry);
    }
  }

  // 2) Na Dashboard sabemos exatamente qual era o nome anterior. Isso é o
  // caminho principal para renomear sem criar um application command novo.
  const stillPending = [];
  for (const entry of pending) {
    // Tenta o nome salvo antes desta alteração, o padrão Nexora e o nome
    // técnico legado. Isso também recupera servidores que ficaram com o site
    // e o Discord dessincronizados em versões anteriores.
    const candidateNames = [...new Set([
      previousPublicName(entry.base, previousNames),
      getNexoraDefaultCommandName(entry.base),
      entry.base
    ].map(name => String(name || "").toLowerCase()).filter(Boolean))];
    const oldCommand = candidateNames
      .map(name => byName.get(name))
      .find(item => item && !matchedIds.has(String(item.id)));
    if (oldCommand) {
      matchedIds.add(String(oldCommand.id));
      pairs.push({ entry, existing: oldCommand });
    } else {
      stillPending.push(entry);
    }
  }

  // 3) Fallback para boot/versões antigas: tenta reconhecer o mesmo comando
  // pela estrutura (opções/permissões), ignorando somente nome/descrição.
  const unmatchedExisting = existingChat.filter(item => !matchedIds.has(String(item.id)));
  const shapeBuckets = new Map();
  for (const item of unmatchedExisting) {
    const fp = commandShapeFingerprint(item);
    if (!shapeBuckets.has(fp)) shapeBuckets.set(fp, []);
    shapeBuckets.get(fp).push(item);
  }

  const needsCreate = [];
  for (const entry of stillPending) {
    const fp = commandShapeFingerprint(entry.payload);
    const candidates = (shapeBuckets.get(fp) || []).filter(item => !matchedIds.has(String(item.id)));
    if (candidates.length === 1) {
      const item = candidates[0];
      matchedIds.add(String(item.id));
      pairs.push({ entry, existing: item });
    } else {
      needsCreate.push(entry);
    }
  }

  const renamePairs = pairs.filter(pair => String(pair.existing?.name || "").toLowerCase() !== String(pair.entry.payload?.name || "").toLowerCase());
  if (renamePairs.length) {
    const currentNameOwner = new Map(existingChat.map(item => [String(item?.name || "").toLowerCase(), String(item.id)]));
    const collision = renamePairs.some(pair => {
      const owner = currentNameOwner.get(String(pair.entry.payload.name || "").toLowerCase());
      return owner && owner !== String(pair.existing.id);
    });

    // Em trocas /a <-> /b, o Discord não deixa um nome duplicar nem por um
    // instante. Se houver colisão, movemos os envolvidos para nomes temporários
    // via PATCH e depois aplicamos os nomes finais. PATCH não é criação.
    if (collision) {
      let tempIndex = 0;
      for (const pair of renamePairs) {
        tempIndex += 1;
        const idTail = String(pair.existing.id || tempIndex).slice(-8);
        const tempName = toCommandName(`nx-tmp-${idTail}-${tempIndex}`, `nx-tmp-${tempIndex}`);
        try {
          await discordCommandHttpRequest(`${endpoint}/${encodeURIComponent(pair.existing.id)}`, {
            method: "PATCH",
            token,
            body: { name: tempName }
          });
          pair.existing = { ...pair.existing, name: tempName };
          stats.temporaryRenames += 1;
        } catch (error) {
          throw new Error(`Falha ao preparar troca de nomes: ${discordCommandErrorMessage(error)}`);
        }
      }
    }
  }

  // Edita somente o que mudou. Um rename normal = 1 PATCH no comando antigo.
  for (const pair of pairs) {
    const targetName = String(pair.entry.payload?.name || "").toLowerCase();
    const currentName = String(pair.existing?.name || "").toLowerCase();
    const renamed = currentName !== targetName;
    const changed = renamed || !comparableExpected(pair.existing, pair.entry.payload);

    if (!changed) {
      stats.unchanged += 1;
      continue;
    }

    try {
      await discordCommandHttpRequest(`${endpoint}/${encodeURIComponent(pair.existing.id)}`, {
        method: "PATCH",
        token,
        body: editableCommandPayload(pair.entry.payload)
      });
    } catch (error) {
      throw new Error(`Falha ao editar /${currentName || pair.entry.base}: ${discordCommandErrorMessage(error)}`);
    }
    stats.edited += 1;
    if (renamed || renamePairs.some(item => item.entry.base === pair.entry.base)) stats.renamed += 1;
  }

  // Só cria o que realmente não existe. Esse é o único caminho que usa a
  // cota diária de 200 creates do Discord.
  for (const entry of needsCreate) {
    try {
      await discordCommandHttpRequest(endpoint, {
        method: "POST",
        token,
        body: entry.payload
      });
      stats.created += 1;
    } catch (error) {
      throw new Error(`O comando /${entry.payload.name} não existe e precisaria ser criado: ${discordCommandErrorMessage(error)}`);
    }
  }

  // Remove somente slash commands da guild que sobraram fora do conjunto
  // esperado. Context menus (User/Message) são preservados.
  const staleCommands = existingChat.filter(item => !matchedIds.has(String(item.id)));
  for (const item of staleCommands) {
    try {
      await discordCommandHttpRequest(`${endpoint}/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
        token
      });
      stats.deleted += 1;
    } catch (error) {
      throw new Error(`Falha ao remover comando antigo /${item.name}: ${discordCommandErrorMessage(error)}`);
    }
  }

  let verified = null;
  for (const wait of [0, 300, 800]) {
    if (wait) await sleep(wait);
    let fetched;
    try {
      fetched = await discordCommandHttpRequest(endpoint, { method: "GET", token, retryRateLimit: false });
    } catch (error) {
      throw new Error(`As alterações foram enviadas, mas a conferência falhou: ${discordCommandErrorMessage(error)}`);
    }
    verified = verifyGuildCommands(fetched, entries);
    if (verified.ok) break;
  }

  if (!verified?.ok) {
    const parts = [];
    if (verified?.missing?.length) parts.push(`faltando: ${verified.missing.map(name => `/${name}`).join(", ")}`);
    if (verified?.stale?.length) parts.push(`antigos: ${verified.stale.map(name => `/${name}`).join(", ")}`);
    throw new Error(`Discord não confirmou a sincronização incremental${parts.length ? ` (${parts.join(" • ")})` : ""}.`);
  }

  verified.values._syncMeta = { ...stats, mode: "incremental" };
  return verified.values;
}

async function withGuildCommandSyncLock(guildIdValue, task) {
  const guildId = String(guildIdValue || "");
  if (!guildId || typeof task !== "function") return [];

  const previous = guildCommandSyncLocks.get(guildId) || Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  guildCommandSyncLocks.set(guildId, current);

  try {
    return await current;
  } finally {
    if (guildCommandSyncLocks.get(guildId) === current) guildCommandSyncLocks.delete(guildId);
  }
}

async function renameGuildCommands(guild, commandsCollection, options = {}) {
  if (!guild?.id || !commandsCollection) return [];
  return withGuildCommandSyncLock(guild.id, () =>
    renameGuildCommandsUnlocked(guild, commandsCollection, options)
  );
}

async function syncGuildCommands(guild, commandsCollection, options = {}) {
  if (!guild?.id || !commandsCollection) return [];
  return withGuildCommandSyncLock(guild.id, () =>
    syncGuildCommandsUnlocked(guild, commandsCollection, options)
  );
}

async function syncGuildCommandAliases(guild, commandsCollection, options = {}) {
  return syncGuildCommands(guild, commandsCollection, options);
}

function getCommandModule(commandName) {
  return MODULE_BY_COMMAND[String(commandName || "").toLowerCase()] || null;
}

function isModuleEnabled(guildId, moduleName) {
  if (!moduleName) return true;
  // No modo comercial, módulos e listeners premium param de funcionar assim que
  // a licença expira. O cache curto evita consulta SQLite a cada mensagem/evento.
  if (!hasRuntimeLicense(guildId)) return false;
  const key = String(moduleName || "");
  const fallback = Object.prototype.hasOwnProperty.call(MODULE_DEFAULTS, key) ? MODULE_DEFAULTS[key] : true;
  const value = getSetting(guildId, `modules.${key}`, fallback);
  return value !== false;
}

function canCustomize(member) {
  return Boolean(
    member?.permissions?.has?.(PermissionFlagsBits.Administrator) ||
    member?.permissions?.has?.(PermissionFlagsBits.ManageGuild)
  );
}

function isPrivateOrReservedIp(address) {
  const ip = String(address || "").toLowerCase();

  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;

    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe8") ||
        ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
      return true;
    }

    // IPv4 mapeado em IPv6, ex.: ::ffff:127.0.0.1
    const mapped = ip.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateOrReservedIp(mapped[1]);
  }

  return false;
}

async function validateRemoteImageUrl(url) {
  const parsed = url instanceof URL ? url : new URL(String(url || "").trim());

  if (!["https:", "http:"].includes(parsed.protocol)) {
    throw new Error("A URL do avatar precisa começar com http:// ou https://");
  }

  if (parsed.username || parsed.password) {
    throw new Error("A URL do avatar não pode conter usuário ou senha.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new Error("Esse endereço não pode ser usado como avatar.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error("Endereços locais ou privados não podem ser usados como avatar.");
    }
    return parsed;
  }

  let addresses;
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("Não consegui resolver o endereço da imagem.");
  }

  if (!addresses.length || addresses.some(item => isPrivateOrReservedIp(item.address))) {
    throw new Error("Esse endereço não pode ser usado como avatar.");
  }

  return parsed;
}

function detectImageMime(buffer, declaredType = "") {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // PNG / APNG
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }

  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF87a / GIF89a
  const gifHeader = buffer.subarray(0, 6).toString("ascii");
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return "image/gif";
  }

  // WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  const normalized = String(declaredType || "").toLowerCase().split(";")[0].trim();
  if (["image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"].includes(normalized)) {
    return normalized === "image/jpg" ? "image/jpeg" : normalized;
  }

  return null;
}

function readImageDimensions(buffer, mime) {
  try {
    if (mime === "image/png" && buffer.length >= 24) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }

    if (mime === "image/gif" && buffer.length >= 10) {
      return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
    }

    if (mime === "image/jpeg") {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset += 1;
          continue;
        }

        const marker = buffer[offset + 1];
        offset += 2;
        if (marker === 0xd8 || marker === 0xd9) continue;
        if (offset + 2 > buffer.length) break;

        const length = buffer.readUInt16BE(offset);
        if (length < 2 || offset + length > buffer.length) break;

        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
          if (offset + 7 <= buffer.length) {
            return {
              height: buffer.readUInt16BE(offset + 3),
              width: buffer.readUInt16BE(offset + 5)
            };
          }
          break;
        }

        offset += length;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function cleanPastedUrl(value) {
  let cleaned = String(value || "").trim();

  // Links copied from Discord are sometimes pasted wrapped in <...>.
  if (cleaned.startsWith("<") && cleaned.endsWith(">")) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  return cleaned.replace(/[\u200B-\u200D\uFEFF]/g, "");
}

function parseDiscordMessageUrl(value) {
  const cleaned = cleanPastedUrl(value);
  const match = cleaned.match(/^https?:\/\/(?:canary\.|ptb\.)?(?:discord(?:app)?\.com)\/channels\/(\d+)\/(\d+)\/(\d+)(?:[/?#].*)?$/i);
  if (!match) return null;
  return { guildId: match[1], channelId: match[2], messageId: match[3] };
}

function looksLikeImageAttachment(attachment) {
  if (!attachment) return false;
  const type = String(attachment.contentType || "").toLowerCase();
  if (type.startsWith("image/")) return true;
  const name = String(attachment.name || attachment.url || "").toLowerCase().split("?")[0];
  return /\.(?:png|jpe?g|gif|webp)$/.test(name);
}

async function resolveImageSource(guild, source, label = "imagem") {
  const cleaned = cleanPastedUrl(source);
  if (!cleaned) return "";

  const messageRef = parseDiscordMessageUrl(cleaned);
  if (!messageRef) return cleaned;

  if (!guild?.client) throw new Error(`Não foi possível acessar a mensagem usada como ${label}.`);
  if (String(messageRef.guildId) !== String(guild.id)) {
    throw new Error(`O link da mensagem usado como ${label} precisa ser deste mesmo servidor.`);
  }

  let channel;
  try {
    channel = await guild.client.channels.fetch(messageRef.channelId);
  } catch {
    throw new Error(`Não consegui acessar o canal da mensagem usada como ${label}.`);
  }

  if (!channel?.isTextBased?.() || !channel.messages?.fetch) {
    throw new Error(`O link usado como ${label} não aponta para um canal de texto acessível.`);
  }

  let message;
  try {
    message = await channel.messages.fetch(messageRef.messageId);
  } catch {
    throw new Error(`Não consegui abrir a mensagem usada como ${label}. Verifique se o bot consegue ver o canal.`);
  }

  const attachment = message.attachments?.find(looksLikeImageAttachment);
  if (attachment?.url) return attachment.url;

  for (const embed of message.embeds || []) {
    const candidate = embed?.image?.url || embed?.thumbnail?.url;
    if (candidate) return candidate;
  }

  throw new Error(`A mensagem usada como ${label} não contém uma imagem PNG, JPG, GIF ou WEBP.`);
}

async function fetchImageAsDataUri(url, options = {}) {
  const value = cleanPastedUrl(url);
  if (!value) return null;
  const label = String(options.label || "imagem");
  const maxBytes = Number(options.maxBytes || 8 * 1024 * 1024);

  let current = await validateRemoteImageUrl(value);
  let response = null;

  // Seguimos redirecionamentos manualmente para validar cada destino e impedir
  // redirecionamento de uma URL pública para serviços internos da hospedagem.
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
      headers: {
        "user-agent": "Nexora/6.1.1 image-fetch",
        accept: "image/png,image/jpeg,image/gif,image/webp,image/*;q=0.9,*/*;q=0.5"
      }
    });

    if (![301, 302, 303, 307, 308].includes(response.status)) break;

    const location = response.headers.get("location");
    if (!location) throw new Error("A URL da imagem redirecionou sem informar o destino.");
    if (redirects === 3) throw new Error("A URL da imagem possui redirecionamentos demais.");

    current = await validateRemoteImageUrl(new URL(location, current));
  }

  if (!response?.ok) {
    throw new Error(`Não consegui baixar ${label} (HTTP ${response?.status || "desconhecido"}). Se for um anexo do Discord, você também pode colar o link da mensagem que contém a imagem.`);
  }

  const declaredLength = Number(response.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) {
    throw new Error(`${label} precisa ter no máximo ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!buffer.length) {
    throw new Error("A imagem retornou vazia.");
  }

  if (buffer.length > maxBytes) {
    throw new Error(`${label} precisa ter no máximo ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
  }

  const declaredType = String(response.headers.get("content-type") || "").split(";")[0].trim();
  const type = detectImageMime(buffer, declaredType);
  if (!type) {
    throw new Error("A URL abriu, mas o arquivo recebido não é PNG, JPG, GIF ou WEBP válido.");
  }

  const dimensions = readImageDimensions(buffer, type);
  return {
    dataUri: `data:${type};base64,${buffer.toString("base64")}`,
    type,
    size: buffer.length,
    dimensions,
    finalUrl: current.toString()
  };
}

function profileImageApiErrorMessage(error, preparedImage, kind = "avatar") {
  const raw = String(error?.rawError?.message || error?.message || "").trim();
  const lower = raw.toLowerCase();
  const dims = preparedImage?.dimensions;
  const dimText = dims?.width && dims?.height ? ` (${dims.width}×${dims.height})` : "";
  const label = kind === "banner" ? "banner" : "avatar";

  if (lower.includes("this url is not an image") || lower.includes("not an image")) {
    return `O Discord recusou o ${label} mesmo o arquivo sendo uma imagem válida${dimText}. Tente PNG ou JPG.`;
  }

  if (lower.includes("invalid form body")) {
    return `O Discord recusou o formato do ${label}${dimText}. Tente PNG ou JPG.`;
  }

  if (lower.includes("rate limit") || lower.includes("changing your avatar too fast") || Number(error?.status) === 429) {
    return "O Discord limitou temporariamente as alterações de perfil. Aguarde alguns minutos e tente novamente.";
  }

  return raw || `O Discord recusou o ${label}.`;
}

async function applyGuildBotProfile(guild, options = {}) {
  if (!guild?.id || !guild.members?.editMe) {
    throw new Error("Servidor inválido para aplicar o perfil do bot.");
  }

  const config = getGuildConfig(guild.id);
  const nickname = String(config.identity.botNickname || "").trim();
  const avatarSource = String(config.identity.avatarUrl || "").trim();
  const bannerSource = String(config.identity.bannerUrl || "").trim();
  const bio = String(config.identity.bio || "").trim().slice(0, 190);
  const reason = "Customização do bot pelo /customizarobot";
  const requested = new Set(Array.isArray(options.only) && options.only.length ? options.only : ["avatar", "banner", "bio", "nickname"]);
  const result = {
    avatarApplied: false,
    bannerApplied: false,
    bioApplied: false,
    nicknameApplied: false,
    warnings: []
  };

  const visualPayload = { reason };
  let hasVisualChange = false;
  let preparedAvatar = null;
  let preparedBanner = null;

  if (requested.has("avatar")) {
    if (!avatarSource) {
      visualPayload.avatar = null;
      hasVisualChange = true;
    } else {
      try {
        const resolvedAvatar = await resolveImageSource(guild, avatarSource, "avatar");
        preparedAvatar = await fetchImageAsDataUri(resolvedAvatar, { label: "O avatar", maxBytes: 8 * 1024 * 1024 });
        visualPayload.avatar = preparedAvatar.dataUri;
        hasVisualChange = true;
      } catch (error) {
        result.warnings.push(`Avatar não aplicado: ${error.message}`);
      }
    }
  }

  if (requested.has("banner")) {
    if (!bannerSource) {
      visualPayload.banner = null;
      hasVisualChange = true;
    } else {
      try {
        const resolvedBanner = await resolveImageSource(guild, bannerSource, "banner");
        preparedBanner = await fetchImageAsDataUri(resolvedBanner, { label: "O banner", maxBytes: 10 * 1024 * 1024 });
        visualPayload.banner = preparedBanner.dataUri;
        hasVisualChange = true;
      } catch (error) {
        result.warnings.push(`Banner não aplicado: ${error.message}`);
      }
    }
  }

  if (requested.has("bio")) {
    visualPayload.bio = bio || null;
    hasVisualChange = true;
  }

  if (hasVisualChange) {
    try {
      await guild.members.editMe(visualPayload);
      if (Object.prototype.hasOwnProperty.call(visualPayload, "avatar")) result.avatarApplied = true;
      if (Object.prototype.hasOwnProperty.call(visualPayload, "banner")) result.bannerApplied = true;
      if (Object.prototype.hasOwnProperty.call(visualPayload, "bio")) result.bioApplied = true;
    } catch (error) {
      if (Object.prototype.hasOwnProperty.call(visualPayload, "avatar")) {
        result.warnings.push(`Avatar não aplicado: ${profileImageApiErrorMessage(error, preparedAvatar, "avatar")}`);
      }
      if (Object.prototype.hasOwnProperty.call(visualPayload, "banner")) {
        result.warnings.push(`Banner não aplicado: ${profileImageApiErrorMessage(error, preparedBanner, "banner")}`);
      }
      if (Object.prototype.hasOwnProperty.call(visualPayload, "bio")) {
        result.warnings.push(`Bio não aplicada: ${String(error?.rawError?.message || error?.message || "O Discord recusou a bio.")}`);
      }
    }
  }

  if (requested.has("nickname")) {
    try {
      await guild.members.editMe({ nick: nickname || null, reason });
      result.nicknameApplied = true;
    } catch (error) {
      result.warnings.push(`Nome não aplicado: ${error.message}`);
    }
  }

  const appliedAny = result.avatarApplied || result.bannerApplied || result.bioApplied || result.nicknameApplied;
  if (!appliedAny && result.warnings.length) {
    throw new Error(result.warnings.join(" • "));
  }

  return result;
}

function buildBrandedEmbed(guildId, title, options = {}) {
  const config = getGuildConfig(guildId);
  const embed = new EmbedBuilder()
    .setTitle(brandText(guildId, title))
    .setColor(hexToInt(config.theme.primary))
    .setTimestamp();

  if (options.description) embed.setDescription(brandText(guildId, options.description));
  if (options.footer !== false) {
    embed.setFooter({
      text: brandText(guildId, options.footer || config.identity.footer)
    });
  }

  return embed;
}

module.exports = {
  DEFAULT_CONFIG,
  NEXORA_COMMAND_NAME_OVERRIDES,
  MODULE_BY_COMMAND,
  getGuildConfig,
  saveGuildConfig,
  updateGuildConfig,
  resetGuildConfig,
  getSetting,
  getChannelId,
  getRoleId,
  canUseLegacyFallback,
  normalizeHex,
  hexToInt,
  brandText,
  brandPayload,
  installInteractionBranding,
  wrapChannelSend,
  wrapGuildChannels,
  patchGuildChannelFetch,
  patchMessageEdit,
  toCommandName,
  getNexoraDefaultCommandName,
  getConfiguredCommandName,
  getGuildCommandAliases,
  getGuildCommandNameMap,
  validateCommandRename,
  setGuildCommandName,
  resetGuildCommandNames,
  resolveCommandAlias,
  brandCommandJson,
  buildGuildCommandPayloads,
  shouldPublishGuildCommand,
  syncGuildCommands,
  syncGuildCommandAliases,
  renameGuildCommands,
  clearGlobalApplicationCommands,
  getCommandModule,
  isModuleEnabled,
  canCustomize,
  applyGuildBotProfile,
  buildBrandedEmbed
};
