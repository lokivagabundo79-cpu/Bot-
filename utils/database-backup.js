const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("./database-path");

function backupDirectory() {
  const dbPath = resolveDatabasePath();
  const configured = String(process.env.NEXORA_DB_BACKUP_DIR || "").trim();
  return configured ? path.resolve(configured) : path.join(path.dirname(dbPath), "backups");
}

function retentionCount() {
  return Math.max(2, Math.min(100, Number(process.env.NEXORA_DB_BACKUP_RETENTION || 12) || 12));
}

function safeLabel(label) {
  return String(label || "manual").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "backup";
}

function listPhysicalBackups() {
  const dir = backupDirectory();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(name => /^nexora-.*\.db$/i.test(name))
    .map(name => {
      const fullPath = path.join(dir, name);
      const stat = fs.statSync(fullPath);
      return { name, path: fullPath, size: stat.size, createdAt: stat.mtimeMs };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

function prunePhysicalBackups() {
  const items = listPhysicalBackups();
  for (const item of items.slice(retentionCount())) {
    try { fs.unlinkSync(item.path); } catch {}
  }
}

async function createDatabaseBackup(label = "manual") {
  const source = resolveDatabasePath();
  if (!fs.existsSync(source)) return null;
  const dir = backupDirectory();
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destination = path.join(dir, `nexora-${stamp}-${safeLabel(label)}.db`);
  const db = new Database(source, { fileMustExist: true });
  db.pragma("busy_timeout = 5000");
  try {
    await db.backup(destination);
  } finally {
    db.close();
  }
  // Nunca aplique a retenção eliminando backups anteriores se o novo estiver inválido.
  try {
    const snapshot = new Database(destination, { fileMustExist:true, readonly:true });
    try {
      if (snapshot.pragma('quick_check', { simple:true }) !== 'ok')
        throw new Error('Integridade SQLite do backup falhou.');
    } finally { snapshot.close(); }
  } catch(error) {
    try { fs.unlinkSync(destination); } catch {}
    throw error;
  }
  prunePhysicalBackups();
  return { path: destination, size: fs.statSync(destination).size, createdAt: Date.now() };
}

module.exports = { backupDirectory, listPhysicalBackups, createDatabaseBackup, prunePhysicalBackups };
