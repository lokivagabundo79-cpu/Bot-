function parseHttpUrl(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url;
  } catch {
    return null;
  }
}

function isDiscordCdnHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'cdn.discordapp.com' ||
    host === 'media.discordapp.net' ||
    host.endsWith('.discordapp.com') ||
    host.endsWith('.discordapp.net');
}

function isExpiredDiscordCdnUrl(value, nowMs = Date.now()) {
  const url = parseHttpUrl(value);
  if (!url || !isDiscordCdnHost(url.hostname)) return false;

  // URLs de anexos recentes do Discord podem ser assinadas com `ex` em
  // timestamp hexadecimal. Depois desse instante o embed mostra
  // "Falha ao carregar a imagem". Não renderizamos links já expirados.
  const rawExpiry = url.searchParams.get('ex');
  if (!rawExpiry || !/^[0-9a-f]+$/i.test(rawExpiry)) return false;

  const expirySeconds = Number.parseInt(rawExpiry, 16);
  if (!Number.isFinite(expirySeconds)) return false;
  return expirySeconds * 1000 <= Number(nowMs);
}

function safeImageUrl(value) {
  const url = parseHttpUrl(value);
  if (!url) return null;
  if (isExpiredDiscordCdnUrl(url.toString())) return null;
  return url.toString();
}

module.exports = {
  parseHttpUrl,
  isExpiredDiscordCdnUrl,
  safeImageUrl
};
