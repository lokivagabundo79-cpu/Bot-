const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require("discord.js");

const { canManage } = require("../utils/permissions");
const {
  getGuildConfig,
  updateGuildConfig,
  hexToInt,
  normalizeHex,
  syncGuildCommandAliases,
  isModuleEnabled
} = require("../utils/guild-customization");
const { installModule } = require("../utils/server-installer");
const { buildMemberEmbed } = require("../systems/welcome/service");

const PREFIX = "welcome";

const data = new SlashCommandBuilder()
  .setName("boasvindas")
  .setDescription("Configura as mensagens automáticas de entrada e saída.");

function input(customId, label, value = "", options = {}) {
  const field = new TextInputBuilder()
    .setCustomId(customId)
    .setLabel(String(label).slice(0, 45))
    .setStyle(options.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(options.required !== false)
    .setMaxLength(options.maxLength || (options.paragraph ? 4000 : 256));
  if (String(value || "")) field.setValue(String(value).slice(0, field.data.max_length));
  if (options.placeholder) field.setPlaceholder(String(options.placeholder).slice(0, 100));
  return new ActionRowBuilder().addComponents(field);
}

function channelMention(guild, id) {
  return id && guild.channels.cache.has(String(id)) ? `<#${id}>` : "⚠️ Não definido";
}

function configPayload(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const settings = cfg.welcomeSystem || {};
  const moduleEnabled = isModuleEnabled(interaction.guildId, "welcome");
  const anyEnabled = moduleEnabled && (settings.welcomeEnabled === true || settings.leaveEnabled === true);

  const embed = new EmbedBuilder()
    .setColor(hexToInt(settings.welcomeColor || cfg.theme?.primary || "#5865F2", 0x5865F2))
    .setTitle("👋・BOAS-VINDAS & SAÍDA")
    .setDescription([
      "Configure o que acontece quando alguém **entra** ou **sai** do servidor.",
      "O painel do Discord e a Dashboard usam agora a **mesma configuração**.",
      "",
      "**Placeholders:** `{mention}` `{username}` `{displayname}` `{server}` `{members}` `{id}`"
    ].join("\n"))
    .addFields(
      { name: "⚡ Sistema", value: anyEnabled ? "🟢 **Ativo**" : "⚫ **Desativado**", inline: true },
      { name: "👋 Entrada", value: `${settings.welcomeEnabled === true ? "🟢" : "⚫"} ${channelMention(interaction.guild, settings.welcomeChannelId)}`, inline: true },
      { name: "🚪 Saída", value: `${settings.leaveEnabled === true ? "🟢" : "⚫"} ${channelMention(interaction.guild, settings.leaveChannelId)}`, inline: true },
      { name: "💌 DM de boas-vindas", value: settings.welcomeDmEnabled === true ? "🟢 Ativada" : "⚫ Desativada", inline: true },
      { name: "🔔 Marcar membro", value: settings.welcomePingUser === false ? "⚫ Não" : "🟢 Sim", inline: true },
      { name: "🖼️ Avatar no embed", value: settings.welcomeShowAvatar === false && settings.leaveShowAvatar === false ? "⚫ Não" : "🟢 Sim", inline: true }
    )
    .setFooter({ text: "Nexora • Entrada e saída sincronizadas" });
  if (settings.showTimestamp !== false) embed.setTimestamp();

  const entrySelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:entry`)
    .setPlaceholder("Escolher canal de entrada")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);

  const exitSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:exit`)
    .setPlaceholder("Escolher canal de saída")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);

  const main = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:toggle`).setLabel(anyEnabled ? "Desativar tudo" : "Ativar entrada + saída").setEmoji(anyEnabled ? "⏸️" : "▶️").setStyle(anyEnabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}:messages`).setLabel("Mensagens").setEmoji("✍️").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${PREFIX}:visual`).setLabel("Visual").setEmoji("🎨").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:preview`).setLabel("Prévia").setEmoji("👁️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:repair`).setLabel("Criar/Reparar").setEmoji("🛠️").setStyle(ButtonStyle.Secondary)
  );

  const options = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:entrytoggle`).setLabel(settings.welcomeEnabled === true ? "Entrada: ON" : "Entrada: OFF").setStyle(settings.welcomeEnabled === true ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:exittoggle`).setLabel(settings.leaveEnabled === true ? "Saída: ON" : "Saída: OFF").setStyle(settings.leaveEnabled === true ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:dm`).setLabel(settings.welcomeDmEnabled === true ? "DM: ON" : "DM: OFF").setEmoji("💌").setStyle(settings.welcomeDmEnabled === true ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:ping`).setLabel(settings.welcomePingUser === false ? "Marcação: OFF" : "Marcação: ON").setEmoji("🔔").setStyle(settings.welcomePingUser === false ? ButtonStyle.Secondary : ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}:avatar`).setLabel(settings.welcomeShowAvatar === false && settings.leaveShowAvatar === false ? "Avatar: OFF" : "Avatar: ON").setEmoji("🖼️").setStyle(settings.welcomeShowAvatar === false && settings.leaveShowAvatar === false ? ButtonStyle.Secondary : ButtonStyle.Success)
  );

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(entrySelect), new ActionRowBuilder().addComponents(exitSelect), main, options] };
}

function messageModal(guildId) {
  const s = getGuildConfig(guildId).welcomeSystem || {};
  return new ModalBuilder().setCustomId(`${PREFIX}:modal:messages`).setTitle("Mensagens de entrada e saída").addComponents(
    input("welcomeTitle", "Título da entrada", s.welcomeTitle || "👋 Bem-vindo(a)!", { maxLength: 256 }),
    input("welcomeMessage", "Mensagem da entrada", s.welcomeMessage || "Bem-vindo(a), {mention}, ao **{server}**!", { paragraph: true, maxLength: 4000 }),
    input("leaveTitle", "Título da saída", s.leaveTitle || "👋 Até mais!", { maxLength: 256 }),
    input("leaveMessage", "Mensagem da saída", s.leaveMessage || "**{username}** saiu de **{server}**.", { paragraph: true, maxLength: 4000 })
  );
}

function visualModal(guildId) {
  const s = getGuildConfig(guildId).welcomeSystem || {};
  return new ModalBuilder().setCustomId(`${PREFIX}:modal:visual`).setTitle("Visual das boas-vindas").addComponents(
    input("welcomeColor", "Cor da entrada em HEX", s.welcomeColor || "#5865F2", { maxLength: 7 }),
    input("leaveColor", "Cor da saída em HEX", s.leaveColor || "#ED4245", { maxLength: 7 }),
    input("welcomeBannerUrl", "Banner da entrada (URL)", s.welcomeBannerUrl || s.bannerUrl || "", { required: false, maxLength: 500, placeholder: "https://..." }),
    input("leaveBannerUrl", "Banner da saída (URL)", s.leaveBannerUrl || s.bannerUrl || "", { required: false, maxLength: 500, placeholder: "https://..." })
  );
}

async function requireManage(interaction) {
  if (canManage(interaction.member)) return true;
  await interaction.reply({ content: "❌ Apenas a Staff pode configurar as boas-vindas.", flags: MessageFlags.Ephemeral }).catch(() => null);
  return false;
}


function syncInstalledWelcomeChannels(guildId) {
  const cfg = getGuildConfig(guildId);
  const patch = {};
  if (!cfg.welcomeSystem?.welcomeChannelId && cfg.channels?.welcome_entry) patch.welcomeChannelId = String(cfg.channels.welcome_entry);
  if (!cfg.welcomeSystem?.leaveChannelId && cfg.channels?.welcome_exit) patch.leaveChannelId = String(cfg.channels.welcome_exit);
  if (Object.keys(patch).length) updateGuildConfig(guildId, { welcomeSystem: patch });
  return getGuildConfig(guildId);
}

async function execute(interaction) {
  if (!(await requireManage(interaction))) return;
  await interaction.reply({ ...configPayload(interaction), flags: MessageFlags.Ephemeral });
}

async function handleSelectMenu(interaction) {
  if (!interaction.customId?.startsWith(`${PREFIX}:`)) return false;
  if (!(await requireManage(interaction))) return true;
  if (![`${PREFIX}:entry`, `${PREFIX}:exit`].includes(interaction.customId)) return false;
  const channelId = interaction.values?.[0];
  if (!channelId) return true;
  const field = interaction.customId === `${PREFIX}:entry` ? "welcomeChannelId" : "leaveChannelId";
  updateGuildConfig(interaction.guildId, { welcomeSystem: { [field]: channelId } });
  await interaction.update(configPayload(interaction));
  return true;
}

async function handleButton(interaction) {
  if (!interaction.customId?.startsWith(`${PREFIX}:`)) return false;
  if (!(await requireManage(interaction))) return true;
  const action = interaction.customId.split(":")[1];
  const cfg = getGuildConfig(interaction.guildId);
  const settings = cfg.welcomeSystem || {};

  if (action === "messages") { await interaction.showModal(messageModal(interaction.guildId)); return true; }
  if (action === "visual") { await interaction.showModal(visualModal(interaction.guildId)); return true; }
  if (action === "preview") {
    await interaction.reply({ content: "**Prévia da entrada e da saída:**", embeds: [buildMemberEmbed(interaction.member, "welcome", { test: true }), buildMemberEmbed(interaction.member, "leave", { test: true })], flags: MessageFlags.Ephemeral });
    return true;
  }
  if (action === "dm") {
    updateGuildConfig(interaction.guildId, { welcomeSystem: { welcomeDmEnabled: settings.welcomeDmEnabled !== true } });
    await interaction.update(configPayload(interaction)); return true;
  }
  if (action === "ping") {
    updateGuildConfig(interaction.guildId, { welcomeSystem: { welcomePingUser: settings.welcomePingUser === false } });
    await interaction.update(configPayload(interaction)); return true;
  }
  if (action === "avatar") {
    const next = settings.welcomeShowAvatar === false && settings.leaveShowAvatar === false;
    updateGuildConfig(interaction.guildId, { welcomeSystem: { welcomeShowAvatar: next, leaveShowAvatar: next } });
    await interaction.update(configPayload(interaction)); return true;
  }
  if (action === "entrytoggle" || action === "exittoggle") {
    const field = action === "entrytoggle" ? "welcomeEnabled" : "leaveEnabled";
    const otherField = action === "entrytoggle" ? "leaveEnabled" : "welcomeEnabled";
    const next = settings[field] !== true;
    const moduleNext = next || settings[otherField] === true;
    updateGuildConfig(interaction.guildId, {
      modules: { welcome: moduleNext },
      moduleOptIn: { welcome: moduleNext },
      welcomeSystem: { [field]: next }
    });
    await interaction.update(configPayload(interaction)); return true;
  }
  if (action === "repair") {
    await interaction.deferUpdate();
    updateGuildConfig(interaction.guildId, { modules: { welcome: true }, moduleOptIn: { welcome: true } });
    const result = await installModule(interaction.guild, "welcome", { actorId: interaction.user.id });
    syncInstalledWelcomeChannels(interaction.guildId);
    const created = (result.channels?.created?.length || 0) + (result.roles?.created?.length || 0);
    await interaction.editReply({ content: `✅ Estrutura verificada. Criados agora: **${created}** recurso(s).`, ...configPayload(interaction) });
    return true;
  }
  if (action === "toggle") {
    const currentlyOn = isModuleEnabled(interaction.guildId, "welcome") && (settings.welcomeEnabled === true || settings.leaveEnabled === true);
    const next = !currentlyOn;
    await interaction.deferUpdate();
    updateGuildConfig(interaction.guildId, {
      modules: { welcome: next }, moduleOptIn: { welcome: next },
      welcomeSystem: { welcomeEnabled: next, leaveEnabled: next }
    });
    let summary;
    if (next) {
      const result = await installModule(interaction.guild, "welcome", { actorId: interaction.user.id });
      syncInstalledWelcomeChannels(interaction.guildId);
      const created = (result.channels?.created?.length || 0) + (result.roles?.created?.length || 0);
      summary = `👋 **Entrada e saída ativadas.** Criados agora: **${created}** recurso(s).`;
    } else {
      summary = "⏸️ **Entrada e saída desativadas.** Os canais foram preservados para você reativar depois sem perder a organização.";
    }
    if (interaction.client?.commands) await syncGuildCommandAliases(interaction.guild, interaction.client.commands).catch(() => null);
    await interaction.editReply({ content: summary, ...configPayload(interaction) });
    return true;
  }
  return false;
}

async function handleModal(interaction) {
  if (!interaction.customId?.startsWith(`${PREFIX}:modal:`)) return false;
  if (!(await requireManage(interaction))) return true;
  const action = interaction.customId.split(":")[2];
  if (action === "messages") {
    updateGuildConfig(interaction.guildId, { welcomeSystem: {
      welcomeTitle: interaction.fields.getTextInputValue("welcomeTitle").trim(),
      welcomeMessage: interaction.fields.getTextInputValue("welcomeMessage").trim(),
      leaveTitle: interaction.fields.getTextInputValue("leaveTitle").trim(),
      leaveMessage: interaction.fields.getTextInputValue("leaveMessage").trim()
    }});
    await interaction.reply({ content: "✅ Mensagens de entrada e saída atualizadas.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (action === "visual") {
    const welcomeColor = normalizeHex(interaction.fields.getTextInputValue("welcomeColor").trim(), null);
    const leaveColor = normalizeHex(interaction.fields.getTextInputValue("leaveColor").trim(), null);
    const welcomeBannerUrl = interaction.fields.getTextInputValue("welcomeBannerUrl").trim();
    const leaveBannerUrl = interaction.fields.getTextInputValue("leaveBannerUrl").trim();
    if (!welcomeColor || !leaveColor) {
      await interaction.reply({ content: "❌ Cor inválida. Use HEX como `#5865F2`.", flags: MessageFlags.Ephemeral }); return true;
    }
    for (const value of [welcomeBannerUrl, leaveBannerUrl]) {
      if (value && !/^https?:\/\//i.test(value)) {
        await interaction.reply({ content: "❌ Os banners precisam usar URL `http://` ou `https://`.", flags: MessageFlags.Ephemeral }); return true;
      }
    }
    updateGuildConfig(interaction.guildId, { welcomeSystem: { welcomeColor, leaveColor, welcomeBannerUrl, leaveBannerUrl } });
    await interaction.reply({ content: "✅ Visual das boas-vindas atualizado.", flags: MessageFlags.Ephemeral });
    return true;
  }
  return false;
}

module.exports = { data, execute, handleSelectMenu, handleButton, handleModal };
