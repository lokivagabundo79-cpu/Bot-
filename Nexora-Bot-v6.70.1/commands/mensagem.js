const {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');

const { canManage, hasNexoraPermission } = require('../utils/permissions');
const { getGuildConfig } = require('../utils/guild-customization');
const { appearanceFor, moduleColor } = require('../utils/module-appearance');
const webDb = require('../systems/web/database');

const drafts = new Map();
const DRAFT_TTL = 10 * 60 * 1000;

function cleanExpiredDrafts() {
  const now = Date.now();
  for (const [id, draft] of drafts.entries()) {
    if (!draft || draft.expiresAt <= now) drafts.delete(id);
  }
}

function normalizeImageUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error('A imagem precisa ser uma URL válida.'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('A imagem precisa começar com http:// ou https://');
  return parsed.toString();
}

function colorFromGuild(guildId) {
  return moduleColor(guildId, 'messages', 'primary', 0x5865F2);
}

function buildEmbed(guildId, { title, content, imageUrl }) {
  const cfg = getGuildConfig(guildId);
  const appearance = appearanceFor(guildId, 'messages');
  const embed = new EmbedBuilder()
    .setColor(colorFromGuild(guildId))
    .setTitle(title)
    .setDescription(content);
  if (appearance.authorName) embed.setAuthor({ name: appearance.authorName.slice(0, 256) });
  embed.setFooter({ text: appearance.footer || cfg?.identity?.footer || 'Powered by Nexora' });
  if (/^https?:\/\//i.test(appearance.thumbnailUrl || '')) embed.setThumbnail(appearance.thumbnailUrl);
  if (appearance.showTimestamp !== false) embed.setTimestamp();
  if (imageUrl) embed.setImage(imageUrl);
  else if (/^https?:\/\//i.test(appearance.bannerUrl || '')) embed.setImage(appearance.bannerUrl);
  return embed;
}

function canPublish(interaction) {
  if (!interaction?.guild || !interaction?.user) return false;
  if (String(interaction.guild.ownerId) === String(interaction.user.id)) return true;
  if (canManage(interaction.member) || hasNexoraPermission(interaction.member, "messages.send")) return true;
  const team = webDb.getGuildTeamMember(interaction.guildId, interaction.user.id);
  return Boolean(team?.active && Array.isArray(team.permissions) && team.permissions.includes('messages'));
}

function canBotSend(channel, guild) {
  const me = guild.members.me;
  const permissions = channel.permissionsFor?.(me);
  return Boolean(
    permissions?.has(PermissionFlagsBits.ViewChannel) &&
    permissions?.has(PermissionFlagsBits.SendMessages) &&
    permissions?.has(PermissionFlagsBits.EmbedLinks)
  );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mensagem')
    .setDescription('Crie e envie uma mensagem personalizada pelo Nexora.')
    .addChannelOption(option =>
      option
        .setName('canal')
        .setDescription('Canal onde a mensagem será publicada.')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true)
    ),

  async execute(interaction) {
    if (!interaction.guild || !interaction.member) {
      return interaction.reply({ content: '❌ Use este comando dentro de um servidor.', flags: MessageFlags.Ephemeral });
    }

    if (!canPublish(interaction)) {
      return interaction.reply({ content: '❌ Você não tem permissão para publicar mensagens pelo Nexora.', flags: MessageFlags.Ephemeral });
    }

    const channel = interaction.options.getChannel('canal', true);
    if (!channel?.isTextBased?.() || typeof channel.send !== 'function') {
      return interaction.reply({ content: '❌ Escolha um canal de texto válido.', flags: MessageFlags.Ephemeral });
    }

    if (!canBotSend(channel, interaction.guild)) {
      return interaction.reply({
        content: '❌ Eu preciso das permissões **Ver canal**, **Enviar mensagens** e **Incorporar links** nesse canal.',
        flags: MessageFlags.Ephemeral
      });
    }

    const modal = new ModalBuilder()
      .setCustomId(`mensagem:create:${channel.id}`)
      .setTitle('Nova mensagem');

    const title = new TextInputBuilder()
      .setCustomId('mensagem_title')
      .setLabel('Título')
      .setPlaceholder('Ex.: 🚀 Novidades da Nexora')
      .setStyle(TextInputStyle.Short)
      .setMaxLength(256)
      .setRequired(true);

    const content = new TextInputBuilder()
      .setCustomId('mensagem_content')
      .setLabel('Conteúdo')
      .setPlaceholder('Escreva a mensagem que será publicada...')
      .setStyle(TextInputStyle.Paragraph)
      .setMaxLength(4000)
      .setRequired(true);

    const image = new TextInputBuilder()
      .setCustomId('mensagem_image')
      .setLabel('Imagem / GIF (opcional)')
      .setPlaceholder('https://...')
      .setStyle(TextInputStyle.Short)
      .setMaxLength(2000)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder().addComponents(title),
      new ActionRowBuilder().addComponents(content),
      new ActionRowBuilder().addComponents(image)
    );

    return interaction.showModal(modal);
  },

  async handleModal(interaction) {
    if (!interaction.customId?.startsWith('mensagem:create:')) return false;
    if (!interaction.guild || !canPublish(interaction)) {
      await interaction.reply({ content: '❌ Você não tem permissão para usar esta função.', flags: MessageFlags.Ephemeral });
      return true;
    }

    cleanExpiredDrafts();

    const channelId = interaction.customId.split(':')[2];
    const channel = interaction.guild.channels.cache.get(channelId);
    if (!channel?.isTextBased?.() || typeof channel.send !== 'function' || !canBotSend(channel, interaction.guild)) {
      await interaction.reply({ content: '❌ O canal escolhido não está mais disponível para envio.', flags: MessageFlags.Ephemeral });
      return true;
    }

    const title = interaction.fields.getTextInputValue('mensagem_title').trim();
    const content = interaction.fields.getTextInputValue('mensagem_content').trim();
    let imageUrl = '';
    try {
      imageUrl = normalizeImageUrl(interaction.fields.getTextInputValue('mensagem_image'));
    } catch (error) {
      await interaction.reply({ content: `❌ ${error.message}`, flags: MessageFlags.Ephemeral });
      return true;
    }

    if (!title || !content) {
      await interaction.reply({ content: '❌ Título e conteúdo são obrigatórios.', flags: MessageFlags.Ephemeral });
      return true;
    }

    const draftId = `${interaction.user.id}-${Date.now().toString(36)}`;
    drafts.set(draftId, {
      guildId: interaction.guildId,
      userId: interaction.user.id,
      channelId,
      title,
      content,
      imageUrl,
      expiresAt: Date.now() + DRAFT_TTL
    });

    await interaction.reply({
      content: `**Prévia da mensagem** • destino: <#${channelId}>`,
      embeds: [buildEmbed(interaction.guildId, { title, content, imageUrl })],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`mensagem:send:${draftId}`).setLabel('Enviar mensagem').setEmoji('📨').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`mensagem:cancel:${draftId}`).setLabel('Cancelar').setStyle(ButtonStyle.Secondary)
        )
      ],
      flags: MessageFlags.Ephemeral
    });
    return true;
  },

  async handleButton(interaction) {
    if (!interaction.customId?.startsWith('mensagem:send:') && !interaction.customId?.startsWith('mensagem:cancel:')) return false;
    cleanExpiredDrafts();

    const [, action, draftId] = interaction.customId.split(':');
    const draft = drafts.get(draftId);
    if (!draft || draft.expiresAt <= Date.now()) {
      drafts.delete(draftId);
      await interaction.update({ content: '⌛ Esta prévia expirou. Use `/mensagem` novamente.', embeds: [], components: [] }).catch(() => null);
      return true;
    }

    if (String(draft.userId) !== String(interaction.user.id) || String(draft.guildId) !== String(interaction.guildId)) {
      await interaction.reply({ content: '❌ Esta prévia pertence a outra pessoa.', flags: MessageFlags.Ephemeral }).catch(() => null);
      return true;
    }

    if (action === 'cancel') {
      drafts.delete(draftId);
      await interaction.update({ content: '✅ Envio cancelado.', embeds: [], components: [] });
      return true;
    }

    const channel = interaction.guild.channels.cache.get(draft.channelId);
    if (!channel?.isTextBased?.() || typeof channel.send !== 'function' || !canBotSend(channel, interaction.guild)) {
      drafts.delete(draftId);
      await interaction.update({ content: '❌ Não consigo mais enviar nesse canal. Confira minhas permissões.', embeds: [], components: [] });
      return true;
    }

    await interaction.deferUpdate();
    try {
      const sent = await channel.send({ embeds: [buildEmbed(interaction.guildId, draft)] });
      webDb.addGuildAudit({ guildId: interaction.guildId, actorId: interaction.user.id, action: 'messages.send', details: { channelId: channel.id, messageId: sent.id, title: draft.title, source: 'discord_command' } });
      drafts.delete(draftId);
      await interaction.editReply({
        content: `✅ Mensagem enviada em <#${channel.id}>. [Abrir mensagem](${sent.url})`,
        embeds: [],
        components: []
      });
    } catch (error) {
      console.error('[mensagem] Falha ao enviar:', error);
      await interaction.editReply({ content: '❌ Não consegui enviar a mensagem. Confira as permissões do Nexora.', embeds: [], components: [] });
    }
    return true;
  }
};
