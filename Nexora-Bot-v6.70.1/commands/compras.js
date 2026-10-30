const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const purchases = require('../systems/web/purchases');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('compras')
    .setDescription('Sistema interno de contratações do Nexora.'),
  skipGlobalLog: true,
  async execute(interaction) {
    await interaction.reply({
      content: 'ℹ️ As contratações são iniciadas pelo site oficial do Nexora.',
      flags: MessageFlags.Ephemeral
    });
  },
  async handleButton(interaction) {
    const id = String(interaction.customId || '');
    if (id.startsWith('nexora_purchase_approve:')) {
      return purchases.approvePurchase(interaction, id.split(':')[1]);
    }
    if (id.startsWith('nexora_purchase_reject:')) {
      return purchases.rejectPurchase(interaction, id.split(':')[1]);
    }
    return false;
  }
};
