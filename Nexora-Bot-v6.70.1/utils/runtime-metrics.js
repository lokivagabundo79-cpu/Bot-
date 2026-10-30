const MAX_SAMPLES = 1200;
const samples = [];
const counters = new Map();

function normalizeRoute(pathname = '') {
  return String(pathname || '/')
    .replace(/\b\d{15,22}\b/g, ':id')
    .replace(/\b(?:DEN|PUN|CLUBE)-?\d+\b/gi, ':code')
    .replace(/\/[0-9]+(?=\/|$)/g, '/:id')
    .slice(0, 240);
}

function recordApiRequest({ method = 'GET', pathname = '/', status = 200, durationMs = 0, error = false } = {}) {
  const route = normalizeRoute(pathname);
  const item = {
    at: Date.now(),
    method: String(method || 'GET').toUpperCase(),
    route,
    status: Number(status) || 0,
    durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
    error: Boolean(error || Number(status) >= 500)
  };
  samples.push(item);
  if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
  const key = `${item.method} ${item.route}`;
  const current = counters.get(key) || { route:item.route, method:item.method, requests:0, errors:0, totalMs:0, maxMs:0, slow:0, lastAt:0 };
  current.requests += 1;
  current.errors += item.error ? 1 : 0;
  current.totalMs += item.durationMs;
  current.maxMs = Math.max(current.maxMs, item.durationMs);
  current.slow += item.durationMs >= 5000 ? 1 : 0;
  current.lastAt = item.at;
  counters.set(key, current);
  return item;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a,b)=>a-b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((Number(p) || 0) * sorted.length) - 1));
  return sorted[index] || 0;
}

function getApiMetrics({ minutes = 30, limit = 12 } = {}) {
  const cutoff = Date.now() - Math.max(1, Number(minutes) || 30) * 60_000;
  const recent = samples.filter(item => item.at >= cutoff);
  const durations = recent.map(item => item.durationMs);
  const errors = recent.filter(item => item.error || item.status >= 500);
  const slow = recent.filter(item => item.durationMs >= 5000);
  const grouped = new Map();
  for (const item of recent) {
    const key = `${item.method} ${item.route}`;
    const row = grouped.get(key) || { method:item.method, route:item.route, requests:0, errors:0, totalMs:0, maxMs:0, slow:0 };
    row.requests += 1;
    row.errors += item.error || item.status >= 500 ? 1 : 0;
    row.totalMs += item.durationMs;
    row.maxMs = Math.max(row.maxMs, item.durationMs);
    row.slow += item.durationMs >= 5000 ? 1 : 0;
    grouped.set(key, row);
  }
  const routes = [...grouped.values()].map(row => ({
    ...row,
    avgMs: row.requests ? Math.round(row.totalMs / row.requests) : 0,
    errorRate: row.requests ? Number((row.errors / row.requests).toFixed(3)) : 0
  })).sort((a,b) => (b.maxMs - a.maxMs) || (b.errors - a.errors)).slice(0, Math.max(1, Number(limit) || 12));
  return {
    windowMinutes: Math.max(1, Number(minutes) || 30),
    requests: recent.length,
    errors: errors.length,
    slowRequests: slow.length,
    avgMs: durations.length ? Math.round(durations.reduce((a,b)=>a+b,0)/durations.length) : 0,
    p95Ms: percentile(durations, .95),
    maxMs: durations.length ? Math.max(...durations) : 0,
    routes,
    recentErrors: errors.slice(-8).reverse()
  };
}

module.exports = { recordApiRequest, getApiMetrics, normalizeRoute };
