const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  ChannelType
} = require("discord.js");

const securityDb = require("../systems/security/database");
const securityService = require("../systems/security/service");
const securityMonitoring = require("../systems/security/monitoring");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { getGuildConfig, hexToInt } = require("../utils/guild-customization");

const PREFIX = "security";

const data = new SlashCommandBuilder()
  .setName("seguranca")
  .setDescription("Central de segurança, Anti-Nuke, Anti-Raid, Anti-Link e Anti-Spam.")
  .addSubcommand(sub => sub.setName("painel").setDescription("Abre a Central de Segurança."))
  .addSubcommand(sub => sub.setName("status").setDescription("Mostra o status atual das proteções."))
  .addSubcommand(sub => sub.setName("configurar").setDescription("Configura as proteções do servidor."))
  .addSubcommand(sub => sub
    .setName("monitoramento")
    .setDescription("Instala, repara ou consulta a Central de Monitoramento.")
    .addStringOption(option => option
      .setName("acao")
      .setDescription("Ação da Central de Monitoramento.")
      .setRequired(true)
      .addChoices(
        { name: "Instalar/Reparar", value: "reparar" },
        { name: "Ver status", value: "status" }
      )))
  .addSubcommand(sub => sub.setName("watchlist").setDescription("Mostra usuários em observação pelo Risk Score."))
  .addSubcommand(sub => sub
    .setName("lockdown")
    .setDescription("Ativa, desativa ou consulta o lockdown de emergência.")
    .addStringOption(option => option
      .setName("acao")
      .setDescription("Ação do lockdown.")
      .setRequired(true)
      .addChoices(
        { name: "Ativar", value: "ativar" },
        { name: "Desativar", value: "desativar" },
        { name: "Status", value: "status" }
      )))
  .addSubcommand(sub => sub
    .setName("whitelist")
    .setDescription("Gerencia usuários e cargos confiáveis da segurança.")
    .addStringOption(option => option
      .setName("acao").setDescription("Ação.").setRequired(true)
      .addChoices(
        { name: "Adicionar", value: "adicionar" },
        { name: "Remover", value: "remover" },
        { name: "Ver whitelist", value: "listar" }
      ))
    .addUserOption(option => option.setName("usuario").setDescription("Usuário alvo.").setRequired(false))
    .addRoleOption(option => option.setName("cargo").setDescription("Cargo alvo.").setRequired(false)))
  .addSubcommand(sub => sub
    .setName("dominio")
    .setDescription("Gerencia whitelist/blacklist de domínios.")
    .addStringOption(option => option
      .setName("acao").setDescription("Ação.").setRequired(true)
      .addChoices(
        { name: "Adicionar", value: "adicionar" },
        { name: "Remover", value: "remover" },
        { name: "Listar", value: "listar" }
      ))
    .addStringOption(option => option
      .setName("lista").setDescription("Lista do domínio.").setRequired(true)
      .addChoices(
        { name: "Permitidos", value: "allow" },
        { name: "Bloqueados", value: "block" }
      ))
    .addStringOption(option => option.setName("dominio").setDescription("Ex.: exemplo.com").setRequired(false).setMaxLength(253)))
  .addSubcommand(sub => sub
    .setName("backup")
    .setDescription("Cria, consulta ou restaura snapshots da estrutura.")
    .addStringOption(option => option
      .setName("acao").setDescription("Ação.").setRequired(true)
      .addChoices(
        { name: "Criar snapshot", value: "criar" },
        { name: "Ver último snapshot", value: "ver" },
        { name: "Restaurar snapshot", value: "restaurar" }
      ))
    .addIntegerOption(option => option.setName("id").setDescription("ID do snapshot. Deixe vazio para usar o último.").setRequired(false).setMinValue(1)))
  .addSubcommand(sub => sub.setName("incidentes").setDescription("Mostra os incidentes recentes de segurança."));

function themeColor(guildId, kind = "primary") {
  const cfg = getGuildConfig(guildId);
  const fallback = kind === "error" ? 0xED4245 : kind === "warning" ? 0xFEE75C : kind === "success" ? 0x57F287 : 0x5865F2;
  return hexToInt(cfg?.theme?.[kind] || cfg?.theme?.primary || "#5865F2", fallback);
}

function boolIcon(value) { return Number(value) ? "✅" : "❌"; }
function yesNo(value) { return Number(value) ? "Ativado" : "Desativado"; }
function modeLabel(value) {
  return ({ monitor: "👁️ Monitorar", protect: "🛡️ Proteger", lockdown: "🚨 Lockdown" })[String(value)] || "👁️ Monitorar";
}
function punishmentLabel(value) {
  return ({ monitor: "Somente alertar", remove_roles: "Remover cargos perigosos", quarantine: "Quarentena", timeout: "Timeout", kick: "Kick", ban: "Ban" })[String(value)] || "Remover cargos perigosos";
}
function truncate(value, max = 1000) {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text || "—";
}
function ephemeral(payload = {}) { return { ...payload, flags: MessageFlags.Ephemeral }; }
function unix(ms, style = "R") { return `<t:${Math.floor((Number(ms) || Date.now()) / 1000)}:${style}>`; }

function canManageSecurity(member) {
  if (!member?.guild) return false;
  if (canManage(member) || hasNexoraPermission(member, "security.manage")) return true;
  const settings = securityDb.getSettings(member.guild.id);
  return Boolean(settings.security_role_id && member.roles?.cache?.has(String(settings.security_role_id)));
}

async function requireStaff(interaction) {
  if (canManageSecurity(interaction.member)) return true;
  await interaction.reply(ephemeral({ content: "❌ Você não possui permissão para gerenciar a segurança deste servidor." })).catch(() => null);
  return false;
}

function statusEmbed(guildId) {
  const status = securityService.statusForGuild(guildId);
  const s = status.settings;
  const lockdown = securityDb.getLockdownState(guildId)?.active;
  const last = status.lastIncident;
  const lastText = last
    ? `${last.user_id ? `<@${last.user_id}> • ` : ""}${truncate(last.action || last.type, 140)} • ${unix(last.created_at)}`
    : "Nenhum incidente registrado.";

  return new EmbedBuilder()
    .setColor(lockdown ? themeColor(guildId, "error") : themeColor(guildId, "primary"))
    .setTitle("🛡️・PROTEÇÃO DO SERVIDOR")
    .setDescription(Number(s.enabled) ? "A Central de Segurança está **ativa**." : "⚠️ A Central de Segurança está **desativada**.")
    .addFields(
      { name: "Proteções", value: [
        `${boolIcon(s.anti_nuke)} Anti-Nuke`, `${boolIcon(s.anti_raid)} Anti-Raid`, `${boolIcon(s.anti_link)} Anti-Link`,
        `${boolIcon(s.anti_spam)} Anti-Spam`, `${boolIcon(s.bot_protection)} Proteção de Bots`
      ].join("\n"), inline: true },
      { name: "Modo", value: `${modeLabel(s.mode)}\nLockdown: **${lockdown ? "ATIVO" : "Desativado"}**`, inline: true },
      { name: "Hoje", value: `🛑 Bloqueios: **${status.blockedToday}**\n🔗 Links: **${status.linksToday}**\n🌊 Raids: **${status.raidsToday}**`, inline: true },
      { name: "Último incidente", value: lastText, inline: false }
    )
    .setFooter({ text: "Nexora Security • Audit Logs + proteção em tempo real" })
    .setTimestamp();
}

function panelPayload(guildId, staff = false) {
  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:open:status`).setLabel("Status").setEmoji("📊").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`${PREFIX}:open:incidents`).setLabel("Incidentes").setEmoji("📋").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`${PREFIX}:open:lockdown`).setLabel("Lockdown").setEmoji("🚨").setStyle(ButtonStyle.Danger)
    )
  ];
  if (staff) rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:master_toggle`).setLabel(Number(securityDb.getSettings(guildId).enabled) ? "Desativar" : "Ativar").setEmoji(Number(securityDb.getSettings(guildId).enabled) ? "🔴" : "🟢").setStyle(Number(securityDb.getSettings(guildId).enabled) ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}:monitoring:repair`).setLabel("Monitoramento").setEmoji("🧰").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:open:watchlist`).setLabel("Watchlist").setEmoji("👁️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:open:config`).setLabel("Configurar").setEmoji("⚙️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:open:backup`).setLabel("Backups").setEmoji("♻️").setStyle(ButtonStyle.Secondary)
  ));
  return ephemeral({ embeds: [statusEmbed(guildId)], components: rows });
}

function configEmbed(guildId) {
  const s = securityDb.getSettings(guildId);
  return new EmbedBuilder()
    .setColor(themeColor(guildId, "primary"))
    .setTitle("⚙️・CONFIGURAÇÃO DE SEGURANÇA")
    .setDescription("Use os menus e botões abaixo. Toda alteração é validada novamente no backend e registrada nos logs.")
    .addFields(
      { name: "🛡️ Proteções", value: [
        `${boolIcon(s.enabled)} Central`, `${boolIcon(s.anti_nuke)} Anti-Nuke`, `${boolIcon(s.anti_raid)} Anti-Raid`,
        `${boolIcon(s.anti_link)} Anti-Link`, `${boolIcon(s.anti_spam)} Anti-Spam`, `${boolIcon(s.bot_protection)} Bots`
      ].join(" • "), inline: false },
      { name: "🚨 Resposta", value: `Modo: **${modeLabel(s.mode)}**\nPunição: **${punishmentLabel(s.default_punishment)}**`, inline: true },
      { name: "📍 Logs / Cargos", value: `Logs: ${s.log_channel_id ? `<#${s.log_channel_id}>` : "não definido"}\nSegurança: ${s.security_role_id ? `<@&${s.security_role_id}>` : "padrão Staff/Admin"}\nQuarentena: ${s.quarantine_role_id ? `<@&${s.quarantine_role_id}>` : "não definido"}`, inline: true },
      { name: "⏱️ Anti-Nuke", value: `Janela: **${s.nuke_window_seconds}s**\nCanais: excluir ${s.channel_delete_limit} / criar ${s.channel_create_limit}\nCargos: excluir ${s.role_delete_limit} / criar ${s.role_create_limit}\nBan/Kick: ${s.ban_limit}/${s.kick_limit}`, inline: true },
      { name: "🌊 Raid / 💬 Spam", value: `Raid: ${s.raid_join_limit} entradas/${s.raid_window_seconds}s\nConta recente: < ${s.min_account_age_hours}h\nSpam: ${s.spam_message_limit} msgs/${s.spam_window_seconds}s`, inline: true },
      { name: "🔗 Links", value: `Convites Discord: **${Number(s.allow_discord_invites) ? "permitidos" : "bloqueados"}**\nReincidência: ${s.link_repeat_limit} → timeout ${s.link_timeout_minutes}min`, inline: true }
    )
    .setFooter({ text: "Alterações são salvas por servidor (guild_id)." });
}

function configPayload(guildId) {
  const s = securityDb.getSettings(guildId);
  const toggles = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:config:toggle`)
    .setPlaceholder("Ativar/desativar uma proteção")
    .addOptions(
      { label: `${yesNo(s.enabled)} • Central de Segurança`, value: "enabled", emoji: "🛡️" },
      { label: `${yesNo(s.anti_nuke)} • Anti-Nuke`, value: "anti_nuke", emoji: "💥" },
      { label: `${yesNo(s.anti_raid)} • Anti-Raid`, value: "anti_raid", emoji: "🌊" },
      { label: `${yesNo(s.anti_link)} • Anti-Link`, value: "anti_link", emoji: "🔗" },
      { label: `${yesNo(s.anti_spam)} • Anti-Spam`, value: "anti_spam", emoji: "💬" },
      { label: `${yesNo(s.bot_protection)} • Proteção de Bots`, value: "bot_protection", emoji: "🤖" }
    );

  const extras = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:config:extra_toggle`)
    .setPlaceholder("Opções adicionais")
    .addOptions(
      { label: `${yesNo(s.block_unauthorized_bots)} • Bloquear bots não autorizados`, value: "block_unauthorized_bots", emoji: "🤖" },
      { label: `${yesNo(s.punish_new_accounts_on_raid)} • Punir conta nova durante raid`, value: "punish_new_accounts_on_raid", emoji: "🌊" },
      { label: `${yesNo(s.allow_discord_invites)} • Permitir convites Discord`, value: "allow_discord_invites", emoji: "🔗" },
      { label: `${yesNo(s.block_everyone_mentions)} • Bloquear @everyone/@here`, value: "block_everyone_mentions", emoji: "📢" },
      { label: `${yesNo(s.delete_suspicious_links)} • Excluir links suspeitos`, value: "delete_suspicious_links", emoji: "🗑️" },
      { label: `${yesNo(s.warn_suspicious_links)} • Avisar sobre link suspeito`, value: "warn_suspicious_links", emoji: "⚠️" },
      { label: `${yesNo(s.auto_warning_links)} • Advertência automática por link`, value: "auto_warning_links", emoji: "📋" }
    );

  return ephemeral({
    embeds: [configEmbed(guildId)],
    components: [
      new ActionRowBuilder().addComponents(toggles),
      new ActionRowBuilder().addComponents(extras),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:config:response`).setLabel("Modo / Punição").setEmoji("🚨").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`${PREFIX}:config:nuke1`).setLabel("Limites 1").setEmoji("🛡️").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:config:nuke2`).setLabel("Limites 2").setEmoji("⚙️").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:config:raidspam`).setLabel("Raid / Spam").setEmoji("🌊").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:config:link`).setLabel("Links").setEmoji("🔗").setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:master_toggle`).setLabel(Number(s.enabled) ? "Desativar Segurança" : "Ativar Segurança").setEmoji(Number(s.enabled) ? "🔴" : "🟢").setStyle(Number(s.enabled) ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${PREFIX}:monitoring:repair`).setLabel("Instalar/Reparar").setEmoji("🧰").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:open:watchlist`).setLabel("Watchlist").setEmoji("👁️").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:config:targets`).setLabel("Canal e Cargos").setEmoji("📍").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}:open:status`).setLabel("Atualizar").setEmoji("🔄").setStyle(ButtonStyle.Secondary)
      )
    ]
  });
}

function numberInput(id, label, value, placeholder = null) {
  const input = new TextInputBuilder().setCustomId(id).setLabel(label.slice(0, 45)).setStyle(TextInputStyle.Short).setRequired(true).setValue(String(value));
  if (placeholder) input.setPlaceholder(placeholder.slice(0, 100));
  return new ActionRowBuilder().addComponents(input);
}

function modal(id, title, rows) {
  return new ModalBuilder().setCustomId(id).setTitle(title.slice(0, 45)).addComponents(...rows);
}

function parseIntField(interaction, id, min, max) {
  const raw = interaction.fields.getTextInputValue(id).trim();
  if (!/^\d+$/.test(raw)) throw new Error(`O campo ${id} precisa ser um número inteiro.`);
  const value = Number(raw);
  if (value < min || value > max) throw new Error(`O campo ${id} precisa estar entre ${min} e ${max}.`);
  return value;
}

async function auditConfig(interaction, action, before, after) {
  securityDb.addIncident({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    type: "config",
    severity: "info",
    action,
    response: "Configuração atualizada",
    details: { before, after }
  });
  await securityService.sendSecurityLog(interaction.guild, {
    userId: interaction.user.id,
    severity: "info",
    title: "⚙️・SEGURANÇA CONFIGURADA",
    action,
    response: "Alteração salva",
    details: `Antes: ${truncate(JSON.stringify(before), 400)}\nDepois: ${truncate(JSON.stringify(after), 400)}`
  });
}

function responseMenus(settings) {
  const mode = new StringSelectMenuBuilder().setCustomId(`${PREFIX}:config:mode`).setPlaceholder("Escolha o modo de resposta").addOptions(
    { label: "Monitorar", description: "Somente registra e alerta.", value: "monitor", emoji: "👁️", default: settings.mode === "monitor" },
    { label: "Proteger", description: "Aplica a resposta automática configurada.", value: "protect", emoji: "🛡️", default: settings.mode === "protect" },
    { label: "Lockdown", description: "Protege e ativa lockdown em ameaça grave.", value: "lockdown", emoji: "🚨", default: settings.mode === "lockdown" }
  );
  const punishment = new StringSelectMenuBuilder().setCustomId(`${PREFIX}:config:punishment`).setPlaceholder("Escolha a resposta automática").addOptions(
    { label: "Somente alertar", value: "monitor", emoji: "👁️", default: settings.default_punishment === "monitor" },
    { label: "Remover cargos administrativos", value: "remove_roles", emoji: "🛡️", default: settings.default_punishment === "remove_roles" },
    { label: "Aplicar quarentena", value: "quarantine", emoji: "🔒", default: settings.default_punishment === "quarantine" },
    { label: "Timeout de 1 hora", value: "timeout", emoji: "⏱️", default: settings.default_punishment === "timeout" },
    { label: "Kick", value: "kick", emoji: "👢", default: settings.default_punishment === "kick" },
    { label: "Ban", value: "ban", emoji: "🔨", default: settings.default_punishment === "ban" }
  );
  return ephemeral({
    content: "🚨 **Resposta automática**\nEscolha o modo e a ação usada quando um ataque for confirmado pelos Audit Logs.",
    components: [new ActionRowBuilder().addComponents(mode), new ActionRowBuilder().addComponents(punishment)]
  });
}

function targetsPayload(settings) {
  return ephemeral({
    content: "📍 **Canal e cargos da Segurança**\nSelecione os recursos. Cada menu salva imediatamente.",
    components: [
      new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}:config:log_channel`).setPlaceholder("Canal de logs de segurança").setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1)),
      new ActionRowBuilder().addComponents(new RoleSelectMenuBuilder().setCustomId(`${PREFIX}:config:security_role`).setPlaceholder("Cargo responsável pela segurança").setMinValues(1).setMaxValues(1)),
      new ActionRowBuilder().addComponents(new RoleSelectMenuBuilder().setCustomId(`${PREFIX}:config:quarantine_role`).setPlaceholder("Cargo de quarentena").setMinValues(1).setMaxValues(1))
    ]
  });
}

function incidentsEmbed(guildId) {
  const rows = securityDb.listIncidents(guildId, 10);
  const body = rows.length ? rows.map(row => {
    const actor = row.user_id ? `<@${row.user_id}>` : "Sistema";
    return `**#${row.id} • ${truncate(row.action || row.type, 80)}**\n${actor} • ${unix(row.created_at)}${row.blocked ? " • 🛑 bloqueado" : ""}`;
  }).join("\n\n") : "Nenhum incidente registrado.";
  return new EmbedBuilder().setColor(themeColor(guildId, "primary")).setTitle("📋・INCIDENTES RECENTES").setDescription(truncate(body, 4000)).setTimestamp();
}


function monitoringEmbed(guildId) {
  const status = securityMonitoring.getMonitoringStatus(guildId);
  const cfg = status.config || {};
  const m = status.metrics || {};
  const category = cfg.category_id ? `<#${cfg.category_id}>` : "não criada";
  const channelLines = Object.entries(securityMonitoring.CHANNELS).map(([key, def]) => {
    const id = cfg[def.db];
    return `${id ? "✅" : "❌"} ${def.name}${id ? ` • <#${id}>` : ""}`;
  });
  return new EmbedBuilder()
    .setColor(themeColor(guildId, status.configuredChannels === status.totalChannels ? "success" : "warning"))
    .setTitle("🛡️・CENTRAL DE MONITORAMENTO")
    .setDescription(`Categoria: ${category}\n\n${channelLines.join("\n")}`)
    .addFields(
      { name: "📊 Métricas", value: `🚫 Bans: **${m.bans || 0}**\n⚠️ Ações estranhas: **${m.suspicious || 0}**\n🗑️ Mensagens apagadas: **${m.deleted_messages || 0}**`, inline: true },
      { name: "💣 Anti-Nuke", value: `Tentativas: **${m.nuke_attempts || 0}**\nBloqueadas: **${m.nuke_blocked || 0}**`, inline: true },
      { name: "👁️ Watchlist", value: `Monitorados: **${status.watchCount || 0}**\nAlertas: **${m.watch_alerts || 0}**`, inline: true }
    )
    .setFooter({ text: "Nexora Security • estrutura privada e persistente" })
    .setTimestamp();
}

function watchlistEmbed(guildId) {
  const rows = securityDb.listWatchlist(guildId, 20, 25);
  const body = rows.length
    ? rows.map((row, index) => {
      const score = Math.max(0, Number(row.score) || 0);
      return `**${index + 1}. <@${row.user_id}> — ${score}/100** • ${securityMonitoring.riskLabel(score)}\n${truncate(row.last_reason || "Atividade suspeita", 180)}${row.last_event_at ? ` • ${unix(row.last_event_at)}` : ""}`;
    }).join("\n\n")
    : "✅ Ninguém está com Risk Score de observação no momento.";
  return new EmbedBuilder()
    .setColor(themeColor(guildId, rows.some(row => Number(row.score) >= 75) ? "error" : rows.length ? "warning" : "success"))
    .setTitle("👁️・FIQUE DE OLHO")
    .setDescription(truncate(body, 4000))
    .setFooter({ text: "Risk Score cai automaticamente 1 ponto a cada 10 minutos sem novo evento." })
    .setTimestamp();
}

async function applySecurityState(guild, enabled) {
  const next = securityDb.updateSettings(guild.id, { enabled: enabled ? 1 : 0 });
  if (enabled) {
    const infrastructure = await securityMonitoring.ensureMonitoringInfrastructure(guild, { repair: true, force: true });
    return { settings: next, enabled: true, infrastructure };
  }
  const removal = await securityMonitoring.removeMonitoringInfrastructure(guild);
  return { settings: next, enabled: false, removal };
}

function securityStateSummary(result) {
  if (result.enabled) {
    const infra = result.infrastructure || {};
    if (infra.ok) return "✅ Segurança ativada e Central de Monitoramento pronta.";
    if (infra.error === "missing_manage_channels") return "⚠️ Segurança ativada, mas o bot precisa de **Gerenciar Canais** para criar a Central de Monitoramento.";
    return `⚠️ Segurança ativada, mas a Central de Monitoramento precisa de atenção${infra.error ? `: \`${infra.error}\`` : "."}`;
  }
  const removal = result.removal || {};
  if (removal.ok) return `🔴 Segurança desativada. Foram removidos **${removal.deletedChannels || 0}** canal(is) de monitoramento${removal.categoryDeleted ? " e a categoria" : ""}.`;
  return `⚠️ Segurança desativada, mas **${removal.failures?.length || 0}** recurso(s) não puderam ser removidos por permissão/hierarquia.`;
}

async function handleMonitoringSlash(interaction) {
  if (!(await requireStaff(interaction))) return;
  const action = interaction.options.getString("acao", true);
  if (action === "status") {
    return interaction.reply(ephemeral({ embeds: [monitoringEmbed(interaction.guildId)] }));
  }
  const settings = securityDb.getSettings(interaction.guildId);
  if (!Number(settings.enabled)) {
    return interaction.reply(ephemeral({ content: "⚠️ A Segurança está desativada. Ative primeiro em **/seguranca configurar** ou **/central → Segurança**." }));
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await securityMonitoring.ensureMonitoringInfrastructure(interaction.guild, { repair: true, force: true });
  const text = result.ok
    ? "✅ Central de Monitoramento instalada/reparada sem duplicar canais."
    : result.error === "missing_manage_channels"
      ? "❌ O bot precisa da permissão **Gerenciar Canais** para instalar/reparar a Central de Monitoramento."
      : `⚠️ O reparo terminou com atenção: \`${result.error || "estrutura incompleta"}\`.`;
  return interaction.editReply({ content: text, embeds: [monitoringEmbed(interaction.guildId)] });
}

async function handleWhitelist(interaction) {
  if (!(await requireStaff(interaction))) return;
  const action = interaction.options.getString("acao", true);
  const user = interaction.options.getUser("usuario");
  const role = interaction.options.getRole("cargo");
  if (action === "listar") {
    const rows = securityDb.listWhitelist(interaction.guildId);
    const users = rows.filter(row => row.target_type === "user").map(row => `<@${row.target_id}>`).join("\n") || "—";
    const roles = rows.filter(row => row.target_type === "role").map(row => `<@&${row.target_id}>`).join("\n") || "—";
    return interaction.reply(ephemeral({ embeds: [new EmbedBuilder().setColor(themeColor(interaction.guildId)).setTitle("👑・WHITELIST DE SEGURANÇA").addFields({ name: "Usuários", value: truncate(users, 1024), inline: true }, { name: "Cargos", value: truncate(roles, 1024), inline: true })] }));
  }
  if (!user && !role) return interaction.reply(ephemeral({ content: "❌ Informe um **usuário** ou **cargo**." }));
  if (user?.id === interaction.guild.ownerId && action === "remover") return interaction.reply(ephemeral({ content: "ℹ️ O dono do servidor é sempre protegido e não precisa estar na whitelist." }));
  const before = securityDb.listWhitelist(interaction.guildId).length;
  if (user) action === "adicionar" ? securityDb.addWhitelist(interaction.guildId, "user", user.id, interaction.user.id) : securityDb.removeWhitelist(interaction.guildId, "user", user.id);
  if (role) action === "adicionar" ? securityDb.addWhitelist(interaction.guildId, "role", role.id, interaction.user.id) : securityDb.removeWhitelist(interaction.guildId, "role", role.id);
  const after = securityDb.listWhitelist(interaction.guildId).length;
  await auditConfig(interaction, `Whitelist: ${action}`, { total: before }, { total: after, userId: user?.id || null, roleId: role?.id || null });
  return interaction.reply(ephemeral({ content: `✅ Whitelist atualizada com sucesso.` }));
}

async function handleDomain(interaction) {
  if (!(await requireStaff(interaction))) return;
  const action = interaction.options.getString("acao", true);
  const list = interaction.options.getString("lista", true);
  const domain = interaction.options.getString("dominio");
  if (action === "listar") {
    const rows = securityDb.listDomains(interaction.guildId, list);
    const body = rows.length ? rows.map(row => `• \`${row.domain}\``).join("\n") : "Nenhum domínio cadastrado.";
    return interaction.reply(ephemeral({ embeds: [new EmbedBuilder().setColor(themeColor(interaction.guildId)).setTitle(list === "allow" ? "✅・DOMÍNIOS PERMITIDOS" : "⛔・DOMÍNIOS BLOQUEADOS").setDescription(truncate(body, 4000))] }));
  }
  if (!domain) return interaction.reply(ephemeral({ content: "❌ Informe o domínio que deseja alterar." }));
  let normalized;
  try {
    normalized = action === "adicionar" ? securityDb.addDomain(interaction.guildId, domain, list, interaction.user.id) : securityDb.normalizeDomain(domain);
    if (action === "remover") securityDb.removeDomain(interaction.guildId, normalized, list);
  } catch (error) {
    return interaction.reply(ephemeral({ content: `❌ ${error.message}` }));
  }
  await auditConfig(interaction, `Domínio ${action}`, {}, { domain: normalized, list });
  return interaction.reply(ephemeral({ content: `✅ \`${normalized}\` ${action === "adicionar" ? "adicionado" : "removido"} da ${list === "allow" ? "whitelist" : "blacklist"}.` }));
}

async function handleBackup(interaction) {
  if (!(await requireStaff(interaction))) return;
  const action = interaction.options.getString("acao", true);
  const backupId = interaction.options.getInteger("id");
  if (action === "criar") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const snapshot = securityService.createSnapshot(interaction.guild);
    const id = securityDb.createBackup(interaction.guildId, interaction.user.id, snapshot);
    securityDb.addIncident({ guildId: interaction.guildId, userId: interaction.user.id, type: "backup", action: "Snapshot criado", details: { backupId: id, roles: snapshot.roles.length, channels: snapshot.channels.length } });
    return interaction.editReply({ content: `✅ Snapshot **#${id}** criado com **${snapshot.roles.length} cargos** e **${snapshot.channels.length} canais/categorias**.` });
  }
  const row = securityDb.getBackup(interaction.guildId, backupId || null);
  if (!row) return interaction.reply(ephemeral({ content: "❌ Nenhum snapshot encontrado." }));
  const snapshot = JSON.parse(row.snapshot_json);
  if (action === "ver") {
    return interaction.reply(ephemeral({ embeds: [new EmbedBuilder().setColor(themeColor(interaction.guildId)).setTitle(`♻️・SNAPSHOT #${row.id}`).addFields(
      { name: "Criado", value: unix(row.created_at, "f"), inline: true },
      { name: "Por", value: row.created_by ? `<@${row.created_by}>` : "Sistema", inline: true },
      { name: "Conteúdo", value: `**${snapshot.roles?.length || 0}** cargos\n**${snapshot.channels?.length || 0}** canais/categorias`, inline: true },
      { name: "Importante", value: "A restauração é **best effort**. O Discord não permite recuperar IDs antigos de objetos que já foram excluídos.", inline: false }
    )] }));
  }
  return interaction.reply(ephemeral({
    embeds: [new EmbedBuilder().setColor(themeColor(interaction.guildId, "warning")).setTitle(`⚠️・RESTAURAR SNAPSHOT #${row.id}?`).setDescription("Isso tentará recriar/ajustar cargos, canais, categorias e permissões salvas. A restauração não é perfeita e pode criar novos IDs.")],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:backup:restore:${row.id}`).setLabel("Confirmar restauração").setEmoji("♻️").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`${PREFIX}:backup:cancel`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
    )]
  }));
}

async function execute(interaction) {
  if (!interaction.guild) return interaction.reply(ephemeral({ content: "❌ Use este comando dentro de um servidor." }));
  const sub = interaction.options.getSubcommand();
  if (sub === "painel") return interaction.reply(panelPayload(interaction.guildId, canManageSecurity(interaction.member)));
  if (sub === "status") return interaction.reply(ephemeral({ embeds: [statusEmbed(interaction.guildId)] }));
  if (sub === "incidentes") {
    if (!(await requireStaff(interaction))) return;
    return interaction.reply(ephemeral({ embeds: [incidentsEmbed(interaction.guildId)] }));
  }
  if (sub === "configurar") {
    if (!(await requireStaff(interaction))) return;
    return interaction.reply(configPayload(interaction.guildId));
  }
  if (sub === "monitoramento") return handleMonitoringSlash(interaction);
  if (sub === "watchlist") {
    if (!(await requireStaff(interaction))) return;
    return interaction.reply(ephemeral({ embeds: [watchlistEmbed(interaction.guildId)] }));
  }
  if (sub === "whitelist") return handleWhitelist(interaction);
  if (sub === "dominio") return handleDomain(interaction);
  if (sub === "backup") return handleBackup(interaction);
  if (sub === "lockdown") {
    if (!(await requireStaff(interaction))) return;
    const action = interaction.options.getString("acao", true);
    const state = securityDb.getLockdownState(interaction.guildId);
    if (action === "status") return interaction.reply(ephemeral({ content: `🚨 Lockdown: **${state?.active ? "ATIVO" : "desativado"}**${state?.started_at ? ` • iniciado ${unix(state.started_at)}` : ""}` }));
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = action === "ativar"
      ? await securityService.activateLockdown(interaction.guild, interaction.user.id, "Lockdown manual ativado pela Staff")
      : await securityService.deactivateLockdown(interaction.guild, interaction.user.id, "Lockdown manual encerrado pela Staff");
    return interaction.editReply({ content: result.already ? `ℹ️ O lockdown já estava ${action === "ativar" ? "ativo" : "desativado"}.` : `✅ Lockdown ${action === "ativar" ? "ativado" : "desativado"}. **${result.changed || 0}** canal(is) processado(s).` });
  }
}

async function handleButton(interaction) {
  if (!String(interaction.customId || "").startsWith(`${PREFIX}:`)) return false;
  const id = String(interaction.customId);
  if (id === `${PREFIX}:master_toggle`) {
    if (!(await requireStaff(interaction))) return true;
    const before = securityDb.getSettings(interaction.guildId);
    await interaction.deferUpdate();
    const result = await applySecurityState(interaction.guild, !Number(before.enabled));
    await auditConfig(interaction, result.enabled ? "Segurança ativada" : "Segurança desativada", { enabled: before.enabled }, { enabled: result.settings.enabled });
    return interaction.editReply({
      content: securityStateSummary(result),
      ...configPayload(interaction.guildId),
      flags: undefined
    });
  }
  if (id === `${PREFIX}:monitoring:repair`) {
    if (!(await requireStaff(interaction))) return true;
    if (!Number(securityDb.getSettings(interaction.guildId).enabled)) {
      return interaction.reply(ephemeral({ content: "⚠️ A Segurança está desativada. Ative antes de instalar/reparar os canais." }));
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await securityMonitoring.ensureMonitoringInfrastructure(interaction.guild, { repair: true, force: true });
    const content = result.ok
      ? "✅ Central de Monitoramento instalada/reparada sem duplicar canais."
      : result.error === "missing_manage_channels"
        ? "❌ Falta a permissão **Gerenciar Canais** para concluir o reparo."
        : `⚠️ A estrutura ficou incompleta: \`${result.error || "erro desconhecido"}\`.`;
    return interaction.editReply({ content, embeds: [monitoringEmbed(interaction.guildId)] });
  }
  if (id === `${PREFIX}:monitoring:status`) {
    if (!(await requireStaff(interaction))) return true;
    return interaction.reply(ephemeral({ embeds: [monitoringEmbed(interaction.guildId)] }));
  }
  if (id === `${PREFIX}:open:watchlist`) {
    if (!(await requireStaff(interaction))) return true;
    return interaction.reply(ephemeral({ embeds: [watchlistEmbed(interaction.guildId)] }));
  }
  if (id === `${PREFIX}:open:status`) return interaction.reply(ephemeral({ embeds: [statusEmbed(interaction.guildId)] }));
  if (id === `${PREFIX}:open:incidents`) {
    if (!(await requireStaff(interaction))) return true;
    return interaction.reply(ephemeral({ embeds: [incidentsEmbed(interaction.guildId)] }));
  }
  if (id === `${PREFIX}:open:config`) {
    if (!(await requireStaff(interaction))) return true;
    return interaction.reply(configPayload(interaction.guildId));
  }
  if (id === `${PREFIX}:open:lockdown`) {
    if (!(await requireStaff(interaction))) return true;
    const active = Boolean(securityDb.getLockdownState(interaction.guildId)?.active);
    return interaction.reply(ephemeral({
      content: `🚨 Lockdown atual: **${active ? "ATIVO" : "desativado"}**`,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:lockdown:on`).setLabel("Ativar").setEmoji("🚨").setStyle(ButtonStyle.Danger).setDisabled(active),
        new ButtonBuilder().setCustomId(`${PREFIX}:lockdown:off`).setLabel("Desativar").setEmoji("✅").setStyle(ButtonStyle.Success).setDisabled(!active)
      )]
    }));
  }
  if (id === `${PREFIX}:open:backup`) {
    if (!(await requireStaff(interaction))) return true;
    const rows = securityDb.listBackups(interaction.guildId, 8);
    const text = rows.length ? rows.map(row => `**#${row.id}** • ${unix(row.created_at, "f")} • ${row.created_by ? `<@${row.created_by}>` : "Sistema"}`).join("\n") : "Nenhum snapshot criado.";
    return interaction.reply(ephemeral({ embeds: [new EmbedBuilder().setColor(themeColor(interaction.guildId)).setTitle("♻️・BACKUPS DE SEGURANÇA").setDescription(truncate(text, 4000))] }));
  }
  if (id === `${PREFIX}:lockdown:on` || id === `${PREFIX}:lockdown:off`) {
    if (!(await requireStaff(interaction))) return true;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = id.endsWith(":on")
      ? await securityService.activateLockdown(interaction.guild, interaction.user.id, "Lockdown manual ativado pela Staff")
      : await securityService.deactivateLockdown(interaction.guild, interaction.user.id, "Lockdown manual encerrado pela Staff");
    return interaction.editReply({ content: `✅ Ação concluída. **${result.changed || 0}** canal(is) processado(s).` });
  }
  if (id === `${PREFIX}:config:response`) {
    if (!(await requireStaff(interaction))) return true;
    return interaction.reply(responseMenus(securityDb.getSettings(interaction.guildId)));
  }
  if (id === `${PREFIX}:config:targets`) {
    if (!(await requireStaff(interaction))) return true;
    return interaction.reply(targetsPayload(securityDb.getSettings(interaction.guildId)));
  }
  if (id === `${PREFIX}:config:nuke1`) {
    if (!(await requireStaff(interaction))) return true;
    const s = securityDb.getSettings(interaction.guildId);
    return interaction.showModal(modal(`${PREFIX}:modal:nuke1`, "Anti-Nuke • Limites 1/2", [
      numberInput("window", "Janela de detecção (segundos)", s.nuke_window_seconds),
      numberInput("channel_delete", "Exclusões de canal no limite", s.channel_delete_limit),
      numberInput("channel_create", "Criações de canal no limite", s.channel_create_limit),
      numberInput("role_delete", "Exclusões de cargo no limite", s.role_delete_limit),
      numberInput("role_create", "Criações de cargo no limite", s.role_create_limit)
    ]));
  }
  if (id === `${PREFIX}:config:nuke2`) {
    if (!(await requireStaff(interaction))) return true;
    const s = securityDb.getSettings(interaction.guildId);
    return interaction.showModal(modal(`${PREFIX}:modal:nuke2`, "Anti-Nuke • Limites 2/2", [
      numberInput("ban", "Banimentos no limite", s.ban_limit),
      numberInput("kick", "Expulsões no limite", s.kick_limit),
      numberInput("webhook", "Alterações de webhook no limite", s.webhook_limit),
      numberInput("role_update", "Alterações perigosas de cargo", s.role_update_limit),
      numberInput("guild_update", "Alterações do servidor", s.guild_update_limit)
    ]));
  }
  if (id === `${PREFIX}:config:raidspam`) {
    if (!(await requireStaff(interaction))) return true;
    const s = securityDb.getSettings(interaction.guildId);
    return interaction.showModal(modal(`${PREFIX}:modal:raidspam`, "Anti-Raid / Anti-Spam", [
      numberInput("raid_join", "Entradas para considerar raid", s.raid_join_limit),
      numberInput("raid_window", "Janela do raid (segundos)", s.raid_window_seconds),
      numberInput("account_age", "Conta recente abaixo de X horas", s.min_account_age_hours),
      numberInput("spam_messages", "Mensagens para considerar spam", s.spam_message_limit),
      numberInput("spam_window", "Janela do spam (segundos)", s.spam_window_seconds)
    ]));
  }
  if (id === `${PREFIX}:config:link`) {
    if (!(await requireStaff(interaction))) return true;
    const s = securityDb.getSettings(interaction.guildId);
    return interaction.showModal(modal(`${PREFIX}:modal:link`, "Anti-Link / Anti-Spam", [
      numberInput("link_repeat", "Links suspeitos antes do timeout", s.link_repeat_limit),
      numberInput("link_timeout", "Timeout por links (minutos)", s.link_timeout_minutes),
      numberInput("spam_repeat", "Mensagens repetidas no limite", s.spam_repeat_limit),
      numberInput("spam_mentions", "Menções no limite", s.spam_mention_limit),
      numberInput("spam_timeout", "Timeout por spam (minutos)", s.spam_timeout_minutes)
    ]));
  }
  if (id.startsWith(`${PREFIX}:backup:restore:`)) {
    if (!(await requireStaff(interaction))) return true;
    const backupId = Number(id.split(":").pop());
    const row = securityDb.getBackup(interaction.guildId, backupId);
    if (!row) return interaction.reply(ephemeral({ content: "❌ Snapshot não encontrado." }));
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await securityService.restoreSnapshot(interaction.guild, JSON.parse(row.snapshot_json));
    securityDb.addIncident({ guildId: interaction.guildId, userId: interaction.user.id, type: "backup", severity: result.errors.length ? "medium" : "info", action: `Snapshot #${backupId} restaurado`, response: `${result.rolesUpdated + result.rolesCreated} cargos; ${result.channelsUpdated + result.channelsCreated} canais`, details: result, blocked: false });
    return interaction.editReply({ content: `✅ Restauração **best effort** concluída.\nCargos: **${result.rolesUpdated} atualizados / ${result.rolesCreated} criados**\nCanais: **${result.channelsUpdated} atualizados / ${result.channelsCreated} criados**\nFalhas: **${result.errors.length}**${result.errors.length ? `\n> ${truncate(result.errors.slice(0, 3).join(" | "), 800)}` : ""}` });
  }
  if (id === `${PREFIX}:backup:cancel`) return interaction.update({ content: "✅ Restauração cancelada.", embeds: [], components: [] });
  return false;
}

async function handleSelectMenu(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:config:`)) return false;
  if (!(await requireStaff(interaction))) return true;
  const before = securityDb.getSettings(interaction.guildId);

  if (id === `${PREFIX}:config:toggle` || id === `${PREFIX}:config:extra_toggle`) {
    const field = interaction.values?.[0];
    const allowed = new Set(["enabled", "anti_nuke", "anti_raid", "anti_link", "anti_spam", "bot_protection", "block_unauthorized_bots", "punish_new_accounts_on_raid", "allow_discord_invites", "block_everyone_mentions", "delete_suspicious_links", "warn_suspicious_links", "auto_warning_links"]);
    if (!allowed.has(field)) return interaction.reply(ephemeral({ content: "❌ Opção inválida." }));
    if (field === "enabled") {
      await interaction.deferUpdate();
      const result = await applySecurityState(interaction.guild, !Number(before.enabled));
      await auditConfig(interaction, result.enabled ? "Segurança ativada" : "Segurança desativada", { enabled: before.enabled }, { enabled: result.settings.enabled });
      return interaction.editReply({ content: securityStateSummary(result), ...configPayload(interaction.guildId), flags: undefined });
    }
    const after = securityDb.updateSettings(interaction.guildId, { [field]: !Number(before[field]) });
    await auditConfig(interaction, `Alternar ${field}`, { [field]: before[field] }, { [field]: after[field] });
    return interaction.update({ ...configPayload(interaction.guildId), flags: undefined });
  }
  if (id === `${PREFIX}:config:mode`) {
    const value = interaction.values?.[0];
    if (!["monitor", "protect", "lockdown"].includes(value)) return interaction.reply(ephemeral({ content: "❌ Modo inválido." }));
    securityDb.updateSettings(interaction.guildId, { mode: value });
    await auditConfig(interaction, "Modo de segurança", { mode: before.mode }, { mode: value });
    return interaction.update({ ...responseMenus(securityDb.getSettings(interaction.guildId)), flags: undefined });
  }
  if (id === `${PREFIX}:config:punishment`) {
    const value = interaction.values?.[0];
    if (!["monitor", "remove_roles", "quarantine", "timeout", "kick", "ban"].includes(value)) return interaction.reply(ephemeral({ content: "❌ Ação inválida." }));
    securityDb.updateSettings(interaction.guildId, { default_punishment: value });
    await auditConfig(interaction, "Resposta automática", { default_punishment: before.default_punishment }, { default_punishment: value });
    return interaction.update({ ...responseMenus(securityDb.getSettings(interaction.guildId)), flags: undefined });
  }
  if (id === `${PREFIX}:config:log_channel`) {
    const value = interaction.values?.[0];
    securityDb.updateSettings(interaction.guildId, { log_channel_id: value });
    await auditConfig(interaction, "Canal de logs", { log_channel_id: before.log_channel_id }, { log_channel_id: value });
    return interaction.reply(ephemeral({ content: `✅ Canal de logs definido como <#${value}>.` }));
  }
  if (id === `${PREFIX}:config:security_role` || id === `${PREFIX}:config:quarantine_role`) {
    const value = interaction.values?.[0];
    const field = id.endsWith("security_role") ? "security_role_id" : "quarantine_role_id";
    securityDb.updateSettings(interaction.guildId, { [field]: value });
    await auditConfig(interaction, field === "security_role_id" ? "Cargo de segurança" : "Cargo de quarentena", { [field]: before[field] }, { [field]: value });
    return interaction.reply(ephemeral({ content: `✅ Cargo definido como <@&${value}>.` }));
  }
  return false;
}

async function handleModalSubmit(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:modal:`)) return false;
  if (!(await requireStaff(interaction))) return true;
  const before = securityDb.getSettings(interaction.guildId);
  let patch = {};
  try {
    if (id === `${PREFIX}:modal:nuke1`) patch = {
      nuke_window_seconds: parseIntField(interaction, "window", 2, 120),
      channel_delete_limit: parseIntField(interaction, "channel_delete", 1, 50),
      channel_create_limit: parseIntField(interaction, "channel_create", 1, 100),
      role_delete_limit: parseIntField(interaction, "role_delete", 1, 50),
      role_create_limit: parseIntField(interaction, "role_create", 1, 100)
    };
    else if (id === `${PREFIX}:modal:nuke2`) patch = {
      ban_limit: parseIntField(interaction, "ban", 1, 100),
      kick_limit: parseIntField(interaction, "kick", 1, 100),
      webhook_limit: parseIntField(interaction, "webhook", 1, 50),
      role_update_limit: parseIntField(interaction, "role_update", 1, 100),
      guild_update_limit: parseIntField(interaction, "guild_update", 1, 50)
    };
    else if (id === `${PREFIX}:modal:raidspam`) patch = {
      raid_join_limit: parseIntField(interaction, "raid_join", 3, 200),
      raid_window_seconds: parseIntField(interaction, "raid_window", 5, 300),
      min_account_age_hours: parseIntField(interaction, "account_age", 0, 8760),
      spam_message_limit: parseIntField(interaction, "spam_messages", 3, 100),
      spam_window_seconds: parseIntField(interaction, "spam_window", 2, 120)
    };
    else if (id === `${PREFIX}:modal:link`) patch = {
      link_repeat_limit: parseIntField(interaction, "link_repeat", 1, 50),
      link_timeout_minutes: parseIntField(interaction, "link_timeout", 1, 10080),
      spam_repeat_limit: parseIntField(interaction, "spam_repeat", 2, 50),
      spam_mention_limit: parseIntField(interaction, "spam_mentions", 2, 100),
      spam_timeout_minutes: parseIntField(interaction, "spam_timeout", 1, 10080)
    };
    else return false;
  } catch (error) {
    return interaction.reply(ephemeral({ content: `❌ ${error.message}` }));
  }
  const after = securityDb.updateSettings(interaction.guildId, patch);
  await auditConfig(interaction, "Limites de segurança", Object.fromEntries(Object.keys(patch).map(k => [k, before[k]])), Object.fromEntries(Object.keys(patch).map(k => [k, after[k]])));
  return interaction.reply(ephemeral({ content: "✅ Limites atualizados com sucesso.", embeds: [configEmbed(interaction.guildId)] }));
}

module.exports = {
  data,
  execute,
  handleButton,
  handleSelectMenu,
  handleModal: handleModalSubmit,
  buildConfigPayload: configPayload,
  buildWatchlistEmbed: watchlistEmbed,
  buildMonitoringEmbed: monitoringEmbed,
  applySecurityState,
  securityStateSummary
};
