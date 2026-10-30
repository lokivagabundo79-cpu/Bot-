const { ChannelType } = require("discord.js");

// Resolve recursos já existentes antes de criar qualquer coisa nova.
// A regra é propositalmente conservadora: só reaproveita nomes equivalentes
// e, quando existem vários candidatos, prefere o pai esperado / nome exato.
function normalizeResourceName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\uFE0E\uFE0F]/g, "")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[【】\[\](){}<>「」『』]/g, " ")
    .replace(/[・•·|┃│┆┊╭╰├└┌┐┘┬┴┼—–_./\\:;,+*=~`'"!?@#$%^&]+/g, " ")
    .replace(/[-]+/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function acceptableChannelType(channel, expectedType, fallbackType = null) {
  if (!channel) return false;
  const types = [expectedType, fallbackType].filter(value => value !== null && value !== undefined);
  return types.some(type => {
    if (type === ChannelType.GuildText) {
      return channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement;
    }
    return channel.type === type;
  });
}

function namesForDefinition(def = {}) {
  const names = [def.name, ...(Array.isArray(def.aliases) ? def.aliases : [])]
    .map(String)
    .filter(Boolean);
  const normalized = [...new Set(names.map(normalizeResourceName).filter(Boolean))];
  return { raw: names, normalized };
}

function scoreName(candidateName, def = {}) {
  const raw = String(candidateName || "");
  const { raw: rawNames, normalized } = namesForDefinition(def);
  if (rawNames.some(name => raw === name)) return 120;

  const value = normalizeResourceName(raw);
  if (!value) return 0;
  if (normalized.includes(value)) return 100;

  // Só aceita prefixos quando explicitamente informado (ex.: RP Status muda
  // de OFFLINE para RP LIVRE sem que o instalador crie outro canal).
  const prefixAliases = (def.prefixAliases || []).map(normalizeResourceName).filter(Boolean);
  if (prefixAliases.some(alias => value === alias || value.startsWith(`${alias} `))) return 90;
  return 0;
}

function chooseBest(candidates, { parentId = null } = {}) {
  if (!candidates.length) return null;
  return candidates
    .slice()
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aParent = parentId && a.resource.parentId === parentId ? 1 : 0;
      const bParent = parentId && b.resource.parentId === parentId ? 1 : 0;
      if (bParent !== aParent) return bParent - aParent;
      const aCreated = Number(a.resource.createdTimestamp || 0);
      const bCreated = Number(b.resource.createdTimestamp || 0);
      return aCreated - bCreated;
    })[0]?.resource || null;
}

function findEquivalentChannel(guild, def = {}, { parentId = null, allowAnyParent = true } = {}) {
  if (!guild?.channels?.cache) return null;
  const candidates = [];
  for (const channel of guild.channels.cache.values()) {
    if (channel?.isThread?.()) continue;
    const expectedType = def.type === undefined ? ChannelType.GuildCategory : def.type;
    if (!acceptableChannelType(channel, expectedType, def.fallbackType)) continue;
    const score = scoreName(channel.name, def);
    if (!score) continue;
    if (!allowAnyParent && parentId && channel.parentId !== parentId) continue;
    candidates.push({ resource: channel, score: score + (parentId && channel.parentId === parentId ? 15 : 0) });
  }
  return chooseBest(candidates, { parentId });
}

function findEquivalentRole(guild, def = {}) {
  if (!guild?.roles?.cache) return null;
  const candidates = [];
  for (const role of guild.roles.cache.values()) {
    if (!role || role.id === guild.id || role.managed) continue;
    const score = scoreName(role.name, def);
    if (score) candidates.push({ resource: role, score });
  }
  return chooseBest(candidates);
}

function findTextChannelByAliases(guild, aliases = []) {
  if (!guild?.channels?.cache) return null;
  const def = { name: aliases[0] || "", aliases: aliases.slice(1) };
  const candidates = [];
  for (const channel of guild.channels.cache.values()) {
    if (!channel?.isTextBased?.() || typeof channel.send !== "function" || channel.isThread?.()) continue;
    if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) continue;
    const score = scoreName(channel.name, def);
    if (score) candidates.push({ resource: channel, score });
  }
  return chooseBest(candidates);
}

module.exports = {
  normalizeResourceName,
  acceptableChannelType,
  scoreName,
  findEquivalentChannel,
  findEquivalentRole,
  findTextChannelByAliases
};
