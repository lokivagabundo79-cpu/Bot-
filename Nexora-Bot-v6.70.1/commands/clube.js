require("dotenv").config({ quiet: true });

const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require("discord.js");

const { resolveDatabasePath } = require("../utils/database-path");
const { safeImageUrl } = require("../utils/discord-image-url");
const { appearanceFor, applyModuleAppearance } = require("../utils/module-appearance");

const DB_PATH = resolveDatabasePath();
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
  CREATE TABLE IF NOT EXISTS club_proposal_settings (
    guild_id TEXT PRIMARY KEY,
    review_channel_id TEXT,
    forum_channel_id TEXT,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS club_proposals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    author_user_id TEXT NOT NULL,
    club_name TEXT NOT NULL,
    proposal TEXT NOT NULL,
    clothing_ids TEXT NOT NULL,
    logo_url TEXT,
    extra_info TEXT,
    status TEXT NOT NULL DEFAULT 'PENDENTE',
    review_channel_id TEXT,
    review_message_id TEXT,
    forum_channel_id TEXT,
    forum_thread_id TEXT,
    reviewed_by TEXT,
    review_reason TEXT,
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_club_proposals_guild_status
  ON club_proposals (guild_id, status, created_at);

  CREATE INDEX IF NOT EXISTS idx_club_proposals_author
  ON club_proposals (guild_id, author_user_id, created_at);
`);

function now() { return Date.now(); }
function code(id) { return `CLUBE-${String(id).padStart(4, "0")}`; }
function cut(value, max = 1000) {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}
function isStaff(member) {
  return Boolean(
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    member?.permissions?.has(PermissionFlagsBits.ManageGuild)
  );
}
function getSettings(guildId) {
  return db.prepare(`SELECT * FROM club_proposal_settings WHERE guild_id = ?`).get(String(guildId)) || null;
}
function saveSettings(guildId, reviewChannelId, forumChannelId) {
  db.prepare(`
    INSERT INTO club_proposal_settings (guild_id, review_channel_id, forum_channel_id, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      review_channel_id = COALESCE(excluded.review_channel_id, club_proposal_settings.review_channel_id),
      forum_channel_id = COALESCE(excluded.forum_channel_id, club_proposal_settings.forum_channel_id),
      updated_at = excluded.updated_at
  `).run(String(guildId), reviewChannelId || null, forumChannelId || null, now());
}
function getProposal(guildId, id) {
  return db.prepare(`SELECT * FROM club_proposals WHERE guild_id = ? AND id = ? LIMIT 1`)
    .get(String(guildId), Number(id)) || null;
}

function clubStyle(guildId) {
  return appearanceFor(guildId, "clubs");
}

function clubEmoji(guildId, fallback = "🏫") {
  return clubStyle(guildId).emoji || fallback;
}

function applyClubStyle(embed, guildId, options = {}) {
  const style = clubStyle(guildId);
  applyModuleAppearance(embed, guildId, "clubs", options);
  if (style.authorName) embed.setAuthor({ name: style.authorName.slice(0, 256) });
  return embed;
}

function panelEmbed(guildId) {
  const embed = new EmbedBuilder()
    .setTitle(`${clubEmoji(guildId)}・CRIAÇÃO DE CLUBES`)
    .setDescription([
      "Quer criar um clube no servidor? Envie sua proposta por este painel.",
      "",
      "### 📋 O que será pedido",
      "• **Nome do clube**",
      "• **Proposta** e objetivo do clube",
      "• **IDs das roupas** que serão usadas",
      "• **Logo** do clube",
      "• Informações extras que ajudem a Staff a analisar",
      "",
      "Após o envio, a solicitação vai diretamente para a **Staff**.",
      "Quando entrar em **revisão**, for aprovada ou recusada, você receberá uma atualização por **DM**.",
      "",
      "Quando aprovada, a proposta vira uma **apresentação oficial no fórum de clubes**."
    ].join("\n"));
  return applyClubStyle(embed, guildId);
}

function panelComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("clubrequest:new")
        .setLabel("Criar proposta de clube")
        .setEmoji("🏫")
        .setStyle(ButtonStyle.Primary)
    )
  ];
}

function statusText(status) {
  return {
    PENDENTE: "🟡 Aguardando análise",
    REVISAO: "🔎 Em revisão",
    APROVADA: "✅ Aprovada",
    RECUSADA: "❌ Recusada"
  }[status] || status;
}

function proposalEmbed(proposal) {
  const guildId = proposal.guild_id;
  const tone = proposal.status === "APROVADA" ? "success" : proposal.status === "RECUSADA" ? "error" : "warning";
  const embed = new EmbedBuilder()
    .setTitle(`${clubEmoji(guildId)}・${cut(proposal.club_name, 200)}`)
    .setDescription([
      `🆔 **Proposta:** \`${code(proposal.id)}\``,
      `👤 **Autor:** <@${proposal.author_user_id}>`,
      `📋 **Status:** ${statusText(proposal.status)}`,
      "",
      "### 💡 PROPOSTA",
      cut(proposal.proposal, 3500)
    ].join("\n"))
    .addFields(
      { name: "👕 IDs das roupas", value: cut(proposal.clothing_ids, 1024) || "Não informado", inline: false },
      { name: "📝 Informações extras", value: cut(proposal.extra_info, 1024) || "Nenhuma", inline: false }
    );

  applyClubStyle(embed, guildId, { tone });
  const style = clubStyle(guildId);
  if (style.showTimestamp) embed.setTimestamp(new Date(proposal.created_at));
  const logo = safeImageUrl(proposal.logo_url);
  if (logo) embed.setThumbnail(logo);
  if (proposal.review_reason) {
    embed.addFields({ name: "📌 Observação da Staff", value: cut(proposal.review_reason, 1024), inline: false });
  }
  if (proposal.reviewed_by) {
    embed.addFields({ name: "🛡️ Analisado por", value: `<@${proposal.reviewed_by}>`, inline: true });
  }
  return embed;
}

function reviewButtons(proposal) {
  const finished = ["APROVADA", "RECUSADA"].includes(proposal.status);
  const inReview = proposal.status === "REVISAO";
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`clubrequest:approve:${proposal.id}`)
      .setLabel("Aprovar")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success)
      .setDisabled(finished),
    new ButtonBuilder()
      .setCustomId(`clubrequest:review:${proposal.id}`)
      .setLabel("Em revisão")
      .setEmoji("🔎")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(finished || inReview),
    new ButtonBuilder()
      .setCustomId(`clubrequest:deny:${proposal.id}`)
      .setLabel("Recusar")
      .setEmoji("❌")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(finished)
  )];
}

async function resolveChannel(guild, id) {
  if (!id) return null;
  return guild.channels.cache.get(id) || await guild.channels.fetch(id).catch(() => null);
}

async function updateReviewMessage(guild, proposal) {
  const channel = await resolveChannel(guild, proposal.review_channel_id);
  if (!channel?.isTextBased?.() || !proposal.review_message_id) return;
  const message = await channel.messages.fetch(proposal.review_message_id).catch(() => null);
  if (!message) return;
  await message.edit({ embeds: [proposalEmbed(proposal)], components: reviewButtons(proposal) }).catch(() => null);
}

async function notifyAuthor(guild, proposal, text) {
  const user = await guild.client.users.fetch(proposal.author_user_id).catch(() => null);
  if (!user) return false;
  const meta = {
    APROVADA: { title: "✅ Clube aprovado", tone: "success" },
    RECUSADA: { title: "❌ Clube recusado", tone: "error" },
    REVISAO: { title: "🔎 Clube em revisão", tone: "warning" }
  }[proposal.status] || { title: "🏫 Atualização da proposta", tone: "warning" };
  const embed = new EmbedBuilder()
    .setTitle(meta.title)
    .setDescription([text, "", `${clubEmoji(proposal.guild_id)} **Clube:** ${proposal.club_name}`, `🆔 **Proposta:** \`${code(proposal.id)}\``, proposal.review_reason ? `📌 **Observação:** ${proposal.review_reason}` : ""].filter(Boolean).join("\n"));
  applyClubStyle(embed, proposal.guild_id, { tone: meta.tone });
  return user.send({ embeds: [embed] }).then(() => true).catch(() => false);
}

async function publishPresentation(guild, proposal) {
  if (!proposal.forum_channel_id) return { ok: false, reason: "Fórum não configurado." };
  const forum = await resolveChannel(guild, proposal.forum_channel_id);
  if (!forum || forum.type !== ChannelType.GuildForum) return { ok: false, reason: "Canal de fórum inválido ou indisponível." };

  const embed = new EmbedBuilder()
    .setTitle(`${clubEmoji(guild.id)}・${cut(proposal.club_name, 200)}`)
    .setDescription([
      "### 📖 APRESENTAÇÃO DO CLUBE",
      cut(proposal.proposal, 3500),
      "",
      `👤 **Responsável pela proposta:** <@${proposal.author_user_id}>`,
      `👕 **IDs das roupas:** ${cut(proposal.clothing_ids, 1000)}`,
      proposal.extra_info ? `📝 **Informações extras:** ${cut(proposal.extra_info, 1000)}` : ""
    ].filter(Boolean).join("\n"));
  applyClubStyle(embed, guild.id, { tone: "success" });
  const logo = safeImageUrl(proposal.logo_url);
  if (logo) embed.setThumbnail(logo);

  const thread = await forum.threads.create({
    name: cut(proposal.club_name, 90) || `Clube ${proposal.id}`,
    message: { embeds: [embed], allowedMentions: { parse: [] } },
    reason: `Proposta de clube aprovada: ${code(proposal.id)}`
  }).catch(() => null);

  if (!thread) return { ok: false, reason: "Não foi possível criar a apresentação no fórum." };
  db.prepare(`UPDATE club_proposals SET forum_thread_id = ? WHERE guild_id = ? AND id = ?`)
    .run(String(thread.id), String(guild.id), Number(proposal.id));
  return { ok: true, thread };
}

const data = new SlashCommandBuilder()
  .setName("clube")
  .setDescription("Configura e publica o painel de criação de clubes.")
  .setDMPermission(false)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand(sub => sub
    .setName("painel")
    .setDescription("Publica o painel para envio de propostas de clubes.")
    .addChannelOption(opt => opt.setName("canal").setDescription("Canal onde o painel será publicado.").addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption(opt => opt.setName("canal_staff").setDescription("Canal privado onde a Staff analisará as propostas.").addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption(opt => opt.setName("forum").setDescription("Fórum onde clubes aprovados serão apresentados.").addChannelTypes(ChannelType.GuildForum).setRequired(false)))
  .addSubcommand(sub => sub
    .setName("configurar")
    .setDescription("Define os canais de análise e apresentação dos clubes.")
    .addChannelOption(opt => opt.setName("canal_staff").setDescription("Canal privado de análise da Staff.").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addChannelOption(opt => opt.setName("forum").setDescription("Fórum de apresentação dos clubes aprovados.").addChannelTypes(ChannelType.GuildForum).setRequired(true)));

async function execute(interaction) {
  if (!interaction.guild) return interaction.reply({ content: "❌ Use este comando no servidor.", flags: MessageFlags.Ephemeral });
  const sub = interaction.options.getSubcommand();
  const staffChannel = interaction.options.getChannel("canal_staff");
  const forum = interaction.options.getChannel("forum");
  if (staffChannel || forum) saveSettings(interaction.guildId, staffChannel?.id, forum?.id);

  if (sub === "configurar") {
    return interaction.reply({
      embeds: [applyClubStyle(new EmbedBuilder().setTitle("✅ Sistema de clubes configurado").setDescription([
        `🛡️ **Análise da Staff:** <#${staffChannel.id}>`,
        `📚 **Fórum de clubes:** <#${forum.id}>`,
        "",
        "Agora use **/clube painel** no canal onde os jogadores devem enviar suas propostas."
      ].join("\n")), interaction.guildId, { tone: "success" })],
      flags: MessageFlags.Ephemeral
    });
  }

  const settings = getSettings(interaction.guildId);
  if (!settings?.review_channel_id || !settings?.forum_channel_id) {
    return interaction.reply({ content: "❌ Primeiro configure **canal_staff** e **forum** neste comando ou use `/clube configurar`.", flags: MessageFlags.Ephemeral });
  }

  const target = interaction.options.getChannel("canal") || interaction.channel;
  if (!target?.isTextBased?.()) return interaction.reply({ content: "❌ Canal inválido para publicar o painel.", flags: MessageFlags.Ephemeral });

  await target.send({ embeds: [panelEmbed(interaction.guildId)], components: panelComponents() });
  return interaction.reply({ content: `✅ Painel de clubes publicado em ${target}.`, flags: MessageFlags.Ephemeral });
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("clubrequest:")) return false;
  if (!interaction.guild) return false;

  if (id === "clubrequest:new") {
    const settings = getSettings(interaction.guildId);
    if (!settings?.review_channel_id) {
      await interaction.reply({ content: "❌ O canal de análise de clubes ainda não foi configurado pela Staff.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const modal = new ModalBuilder().setCustomId("clubrequest:submit").setTitle("Criar proposta de clube");
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("club_name").setLabel("Nome do clube").setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("club_proposal").setLabel("Proposta / objetivo do clube").setStyle(TextInputStyle.Paragraph).setMaxLength(1800).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("club_clothes").setLabel("IDs das roupas").setPlaceholder("Ex: camisa 123456 | calça 987654").setStyle(TextInputStyle.Paragraph).setMaxLength(600).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("club_logo").setLabel("Link da logo").setPlaceholder("Link direto da imagem / CDN Discord").setStyle(TextInputStyle.Short).setMaxLength(500).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("club_extra").setLabel("Informações extras").setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(false))
    );
    await interaction.showModal(modal);
    return true;
  }

  const match = id.match(/^clubrequest:(approve|review|deny):(\d+)$/);
  if (!match) return false;
  if (!isStaff(interaction.member)) {
    await interaction.reply({ content: "❌ Apenas a Staff pode analisar propostas de clubes.", flags: MessageFlags.Ephemeral });
    return true;
  }

  const action = match[1];
  const proposalId = Number(match[2]);
  const proposal = getProposal(interaction.guildId, proposalId);
  if (!proposal) {
    await interaction.reply({ content: "❌ Proposta não encontrada.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (["APROVADA", "RECUSADA"].includes(proposal.status)) {
    await interaction.reply({ content: `⚠️ Esta proposta já foi encerrada como **${statusText(proposal.status)}**.`, flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "review") {
    if (proposal.status === "REVISAO") {
      await interaction.reply({ content: "🔎 Esta proposta já está em revisão.", flags: MessageFlags.Ephemeral });
      return true;
    }
    const modal = new ModalBuilder().setCustomId(`clubrequest:review-submit:${proposalId}`).setTitle(`Revisar ${code(proposalId)}`)
      .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("review_reason").setLabel("O que precisa ser revisado?").setStyle(TextInputStyle.Paragraph).setPlaceholder("Ex.: ajustar os IDs das roupas e explicar melhor o objetivo do clube.").setMaxLength(1000).setRequired(true)));
    await interaction.showModal(modal);
    return true;
  }

  if (action === "deny") {
    const modal = new ModalBuilder().setCustomId(`clubrequest:deny-submit:${proposalId}`).setTitle(`Recusar ${code(proposalId)}`)
      .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("deny_reason").setLabel("Motivo da recusa").setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true)));
    await interaction.showModal(modal);
    return true;
  }

  const result = db.prepare(`
    UPDATE club_proposals SET status='APROVADA', reviewed_by=?, reviewed_at=?, review_reason=?
    WHERE guild_id=? AND id=? AND status IN ('PENDENTE','REVISAO')
  `).run(interaction.user.id, now(), "Proposta aprovada pela Staff.", interaction.guildId, proposalId);
  if (!result.changes) {
    await interaction.reply({ content: "⚠️ Outra pessoa da Staff já analisou esta proposta.", flags: MessageFlags.Ephemeral });
    return true;
  }

  const updated = getProposal(interaction.guildId, proposalId);
  await updateReviewMessage(interaction.guild, updated);
  const published = await publishPresentation(interaction.guild, updated);
  const finalProposal = getProposal(interaction.guildId, proposalId);
  const dmOk = await notifyAuthor(interaction.guild, finalProposal, published.ok
    ? `Sua proposta foi **aprovada** e a apresentação foi publicada em <#${published.thread.id}>.`
    : "Sua proposta foi **aprovada** pela Staff.");

  await interaction.reply({
    content: [
      `✅ **${code(proposalId)}** aprovada.`,
      published.ok ? `📚 Apresentação criada: <#${published.thread.id}>` : `⚠️ ${published.reason}`,
      dmOk ? "📩 Autor avisado por DM." : "⚠️ Não consegui enviar DM ao autor."
    ].join("\n"),
    flags: MessageFlags.Ephemeral
  });
  return true;
}

async function handleModal(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("clubrequest:")) return false;
  if (!interaction.guild) return false;

  if (id === "clubrequest:submit") {
    const settings = getSettings(interaction.guildId);
    const reviewChannel = await resolveChannel(interaction.guild, settings?.review_channel_id);
    if (!reviewChannel?.isTextBased?.()) {
      await interaction.reply({ content: "❌ O canal de análise da Staff não está disponível. Avise a Staff.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const clubName = interaction.fields.getTextInputValue("club_name").trim();
    const proposalText = interaction.fields.getTextInputValue("club_proposal").trim();
    const clothes = interaction.fields.getTextInputValue("club_clothes").trim();
    const logo = interaction.fields.getTextInputValue("club_logo").trim();
    const extra = interaction.fields.getTextInputValue("club_extra").trim();

    const existing = db.prepare(`
      SELECT id FROM club_proposals
      WHERE guild_id=? AND author_user_id=? AND LOWER(club_name)=LOWER(?) AND status IN ('PENDENTE','REVISAO')
      LIMIT 1
    `).get(interaction.guildId, interaction.user.id, clubName);
    if (existing) {
      await interaction.reply({ content: `⚠️ Você já possui uma proposta pendente ou em revisão para esse clube: **${code(existing.id)}**.`, flags: MessageFlags.Ephemeral });
      return true;
    }

    const inserted = db.prepare(`
      INSERT INTO club_proposals (
        guild_id, author_user_id, club_name, proposal, clothing_ids, logo_url, extra_info,
        status, review_channel_id, forum_channel_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDENTE', ?, ?, ?)
    `).run(interaction.guildId, interaction.user.id, clubName, proposalText, clothes, logo, extra || null,
      settings.review_channel_id, settings.forum_channel_id || null, now());

    const proposalId = Number(inserted.lastInsertRowid);
    let saved = getProposal(interaction.guildId, proposalId);
    const msg = await reviewChannel.send({
      content: "📥 **Nova proposta de clube para análise da Staff**",
      embeds: [proposalEmbed(saved)],
      components: reviewButtons(saved),
      allowedMentions: { parse: [] }
    }).catch(() => null);

    if (!msg) {
      db.prepare(`DELETE FROM club_proposals WHERE guild_id=? AND id=?`).run(interaction.guildId, proposalId);
      await interaction.reply({ content: "❌ Não consegui enviar sua proposta para a Staff. Tente novamente ou avise a equipe.", flags: MessageFlags.Ephemeral });
      return true;
    }

    db.prepare(`UPDATE club_proposals SET review_message_id=? WHERE guild_id=? AND id=?`).run(msg.id, interaction.guildId, proposalId);
    await interaction.reply({
      embeds: [applyClubStyle(new EmbedBuilder().setTitle("✅ Proposta enviada").setDescription([
        `Sua proposta **${clubName}** foi enviada para a Staff.`,
        `🆔 **Protocolo:** \`${code(proposalId)}\``,
        "",
        "Você receberá uma **DM** quando ela entrar em revisão, for aprovada ou recusada."
      ].join("\n")), interaction.guildId, { tone: "success" })],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  const review = id.match(/^clubrequest:review-submit:(\d+)$/);
  if (review) {
    if (!isStaff(interaction.member)) { await interaction.reply({ content:"❌ Apenas a Staff pode revisar propostas.", flags:MessageFlags.Ephemeral }); return true; }
    const proposalId=Number(review[1]);
    const reason=cut(interaction.fields.getTextInputValue("review_reason"),1000);
    try {
      const result=await reviewProposal(interaction.guild,proposalId,interaction.user.id,reason);
      await interaction.reply({content:`🔎 **${code(proposalId)}** colocada em revisão.${result.dmOk?"\n📩 Autor avisado por DM.":"\n⚠️ Não consegui enviar DM ao autor."}`,flags:MessageFlags.Ephemeral});
    } catch(error) { await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}); }
    return true;
  }

  const deny = id.match(/^clubrequest:deny-submit:(\d+)$/);
  if (!deny) return false;
  if (!isStaff(interaction.member)) {
    await interaction.reply({ content: "❌ Apenas a Staff pode recusar propostas.", flags: MessageFlags.Ephemeral });
    return true;
  }

  const proposalId = Number(deny[1]);
  const reason = interaction.fields.getTextInputValue("deny_reason").trim();
  const result = db.prepare(`
    UPDATE club_proposals SET status='RECUSADA', reviewed_by=?, reviewed_at=?, review_reason=?
    WHERE guild_id=? AND id=? AND status IN ('PENDENTE','REVISAO')
  `).run(interaction.user.id, now(), reason, interaction.guildId, proposalId);

  if (!result.changes) {
    await interaction.reply({ content: "⚠️ Esta proposta já foi analisada ou não existe.", flags: MessageFlags.Ephemeral });
    return true;
  }

  const updated = getProposal(interaction.guildId, proposalId);
  await updateReviewMessage(interaction.guild, updated);
  const dmOk = await notifyAuthor(interaction.guild, updated, "Sua proposta foi **recusada** pela Staff.");
  await interaction.reply({ content: `❌ **${code(proposalId)}** recusada.${dmOk ? "\n📩 Autor avisado por DM." : "\n⚠️ Não consegui enviar DM ao autor."}`, flags: MessageFlags.Ephemeral });
  return true;
}


function listProposals(guildId, status = "", limit = 100) {
  const normalized = String(status || "").trim().toUpperCase();
  const safeLimit = Math.max(1, Math.min(250, Number(limit) || 100));
  if (["PENDENTE", "REVISAO", "APROVADA", "RECUSADA"].includes(normalized)) {
    return db.prepare(`SELECT * FROM club_proposals WHERE guild_id=? AND status=? ORDER BY created_at DESC LIMIT ?`)
      .all(String(guildId), normalized, safeLimit);
  }
  return db.prepare(`SELECT * FROM club_proposals WHERE guild_id=? ORDER BY created_at DESC LIMIT ?`)
    .all(String(guildId), safeLimit);
}

async function publishPanel(guild, channelId) {
  const settings = getSettings(guild.id);
  if (!settings?.review_channel_id || !settings?.forum_channel_id) throw new Error("Configure o canal da Staff e o fórum antes de publicar o painel.");
  const target = await resolveChannel(guild, channelId);
  if (!target?.isTextBased?.() || typeof target.send !== "function") throw new Error("Canal inválido para publicar o painel.");
  const message = await target.send({ embeds: [panelEmbed(guild.id)], components: panelComponents() });
  return { channelId: target.id, messageId: message.id, url: message.url || null };
}

async function approveProposal(guild, proposalId, reviewerId, reviewReason = "Proposta aprovada pela Staff.") {
  const current = getProposal(guild.id, proposalId);
  if (!current) throw new Error("Proposta não encontrada.");
  if (["APROVADA", "RECUSADA"].includes(current.status)) throw new Error("Esta proposta já foi analisada.");
  const result = db.prepare(`
    UPDATE club_proposals SET status='APROVADA', reviewed_by=?, reviewed_at=?, review_reason=?
    WHERE guild_id=? AND id=? AND status IN ('PENDENTE','REVISAO')
  `).run(String(reviewerId), now(), cut(reviewReason, 1000) || "Proposta aprovada pela Staff.", String(guild.id), Number(proposalId));
  if (!result.changes) throw new Error("Outra pessoa da Staff já analisou esta proposta.");
  let updated = getProposal(guild.id, proposalId);
  await updateReviewMessage(guild, updated);
  const published = await publishPresentation(guild, updated);
  updated = getProposal(guild.id, proposalId);
  const dmOk = await notifyAuthor(guild, updated, published.ok
    ? `Sua proposta foi **aprovada** e a apresentação foi publicada em <#${published.thread.id}>.`
    : "Sua proposta foi **aprovada** pela Staff.");
  return { proposal: updated, published: { ok: published.ok, reason: published.reason || null, threadId: published.thread?.id || null }, dmOk };
}


async function reviewProposal(guild, proposalId, reviewerId, reason = 'Proposta colocada em revisão pela Staff.') {
  const current = getProposal(guild.id, proposalId);
  if (!current) throw new Error("Proposta não encontrada.");
  if (current.status === "REVISAO") throw new Error("Esta proposta já está em revisão.");
  if (["APROVADA", "RECUSADA"].includes(current.status)) throw new Error("Esta proposta já foi analisada.");
  const result = db.prepare(`
    UPDATE club_proposals SET status='REVISAO', reviewed_by=?, reviewed_at=?, review_reason=?
    WHERE guild_id=? AND id=? AND status='PENDENTE'
  `).run(String(reviewerId), now(), cut(reason,1000) || 'Proposta colocada em revisão pela Staff.', String(guild.id), Number(proposalId));
  if (!result.changes) throw new Error("Outra pessoa da Staff já alterou esta proposta.");
  const updated = getProposal(guild.id, proposalId);
  await updateReviewMessage(guild, updated);
  const dmOk = await notifyAuthor(guild, updated, "Sua proposta foi colocada **em revisão** pela Staff. Confira a observação e ajuste o que foi solicitado; depois a equipe poderá concluir a análise.");
  return { proposal: updated, dmOk };
}

async function rejectProposal(guild, proposalId, reviewerId, reason) {
  const cleanReason = cut(reason, 1000);
  if (!cleanReason) throw new Error("Informe o motivo da recusa.");
  const current = getProposal(guild.id, proposalId);
  if (!current) throw new Error("Proposta não encontrada.");
  if (["APROVADA", "RECUSADA"].includes(current.status)) throw new Error("Esta proposta já foi analisada.");
  const result = db.prepare(`
    UPDATE club_proposals SET status='RECUSADA', reviewed_by=?, reviewed_at=?, review_reason=?
    WHERE guild_id=? AND id=? AND status IN ('PENDENTE','REVISAO')
  `).run(String(reviewerId), now(), cleanReason, String(guild.id), Number(proposalId));
  if (!result.changes) throw new Error("Outra pessoa da Staff já analisou esta proposta.");
  const updated = getProposal(guild.id, proposalId);
  await updateReviewMessage(guild, updated);
  const dmOk = await notifyAuthor(guild, updated, "Sua proposta foi **recusada** pela Staff.");
  return { proposal: updated, dmOk };
}

function updateSettings(guildId, patch = {}) {
  const current = getSettings(guildId) || {};
  const reviewChannelId = Object.prototype.hasOwnProperty.call(patch, "reviewChannelId") ? (patch.reviewChannelId || null) : (current.review_channel_id || null);
  const forumChannelId = Object.prototype.hasOwnProperty.call(patch, "forumChannelId") ? (patch.forumChannelId || null) : (current.forum_channel_id || null);
  db.prepare(`
    INSERT INTO club_proposal_settings (guild_id, review_channel_id, forum_channel_id, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      review_channel_id=excluded.review_channel_id,
      forum_channel_id=excluded.forum_channel_id,
      updated_at=excluded.updated_at
  `).run(String(guildId), reviewChannelId, forumChannelId, now());
  return getSettings(guildId);
}

module.exports = {
  data, execute, handleButton, handleModal,
  getSettings, updateSettings, getProposal, listProposals,
  publishPanel, approveProposal, reviewProposal, rejectProposal, code, statusText
};
