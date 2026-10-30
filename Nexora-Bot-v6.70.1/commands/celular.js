'use strict';
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
module.exports = {
  data: new SlashCommandBuilder().setName('celular').setDescription('📱 Abrir o Nexora Phone dentro do Discord.'),
  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({content:'📱 O Nexora Phone só pode ser usado dentro de um servidor com Nexora.',flags:MessageFlags.Ephemeral});
    }
    // This is supported by discord.js 14.27.0, replying with LAUNCH_ACTIVITY (12).
    // Activity MUST be enabled and its URL mappings set in Discord Developer Portal.
    if (typeof interaction.launchActivity !== 'function') {
      return interaction.reply({content:'Não foi possível abrir o celular nesta versão do Discord. Atualize o bot.',flags:MessageFlags.Ephemeral});
    }
    try { await interaction.launchActivity(); }
    catch(error) {
      console.error('[nexora-phone] launch failed:',error?.message||error);
      if(!interaction.replied&&!interaction.deferred) await interaction.reply({content:'📱 A Activity do Nexora Phone ainda não está habilitada/configurada no Developer Portal. Peça à equipe para configurar Activities → URL Mappings.',flags:MessageFlags.Ephemeral}).catch(()=>{});
    }
  }
};
