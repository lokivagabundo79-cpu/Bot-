const { SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");
const base = require("./customizarbot");

// Alias legado: toda a lógica vive em customizarbot.js para impedir divergência entre os dois comandos.
module.exports = {
  ...base,
  data: new SlashCommandBuilder()
    .setName("customizarobot")
    .setDescription("Alias legado do /customizarbot.")
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
};
