const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("../../utils/database-path");

const db = new Database(resolveDatabasePath());
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_guild_config (
  guild_id TEXT PRIMARY KEY,
  initialized INTEGER NOT NULL DEFAULT 0,
  member_role_id TEXT,
  staff_role_id TEXT,
  admin_role_id TEXT,
  vip_role_id TEXT,
  updates_role_id TEXT,
  category_id TEXT,
  bugs_channel_id TEXT,
  questions_channel_id TEXT,
  ideas_channel_id TEXT,
  suggestions_channel_id TEXT,
  features_channel_id TEXT,
  news_channel_id TEXT,
  resources_channel_id TEXT,
  logs_channel_id TEXT,
  auto_role_enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_idea_votes (
  guild_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  vote INTEGER NOT NULL CHECK (vote IN (-1, 1)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, thread_id, user_id)
);

CREATE TABLE IF NOT EXISTS nexora_setup_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  details TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_votes_thread
ON nexora_idea_votes(guild_id, thread_id);

CREATE INDEX IF NOT EXISTS idx_nexora_setup_logs_guild
ON nexora_setup_logs(guild_id, id DESC);

CREATE TABLE IF NOT EXISTS nexora_managed_resources (
  guild_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('channel', 'category', 'role')),
  resource_key TEXT NOT NULL,
  module TEXT,
  operation_id TEXT,
  created_by_nexora INTEGER NOT NULL DEFAULT 1,
  actor_id TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_nexora_managed_resources_guild
ON nexora_managed_resources(guild_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_nexora_managed_resources_module
ON nexora_managed_resources(guild_id, module);

CREATE TABLE IF NOT EXISTS nexora_undo_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  operation_id TEXT,
  actor_id TEXT,
  action_type TEXT NOT NULL,
  label TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  undone_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_nexora_undo_actions_guild
ON nexora_undo_actions(guild_id, undone_at, id DESC);
`);

// Migração compatível com bancos criados antes do CTRL Z por operação.
const managedColumns = db.prepare("PRAGMA table_info(nexora_managed_resources)").all();
if (!managedColumns.some(column => column.name === "operation_id")) {
  db.exec("ALTER TABLE nexora_managed_resources ADD COLUMN operation_id TEXT");
}
db.exec("CREATE INDEX IF NOT EXISTS idx_nexora_managed_resources_operation ON nexora_managed_resources(guild_id, operation_id)");

const getConfigStmt = db.prepare(`
  SELECT * FROM nexora_guild_config WHERE guild_id = ? LIMIT 1
`);

const upsertConfigStmt = db.prepare(`
  INSERT INTO nexora_guild_config (
    guild_id, initialized,
    member_role_id, staff_role_id, admin_role_id, vip_role_id, updates_role_id,
    category_id, bugs_channel_id, questions_channel_id, ideas_channel_id,
    suggestions_channel_id, features_channel_id, news_channel_id,
    resources_channel_id, logs_channel_id, auto_role_enabled,
    created_at, updated_at
  ) VALUES (
    @guild_id, @initialized,
    @member_role_id, @staff_role_id, @admin_role_id, @vip_role_id, @updates_role_id,
    @category_id, @bugs_channel_id, @questions_channel_id, @ideas_channel_id,
    @suggestions_channel_id, @features_channel_id, @news_channel_id,
    @resources_channel_id, @logs_channel_id, @auto_role_enabled,
    @created_at, @updated_at
  )
  ON CONFLICT(guild_id) DO UPDATE SET
    initialized = excluded.initialized,
    member_role_id = excluded.member_role_id,
    staff_role_id = excluded.staff_role_id,
    admin_role_id = excluded.admin_role_id,
    vip_role_id = excluded.vip_role_id,
    updates_role_id = excluded.updates_role_id,
    category_id = excluded.category_id,
    bugs_channel_id = excluded.bugs_channel_id,
    questions_channel_id = excluded.questions_channel_id,
    ideas_channel_id = excluded.ideas_channel_id,
    suggestions_channel_id = excluded.suggestions_channel_id,
    features_channel_id = excluded.features_channel_id,
    news_channel_id = excluded.news_channel_id,
    resources_channel_id = excluded.resources_channel_id,
    logs_channel_id = excluded.logs_channel_id,
    auto_role_enabled = excluded.auto_role_enabled,
    updated_at = excluded.updated_at
`);

const getVoteStmt = db.prepare(`
  SELECT vote FROM nexora_idea_votes
  WHERE guild_id = ? AND thread_id = ? AND user_id = ?
  LIMIT 1
`);

const upsertVoteStmt = db.prepare(`
  INSERT INTO nexora_idea_votes (guild_id, thread_id, user_id, vote, updated_at)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(guild_id, thread_id, user_id) DO UPDATE SET
    vote = excluded.vote,
    updated_at = excluded.updated_at
`);

const deleteVoteStmt = db.prepare(`
  DELETE FROM nexora_idea_votes
  WHERE guild_id = ? AND thread_id = ? AND user_id = ?
`);

const countVotesStmt = db.prepare(`
  SELECT
    COALESCE(SUM(CASE WHEN vote = 1 THEN 1 ELSE 0 END), 0) AS up,
    COALESCE(SUM(CASE WHEN vote = -1 THEN 1 ELSE 0 END), 0) AS down
  FROM nexora_idea_votes
  WHERE guild_id = ? AND thread_id = ?
`);

const addLogStmt = db.prepare(`
  INSERT INTO nexora_setup_logs (guild_id, actor_id, action, details, created_at)
  VALUES (?, ?, ?, ?, ?)
`);

const upsertManagedResourceStmt = db.prepare(`
  INSERT INTO nexora_managed_resources (
    guild_id, resource_id, resource_type, resource_key, module, operation_id,
    created_by_nexora, actor_id, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(guild_id, resource_id) DO UPDATE SET
    resource_type = excluded.resource_type,
    resource_key = excluded.resource_key,
    module = excluded.module,
    operation_id = COALESCE(excluded.operation_id, nexora_managed_resources.operation_id),
    created_by_nexora = excluded.created_by_nexora,
    actor_id = excluded.actor_id,
    created_at = excluded.created_at
`);

const listManagedResourcesStmt = db.prepare(`
  SELECT guild_id, resource_id, resource_type, resource_key, module, operation_id,
         created_by_nexora, actor_id, created_at
  FROM nexora_managed_resources
  WHERE guild_id = ? AND created_by_nexora = 1
  ORDER BY CASE resource_type WHEN 'channel' THEN 0 WHEN 'category' THEN 1 ELSE 2 END,
           created_at DESC
`);

const listManagedResourcesByOperationStmt = db.prepare(`
  SELECT guild_id, resource_id, resource_type, resource_key, module, operation_id,
         created_by_nexora, actor_id, created_at
  FROM nexora_managed_resources
  WHERE guild_id = ? AND operation_id = ? AND created_by_nexora = 1
  ORDER BY CASE resource_type WHEN 'channel' THEN 0 WHEN 'category' THEN 1 ELSE 2 END,
           created_at DESC
`);

const deleteManagedResourceStmt = db.prepare(`
  DELETE FROM nexora_managed_resources
  WHERE guild_id = ? AND resource_id = ?
`);

const clearManagedResourcesStmt = db.prepare(`
  DELETE FROM nexora_managed_resources
  WHERE guild_id = ?
`);

const addUndoActionStmt = db.prepare(`
  INSERT INTO nexora_undo_actions (
    guild_id, operation_id, actor_id, action_type, label, payload_json, created_at, undone_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
`);

const getLatestUndoActionStmt = db.prepare(`
  SELECT *
  FROM nexora_undo_actions
  WHERE guild_id = ? AND undone_at IS NULL
  ORDER BY id DESC
  LIMIT 1
`);

const markUndoActionUndoneStmt = db.prepare(`
  UPDATE nexora_undo_actions
  SET undone_at = ?
  WHERE id = ? AND guild_id = ?
`);

const markAllUndoActionsUndoneStmt = db.prepare(`
  UPDATE nexora_undo_actions
  SET undone_at = ?
  WHERE guild_id = ? AND undone_at IS NULL
`);

function getConfig(guildId) {
  if (!guildId) return null;
  return getConfigStmt.get(String(guildId)) || null;
}

function syncFromCustomization(guildId, cfg, initialized = null) {
  if (!guildId) throw new Error("guildId obrigatório");
  const now = Date.now();
  const previous = getConfig(guildId);
  const channels = cfg?.channels || {};
  const roles = cfg?.roles || {};

  const row = {
    guild_id: String(guildId),
    initialized: initialized === null
      ? Number(Boolean(cfg?.installation?.completedAt || previous?.initialized))
      : Number(Boolean(initialized)),
    member_role_id: roles.member || cfg?.autoRole?.roleId || null,
    staff_role_id: roles.staff || null,
    admin_role_id: roles.admin || null,
    vip_role_id: roles.vip || null,
    updates_role_id: roles.updates || null,
    category_id: channels.category_nexora || null,
    bugs_channel_id: channels.nexora_bugs || null,
    questions_channel_id: channels.nexora_questions || null,
    ideas_channel_id: channels.nexora_ideas || null,
    suggestions_channel_id: channels.nexora_features || null,
    features_channel_id: channels.nexora_features || null,
    news_channel_id: channels.nexora_news || null,
    resources_channel_id: channels.nexora_resources || null,
    logs_channel_id: channels.nexora_logs || null,
    auto_role_enabled: Number(cfg?.autoRole?.enabled !== false),
    created_at: Number(previous?.created_at || now),
    updated_at: now
  };

  upsertConfigStmt.run(row);
  return getConfig(guildId);
}

function getVoteCounts(guildId, threadId) {
  const row = countVotesStmt.get(String(guildId), String(threadId));
  return {
    up: Number(row?.up || 0),
    down: Number(row?.down || 0)
  };
}

function toggleVote(guildId, threadId, userId, vote) {
  const normalized = Number(vote) === -1 ? -1 : 1;
  const ids = [String(guildId), String(threadId), String(userId)];
  const current = getVoteStmt.get(...ids);
  let selected = normalized;

  if (Number(current?.vote) === normalized) {
    deleteVoteStmt.run(...ids);
    selected = 0;
  } else {
    upsertVoteStmt.run(...ids, normalized, Date.now());
  }

  return {
    selected,
    counts: getVoteCounts(guildId, threadId)
  };
}



function trackManagedResource({ guildId, resourceId, resourceType, resourceKey, module = null, operationId = null, actorId = null, createdAt = Date.now(), createdByNexora = true } = {}) {
  if (!guildId || !resourceId || !resourceType || !resourceKey) return false;
  if (!["channel", "category", "role"].includes(String(resourceType))) return false;

  upsertManagedResourceStmt.run(
    String(guildId),
    String(resourceId),
    String(resourceType),
    String(resourceKey),
    module ? String(module) : null,
    operationId ? String(operationId) : null,
    Number(Boolean(createdByNexora)),
    actorId ? String(actorId) : null,
    Number(createdAt || Date.now())
  );
  return true;
}

function listManagedResources(guildId) {
  if (!guildId) return [];
  return listManagedResourcesStmt.all(String(guildId));
}

function removeManagedResource(guildId, resourceId) {
  if (!guildId || !resourceId) return false;
  return deleteManagedResourceStmt.run(String(guildId), String(resourceId)).changes > 0;
}

function clearManagedResources(guildId) {
  if (!guildId) return 0;
  return clearManagedResourcesStmt.run(String(guildId)).changes;
}

function listManagedResourcesByOperation(guildId, operationId) {
  if (!guildId || !operationId) return [];
  return listManagedResourcesByOperationStmt.all(String(guildId), String(operationId));
}

function addUndoAction({ guildId, operationId = null, actorId = null, actionType, label, payload = {} } = {}) {
  if (!guildId || !actionType || !label) return null;
  const info = addUndoActionStmt.run(
    String(guildId),
    operationId ? String(operationId) : null,
    actorId ? String(actorId) : null,
    String(actionType).slice(0, 80),
    String(label).slice(0, 160),
    JSON.stringify(payload || {}),
    Date.now()
  );
  return Number(info.lastInsertRowid);
}

function getLatestUndoAction(guildId) {
  if (!guildId) return null;
  const row = getLatestUndoActionStmt.get(String(guildId));
  if (!row) return null;
  let payload = {};
  try { payload = JSON.parse(row.payload_json || "{}"); } catch { payload = {}; }
  return { ...row, payload };
}

function markUndoActionUndone(guildId, actionId) {
  if (!guildId || !actionId) return false;
  return markUndoActionUndoneStmt.run(Date.now(), Number(actionId), String(guildId)).changes > 0;
}

function clearUndoHistory(guildId) {
  if (!guildId) return 0;
  return markAllUndoActionsUndoneStmt.run(Date.now(), String(guildId)).changes;
}

function getHealth() {
  try {
    const quickCheck = db.pragma("quick_check", { simple: true });
    return {
      ok: String(quickCheck || "").toLowerCase() === "ok",
      quickCheck: String(quickCheck || "unknown")
    };
  } catch (error) {
    return { ok: false, quickCheck: error.message };
  }
}

function addLog(guildId, actorId, action, details = "") {
  if (!guildId || !action) return null;
  const info = addLogStmt.run(
    String(guildId),
    actorId ? String(actorId) : null,
    String(action).slice(0, 100),
    String(details || "").slice(0, 3000),
    Date.now()
  );
  return Number(info.lastInsertRowid);
}

module.exports = {
  getConfig,
  getHealth,
  syncFromCustomization,
  getVoteCounts,
  toggleVote,
  addLog,
  trackManagedResource,
  listManagedResources,
  listManagedResourcesByOperation,
  removeManagedResource,
  clearManagedResources,
  addUndoAction,
  getLatestUndoAction,
  markUndoActionUndone,
  clearUndoHistory
};
