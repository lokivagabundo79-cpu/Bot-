const { EmbedBuilder } = require("discord.js");
const { COLORS, footer } = require("./style");

async function sendLog(guild, channelId, embed) {
  if (!channelId) return false;
  const channel = guild.channels.cache.get(channelId);
  if (!channel || !channel.isTextBased()) return false;

  try {
    await channel.send({ embeds: [embed] });
    return true;
  } catch {
    return false;
  }
}

function pointEmbed(user, staff, amount, total, reason, delinquent = false) {
  const embed = new EmbedBuilder()
    .setTitle(delinquent ? "📛 〔 DELINQUÊNCIA 〕" : "🏆 〔 PONTOS ESCOLARES 〕")
    .setDescription("Registro oficial de alteração no perfil do jogador.")
    .addFields(
      { name: "👤 Jogador", value: `${user}`, inline: true },
      { name: "📊 Total", value: `**${total} pts**`, inline: true },
      { name: "📝 Alteração", value: `**${amount > 0 ? "+" : ""}${amount} pts**`, inline: true },
      { name: "📄 Motivo", value: reason },
      { name: "👮 Responsável", value: `${staff}` }
    )
    .setColor(amount < 0 ? COLORS.danger : COLORS.success)
    .setTimestamp();

  return footer(embed);
}

function warningEmbed(user, staff, warningId, level, reason) {
  const embed = new EmbedBuilder()
    .setTitle("⚠️ 〔 NOVA ADVERTÊNCIA 〕")
    .setDescription("Uma advertência foi registrada no histórico do jogador.")
    .addFields(
      { name: "👤 Jogador", value: `${user}`, inline: true },
      { name: "⚠️ Nível", value: `**${level}/3**`, inline: true },
      { name: "🆔 Registro", value: `**#${warningId}**`, inline: true },
      { name: "📝 Motivo", value: reason },
      { name: "👮 Responsável", value: `${staff}` }
    )
    .setColor(COLORS.warning)
    .setTimestamp();

  return footer(embed);
}

module.exports = { sendLog, pointEmbed, warningEmbed };
