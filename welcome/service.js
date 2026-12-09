const { EmbedBuilder, PermissionFlagsBits } = require("discord.js");
const { getGuildConfig, updateGuildConfig, isModuleEnabled } = require("../../utils/guild-customization");
const { findTextChannelByAliases } = require("../../utils/resource-resolver");

function parseHex(value, fallback = 0x5865F2) {
  const raw = String(value || "").trim().replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(raw) ? parseInt(raw, 16) : fallback;
}

function formatTemplate(template, member, { leaving = false } = {}) {
  const guild = member.guild;
  const user = member.user;
  const replacements = {
    "{mention}": `<@${user.id}>`,
    "{user}": leaving ? user.username : `<@${user.id}>`,
    "{username}": user.username,
    "{displayname}": member.displayName || user.globalName || user.username,
    "{server}": guild.name,
    "{members}": String(guild.memberCount),
    "{memberCount}": String(guild.memberCount),
    "{id}": user.id
  };

  let output = String(template || "");
  for (const [key, value] of Object.entries(replacements)) {
    output = output.split(key).join(String(value));
  }
  return output.slice(0, 4000);
}

function getSendableChannel(guild, id) {
  if (!id) return null;
  const channel = guild.channels.cache.get(String(id));
  if (!channel?.isTextBased?.() || typeof channel.send !== "function") return null;

  const me = guild.members.me;
  if (me && channel.permissionsFor?.(me)) {
    const perms = channel.permissionsFor(me);
    if (!perms?.has(PermissionFlagsBits.ViewChannel) || !perms?.has(PermissionFlagsBits.SendMessages)) return null;
  }
  return channel;
}

const WELCOME_ALIASES = [
  "bem-vindos", "boas-vindas", "boas vindas", "bem vindo", "bem-vindo",
  "welcome", "entrada", "chegadas"
];
const LEAVE_ALIASES = [
  "saidas", "saída", "saida", "despedidas", "despedida", "adeus", "leave"
];

function findPreferredChannel(guild, cfg, type) {
  const ws = cfg?.welcomeSystem || {};
  const requested = type === "welcome" ? ws.welcomeChannelId : ws.leaveChannelId;
  const alternate = type === "leave" ? ws.welcomeChannelId : null;
  const discovered = type === "welcome"
    ? findTextChannelByAliases(guild, WELCOME_ALIASES)
    : findTextChannelByAliases(guild, LEAVE_ALIASES);
  return getSendableChannel(guild, requested)
    || getSendableChannel(guild, discovered?.id)
    || getSendableChannel(guild, alternate)
    || getSendableChannel(guild, guild.systemChannelId);
}

function resolveChannel(guild, cfg, type) {
  return findPreferredChannel(guild, cfg, type);
}

function buildMemberEmbed(member, type, { test = false } = {}) {
  const cfg = getGuildConfig(member.guild.id);
  const ws = cfg.welcomeSystem || {};
  const leaving = type === "leave";
  const titleTemplate = leaving ? ws.leaveTitle : ws.welcomeTitle;
  const messageTemplate = leaving ? ws.leaveMessage : ws.welcomeMessage;
  const title = formatTemplate(titleTemplate || (leaving ? "👋 Até mais!" : "👋 Bem-vindo(a)!"), member, { leaving });
  const description = formatTemplate(
    messageTemplate || (leaving
      ? "**{username}** saiu de **{server}**. Agora somos **{members}** membros."
      : "Bem-vindo(a), {mention}, ao **{server}**! Você é o membro **#{members}**."),
    member,
    { leaving }
  );

  const color = leaving ? (ws.leaveColor || cfg.theme?.error || cfg.theme?.primary) : (ws.welcomeColor || cfg.theme?.primary);
  const footer = leaving ? (ws.leaveFooter || cfg.identity?.footer || "Powered by Nexora") : (ws.welcomeFooter || cfg.identity?.footer || "Powered by Nexora");
  const embed = new EmbedBuilder()
    .setColor(parseHex(color))
    .setTitle((test ? "🧪 TESTE • " : "") + title.slice(0, test ? 244 : 256))
    .setDescription(description || "—")
    .setFooter({ text: String(footer).slice(0, 2048) });

  const showAvatar = leaving ? ws.leaveShowAvatar !== false : ws.welcomeShowAvatar !== false;
  const customThumb = String(leaving ? ws.leaveThumbnailUrl : ws.welcomeThumbnailUrl || '').trim();
  if (/^https?:\/\//i.test(customThumb)) embed.setThumbnail(customThumb);
  else if (showAvatar) embed.setThumbnail(member.user.displayAvatarURL({ size: 256 }));

  const banner = String(
    leaving
      ? (ws.leaveBannerUrl || ws.bannerUrl || "")
      : (ws.welcomeBannerUrl || ws.bannerUrl || "")
  ).trim();
  if (/^https?:\/\//i.test(banner)) embed.setImage(banner);
  if (ws.showTimestamp !== false) embed.setTimestamp();
  return embed;
}

async function sendMemberMessage(member, type, options = {}) {
  if (!member?.guild || member.user?.bot) return { ok: false, skipped: "bot_or_invalid" };

  const cfg = getGuildConfig(member.guild.id);
  const ws = cfg.welcomeSystem || {};
  const enabled = type === "welcome" ? ws.welcomeEnabled === true : ws.leaveEnabled === true;
  if ((!isModuleEnabled(member.guild.id, "welcome") || !enabled) && !options.force) return { ok: false, skipped: "disabled" };

  const channel = resolveChannel(member.guild, cfg, type);
  if (!channel) return { ok: false, skipped: "channel_missing" };

  // Se o servidor já possuía um canal convencional de entrada/saída, adota o
  // canal encontrado automaticamente. Assim o painel passa a refletir a escolha
  // sem obrigar o dono a configurar algo que já existia.
  const field = type === "welcome" ? "welcomeChannelId" : "leaveChannelId";
  const currentId = cfg.welcomeSystem?.[field];
  if (!currentId && channel.id !== member.guild.systemChannelId) {
    updateGuildConfig(member.guild.id, { welcomeSystem: { [field]: channel.id } });
  }

  const content = type === "welcome" && ws.welcomePingUser !== false ? `<@${member.user.id}>` : undefined;
  await channel.send({
    content,
    embeds: [buildMemberEmbed(member, type, options)],
    allowedMentions: content ? { users: [member.user.id], parse: [] } : { parse: [] }
  });
  return { ok: true, channelId: channel.id };
}

async function handleMemberJoin(member) {
  const result = await sendMemberMessage(member, "welcome");
  try {
    const cfg = getGuildConfig(member.guild.id);
    const ws = cfg.welcomeSystem || {};
    if (isModuleEnabled(member.guild.id, "welcome") && ws.welcomeEnabled === true && ws.welcomeDmEnabled === true && !member.user?.bot) {
      const text = formatTemplate(ws.welcomeDmMessage || "Bem-vindo(a) ao **{server}**!", member).slice(0, 1900);
      if (text) await member.send({ content: text }).catch(() => null);
    }
  } catch {}
  return result;
}

async function handleMemberLeave(member) {
  return sendMemberMessage(member, "leave");
}

module.exports = {
  formatTemplate,
  buildMemberEmbed,
  findPreferredChannel,
  sendMemberMessage,
  handleMemberJoin,
  handleMemberLeave
};
