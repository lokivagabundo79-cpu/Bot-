'use strict';
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');
const { validateAppearance } = require('./system-editor-core');
const db = new Database(resolveDatabasePath());
db.pragma('busy_timeout = 5000');
db.pragma('journal_mode = WAL');
db.exec(`
 CREATE TABLE IF NOT EXISTS nexora_editor_drafts (
   guild_id TEXT NOT NULL, module_key TEXT NOT NULL, actor_id TEXT NOT NULL,
   appearance_json TEXT NOT NULL, base_hash TEXT NOT NULL, updated_at INTEGER NOT NULL,
   PRIMARY KEY (guild_id, module_key, actor_id)
 );
 CREATE TABLE IF NOT EXISTS nexora_editor_versions (
   guild_id TEXT NOT NULL, module_key TEXT NOT NULL, version INTEGER NOT NULL,
   appearance_json TEXT NOT NULL, actor_id TEXT NOT NULL, created_at INTEGER NOT NULL,
   action TEXT NOT NULL DEFAULT 'publish',
   PRIMARY KEY (guild_id, module_key, version)
 );
 CREATE INDEX IF NOT EXISTS idx_nexora_editor_versions_recent
   ON nexora_editor_versions(guild_id, module_key, created_at DESC);
`);
const readDraft = db.prepare('SELECT * FROM nexora_editor_drafts WHERE guild_id = ? AND module_key = ? AND actor_id = ?');
const listVersion = db.prepare('SELECT version, appearance_json, actor_id, created_at, action FROM nexora_editor_versions WHERE guild_id = ? AND module_key = ? ORDER BY version DESC LIMIT 25');
const getVersion = db.prepare('SELECT appearance_json FROM nexora_editor_versions WHERE guild_id = ? AND module_key = ? AND version = ?');
const latestVersion = db.prepare('SELECT MAX(version) AS version FROM nexora_editor_versions WHERE guild_id = ? AND module_key = ?');
function draft(guildId, moduleKey, actorId) {
  const row = readDraft.get(String(guildId), String(moduleKey), String(actorId));
  if (!row) return null;
  return { appearance: JSON.parse(row.appearance_json), baseHash: row.base_hash, updatedAt: row.updated_at };
}
function saveDraft(guildId, moduleKey, actorId, appearance, baseHash) {
  const clean = validateAppearance(appearance);
  db.prepare(`INSERT INTO nexora_editor_drafts (guild_id, module_key, actor_id, appearance_json, base_hash, updated_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(guild_id,module_key,actor_id) DO UPDATE SET
      appearance_json=excluded.appearance_json,base_hash=excluded.base_hash,updated_at=excluded.updated_at`)
    .run(String(guildId),String(moduleKey),String(actorId),JSON.stringify(clean),String(baseHash),Date.now());
  return draft(guildId,moduleKey,actorId);
}
function history(guildId, moduleKey) {
  return listVersion.all(String(guildId),String(moduleKey)).map(row => ({
    version: row.version, appearance: JSON.parse(row.appearance_json), actorId: row.actor_id,
    createdAt: row.created_at, action: row.action
  }));
}
function version(guildId, moduleKey, n) {
  const row = getVersion.get(String(guildId),String(moduleKey), Number(n));
  return row ? JSON.parse(row.appearance_json) : null;
}
function recordPublish(guildId, moduleKey, actorId, originalAppearance, appearance, action='publish') {
  return db.transaction(() => {
    const gid=String(guildId), mk=String(moduleKey), actor=String(actorId), now=Date.now();
    let latest=latestVersion.get(gid,mk).version;
    if (latest === null) {
      db.prepare('INSERT INTO nexora_editor_versions VALUES (?, ?, ?, ?, ?, ?, ?)').run(gid,mk,0,JSON.stringify(validateAppearance(originalAppearance)),actor,now,'baseline');
      latest=0;
    }
    const next=latest+1;
    db.prepare('INSERT INTO nexora_editor_versions VALUES (?, ?, ?, ?, ?, ?, ?)').run(gid,mk,next,JSON.stringify(validateAppearance(appearance)),actor,now,action);
    db.prepare('DELETE FROM nexora_editor_drafts WHERE guild_id = ? AND module_key = ? AND actor_id = ?').run(gid,mk,actor);
    return next;
  })();
}
module.exports = { draft, saveDraft, history, version, recordPublish };
