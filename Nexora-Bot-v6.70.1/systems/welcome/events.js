const { Events } = require("discord.js");
const { handleMemberJoin, handleMemberLeave } = require("./service");

function registerWelcomeEvents(client) {
  client.on(Events.GuildMemberAdd, member => {
    handleMemberJoin(member).catch(error => {
      console.error("❌ Nexora boas-vindas:", error);
    });
  });

  client.on(Events.GuildMemberRemove, member => {
    handleMemberLeave(member).catch(error => {
      console.error("❌ Nexora saída:", error);
    });
  });
}

module.exports = { registerWelcomeEvents };
