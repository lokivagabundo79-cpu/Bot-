// Endereco IP original SOMENTE quando a chamada chega pelo proxy autenticado.
// Nunca confie em x-forwarded-for ou x-nexora-client-ip de uma chamada direta.
'use strict';
const { isIP } = require('node:net');
function normalizedIp(value) {
  if (typeof value !== 'string') return null;
  const ip = value.trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  return ip.length <= 45 && isIP(ip) ? ip : null;
}
function clientIpFromRequest(req, proxyAuthenticated) {
  if (proxyAuthenticated) {
    const trustedIp = normalizedIp(req.headers?.['x-nexora-client-ip']);
    if (trustedIp) return trustedIp;
  }
  return normalizedIp(req.socket?.remoteAddress) || 'unknown';
}
module.exports = { normalizedIp, clientIpFromRequest };
