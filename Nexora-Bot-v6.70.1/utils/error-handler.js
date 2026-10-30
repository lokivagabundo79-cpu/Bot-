const crypto = require("node:crypto");
const { MessageFlags } = require("discord.js");

const RECENT_ERRORS = [];
const MAX_RECENT_ERRORS = 120;

function createErrorId(prefix = "ERR") {
  const code = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${code}`;
}

function normalizeError(error) {
  if (error instanceof Error) return error;
  return new Error(typeof error === "string" ? error : JSON.stringify(error));
}

function sanitizeContext(context = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(context || {})) {
    if (/token|authorization|cookie|secret|password|senha|credential|webhook/i.test(String(key))) {
      safe[key] = "[REDACTED]";
      continue;
    }
    if (value === undefined) continue;
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) {
      const text = typeof value === "string" ? value.slice(0, 500) : value;
      safe[key] = text;
      continue;
    }
    try {
      safe[key] = JSON.parse(JSON.stringify(value));
    } catch {
      safe[key] = String(value).slice(0, 500);
    }
  }
  return safe;
}

function rememberError(entry) {
  RECENT_ERRORS.unshift(entry);
  if (RECENT_ERRORS.length > MAX_RECENT_ERRORS) RECENT_ERRORS.length = MAX_RECENT_ERRORS;
}

function getRecentErrors({ limit = 30, guildId = null } = {}) {
  const safeLimit = Math.max(1, Math.min(120, Number(limit) || 30));
  const gid = guildId ? String(guildId) : null;
  const rows = gid
    ? RECENT_ERRORS.filter(item => String(item.guildId || "") === gid)
    : RECENT_ERRORS;
  return rows.slice(0, safeLimit).map(item => ({ ...item }));
}

function clearRecentErrors() {
  RECENT_ERRORS.length = 0;
}

function logError(scope, error, context = {}) {
  const normalized = normalizeError(error);
  const errorId = createErrorId();
  const safeContext = sanitizeContext(context);
  const entry = {
    errorId,
    scope: String(scope || "Unknown error").slice(0, 160),
    guildId: safeContext.guildId ? String(safeContext.guildId) : null,
    userId: safeContext.userId ? String(safeContext.userId) : null,
    route: safeContext.route ? String(safeContext.route).slice(0, 300) : null,
    message: String(normalized.message || "Erro desconhecido").slice(0, 1000),
    stack: normalized.stack ? String(normalized.stack).slice(0, 6000) : null,
    context: safeContext,
    at: new Date().toISOString(),
    timestamp: Date.now()
  };

  rememberError(entry);
  console.error(`\n🚨 [${errorId}] ${scope}\n`, entry);
  return errorId;
}

async function replyWithError(interaction, errorId, message = "Ocorreu um erro ao processar essa ação.") {
  if (!interaction) return;
  const content = `❌ ${message}\n> Código do erro: \`${errorId}\``;
  const payload = { content, flags: MessageFlags.Ephemeral };

  try {
    if (interaction.deferred && !interaction.replied) {
      await interaction.editReply({ content, embeds: [], components: [] });
    } else if (interaction.replied) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
  } catch {
    // A interação pode ter expirado ou já ter sido respondida por outro fluxo.
  }
}

function installProcessErrorHandlers() {
  process.on("unhandledRejection", error => {
    logError("Unhandled promise rejection", error);
  });

  process.on("uncaughtException", error => {
    const errorId = logError("Uncaught exception", error);
    console.error(`💥 [${errorId}] O processo será encerrado para permitir reinício limpo.`);
    setTimeout(() => process.exit(1), 250).unref();
  });
}

module.exports = {
  createErrorId,
  logError,
  getRecentErrors,
  clearRecentErrors,
  replyWithError,
  installProcessErrorHandlers
};
