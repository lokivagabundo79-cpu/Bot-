const { Events } = require("discord.js");
const { handleAutoRole } = require("./service");
const { handleMemberJoin, handleMemberLeave } = require("../welcome/service");

function registerNexoraHubEvents(client) {
  client.on(Events.GuildMemberAdd, async member => {
    await handleAutoRole(member).catch(error => {
      console.error("❌ Nexora autorole:", error);
    });
    await handleMemberJoin(member).catch(error => {
      console.error("❌ Nexora boas-vindas:", error);
    });
  });

  client.on(Events.GuildMemberRemove, async member => {
    await handleMemberLeave(member).catch(error => {
      console.error("❌ Nexora saída:", error);
    });
  });
}

module.exports = {
  registerNexoraHubEvents
};
