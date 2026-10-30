const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  MessageFlags
} = require("discord.js");

const db = require("../database");
const kurogramAnalytics = require("../systems/kurogram-admin/analytics");
const {
  getGuildConfig,
  getChannelId,
  updateGuildConfig,
  hexToInt
} = require("../utils/guild-customization");
const {
  canManageSocial,
  socialLogChannelId,
  sendKurogramAdminLog
} = require("../systems/kurogram-admin/service");

const PREFIX = "kga";
const MAX_MANUAL_TOTAL = 1_000_000;
const MAX_COOLDOWN_MINUTES = 10_080; // 7 dias

function cooldownMinutes(guildId) {
  const raw = Number(getGuildConfig(guildId)?.socialSettings?.postCooldownMinutes);
  if (!Number.isFinite(raw)) return 60;
  return Math.max(0, Math.min(MAX_COOLDOWN_MINUTES, Math.floor(raw)));
}

function cooldownText(minutes) {
  const value = Math.max(0, Number(minutes) || 0);
  if (!value) return "Desativado";
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const mins = value % 60;
  if (hours < 24) return mins ? `${hours}h ${mins}min` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${days}d ${restHours}h` : `${days}d`;
}

function button(customId, label, emoji, style = ButtonStyle.Secondary) {
  return new ButtonBuilder()
    .setCustomId(customId)
    .setLabel(label)
    .setEmoji(emoji)
    .setStyle(style);
}

function mainPanelPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const stats = db.kurogramGetGuildStats(guildId);
  const dedicatedLogs = getChannelId(guildId, "social_logs", null);
  const effectiveLogs = socialLogChannelId(guildId);
  const minutes = cooldownMinutes(guildId);

  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary, 0xF4A7B9))
    .setTitle(`📱・PAINEL ADMIN • ${cfg.labels?.social || "Kurogram"}`)
    .setDescription([
      "Configure a rede social e gerencie perfis sem precisar alterar o banco manualmente.",
      "",
      `⏱️ **Cooldown de postagem:** ${cooldownText(minutes)}`,
      `🧾 **Logs:** ${effectiveLogs ? `<#${effectiveLogs}>` : "Não configurado"}${!dedicatedLogs && effectiveLogs ? " *(logs gerais)*" : ""}`,
      "",
      `👤 **Perfis:** ${stats.profiles}`,
      `📸 **Publicações:** ${stats.posts}`,
      `👥 **Relações de seguidores:** ${stats.follows}`,
      `💗 **Curtidas reais:** ${stats.likes}`,
      `💬 **Comentários:** ${stats.comments}`,
      "",
      "-# Alterações manuais de likes/seguidores ficam separadas dos dados reais e podem ser resetadas."
    ].join("\n"))
    .setFooter({ text: cfg.identity?.footer || "Painel administrativo da rede social" })
    .setTimestamp();

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        button(`${PREFIX}:profiles`, "Gerenciar perfil", "👤", ButtonStyle.Primary),
        button(`${PREFIX}:cooldown`, "Cooldown", "⏱️"),
        button(`${PREFIX}:logs`, "Canal de logs", "🧾")
      ),
      new ActionRowBuilder().addComponents(
        button(`${PREFIX}:analytics`, "Analytics", "📊", ButtonStyle.Success),
        button(`${PREFIX}:refresh`, "Atualizar", "🔄")
      )
    ]
  };
}

function profileSelectorPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary, 0xF4A7B9))
    .setTitle("👤・GERENCIAR PERFIL")
    .setDescription([
      "Selecione um membro do servidor para abrir o painel administrativo do perfil.",
      "",
      "Você poderá editar **likes**, **seguidores**, resetar números manuais ou **excluir o perfil**."
    ].join("\n"));

  const selector = new UserSelectMenuBuilder()
    .setCustomId(`${PREFIX}:profile:select`)
    .setPlaceholder("Escolha o perfil")
    .setMinValues(1)
    .setMaxValues(1);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(selector),
      new ActionRowBuilder().addComponents(button(`${PREFIX}:back`, "Voltar", "↩️"))
    ]
  };
}

function profilePanelPayload(guildId, target) {
  const cfg = getGuildConfig(guildId);
  const userId = String(target?.id || target);
  const profile = db.kurogramGetProfile(guildId, userId);

  if (!profile) return null;

  const likes = db.kurogramGetProfileLikeStats(guildId, userId);
  const followers = db.kurogramGetProfileFollowerStats(guildId, userId);
  const posts = db.kurogramCountPosts(guildId, userId);
  const mention = target?.id ? `${target}` : `<@${userId}>`;

  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary, 0xF4A7B9))
    .setTitle(`👤・@${profile.username}`)
    .setDescription([
      `${mention}`,
      profile.display_name ? `**${profile.display_name}**` : null,
      "",
      `📸 **Publicações:** ${posts}`,
      "",
      `💗 **Likes automáticos:** ${likes.automatic}`,
      `🛠️ **Likes manuais:** ${likes.overridden ? likes.override : "Não definido"}`,
      `✨ **Likes exibidos:** ${likes.displayed}`,
      "",
      `👥 **Seguidores reais:** ${followers.automatic}`,
      `🛠️ **Seguidores manuais:** ${followers.overridden ? followers.override : "Não definido"}`,
      `✨ **Seguidores exibidos:** ${followers.displayed}`
    ].filter(Boolean).join("\n"))
    .setFooter({ text: `${cfg.labels?.social || "Kurogram"} • Administração de perfil` })
    .setTimestamp();

  if (target?.displayAvatarURL) {
    embed.setThumbnail(target.displayAvatarURL({ extension: "png", size: 256 }));
  }

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        button(`${PREFIX}:likes:${userId}`, "Editar likes", "💗", ButtonStyle.Primary),
        button(`${PREFIX}:followers:${userId}`, "Editar seguidores", "👥", ButtonStyle.Primary),
        button(`${PREFIX}:reset:${userId}`, "Resetar números", "♻️")
      ),
      new ActionRowBuilder().addComponents(
        button(`${PREFIX}:delete:ask:${userId}`, "Excluir perfil", "🗑️", ButtonStyle.Danger),
        button(`${PREFIX}:profiles`, "Trocar perfil", "👤"),
        button(`${PREFIX}:back`, "Painel", "↩️")
      )
    ]
  };
}

function analyticsPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const data = kurogramAnalytics.getAnalytics(guildId, 7);
  const topPosts = data.topPosts.length
    ? data.topPosts.map((post, index) => `${index + 1}. **Post #${post.id}** • <@${post.user_id}>\n💗 ${post.likes} • 💬 ${post.comments}${post.caption ? ` • ${String(post.caption).replace(/\s+/g, " ").slice(0, 70)}` : ""}`).join("\n\n")
    : "Nenhuma publicação nos últimos 7 dias.";
  const creators = data.creators.length
    ? data.creators.map((row, index) => `${index + 1}. <@${row.user_id}> — **${row.posts} posts** • 💗 ${row.likes} • 💬 ${row.comments}`).join("\n")
    : "Sem atividade suficiente.";
  const interactions = data.totals.likes + data.totals.comments;
  const engagement = data.totals.posts ? (interactions / data.totals.posts).toFixed(1).replace(".", ",") : "0";

  return {
    embeds: [new EmbedBuilder()
      .setColor(hexToInt(cfg.theme?.primary, 0xF4A7B9))
      .setTitle(`📊・ANALYTICS • ${cfg.labels?.social || "Kurogram"}`)
      .setDescription("Visão de atividade real dos últimos **7 dias**. Números manuais de likes/seguidores não entram neste cálculo.")
      .addFields(
        { name: "📸 Posts", value: `**${data.totals.posts}**`, inline: true },
        { name: "💗 Likes", value: `**${data.totals.likes}**`, inline: true },
        { name: "💬 Comentários", value: `**${data.totals.comments}**`, inline: true },
        { name: "👥 Novos follows", value: `**${data.totals.follows}**`, inline: true },
        { name: "⚡ Interações/post", value: `**${engagement}**`, inline: true },
        { name: "🏆 Criadores em destaque", value: creators.slice(0, 1024) },
        { name: "🔥 Posts com mais interação", value: topPosts.slice(0, 1024) },
        { name: "🌐 Histórico total", value: `Perfis: **${data.allTime.profiles || 0}** • Posts: **${data.allTime.posts || 0}** • Likes: **${data.allTime.likes || 0}** • Comentários: **${data.allTime.comments || 0}**` }
      )
      .setFooter({ text: `${cfg.identity?.brandName || "RP"} • Social Analytics` })
      .setTimestamp()],
    components: [new ActionRowBuilder().addComponents(
      button(`${PREFIX}:back`, "Voltar ao painel", "↩️"),
      button(`${PREFIX}:analytics`, "Atualizar", "🔄", ButtonStyle.Primary)
    )]
  };
}

function logsPayload(guildId) {
  const current = socialLogChannelId(guildId);
  const selector = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:logs:set`)
    .setPlaceholder("Selecione o canal de logs do Kurogram")
    .setMinValues(1)
    .setMaxValues(1)
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

  return {
    embeds: [new EmbedBuilder()
      .setColor(hexToInt(getGuildConfig(guildId).theme?.primary, 0xF4A7B9))
      .setTitle("🧾・LOGS DO KUROGRAM")
      .setDescription([
        `**Canal atual:** ${current ? `<#${current}>` : "Não configurado"}`,
        "",
        "Todas as ações feitas pelo **painel administrativo** e pelo comando de manipulação de likes serão registradas aqui.",
        "",
        "Selecione um canal abaixo ou use os logs gerais do bot."
      ].join("\n"))],
    components: [
      new ActionRowBuilder().addComponents(selector),
      new ActionRowBuilder().addComponents(
        button(`${PREFIX}:logs:general`, "Usar logs gerais", "📋"),
        button(`${PREFIX}:back`, "Voltar", "↩️")
      )
    ]
  };
}

function numberModal(customId, title, label, currentValue, placeholder = "0") {
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title.slice(0, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("amount")
          .setLabel(label.slice(0, 45))
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(7)
          .setPlaceholder(placeholder)
          .setValue(String(currentValue ?? 0))
      )
    );
}

function cooldownModal(guildId) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:cooldown`)
    .setTitle("Cooldown de postagem")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("minutes")
          .setLabel("Minutos entre postagens • 0 desativa")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(5)
          .setValue(String(cooldownMinutes(guildId)))
          .setPlaceholder("Ex.: 60")
      )
    );
}

function parseInteger(value, max) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 0 || number > max) return null;
  return number;
}

async function fetchUser(client, userId) {
  return client.users.fetch(String(userId)).catch(() => null);
}

async function cleanupDiscordPosts(guild, posts) {
  let messagesDeleted = 0;
  let threadsDeleted = 0;

  for (const post of posts || []) {
    if (post.thread_id) {
      const thread = guild.channels.cache.get(post.thread_id) ||
        await guild.channels.fetch(post.thread_id).catch(() => null);
      if (thread?.isThread?.()) {
        const ok = await thread.delete("Perfil removido pelo painel do Kurogram")
          .then(() => true)
          .catch(() => false);
        if (ok) threadsDeleted += 1;
      }
    }

    if (post.channel_id && post.message_id) {
      const channel = guild.channels.cache.get(post.channel_id) ||
        await guild.channels.fetch(post.channel_id).catch(() => null);
      if (channel?.isTextBased?.() && channel.messages) {
        const message = await channel.messages.fetch(post.message_id).catch(() => null);
        if (message) {
          const ok = await message.delete().then(() => true).catch(() => false);
          if (ok) messagesDeleted += 1;
        }
      }
    }
  }

  return { messagesDeleted, threadsDeleted };
}

function permissionDenied(interaction) {
  return !canManageSocial(interaction.member, interaction.guildId);
}

const data = new SlashCommandBuilder()
  .setName("kurogram-admin")
  .setDescription("Abre o painel administrativo da rede social.");

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: "❌ Use este comando dentro do servidor.", flags: MessageFlags.Ephemeral });
  }

  if (permissionDenied(interaction)) {
    return interaction.reply({ content: "❌ Apenas Staff ou o cargo de Admin Social pode abrir este painel.", flags: MessageFlags.Ephemeral });
  }

  return interaction.reply({ ...mainPanelPayload(interaction.guildId), flags: MessageFlags.Ephemeral });
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;

  if (!interaction.guild || permissionDenied(interaction)) {
    await interaction.reply({ content: "❌ Você não possui permissão para administrar a rede social.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  if (id === `${PREFIX}:back` || id === `${PREFIX}:refresh`) {
    await interaction.update(mainPanelPayload(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:profiles`) {
    await interaction.update(profileSelectorPayload(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:analytics`) {
    await interaction.update(analyticsPayload(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:cooldown`) {
    await interaction.showModal(cooldownModal(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:logs`) {
    await interaction.update(logsPayload(interaction.guildId));
    return true;
  }

  if (id === `${PREFIX}:logs:general`) {
    updateGuildConfig(interaction.guildId, { channels: { social_logs: null } });
    await sendKurogramAdminLog(interaction.guild, {
      action: "Canal de logs alterado",
      staff: interaction.user,
      details: ["📋 O Kurogram passou a usar o canal de **logs gerais**."]
    });
    await interaction.update(mainPanelPayload(interaction.guildId));
    return true;
  }

  if (id.startsWith(`${PREFIX}:likes:`)) {
    const userId = id.slice(`${PREFIX}:likes:`.length);
    const profile = db.kurogramGetProfile(interaction.guildId, userId);
    if (!profile) {
      await interaction.reply({ content: "❌ Esse perfil não existe mais.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const stats = db.kurogramGetProfileLikeStats(interaction.guildId, userId);
    await interaction.showModal(numberModal(
      `${PREFIX}:modal:likes:${userId}`,
      "Editar likes do perfil",
      "Total exibido de likes",
      stats.displayed,
      "Ex.: 435"
    ));
    return true;
  }

  if (id.startsWith(`${PREFIX}:followers:`)) {
    const userId = id.slice(`${PREFIX}:followers:`.length);
    const profile = db.kurogramGetProfile(interaction.guildId, userId);
    if (!profile) {
      await interaction.reply({ content: "❌ Esse perfil não existe mais.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const stats = db.kurogramGetProfileFollowerStats(interaction.guildId, userId);
    await interaction.showModal(numberModal(
      `${PREFIX}:modal:followers:${userId}`,
      "Editar seguidores do perfil",
      "Total exibido de seguidores",
      stats.displayed,
      "Ex.: 250"
    ));
    return true;
  }

  if (id.startsWith(`${PREFIX}:reset:`)) {
    const userId = id.slice(`${PREFIX}:reset:`.length);
    const profile = db.kurogramGetProfile(interaction.guildId, userId);
    if (!profile) {
      await interaction.reply({ content: "❌ Esse perfil não existe mais.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const beforeLikes = db.kurogramGetProfileLikeStats(interaction.guildId, userId);
    const beforeFollowers = db.kurogramGetProfileFollowerStats(interaction.guildId, userId);
    db.kurogramResetProfileLikeOverride(interaction.guildId, userId);
    db.kurogramResetProfileFollowerOverride(interaction.guildId, userId);

    await sendKurogramAdminLog(interaction.guild, {
      action: "Números manuais resetados",
      staff: interaction.user,
      targetId: userId,
      details: [
        `💗 Likes: **${beforeLikes.displayed}** → **${db.kurogramGetProfileLikeStats(interaction.guildId, userId).displayed}**`,
        `👥 Seguidores: **${beforeFollowers.displayed}** → **${db.kurogramGetProfileFollowerStats(interaction.guildId, userId).displayed}**`
      ]
    });

    const target = await fetchUser(interaction.client, userId);
    await interaction.update(profilePanelPayload(interaction.guildId, target || userId));
    return true;
  }

  if (id.startsWith(`${PREFIX}:delete:ask:`)) {
    const userId = id.slice(`${PREFIX}:delete:ask:`.length);
    const profile = db.kurogramGetProfile(interaction.guildId, userId);
    if (!profile) {
      await interaction.reply({ content: "❌ Esse perfil não existe mais.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const embed = new EmbedBuilder()
      .setColor(0xED4245)
      .setTitle("⚠️ Excluir perfil do Kurogram?")
      .setDescription([
        `<@${userId}> • **@${profile.username}**`,
        "",
        "Isso apagará o perfil, publicações registradas, curtidas/comentários relacionados, seguidores e números manuais.",
        "As mensagens públicas das postagens também serão removidas quando o bot ainda tiver acesso a elas.",
        "",
        "**Esta ação não possui desfazer automático.**"
      ].join("\n"));

    await interaction.update({
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(
        button(`${PREFIX}:delete:confirm:${userId}`, "Sim, excluir perfil", "🗑️", ButtonStyle.Danger),
        button(`${PREFIX}:profile:back:${userId}`, "Cancelar", "↩️")
      )]
    });
    return true;
  }

  if (id.startsWith(`${PREFIX}:profile:back:`)) {
    const userId = id.slice(`${PREFIX}:profile:back:`.length);
    const target = await fetchUser(interaction.client, userId);
    const payload = profilePanelPayload(interaction.guildId, target || userId);
    if (payload) await interaction.update(payload);
    else await interaction.update(profileSelectorPayload(interaction.guildId));
    return true;
  }

  if (id.startsWith(`${PREFIX}:delete:confirm:`)) {
    const userId = id.slice(`${PREFIX}:delete:confirm:`.length);
    const profile = db.kurogramGetProfile(interaction.guildId, userId);
    if (!profile) {
      await interaction.update(profileSelectorPayload(interaction.guildId));
      return true;
    }

    await interaction.deferUpdate();
    const posts = db.kurogramGetUserPosts(interaction.guildId, userId, 1000);
    const cleanup = await cleanupDiscordPosts(interaction.guild, posts);
    const result = db.kurogramDeleteProfile(interaction.guildId, userId);

    await sendKurogramAdminLog(interaction.guild, {
      action: "Perfil excluído",
      staff: interaction.user,
      targetId: userId,
      color: 0xED4245,
      details: [
        `🏷️ Perfil removido: **@${profile.username}**`,
        `📸 Registros de publicações removidos: **${result?.postsDeleted || 0}**`,
        `🧹 Mensagens públicas removidas: **${cleanup.messagesDeleted}**`,
        `💬 Tópicos removidos: **${cleanup.threadsDeleted}**`
      ]
    });

    await interaction.editReply({
      embeds: [new EmbedBuilder()
        .setColor(0x57F287)
        .setTitle("✅ Perfil excluído")
        .setDescription(`<@${userId}> não possui mais perfil na rede social.`)],
      components: [new ActionRowBuilder().addComponents(button(`${PREFIX}:profiles`, "Gerenciar outro perfil", "👤"), button(`${PREFIX}:back`, "Painel", "↩️"))]
    });
    return true;
  }

  return false;
}

async function handleSelectMenu(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;

  if (!interaction.guild || permissionDenied(interaction)) {
    await interaction.reply({ content: "❌ Você não possui permissão para administrar a rede social.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  if (id === `${PREFIX}:profile:select`) {
    const userId = interaction.values?.[0];
    if (!userId) return true;
    const profile = db.kurogramGetProfile(interaction.guildId, userId);
    if (!profile) {
      await interaction.update({
        ...profileSelectorPayload(interaction.guildId),
        content: `❌ <@${userId}> ainda não possui perfil na rede social.`
      });
      return true;
    }

    const target = interaction.users?.get(userId) || await fetchUser(interaction.client, userId);
    await interaction.update(profilePanelPayload(interaction.guildId, target || userId));
    return true;
  }

  if (id === `${PREFIX}:logs:set`) {
    const channelId = interaction.values?.[0];
    if (!channelId) return true;
    updateGuildConfig(interaction.guildId, { channels: { social_logs: channelId } });

    await sendKurogramAdminLog(interaction.guild, {
      action: "Canal de logs configurado",
      staff: interaction.user,
      details: [`🧾 Novo canal: <#${channelId}>`]
    });

    await interaction.update(mainPanelPayload(interaction.guildId));
    return true;
  }

  return false;
}

async function handleModal(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:modal:`)) return false;

  if (!interaction.guild || permissionDenied(interaction)) {
    await interaction.reply({ content: "❌ Você não possui permissão para administrar a rede social.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return true;
  }

  if (id === `${PREFIX}:modal:cooldown`) {
    const value = parseInteger(interaction.fields.getTextInputValue("minutes"), MAX_COOLDOWN_MINUTES);
    if (value === null) {
      await interaction.reply({ content: `❌ Informe um número inteiro entre **0** e **${MAX_COOLDOWN_MINUTES}** minutos.`, flags: MessageFlags.Ephemeral });
      return true;
    }

    const before = cooldownMinutes(interaction.guildId);
    updateGuildConfig(interaction.guildId, { socialSettings: { postCooldownMinutes: value } });

    await sendKurogramAdminLog(interaction.guild, {
      action: "Cooldown de postagem alterado",
      staff: interaction.user,
      details: [`⏱️ **${cooldownText(before)}** → **${cooldownText(value)}**`]
    });

    await interaction.reply({
      content: `✅ Cooldown atualizado para **${cooldownText(value)}**.`,
      ...mainPanelPayload(interaction.guildId),
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (id.startsWith(`${PREFIX}:modal:likes:`)) {
    const userId = id.slice(`${PREFIX}:modal:likes:`.length);
    const amount = parseInteger(interaction.fields.getTextInputValue("amount"), MAX_MANUAL_TOTAL);
    if (amount === null) {
      await interaction.reply({ content: `❌ Informe um número inteiro entre **0** e **${MAX_MANUAL_TOTAL.toLocaleString("pt-BR")}**.`, flags: MessageFlags.Ephemeral });
      return true;
    }
    if (!db.kurogramGetProfile(interaction.guildId, userId)) {
      await interaction.reply({ content: "❌ Esse perfil não existe mais.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const before = db.kurogramGetProfileLikeStats(interaction.guildId, userId);
    db.kurogramSetProfileLikeOverride(interaction.guildId, userId, amount, interaction.user.id);

    await sendKurogramAdminLog(interaction.guild, {
      action: "Likes do perfil editados",
      staff: interaction.user,
      targetId: userId,
      details: [`💗 **${before.displayed}** → **${amount}**`, `📊 Automático atual: **${before.automatic}**`]
    });

    const target = await fetchUser(interaction.client, userId);
    await interaction.reply({
      content: "✅ Likes exibidos atualizados.",
      ...profilePanelPayload(interaction.guildId, target || userId),
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (id.startsWith(`${PREFIX}:modal:followers:`)) {
    const userId = id.slice(`${PREFIX}:modal:followers:`.length);
    const amount = parseInteger(interaction.fields.getTextInputValue("amount"), MAX_MANUAL_TOTAL);
    if (amount === null) {
      await interaction.reply({ content: `❌ Informe um número inteiro entre **0** e **${MAX_MANUAL_TOTAL.toLocaleString("pt-BR")}**.`, flags: MessageFlags.Ephemeral });
      return true;
    }
    if (!db.kurogramGetProfile(interaction.guildId, userId)) {
      await interaction.reply({ content: "❌ Esse perfil não existe mais.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const before = db.kurogramGetProfileFollowerStats(interaction.guildId, userId);
    db.kurogramSetProfileFollowerOverride(interaction.guildId, userId, amount, interaction.user.id);

    await sendKurogramAdminLog(interaction.guild, {
      action: "Seguidores do perfil editados",
      staff: interaction.user,
      targetId: userId,
      details: [`👥 **${before.displayed}** → **${amount}**`, `📊 Real atual: **${before.automatic}**`]
    });

    const target = await fetchUser(interaction.client, userId);
    await interaction.reply({
      content: "✅ Seguidores exibidos atualizados.",
      ...profilePanelPayload(interaction.guildId, target || userId),
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  return false;
}

module.exports = {
  data,
  execute,
  handleButton,
  handleSelectMenu,
  handleModal,
  skipGlobalLog: true
};
