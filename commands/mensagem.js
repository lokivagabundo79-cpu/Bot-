const { randomBytes } = require('node:crypto');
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
const dmService = require('../systems/messages/dm-service');

// Rascunhos do envio público em canal (funcionalidade original).
const drafts = new Map();
const DRAFT_TTL = 10 * 60 * 1000;

// Rascunhos do envio privado em massa. Não são persistidos: ao reiniciar o bot,
// os botões antigos expiram com segurança, sem iniciar envios não confirmados.
const dmDrafts = new Map();
const DM_DRAFT_TTL = 5 * 60 * 1000;
const dmCooldowns = new Map();
const activeBulkGuilds = new Set();
const DM_SINGLE_COOLDOWN_MS = 5 * 1000;
const DM_BULK_COOLDOWN_MS = 5 * 60 * 1000;
function cleanExpiredDrafts() {
  const now = Date.now();
  for (const [id, draft] of drafts.entries()) {
    if (!draft || draft.expiresAt <= now) drafts.delete(id);
  }
}

function cleanExpiredDmDrafts() {
  const now = Date.now();
  for (const [id, draft] of dmDrafts.entries()) {
    if (!draft || (draft.expiresAt <= now && draft.status !== 'sending')) dmDrafts.delete(id);
  }
  for (const [key, expiresAt] of dmCooldowns.entries()) {
    if (expiresAt <= now) dmCooldowns.delete(key);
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
  if (canManage(interaction.member) || hasNexoraPermission(interaction.member, 'messages.send')) return true;
  const team = webDb.getGuildTeamMember(interaction.guildId, interaction.user.id);
  return Boolean(team?.active && Array.isArray(team.permissions) && team.permissions.includes('messages'));
}

// DM é uma ação de divulgação mais sensível que publicar em canal: restringe
// estritamente ao dono, Administrador ou Gerenciar servidor.
function canSendDm(interaction) {
  if (!interaction?.guild || !interaction?.user) return false;
  if (String(interaction.guild.ownerId) === String(interaction.user.id)) return true;
  const permissions = interaction.memberPermissions || interaction.member?.permissions;
  return Boolean(
    permissions?.has?.(PermissionFlagsBits.Administrator) ||
    permissions?.has?.(PermissionFlagsBits.ManageGuild)
  );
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

function cooldownRemaining(key) {
  return Math.max(0, (dmCooldowns.get(key) || 0) - Date.now());
}

function formatDuration(milliseconds) {
  const seconds = Math.ceil(milliseconds / 1000);
  if (seconds >= 60) return `${Math.ceil(seconds / 60)} min`;
  return `${seconds}s`;
}

function recordDmAudit(guildId, actorId, action, details) {
  try {
    webDb.addGuildAudit({
      guildId,
      actorId,
      action,
      details: { ...details, source: 'discord_dm_command' }
    });
  } catch (error) {
    console.warn('[mensagem] Não foi possível registrar auditoria de DM:', error?.message || error);
  }
}

function makeDmDraftId() {
  return `${Date.now().toString(36)}-${randomBytes(5).toString('hex')}`;
}

function buildDmPreviewEmbed(draft) {
  const preview = draft.message.length > 1000
    ? `${draft.message.slice(0, 997)}...`
    : draft.message;
  return new EmbedBuilder()
    .setColor(colorFromGuild(draft.guildId))
    .setTitle('📨 Confirmar envio de mensagens privadas')
    .setDescription(preview)
    .addFields(
      { name: 'Servidor', value: draft.guildName.slice(0, 256), inline: true },
      { name: 'Cargo', value: `<@&${draft.roleId}>`, inline: true },
      { name: 'Destinatários', value: String(draft.recipientIds.length), inline: true },
      { name: 'Contas de bot ignoradas', value: String(draft.botsIgnored), inline: true },
      { name: 'Limite por operação', value: String(dmService.configuredDmMaxRecipients()), inline: true }
    )
    .setFooter({ text: 'Somente você pode confirmar ou cancelar esta operação • Powered by Nexora' })
    .setTimestamp();
}

function buildDmReportEmbed(draft, result) {
  return new EmbedBuilder()
    .setColor(result.dmUnavailable === 0 && result.otherFailures === 0 && result.notEligible === 0 ? 0x2ECC71 : 0xF1C40F)
    .setTitle('📬 Relatório de envio de DMs')
    .setDescription(`Operação concluída no servidor **${draft.guildName.slice(0, 180)}**.`)
    .addFields(
      { name: '✅ Enviadas com sucesso', value: String(result.sent), inline: true },
      { name: '🚫 DMs indisponíveis', value: String(result.dmUnavailable), inline: true },
      { name: '⚠️ Outras falhas', value: String(result.otherFailures), inline: true },
      { name: '↩️ Saíram do cargo / não disponíveis', value: String(result.notEligible), inline: true },
      { name: '🤖 Bots ignorados', value: String(draft.botsIgnored), inline: true },
      { name: '📊 Total processado', value: `${result.processed}/${draft.recipientIds.length}`, inline: true }
    )
    .setFooter({ text: 'O Nexora enviou as mensagens individualmente e sem mencionar cargos ou @everyone.' })
    .setTimestamp();
}

async function executeDmToUser(interaction) {
  const target = interaction.options.getUser('usuario', true);
  const message = interaction.options.getString('mensagem', true).trim();

  if (!message) {
    return interaction.reply({ content: '❌ Escreva o conteúdo da mensagem antes de enviar.', flags: MessageFlags.Ephemeral });
  }
  if (target.bot) {
    return interaction.reply({ content: '❌ Não é possível enviar mensagens privadas para contas de bot.', flags: MessageFlags.Ephemeral });
  }
  if (target.id === interaction.client.user?.id) {
    return interaction.reply({ content: '❌ Não é necessário enviar uma DM para o próprio Nexora.', flags: MessageFlags.Ephemeral });
  }

  const cooldownKey = `single:${interaction.guildId}:${interaction.user.id}`;
  const remaining = cooldownRemaining(cooldownKey);
  if (remaining > 0) {
    return interaction.reply({ content: `⏳ Aguarde **${formatDuration(remaining)}** antes de enviar outra DM.`, flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  dmCooldowns.set(cooldownKey, Date.now() + DM_SINGLE_COOLDOWN_MS);

  try {
    await dmService.sendDirectMessage(target, message);
    recordDmAudit(interaction.guildId, interaction.user.id, 'messages.dm.user', { targetId: target.id });
    return interaction.editReply(`✅ Mensagem enviada com sucesso para **${target.tag || target.username}**.`);
  } catch (error) {
    const code = Number(error?.code);
    if (code === 50007) {
      return interaction.editReply(`❌ Não foi possível enviar uma DM para **${target.tag || target.username}**. A pessoa pode estar com DMs desativadas ou não aceitar mensagens deste servidor.`);
    }
    console.error('[mensagem] Falha no envio de DM individual:', error);
    return interaction.editReply('❌ Não consegui enviar a mensagem. Verifique se o usuário permite DMs do servidor e tente novamente mais tarde.');
  }
}

async function executeDmToRole(interaction) {
  const role = interaction.options.getRole('cargo', true);
  const message = interaction.options.getString('mensagem', true).trim();

  if (!message) {
    return interaction.reply({ content: '❌ Escreva o conteúdo da mensagem antes de enviar.', flags: MessageFlags.Ephemeral });
  }
  if (role.id === interaction.guild.id) {
    return interaction.reply({ content: '❌ O cargo **@everyone** não pode ser usado para disparos de DM. Selecione um cargo específico.', flags: MessageFlags.Ephemeral });
  }

  const cooldownKey = `bulk:${interaction.guildId}:${interaction.user.id}`;
  const remaining = cooldownRemaining(cooldownKey);
  if (remaining > 0) {
    return interaction.reply({ content: `⏳ Você poderá iniciar outro envio em massa daqui a **${formatDuration(remaining)}**.`, flags: MessageFlags.Ephemeral });
  }
  if (activeBulkGuilds.has(interaction.guildId)) {
    return interaction.reply({ content: '⏳ Já existe um envio em massa em andamento neste servidor. Aguarde a conclusão.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let recipientIds;
  let botsIgnored;
  try {
    ({ recipientIds, botsIgnored } = await dmService.fetchRoleRecipients(interaction.guild, role.id));
  } catch (error) {
    console.error('[mensagem] Não foi possível buscar todos os membros:', error);
    return interaction.editReply(
      '❌ Não consegui carregar os membros do servidor. Confirme se **Server Members Intent (GuildMembers)** está habilitado no Discord Developer Portal e se o bot possui acesso aos membros.'
    );
  }

  const maxRecipients = dmService.configuredDmMaxRecipients();

  if (recipientIds.length === 0) {
    return interaction.editReply(`ℹ️ Não encontrei membros humanos com o cargo **${role.name}**. Nenhuma DM foi enviada.`);
  }

  if (recipientIds.length > maxRecipients) {
    return interaction.editReply(
      `⚠️ O cargo **${role.name}** possui **${recipientIds.length} membros** aptos a receber DM, acima do limite atual de **${maxRecipients} por operação**. Nenhuma mensagem foi enviada. Reduza o público ou ajuste NEXORA_DM_MAX_RECIPIENTS na configuração do bot (máximo permitido pelo Nexora: ${dmService.HARD_DM_MAX_RECIPIENTS}).`
    );
  }

  cleanExpiredDmDrafts();
  const draftId = makeDmDraftId();
  const draft = {
    guildId: interaction.guildId,
    guildName: interaction.guild.name || 'Servidor',
    userId: interaction.user.id,
    roleId: role.id,
    roleName: role.name,
    message,
    recipientIds,
    botsIgnored,
    status: 'pending',
    createdAt: Date.now(),
    expiresAt: Date.now() + DM_DRAFT_TTL
  };
  dmDrafts.set(draftId, draft);

  return interaction.editReply({
    content: 'Confira o público e a prévia abaixo. Nenhuma DM será enviada até você confirmar.',
    embeds: [buildDmPreviewEmbed(draft)],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`mensagem:dm:confirm:${draftId}`)
          .setLabel('Confirmar envio')
          .setEmoji('📨')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`mensagem:dm:cancel:${draftId}`)
          .setLabel('Cancelar')
          .setStyle(ButtonStyle.Danger)
      )
    ]
  });
}

async function executeChannelMessage(interaction) {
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
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mensagem')
    .setDescription('Envie mensagens privadas para usuários ou membros de um cargo.')
    // A raiz contém somente o grupo dm. O Discord não permite misturar
    // subcommands individuais e subcommand groups no mesmo comando.
    .addSubcommandGroup(group =>
      group
        .setName('dm')
        .setDescription('Envie mensagens privadas para usuários ou membros de um cargo.')
        .addSubcommand(subcommand =>
          subcommand
            .setName('usuario')
            .setDescription('Envie uma mensagem privada para uma pessoa.')
            .addUserOption(option => option.setName('usuario').setDescription('Pessoa que receberá a DM.').setRequired(true))
            .addStringOption(option => option.setName('mensagem').setDescription('Conteúdo da mensagem privada.').setMinLength(1).setMaxLength(2000).setRequired(true))
        )
        .addSubcommand(subcommand =>
          subcommand
            .setName('cargo')
            .setDescription('Envie uma mensagem privada para todos os membros de um cargo.')
            .addRoleOption(option => option.setName('cargo').setDescription('Cargo cujos membros receberão a DM.').setRequired(true))
            .addStringOption(option => option.setName('mensagem').setDescription('Conteúdo da mensagem privada.').setMinLength(1).setMaxLength(2000).setRequired(true))
        )
    ),

  async execute(interaction) {
    if (!interaction.guild || !interaction.member) {
      return interaction.reply({ content: '❌ Use este comando dentro de um servidor.', flags: MessageFlags.Ephemeral });
    }

    const group = interaction.options.getSubcommandGroup(false);
    const subcommand = interaction.options.getSubcommand(false);

    if (group === 'dm') {
      if (!canSendDm(interaction)) {
        return interaction.reply({ content: '❌ Somente o dono do servidor, administradores ou membros com **Gerenciar servidor** podem enviar DMs pelo Nexora.', flags: MessageFlags.Ephemeral });
      }
      if (subcommand === 'usuario') return executeDmToUser(interaction);
      if (subcommand === 'cargo') return executeDmToRole(interaction);
      return interaction.reply({ content: '❌ Opção de DM inválida.', flags: MessageFlags.Ephemeral });
    }

    return interaction.reply({ content: '❌ Escolha `/nexora-mensagem dm usuario` ou `/nexora-mensagem dm cargo`.', flags: MessageFlags.Ephemeral });
  },

  // Exportado para o comando separado /nexora-mensagem-canal, pois a API do
  // Discord não permite misturar grupo DM e subcommand canal no mesmo slash.
  executeChannelMessage,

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
    const isDmConfirm = interaction.customId?.startsWith('mensagem:dm:confirm:');
    const isDmCancel = interaction.customId?.startsWith('mensagem:dm:cancel:');

    if (isDmConfirm || isDmCancel) {
      cleanExpiredDmDrafts();
      const parts = interaction.customId.split(':');
      const action = parts[2];
      const draftId = parts.slice(3).join(':');
      const draft = dmDrafts.get(draftId);

      if (!draft || draft.expiresAt <= Date.now()) {
        dmDrafts.delete(draftId);
        await interaction.update({ content: '⌛ Esta confirmação expirou. Execute `/mensagem dm cargo` novamente.', embeds: [], components: [] }).catch(() => null);
        return true;
      }

      if (String(draft.userId) !== String(interaction.user.id) || String(draft.guildId) !== String(interaction.guildId)) {
        await interaction.reply({ content: '❌ Esta confirmação pertence a outra pessoa.', flags: MessageFlags.Ephemeral }).catch(() => null);
        return true;
      }

      if (!canSendDm(interaction)) {
        await interaction.reply({ content: '❌ Você não possui mais permissão para executar este envio.', flags: MessageFlags.Ephemeral }).catch(() => null);
        return true;
      }

      if (action === 'cancel') {
        if (draft.status === 'sending') {
          await interaction.reply({ content: '⏳ O envio já começou e não pode mais ser cancelado por este botão.', flags: MessageFlags.Ephemeral }).catch(() => null);
          return true;
        }
        dmDrafts.delete(draftId);
        await interaction.update({ content: '✅ Envio em massa cancelado. Nenhuma DM foi enviada.', embeds: [], components: [] });
        return true;
      }

      if (draft.status === 'sending') {
        await interaction.reply({ content: '⏳ Este envio já está em andamento.', flags: MessageFlags.Ephemeral }).catch(() => null);
        return true;
      }

      if (!interaction.guild?.roles?.cache?.has(draft.roleId)) {
        dmDrafts.delete(draftId);
        await interaction.update({ content: '❌ O cargo selecionado não existe mais. Nenhuma DM foi enviada.', embeds: [], components: [] });
        return true;
      }

      const cooldownKey = `bulk:${draft.guildId}:${draft.userId}`;
      const remaining = cooldownRemaining(cooldownKey);
      if (remaining > 0) {
        await interaction.reply({ content: `⏳ Aguarde **${formatDuration(remaining)}** antes de iniciar outro envio em massa.`, flags: MessageFlags.Ephemeral }).catch(() => null);
        return true;
      }
      if (activeBulkGuilds.has(draft.guildId)) {
        await interaction.reply({ content: '⏳ Já existe outro envio em massa em andamento neste servidor.', flags: MessageFlags.Ephemeral }).catch(() => null);
        return true;
      }

      // Bloqueia cliques duplicados antes do primeiro await.
      draft.status = 'sending';
      activeBulkGuilds.add(draft.guildId);
      dmCooldowns.set(cooldownKey, Date.now() + DM_BULK_COOLDOWN_MS);

      const result = { sent: 0, dmUnavailable: 0, otherFailures: 0, notEligible: 0, processed: 0 };
      const guild = interaction.guild;

      try {
        await interaction.deferUpdate();
        await interaction.editReply({
          content: `📨 Envio iniciado para o cargo **${draft.roleName}**. Processando **0/${draft.recipientIds.length}**...`,
          embeds: [buildDmPreviewEmbed(draft)],
          components: []
        });

        Object.assign(result, await dmService.sendRoleBatch({
          guild,
          roleId: draft.roleId,
          recipientIds: draft.recipientIds,
          message: draft.message,
          onProgress: progress => interaction.editReply({
            content: `📨 Envio em andamento para **${draft.roleName}**: **${progress.processed}/${progress.total}** processados.`,
            embeds: [],
            components: []
          })
        }));

        recordDmAudit(draft.guildId, draft.userId, 'messages.dm.role', {
          roleId: draft.roleId,
          recipients: draft.recipientIds.length,
          sent: result.sent,
          dmUnavailable: result.dmUnavailable,
          otherFailures: result.otherFailures,
          notEligible: result.notEligible,
          botsIgnored: draft.botsIgnored
        });

        await interaction.editReply({
          content: '✅ O envio foi finalizado. Confira o relatório abaixo.',
          embeds: [buildDmReportEmbed(draft, result)],
          components: []
        });
      } catch (error) {
        console.error('[mensagem] Erro inesperado durante o envio em massa:', error);
        await interaction.editReply({
          content: `⚠️ O envio foi interrompido por um erro inesperado após **${result.processed}/${draft.recipientIds.length}** destinatários. Sucessos: **${result.sent}** • DMs indisponíveis: **${result.dmUnavailable}** • Outras falhas: **${result.otherFailures}**.`,
          embeds: [],
          components: []
        }).catch(() => null);
      } finally {
        activeBulkGuilds.delete(draft.guildId);
        dmDrafts.delete(draftId);
      }
      return true;
    }

    if (!interaction.customId?.startsWith('mensagem:send:') && !interaction.customId?.startsWith('mensagem:cancel:')) return false;
    cleanExpiredDrafts();

    const [, action, draftId] = interaction.customId.split(':');
    const draft = drafts.get(draftId);
    if (!draft || draft.expiresAt <= Date.now()) {
      drafts.delete(draftId);
      await interaction.update({ content: '⌛ Esta prévia expirou. Use `/mensagem canal` novamente.', embeds: [], components: [] }).catch(() => null);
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
      try {
        webDb.addGuildAudit({ guildId: interaction.guildId, actorId: interaction.user.id, action: 'messages.send', details: { channelId: channel.id, messageId: sent.id, title: draft.title, source: 'discord_command' } });
      } catch (error) {
        console.warn('[mensagem] Não foi possível registrar auditoria:', error?.message || error);
      }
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
