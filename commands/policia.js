const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require("discord.js");

const policeDb = require("../systems/police/database");
const { canManagePolice } = require("../utils/permissions");
const {
  getGuildConfig,
  getRoleId,
  getChannelId,
  hexToInt
} = require("../utils/guild-customization");
const { sendLog } = require("../utils/logs");
const { moduleColor, appearanceFor } = require("../utils/module-appearance");

const PREFIX = "police";

function e(content, extra = {}) {
  return { content, flags: MessageFlags.Ephemeral, ...extra };
}

function clampText(value, max = 1000) {
  const text = String(value || "").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function formatMoney(guildId, value) {
  const cfg = getGuildConfig(guildId);
  const currency = cfg.labels?.currency || "¥";
  return `${currency}${Number(value || 0).toLocaleString("pt-BR")}`;
}

function formatTs(ms, style = "f") {
  if (!ms) return "—";
  return `<t:${Math.floor(Number(ms) / 1000)}:${style}>`;
}

function statusLabel(status) {
  return {
    open: "🟡 Aberto",
    closed: "✅ Encerrado",
    seized: "📦 Apreendido",
    returned: "↩️ Devolvido",
    destroyed: "🔥 Destruído",
    active: "🔴 Ativo",
    released: "🔓 Liberado",
    resolved: "✅ Resolvido"
  }[status] || status;
}

function severityBar(level = 1) {
  const n = Math.max(1, Math.min(5, Number(level) || 1));
  return `${"🔴".repeat(n)}${"⚫".repeat(5 - n)} • ${n}/5`;
}

function wantedStars(level = 1) {
  const n = Math.max(1, Math.min(5, Number(level) || 1));
  return `${"⭐".repeat(n)}${"☆".repeat(5 - n)}`;
}

function policeColor(guildId, fallback = 0x3498DB) {
  return moduleColor(guildId, 'police', 'primary', fallback);
}

function policeTone(guildId, tone, fallback) {
  return moduleColor(guildId, 'police', tone, fallback);
}

function decoratePoliceEmbed(embed, guildId, { preserveThumbnail = false } = {}) {
  const appearance = appearanceFor(guildId, 'police');
  if (/^https?:\/\//i.test(appearance.bannerUrl || '')) embed.setImage(appearance.bannerUrl);
  if (!preserveThumbnail && /^https?:\/\//i.test(appearance.thumbnailUrl || '')) embed.setThumbnail(appearance.thumbnailUrl);
  if (appearance.footer) embed.setFooter({ text: appearance.footer.slice(0, 2048) });
  return embed;
}

async function ensurePolice(interaction) {
  if (canManagePolice(interaction.member)) return true;
  await interaction.reply(e("🚫 Você precisa ser **Policial** ou membro da **Staff** para usar esse sistema.")).catch(() => null);
  return false;
}

async function fetchUser(interaction, userId) {
  return interaction.client.users.fetch(String(userId)).catch(() => null);
}

async function setPrisonerRole(guild, userId, active) {
  const roleId = getRoleId(guild.id, "prisoner", null);
  if (!roleId) return { configured: false, changed: false };
  const member = await guild.members.fetch(String(userId)).catch(() => null);
  if (!member) return { configured: true, changed: false };

  try {
    if (active && !member.roles.cache.has(roleId)) {
      await member.roles.add(roleId, "Sistema policial: prisão ativa");
      return { configured: true, changed: true };
    }
    if (!active && member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, "Sistema policial: libertação");
      return { configured: true, changed: true };
    }
  } catch {
    return { configured: true, changed: false, failed: true };
  }

  return { configured: true, changed: false };
}

async function logPolice(guild, embed) {
  const channelId = getChannelId(
    guild.id,
    "police_logs",
    getChannelId(guild.id, "logs", process.env.LOG_CHANNEL_ID || null)
  );
  return sendLog(guild, channelId, embed);
}

async function publishPoliceEvent(guild, channelKey, embed) {
  const targetId = getChannelId(guild.id, channelKey, null);
  let sentToTarget = false;

  if (targetId) {
    const channel = guild.channels.cache.get(String(targetId))
      || await guild.channels.fetch(String(targetId)).catch(() => null);
    if (channel?.isTextBased?.()) {
      await channel.send({ embeds: [embed] }).catch(() => null);
      sentToTarget = true;
    }
  }

  const logsId = getChannelId(
    guild.id,
    "police_logs",
    getChannelId(guild.id, "logs", process.env.LOG_CHANNEL_ID || null)
  );

  if (!sentToTarget || String(logsId || "") !== String(targetId || "")) {
    await sendLog(guild, logsId, embed).catch(() => null);
  }
}

function panelComponents(userId, activeArrest = null, wanted = null) {
  const first = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:arrest:${userId}`)
      .setLabel("Prender")
      .setEmoji("🚓")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(Boolean(activeArrest)),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:release:${userId}`)
      .setLabel("Libertar")
      .setEmoji("🔓")
      .setStyle(ButtonStyle.Success)
      .setDisabled(!activeArrest),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:report:${userId}`)
      .setLabel("Boletim")
      .setEmoji("📄")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:seize:${userId}`)
      .setLabel("Apreender")
      .setEmoji("📦")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:wanted:${userId}`)
      .setLabel(wanted ? "Editar procurado" : "Marcar procurado")
      .setEmoji("🚨")
      .setStyle(ButtonStyle.Secondary)
  );

  const second = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:history:${userId}`)
      .setLabel("Histórico")
      .setEmoji("📚")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:items:${userId}`)
      .setLabel("Itens apreendidos")
      .setEmoji("🧾")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:refresh:${userId}`)
      .setLabel("Atualizar")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:unwanted:${userId}`)
      .setLabel("Remover procurado")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success)
      .setDisabled(!wanted),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:home`)
      .setLabel("Trocar pessoa")
      .setEmoji("↩️")
      .setStyle(ButtonStyle.Secondary)
  );

  return [first, second];
}

async function buildPanel(interaction, user) {
  const summary = policeDb.getSummary(interaction.guildId, user.id);
  const active = summary.activeArrest;
  const wanted = summary.wanted;
  const latestReports = policeDb.listReports(interaction.guildId, user.id, 3);
  const latestItems = policeDb.listSeizures(interaction.guildId, user.id, 3, true);

  const reportText = latestReports.length
    ? latestReports.map(r => `• **#${r.id}** ${statusLabel(r.status)} • ${clampText(r.title, 60)} • gravidade ${r.severity}/5`).join("\n")
    : "Nenhum boletim registrado.";

  const itemText = latestItems.length
    ? latestItems.map(s => `• **#${s.id}** ${s.quantity}x ${clampText(s.item_name, 55)}`).join("\n")
    : "Nenhum item sob custódia.";

  const embed = new EmbedBuilder()
    .setTitle(`🚔・PAINEL POLICIAL • ${user.username}`)
    .setDescription(`Ficha policial de ${user}. Use os botões abaixo para registrar ações.`)
    .setThumbnail(user.displayAvatarURL({ size: 256 }))
    .addFields(
      {
        name: "🚨 Situação",
        value: wanted
          ? `**PROCURADO** ${wantedStars(wanted.level)}\n${clampText(wanted.reason, 250)}${wanted.reward ? `\n💰 Recompensa: **${formatMoney(interaction.guildId, wanted.reward)}**` : ""}`
          : "✅ Sem mandado de procura ativo.",
        inline: false
      },
      {
        name: "🔒 Prisão",
        value: active
          ? `**ATIVA • #${active.id}**\n📍 ${active.cell || "Cela não informada"}\n⏱️ Liberação: ${formatTs(active.expected_release_at, "R")}\n📝 ${clampText(active.reason, 220)}`
          : "🔓 Não está preso.",
        inline: false
      },
      {
        name: "📄 Boletins",
        value: `**${summary.reportsTotal}** no total • **${summary.reportsOpen}** abertos\n${reportText}`,
        inline: false
      },
      {
        name: "📦 Itens apreendidos",
        value: `**${summary.seizuresActive}** registros ativos • **${summary.seizedQuantity}** itens/unidades\n${itemText}`,
        inline: false
      },
      {
        name: "⛓️ Histórico de prisões",
        value: `**${summary.arrestsTotal}** registro(s)`,
        inline: true
      },
      {
        name: "🆔 Usuário",
        value: `\`${user.id}\``,
        inline: true
      }
    )
    .setColor(wanted ? policeTone(interaction.guildId, 'error', 0xED4245) : policeColor(interaction.guildId))
    .setFooter({ text: `${getGuildConfig(interaction.guildId).identity?.brandName || "RP"} • Sistema Policial` })
    .setTimestamp();
  decoratePoliceEmbed(embed, interaction.guildId, { preserveThumbnail: true });

  return {
    embeds: [embed],
    components: panelComponents(user.id, active, wanted)
  };
}

function historyEmbeds(guildId, user) {
  const reports = policeDb.listReports(guildId, user.id, 10);
  const arrests = policeDb.listArrests(guildId, user.id, 10);
  const seizures = policeDb.listSeizures(guildId, user.id, 10, false);
  const wanted = policeDb.listWantedHistory(guildId, user.id, 5);

  const reportText = reports.length
    ? reports.map(r => `**#${r.id}** • ${statusLabel(r.status)} • G${r.severity}/5\n${clampText(r.title, 90)} • ${formatTs(r.created_at, "d")}`).join("\n\n")
    : "Nenhum boletim.";

  const arrestText = arrests.length
    ? arrests.map(a => `**#${a.id}** • ${statusLabel(a.status)} • ${a.duration_minutes} min\n${clampText(a.reason, 100)} • ${formatTs(a.started_at, "d")}`).join("\n\n")
    : "Nenhuma prisão.";

  const seizureText = seizures.length
    ? seizures.map(s => `**#${s.id}** • ${statusLabel(s.status)} • ${s.quantity}x ${clampText(s.item_name, 80)}\n${formatTs(s.created_at, "d")}`).join("\n\n")
    : "Nenhuma apreensão.";

  const wantedText = wanted.length
    ? wanted.map(w => `**#${w.id}** • ${statusLabel(w.status)} • ${wantedStars(w.level)}\n${clampText(w.reason, 100)}`).join("\n\n")
    : "Nenhum mandado.";

  return [
    new EmbedBuilder()
      .setTitle(`📚・HISTÓRICO POLICIAL • ${user.username}`)
      .setThumbnail(user.displayAvatarURL({ size: 128 }))
      .addFields(
        { name: "📄 Boletins recentes", value: clampText(reportText, 1024) },
        { name: "⛓️ Prisões recentes", value: clampText(arrestText, 1024) },
        { name: "📦 Apreensões recentes", value: clampText(seizureText, 1024) },
        { name: "🚨 Histórico de procura", value: clampText(wantedText, 1024) }
      )
      .setColor(policeColor(guildId))
      .setTimestamp()
  ];
}

function itemsEmbed(guildId, user) {
  const items = policeDb.listSeizures(guildId, user.id, 20, false);
  const body = items.length
    ? items.map(s => {
        const note = s.notes ? `\n> ${clampText(s.notes, 140)}` : "";
        return `**#${s.id}** • ${statusLabel(s.status)}\n📦 **${s.quantity}x ${clampText(s.item_name, 100)}**\n👮 <@${s.officer_id}> • ${formatTs(s.created_at, "d")}${note}`;
      }).join("\n\n")
    : "Nenhum item foi apreendido deste usuário.";

  return new EmbedBuilder()
    .setTitle(`📦・ITENS APREENDIDOS • ${user.username}`)
    .setDescription(clampText(body, 4000))
    .setColor(policeColor(guildId))
    .setThumbnail(user.displayAvatarURL({ size: 128 }))
    .setTimestamp();
}

function parseDurationText(input) {
  const raw = String(input || "").trim().toLowerCase();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/^(\d+)\s*(m|min|h|d)$/i);
  if (!match) return null;
  const n = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === "h") return n * 60;
  if (unit === "d") return n * 1440;
  return n;
}

function parseUserId(input) {
  const match = String(input || "").match(/(\d{15,22})/);
  return match ? match[1] : null;
}

async function performArrest(interaction, user, durationMinutes, reason, cell = null) {
  const minutes = Math.max(1, Math.min(43_200, Number(durationMinutes) || 0));
  if (!minutes) throw new Error("Duração inválida.");

  const arrest = policeDb.createArrest(
    interaction.guildId,
    user.id,
    interaction.user.id,
    reason,
    minutes,
    cell
  );

  const roleResult = await setPrisonerRole(interaction.guild, user.id, true);

  const embed = new EmbedBuilder()
    .setTitle("🚓・PRISÃO REGISTRADA")
    .setDescription(`${user} foi colocado sob custódia.`)
    .addFields(
      { name: "🆔 Prisão", value: `#${arrest.id}`, inline: true },
      { name: "⏱️ Duração", value: `${minutes} min`, inline: true },
      { name: "📍 Cela", value: cell || "Não informada", inline: true },
      { name: "🔓 Previsão de liberdade", value: `${formatTs(arrest.expected_release_at, "f")} (${formatTs(arrest.expected_release_at, "R")})` },
      { name: "📝 Motivo", value: clampText(reason, 1024) },
      { name: "👮 Responsável", value: `${interaction.user}` }
    )
    .setColor(policeTone(interaction.guildId, 'error', 0xED4245))
    .setThumbnail(user.displayAvatarURL({ size: 128 }))
    .setTimestamp();

  if (!roleResult.configured) {
    embed.addFields({ name: "⚠️ Cargo de preso", value: "Nenhum cargo **Prisioneiro** foi configurado em `/staff → Personalizar Nexora`.", inline: false });
  } else if (roleResult.failed) {
    embed.addFields({ name: "⚠️ Cargo de preso", value: "A prisão foi registrada, mas o bot não conseguiu adicionar o cargo de Prisioneiro.", inline: false });
  }

  await publishPoliceEvent(interaction.guild, "police_arrests", embed);
  await user.send({
    embeds: [new EmbedBuilder(embed.toJSON()).setTitle(`🚓 Você foi preso em ${interaction.guild.name}`)]
  }).catch(() => null);

  return { arrest, embed };
}

async function performRelease(interaction, user, reason = "Libertado pela polícia") {
  const active = policeDb.getActiveArrest(interaction.guildId, user.id);
  if (!active) return null;

  const released = policeDb.releaseActiveArrest(
    interaction.guildId,
    user.id,
    interaction.user.id,
    reason
  );
  await setPrisonerRole(interaction.guild, user.id, false);

  const embed = new EmbedBuilder()
    .setTitle("🔓・LIBERTAÇÃO REGISTRADA")
    .setDescription(`${user} foi liberado da custódia.`)
    .addFields(
      { name: "🆔 Prisão", value: `#${active.id}`, inline: true },
      { name: "👮 Liberado por", value: `${interaction.user}`, inline: true },
      { name: "📝 Motivo", value: clampText(reason, 1024) }
    )
    .setColor(policeTone(interaction.guildId, 'success', 0x57F287))
    .setThumbnail(user.displayAvatarURL({ size: 128 }))
    .setTimestamp();

  await publishPoliceEvent(interaction.guild, "police_arrests", embed);
  await user.send({ content: `🔓 Você foi liberado da prisão em **${interaction.guild.name}**.\n**Motivo:** ${reason}` }).catch(() => null);
  return { released, embed };
}

async function performReport(interaction, user, data) {
  const report = policeDb.createReport({
    guildId: interaction.guildId,
    suspectId: user.id,
    victimId: data.victimId || null,
    officerId: interaction.user.id,
    title: data.title,
    description: data.description,
    severity: data.severity,
    fine: data.fine || 0
  });

  const embed = new EmbedBuilder()
    .setTitle("📄・BOLETIM DE OCORRÊNCIA")
    .setDescription(`Novo registro policial envolvendo ${user}.`)
    .addFields(
      { name: "🆔 B.O.", value: `#${report.id}`, inline: true },
      { name: "🚨 Gravidade", value: severityBar(report.severity), inline: true },
      { name: "📌 Status", value: statusLabel(report.status), inline: true },
      { name: "🏷️ Ocorrência", value: clampText(report.title, 256) },
      { name: "📝 Descrição", value: clampText(report.description, 1024) },
      { name: "👮 Registrado por", value: `${interaction.user}`, inline: true },
      { name: "👤 Vítima", value: report.victim_id ? `<@${report.victim_id}>` : "Não informada", inline: true },
      { name: "💰 Multa", value: report.fine ? formatMoney(interaction.guildId, report.fine) : "Sem multa", inline: true }
    )
    .setColor(policeTone(interaction.guildId, 'warning', 0xFEE75C))
    .setThumbnail(user.displayAvatarURL({ size: 128 }))
    .setTimestamp();

  await publishPoliceEvent(interaction.guild, "police_reports", embed);
  return { report, embed };
}

async function performSeizure(interaction, user, data) {
  const item = policeDb.createSeizure({
    guildId: interaction.guildId,
    userId: user.id,
    officerId: interaction.user.id,
    itemName: data.itemName,
    quantity: data.quantity,
    notes: data.notes || null
  });

  const embed = new EmbedBuilder()
    .setTitle("📦・ITEM APREENDIDO")
    .setDescription(`Um item foi colocado sob custódia policial.`)
    .addFields(
      { name: "🆔 Registro", value: `#${item.id}`, inline: true },
      { name: "👤 Proprietário", value: `${user}`, inline: true },
      { name: "👮 Apreendido por", value: `${interaction.user}`, inline: true },
      { name: "📦 Item", value: `**${item.quantity}x ${clampText(item.item_name, 200)}**` },
      { name: "📝 Observações", value: item.notes ? clampText(item.notes, 1024) : "Sem observações." }
    )
    .setColor(policeColor(interaction.guildId, 0x5865F2))
    .setThumbnail(user.displayAvatarURL({ size: 128 }))
    .setTimestamp();

  await publishPoliceEvent(interaction.guild, "police_seizures", embed);
  return { item, embed };
}

async function performWanted(interaction, user, data) {
  const wanted = policeDb.setWanted({
    guildId: interaction.guildId,
    userId: user.id,
    officerId: interaction.user.id,
    level: data.level,
    reason: data.reason,
    reward: data.reward || 0
  });

  const embed = new EmbedBuilder()
    .setTitle("🚨・PROCURADO")
    .setDescription(`${user} foi incluído na lista de procurados.`)
    .addFields(
      { name: "⭐ Nível", value: wantedStars(wanted.level), inline: true },
      { name: "💰 Recompensa", value: wanted.reward ? formatMoney(interaction.guildId, wanted.reward) : "Nenhuma", inline: true },
      { name: "👮 Emitido por", value: `${interaction.user}`, inline: true },
      { name: "📝 Motivo", value: clampText(wanted.reason, 1024) }
    )
    .setColor(policeTone(interaction.guildId, 'error', 0xED4245))
    .setThumbnail(user.displayAvatarURL({ size: 128 }))
    .setTimestamp();

  await publishPoliceEvent(interaction.guild, "police_wanted", embed);
  return { wanted, embed };
}

function modalInput(id, label, style = TextInputStyle.Short, opts = {}) {
  const input = new TextInputBuilder()
    .setCustomId(id)
    .setLabel(label.slice(0, 45))
    .setStyle(style)
    .setRequired(opts.required !== false);
  if (opts.placeholder) input.setPlaceholder(opts.placeholder.slice(0, 100));
  if (opts.value) input.setValue(String(opts.value).slice(0, opts.maxLength || 4000));
  if (opts.minLength) input.setMinLength(opts.minLength);
  if (opts.maxLength) input.setMaxLength(opts.maxLength);
  return new ActionRowBuilder().addComponents(input);
}


function policeHomePayload(interaction) {
  const wanted = policeDb.listWanted(interaction.guildId, 25);
  const cfg = getGuildConfig(interaction.guildId);
  const embed = new EmbedBuilder()
    .setTitle("🚔・CENTRAL POLICIAL")
    .setDescription([
      "Escolha uma pessoa abaixo para abrir a **ficha policial completa**.",
      "",
      "No painel da pessoa você pode **prender, libertar, registrar B.O., apreender itens, marcar como procurado e consultar o histórico**.",
      "",
      `🚨 Procurados agora: **${wanted.length}**`
    ].join("\n"))
    .setColor(policeColor(interaction.guildId))
    .setFooter({ text: `${cfg.identity?.brandName || "RP"} • Polícia` })
    .setTimestamp();
  decoratePoliceEmbed(embed, interaction.guildId);

  const selector = new UserSelectMenuBuilder()
    .setCustomId(`${PREFIX}:select:user`)
    .setPlaceholder("Selecione a pessoa que deseja consultar")
    .setMinValues(1)
    .setMaxValues(1);

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:wanted_list`)
      .setLabel("Lista de procurados")
      .setEmoji("🚨")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:home_refresh`)
      .setLabel("Atualizar")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Secondary)
  );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(selector), buttons]
  };
}

function wantedListEmbed(guildId) {
  const list = policeDb.listWanted(guildId, 25);
  const text = list.length
    ? list.map((w, index) => `**${index + 1}.** <@${w.user_id}> • ${wantedStars(w.level)}${w.reward ? ` • 💰 ${formatMoney(guildId, w.reward)}` : ""}\n> ${clampText(w.reason, 180)}`).join("\n\n")
    : "✅ Ninguém está procurado no momento.";
  return new EmbedBuilder()
    .setTitle("🚨・LISTA DE PROCURADOS")
    .setDescription(clampText(text, 4000))
    .setColor(policeTone(guildId, 'error', 0xED4245))
    .setTimestamp();
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("policia")
    .setDescription("Abre a central policial em um painel.")
    .setDMPermission(false),

  async execute(i) {
    if (!await ensurePolice(i)) return;
    return i.reply({ ...policeHomePayload(i), flags: MessageFlags.Ephemeral });
  },

  async handleSelectMenu(i) {
    if (String(i.customId || "") !== `${PREFIX}:select:user`) return false;
    if (!await ensurePolice(i)) return true;
    const userId = i.values?.[0];
    const user = i.users?.get?.(userId) || await fetchUser(i, userId);
    if (!user) {
      await i.reply(e("❌ Não consegui localizar esse usuário.")).catch(() => null);
      return true;
    }
    await i.update(await buildPanel(i, user));
    return true;
  },

  async handleButton(i) {
    if (!i.customId?.startsWith(`${PREFIX}:`)) return false;
    if (!await ensurePolice(i)) return true;

    if (i.customId === `${PREFIX}:wanted_list`) {
      return i.reply({ embeds: [wantedListEmbed(i.guildId)], flags: MessageFlags.Ephemeral });
    }

    if (i.customId === `${PREFIX}:home_refresh`) {
      return i.update(policeHomePayload(i));
    }

    if (i.customId === `${PREFIX}:home`) {
      return i.update(policeHomePayload(i));
    }

    const [, action, userId] = i.customId.split(":");
    if (!userId) return false;
    const user = await fetchUser(i, userId);
    if (!user) return i.reply(e("❌ Não consegui localizar esse usuário."));

    if (action === "refresh") {
      return i.update(await buildPanel(i, user));
    }

    if (action === "history") {
      return i.reply({ embeds: historyEmbeds(i.guildId, user), flags: MessageFlags.Ephemeral });
    }

    if (action === "items") {
      return i.reply({ embeds: [itemsEmbed(i.guildId, user)], flags: MessageFlags.Ephemeral });
    }

    if (action === "arrest") {
      const modal = new ModalBuilder().setCustomId(`${PREFIX}:modal:arrest:${userId}`).setTitle(`Prender • ${user.username}`.slice(0, 45));
      modal.addComponents(
        modalInput("duration", "Tempo de prisão", TextInputStyle.Short, { placeholder: "Ex.: 30m, 2h, 1d ou apenas 120", maxLength: 20 }),
        modalInput("cell", "Cela / local", TextInputStyle.Short, { placeholder: "Ex.: Cela 02", maxLength: 100, required: false }),
        modalInput("reason", "Motivo da prisão", TextInputStyle.Paragraph, { placeholder: "Descreva por que a pessoa está sendo presa...", maxLength: 1000 })
      );
      return i.showModal(modal);
    }

    if (action === "release") {
      const modal = new ModalBuilder().setCustomId(`${PREFIX}:modal:release:${userId}`).setTitle(`Libertar • ${user.username}`.slice(0, 45));
      modal.addComponents(
        modalInput("reason", "Motivo da libertação", TextInputStyle.Paragraph, { placeholder: "Ex.: Pena cumprida / fiança / ordem da Staff", maxLength: 500, value: "Libertado pela polícia" })
      );
      return i.showModal(modal);
    }

    if (action === "report") {
      const modal = new ModalBuilder().setCustomId(`${PREFIX}:modal:report:${userId}`).setTitle(`Novo B.O. • ${user.username}`.slice(0, 45));
      modal.addComponents(
        modalInput("title", "Crime / ocorrência", TextInputStyle.Short, { placeholder: "Ex.: Furto no Gakumart", maxLength: 120 }),
        modalInput("description", "Descrição do ocorrido", TextInputStyle.Paragraph, { maxLength: 1500 }),
        modalInput("severity", "Gravidade de 1 a 5", TextInputStyle.Short, { placeholder: "1, 2, 3, 4 ou 5", maxLength: 1 }),
        modalInput("fine", "Multa (opcional)", TextInputStyle.Short, { placeholder: "Ex.: 5000", maxLength: 12, required: false }),
        modalInput("victim", "Vítima — ID ou @ (opcional)", TextInputStyle.Short, { placeholder: "Cole o ID ou menção", maxLength: 30, required: false })
      );
      return i.showModal(modal);
    }

    if (action === "seize") {
      const modal = new ModalBuilder().setCustomId(`${PREFIX}:modal:seize:${userId}`).setTitle(`Apreender • ${user.username}`.slice(0, 45));
      modal.addComponents(
        modalInput("item", "Item apreendido", TextInputStyle.Short, { placeholder: "Ex.: Canivete / pacote suspeito / celular", maxLength: 150 }),
        modalInput("quantity", "Quantidade", TextInputStyle.Short, { placeholder: "1", maxLength: 5, value: "1" }),
        modalInput("notes", "Observações", TextInputStyle.Paragraph, { placeholder: "Onde foi encontrado, condição do item, evidências...", maxLength: 1000, required: false })
      );
      return i.showModal(modal);
    }

    if (action === "wanted") {
      const current = policeDb.getActiveWanted(i.guildId, userId);
      const modal = new ModalBuilder().setCustomId(`${PREFIX}:modal:wanted:${userId}`).setTitle(`Procurado • ${user.username}`.slice(0, 45));
      modal.addComponents(
        modalInput("level", "Nível de procura (1 a 5)", TextInputStyle.Short, { placeholder: "1 a 5", maxLength: 1, value: current?.level || "1" }),
        modalInput("reason", "Motivo", TextInputStyle.Paragraph, { maxLength: 1000, value: current?.reason || "" }),
        modalInput("reward", "Recompensa (opcional)", TextInputStyle.Short, { placeholder: "Ex.: 10000", maxLength: 12, required: false, value: current?.reward ? String(current.reward) : "" })
      );
      return i.showModal(modal);
    }

    if (action === "unwanted") {
      const wanted = policeDb.resolveWanted(i.guildId, userId, i.user.id, "Removido pelo painel policial");
      if (!wanted) return i.reply(e("❌ Essa pessoa não está procurada."));
      await publishPoliceEvent(i.guild, "police_wanted", new EmbedBuilder()
        .setTitle("✅・MANDADO ENCERRADO")
        .setDescription(`${user} foi removido da lista de procurados por ${i.user}.`)
        .setColor(policeTone(i.guildId, 'success', 0x57F287))
        .setTimestamp());
      return i.update(await buildPanel(i, user));
    }

    return false;
  },

  async handleModal(i) {
    if (!i.customId?.startsWith(`${PREFIX}:modal:`)) return false;
    if (!await ensurePolice(i)) return true;

    const parts = i.customId.split(":");
    const action = parts[2];
    const userId = parts[3];
    if (!action || !userId) return false;
    const user = await fetchUser(i, userId);
    if (!user) return i.reply(e("❌ Não consegui localizar esse usuário."));

    if (action === "arrest") {
      const minutes = parseDurationText(i.fields.getTextInputValue("duration"));
      if (!minutes || minutes < 1 || minutes > 43200) {
        return i.reply(e("❌ Tempo inválido. Use algo como `30m`, `2h`, `1d` ou um número de minutos. Máximo: 30 dias."));
      }
      try {
        const result = await performArrest(
          i,
          user,
          minutes,
          i.fields.getTextInputValue("reason"),
          i.fields.getTextInputValue("cell") || null
        );
        return i.reply({ embeds: [result.embed], flags: MessageFlags.Ephemeral });
      } catch (error) {
        if (error.code === "ACTIVE_ARREST") return i.reply(e("❌ Essa pessoa já possui uma prisão ativa."));
        throw error;
      }
    }

    if (action === "release") {
      const result = await performRelease(i, user, i.fields.getTextInputValue("reason"));
      if (!result) return i.reply(e("❌ Essa pessoa não possui prisão ativa."));
      return i.reply({ embeds: [result.embed], flags: MessageFlags.Ephemeral });
    }

    if (action === "report") {
      const severity = Number(i.fields.getTextInputValue("severity"));
      if (!Number.isInteger(severity) || severity < 1 || severity > 5) {
        return i.reply(e("❌ A gravidade precisa ser um número de **1 a 5**."));
      }
      const fineRaw = i.fields.getTextInputValue("fine").trim();
      const fine = fineRaw ? Number(fineRaw.replace(/\D/g, "")) : 0;
      const victimId = parseUserId(i.fields.getTextInputValue("victim"));
      const result = await performReport(i, user, {
        title: i.fields.getTextInputValue("title"),
        description: i.fields.getTextInputValue("description"),
        severity,
        fine,
        victimId
      });
      return i.reply({ embeds: [result.embed], flags: MessageFlags.Ephemeral });
    }

    if (action === "seize") {
      const quantity = Number(i.fields.getTextInputValue("quantity"));
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
        return i.reply(e("❌ A quantidade precisa ser um número entre **1 e 9999**."));
      }
      const result = await performSeizure(i, user, {
        itemName: i.fields.getTextInputValue("item"),
        quantity,
        notes: i.fields.getTextInputValue("notes") || null
      });
      return i.reply({ embeds: [result.embed], flags: MessageFlags.Ephemeral });
    }

    if (action === "wanted") {
      const level = Number(i.fields.getTextInputValue("level"));
      if (!Number.isInteger(level) || level < 1 || level > 5) {
        return i.reply(e("❌ O nível de procura precisa ser um número de **1 a 5**."));
      }
      const rewardRaw = i.fields.getTextInputValue("reward").trim();
      const reward = rewardRaw ? Number(rewardRaw.replace(/\D/g, "")) : 0;
      const result = await performWanted(i, user, {
        level,
        reason: i.fields.getTextInputValue("reason"),
        reward
      });
      return i.reply({ embeds: [result.embed], flags: MessageFlags.Ephemeral });
    }

    return false;
  }
};
