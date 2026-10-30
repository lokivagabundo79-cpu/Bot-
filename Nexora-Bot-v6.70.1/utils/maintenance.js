const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('./database-path');
const { createDatabaseBackup, prunePhysicalBackups } = require('./database-backup');

let timer = null;
let lastBackupAt = 0;
let lastCheckAt = 0;
let lastHealth = { ok:true, quickCheck:'unknown', checkedAt:0 };

function quickCheck() {
  const db = new Database(resolveDatabasePath());
  db.pragma('busy_timeout = 5000');
  try {
    const row = db.prepare('PRAGMA quick_check').get();
    const value = String(Object.values(row || {})[0] || 'unknown');
    lastHealth = { ok:value.toLowerCase() === 'ok', quickCheck:value, checkedAt:Date.now() };
  } catch (error) {
    lastHealth = { ok:false, quickCheck:String(error?.message || error).slice(0,240), checkedAt:Date.now() };
  } finally {
    db.close();
  }
  return lastHealth;
}

async function maintenanceTick({ forceBackup = false } = {}) {
  const now = Date.now();
  if (!lastCheckAt || now - lastCheckAt >= 30 * 60_000) {
    lastCheckAt = now;
    quickCheck();
  }
  const intervalHours = Math.max(1, Math.min(48, Number(process.env.NEXORA_DB_AUTO_BACKUP_HOURS || 6) || 6));
  if (forceBackup || !lastBackupAt || now - lastBackupAt >= intervalHours * 3600_000) {
    try {
      await createDatabaseBackup('auto');
      lastBackupAt = now;
      prunePhysicalBackups();
    } catch (error) {
      console.error('⚠️ Nexora Maintenance: backup automático falhou:', error?.message || error);
    }
  }
  return { lastBackupAt, lastCheckAt, health:lastHealth };
}

function startMaintenanceWorker() {
  if (timer) return timer;
  maintenanceTick({ forceBackup:false }).catch(()=>null);
  timer = setInterval(() => maintenanceTick().catch(()=>null), 10 * 60_000);
  timer.unref?.();
  return timer;
}

function maintenanceStatus() {
  return { running:Boolean(timer), lastBackupAt, lastCheckAt, health:lastHealth };
}

module.exports = { quickCheck, maintenanceTick, startMaintenanceWorker, maintenanceStatus };
