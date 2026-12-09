const {
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');
const { getGuildConfig, getChannelId } = require('../../utils/guild-customization');
const purchaseDb = require('./database');

const PLANS = Object.freeze({
  pro: {
    key: 'pro',
    name: 'NEXORA PRO',
    price: 'R$ 50/mês',
    emoji: '⚡',
    color: 0x5865F2
  }
});

function safeName(value) {
  return String(value || 'cliente')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 34) || 'cliente';
}

function staffRoleIds(guild) {
  const cfg = getGuildConfig(guild.id);
  return [...new Set(['staff', 'admin', 'all_commands', 'ticket_support']
    .map(key => cfg.roles?.[key])
    .filter(Boolean)
    .map(String))]
    .filter(id => guild.roles.cache.has(id));
}

function canManagePurchase(member) {
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.Administrator) || member.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    return true;
  }
  return staffRoleIds(member.guild).some(id => member.roles.cache.has(id));
}

async function purchaseCategory(guild) {
  const configured = getChannelId(guild.id, 'ticket_category', null)
    || getChannelId(guild.id, 'category_nexora', null);
  if (configured) {
    const ch = guild.channels.cache.get(configured) || await guild.channels.fetch(configured).catch(() => null);
    if (ch?.type === ChannelType.GuildCategory) return ch;
  }

  const existing = guild.channels.cache.find(ch => ch.type === ChannelType.GuildCategory && /atendimento|ticket|nexora/i.test(ch.name));
  if (existing) return existing;

  return guild.channels.create({
    name: '🎫・ATENDIMENTO',
    type: ChannelType.GuildCategory,
    reason: 'Categoria criada pelo fluxo de contratação do site Nexora'
  });
}

function topicFor(purchase) {
  return [
    `nexora-purchase:${purchase.id}`,
    `nexora-purchase-owner:${purchase.user_id}`,
    `nexora-purchase-plan:${purchase.plan}`,
    `nexora-purchase-status:${purchase.status || 'pending'}`
  ].join(' | ').slice(0, 1024);
}

function buttons(purchaseId, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`nexora_purchase_approve:${purchaseId}`)
      .setLabel('Pagamento confirmado')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`nexora_purchase_reject:${purchaseId}`)
      .setLabel('Recusar / pendente')
      .setEmoji('✖️')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled)
  );
}

async function createPurchaseTicket(client, user, planKey) {
  const plan = PLANS[planKey];
  if (!plan) throw new Error('Plano inválido.');
  if (!client?.isReady?.()) throw new Error('O bot ainda está inicializando.');

  const guildId = String(process.env.NEXORA_SUPPORT_GUILD_ID || process.env.GUILD_ID || '').trim();
  if (!guildId) throw new Error('NEXORA_SUPPORT_GUILD_ID não configurado.');

  const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) throw new Error('Servidor de suporte do Nexora não encontrado.');

  const old = purchaseDb.getOpenPurchaseForUser(user.id, planKey);
  if (old?.ticket_channel_id) {
    const channel = guild.channels.cache.get(old.ticket_channel_id) || await guild.channels.fetch(old.ticket_channel_id).catch(() => null);
    if (channel) return { purchase: old, channel, reused: true };
  }

  const purchase = purchaseDb.createPurchase({
    userId: user.id,
    username: user.global_name || user.username,
    plan: planKey
  });

  const category = await purchaseCategory(guild);
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) throw new Error('Não consegui localizar você no servidor de suporte. Entre no servidor e tente novamente.');

  const roleIds = staffRoleIds(guild);
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    },
    {
      id: client.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageMessages
      ]
    },
    ...roleIds.map(id => ({
      id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
    }))
  ];

  const channel = await guild.channels.create({
    name: `compra-${planKey}-${safeName(user.username)}`.slice(0, 90),
    type: ChannelType.GuildText,
    parent: category.id,
    topic: topicFor(purchase),
    permissionOverwrites: overwrites,
    reason: `Contratação ${plan.name} iniciada pelo site por ${user.username}`
  });

  purchaseDb.attachTicket(purchase.id, channel.id);

  const embed = new EmbedBuilder()
    .setColor(plan.color)
    .setTitle(`${plan.emoji} Nova contratação • ${plan.name}`)
    .setDescription([
      `Olá <@${user.id}>. Este ticket foi criado diretamente pelo **site oficial do Nexora**.`,
      '',
      `**Plano:** ${plan.name}`,
      `**Valor:** ${plan.price}`,
      '',
      '📌 **Próximo passo**',
      'Envie o comprovante do Pix neste canal. A equipe confirma o pagamento antes de liberar qualquer acesso ao bot.',
      '',
      '⚡ Depois da confirmação, a equipe libera o acesso ao **Nexora Pro**.'
    ].join('\n'))
    .addFields(
      { name: 'Cliente', value: `<@${user.id}>\n\`${user.id}\``, inline: true },
      { name: 'Status', value: '🟡 Aguardando confirmação', inline: true },
      { name: 'Pedido', value: `\`${purchase.id}\``, inline: false }
    )
    .setFooter({ text: 'Nexora • Contratação pelo site' })
    .setTimestamp();

  await channel.send({
    content: [ `<@${user.id}>`, ...roleIds.map(id => `<@&${id}>`) ].join(' '),
    embeds: [embed],
    components: [buttons(purchase.id)],
    allowedMentions: { users: [user.id], roles: roleIds }
  });

  return { purchase: purchaseDb.getPurchase(purchase.id), channel, reused: false };
}

async function approvePurchase(interaction, purchaseId) {
  if (!canManagePurchase(interaction.member)) {
    await interaction.reply({ content: '❌ Apenas a equipe do Nexora pode confirmar pagamentos.', ephemeral: true });
    return true;
  }
  const purchase = purchaseDb.getPurchase(purchaseId);
  if (!purchase) {
    await interaction.reply({ content: '❌ Pedido não encontrado.', ephemeral: true });
    return true;
  }
  if (purchase.status === 'approved') {
    await interaction.reply({ content: '✅ Esse pagamento já foi confirmado.', ephemeral: true });
    return true;
  }

  purchaseDb.setPurchaseStatus(purchaseId, 'approved', interaction.user.id);
  const inviteUrl = String(process.env.NEXORA_BOT_INVITE_URL || '').trim();
  const plan = PLANS[purchase.plan] || PLANS.pro;

  await interaction.update({ components: [buttons(purchaseId, true)] }).catch(() => null);

  const lines = [
    `✅ **Pagamento confirmado — ${plan.name}**`,
    `<@${purchase.user_id}>, sua contratação foi confirmada pela equipe.`
  ];

  if (inviteUrl) {
    lines.push('', '🤖 **Acesso ao bot liberado:**', inviteUrl, '', 'Depois de adicionar o Nexora, use `/central` para iniciar a configuração.');
  } else {
    lines.push('', '🤖 A equipe agora pode enviar o link privado de instalação do Nexora Pro neste ticket.');
  }

  await interaction.channel.send({
    content: lines.join('\n'),
    allowedMentions: { users: [purchase.user_id] }
  });
  return true;
}

async function rejectPurchase(interaction, purchaseId) {
  if (!canManagePurchase(interaction.member)) {
    await interaction.reply({ content: '❌ Apenas a equipe do Nexora pode alterar este pedido.', ephemeral: true });
    return true;
  }
  const purchase = purchaseDb.getPurchase(purchaseId);
  if (!purchase) {
    await interaction.reply({ content: '❌ Pedido não encontrado.', ephemeral: true });
    return true;
  }
  purchaseDb.setPurchaseStatus(purchaseId, 'rejected', interaction.user.id);
  await interaction.update({ components: [buttons(purchaseId, true)] }).catch(() => null);
  await interaction.channel.send(`✖️ <@${purchase.user_id}>, este pedido não foi confirmado. Se o pagamento já foi feito, envie o comprovante e aguarde a equipe revisar.`);
  return true;
}

module.exports = {
  PLANS,
  createPurchaseTicket,
  approvePurchase,
  rejectPurchase
};
