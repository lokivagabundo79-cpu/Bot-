const { SlashCommandBuilder, ChannelType } = require('discord.js');
const mensagem = require('./mensagem');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mensagem-canal')
    .setDescription('Crie e publique uma mensagem personalizada em um canal.')
    .addChannelOption(option =>
      option
        .setName('canal')
        .setDescription('Canal onde a mensagem será publicada.')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true)
    ),

  async execute(interaction) {
    return mensagem.executeChannelMessage(interaction);
  }
};
