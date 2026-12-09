const { EmbedBuilder } = require("discord.js");
const policeDb = require("./database");
const { getRoleId, getChannelId, getGuildConfig, hexToInt } = require("../../utils/guild-customization");
const { sendLog } = require("../../utils/logs");

let registered = false;
let timer = null;

async function removePrisonerRole(guild, userId) {
  const roleId = getRoleId(guild.id, "prisoner", null);
  if (!roleId) return true;
  const member = await guild.members.fetch(String(userId)).catch(() => null);
  if (!member || !member.roles.cache.has(roleId)) return true;
  await member.roles.remove(roleId, "Tempo de prisão encerrado").catch(() => null);
  return true;
}

async function processExpired(client) {
  const expired = policeDb.getExpiredArrests(Date.now());
  for (const arrest of expired) {
    const guild = client.guilds.cache.get(String(arrest.guild_id));
    if (!guild) continue;

    policeDb.releaseArrestById(arrest.id, "system", "Tempo de prisão cumprido automaticamente");
    await removePrisonerRole(guild, arrest.user_id);

    const cfg = getGuildConfig(guild.id);
    const embed = new EmbedBuilder()
      .setTitle("🔓 Prisão encerrada automaticamente")
      .setDescription(`<@${arrest.user_id}> cumpriu o tempo definido na prisão.`)
      .addFields(
        { name: "🆔 Prisão", value: `#${arrest.id}`, inline: true },
        { name: "⏱️ Duração", value: `${arrest.duration_minutes} min`, inline: true },
        { name: "📍 Cela", value: arrest.cell || "Não informada", inline: true }
      )
      .setColor(hexToInt(cfg.theme?.primary, 0x57F287))
      .setTimestamp();

    const arrestsChannelId = getChannelId(guild.id, "police_arrests", null);
    const arrestsChannel = arrestsChannelId
      ? (guild.channels.cache.get(String(arrestsChannelId)) || await guild.channels.fetch(String(arrestsChannelId)).catch(() => null))
      : null;
    if (arrestsChannel?.isTextBased?.()) {
      await arrestsChannel.send({ embeds: [embed] }).catch(() => null);
    }

    const logsChannelId = getChannelId(guild.id, "police_logs", getChannelId(guild.id, "logs", null));
    if (!arrestsChannelId || String(logsChannelId || "") !== String(arrestsChannelId)) {
      await sendLog(guild, logsChannelId, embed);
    }

    const member = await guild.members.fetch(String(arrest.user_id)).catch(() => null);
    await member?.send({
      content: `🔓 Seu tempo de prisão no **${guild.name}** foi encerrado automaticamente.`
    }).catch(() => null);
  }
}

function registerPoliceSystem(client) {
  if (registered) return;
  registered = true;

  client.once("ready", async () => {
    await processExpired(client).catch(error => console.error("[policia] Falha ao processar prisões vencidas:", error));
    timer = setInterval(() => {
      processExpired(client).catch(error => console.error("[policia] Falha ao processar prisões vencidas:", error));
    }, 60_000);
    timer.unref?.();
  });
}

module.exports = { registerPoliceSystem, processExpired };
