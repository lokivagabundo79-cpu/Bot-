const { EmbedBuilder } = require("discord.js");
const { canManage, hasNexoraPermission } = require("../../utils/permissions");
const {
  getChannelId,
  getGuildConfig,
  getRoleId,
  hexToInt
} = require("../../utils/guild-customization");

function canManageSocial(member, guildId) {
  if (canManage(member) || hasNexoraPermission(member, "kurogram.manage")) return true;

  const roles = member?.roles?.cache;
  if (!roles) return false;

  const configured = getRoleId(guildId, "social_admin", null);
  if (configured && roles.has(configured)) return true;

  return false;
}

function socialLogChannelId(guildId) {
  return getChannelId(
    guildId,
    "social_logs",
    getChannelId(guildId, "logs", null)
  );
}

async function sendKurogramAdminLog(
  guild,
  {
    action,
    staff,
    targetId = null,
    details = [],
    color = null
  } = {}
) {
  if (!guild?.id || !action) return false;

  const channelId = socialLogChannelId(guild.id);
  if (!channelId) return false;

  const channel = guild.channels.cache.get(channelId) ||
    await guild.channels.fetch(channelId).catch(() => null);

  if (!channel?.isTextBased?.()) return false;

  const cfg = getGuildConfig(guild.id);
  const lines = [
    `👮 **Responsável:** ${staff ? `${staff}` : "Desconhecido"}`,
    targetId ? `👤 **Perfil:** <@${targetId}>` : null,
    ...details.filter(Boolean)
  ].filter(Boolean);

  const embed = new EmbedBuilder()
    .setColor(color ?? hexToInt(cfg.theme?.primary, 0xF4A7B9))
    .setTitle(`📱・${action}`)
    .setDescription(lines.join("\n"))
    .setFooter({
      text: `${cfg.labels?.social || "Kurogram"} • Log administrativo`
    })
    .setTimestamp();

  return channel.send({ embeds: [embed] })
    .then(() => true)
    .catch(() => false);
}

module.exports = {
  canManageSocial,
  socialLogChannelId,
  sendKurogramAdminLog
};
