// Backup fisico independente das politicas individuais de cada servidor.
'use strict';
function retentionHours(value) {
  const hours = Number(value);
  return Number.isFinite(hours) && hours >= 1 ? Math.min(168, Math.floor(hours)) : 6;
}
function physicalBackupDue(backups, now = Date.now(), hours = 6) {
  const records = Array.isArray(backups) ? backups : [];
  const newest = Math.max(0, ...records.map(row => Number(row?.createdAt || 0)).filter(Number.isFinite));
  return !newest || now - newest >= retentionHours(hours) * 3600000;
}
module.exports = { retentionHours, physicalBackupDue };
