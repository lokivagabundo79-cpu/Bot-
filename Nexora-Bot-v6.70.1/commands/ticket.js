const {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");

const {
  getGuildConfig,
  getChannelId,
  updateGuildConfig,
  hexToInt
} = require("../utils/guild-customization");
const { hasNexoraPermission } = require("../utils/permissions");
const { appearanceFor, moduleColor } = require("../utils/module-appearance");

/* ==========================================================
                        CONFIGURAÇÃO
========================================================== */

const COLOR = 0xD946EF;
const CLOSED_COLOR = 0x6B7280;

function ticketColor(guildId, closed = false) {
  if (closed) return CLOSED_COLOR;
  const cfg = getGuildConfig(guildId);
  const appearance = appearanceFor(guildId, 'tickets');
  // Se Tickets herda o tema Nexora, uma cor antiga em ticketSettings não pode
  // bloquear a troca de tema. A cor específica só vale no modo personalizado.
  if (appearance.useGlobalTheme !== false) return moduleColor(guildId, 'tickets', 'primary', COLOR);
  return hexToInt(cfg.ticketSettings?.panelColor || appearance.color || '#D946EF', COLOR);
}

function buttonStyleFrom(value, fallback = ButtonStyle.Secondary) {
  return ({
    primary: ButtonStyle.Primary, secondary: ButtonStyle.Secondary, success: ButtonStyle.Success, danger: ButtonStyle.Danger
  })[String(value || '').toLowerCase()] || fallback;
}

function formatTicketTemplate(template, values = {}) {
  let text = String(template || '');
  for (const [key, value] of Object.entries(values)) text = text.split(`{${key}}`).join(String(value ?? ''));
  return text;
}

function ticketStaffRoleIds(guild) {
  if (!guild) return [];
  const cfg = getGuildConfig(guild.id);
  return [...new Set(
    ["staff", "all_commands", "ticket_support"]
      .map(key => cfg.roles?.[key])
      .filter(Boolean)
      .map(String)
  )].filter(id => guild.roles.cache.has(id));
}

const TICKET_TYPES = {
  personagem: {
    emoji: "🎭",
    label: "Troca de Personagem",
    description: "Troca, reset ou alteração de personagem.",
    channel: "personagem"
  },
  local: {
    emoji: "🏪",
    label: "Compra de Local",
    description: "Compra de restaurantes, cafés, lojas e outros locais.",
    channel: "compra-local"
  },
  denuncia: {
    emoji: "⚖️",
    label: "Denúncias & Reclamações",
    description: "Denúncias de jogadores, quebra de regras ou reclamações.",
    channel: "denuncia"
  },
  duvidas: {
    emoji: "💡",
    label: "Curiosidades & Dúvidas",
    description: "Dúvidas sobre regras, sistemas e funcionamento do RP.",
    channel: "duvidas"
  },
  suporte: {
    emoji: "🛡️",
    label: "Suporte Geral",
    description: "Problemas com Discord, Roblox, bot, cargos ou servidor.",
    channel: "suporte"
  },
  gangues: {
    emoji: "🩸",
    label: "Gangues / Organizações",
    description: "Registro, lore, territórios ou assuntos de organizações.",
    channel: "gangues"
  },
  clubes: {
    emoji: "🏫",
    label: "Clubes / Grêmio",
    description: "Criação de clubes e assuntos relacionados ao Grêmio.",
    channel: "clubes"
  },
  estabelecimentos: {
    emoji: "🏢",
    label: "Estabelecimentos",
    description: "Contratos, funcionários, sociedade ou administração.",
    channel: "estabelecimentos"
  },
  ficha: {
    emoji: "📋",
    label: "Ficha / Whitelist",
    description: "Problemas ou dúvidas envolvendo ficha e whitelist.",
    channel: "ficha"
  },
  punicao: {
    emoji: "🔎",
    label: "Revisão de Punição",
    description: "Solicitação de revisão de advertência, punição ou banimento.",
    channel: "revisao"
  },
  outros: {
    emoji: "📨",
    label: "Outros Assuntos",
    description: "Qualquer assunto que não se encaixe nas opções anteriores.",
    channel: "outros"
  }
};

/* ==========================================================
                           HELPERS
========================================================== */

function isStaff(member) {
  if (!member) return false;
  if (hasNexoraPermission(member, "tickets.manage")) return true;

  if (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageChannels)
  ) {
    return true;
  }

  return ticketStaffRoleIds(member.guild).some((roleId) => member.roles?.cache?.has(roleId));
}

function safeName(value) {
  return String(value || "usuario")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 38) || "usuario";
}

function unix() {
  return Math.floor(Date.now() / 1000);
}

function canSendToChannel(channel) {
  if (!channel) return false;
  if (typeof channel.isSendable === 'function') return channel.isSendable();
  return channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement;
}

function parseTopic(channel) {
  const topic = channel?.topic || "";

  return {
    ownerId: topic.match(/ticket-owner:(\d+)/)?.[1] || null,
    type: topic.match(/ticket-type:([a-z0-9_-]+)/i)?.[1] || null,
    status: topic.match(/ticket-status:(open|closed)/i)?.[1] || null,
    claimedBy: topic.match(/ticket-claimed:(\d+)/)?.[1] || null
  };
}

function buildTopic({ ownerId, type, status = "open", claimedBy = null }) {
  return [
    `ticket-owner:${ownerId}`,
    `ticket-type:${type}`,
    `ticket-status:${status}`,
    claimedBy ? `ticket-claimed:${claimedBy}` : null
  ]
    .filter(Boolean)
    .join(" | ")
    .slice(0, 1024);
}

function panelEmbed(guild, clientUser) {
  const cfg = getGuildConfig(guild?.id);
  const ticketCfg = cfg.ticketSettings || {};
  const iconURL =
    guild?.iconURL?.({ size: 256 }) ||
    clientUser?.displayAvatarURL?.({ size: 256 }) ||
    undefined;

  const embed = new EmbedBuilder()
    .setColor(ticketColor(guild?.id))
    .setAuthor({
      name: `${cfg.identity?.brandName || guild?.name || "Nexora"} • SUPORTE OFICIAL`,
      iconURL
    })
    .setTitle(ticketCfg.panelTitle || "📨 CENTRAL DE ATENDIMENTO")
    .setDescription([
      ticketCfg.panelDescription || "Abra um atendimento **privado** com a equipe do servidor.\nSelecione o motivo no menu abaixo e o sistema encaminhará seu ticket para a Staff correta.",
      "",
      `🟢 **Atendimento disponível**  •  🔒 **Canal privado**  •  👤 **${ticketCfg.onePerUser === false ? "múltiplos tickets" : "1 ticket por pessoa"}**`
    ].join("\n"))
    .addFields(
      {
        name: "👤 PERSONAGEM & FICHA",
        value: "`Troca de Personagem`  •  `Ficha / Whitelist`",
        inline: false
      },
      {
        name: "🛡️ SUPORTE & MODERAÇÃO",
        value: "`Denúncias`  •  `Dúvidas`  •  `Suporte`  •  `Revisão de Punição`",
        inline: false
      },
      {
        name: "🏢 RP, GRUPOS & NEGÓCIOS",
        value: "`Gangues`  •  `Clubes`  •  `Estabelecimentos`  •  `Compra de Local`",
        inline: false
      },
      {
        name: "📌 COMO ABRIR",
        value: [
          "**1.** Escolha a categoria no menu.",
          "**2.** Entre no canal criado e explique sua solicitação.",
          "**3.** Aguarde a Staff assumir o atendimento."
        ].join("\n"),
        inline: true
      },
      {
        name: "⚠️ IMPORTANTE",
        value: [
          "• Evite tickets sem necessidade.",
          "• Envie provas/prints quando necessário.",
          "• Não marque a Staff repetidamente."
        ].join("\n"),
        inline: true
      }
    )
    .setFooter({
      text: ticketCfg.panelFooter || `${cfg.identity?.brandName || guild?.name || "Nexora"} • Atendimento da Staff`
    });

  const thumb = String(ticketCfg.panelThumbnailUrl || '').trim();
  const banner = String(ticketCfg.panelBannerUrl || '').trim();
  if (/^https?:\/\//i.test(thumb)) embed.setThumbnail(thumb);
  if (/^https?:\/\//i.test(banner)) embed.setImage(banner);
  if (ticketCfg.showTimestamp !== false) embed.setTimestamp();
  return embed;
}

function panelMenu(guildId) {
  const ticketCfg = getGuildConfig(guildId).ticketSettings || {};
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("gakuran_ticket_open")
      .setPlaceholder(String(ticketCfg.menuPlaceholder || "📩 Selecione o motivo do seu atendimento...").slice(0, 150))
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(
        Object.entries(TICKET_TYPES).map(([value, item]) => ({
          label: item.label,
          value,
          description: item.description.slice(0, 100),
          emoji: item.emoji
        }))
      )
  );
}

function ticketButtons(guildId, closed = false) {
  const ticketCfg = getGuildConfig(guildId).ticketSettings || {};
  if (closed) {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("gakuran_ticket_reopen")
        .setLabel(String(ticketCfg.reopenButtonLabel || "Reabrir").slice(0, 80))
        .setEmoji("🔓")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("gakuran_ticket_delete")
        .setLabel(String(ticketCfg.deleteButtonLabel || "Excluir Ticket").slice(0, 80))
        .setEmoji("🗑️")
        .setStyle(ButtonStyle.Danger)
    );
  }

  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("gakuran_ticket_claim")
      .setLabel(String(ticketCfg.claimButtonLabel || "Assumir").slice(0, 80))
      .setEmoji("🙋")
      .setStyle(buttonStyleFrom(ticketCfg.claimButtonStyle, ButtonStyle.Secondary)),
    new ButtonBuilder()
      .setCustomId("gakuran_ticket_close")
      .setLabel(String(ticketCfg.closeButtonLabel || "Fechar Ticket").slice(0, 80))
      .setEmoji("🔒")
      .setStyle(buttonStyleFrom(ticketCfg.closeButtonStyle, ButtonStyle.Danger))
  );
}

function closeConfirmButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("gakuran_ticket_close_confirm")
      .setLabel("Confirmar fechamento")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("gakuran_ticket_close_cancel")
      .setLabel("Cancelar")
      .setEmoji("↩️")
      .setStyle(ButtonStyle.Secondary)
  );
}

async function getCategory(guild, fallbackChannel) {
  const configuredCategoryId = getChannelId(
    guild.id,
    "ticket_category",
    process.env.TICKET_CATEGORY_ID || null
  );

  if (configuredCategoryId) {
    const configured =
      guild.channels.cache.get(configuredCategoryId) ||
      await guild.channels.fetch(configuredCategoryId).catch(() => null);

    if (configured?.type === ChannelType.GuildCategory) {
      return configured;
    }
  }

  if (fallbackChannel?.parent?.type === ChannelType.GuildCategory) {
    updateGuildConfig(guild.id, {
      channels: { ticket_category: fallbackChannel.parent.id }
    });
    return fallbackChannel.parent;
  }

  const existing = guild.channels.cache.find(
    (channel) =>
      channel.type === ChannelType.GuildCategory &&
      /ticket|atendimento|suporte/i.test(channel.name)
  );

  if (existing) {
    updateGuildConfig(guild.id, {
      channels: { ticket_category: existing.id }
    });
    return existing;
  }

  const created = await guild.channels.create({
    name: "🎫・ATENDIMENTO",
    type: ChannelType.GuildCategory,
    reason: "Categoria automática do sistema de tickets"
  });

  updateGuildConfig(guild.id, {
    channels: { ticket_category: created.id },
    managedChannels: {
      ticket_category: {
        channelId: created.id,
        name: created.name,
        createdBy: guild.members.me?.id || null,
        createdAt: Date.now()
      }
    }
  });

  return created;
}

function findOpenTicket(guild, userId) {
  return guild.channels.cache.find((channel) => {
    if (channel.type !== ChannelType.GuildText) return false;

    const data = parseTopic(channel);
    return data.ownerId === userId && data.status === "open";
  });
}

async function sendLog(guild, embed) {
  const logChannelId = getChannelId(
    guild.id,
    "ticket_logs",
    process.env.TICKET_LOG_CHANNEL_ID || null
  );
  if (!logChannelId) return;

  const channel =
    guild.channels.cache.get(logChannelId) ||
    await guild.channels.fetch(logChannelId).catch(() => null);

  if (canSendToChannel(channel)) {
    await channel.send({ embeds: [embed] }).catch(() => null);
  }
}

async function openTicket(interaction, typeKey) {
  const type = TICKET_TYPES[typeKey];

  if (!type) {
    return interaction.editReply("❌ Categoria de atendimento inválida.");
  }

  const ticketCfg = getGuildConfig(interaction.guildId).ticketSettings || {};
  const existing = ticketCfg.onePerUser === false ? null : findOpenTicket(interaction.guild, interaction.user.id);

  if (existing) {
    return interaction.editReply({
      content: `⚠️ Você já possui um ticket aberto: ${existing}`
    });
  }

  const category = await getCategory(interaction.guild, interaction.channel);
  const botId = interaction.client.user.id;

  const overwrites = [
    {
      id: interaction.guild.roles.everyone.id,
      deny: [PermissionFlagsBits.ViewChannel]
    },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    },
    {
      id: botId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    }
  ];

  const staffRoleIds = ticketStaffRoleIds(interaction.guild);

  for (const roleId of staffRoleIds) {
    if (!interaction.guild.roles.cache.has(roleId)) continue;

    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    });
  }

  const channel = await interaction.guild.channels.create({
    name: `${safeName(ticketCfg.channelPrefix || "ticket")}-${type.channel}-${safeName(interaction.user.username)}`.slice(0, 90),
    type: ChannelType.GuildText,
    parent: category.id,
    topic: buildTopic({
      ownerId: interaction.user.id,
      type: typeKey,
      status: "open"
    }),
    permissionOverwrites: overwrites,
    reason: `Ticket ${type.label} aberto por ${interaction.user.tag}`
  });

  const cfg = getGuildConfig(interaction.guildId);
  const openDescription = formatTicketTemplate(ticketCfg.openMessage || '', {
    user: interaction.user.toString(), username: interaction.user.username, server: interaction.guild.name, category: type.label
  }) || `Olá ${interaction.user}, seu atendimento foi criado com sucesso.\n\nExplique abaixo o que aconteceu e envie todas as informações necessárias.`;
  const embed = new EmbedBuilder()
    .setColor(ticketColor(interaction.guildId))
    .setAuthor({
      name: `${cfg.identity?.brandName || interaction.guild.name || "Nexora"} • NOVO ATENDIMENTO`,
      iconURL: interaction.guild.iconURL({ size: 128 }) || interaction.client.user.displayAvatarURL({ size: 128 })
    })
    .setThumbnail(interaction.guild.iconURL({ size: 256 }) || interaction.client.user.displayAvatarURL({ size: 256 }))
    .setTitle(`${type.emoji} ${type.label}`)
    .setDescription(openDescription.slice(0, 4000))
    .addFields(
      {
        name: "👤 Solicitante",
        value: `${interaction.user}\n\`${interaction.user.id}\``,
        inline: true
      },
      {
        name: "📂 Categoria",
        value: `${type.emoji} ${type.label}`,
        inline: true
      },
      {
        name: "📌 Status",
        value: "🟡 Aguardando atendimento",
        inline: true
      },
      {
        name: "🕒 Aberto em",
        value: `<t:${unix()}:f>\n<t:${unix()}:R>`,
        inline: true
      },
      {
        name: "💡 Sobre este atendimento",
        value: type.description,
        inline: false
      }
    )
    .setFooter({
      text: `${cfg.identity?.brandName || interaction.guild.name || "Nexora"} • Ticket ${channel.id}`
    });
  const ticketThumb = String(ticketCfg.panelThumbnailUrl || '').trim();
  const ticketBanner = String(ticketCfg.panelBannerUrl || '').trim();
  if (/^https?:\/\//i.test(ticketThumb)) embed.setThumbnail(ticketThumb);
  if (/^https?:\/\//i.test(ticketBanner)) embed.setImage(ticketBanner);
  if (ticketCfg.showTimestamp !== false) embed.setTimestamp();

  const staffMentions = staffRoleIds
    .filter((id) => interaction.guild.roles.cache.has(id))
    .map((id) => `<@&${id}>`)
    .join(" ");

  await channel.send({
    content: [interaction.user.toString(), ticketCfg.mentionStaffOnOpen === false ? "" : staffMentions].filter(Boolean).join("\n"),
    embeds: [embed],
    components: [ticketButtons(interaction.guildId, false)],
    allowedMentions: {
      users: [interaction.user.id],
      roles: ticketCfg.mentionStaffOnOpen === false ? [] : staffRoleIds.filter((id) => interaction.guild.roles.cache.has(id))
    }
  });

  await sendLog(
    interaction.guild,
    new EmbedBuilder()
      .setColor(ticketColor(interaction.guildId))
      .setTitle("📩 Ticket aberto")
      .setDescription(`${interaction.user} abriu ${channel}.`)
      .addFields({
        name: "Categoria",
        value: `${type.emoji} ${type.label}`
      })
      .setTimestamp()
  );

  return interaction.editReply({
    content: `✅ Atendimento criado: ${channel}`
  });
}

async function closeTicket(interaction) {
  const channel = interaction.channel;
  const data = parseTopic(channel);

  if (!data.ownerId) {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({
        content: "❌ Este canal não parece ser um ticket do sistema.",
        components: []
      }).catch(() => null);
    } else {
      await interaction.reply({
        content: "❌ Este canal não parece ser um ticket do sistema.",
        flags: MessageFlags.Ephemeral
      }).catch(() => null);
    }
    return;
  }

  if (interaction.user.id !== data.ownerId && !isStaff(interaction.member)) {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({
        content: "❌ Apenas o dono do ticket ou a Staff pode fechá-lo.",
        components: []
      }).catch(() => null);
    } else {
      await interaction.reply({
        content: "❌ Apenas o dono do ticket ou a Staff pode fechá-lo.",
        flags: MessageFlags.Ephemeral
      }).catch(() => null);
    }
    return;
  }

  // O clique de confirmação já é deferido antes desta função.
  // Assim o Discord recebe resposta imediatamente e não mostra
  // "o aplicativo não respondeu" enquanto alteramos o canal.
  const closeCfg = getGuildConfig(interaction.guildId);
  const closeTicketCfg = closeCfg.ticketSettings || {};
  const customCloseText = formatTicketTemplate(closeTicketCfg.closeMessage || '', {
    staff: interaction.user.toString(), user: `<@${data.ownerId}>`, server: interaction.guild.name
  });
  const closedEmbed = new EmbedBuilder()
    .setColor(ticketColor(interaction.guildId, true))
    .setAuthor({
      name: `${closeCfg.identity?.brandName || interaction.guild.name || "Nexora"} • ATENDIMENTO FINALIZADO`,
      iconURL:
        interaction.guild.iconURL({ size: 128 }) ||
        interaction.client.user.displayAvatarURL({ size: 128 })
    })
    .setTitle("🔒 Ticket encerrado")
    .setDescription([
      customCloseText || `O atendimento foi encerrado por ${interaction.user}.`,
      "",
      `👤 **Solicitante:** <@${data.ownerId}>`,
      data.claimedBy ? `🙋 **Responsável:** <@${data.claimedBy}>` : "🙋 **Responsável:** Não informado",
      `🕒 **Encerrado:** <t:${unix()}:f>`,
      "",
      "A Staff ainda pode **reabrir** este atendimento ou **excluir** o canal."
    ].join("\n"))
    .setFooter({
      text: `${closeCfg.identity?.brandName || interaction.guild.name || "Nexora"} • Ticket ${channel.id}`
    })
    .setTimestamp();

  // Primeiro registra o fechamento no próprio canal, enquanto o dono
  // ainda consegue ver a última atualização.
  await channel.send({
    embeds: [closedEmbed],
    components: [ticketButtons(interaction.guildId, true)],
    allowedMentions: { parse: [] }
  }).catch(() => null);

  // Marca o ticket como fechado e renomeia.
  await channel.setTopic(
    buildTopic({
      ownerId: data.ownerId,
      type: data.type || "outros",
      status: "closed",
      claimedBy: data.claimedBy
    })
  ).catch(() => null);

  if (!channel.name.startsWith("fechado-")) {
    await channel
      .setName(`fechado-${channel.name}`.slice(0, 100))
      .catch(() => null);
  }

  // Fecha de verdade: o solicitante deixa de enxergar/escrever no ticket.
  // A Staff continua com acesso e pode reabrir depois.
  await channel.permissionOverwrites
    .edit(data.ownerId, {
      ViewChannel: false,
      SendMessages: false,
      ReadMessageHistory: false
    })
    .catch(() => null);

  // Atualiza a confirmação ephemeral sem depender das operações lentas acima.
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({
      content: "✅ **Atendimento encerrado.** O ticket foi fechado com sucesso.",
      embeds: [],
      components: []
    }).catch(() => null);
  }

  await sendLog(
    interaction.guild,
    new EmbedBuilder()
      .setColor(ticketColor(interaction.guildId, true))
      .setTitle("🔒 Ticket fechado")
      .setDescription(`${interaction.user} fechou <#${channel.id}>.`)
      .addFields({
        name: "Solicitante",
        value: `<@${data.ownerId}>`
      })
      .setTimestamp()
  );
}

/* ==========================================================
                           COMMAND
========================================================== */

const data = new SlashCommandBuilder()
  .setName("ticket")
  .setDescription("Sistema de atendimento do Gakuran RP.")
  .addSubcommand((sub) =>
    sub
      .setName("painel")
      .setDescription("Envia o painel principal de atendimento.")
      .addChannelOption((option) =>
        option
          .setName("canal")
          .setDescription("Canal onde o painel será enviado.")
          .addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("fechar")
      .setDescription("Fecha o ticket atual.")
  );

async function execute(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === "painel") {
    if (!isStaff(interaction.member)) {
      return interaction.reply({
        content: "❌ Você não possui permissão para enviar o painel de tickets.",
        flags: MessageFlags.Ephemeral
      });
    }

    const configuredPanelId = getChannelId(interaction.guildId, "ticket_panel", null);
    const configuredPanel = configuredPanelId
      ? (interaction.guild.channels.cache.get(configuredPanelId) || await interaction.guild.channels.fetch(configuredPanelId).catch(() => null))
      : null;
    const target = interaction.options.getChannel("canal") || configuredPanel || interaction.channel;

    if (!canSendToChannel(target)) {
      return interaction.reply({
        content: "❌ Selecione um canal de texto válido.",
        flags: MessageFlags.Ephemeral
      });
    }

    await target.send({
      embeds: [panelEmbed(interaction.guild, interaction.client.user)],
      components: [panelMenu(interaction.guildId)]
    });

    return interaction.reply({
      content: `✅ Painel de atendimento enviado em ${target}.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "fechar") {
    const data = parseTopic(interaction.channel);

    if (!data.ownerId || data.status !== "open") {
      return interaction.reply({
        content: "❌ Este canal não é um ticket aberto.",
        flags: MessageFlags.Ephemeral
      });
    }

    if (interaction.user.id !== data.ownerId && !isStaff(interaction.member)) {
      return interaction.reply({
        content: "❌ Apenas o dono do ticket ou a Staff pode fechá-lo.",
        flags: MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      content: "⚠️ Tem certeza que deseja encerrar este atendimento?",
      components: [closeConfirmButtons()],
      flags: MessageFlags.Ephemeral
    });
  }
}

/* ==========================================================
                         SELECT MENU
========================================================== */

async function handleSelectMenu(interaction) {
  if (interaction.customId !== "gakuran_ticket_open") {
    return false;
  }

  await interaction.deferReply({
    flags: MessageFlags.Ephemeral
  });

  await openTicket(interaction, interaction.values[0]);
  return true;
}

/* ==========================================================
                           BUTTONS
========================================================== */

async function handleButton(interaction) {
  if (!interaction.customId.startsWith("gakuran_ticket_")) {
    return false;
  }

  const data = parseTopic(interaction.channel);

  if (!data.ownerId) {
    await interaction.reply({
      content: "❌ Este canal não pertence ao sistema de tickets.",
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (interaction.customId === "gakuran_ticket_claim") {
    if (!isStaff(interaction.member)) {
      await interaction.reply({
        content: "❌ Apenas a Staff pode assumir um atendimento.",
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    if (data.claimedBy && data.claimedBy !== interaction.user.id) {
      await interaction.reply({
        content: `⚠️ Este ticket já foi assumido por <@${data.claimedBy}>.`,
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    await interaction.channel.setTopic(
      buildTopic({
        ownerId: data.ownerId,
        type: data.type || "outros",
        status: data.status || "open",
        claimedBy: interaction.user.id
      })
    );

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(ticketColor(interaction.guildId))
          .setDescription(`🙋 ${interaction.user} assumiu este atendimento.`)
          .setTimestamp()
      ]
    });

    return true;
  }

  if (interaction.customId === "gakuran_ticket_close") {
    if (interaction.user.id !== data.ownerId && !isStaff(interaction.member)) {
      await interaction.reply({
        content: "❌ Apenas o dono do ticket ou a Staff pode fechá-lo.",
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    await interaction.reply({
      content: "⚠️ Tem certeza que deseja encerrar este atendimento?",
      components: [closeConfirmButtons()],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (interaction.customId === "gakuran_ticket_close_cancel") {
    await interaction.update({
      content: "✅ Fechamento cancelado.",
      components: []
    });
    return true;
  }

  if (interaction.customId === "gakuran_ticket_close_confirm") {
    // Confirma imediatamente para não estourar os ~3s da interação.
    await interaction.deferUpdate();
    await closeTicket(interaction);
    return true;
  }

  if (interaction.customId === "gakuran_ticket_reopen") {
    if (!isStaff(interaction.member)) {
      await interaction.reply({
        content: "❌ Apenas a Staff pode reabrir tickets.",
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    await interaction.channel.permissionOverwrites.edit(data.ownerId, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true
    }).catch(() => null);

    await interaction.channel.setTopic(
      buildTopic({
        ownerId: data.ownerId,
        type: data.type || "outros",
        status: "open",
        claimedBy: data.claimedBy
      })
    );

    await interaction.channel.setName(
      interaction.channel.name.replace(/^fechado-/, "").slice(0, 100)
    ).catch(() => null);

    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle("🔓 Atendimento reaberto")
          .setDescription(`O ticket foi reaberto por ${interaction.user}.`)
          .setTimestamp()
      ],
      components: [ticketButtons(interaction.guildId, false)]
    });

    return true;
  }

  if (interaction.customId === "gakuran_ticket_delete") {
    if (!isStaff(interaction.member)) {
      await interaction.reply({
        content: "❌ Apenas a Staff pode excluir tickets.",
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    await interaction.reply({
      content: "🗑️ Ticket será excluído em **5 segundos**."
    });

    setTimeout(() => {
      interaction.channel.delete(`Ticket excluído por ${interaction.user.tag}`).catch(() => null);
    }, 5000);

    return true;
  }

  return false;
}

module.exports = {
  data,
  execute,
  handleSelectMenu,
  handleButton
};
