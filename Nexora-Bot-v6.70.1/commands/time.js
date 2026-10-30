const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  ChannelType,
  PermissionFlagsBits
} = require("discord.js");

const teamsDb = require("../systems/teams/database");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const {
  getGuildConfig,
  hexToInt,
  brandText
} = require("../utils/guild-customization");

const { STATUS, MEMBER_ROLE } = teamsDb;

const PREFIX = "team";
const INVITE_PREFIX = "teaminvite";
const PUBLIC_PAGE_SIZE = 5;
const STAFF_PAGE_SIZE = 25;

const data = new SlashCommandBuilder()
  .setName("time")
  .setDescription("Crie, gerencie e consulte times do servidor.")
  .addSubcommand(sub =>
    sub
      .setName("criar")
      .setDescription("Registra um novo time.")
  )
  .addSubcommand(sub =>
    sub
      .setName("painel")
      .setDescription("Abre o painel do seu time.")
  )
  .addSubcommand(sub =>
    sub
      .setName("ver")
      .setDescription("Exibe o perfil de um time.")
      .addStringOption(option =>
        option
          .setName("time")
          .setDescription("Nome, sigla ou ID do time. Deixe vazio para ver o seu.")
          .setRequired(false)
          .setMaxLength(100)
      )
  )
  .addSubcommand(sub =>
    sub
      .setName("convites")
      .setDescription("Mostra seus convites pendentes para times.")
  )
  .addSubcommand(sub =>
    sub
      .setName("staff")
      .setDescription("Abre a central administrativa de times.")
  )
  .addSubcommand(sub =>
    sub
      .setName("configurar")
      .setDescription("Configura o sistema de times neste servidor.")
  );

function boolLabel(value) {
  return Number(value) ? "🟢 Ativado" : "🔴 Desativado";
}

function statusLabel(status) {
  const labels = {
    [STATUS.ACTIVE]: "🟢 Ativo",
    [STATUS.PENDING]: "🟡 Em análise",
    [STATUS.SUSPENDED]: "🔴 Suspenso",
    [STATUS.CLOSED]: "⚫ Encerrado"
  };
  return labels[String(status)] || "⚪ Desconhecido";
}

function memberRoleLabel(role) {
  const labels = {
    [MEMBER_ROLE.CAPTAIN]: "👑 Capitão",
    [MEMBER_ROLE.VICE_CAPTAIN]: "⭐ Vice-capitão",
    [MEMBER_ROLE.MEMBER]: "👤 Membro"
  };
  return labels[String(role)] || "👤 Membro";
}

function unixDate(ms, style = "f") {
  const value = Math.floor((Number(ms) || Date.now()) / 1000);
  return `<t:${value}:${style}>`;
}

function safeText(value, max = 1000, fallback = "—") {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  return text.length > max ? `${text.slice(0, Math.max(0, max - 3))}...` : text;
}


function maybePrefill(builder, value, max = 4000) {
  const text = String(value ?? "");
  if (text) builder.setValue(text.slice(0, max));
  return builder;
}

function safeUrl(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function parseColor(value, fallback = 0x5865F2) {
  const text = String(value || "").trim().replace(/^#/, "");
  if (!text) return fallback;
  if (!/^[0-9A-Fa-f]{6}$/.test(text)) return null;
  return Number.parseInt(text, 16);
}

function colorHex(value) {
  const color = Math.max(0, Math.min(0xFFFFFF, Number(value) || 0x5865F2));
  return `#${color.toString(16).padStart(6, "0").toUpperCase()}`;
}

function extractUserId(value) {
  return String(value || "").match(/\d{17,20}/)?.[0] || null;
}

function cleanTag(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .slice(0, 12)
    .toUpperCase();
}

function teamSlug(team) {
  const raw = `${team.tag || "time"}-${team.name || "equipe"}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);
  return raw || `time-${team.id}`;
}

function themeColor(guildId) {
  const cfg = getGuildConfig(guildId);
  return hexToInt(cfg?.theme?.primary || "#5865F2", 0x5865F2);
}

function isTeamStaff(member, settings = null) {
  if (!member) return false;
  if (canManage(member) || hasNexoraPermission(member, "teams.manage")) return true;
  const cfg = settings || teamsDb.getSettings(member.guild.id);
  const roleId = String(cfg.staff_role_id || "");
  return Boolean(roleId && member.roles?.cache?.has(roleId));
}

function isTeamMember(guildId, teamId, userId) {
  return Boolean(teamsDb.getMember(guildId, teamId, userId));
}

function canManageRoster(interaction, team) {
  if (!team || !interaction.member) return false;
  const settings = teamsDb.getSettings(team.guild_id);
  if (isTeamStaff(interaction.member, settings)) return true;
  return [String(team.captain_id), String(team.vice_captain_id || "")].includes(String(interaction.user.id));
}

function canManageTeam(interaction, team) {
  if (!team || !interaction.member) return false;
  const settings = teamsDb.getSettings(team.guild_id);
  return isTeamStaff(interaction.member, settings) || String(team.captain_id) === String(interaction.user.id);
}

function assertEnabled(guildId) {
  const settings = teamsDb.getSettings(guildId);
  if (!settings.enabled) {
    const error = new Error("O sistema de times está desativado neste servidor.");
    error.code = "TEAM_DISABLED";
    throw error;
  }
  return settings;
}

function ephemeral(content) {
  return { content, flags: MessageFlags.Ephemeral };
}

function teamSummaryFields(team, guildId) {
  const members = teamsDb.countMembers(guildId, team.id);
  return [
    { name: "🏷️ Sigla", value: `\`${safeText(team.tag, 20)}\``, inline: true },
    { name: "👑 Capitão", value: `<@${team.captain_id}>`, inline: true },
    { name: "🏟️ Categoria", value: safeText(team.category, 60), inline: true },
    { name: "👥 Membros", value: `**${members}/${team.max_members}**`, inline: true },
    { name: "📆 Criação", value: unixDate(team.created_at, "d"), inline: true },
    { name: "📌 Status", value: statusLabel(team.status), inline: true }
  ];
}

function draftPreviewEmbed(guildId, userId, draft) {
  const color = parseColor(draft.colorHex, themeColor(guildId)) ?? themeColor(guildId);
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`🛡️ ${safeText(draft.name, 80, "Novo time")}`)
    .setDescription(safeText(draft.description, 1000, "Sem descrição."))
    .addFields(
      { name: "🏷️ Sigla", value: `\`${safeText(draft.tag, 12)}\``, inline: true },
      { name: "👑 Capitão", value: `<@${userId}>`, inline: true },
      { name: "🏟️ Categoria", value: safeText(draft.category, 60), inline: true },
      { name: "👥 Membros", value: "**1** ao registrar", inline: true },
      { name: "🎨 Cor", value: colorHex(color), inline: true },
      { name: "📌 Status", value: teamsDb.getSettings(guildId).require_approval ? "🟡 Em análise após registrar" : "🟢 Ativo após registrar", inline: true }
    )
    .setFooter({ text: "Confira os dados antes de registrar." })
    .setTimestamp();

  const logo = safeUrl(draft.logoUrl);
  if (logo) embed.setThumbnail(logo);
  return embed;
}

function draftPreviewPayload(guildId, userId, draft) {
  return {
    embeds: [draftPreviewEmbed(guildId, userId, draft)],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:draft_register`)
          .setLabel("Registrar Time")
          .setEmoji("✅")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:draft_edit`)
          .setLabel("Editar")
          .setEmoji("✏️")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:draft_cancel`)
          .setLabel("Cancelar")
          .setEmoji("❌")
          .setStyle(ButtonStyle.Danger)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function creationStepOneModal(draft = {}) {
  const name = maybePrefill(
    new TextInputBuilder().setCustomId("name").setLabel("Nome do time").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80),
    draft.name,
    80
  );
  const tag = maybePrefill(
    new TextInputBuilder().setCustomId("tag").setLabel("Sigla do time").setPlaceholder("Ex.: NXR").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12),
    draft.tag,
    12
  );
  const description = maybePrefill(
    new TextInputBuilder().setCustomId("description").setLabel("Descrição").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000),
    draft.description,
    1000
  );
  const category = maybePrefill(
    new TextInputBuilder().setCustomId("category").setLabel("Categoria / modalidade").setPlaceholder("Ex.: Futebol, eSports, Corrida").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60),
    draft.category,
    60
  );
  const color = maybePrefill(
    new TextInputBuilder().setCustomId("color").setLabel("Cor HEX").setPlaceholder("#5865F2").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(7),
    draft.colorHex || "#5865F2",
    7
  );

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:create_step1`)
    .setTitle("Registrar time • Etapa 1/2")
    .addComponents(
      new ActionRowBuilder().addComponents(name),
      new ActionRowBuilder().addComponents(tag),
      new ActionRowBuilder().addComponents(description),
      new ActionRowBuilder().addComponents(category),
      new ActionRowBuilder().addComponents(color)
    );
}

function creationStepTwoModal(draft = {}) {
  const logo = maybePrefill(
    new TextInputBuilder()
      .setCustomId("logo")
      .setLabel("URL da logo")
      .setPlaceholder("https://...")
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setMaxLength(500),
    draft.logoUrl,
    500
  );

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:create_step2`)
    .setTitle("Registrar time • Etapa 2/2")
    .addComponents(new ActionRowBuilder().addComponents(logo));
}

function editChoicePayload() {
  return {
    content: "O que você quer editar no rascunho?",
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:draft_edit_data`)
          .setLabel("Dados do time")
          .setEmoji("📝")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:draft_edit_logo`)
          .setLabel("Logo")
          .setEmoji("🖼️")
          .setStyle(ButtonStyle.Secondary)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function teamProfileEmbed(guildId, team, options = {}) {
  const members = teamsDb.listMembers(guildId, team.id);
  const memberLines = members.slice(0, 25).map(member => `${memberRoleLabel(member.role)} • <@${member.user_id}>`);
  if (members.length > 25) memberLines.push(`… e mais ${members.length - 25} membro(s).`);

  const embed = new EmbedBuilder()
    .setColor(Number(team.color) || themeColor(guildId))
    .setTitle(`🛡️ ${safeText(team.name, 80)} — ${safeText(team.tag, 12)}`)
    .setDescription(safeText(team.description, 1800, "Sem descrição cadastrada."))
    .addFields(
      { name: "👑 Capitão", value: `<@${team.captain_id}>`, inline: true },
      { name: "⭐ Vice-capitão", value: team.vice_captain_id ? `<@${team.vice_captain_id}>` : "Não definido", inline: true },
      { name: "👥 Membros", value: `**${members.length}/${team.max_members}**`, inline: true },
      { name: "🏟️ Categoria", value: safeText(team.category, 60), inline: true },
      { name: "📆 Criado em", value: unixDate(team.created_at, "d"), inline: true },
      { name: "📌 Status", value: statusLabel(team.status), inline: true },
      { name: "👥 Elenco", value: memberLines.join("\n").slice(0, 1024) || "Nenhum membro." }
    )
    .setFooter({ text: `ID interno do time: #${team.id}` })
    .setTimestamp();

  const logo = safeUrl(team.logo_url);
  if (logo) embed.setThumbnail(logo);
  if (options.auditNote) embed.addFields({ name: "📝 Observação", value: safeText(options.auditNote, 1024) });
  return embed;
}

function teamPanelPayload(guildId, team, viewerId) {
  const member = teamsDb.getMember(guildId, team.id, viewerId);
  const canTeamManage = String(team.captain_id) === String(viewerId);
  const canRoster = [String(team.captain_id), String(team.vice_captain_id || "")].includes(String(viewerId));
  const suspended = team.status === STATUS.SUSPENDED;

  const embed = teamProfileEmbed(guildId, team)
    .setTitle(`⚙️ Painel • ${safeText(team.name, 80)}`)
    .addFields({ name: "🔐 Seu acesso", value: memberRoleLabel(member?.role || "member"), inline: true });

  const components = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:members:${team.id}`)
        .setLabel("Membros")
        .setEmoji("👥")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:invite:${team.id}`)
        .setLabel("Convidar")
        .setEmoji("➕")
        .setStyle(ButtonStyle.Success)
        .setDisabled(!canRoster || suspended),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:remove:${team.id}`)
        .setLabel("Remover")
        .setEmoji("➖")
        .setStyle(ButtonStyle.Danger)
        .setDisabled(!canRoster || suspended),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:settings:${team.id}`)
        .setLabel("Configurações")
        .setEmoji("⚙️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!canTeamManage),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:personalize:${team.id}`)
        .setLabel("Personalizar")
        .setEmoji("🎨")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!canTeamManage)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:leave:${team.id}`)
        .setLabel("Sair do time")
        .setEmoji("🚪")
        .setStyle(ButtonStyle.Danger)
    )
  ];

  return { embeds: [embed], components, flags: MessageFlags.Ephemeral };
}

function teamMembersPayload(guildId, team) {
  const members = teamsDb.listMembers(guildId, team.id);
  const embed = new EmbedBuilder()
    .setColor(team.color)
    .setTitle(`👥 Membros • ${safeText(team.name, 80)}`)
    .setDescription(
      members.map((member, index) => `**${index + 1}.** ${memberRoleLabel(member.role)} • <@${member.user_id}>`).join("\n").slice(0, 3900) || "Nenhum membro cadastrado."
    )
    .setFooter({ text: `${members.length}/${team.max_members} membros • Time #${team.id}` })
    .setTimestamp();
  return { embeds: [embed], flags: MessageFlags.Ephemeral };
}

function teamSettingsPayload(guildId, team) {
  const embed = new EmbedBuilder()
    .setColor(team.color)
    .setTitle(`⚙️ Configurações • ${safeText(team.name, 80)}`)
    .setDescription("Gerencie a liderança e as ações críticas do seu time.")
    .addFields(
      { name: "👑 Capitão", value: `<@${team.captain_id}>`, inline: true },
      { name: "⭐ Vice", value: team.vice_captain_id ? `<@${team.vice_captain_id}>` : "Não definido", inline: true },
      { name: "📌 Status", value: statusLabel(team.status), inline: true }
    );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:vice:${team.id}`)
          .setLabel("Definir vice")
          .setEmoji("⭐")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:transfer:${team.id}`)
          .setLabel("Transferir liderança")
          .setEmoji("👑")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:delete_confirm:${team.id}`)
          .setLabel("Excluir time")
          .setEmoji("🗑️")
          .setStyle(ButtonStyle.Danger)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function personalizeChoicePayload(guildId, team) {
  const settings = teamsDb.getSettings(guildId);
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(team.color)
        .setTitle(`🎨 Personalizar • ${safeText(team.name, 80)}`)
        .setDescription("Escolha o que deseja alterar. As permissões definidas pela Staff são aplicadas no backend.")
        .addFields(
          { name: "Nome", value: settings.allow_name_change ? "✅ Permitido" : "🔒 Bloqueado", inline: true },
          { name: "Logo", value: settings.allow_logo_change ? "✅ Permitido" : "🔒 Bloqueado", inline: true },
          { name: "Cor", value: settings.allow_color_change ? "✅ Permitido" : "🔒 Bloqueado", inline: true }
        )
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:personalize_data:${team.id}`)
          .setLabel("Dados e cor")
          .setEmoji("📝")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:personalize_logo:${team.id}`)
          .setLabel("Logo")
          .setEmoji("🖼️")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(!settings.allow_logo_change)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function personalizeDataModal(team) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:personalize_data_modal:${team.id}`)
    .setTitle("Personalizar time")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("name").setLabel("Nome").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(String(team.name).slice(0, 80))
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("tag").setLabel("Sigla").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12).setValue(String(team.tag).slice(0, 12))
      ),
      new ActionRowBuilder().addComponents(
        maybePrefill(new TextInputBuilder().setCustomId("description").setLabel("Descrição").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000), team.description, 1000)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("category").setLabel("Categoria").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60).setValue(String(team.category || "Geral").slice(0, 60))
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("color").setLabel("Cor HEX").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7).setValue(colorHex(team.color))
      )
    );
}

function personalizeLogoModal(team) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:personalize_logo_modal:${team.id}`)
    .setTitle("Alterar logo do time")
    .addComponents(
      new ActionRowBuilder().addComponents(
        maybePrefill(new TextInputBuilder().setCustomId("logo").setLabel("URL da logo (vazio remove)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(500), team.logo_url, 500)
      )
    );
}

function configEmbed(guildId, settings) {
  return new EmbedBuilder()
    .setColor(themeColor(guildId))
    .setTitle("⚙️ Sistema de Times • Configuração")
    .setDescription("As alterações abaixo são persistentes e válidas apenas para este servidor.")
    .addFields(
      { name: "Sistema", value: boolLabel(settings.enabled), inline: true },
      { name: "Aprovação Staff", value: boolLabel(settings.require_approval), inline: true },
      { name: "Múltiplos times", value: boolLabel(settings.allow_multiple_teams), inline: true },
      { name: "Cargo automático", value: boolLabel(settings.create_team_role), inline: true },
      { name: "Canal privado automático", value: boolLabel(settings.create_team_channel), inline: true },
      { name: "Limite padrão", value: `**${settings.default_max_members}** membros`, inline: true },
      { name: "Cargo Staff", value: settings.staff_role_id ? `<@&${settings.staff_role_id}>` : "Não definido", inline: true },
      { name: "Registro", value: settings.registration_channel_id ? `<#${settings.registration_channel_id}>` : "Não definido", inline: true },
      { name: "Aprovações", value: settings.approval_channel_id ? `<#${settings.approval_channel_id}>` : "Não definido", inline: true },
      { name: "Logs", value: settings.logs_channel_id ? `<#${settings.logs_channel_id}>` : "Não definido", inline: true },
      { name: "Catálogo", value: settings.teams_channel_id ? `<#${settings.teams_channel_id}>` : "Não definido", inline: true }
    )
    .setTimestamp();
}

function toggleStyle(value) {
  return Number(value) ? ButtonStyle.Success : ButtonStyle.Secondary;
}

function configPayload(guildId) {
  const settings = teamsDb.getSettings(guildId);
  return {
    embeds: [configEmbed(guildId, settings)],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_toggle:enabled`).setLabel("Sistema").setEmoji("⚡").setStyle(toggleStyle(settings.enabled)),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_toggle:require_approval`).setLabel("Aprovação").setEmoji("✅").setStyle(toggleStyle(settings.require_approval)),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_toggle:allow_multiple_teams`).setLabel("Múltiplos").setEmoji("👥").setStyle(toggleStyle(settings.allow_multiple_teams)),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_toggle:create_team_role`).setLabel("Cargo auto").setEmoji("🏷️").setStyle(toggleStyle(settings.create_team_role)),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_toggle:create_team_channel`).setLabel("Canal auto").setEmoji("🔒").setStyle(toggleStyle(settings.create_team_channel))
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_channels`).setLabel("Canais").setEmoji("📌").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_staff`).setLabel("Cargo Staff").setEmoji("🛡️").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_max`).setLabel("Limite").setEmoji("👥").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_edit_permissions`).setLabel("Permissões de edição").setEmoji("✏️").setStyle(ButtonStyle.Secondary)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function channelsConfigPayload(guildId) {
  const settings = teamsDb.getSettings(guildId);
  const make = (field, placeholder) => new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId(`${PREFIX}:cfg_channel:${field}`)
      .setPlaceholder(placeholder)
      .setMinValues(0)
      .setMaxValues(1)
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
  );
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(themeColor(guildId))
        .setTitle("📌 Canais do sistema de times")
        .setDescription([
          `**Registro:** ${settings.registration_channel_id ? `<#${settings.registration_channel_id}>` : "não definido"}`,
          `**Logs:** ${settings.logs_channel_id ? `<#${settings.logs_channel_id}>` : "não definido"}`,
          `**Aprovações:** ${settings.approval_channel_id ? `<#${settings.approval_channel_id}>` : "não definido"}`,
          `**Catálogo:** ${settings.teams_channel_id ? `<#${settings.teams_channel_id}>` : "não definido"}`,
          "\nSelecione um canal em cada menu. Limpar a seleção remove a configuração."
        ].join("\n"))
    ],
    components: [
      make("registration_channel_id", "Canal de registro"),
      make("logs_channel_id", "Canal de logs"),
      make("approval_channel_id", "Canal de aprovações"),
      make("teams_channel_id", "Canal do catálogo")
    ],
    flags: MessageFlags.Ephemeral
  };
}

function staffRoleConfigPayload(guildId) {
  const settings = teamsDb.getSettings(guildId);
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(themeColor(guildId))
        .setTitle("🛡️ Cargo responsável pelos times")
        .setDescription(settings.staff_role_id ? `Atual: <@&${settings.staff_role_id}>` : "Nenhum cargo específico definido. Administradores/Staff global ainda podem gerenciar.")
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId(`${PREFIX}:cfg_staff_role`)
          .setPlaceholder("Selecione o cargo da Staff")
          .setMinValues(0)
          .setMaxValues(1)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function editPermissionsPayload(guildId) {
  const settings = teamsDb.getSettings(guildId);
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(themeColor(guildId))
        .setTitle("✏️ Permissões de personalização")
        .setDescription("Defina o que capitães podem alterar sem intervenção da Staff.")
        .addFields(
          { name: "Nome", value: boolLabel(settings.allow_name_change), inline: true },
          { name: "Logo", value: boolLabel(settings.allow_logo_change), inline: true },
          { name: "Cor", value: boolLabel(settings.allow_color_change), inline: true }
        )
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_edit_toggle:allow_name_change`).setLabel("Alterar nome").setStyle(toggleStyle(settings.allow_name_change)),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_edit_toggle:allow_logo_change`).setLabel("Alterar logo").setStyle(toggleStyle(settings.allow_logo_change)),
        new ButtonBuilder().setCustomId(`${PREFIX}:cfg_edit_toggle:allow_color_change`).setLabel("Alterar cor").setStyle(toggleStyle(settings.allow_color_change))
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function maxMembersModal(settings) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:cfg_max_modal`)
    .setTitle("Limite padrão de membros")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("max")
          .setLabel("Limite padrão (2 a 100)")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(3)
          .setValue(String(settings.default_max_members || 10))
      )
    );
}

function staffPanelPayload(guildId, page = 0) {
  const teams = teamsDb.listTeams(guildId);
  const totalPages = Math.max(1, Math.ceil(teams.length / STAFF_PAGE_SIZE));
  const safePage = Math.max(0, Math.min(totalPages - 1, Number(page) || 0));
  const chunk = teams.slice(safePage * STAFF_PAGE_SIZE, safePage * STAFF_PAGE_SIZE + STAFF_PAGE_SIZE);

  const embed = new EmbedBuilder()
    .setColor(themeColor(guildId))
    .setTitle("🛡️ Central Staff • Times")
    .setDescription(teams.length ? `**${teams.length}** time(s) registrado(s). Selecione um para administrar.` : "Nenhum time registrado ainda.")
    .setFooter({ text: `Página ${safePage + 1}/${totalPages}` })
    .setTimestamp();

  const components = [];
  if (chunk.length) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`${PREFIX}:staff_select:${safePage}`)
          .setPlaceholder("Selecione um time")
          .addOptions(chunk.map(team => ({
            label: String(team.name).slice(0, 100),
            description: `${team.tag} • ${statusLabel(team.status).replace(/^[^ ]+ /, "")} • #${team.id}`.slice(0, 100),
            value: String(team.id)
          })))
      )
    );
  }

  const staffNavigationButtons = [];

  // Evita custom_id duplicado quando existe apenas uma página.
  // Nesse cenário os dois botões apontariam para staff_page:0 e o Discord
  // rejeitaria a mensagem inteira com Invalid Form Body.
  if (totalPages > 1) {
    staffNavigationButtons.push(
      new ButtonBuilder().setCustomId(`${PREFIX}:staff_page:${Math.max(0, safePage - 1)}`).setLabel("Anterior").setEmoji("⬅️").setStyle(ButtonStyle.Secondary).setDisabled(safePage <= 0),
      new ButtonBuilder().setCustomId(`${PREFIX}:staff_page:${Math.min(totalPages - 1, safePage + 1)}`).setLabel("Próxima").setEmoji("➡️").setStyle(ButtonStyle.Secondary).setDisabled(safePage >= totalPages - 1)
    );
  }

  staffNavigationButtons.push(
    new ButtonBuilder().setCustomId(`${PREFIX}:staff_search`).setLabel("Procurar").setEmoji("🔎").setStyle(ButtonStyle.Primary)
  );

  components.push(
    new ActionRowBuilder().addComponents(...staffNavigationButtons)
  );

  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:staff_all`).setLabel("Todos os Times").setEmoji("📋").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`${PREFIX}:staff_create`).setLabel("Criar Time").setEmoji("➕").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`${PREFIX}:staff_bans`).setLabel("Banimentos").setEmoji("🚫").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`${PREFIX}:staff_config`).setLabel("Configurar Sistema").setEmoji("⚙️").setStyle(ButtonStyle.Secondary)
    )
  );

  return { embeds: [embed], components, flags: MessageFlags.Ephemeral };
}

function staffTeamPayload(guildId, team) {
  const embed = teamProfileEmbed(guildId, team)
    .setTitle(`🛡️ Staff • ${safeText(team.name, 80)}`)
    .addFields(
      { name: "🆔 ID", value: `#${team.id}`, inline: true },
      { name: "🎨 Cor", value: colorHex(team.color), inline: true },
      { name: "🔐 Recurso", value: [team.role_id ? `<@&${team.role_id}>` : "Sem cargo", team.channel_id ? `<#${team.channel_id}>` : "Sem canal"].join(" • "), inline: false }
    );

  const suspendLabel = team.status === STATUS.PENDING
    ? "Aprovar"
    : team.status === STATUS.SUSPENDED
      ? "Reativar"
      : team.status === STATUS.CLOSED
        ? "Reabrir"
        : "Suspender";
  const suspendEmoji = team.status === STATUS.ACTIVE ? "🚫" : "✅";
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:staff_edit:${team.id}`).setLabel("Editar").setEmoji("✏️").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`${PREFIX}:staff_visual:${team.id}`).setLabel("Visual").setEmoji("🎨").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:staff_members:${team.id}`).setLabel("Membros").setEmoji("👥").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:staff_captain:${team.id}`).setLabel("Alterar Capitão").setEmoji("👑").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:staff_suspend:${team.id}`).setLabel(suspendLabel).setEmoji(suspendEmoji).setStyle(team.status === STATUS.ACTIVE ? ButtonStyle.Danger : ButtonStyle.Success)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:staff_delete_confirm:${team.id}`).setLabel("Excluir Time").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`${PREFIX}:staff_back`).setLabel("Voltar à lista").setEmoji("↩️").setStyle(ButtonStyle.Secondary)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function staffEditModal(team) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:staff_edit_modal:${team.id}`)
    .setTitle("Editar time • Staff")
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("name").setLabel("Nome").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(String(team.name).slice(0, 80))),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tag").setLabel("Sigla").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12).setValue(String(team.tag).slice(0, 12))),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("category").setLabel("Categoria").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60).setValue(String(team.category).slice(0, 60))),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("max").setLabel("Limite de membros").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3).setValue(String(team.max_members))),
      new ActionRowBuilder().addComponents(maybePrefill(new TextInputBuilder().setCustomId("description").setLabel("Descrição").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000), team.description, 1000))
    );
}

function staffVisualModal(team) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:staff_visual_modal:${team.id}`)
    .setTitle("Visual do time • Staff")
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("color").setLabel("Cor HEX").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7).setValue(colorHex(team.color))),
      new ActionRowBuilder().addComponents(maybePrefill(new TextInputBuilder().setCustomId("logo").setLabel("URL da logo (vazio remove)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(500), team.logo_url, 500))
    );
}

function staffSearchModal() {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:staff_search_modal`)
    .setTitle("Procurar time")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("query").setLabel("Nome, sigla ou ID").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)
      )
    );
}

function staffCreateModal() {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:staff_create_modal`)
    .setTitle("Criar time • Staff")
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("name").setLabel("Nome").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tag").setLabel("Sigla").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("captain").setLabel("Capitão (menção ou ID)").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(30)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("category").setLabel("Categoria").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("max").setLabel("Limite de membros").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(3).setPlaceholder("10"))
    );
}

function staffMembersPayload(guildId, team) {
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(team.color)
        .setTitle(`👥 Gerenciar membros • ${safeText(team.name, 80)}`)
        .setDescription("Selecione um usuário para adicionar ou remover. Todas as validações são refeitas no backend.")
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder().setCustomId(`${PREFIX}:staff_add_member:${team.id}`).setPlaceholder("Adicionar usuário").setMinValues(1).setMaxValues(1)
      ),
      new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder().setCustomId(`${PREFIX}:staff_remove_member:${team.id}`).setPlaceholder("Remover usuário").setMinValues(1).setMaxValues(1)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function staffBansPayload(guildId) {
  const bans = teamsDb.listBans(guildId, 25);
  const description = bans.length
    ? bans.map(ban => `🚫 <@${ban.user_id}> • ${safeText(ban.reason, 100, "Sem motivo")}`).join("\n").slice(0, 3500)
    : "Nenhum usuário banido do sistema de times.";

  return {
    embeds: [
      new EmbedBuilder().setColor(themeColor(guildId)).setTitle("🚫 Banimentos • Times").setDescription(description)
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder().setCustomId(`${PREFIX}:staff_ban_user`).setPlaceholder("Banir usuário").setMinValues(1).setMaxValues(1)
      ),
      new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder().setCustomId(`${PREFIX}:staff_unban_user`).setPlaceholder("Desbanir usuário").setMinValues(1).setMaxValues(1)
      )
    ],
    flags: MessageFlags.Ephemeral
  };
}

function inviteDmPayload(guildId, team, invite) {
  const members = teamsDb.countMembers(guildId, team.id);
  const embed = new EmbedBuilder()
    .setColor(team.color)
    .setTitle("📨 Convite para Time")
    .setDescription(`Você foi convidado para entrar no **${safeText(team.name, 80)}**.`)
    .addFields(
      { name: "👑 Capitão", value: `<@${team.captain_id}>`, inline: true },
      { name: "👥 Membros", value: `**${members}/${team.max_members}**`, inline: true },
      { name: "🏟️ Categoria", value: safeText(team.category, 60), inline: true },
      { name: "⏳ Expira", value: unixDate(invite.expires_at, "R"), inline: true }
    )
    .setFooter({ text: `Convite #${invite.id} • Time #${team.id}` });
  const logo = safeUrl(team.logo_url);
  if (logo) embed.setThumbnail(logo);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${INVITE_PREFIX}:accept:${guildId}:${invite.id}`).setLabel("Aceitar").setEmoji("✅").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${INVITE_PREFIX}:decline:${guildId}:${invite.id}`).setLabel("Recusar").setEmoji("❌").setStyle(ButtonStyle.Danger)
      )
    ]
  };
}

function pendingInvitesPayload(guildId, userId) {
  const invites = teamsDb.listPendingInvites(guildId, userId);
  const embed = new EmbedBuilder()
    .setColor(themeColor(guildId))
    .setTitle("📨 Convites pendentes")
    .setDescription(invites.length ? "Use os botões abaixo para responder." : "Você não possui convites pendentes.")
    .setTimestamp();

  const components = [];
  for (const invite of invites.slice(0, 5)) {
    embed.addFields({
      name: `${invite.team_name} • ${invite.team_tag}`,
      value: `Convite **#${invite.id}** • expira ${unixDate(invite.expires_at, "R")}`
    });
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${INVITE_PREFIX}:accept:${guildId}:${invite.id}`).setLabel(`Aceitar ${invite.team_tag}`).setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${INVITE_PREFIX}:decline:${guildId}:${invite.id}`).setLabel(`Recusar ${invite.team_tag}`).setStyle(ButtonStyle.Danger)
      )
    );
  }

  return { embeds: [embed], components, flags: MessageFlags.Ephemeral };
}

function auditValue(value) {
  if (value == null) return "—";
  if (typeof value === "string") return safeText(value, 900);
  try {
    return safeText(JSON.stringify(value), 900);
  } catch {
    return "—";
  }
}

async function getTextChannel(guild, channelId) {
  if (!guild || !channelId) return null;
  const cached = guild.channels.cache.get(String(channelId));
  if (cached?.isTextBased?.()) return cached;
  const fetched = await guild.channels.fetch(String(channelId)).catch(() => null);
  return fetched?.isTextBased?.() ? fetched : null;
}

async function auditAndLog(guild, team, actorId, action, before = null, after = null, details = "") {
  if (!guild) return;
  const teamId = team?.id ?? null;
  teamsDb.addAudit(guild.id, teamId, actorId, action, before, after, details);

  const settings = teamsDb.getSettings(guild.id);
  const channel = await getTextChannel(guild, settings.logs_channel_id);
  if (!channel) return;

  const embed = new EmbedBuilder()
    .setColor(team?.color || themeColor(guild.id))
    .setTitle(`🧾 Times • ${safeText(action, 80)}`)
    .addFields(
      { name: "👤 Responsável", value: actorId ? `<@${actorId}>\n\`${actorId}\`` : "Sistema", inline: true },
      { name: "🛡️ Time", value: team ? `**${safeText(team.name, 80)}**\nID: \`#${team.id}\`` : "—", inline: true },
      { name: "📆 Data", value: unixDate(Date.now(), "f"), inline: true }
    )
    .setTimestamp();

  if (before != null) embed.addFields({ name: "⬅️ Antes", value: auditValue(before) });
  if (after != null) embed.addFields({ name: "➡️ Depois", value: auditValue(after) });
  if (details) embed.addFields({ name: "📝 Detalhes", value: safeText(details, 1024) });
  await channel.send({ embeds: [embed] }).catch(() => null);
}

async function publishRegistration(guild, team, title = "🛡️ Time registrado") {
  const settings = teamsDb.getSettings(guild.id);
  const channel = await getTextChannel(guild, settings.registration_channel_id);
  if (!channel) return false;
  const embed = teamProfileEmbed(guild.id, team).setTitle(`${title} • ${safeText(team.name, 80)}`);
  await channel.send({ embeds: [embed] }).catch(() => null);
  return true;
}

async function publishCatalogCard(guild, team) {
  if (team.status !== STATUS.ACTIVE) return false;
  const settings = teamsDb.getSettings(guild.id);
  const channel = await getTextChannel(guild, settings.teams_channel_id);
  if (!channel) return false;
  await channel.send({ embeds: [teamProfileEmbed(guild.id, team)] }).catch(() => null);
  return true;
}

async function sendApprovalRequest(guild, team) {
  const settings = teamsDb.getSettings(guild.id);
  const channel = await getTextChannel(guild, settings.approval_channel_id || settings.registration_channel_id);
  if (!channel) return false;

  const embed = new EmbedBuilder()
    .setColor(team.color)
    .setTitle("🟡 NOVO TIME AGUARDANDO APROVAÇÃO")
    .addFields(
      { name: "Nome", value: safeText(team.name, 80), inline: true },
      { name: "Sigla", value: `\`${team.tag}\``, inline: true },
      { name: "Criador", value: `<@${team.created_by || team.captain_id}>`, inline: true },
      { name: "Categoria", value: safeText(team.category, 60), inline: true },
      { name: "Data", value: unixDate(team.created_at, "f"), inline: true },
      { name: "Descrição", value: safeText(team.description, 1000, "Sem descrição.") }
    )
    .setFooter({ text: `Time #${team.id}` });
  const logo = safeUrl(team.logo_url);
  if (logo) embed.setThumbnail(logo);

  await channel.send({
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:approve:${team.id}`).setLabel("Aprovar").setEmoji("✅").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${PREFIX}:reject:${team.id}`).setLabel("Recusar").setEmoji("❌").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`${PREFIX}:approval_view:${team.id}`).setLabel("Ver informações").setEmoji("🔎").setStyle(ButtonStyle.Secondary)
      )
    ]
  }).catch(() => null);
  return true;
}

async function ensureTeamResources(guild, team) {
  const settings = teamsDb.getSettings(guild.id);
  let current = teamsDb.getTeamById(guild.id, team.id) || team;

  // Repara referências caso um cargo/canal automático tenha sido apagado manualmente.
  if (current.role_id) {
    const existingRole = await guild.roles.fetch(current.role_id).catch(() => null);
    if (!existingRole) current = teamsDb.updateTeam(guild.id, current.id, { role_id: null });
  }
  if (current.channel_id) {
    const existingChannel = await guild.channels.fetch(current.channel_id).catch(() => null);
    if (!existingChannel) current = teamsDb.updateTeam(guild.id, current.id, { channel_id: null });
  }

  if (settings.create_team_role && !current.role_id) {
    try {
      const role = await guild.roles.create({
        name: `${current.tag} • ${current.name}`.slice(0, 100),
        color: current.color,
        reason: `Nexora • recurso automático do time #${current.id}`
      });
      current = teamsDb.updateTeam(guild.id, current.id, { role_id: role.id });
    } catch (error) {
      await auditAndLog(guild, current, guild.members.me?.id || null, "Falha ao criar cargo automático", null, null, String(error.message || error));
    }
  }

  if (current.role_id) {
    for (const member of teamsDb.listMembers(guild.id, current.id)) {
      const guildMember = await guild.members.fetch(member.user_id).catch(() => null);
      if (guildMember) await guildMember.roles.add(current.role_id, `Time ${current.name}`).catch(() => null);
    }
  }

  // Se o time ganhou um cargo depois de o canal já existir, garante que o cargo
  // também consiga enxergar o canal. Isso evita perder acesso em reconfigurações.
  if (current.channel_id && current.role_id) {
    const existingChannel = await guild.channels.fetch(current.channel_id).catch(() => null);
    if (existingChannel?.permissionOverwrites) {
      await existingChannel.permissionOverwrites.edit(current.role_id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true
      }).catch(() => null);
    }
  }

  if (settings.create_team_channel && !current.channel_id) {
    try {
      const overwrites = [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }
      ];
      if (current.role_id) {
        overwrites.push({
          id: current.role_id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
        });
      } else {
        for (const member of teamsDb.listMembers(guild.id, current.id)) {
          overwrites.push({
            id: member.user_id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
          });
        }
      }
      if (guild.members.me?.id) {
        overwrites.push({
          id: guild.members.me.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels]
        });
      }

      const channel = await guild.channels.create({
        name: teamSlug(current),
        type: ChannelType.GuildText,
        permissionOverwrites: overwrites,
        reason: `Nexora • canal privado do time #${current.id}`
      });
      current = teamsDb.updateTeam(guild.id, current.id, { channel_id: channel.id });
    } catch (error) {
      await auditAndLog(guild, current, guild.members.me?.id || null, "Falha ao criar canal automático", null, null, String(error.message || error));
    }
  }

  return teamsDb.getTeamById(guild.id, current.id) || current;
}

async function syncMemberAccess(guild, team, userId, add) {
  if (!guild || !team || !userId) return;
  const member = await guild.members.fetch(String(userId)).catch(() => null);
  if (team.role_id && member) {
    if (add) await member.roles.add(team.role_id, `Time ${team.name}`).catch(() => null);
    else await member.roles.remove(team.role_id, `Time ${team.name}`).catch(() => null);
  }

  if (team.channel_id && !team.role_id) {
    const channel = await guild.channels.fetch(team.channel_id).catch(() => null);
    if (channel?.permissionOverwrites) {
      if (add) {
        await channel.permissionOverwrites.edit(String(userId), {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true
        }).catch(() => null);
      } else {
        await channel.permissionOverwrites.delete(String(userId)).catch(() => null);
      }
    }
  }
}

async function syncTeamResourceVisuals(guild, team) {
  if (!guild || !team) return;
  if (team.role_id) {
    const role = await guild.roles.fetch(team.role_id).catch(() => null);
    if (role) {
      await role.edit({ name: `${team.tag} • ${team.name}`.slice(0, 100), color: team.color, reason: `Atualização do time #${team.id}` }).catch(() => null);
    }
  }
  if (team.channel_id) {
    const channel = await guild.channels.fetch(team.channel_id).catch(() => null);
    if (channel?.manageable) await channel.setName(teamSlug(team), `Atualização do time #${team.id}`).catch(() => null);
  }
}

async function deleteTeamResources(guild, team) {
  if (!guild || !team) return;
  if (team.channel_id) {
    const channel = await guild.channels.fetch(team.channel_id).catch(() => null);
    if (channel?.deletable) await channel.delete(`Time #${team.id} excluído`).catch(() => null);
  }
  if (team.role_id) {
    const role = await guild.roles.fetch(team.role_id).catch(() => null);
    if (role?.editable) await role.delete(`Time #${team.id} excluído`).catch(() => null);
  }
}

async function rejectIfNoPermission(interaction, permission, message = "❌ Você não tem permissão para essa ação.") {
  if (permission) return false;
  if (!interaction.replied && !interaction.deferred) {
    await interaction.reply(ephemeral(message)).catch(() => null);
  }
  return true;
}

async function startCreate(interaction) {
  const settings = assertEnabled(interaction.guildId);
  if (teamsDb.isBanned(interaction.guildId, interaction.user.id)) {
    return interaction.reply(ephemeral("🚫 Você está impedido de utilizar o sistema de times neste servidor."));
  }
  if (!settings.allow_multiple_teams && teamsDb.listUserTeams(interaction.guildId, interaction.user.id).length) {
    return interaction.reply(ephemeral("❌ Você já participa de um time. Saia dele antes de registrar outro."));
  }

  const previous = teamsDb.getDraft(interaction.guildId, interaction.user.id) || {};
  teamsDb.saveDraft(interaction.guildId, interaction.user.id, {
    ...previous,
    creatorId: interaction.user.id,
    captainId: interaction.user.id
  });
  return interaction.showModal(creationStepOneModal(previous));
}

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply(ephemeral("❌ Use este comando dentro de um servidor."));
  }

  teamsDb.ensureSettings(interaction.guildId);
  const sub = interaction.options.getSubcommand();

  if (sub === "configurar") {
    const settings = teamsDb.getSettings(interaction.guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      return interaction.reply(ephemeral("❌ Apenas a Staff pode configurar o sistema de times."));
    }
    return interaction.reply(configPayload(interaction.guildId));
  }

  if (sub === "staff") {
    const settings = teamsDb.getSettings(interaction.guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      return interaction.reply(ephemeral("❌ Apenas a Staff pode abrir a central administrativa de times."));
    }
    return interaction.reply(staffPanelPayload(interaction.guildId, 0));
  }

  const settings = assertEnabled(interaction.guildId);

  if (sub === "criar") return startCreate(interaction);

  if (sub === "convites") {
    if (teamsDb.isBanned(interaction.guildId, interaction.user.id)) {
      return interaction.reply(ephemeral("🚫 Você está impedido de utilizar o sistema de times."));
    }
    return interaction.reply(pendingInvitesPayload(interaction.guildId, interaction.user.id));
  }

  if (sub === "ver") {
    const query = interaction.options.getString("time");
    let team = query ? teamsDb.findTeam(interaction.guildId, query) : teamsDb.getTeamForUser(interaction.guildId, interaction.user.id);
    if (!team) return interaction.reply(ephemeral("❌ Time não encontrado."));
    if (team.status === STATUS.CLOSED && !isTeamStaff(interaction.member, settings)) {
      return interaction.reply(ephemeral("❌ Esse time não está disponível para consulta pública."));
    }
    return interaction.reply({ embeds: [teamProfileEmbed(interaction.guildId, team)], flags: MessageFlags.Ephemeral });
  }

  if (sub === "painel") {
    const teams = teamsDb.listUserTeams(interaction.guildId, interaction.user.id);
    if (!teams.length) return interaction.reply(ephemeral("❌ Você ainda não participa de nenhum time."));
    if (teams.length === 1) return interaction.reply(teamPanelPayload(interaction.guildId, teams[0], interaction.user.id));

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`${PREFIX}:myteam_select`)
      .setPlaceholder("Escolha qual time deseja abrir")
      .addOptions(teams.slice(0, 25).map(team => ({
        label: team.name.slice(0, 100),
        description: `${team.tag} • ${statusLabel(team.status).replace(/^[^ ]+ /, "")}`.slice(0, 100),
        value: String(team.id)
      })));

    return interaction.reply({
      content: "Você participa de mais de um time. Escolha qual painel deseja abrir:",
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }
}

async function handleButton(interaction) {
  const customId = String(interaction.customId || "");

  if (customId.startsWith(`${INVITE_PREFIX}:`)) {
    return handleInviteButton(interaction);
  }
  if (!customId.startsWith(`${PREFIX}:`)) return false;

  const parts = customId.split(":");
  const action = parts[1];

  if (interaction.guildId) teamsDb.ensureSettings(interaction.guildId);

  if (action === "draft_register") {
    const guildId = interaction.guildId;
    const settings = assertEnabled(guildId);
    const draft = teamsDb.getDraft(guildId, interaction.user.id);
    if (!draft?.name || !draft?.tag || !draft?.category) {
      await interaction.reply(ephemeral("❌ Seu rascunho expirou ou está incompleto. Use `/time criar` novamente."));
      return true;
    }
    if (teamsDb.isBanned(guildId, interaction.user.id)) {
      await interaction.reply(ephemeral("🚫 Você está impedido de registrar times."));
      return true;
    }
    if (!settings.allow_multiple_teams && teamsDb.listUserTeams(guildId, interaction.user.id).length) {
      await interaction.reply(ephemeral("❌ Você já participa de um time."));
      return true;
    }

    const status = settings.require_approval ? STATUS.PENDING : STATUS.ACTIVE;
    let team;
    try {
      team = teamsDb.createTeam({
        guildId,
        name: draft.name,
        tag: draft.tag,
        description: draft.description || "",
        logoUrl: draft.logoUrl || null,
        color: parseColor(draft.colorHex, themeColor(guildId)) ?? themeColor(guildId),
        category: draft.category,
        captainId: interaction.user.id,
        status,
        maxMembers: settings.default_max_members,
        createdBy: interaction.user.id,
        approvedBy: status === STATUS.ACTIVE ? interaction.user.id : null,
        approvedAt: status === STATUS.ACTIVE ? Date.now() : null
      });
    } catch (error) {
      const friendly = String(error.message || "").includes("UNIQUE")
        ? "Já existe um time com esse nome ou sigla."
        : String(error.message || "Não foi possível registrar o time.");
      await interaction.reply(ephemeral(`❌ ${friendly}`));
      return true;
    }

    teamsDb.deleteDraft(guildId, interaction.user.id);
    if (team.status === STATUS.ACTIVE) team = await ensureTeamResources(interaction.guild, team);
    await auditAndLog(interaction.guild, team, interaction.user.id, "Time criado", null, team, team.status === STATUS.PENDING ? "Aguardando aprovação da Staff." : "Ativado automaticamente.");
    await publishRegistration(interaction.guild, team);
    if (team.status === STATUS.PENDING) await sendApprovalRequest(interaction.guild, team);
    if (team.status === STATUS.ACTIVE) await publishCatalogCard(interaction.guild, team);

    await interaction.update({
      embeds: [teamProfileEmbed(guildId, team).setTitle(`✅ Time registrado • ${team.name}`)],
      components: []
    });
    return true;
  }

  if (action === "draft_edit") {
    await interaction.reply(editChoicePayload());
    return true;
  }
  if (action === "draft_edit_data") {
    const draft = teamsDb.getDraft(interaction.guildId, interaction.user.id);
    if (!draft) await interaction.reply(ephemeral("❌ Seu rascunho expirou."));
    else await interaction.showModal(creationStepOneModal(draft));
    return true;
  }
  if (action === "draft_edit_logo" || action === "create_step2_button") {
    const draft = teamsDb.getDraft(interaction.guildId, interaction.user.id);
    if (!draft) await interaction.reply(ephemeral("❌ Seu rascunho expirou."));
    else await interaction.showModal(creationStepTwoModal(draft));
    return true;
  }
  if (action === "draft_cancel") {
    teamsDb.deleteDraft(interaction.guildId, interaction.user.id);
    await interaction.update({ content: "❌ Registro cancelado.", embeds: [], components: [] });
    return true;
  }

  if (action === "members") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team || (!isTeamMember(interaction.guildId, team.id, interaction.user.id) && !isTeamStaff(interaction.member))) {
      await interaction.reply(ephemeral("❌ Você não tem acesso a esse time."));
      return true;
    }
    await interaction.reply(teamMembersPayload(interaction.guildId, team));
    return true;
  }

  if (action === "invite") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageRoster(interaction, team))) return true;
    if (team.status === STATUS.SUSPENDED && !isTeamStaff(interaction.member)) {
      await interaction.reply(ephemeral("🔴 O time está suspenso. Convites estão bloqueados."));
      return true;
    }
    if (team.status !== STATUS.ACTIVE) {
      await interaction.reply(ephemeral("❌ O time precisa estar ativo para convidar membros."));
      return true;
    }
    await interaction.reply({
      content: `Selecione quem deseja convidar para **${team.name}**:`,
      components: [new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}:invite_select:${team.id}`).setPlaceholder("Selecione um usuário").setMinValues(1).setMaxValues(1))],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (action === "remove") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageRoster(interaction, team))) return true;
    if (team.status === STATUS.SUSPENDED && !isTeamStaff(interaction.member)) {
      await interaction.reply(ephemeral("🔴 O time está suspenso. Remoções estão bloqueadas para a liderança."));
      return true;
    }
    await interaction.reply({
      content: `Selecione quem deseja remover de **${team.name}**:`,
      components: [new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}:remove_select:${team.id}`).setPlaceholder("Selecione um membro").setMinValues(1).setMaxValues(1))],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (action === "settings") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    await interaction.reply(teamSettingsPayload(interaction.guildId, team));
    return true;
  }

  if (action === "personalize") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    await interaction.reply(personalizeChoicePayload(interaction.guildId, team));
    return true;
  }

  if (action === "personalize_data") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    await interaction.showModal(personalizeDataModal(team));
    return true;
  }

  if (action === "personalize_logo") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    const settings = teamsDb.getSettings(interaction.guildId);
    if (!settings.allow_logo_change && !isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("🔒 A Staff bloqueou alterações de logo."));
      return true;
    }
    await interaction.showModal(personalizeLogoModal(team));
    return true;
  }

  if (action === "vice") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    await interaction.reply({
      content: "Selecione um membro para ser vice-capitão:",
      components: [new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}:vice_select:${team.id}`).setPlaceholder("Selecionar vice-capitão").setMinValues(1).setMaxValues(1))],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (action === "transfer") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    await interaction.reply({
      content: "Selecione o novo capitão. A transferência é imediata:",
      components: [new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}:transfer_select:${team.id}`).setPlaceholder("Selecionar novo capitão").setMinValues(1).setMaxValues(1))],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (action === "leave") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    const member = team ? teamsDb.getMember(interaction.guildId, team.id, interaction.user.id) : null;
    if (!team || !member) {
      await interaction.reply(ephemeral("❌ Você não faz parte desse time."));
      return true;
    }
    if (String(team.captain_id) === String(interaction.user.id)) {
      await interaction.reply(ephemeral("👑 O capitão não pode abandonar o time. Transfira a liderança ou exclua o time primeiro."));
      return true;
    }
    const before = { userId: interaction.user.id, role: member.role };
    teamsDb.removeMember(interaction.guildId, team.id, interaction.user.id);
    if (String(team.vice_captain_id || "") === String(interaction.user.id)) teamsDb.setViceCaptain(interaction.guildId, team.id, null);
    await syncMemberAccess(interaction.guild, team, interaction.user.id, false);
    await auditAndLog(interaction.guild, team, interaction.user.id, "Membro saiu", before, null);
    await interaction.update({ content: `🚪 Você saiu de **${team.name}**.`, embeds: [], components: [] });
    return true;
  }

  if (action === "delete_confirm" || action === "staff_delete_confirm") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    const staffMode = action.startsWith("staff_");
    const allowed = staffMode ? isTeamStaff(interaction.member) : canManageTeam(interaction, team);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, allowed)) return true;
    await interaction.reply({
      content: `⚠️ Tem certeza que deseja excluir **${team.name}**? Isso remove membros, convites e os recursos automáticos vinculados.`,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:delete_execute:${team.id}`).setLabel("Sim, excluir").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`${PREFIX}:delete_cancel:${team.id}`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
      )],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (action === "delete_execute") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    await auditAndLog(interaction.guild, team, interaction.user.id, "Time excluído", team, null);
    await deleteTeamResources(interaction.guild, team);
    teamsDb.deleteTeam(interaction.guildId, team.id);
    await interaction.update({ content: `🗑️ **${team.name}** foi excluído.`, embeds: [], components: [] });
    return true;
  }
  if (action === "delete_cancel") {
    await interaction.update({ content: "Exclusão cancelada.", components: [], embeds: [] });
    return true;
  }

  if (action === "approve" || action === "reject" || action === "approval_view") {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team) {
      await interaction.reply(ephemeral("❌ Time não encontrado."));
      return true;
    }
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode analisar times."));
      return true;
    }
    if (action === "approval_view") {
      await interaction.reply({ embeds: [teamProfileEmbed(interaction.guildId, team)], flags: MessageFlags.Ephemeral });
      return true;
    }
    if (team.status !== STATUS.PENDING) {
      await interaction.reply(ephemeral(`ℹ️ Esse time já está com status ${statusLabel(team.status)}.`));
      return true;
    }
    if (action === "approve") {
      const before = { status: team.status };
      let updated = teamsDb.updateTeam(interaction.guildId, team.id, { status: STATUS.ACTIVE, approved_by: interaction.user.id, approved_at: Date.now() });
      updated = await ensureTeamResources(interaction.guild, updated);
      await auditAndLog(interaction.guild, updated, interaction.user.id, "Time aprovado", before, { status: updated.status });
      await publishCatalogCard(interaction.guild, updated);
      await interaction.update({ embeds: [teamProfileEmbed(interaction.guildId, updated).setTitle(`✅ TIME APROVADO • ${updated.name}`)], components: [] });
      return true;
    }
    await interaction.showModal(
      new ModalBuilder()
        .setCustomId(`${PREFIX}:reject_modal:${team.id}`)
        .setTitle("Recusar time")
        .addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId("reason").setLabel("Motivo da recusa").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)
        ))
    );
    return true;
  }

  if (action === "cfg_toggle") {
    const settings = teamsDb.getSettings(interaction.guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode alterar essa configuração."));
      return true;
    }
    const key = parts[2];
    const allowed = new Set(["enabled", "require_approval", "allow_multiple_teams", "create_team_role", "create_team_channel"]);
    if (!allowed.has(key)) return false;
    const before = { [key]: settings[key] };
    const updated = teamsDb.updateSettings(interaction.guildId, { [key]: !Number(settings[key]) });
    await auditAndLog(interaction.guild, null, interaction.user.id, "Configuração modificada", before, { [key]: updated[key] });
    const payload = configPayload(interaction.guildId); delete payload.flags;
    await interaction.update(payload);
    return true;
  }

  if (action === "cfg_channels") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode configurar canais."));
      return true;
    }
    await interaction.reply(channelsConfigPayload(interaction.guildId));
    return true;
  }
  if (action === "cfg_staff") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode configurar cargos."));
      return true;
    }
    await interaction.reply(staffRoleConfigPayload(interaction.guildId));
    return true;
  }
  if (action === "cfg_max") {
    const settings = teamsDb.getSettings(interaction.guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode alterar o limite."));
      return true;
    }
    await interaction.showModal(maxMembersModal(settings));
    return true;
  }
  if (action === "cfg_edit_permissions") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode alterar permissões."));
      return true;
    }
    await interaction.reply(editPermissionsPayload(interaction.guildId));
    return true;
  }
  if (action === "cfg_edit_toggle") {
    const settings = teamsDb.getSettings(interaction.guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode alterar permissões."));
      return true;
    }
    const key = parts[2];
    if (!["allow_name_change", "allow_logo_change", "allow_color_change"].includes(key)) return false;
    const updated = teamsDb.updateSettings(interaction.guildId, { [key]: !Number(settings[key]) });
    await auditAndLog(interaction.guild, null, interaction.user.id, "Configuração modificada", { [key]: settings[key] }, { [key]: updated[key] });
    const payload = editPermissionsPayload(interaction.guildId); delete payload.flags;
    await interaction.update(payload);
    return true;
  }

  if (action === "staff_page") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode usar este painel."));
      return true;
    }
    const payload = staffPanelPayload(interaction.guildId, parts[2]); delete payload.flags;
    await interaction.update(payload);
    return true;
  }
  if (action === "staff_all") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode usar este painel."));
      return true;
    }
    const payload = staffPanelPayload(interaction.guildId, 0); delete payload.flags;
    await interaction.update(payload);
    return true;
  }
  if (action === "staff_back") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode usar este painel."));
      return true;
    }
    const payload = staffPanelPayload(interaction.guildId, 0); delete payload.flags;
    await interaction.update(payload);
    return true;
  }
  if (action === "staff_search") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode procurar times."));
      return true;
    }
    await interaction.showModal(staffSearchModal());
    return true;
  }
  if (action === "staff_create") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode criar times por este painel."));
      return true;
    }
    await interaction.showModal(staffCreateModal());
    return true;
  }
  if (action === "staff_bans") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode gerenciar banimentos."));
      return true;
    }
    await interaction.reply(staffBansPayload(interaction.guildId));
    return true;
  }
  if (action === "staff_config") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode configurar o sistema."));
      return true;
    }
    await interaction.reply(configPayload(interaction.guildId));
    return true;
  }

  if (["staff_edit", "staff_visual", "staff_members", "staff_captain", "staff_suspend", "staff_delete_confirm"].includes(action)) {
    const team = teamsDb.getTeamById(interaction.guildId, parts[2]);
    if (!team || !isTeamStaff(interaction.member, teamsDb.getSettings(interaction.guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode gerenciar este time."));
      return true;
    }
    if (action === "staff_edit") await interaction.showModal(staffEditModal(team));
    else if (action === "staff_visual") await interaction.showModal(staffVisualModal(team));
    else if (action === "staff_members") await interaction.reply(staffMembersPayload(interaction.guildId, team));
    else if (action === "staff_captain") {
      await interaction.reply({
        content: `Selecione o novo capitão de **${team.name}**. Se não for membro, ele será adicionado automaticamente se houver vaga.`,
        components: [new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}:staff_captain_select:${team.id}`).setPlaceholder("Selecionar novo capitão").setMinValues(1).setMaxValues(1))],
        flags: MessageFlags.Ephemeral
      });
    } else if (action === "staff_suspend") {
      const before = { status: team.status };
      let nextStatus;
      let auditAction;

      if (team.status === STATUS.PENDING) {
        nextStatus = STATUS.ACTIVE;
        auditAction = "Time aprovado";
      } else if (team.status === STATUS.SUSPENDED || team.status === STATUS.CLOSED) {
        nextStatus = STATUS.ACTIVE;
        auditAction = team.status === STATUS.CLOSED ? "Time reaberto" : "Time reativado";
      } else {
        nextStatus = STATUS.SUSPENDED;
        auditAction = "Time suspenso";
      }

      let updated = teamsDb.updateTeam(interaction.guildId, team.id, {
        status: nextStatus,
        ...(team.status === STATUS.PENDING
          ? { approved_by: interaction.user.id, approved_at: Date.now() }
          : {})
      });

      if (nextStatus === STATUS.ACTIVE) {
        updated = await ensureTeamResources(interaction.guild, updated);
      }

      await auditAndLog(interaction.guild, updated, interaction.user.id, auditAction, before, { status: nextStatus });
      if (team.status === STATUS.PENDING && nextStatus === STATUS.ACTIVE) {
        await publishCatalogCard(interaction.guild, updated);
      }
      const payload = staffTeamPayload(interaction.guildId, updated); delete payload.flags;
      await interaction.update(payload);
    }
    return true;
  }

  return false;
}

async function handleInviteButton(interaction) {
  const parts = String(interaction.customId || "").split(":");
  const action = parts[1];
  const guildId = parts[2];
  const inviteId = parts[3];
  if (!["accept", "decline"].includes(action) || !guildId || !inviteId) return false;

  const invite = teamsDb.getInvite(guildId, inviteId);
  if (!invite || String(invite.user_id) !== String(interaction.user.id)) {
    if (interaction.guildId) await interaction.reply(ephemeral("❌ Este convite não pertence a você ou não existe.")).catch(() => null);
    else await interaction.reply({ content: "❌ Este convite não pertence a você ou não existe." }).catch(() => null);
    return true;
  }

  if (invite.status !== "pending" || invite.expires_at <= Date.now()) {
    if (invite.status === "pending") teamsDb.updateInviteStatus(guildId, invite.id, "expired");
    await interaction.update({ content: "⌛ Este convite expirou ou já foi respondido.", embeds: [], components: [] }).catch(() => null);
    return true;
  }

  const team = teamsDb.getTeamById(guildId, invite.team_id);
  if (!team || team.status !== STATUS.ACTIVE) {
    teamsDb.updateInviteStatus(guildId, invite.id, "cancelled");
    await interaction.update({ content: "❌ Este time não está mais disponível para entrada.", embeds: [], components: [] }).catch(() => null);
    return true;
  }

  if (action === "decline") {
    teamsDb.updateInviteStatus(guildId, invite.id, "declined");
    const guild = interaction.client.guilds.cache.get(guildId) || await interaction.client.guilds.fetch(guildId).catch(() => null);
    if (guild) await auditAndLog(guild, team, interaction.user.id, "Convite recusado", { inviteId: invite.id }, { status: "declined" });
    await interaction.update({ content: `❌ Você recusou o convite para **${team.name}**.`, embeds: [], components: [] }).catch(() => null);
    return true;
  }

  const settings = teamsDb.getSettings(guildId);
  if (!settings.enabled) {
    await interaction.update({ content: "❌ O sistema de times está desativado neste servidor.", embeds: [], components: [] }).catch(() => null);
    return true;
  }
  if (teamsDb.isBanned(guildId, interaction.user.id)) {
    await interaction.update({ content: "🚫 Você está impedido de entrar em times neste servidor.", embeds: [], components: [] }).catch(() => null);
    return true;
  }
  if (teamsDb.getMember(guildId, team.id, interaction.user.id)) {
    teamsDb.updateInviteStatus(guildId, invite.id, "accepted");
    await interaction.update({ content: `ℹ️ Você já faz parte de **${team.name}**.`, embeds: [], components: [] }).catch(() => null);
    return true;
  }
  if (!settings.allow_multiple_teams && teamsDb.listUserTeams(guildId, interaction.user.id).length) {
    await interaction.update({ content: "❌ Você já participa de outro time e este servidor não permite múltiplas equipes.", embeds: [], components: [] }).catch(() => null);
    return true;
  }
  if (teamsDb.countMembers(guildId, team.id) >= team.max_members) {
    await interaction.update({ content: "❌ O time atingiu o limite de membros antes de você aceitar o convite.", embeds: [], components: [] }).catch(() => null);
    return true;
  }

  const guild = interaction.client.guilds.cache.get(guildId) || await interaction.client.guilds.fetch(guildId).catch(() => null);
  if (!guild) {
    await interaction.update({ content: "❌ Não consegui acessar o servidor deste convite.", embeds: [], components: [] }).catch(() => null);
    return true;
  }
  const guildMember = await guild.members.fetch(interaction.user.id).catch(() => null);
  if (!guildMember) {
    await interaction.update({ content: "❌ Você não está mais no servidor deste time.", embeds: [], components: [] }).catch(() => null);
    return true;
  }

  teamsDb.addMember(guildId, team.id, interaction.user.id, MEMBER_ROLE.MEMBER);
  teamsDb.updateInviteStatus(guildId, invite.id, "accepted");
  await syncMemberAccess(guild, team, interaction.user.id, true);
  await auditAndLog(guild, team, interaction.user.id, "Membro entrou", null, { userId: interaction.user.id, inviteId: invite.id });
  await interaction.update({ content: `✅ Você entrou em **${team.name}**!`, embeds: [], components: [] }).catch(() => null);
  return true;
}

async function handleSelectMenu(interaction) {
  const customId = String(interaction.customId || "");
  if (!customId.startsWith(`${PREFIX}:`)) return false;
  const parts = customId.split(":");
  const action = parts[1];
  const guildId = interaction.guildId;

  if (action === "myteam_select") {
    const team = teamsDb.getTeamById(guildId, interaction.values[0]);
    if (!team || !teamsDb.getMember(guildId, team.id, interaction.user.id)) {
      await interaction.reply(ephemeral("❌ Você não tem acesso a esse time."));
      return true;
    }
    const payload = teamPanelPayload(guildId, team, interaction.user.id); delete payload.flags;
    await interaction.update(payload);
    return true;
  }

  if (action === "invite_select") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageRoster(interaction, team))) return true;
    if (team.status !== STATUS.ACTIVE) {
      await interaction.reply(ephemeral("❌ O time precisa estar ativo para convidar membros."));
      return true;
    }
    const userId = interaction.values[0];
    const target = await interaction.guild.members.fetch(userId).catch(() => null);
    if (!target || target.user.bot) {
      await interaction.reply(ephemeral("❌ Selecione um usuário humano que esteja no servidor."));
      return true;
    }
    const settings = teamsDb.getSettings(guildId);
    if (teamsDb.isBanned(guildId, userId)) {
      await interaction.reply(ephemeral("🚫 Esse usuário está banido do sistema de times."));
      return true;
    }
    if (teamsDb.getMember(guildId, team.id, userId)) {
      await interaction.reply(ephemeral("ℹ️ Esse usuário já faz parte do time."));
      return true;
    }
    if (!settings.allow_multiple_teams && teamsDb.listUserTeams(guildId, userId).length) {
      await interaction.reply(ephemeral("❌ Esse usuário já participa de outro time."));
      return true;
    }
    if (teamsDb.countMembers(guildId, team.id) >= team.max_members) {
      await interaction.reply(ephemeral("❌ O time atingiu o limite de membros."));
      return true;
    }

    const invite = teamsDb.createInvite(guildId, team.id, userId, interaction.user.id);
    const dm = await target.user.send(inviteDmPayload(guildId, team, invite)).then(() => true).catch(() => false);
    await auditAndLog(interaction.guild, team, interaction.user.id, "Convite enviado", null, { userId, inviteId: invite.id }, dm ? "Convite enviado por DM." : "DM do usuário está fechada; o convite continua salvo e pode ser visto em /time convites.");
    await interaction.update({
      content: dm
        ? `✅ Convite enviado para <@${userId}> por DM.`
        : `⚠️ O convite foi salvo, mas não consegui enviar DM para <@${userId}>. A pessoa pode usar **/time convites** para responder.`,
      components: [],
      embeds: []
    });
    return true;
  }

  if (action === "remove_select") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageRoster(interaction, team))) return true;
    if (team.status === STATUS.SUSPENDED && !isTeamStaff(interaction.member)) {
      await interaction.reply(ephemeral("🔴 O time está suspenso. A liderança não pode remover membros."));
      return true;
    }
    const userId = interaction.values[0];
    const member = teamsDb.getMember(guildId, team.id, userId);
    if (!member) {
      await interaction.reply(ephemeral("❌ Esse usuário não faz parte do time."));
      return true;
    }
    if (String(userId) === String(team.captain_id)) {
      await interaction.reply(ephemeral("👑 O capitão não pode ser removido. Transfira a liderança primeiro."));
      return true;
    }
    teamsDb.removeMember(guildId, team.id, userId);
    if (String(team.vice_captain_id || "") === String(userId)) teamsDb.setViceCaptain(guildId, team.id, null);
    await syncMemberAccess(interaction.guild, team, userId, false);
    await auditAndLog(interaction.guild, team, interaction.user.id, "Membro removido", { userId, role: member.role }, null);
    await interaction.update({ content: `✅ <@${userId}> foi removido de **${team.name}**.`, components: [], embeds: [] });
    return true;
  }

  if (action === "vice_select") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    const userId = interaction.values[0];
    const member = teamsDb.getMember(guildId, team.id, userId);
    if (!member) {
      await interaction.reply(ephemeral("❌ O vice-capitão precisa ser membro do time."));
      return true;
    }
    const before = { viceCaptainId: team.vice_captain_id };
    const updated = teamsDb.setViceCaptain(guildId, team.id, userId);
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Vice-capitão alterado", before, { viceCaptainId: userId });
    await interaction.update({ content: `⭐ <@${userId}> agora é vice-capitão de **${team.name}**.`, components: [], embeds: [] });
    return true;
  }

  if (action === "transfer_select") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    const userId = interaction.values[0];
    if (!teamsDb.getMember(guildId, team.id, userId)) {
      await interaction.reply(ephemeral("❌ O novo capitão precisa já ser membro do time."));
      return true;
    }
    if (String(userId) === String(team.captain_id)) {
      await interaction.reply(ephemeral("ℹ️ Esse usuário já é o capitão."));
      return true;
    }
    const before = { captainId: team.captain_id, viceCaptainId: team.vice_captain_id };
    const updated = teamsDb.transferCaptain(guildId, team.id, userId);
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Capitão alterado", before, { captainId: userId, viceCaptainId: updated.vice_captain_id });
    await interaction.update({ content: `👑 A liderança de **${team.name}** foi transferida para <@${userId}>.`, components: [], embeds: [] });
    return true;
  }

  if (action === "cfg_staff_role") {
    const settings = teamsDb.getSettings(guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode configurar cargos."));
      return true;
    }
    const roleId = interaction.values[0] || null;
    if (roleId && String(roleId) === String(interaction.guild.roles.everyone.id)) {
      await interaction.reply(ephemeral("❌ O cargo `@everyone` não pode ser definido como Staff do sistema de times."));
      return true;
    }
    teamsDb.updateSettings(guildId, { staff_role_id: roleId });
    await auditAndLog(interaction.guild, null, interaction.user.id, "Configuração modificada", { staff_role_id: settings.staff_role_id }, { staff_role_id: roleId });
    const payload = staffRoleConfigPayload(guildId); delete payload.flags;
    await interaction.update(payload);
    return true;
  }

  if (action === "cfg_channel") {
    const settings = teamsDb.getSettings(guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode configurar canais."));
      return true;
    }
    const field = parts[2];
    const allowed = new Set(["registration_channel_id", "logs_channel_id", "approval_channel_id", "teams_channel_id"]);
    if (!allowed.has(field)) return false;
    const channelId = interaction.values[0] || null;
    teamsDb.updateSettings(guildId, { [field]: channelId });
    await auditAndLog(interaction.guild, null, interaction.user.id, "Configuração modificada", { [field]: settings[field] }, { [field]: channelId });
    const payload = channelsConfigPayload(guildId); delete payload.flags;
    await interaction.update(payload);
    return true;
  }

  if (action === "staff_select") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode administrar times."));
      return true;
    }
    const team = teamsDb.getTeamById(guildId, interaction.values[0]);
    if (!team) {
      await interaction.reply(ephemeral("❌ Time não encontrado."));
      return true;
    }
    const payload = staffTeamPayload(guildId, team); delete payload.flags;
    await interaction.update(payload);
    return true;
  }

  if (action === "staff_add_member") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team || !isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode adicionar membros."));
      return true;
    }
    const userId = interaction.values[0];
    const target = await interaction.guild.members.fetch(userId).catch(() => null);
    if (!target || target.user.bot) {
      await interaction.reply(ephemeral("❌ Usuário inválido."));
      return true;
    }
    if (teamsDb.getMember(guildId, team.id, userId)) {
      await interaction.reply(ephemeral("ℹ️ Esse usuário já faz parte do time."));
      return true;
    }
    const staffAddSettings = teamsDb.getSettings(guildId);
    if (teamsDb.isBanned(guildId, userId)) {
      await interaction.reply(ephemeral("🚫 Esse usuário está banido do sistema de times."));
      return true;
    }
    if (!staffAddSettings.allow_multiple_teams && teamsDb.listUserTeams(guildId, userId).length) {
      await interaction.reply(ephemeral("❌ Esse usuário já participa de outro time e múltiplos times estão desativados."));
      return true;
    }
    if (teamsDb.countMembers(guildId, team.id) >= team.max_members) {
      await interaction.reply(ephemeral("❌ O time atingiu o limite de membros."));
      return true;
    }
    teamsDb.addMember(guildId, team.id, userId, MEMBER_ROLE.MEMBER);
    await syncMemberAccess(interaction.guild, team, userId, true);
    await auditAndLog(interaction.guild, team, interaction.user.id, "Membro adicionado pela Staff", null, { userId });
    await interaction.update({ content: `✅ <@${userId}> foi adicionado a **${team.name}**.`, embeds: [], components: [] });
    return true;
  }

  if (action === "staff_remove_member") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team || !isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode remover membros."));
      return true;
    }
    const userId = interaction.values[0];
    const member = teamsDb.getMember(guildId, team.id, userId);
    if (!member) {
      await interaction.reply(ephemeral("❌ Esse usuário não faz parte do time."));
      return true;
    }
    if (String(userId) === String(team.captain_id)) {
      await interaction.reply(ephemeral("👑 Altere o capitão antes de removê-lo."));
      return true;
    }
    teamsDb.removeMember(guildId, team.id, userId);
    if (String(team.vice_captain_id || "") === String(userId)) teamsDb.setViceCaptain(guildId, team.id, null);
    await syncMemberAccess(interaction.guild, team, userId, false);
    await auditAndLog(interaction.guild, team, interaction.user.id, "Membro removido pela Staff", { userId, role: member.role }, null);
    await interaction.update({ content: `✅ <@${userId}> foi removido de **${team.name}**.`, embeds: [], components: [] });
    return true;
  }

  if (action === "staff_captain_select") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team || !isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode alterar o capitão."));
      return true;
    }
    const userId = interaction.values[0];
    const target = await interaction.guild.members.fetch(userId).catch(() => null);
    if (!target || target.user.bot) {
      await interaction.reply(ephemeral("❌ Usuário inválido."));
      return true;
    }
    if (!teamsDb.getMember(guildId, team.id, userId)) {
      const captainSettings = teamsDb.getSettings(guildId);
      if (teamsDb.isBanned(guildId, userId)) {
        await interaction.reply(ephemeral("🚫 Esse usuário está banido do sistema de times."));
        return true;
      }
      if (!captainSettings.allow_multiple_teams && teamsDb.listUserTeams(guildId, userId).length) {
        await interaction.reply(ephemeral("❌ Esse usuário já participa de outro time e múltiplos times estão desativados."));
        return true;
      }
      if (teamsDb.countMembers(guildId, team.id) >= team.max_members) {
        await interaction.reply(ephemeral("❌ O time está lotado. Remova alguém antes de alterar o capitão."));
        return true;
      }
      teamsDb.addMember(guildId, team.id, userId, MEMBER_ROLE.MEMBER);
      await syncMemberAccess(interaction.guild, team, userId, true);
    }
    const before = { captainId: team.captain_id, viceCaptainId: team.vice_captain_id };
    const updated = teamsDb.transferCaptain(guildId, team.id, userId);
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Capitão alterado pela Staff", before, { captainId: userId, viceCaptainId: updated.vice_captain_id });
    await interaction.update({ content: `👑 <@${userId}> agora é capitão de **${team.name}**.`, embeds: [], components: [] });
    return true;
  }

  if (action === "staff_ban_user" || action === "staff_unban_user") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode gerenciar banimentos."));
      return true;
    }
    const userId = interaction.values[0];
    if (action === "staff_ban_user") {
      teamsDb.setBan(guildId, userId, interaction.user.id, "Banido pela Staff através do painel de times.");
      await auditAndLog(interaction.guild, null, interaction.user.id, "Usuário banido do sistema de times", null, { userId });
    } else {
      teamsDb.removeBan(guildId, userId);
      await auditAndLog(interaction.guild, null, interaction.user.id, "Usuário desbanido do sistema de times", { userId }, null);
    }
    const payload = staffBansPayload(guildId); delete payload.flags;
    await interaction.update(payload);
    return true;
  }

  return false;
}

async function handleModal(interaction) {
  const customId = String(interaction.customId || "");
  if (!customId.startsWith(`${PREFIX}:`)) return false;
  const parts = customId.split(":");
  const action = parts[1];
  const guildId = interaction.guildId;

  if (action === "create_step1") {
    const settings = assertEnabled(guildId);
    if (teamsDb.isBanned(guildId, interaction.user.id)) {
      await interaction.reply(ephemeral("🚫 Você está impedido de registrar times."));
      return true;
    }
    if (!settings.allow_multiple_teams && teamsDb.listUserTeams(guildId, interaction.user.id).length) {
      await interaction.reply(ephemeral("❌ Você já participa de um time."));
      return true;
    }

    const name = interaction.fields.getTextInputValue("name").trim();
    const tag = cleanTag(interaction.fields.getTextInputValue("tag"));
    const description = interaction.fields.getTextInputValue("description").trim();
    const category = interaction.fields.getTextInputValue("category").trim();
    const colorInput = interaction.fields.getTextInputValue("color").trim() || "#5865F2";
    const color = parseColor(colorInput);

    if (name.length < 2) {
      await interaction.reply(ephemeral("❌ O nome precisa ter pelo menos 2 caracteres."));
      return true;
    }
    if (tag.length < 2) {
      await interaction.reply(ephemeral("❌ A sigla precisa ter pelo menos 2 caracteres."));
      return true;
    }
    if (!category) {
      await interaction.reply(ephemeral("❌ Informe uma categoria/modalidade."));
      return true;
    }
    if (color == null) {
      await interaction.reply(ephemeral("❌ Cor inválida. Use o formato `#RRGGBB`, por exemplo `#5865F2`."));
      return true;
    }

    const existingName = teamsDb.findTeam(guildId, name);
    const existingTag = teamsDb.findTeam(guildId, tag);
    if (existingName || existingTag) {
      await interaction.reply(ephemeral("❌ Já existe um time com esse nome ou sigla."));
      return true;
    }

    teamsDb.saveDraft(guildId, interaction.user.id, {
      creatorId: interaction.user.id,
      captainId: interaction.user.id,
      name,
      tag,
      description,
      category,
      colorHex: colorHex(color)
    });

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(color)
          .setTitle("✅ Etapa 1 concluída")
          .setDescription("Agora adicione a logo. Ela é opcional; você pode deixar o campo vazio.")
      ],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:create_step2_button`).setLabel("Continuar para a logo").setEmoji("🖼️").setStyle(ButtonStyle.Primary)
      )],
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  if (action === "create_step2") {
    const draft = teamsDb.getDraft(guildId, interaction.user.id);
    if (!draft) {
      await interaction.reply(ephemeral("❌ Seu rascunho expirou. Use `/time criar` novamente."));
      return true;
    }
    const rawLogo = interaction.fields.getTextInputValue("logo").trim();
    if (rawLogo && !safeUrl(rawLogo)) {
      await interaction.reply(ephemeral("❌ A logo precisa ser uma URL `http://` ou `https://` válida."));
      return true;
    }
    const updated = teamsDb.saveDraft(guildId, interaction.user.id, { logoUrl: rawLogo || null });
    await interaction.reply(draftPreviewPayload(guildId, interaction.user.id, updated));
    return true;
  }

  if (action === "personalize_data_modal") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    const settings = teamsDb.getSettings(guildId);
    const staff = isTeamStaff(interaction.member, settings);

    const name = interaction.fields.getTextInputValue("name").trim();
    const tag = cleanTag(interaction.fields.getTextInputValue("tag"));
    const description = interaction.fields.getTextInputValue("description").trim();
    const category = interaction.fields.getTextInputValue("category").trim();
    const requestedColor = parseColor(interaction.fields.getTextInputValue("color"));
    if (!name || !tag || !category || requestedColor == null) {
      await interaction.reply(ephemeral("❌ Revise nome, sigla, categoria e cor HEX."));
      return true;
    }

    const patch = { tag, description, category };
    if (settings.allow_name_change || staff) patch.name = name;
    else if (name !== team.name) {
      await interaction.reply(ephemeral("🔒 A Staff bloqueou alterações de nome."));
      return true;
    }
    if (settings.allow_color_change || staff) patch.color = requestedColor;
    else if (requestedColor !== team.color) {
      await interaction.reply(ephemeral("🔒 A Staff bloqueou alterações de cor."));
      return true;
    }

    const before = { name: team.name, tag: team.tag, description: team.description, category: team.category, color: team.color };
    let updated;
    try {
      updated = teamsDb.updateTeam(guildId, team.id, patch);
    } catch (error) {
      await interaction.reply(ephemeral(`❌ ${String(error.message || "Não foi possível atualizar.").includes("UNIQUE") ? "Nome ou sigla já estão em uso." : error.message}`));
      return true;
    }
    await syncTeamResourceVisuals(interaction.guild, updated);
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Time personalizado", before, { name: updated.name, tag: updated.tag, description: updated.description, category: updated.category, color: updated.color });
    await interaction.reply({ embeds: [teamProfileEmbed(guildId, updated).setTitle(`✅ Time atualizado • ${updated.name}`)], flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "personalize_logo_modal") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team) { await interaction.reply(ephemeral("❌ Time não encontrado.")).catch(() => null); return true; }
    if (await rejectIfNoPermission(interaction, canManageTeam(interaction, team))) return true;
    const settings = teamsDb.getSettings(guildId);
    if (!settings.allow_logo_change && !isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("🔒 A Staff bloqueou alterações de logo."));
      return true;
    }
    const rawLogo = interaction.fields.getTextInputValue("logo").trim();
    if (rawLogo && !safeUrl(rawLogo)) {
      await interaction.reply(ephemeral("❌ Informe uma URL válida para a logo."));
      return true;
    }
    const before = { logo_url: team.logo_url };
    const updated = teamsDb.updateTeam(guildId, team.id, { logo_url: rawLogo || null });
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Logo alterada", before, { logo_url: updated.logo_url });
    await interaction.reply({ embeds: [teamProfileEmbed(guildId, updated).setTitle(`✅ Logo atualizada • ${updated.name}`)], flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "reject_modal") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team || !isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode recusar times."));
      return true;
    }
    if (team.status !== STATUS.PENDING) {
      await interaction.reply(ephemeral("ℹ️ Esse time já foi analisado."));
      return true;
    }
    const reason = interaction.fields.getTextInputValue("reason").trim() || "Sem motivo informado.";
    const updated = teamsDb.updateTeam(guildId, team.id, { status: STATUS.CLOSED });
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Time recusado", { status: team.status }, { status: updated.status }, reason);
    const captain = await interaction.guild.members.fetch(team.captain_id).catch(() => null);
    if (captain) {
      await captain.send({
        embeds: [new EmbedBuilder().setColor(0xED4245).setTitle(`❌ Time recusado • ${team.name}`).setDescription(reason).setFooter({ text: `Time #${team.id}` })]
      }).catch(() => null);
    }
    await interaction.reply({ embeds: [teamProfileEmbed(guildId, updated, { auditNote: reason }).setTitle(`❌ TIME RECUSADO • ${updated.name}`)], flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "cfg_max_modal") {
    const settings = teamsDb.getSettings(guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode alterar o limite."));
      return true;
    }
    const max = Number(interaction.fields.getTextInputValue("max"));
    if (!Number.isInteger(max) || max < 2 || max > 100) {
      await interaction.reply(ephemeral("❌ Informe um número inteiro entre 2 e 100."));
      return true;
    }
    const updated = teamsDb.updateSettings(guildId, { default_max_members: max });
    await auditAndLog(interaction.guild, null, interaction.user.id, "Configuração modificada", { default_max_members: settings.default_max_members }, { default_max_members: updated.default_max_members });
    await interaction.reply({ embeds: [configEmbed(guildId, updated)], flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "staff_search_modal") {
    if (!isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode procurar times."));
      return true;
    }
    const query = interaction.fields.getTextInputValue("query").trim();
    const team = teamsDb.findTeam(guildId, query);
    if (!team) {
      await interaction.reply(ephemeral("❌ Nenhum time encontrado com esse nome, sigla ou ID."));
      return true;
    }
    await interaction.reply(staffTeamPayload(guildId, team));
    return true;
  }

  if (action === "staff_create_modal") {
    const settings = teamsDb.getSettings(guildId);
    if (!isTeamStaff(interaction.member, settings)) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode criar times por este painel."));
      return true;
    }
    const name = interaction.fields.getTextInputValue("name").trim();
    const tag = cleanTag(interaction.fields.getTextInputValue("tag"));
    const captainId = extractUserId(interaction.fields.getTextInputValue("captain"));
    const category = interaction.fields.getTextInputValue("category").trim();
    const maxRaw = interaction.fields.getTextInputValue("max").trim();
    const max = maxRaw ? Number(maxRaw) : settings.default_max_members;
    if (!name || !tag || !captainId || !category || !Number.isInteger(max) || max < 2 || max > 100) {
      await interaction.reply(ephemeral("❌ Revise nome, sigla, capitão, categoria e limite (2 a 100)."));
      return true;
    }
    const captain = await interaction.guild.members.fetch(captainId).catch(() => null);
    if (!captain || captain.user.bot) {
      await interaction.reply(ephemeral("❌ O capitão precisa ser um usuário humano presente no servidor."));
      return true;
    }
    if (!settings.allow_multiple_teams && teamsDb.listUserTeams(guildId, captainId).length) {
      await interaction.reply(ephemeral("❌ Esse usuário já participa de um time e múltiplos times estão desativados."));
      return true;
    }
    if (teamsDb.isBanned(guildId, captainId)) {
      await interaction.reply(ephemeral("🚫 Esse usuário está banido do sistema de times."));
      return true;
    }

    let team;
    try {
      team = teamsDb.createTeam({
        guildId,
        name,
        tag,
        category,
        captainId,
        description: "",
        color: themeColor(guildId),
        status: STATUS.ACTIVE,
        maxMembers: max,
        createdBy: interaction.user.id,
        approvedBy: interaction.user.id,
        approvedAt: Date.now()
      });
    } catch (error) {
      await interaction.reply(ephemeral(`❌ ${String(error.message || "").includes("UNIQUE") ? "Nome ou sigla já estão em uso." : error.message}`));
      return true;
    }
    team = await ensureTeamResources(interaction.guild, team);
    await auditAndLog(interaction.guild, team, interaction.user.id, "Time criado pela Staff", null, team);
    await publishRegistration(interaction.guild, team, "🛡️ Time criado pela Staff");
    await publishCatalogCard(interaction.guild, team);
    await interaction.reply(staffTeamPayload(guildId, team));
    return true;
  }

  if (action === "staff_edit_modal") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team || !isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode editar esse time."));
      return true;
    }
    const name = interaction.fields.getTextInputValue("name").trim();
    const tag = cleanTag(interaction.fields.getTextInputValue("tag"));
    const category = interaction.fields.getTextInputValue("category").trim();
    const max = Number(interaction.fields.getTextInputValue("max"));
    const description = interaction.fields.getTextInputValue("description").trim();
    const memberCount = teamsDb.countMembers(guildId, team.id);
    if (!name || !tag || !category || !Number.isInteger(max) || max < 2 || max > 100) {
      await interaction.reply(ephemeral("❌ Revise os campos. O limite deve ficar entre 2 e 100."));
      return true;
    }
    if (max < memberCount) {
      await interaction.reply(ephemeral(`❌ O time possui ${memberCount} membros. O limite não pode ficar abaixo disso.`));
      return true;
    }
    const before = { name: team.name, tag: team.tag, category: team.category, max_members: team.max_members, description: team.description };
    let updated;
    try {
      updated = teamsDb.updateTeam(guildId, team.id, { name, tag, category, max_members: max, description });
    } catch (error) {
      await interaction.reply(ephemeral(`❌ ${String(error.message || "").includes("UNIQUE") ? "Nome ou sigla já estão em uso." : error.message}`));
      return true;
    }
    await syncTeamResourceVisuals(interaction.guild, updated);
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Time editado pela Staff", before, { name: updated.name, tag: updated.tag, category: updated.category, max_members: updated.max_members, description: updated.description });
    await interaction.reply(staffTeamPayload(guildId, updated));
    return true;
  }

  if (action === "staff_visual_modal") {
    const team = teamsDb.getTeamById(guildId, parts[2]);
    if (!team || !isTeamStaff(interaction.member, teamsDb.getSettings(guildId))) {
      await interaction.reply(ephemeral("❌ Apenas a Staff pode editar o visual desse time."));
      return true;
    }
    const color = parseColor(interaction.fields.getTextInputValue("color"));
    const logo = interaction.fields.getTextInputValue("logo").trim();
    if (color == null || (logo && !safeUrl(logo))) {
      await interaction.reply(ephemeral("❌ Revise a cor HEX e a URL da logo."));
      return true;
    }
    const before = { color: team.color, logo_url: team.logo_url };
    const updated = teamsDb.updateTeam(guildId, team.id, { color, logo_url: logo || null });
    await syncTeamResourceVisuals(interaction.guild, updated);
    await auditAndLog(interaction.guild, updated, interaction.user.id, "Visual do time editado pela Staff", before, { color: updated.color, logo_url: updated.logo_url });
    await interaction.reply(staffTeamPayload(guildId, updated));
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
  teamProfileEmbed,
  statusLabel,
  ensureTeamResources,
  syncMemberAccess,
  auditAndLog,
  PUBLIC_PAGE_SIZE
};
