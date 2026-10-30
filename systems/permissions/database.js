const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');
const { sanitizePermissions } = require('./catalog');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_role_permissions (
  guild_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  preset TEXT NOT NULL DEFAULT 'custom',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_nexora_role_permissions_guild
ON nexora_role_permissions(guild_id, updated_at DESC);
`);

function normalize(row) {
  if (!row) return null;
  let permissions = [];
  try { permissions = JSON.parse(row.permissions_json || '[]'); } catch { permissions = []; }
  return {
    guildId: String(row.guild_id),
    roleId: String(row.role_id),
    preset: String(row.preset || 'custom'),
    permissions: sanitizePermissions(permissions),
    updatedBy: row.updated_by || null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  };
}

function getRolePermissions(guildId, roleId) {
  return normalize(db.prepare(`
    SELECT * FROM nexora_role_permissions
    WHERE guild_id = ? AND role_id = ? LIMIT 1
  `).get(String(guildId || ''), String(roleId || '')));
}

function listRolePermissions(guildId) {
  return db.prepare(`
    SELECT * FROM nexora_role_permissions
    WHERE guild_id = ? ORDER BY updated_at DESC
  `).all(String(guildId || '')).map(normalize);
}

function setRolePermissions({ guildId, roleId, permissions = [], preset = 'custom', updatedBy = null }) {
  const now = Date.now();
  const existing = db.prepare(`
    SELECT created_at FROM nexora_role_permissions
    WHERE guild_id = ? AND role_id = ? LIMIT 1
  `).get(String(guildId || ''), String(roleId || ''));
  const clean = sanitizePermissions(permissions);
  db.prepare(`
    INSERT INTO nexora_role_permissions
      (guild_id, role_id, preset, permissions_json, updated_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, role_id) DO UPDATE SET
      preset = excluded.preset,
      permissions_json = excluded.permissions_json,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `).run(
    String(guildId), String(roleId), String(preset || 'custom'), JSON.stringify(clean),
    updatedBy ? String(updatedBy) : null, Number(existing?.created_at || now), now
  );
  return getRolePermissions(guildId, roleId);
}

function removeRolePermissions(guildId, roleId) {
  return db.prepare(`DELETE FROM nexora_role_permissions WHERE guild_id = ? AND role_id = ?`)
    .run(String(guildId || ''), String(roleId || '')).changes > 0;
}

function permissionsForRoleIds(guildId, roleIds = []) {
  const ids = [...new Set((Array.isArray(roleIds) ? roleIds : []).map(String).filter(Boolean))];
  if (!ids.length) return new Set();
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT permissions_json FROM nexora_role_permissions
    WHERE guild_id = ? AND role_id IN (${placeholders})
  `).all(String(guildId || ''), ...ids);
  const result = new Set();
  for (const row of rows) {
    let values = [];
    try { values = JSON.parse(row.permissions_json || '[]'); } catch { values = []; }
    for (const permission of sanitizePermissions(values)) result.add(permission);
  }
  return result;
}

function configuredRoleIds(guildId, roleIds = []) {
  const ids = [...new Set((Array.isArray(roleIds) ? roleIds : []).map(String).filter(Boolean))];
  if (!ids.length) return new Set();
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT role_id FROM nexora_role_permissions
    WHERE guild_id = ? AND role_id IN (${placeholders})
  `).all(String(guildId || ''), ...ids);
  return new Set(rows.map(row => String(row.role_id)));
}

module.exports = {
  getRolePermissions,
  listRolePermissions,
  setRolePermissions,
  removeRolePermissions,
  permissionsForRoleIds,
  configuredRoleIds
};
