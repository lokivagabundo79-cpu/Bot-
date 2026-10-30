const os = require("node:os");

function bytesToMb(value) {
  return Math.round((Number(value) || 0) / 1024 / 1024);
}

function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function getRuntimeHealth(client) {
  const memory = process.memoryUsage();
  const ping = Number(client?.ws?.ping);

  return {
    uptime: formatDuration(process.uptime()),
    uptimeSeconds: Math.floor(process.uptime()),
    ping: Number.isFinite(ping) && ping >= 0 ? Math.round(ping) : null,
    guilds: client?.guilds?.cache?.size || 0,
    usersCached: client?.users?.cache?.size || 0,
    commands: client?.commands?.size || 0,
    memoryMb: bytesToMb(memory.rss),
    heapMb: bytesToMb(memory.heapUsed),
    node: process.version,
    platform: `${os.platform()} ${os.arch()}`,
    pid: process.pid
  };
}

module.exports = {
  bytesToMb,
  formatDuration,
  getRuntimeHealth
};
