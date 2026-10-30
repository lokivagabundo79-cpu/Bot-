const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelType
} = require("discord.js");

const PRODUCT = require("../config/product");
const auditDb = require("../systems/audit/database");
const supportDb = require("../systems/nexora-hub/database");
const {
  repairServer,
  installModule,
  uninstallModuleResources,
  getInstallStatus,
  CATEGORY_DEFINITIONS,
  CHANNEL_DEFINITIONS
} = require("../utils/server-installer");

const { findEquivalentChannel } = require("../utils/resource-resolver");
const {
  getGuildConfig,
  updateGuildConfig,
  resetGuildConfig,
  normalizeHex,
  hexToInt,
  canCustomize,
  applyGuildBotProfile,
  getConfiguredCommandName,
  getNexoraDefaultCommandName,
  validateCommandRename,
  setGuildCommandName,
  resetGuildCommandNames,
  syncGuildCommandAliases
} = require("../utils/guild-customization");
const { isSlashVisible } = require("../config/command-surface");

const PREFIX = "ucr";

const CHANNEL_OPTIONS = [
  ["category_nexora", "Categoria Nexora", "Central automática de suporte e comunidade"],
  ["nexora_news", "Novidades Nexora", "Atualizações, correções e comunicados"],
  ["nexora_bugs", "Bugs Nexora", "Fórum para reportar problemas"],
  ["nexora_questions", "Dúvidas Nexora", "Fórum de ajuda e dúvidas"],
  ["nexora_ideas", "Ideias Nexora", "Fórum de melhorias com votação"],
  ["nexora_features", "Novos sistemas Nexora", "Pedidos de sistemas e recursos novos"],
  ["nexora_resources", "Recursos Nexora", "Guias e materiais úteis"],
  ["nexora_logs", "Logs Nexora", "Logs privados de setup, reparos e autorole"],
  ["logs", "Logs centralizados", "Canal único de auditoria do Nexora"],
  ["staff_audit", "Auditoria da Staff", "Destino recomendado para auditoria administrativa"],
  ["economy_logs", "Logs da economia", "Pagamentos e ajustes financeiros"],
  ["business_logs", "Logs de empresas", "Movimentações de estabelecimentos"],
  ["approval_logs", "Logs de aprovação", "Aprovações e whitelist"],
  ["delinquent_logs", "Logs delinquentes", "Logs de delinquência"],
  ["ticket_panel", "Painel de tickets", "Canal público onde o painel de atendimento é enviado"],
  ["ticket_logs", "Logs de tickets", "Abertura, fechamento e alterações de tickets"],
  ["ticket_category", "Categoria de tickets", "Categoria onde os atendimentos privados são criados"],
  ["ban_reports", "Denúncias / Banimentos", "Canal privado onde denúncias e casos são enviados"],
  ["punishments_forum", "Fórum de punições", "Fórum privado com punições, evidências e histórico"],
  ["reports_panel", "Painel de denúncias", "Canal público onde players enviam denúncias"],
  ["reports_forum", "Fórum de denúncias", "Fórum privado para análise da Staff"],
  ["ban_logs", "Logs de banimentos", "Banimentos, absolvições e desbanimentos"],
  ["police_logs", "Logs da polícia", "Auditoria privada do sistema policial"],
  ["police_announcements", "Avisos da polícia", "Avisos públicos da delegacia"],
  ["police_reports", "Boletins da polícia", "Boletins de ocorrência publicados"],
  ["police_wanted", "Procurados", "Lista e atualizações de procurados"],
  ["police_seizures", "Apreensões", "Itens apreendidos e resoluções"],
  ["police_arrests", "Registro de prisões", "Prisões e libertações"],
  ["police_panel", "Painel policial", "Painel e atalhos internos da polícia"],
  ["rp_stage", "Palco / RP", "Canal de palco/status do RP"],
  ["social", "Rede social", "Canal principal da rede social"],
  ["social_extra", "Rede social extra", "Segundo canal da rede social"],
  ["social_logs", "Logs da rede social", "Auditoria das ações administrativas da rede social"],
  ["microblog", "Microblog", "Canal principal do microblog"],
  ["microblog_extra", "Microblog extra", "Segundo canal do microblog"],
  ["missions_review", "Revisão de missões", "Canal de revisão/contratos"],
  ["missions_board", "Quadro de missões", "Avisos da rotação automática de missões"],
  ["suggestions", "Sugestões", "Canal de sugestões"],
  ["characters", "Personagens / fichas RP", "Fórum principal de personagens usado pela sincronização"],
  ["whitelist_forum", "Whitelist / análise", "Fórum onde /ficha criar envia fichas para análise"],
  ["whitelist_panel", "Painel da whitelist", "Canal público onde o painel de criação da whitelist é publicado"],
  ["nursing_forum", "Prontuários / Enfermaria", "Fórum de prontuários e atendimentos médicos"],
  ["announcements", "Anúncios", "Canal de anúncios/agendamentos"],
  ["events", "Eventos", "Canal oficial de eventos e eventos VIP aprovados"],
  ["giveaways", "Sorteios", "Canal dos sorteios"],
  ["welcome_entry", "Boas-vindas", "Canal de mensagens automáticas de entrada"],
  ["welcome_exit", "Saídas", "Canal de mensagens automáticas de saída"],
  ["message_logs", "Logs de mensagens", "Edições/exclusões de mensagens"],
  ["security_logs", "Logs de segurança", "Anti-nuke, links suspeitos e incidentes de segurança"],
  ["inactivity", "Inatividade", "Alertas de inatividade"],
  ["special_source", "Canal especial", "Origem de interações com log centralizado"],
  ["special_log", "Logs centralizados", "Usa o mesmo canal único de logs do Nexora"],
  
  ["clubs_category", "Categoria dos clubes", "Categoria onde os canais dos clubes são criados"],
  ["category_information", "Categoria de informações", "Categoria principal de anúncios e informações"],
  ["category_systems", "Categoria de sistemas", "Categoria de fichas e sistemas gerais"],
  ["category_social", "Categoria social", "Categoria dos sistemas sociais"],
  ["category_staff", "Categoria da Staff", "Categoria privada de logs e gestão"],
  ["police_category", "Categoria da Polícia", "Categoria principal da delegacia"]
];


const CENTRALIZED_LOG_OPTION_KEYS = new Set([
  "logs",
  "nexora_logs",
  "social_logs",
  "ticket_logs",
  "ban_logs",
  "staff_audit",
  "economy_logs",
  "business_logs",
  "approval_logs",
  "delinquent_logs",
  "message_logs",
  "security_logs",
  "special_log",
  "police_logs",
]);

function visibleChannelOption(key) {
  return !CENTRALIZED_LOG_OPTION_KEYS.has(String(key)) || String(key) === "nexora_logs";
}

function unifiedLogChannelPatch(channelId) {
  const patch = {};
  for (const key of CENTRALIZED_LOG_OPTION_KEYS) patch[key] = String(channelId);
  return patch;
}

const CREATABLE_CHANNEL_KEYS = new Set([
  "category_nexora",
  "nexora_news",
  "nexora_bugs",
  "nexora_questions",
  "nexora_ideas",
  "nexora_features",
  "nexora_resources",
  "nexora_logs",
  "logs",
  "staff_audit",
  "economy_logs",
  "business_logs",
  "approval_logs",
  "delinquent_logs",
  "ticket_panel",
  "ticket_logs",
  "ticket_category",
  "ban_reports",
  "ban_logs",
  "police_logs",
  "police_announcements",
  "police_reports",
  "police_wanted",
  "police_seizures",
  "police_arrests",
  "police_panel",
  "social",
  "social_extra",
  "social_logs",
  "microblog",
  "microblog_extra",
  "missions_review",
  "missions_board",
  "suggestions",
  "characters",
  "whitelist_forum",
  "whitelist_panel",
  "nursing_forum",
  "announcements",
  "events",
  "giveaways",
  "welcome_entry",
  "welcome_exit",
  "message_logs",
  "security_logs",
  "inactivity",
  "special_source",
  "special_log",
  "rp_stage",
  "clubs_category",
  "category_information",
  "category_systems",
  "category_social",
  "category_staff",
  "police_category"
]);

// Rascunhos curtos do fluxo "Criar canal". Eles só existem enquanto o
// administrador está usando o painel e expiram automaticamente.
const channelCreationDrafts = new Map();
const CHANNEL_DRAFT_TTL = 10 * 60 * 1000;

function channelOption(key) {
  return CHANNEL_OPTIONS.find(([value]) => value === key) || null;
}

function dynamicChannelLabel(cfg, key) {
  const labels = cfg.labels || {};
  const names = {
    category_nexora: "Categoria Nexora",
    nexora_news: "Novidades Nexora",
    nexora_bugs: "Bugs Nexora",
    nexora_questions: "Dúvidas Nexora",
    nexora_ideas: "Ideias Nexora",
    nexora_features: "Novos sistemas Nexora",
    nexora_resources: "Recursos Nexora",
    nexora_logs: "Logs Nexora",
    social: labels.social || "Rede social",
    social_extra: `${labels.social || "Rede social"} extra`,
    social_logs: `Logs • ${labels.social || "Rede social"}`,
    microblog: labels.microblog || "Microblog",
    microblog_extra: `${labels.microblog || "Microblog"} extra`,
    missions_review: `${labels.missions || "Missões"} • revisão`,
    suggestions: "Sugestões",
    characters: "Personagens / fichas RP",
    whitelist_forum: "Whitelist / análise",
    whitelist_panel: "Painel da whitelist",
    nursing_forum: "Prontuários / Enfermaria",
    announcements: `${labels.events || "Eventos"} • anúncios`,
    events: labels.events || "Eventos",
    giveaways: "Sorteios",
    message_logs: "Logs de mensagens",
    security_logs: "Logs de segurança",
    inactivity: "Inatividade",
    logs: "Logs gerais",
    staff_audit: "Auditoria da Staff",
    economy_logs: "Logs da economia",
    business_logs: "Logs de empresas",
    missions_board: `${labels.missions || "Missões"} • quadro`,
    approval_logs: "Logs de aprovação",
    delinquent_logs: "Logs delinquentes",
    ticket_panel: "Painel de tickets",
    ticket_logs: "Logs de tickets",
    ticket_category: "Categoria de tickets",
    ban_reports: "Denúncias / Banimentos",
    punishments_forum: "Fórum de punições",
    reports_panel: "Painel de denúncias",
    reports_forum: "Fórum de denúncias",
    ban_logs: "Logs de banimentos",
    police_logs: "Logs da polícia",
    police_announcements: "Avisos da polícia",
    police_reports: "Boletins da polícia",
    police_wanted: "Procurados",
    police_seizures: "Apreensões",
    police_arrests: "Registro de prisões",
    police_panel: "Painel policial",
    police_category: "Categoria da Polícia",
    category_information: "Categoria de informações",
    category_systems: "Categoria de sistemas",
    category_social: "Categoria social",
    category_staff: "Categoria da Staff",
    clubs_category: "Categoria dos clubes",
    rp_stage: "Palco / RP",
    special_source: "Canal especial",
    special_log: "Log especial"
  };

  return names[key] || channelOption(key)?.[1] || key;
}

function normalizeChannelName(value, fallback = "canal-rp") {
  let name = String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 90);

  if (!name) name = fallback;
  return name;
}

function draftKey(interaction) {
  return `${interaction.guildId}:${interaction.user.id}`;
}

function setChannelDraft(interaction, draft) {
  channelCreationDrafts.set(draftKey(interaction), {
    ...draft,
    createdAt: Date.now()
  });
}

function getChannelDraft(interaction) {
  const key = draftKey(interaction);
  const draft = channelCreationDrafts.get(key);
  if (!draft) return null;
  if (Date.now() - Number(draft.createdAt || 0) > CHANNEL_DRAFT_TTL) {
    channelCreationDrafts.delete(key);
    return null;
  }
  return draft;
}

function clearChannelDraft(interaction) {
  channelCreationDrafts.delete(draftKey(interaction));
}

const ROLE_OPTIONS = [
  ["admin", "Administração", "Cargo administrativo reconhecido pela Central Nexora"],
  ["staff", "Staff", "Cargo principal da Staff"],
  ["member", "Membro", "Cargo automático entregue quando uma pessoa entra"],
  ["updates", "Atualizações", "Cargo opcional para notificações de novidades"],
  ["ticket_support", "Suporte / Tickets", "Equipe que recebe e gerencia tickets"],
  ["approved", "Aprovado", "Cargo concedido após aprovação"],
  ["pending", "Pendente", "Cargo removido após aprovação"],
  ["vip", "VIP", "Cargo usado pelo sistema de benefícios VIP"],
  ["professor", "Professor", "Pode usar recursos escolares autorizados"],
  ["all_commands", "Gerência do bot", "Acesso geral aos comandos administrativos"],
  ["world_manager", "Gerência de mundo", "Clubes, gangues e territórios"],
  ["economy_manager", "Gerência econômica", "Pode administrar saldos e economia"],
  ["business_manager", "Gerência empresarial", "Pode administrar caixas de estabelecimentos"],
  ["mission_manager", "Gerência de missões", "Equipe que gerencia missões"],
  ["medical", "Equipe médica", "Acesso ao sistema de atendimento"],
  ["police", "Polícia", "Pode usar o sistema policial"],
  ["prisoner", "Prisioneiro", "Cargo aplicado automaticamente durante prisões"],
  ["leader", "Líder de gangue", "Cargo usado por líderes de gangue"],
  ["club_leader", "Líder de clube", "Cargo usado por líderes de clube"],
  ["social_admin", "Admin social", "Pode administrar likes e posts sociais"],
  ["territory_ticket_view", "Acesso a tickets de território", "Pode visualizar tickets de territórios"],
  ["blessing_manager", "Gerência de bênçãos", "Pode usar o comando de bênçãos"],
  ["year_1", "1º Ano", "Cargo do primeiro ano"],
  ["year_2", "2º Ano", "Cargo do segundo ano"],
  ["year_3", "3º Ano", "Cargo do terceiro ano"],
  ["class_1a", "Turma 1-A", "Cargo da turma 1-A"],
  ["class_1b", "Turma 1-B", "Cargo da turma 1-B"],
  ["class_1c", "Turma 1-C", "Cargo da turma 1-C"]
];

const ROLE_MODULE_REQUIREMENTS = Object.freeze({
  vip: "vip",
  professor: "classes",
  police: "police",
  prisoner: "police",
  leader: "gangs",
  club_leader: "clubs",
  social_admin: "social",
  territory_ticket_view: "territories",
  mission_manager: "missions",
  medical: "medical",
  economy_manager: "economy",
  business_manager: "business",
  year_1: "classes",
  year_2: "classes",
  year_3: "classes",
  class_1a: "classes",
  class_1b: "classes",
  class_1c: "classes"
});

const MODULE_OPTIONS = [
  ["social", "Rede social", "📱", "Perfis, publicações, comentários e seguidores."],
  ["microblog", "Microblog", "🗯️", "Postagens rápidas, interações e tendências."],
  ["match", "Matches", "💕", "Perfis, curtidas e combinações entre membros."],
  ["missions", "Missões", "🎯", "Quadro, contratos, recompensas e rotações."],
  ["points", "Pontos", "⭐", "Progressão e pontuação dos membros."],
  ["economy", "Economia", "💴", "Carteira, pagamentos, extratos e ranking."],
  ["business", "Empresas", "🏢", "Caixas, funcionários e operações comerciais."],
  ["territories", "Territórios", "🗺️", "Locais, contratos, sócios e propriedades."],
  ["gangs", "Gangues", "🏴", "Organizações, hierarquia, tarefas e atividades."],
  ["clubs", "Clubes", "🏫", "Clubes, membros e administração interna."],
  ["classes", "Turmas", "🎓", "Turmas, progressão escolar e distribuição."],
  ["medical", "Atendimento", "🏥", "Prontuários, atendimentos e enfermaria."],
  ["police", "Polícia", "🚔", "Boletins, prisões, multas e apreensões."],
  ["giveaways", "Sorteios", "🎁", "Sorteios com participação e vencedores."],
  ["events", "Eventos", "📅", "Eventos, participantes e recompensas."],
  ["suggestions", "Sugestões", "💡", "Painel de sugestões e revisão da Staff."],
  ["warnings", "Advertências", "⚠️", "Advertências e histórico disciplinar."],
  ["approvals", "Aprovações", "✅", "Whitelist e decisões de aprovação."],
  ["reputation", "Reputação", "🔥", "Reputação e histórico de alterações."],
  ["vip", "VIP", "💎", "Cargo VIP, bônus de pontos e central exclusiva."],
  ["characters", "Fichas", "📜", "Fichas, personagens e diário de RP."],
  ["tickets", "Tickets", "🎫", "Atendimento privado, painel e logs de suporte."],
  ["teams", "Times", "🏆", "Equipes, convites, elenco, aprovação e catálogo."]
];

function ephemeral(content, extra = {}) {
  const payload = {
    flags: MessageFlags.Ephemeral,
    ...extra
  };
  if (content) payload.content = content;
  return payload;
}

function input(customId, label, value = "", options = {}) {
  const component = new TextInputBuilder()
    .setCustomId(customId)
    .setLabel(label.slice(0, 45))
    .setStyle(options.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(options.required !== false)
    .setMaxLength(options.maxLength || (options.paragraph ? 4000 : 100));

  if (value) component.setValue(String(value).slice(0, options.maxLength || (options.paragraph ? 4000 : 100)));
  if (options.placeholder) component.setPlaceholder(options.placeholder.slice(0, 100));

  return new ActionRowBuilder().addComponents(component);
}

function identityModal(guildId) {
  const cfg = getGuildConfig(guildId);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:identity`)
    .setTitle("Identidade do bot")
    .addComponents(
      input("botNickname", "Nome do bot neste servidor", cfg.identity.botNickname, { required: false, maxLength: 32, placeholder: "Ex.: Tokyo RP" }),
      input("brandName", "Nome da sua comunidade / RP", cfg.identity.brandName, { maxLength: 80 }),
      input("schoolName", "Nome da escola / mundo", cfg.identity.schoolName, { maxLength: 80 }),
      input("footer", "Rodapé dos sistemas", cfg.identity.footer, { required: false, maxLength: 100 })
    );
}

function botProfileModal(guildId) {
  const cfg = getGuildConfig(guildId);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:bot_profile`)
    .setTitle("Perfil visual do bot")
    .addComponents(
      input("avatarUrl", "Avatar • URL ou mensagem Discord", cfg.identity.avatarUrl, { required: false, maxLength: 500, placeholder: "URL da imagem ou link da mensagem" }),
      input("bannerUrl", "Banner • URL ou mensagem Discord", cfg.identity.bannerUrl, { required: false, maxLength: 500, placeholder: "URL da imagem ou link da mensagem" }),
      input("bio", "Sobre mim / bio", cfg.identity.bio, { required: false, maxLength: 190, paragraph: true, placeholder: "Até 190 caracteres" })
    );
}

function socialModal(guildId) {
  const cfg = getGuildConfig(guildId);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:social`)
    .setTitle("Nomes • Social e missões")
    .addComponents(
      input("social", "Rede social", cfg.labels.social, { maxLength: 50 }),
      input("microblog", "Microblog", cfg.labels.microblog, { maxLength: 50 }),
      input("match", "Sistema de matches", cfg.labels.match, { maxLength: 50 }),
      input("missions", "Missões (plural)", cfg.labels.missions, { maxLength: 50 }),
      input("mission", "Missão (singular)", cfg.labels.mission, { maxLength: 50 })
    );
}

function economyModal(guildId) {
  const cfg = getGuildConfig(guildId);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:economy`)
    .setTitle("Nomes • Pontos e economia")
    .addComponents(
      input("academicPoints", "Pontos acadêmicos", cfg.labels.academicPoints, { maxLength: 50 }),
      input("delinquentPoints", "Pontos delinquentes", cfg.labels.delinquentPoints, { maxLength: 50 }),
      input("currency", "Moeda", cfg.labels.currency, { maxLength: 20 }),
      input("reputation", "Reputação", cfg.labels.reputation, { maxLength: 50 })
    );
}

function worldModal(guildId) {
  const cfg = getGuildConfig(guildId);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:world`)
    .setTitle("Nomes • Mundo")
    .addComponents(
      input("territories", "Territórios", cfg.labels.territories, { maxLength: 50 }),
      input("gangs", "Gangues / organizações", cfg.labels.gangs, { maxLength: 50 }),
      input("clubs", "Clubes", cfg.labels.clubs, { maxLength: 50 }),
      input("classes", "Turmas", cfg.labels.classes, { maxLength: 50 }),
      input("events", "Eventos", cfg.labels.events, { maxLength: 50 })
    );
}

function themeModal(guildId) {
  const cfg = getGuildConfig(guildId);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:theme`)
    .setTitle("Paleta visual")
    .addComponents(
      input("primary", "Cor principal HEX", cfg.theme.primary, { maxLength: 7, placeholder: "#5865F2" }),
      input("secondary", "Cor secundária HEX", cfg.theme.secondary, { maxLength: 7, placeholder: "#111827" }),
      input("success", "Cor de sucesso HEX", cfg.theme.success || "#57F287", { maxLength: 7, placeholder: "#57F287" }),
      input("warning", "Cor de alerta HEX", cfg.theme.warning || "#FEE75C", { maxLength: 7, placeholder: "#FEE75C" }),
      input("error", "Cor de erro HEX", cfg.theme.error || "#ED4245", { maxLength: 7, placeholder: "#ED4245" })
    );
}

function assetsModal(guildId) {
  const cfg = getGuildConfig(guildId);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:assets`)
    .setTitle("Recursos visuais")
    .addComponents(
      input("logoUrl", "Logo / thumbnail (URL)", cfg.theme.logoUrl || "", { required: false, maxLength: 500, placeholder: "https://..." }),
      input("bannerUrl", "Banner principal (URL)", cfg.theme.bannerUrl || "", { required: false, maxLength: 500, placeholder: "https://..." }),
      input("thumbnailUrl", "Thumbnail padrão (URL)", cfg.theme.thumbnailUrl || "", { required: false, maxLength: 500, placeholder: "https://..." }),
      input("currencyEmoji", "Emoji da moeda", cfg.theme.currencyEmoji || "", { required: false, maxLength: 40, placeholder: "Ex.: 🪙" }),
      input("pointsEmoji", "Emoji dos pontos", cfg.theme.pointsEmoji || "", { required: false, maxLength: 40, placeholder: "Ex.: ⭐" })
    );
}

function replacementsModal(guildId) {
  const cfg = getGuildConfig(guildId);
  const current = Object.entries(cfg.replacements || {})
    .map(([from, to]) => `${from} => ${to}`)
    .join("\n");

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:replacements`)
    .setTitle("Substituições personalizadas")
    .addComponents(
      input("replacements", "Uma troca por linha: Antigo => Novo", current, {
        paragraph: true,
        required: false,
        maxLength: 4000,
        placeholder: "Grêmio => Conselho\nAluno => Cidadão"
      })
    );
}


function commandNameModal(guildId, baseName) {
  const current = getConfiguredCommandName(guildId, baseName);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:command-name:${baseName}`)
    .setTitle(`Renomear /${baseName}`.slice(0, 45))
    .addComponents(
      input("commandName", "Novo nome do comando", current, {
        maxLength: 32,
        placeholder: "Ex.: instagram, twitter, missoes"
      })
    );
}

function commandNamesPayload(guildId, commandsCollection) {
  const cfg = getGuildConfig(guildId);
  const entries = [...(commandsCollection || new Map()).entries()]
    .filter(([base, command]) => command?.data?.toJSON && isSlashVisible(base))
    .map(([base]) => {
      const current = getConfiguredCommandName(guildId, base);
      const defaultName = getNexoraDefaultCommandName(base);
      return { base, current, defaultName, changed: current !== defaultName };
    })
    .sort((a, b) => a.base.localeCompare(b.base, "pt-BR"));

  const changed = entries.filter(item => item.changed).length;
  const rows = [];
  const chunkSize = 20;

  for (let offset = 0; offset < entries.length && rows.length < 4; offset += chunkSize) {
    const chunk = entries.slice(offset, offset + chunkSize);
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`${PREFIX}:command:key:${Math.floor(offset / chunkSize)}`)
      .setPlaceholder(`Escolha um comando${entries.length > chunkSize ? ` • ${offset + 1}-${Math.min(offset + chunkSize, entries.length)}` : ""}`)
      .addOptions(
        chunk.map(item => ({
          value: item.base,
          label: `${item.changed ? "✏️" : "▫️"} /${item.current}`.slice(0, 100),
          description: item.changed
            ? `Padrão Nexora: /${item.defaultName}`.slice(0, 100)
            : "Usando o padrão Nexora"
        }))
      );
    rows.push(new ActionRowBuilder().addComponents(menu));
  }

  rows.push(
    new ActionRowBuilder().addComponents(
      button("command:reset:ask", "Restaurar nomes", "♻️", ButtonStyle.Danger),
      button("category:back", "Voltar à central", "↩️", ButtonStyle.Secondary)
    )
  );

  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary))
    .setTitle("Nomes dos comandos")
    .setDescription([
      `Personalize o nome real dos slash commands deste servidor. **${changed}/${entries.length}** foram alterados.`,
      "",
      "Exemplo: `/nexora-instagram` → `/seiryugram` ou `/rede-social`.",
      "O Nexora mantém um nome técnico interno estável e publica apenas o nome escolhido para este servidor.",
      "",
      "Regras: letras minúsculas, números, `-` e `_`; máximo de 32 caracteres. O sistema evita nomes duplicados automaticamente."
    ].join("\n"))
    .setFooter({ text: cfg.identity.footer || PRODUCT.defaultFooter });

  return ephemeral("", { embeds: [embed], components: rows });
}

function button(customId, label, emoji, style = ButtonStyle.Secondary) {
  return new ButtonBuilder()
    .setCustomId(`${PREFIX}:${customId}`)
    .setLabel(label)
    .setEmoji(emoji)
    .setStyle(style);
}

function panelPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const activeModules = Object.values(cfg.modules).filter(Boolean).length;
  const totalModules = Object.keys(cfg.modules).length;
  const configuredChannels = Object.values(cfg.channels || {}).filter(Boolean).length;
  const configuredRoles = Object.values(cfg.roles || {}).filter(Boolean).length;
  const renamedCommands = Object.keys(cfg.commandNames || {}).length;

  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary))
    .setTitle("Central de Personalização")
    .setDescription([
      "Controle a identidade deste servidor sem afetar nenhuma outra comunidade que utiliza a plataforma.",
      "",
      "**IDENTIDADE**",
      `**Bot**  ${cfg.identity.botNickname || PRODUCT.name}\n**Comunidade**  ${cfg.identity.brandName}\n**Universo**  ${cfg.identity.schoolName}`,
      "",
      "**SISTEMAS**",
      `**Social**  ${cfg.labels.social}  •  **Microblog**  ${cfg.labels.microblog}  •  **Matches**  ${cfg.labels.match}\n**Quests**  ${cfg.labels.missions}  •  **Pontos**  ${cfg.labels.academicPoints}  •  **Moeda**  ${cfg.labels.currency}`,
      "",
      "**CONFIGURAÇÃO**",
      `**${activeModules}/${totalModules}** módulos ativos  •  **${configuredChannels}** canais  •  **${configuredRoles}** cargos`,
      `**${renamedCommands}** comandos com nome personalizado`,
      cfg.installation?.completedAt
        ? `**Estrutura automática:** instalada • v${cfg.installation?.schemaVersion || 1}`
        : "**Estrutura automática:** ainda não instalada • use `/central → Instalação`",
      "",
      "Use as categorias abaixo para editar apenas o que precisa."
    ].join("\n"))
    .setFooter({ text: cfg.identity.footer || PRODUCT.defaultFooter });

  if (cfg.theme.logoUrl) embed.setThumbnail(cfg.theme.logoUrl);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        button("category:identity", "Identidade", "🪪", ButtonStyle.Primary),
        button("category:appearance", "Aparência", "🎨"),
        button("category:systems", "Sistemas", "🧩"),
        button("category:integrations", "Integrações", "🔗"),
        button("category:config", "Configurações", "⚙️")
      ),
      new ActionRowBuilder().addComponents(
        button("preview", "Visualizar", "👁️", ButtonStyle.Secondary),
        button("reset:ask", "Restaurar padrão", "♻️", ButtonStyle.Danger)
      )
    ]
  };
}

function categoryPayload(title, description, buttons) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setDescription(description);
  return ephemeral("", {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(...buttons),
      new ActionRowBuilder().addComponents(button("category:back", "Voltar à central", "↩️"))
    ]
  });
}

function previewPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary))
    .setTitle(`${cfg.identity.brandName} • Prévia`)
    .setDescription(`Esta é uma prévia do padrão visual configurado para **${cfg.identity.schoolName}**.`)
    .addFields(
      { name: "Social", value: cfg.labels.social, inline: true },
      { name: "Quests", value: cfg.labels.missions, inline: true },
      { name: "Economia", value: `${cfg.theme.currencyEmoji || ""} ${cfg.labels.currency}`.trim(), inline: true },
      { name: "Progressão", value: `${cfg.theme.pointsEmoji || ""} ${cfg.labels.academicPoints}`.trim(), inline: true }
    )
    .setFooter({ text: cfg.identity.footer || PRODUCT.defaultFooter });
  if (cfg.theme.logoUrl || cfg.theme.thumbnailUrl) embed.setThumbnail(cfg.theme.thumbnailUrl || cfg.theme.logoUrl);
  if (cfg.theme.bannerUrl) embed.setImage(cfg.theme.bannerUrl);
  return ephemeral("", { embeds: [embed] });
}

function channelsPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const chunks = [];

  const visibleOptions = CHANNEL_OPTIONS.filter(([key]) => visibleChannelOption(key));
  for (let i = 0; i < visibleOptions.length; i += 25) {
    chunks.push(visibleOptions.slice(i, i + 25));
  }

  const menuRows = chunks.map((chunk, index) => {
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`${PREFIX}:channel:key:${index}`)
      .setPlaceholder(index === 0 ? "Vincular canal • opções 1" : "Vincular canal • opções 2")
      .addOptions(
        chunk.map(([value, label, description]) => ({
          value,
          label: `${cfg.channels?.[value] ? "✅" : "▫️"} ${label}`.slice(0, 100),
          description: description.slice(0, 100)
        }))
      );

    return new ActionRowBuilder().addComponents(menu);
  });

  const actions = new ActionRowBuilder().addComponents(
    button("channel:create:start", "Criar canal", "➕", ButtonStyle.Success),
    button("channel:permissions:start", "Quem pode postar", "🔐", ButtonStyle.Primary),
    button("police:structure:create", "Criar estrutura da Polícia", "🚔", ButtonStyle.Secondary),
    button("police:structure:delete:start", "Excluir Delegacia", "🗑️", ButtonStyle.Danger)
  );

  return ephemeral([
    "📁 **Configuração de canais**",
    "Você pode **vincular um canal existente** ou mandar o bot **criar um canal novo**.",
    "",
    "📜 **Fichas:** agora existem duas configurações separadas: **Personagens / fichas RP** e **Whitelist / análise**.",
    "",
    "Ao criar um recurso, a Central respeita o tipo e a privacidade do sistema. Canais internos permanecem privados; nos canais públicos você escolhe quem pode postar.",
    "",
    "🚔 **Polícia:** você pode criar a estrutura completa da delegacia ou excluí-la pelo painel. Excluir a estrutura remove somente os canais/categoria gerenciados pelo bot e **não apaga B.O.s, prisões, apreensões ou histórico policial**."
  ].join("\n"), {
    components: [
      ...menuRows,
      actions
    ]
  });
}

function creatableChannelRows(guildId) {
  const cfg = getGuildConfig(guildId);
  const options = CHANNEL_OPTIONS
    .filter(([key]) => CREATABLE_CHANNEL_KEYS.has(key) && visibleChannelOption(key))
    .map(([key, label, description]) => ({
      value: key,
      label: dynamicChannelLabel(cfg, key).slice(0, 100),
      description: `${label} • ${description}`.slice(0, 100)
    }));

  const rows = [];
  for (let i = 0; i < options.length; i += 25) {
    const page = Math.floor(i / 25) + 1;
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`${PREFIX}:channel:create:key:${page}`)
          .setPlaceholder(`O canal será usado para quê? • ${page}`)
          .addOptions(options.slice(i, i + 25))
      )
    );
  }
  return rows;
}

const INSTALLER_RESOURCE_BY_KEY = new Map(
  [...CATEGORY_DEFINITIONS, ...CHANNEL_DEFINITIONS]
    .map(def => [def.key, def])
);

function channelResourceDefinition(key) {
  return INSTALLER_RESOURCE_BY_KEY.get(String(key || "")) || null;
}

function configuredAccessRoleIds(cfg, guild, selected = [], def = null) {
  const roleKeys = ["staff", "all_commands", ...(def?.accessRoles || [])];

  return [...new Set([
    ...(selected || []).map(String),
    ...roleKeys.map(key => cfg.roles?.[key]).filter(Boolean).map(String)
  ])].filter(roleId => guild.roles.cache.has(roleId));
}

function channelCreationType(key) {
  const def = channelResourceDefinition(key);
  if (def?.type !== undefined) return def.type;
  if (CATEGORY_DEFINITIONS.some(item => item.key === key)) return ChannelType.GuildCategory;

  // Compatibilidade com recursos adicionados por versões antigas.
  if (["characters", "whitelist_forum", "nursing_forum"].includes(key)) return ChannelType.GuildForum;
  if (key === "rp_stage") return ChannelType.GuildStageVoice;
  return ChannelType.GuildText;
}

function configuredPostChannelRows(guildId) {
  const cfg = getGuildConfig(guildId);
  const options = CHANNEL_OPTIONS
    .filter(([key]) => CREATABLE_CHANNEL_KEYS.has(key) && cfg.channels?.[key] && visibleChannelOption(key))
    .filter(([key]) => ![ChannelType.GuildCategory, ChannelType.GuildStageVoice].includes(channelCreationType(key)))
    .map(([key]) => ({
      value: key,
      label: dynamicChannelLabel(cfg, key).slice(0, 100),
      description: `Canal atual: ${cfg.channels[key]}`.slice(0, 100)
    }));

  if (!options.length) return [];

  const rows = [];
  for (let i = 0; i < options.length; i += 25) {
    const page = Math.floor(i / 25) + 1;
    rows.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`${PREFIX}:channel:permissions:key:${page}`)
        .setPlaceholder(`Escolha o recurso para editar • ${page}`)
        .addOptions(options.slice(i, i + 25))
    ));
  }
  return rows;
}

function channelCreateModal(guildId, key) {
  const cfg = getGuildConfig(guildId);
  const pretty = dynamicChannelLabel(cfg, key);
  const defaultName = normalizeChannelName(pretty, "canal-rp");

  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:channel-create:${key}`)
    .setTitle(`Criar canal • ${pretty}`.slice(0, 45))
    .addComponents(
      input("channelName", "Nome do canal", defaultName, {
        maxLength: 90,
        placeholder: "Ex.: feed-social, fotos, mural"
      }),
      input("channelTopic", "Descrição / tópico (opcional)", "", {
        required: false,
        paragraph: true,
        maxLength: 500,
        placeholder: "Ex.: Feed oficial da comunidade"
      })
    );
}

function postingRoleSelector(customId, placeholder = "Selecione quem pode postar") {
  return new RoleSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setMinValues(1)
    .setMaxValues(20);
}

async function ensureBotCanManageChannels(interaction) {
  const me = interaction.guild.members.me || await interaction.guild.members.fetchMe();
  const canManageChannels = me.permissions.has(PermissionFlagsBits.ManageChannels);
  const canManageRoles = me.permissions.has(PermissionFlagsBits.ManageRoles);

  if (!canManageChannels || !canManageRoles) {
    throw new Error("O bot precisa das permissões **Gerenciar Canais** e **Gerenciar Cargos** para criar canais com permissões personalizadas.");
  }
  return me;
}

async function applyPostingPermissions(interaction, key, channel, roleIds) {
  const me = await ensureBotCanManageChannels(interaction);
  const cfg = getGuildConfig(interaction.guildId);
  const oldRoleIds = Array.isArray(cfg.channelPostRoles?.[key])
    ? cfg.channelPostRoles[key].map(String)
    : [];

  const selected = [...new Set((roleIds || []).map(String))]
    .filter(roleId => roleId && roleId !== interaction.guild.id && interaction.guild.roles.cache.has(roleId));

  const def = channelResourceDefinition(key);
  if (def?.policy === "private" || def?.private) {
    const allowed = configuredAccessRoleIds(
      cfg,
      interaction.guild,
      selected,
      def
    );

    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
      ViewChannel: false,
      SendMessages: false,
      CreatePublicThreads: false,
      CreatePrivateThreads: false,
      SendMessagesInThreads: false
    }, { reason: "Privacidade preservada pelo /customizarbot" });

    for (const roleId of oldRoleIds) {
      if (allowed.includes(roleId) || !interaction.guild.roles.cache.has(roleId)) continue;
      await channel.permissionOverwrites.edit(roleId, {
        ViewChannel: null,
        ReadMessageHistory: null,
        SendMessages: null,
        CreatePublicThreads: null,
        CreatePrivateThreads: null,
        SendMessagesInThreads: null,
        AttachFiles: null,
        EmbedLinks: null
      }, { reason: "Atualização de acesso privado pelo /customizarbot" }).catch(() => null);
    }

    for (const roleId of allowed) {
      await channel.permissionOverwrites.edit(roleId, {
        ViewChannel: true,
        ReadMessageHistory: true,
        SendMessages: true,
        CreatePublicThreads: true,
        CreatePrivateThreads: true,
        SendMessagesInThreads: true,
        AttachFiles: true,
        EmbedLinks: true,
        AddReactions: true
      }, { reason: "Cargo autorizado em recurso privado pelo /customizarbot" });
    }

    await channel.permissionOverwrites.edit(me, {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessages: true,
      SendMessagesInThreads: true,
      AttachFiles: true,
      EmbedLinks: true,
      ManageMessages: true,
      ManageThreads: true,
      ManageChannels: true
    }, { reason: "Acesso do bot ao recurso privado" });

    applyConfigChange(interaction, {
      channelPostRoles: { [key]: selected }
    });

    return allowed;
  }

  // Todos podem ler/reagir, mas não podem criar mensagens/threads por padrão.
  await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
    ViewChannel: true,
    ReadMessageHistory: true,
    AddReactions: true,
    SendMessages: false,
    CreatePublicThreads: false,
    CreatePrivateThreads: false,
    SendMessagesInThreads: false
  }, { reason: "Permissões configuradas pelo /customizarbot" });

  // Remove apenas as permissões de postagem que o painel havia controlado antes,
  // preservando outras permissões manuais do cargo no canal.
  for (const roleId of oldRoleIds) {
    if (selected.includes(roleId) || !interaction.guild.roles.cache.has(roleId)) continue;
    await channel.permissionOverwrites.edit(roleId, {
      SendMessages: null,
      CreatePublicThreads: null,
      CreatePrivateThreads: null,
      SendMessagesInThreads: null,
      AttachFiles: null,
      EmbedLinks: null
    }, { reason: "Atualização de cargos de postagem pelo /customizarbot" }).catch(() => null);
  }

  for (const roleId of selected) {
    await channel.permissionOverwrites.edit(roleId, {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessages: true,
      CreatePublicThreads: true,
      CreatePrivateThreads: true,
      SendMessagesInThreads: true,
      AttachFiles: true,
      EmbedLinks: true,
      AddReactions: true
    }, { reason: "Cargo autorizado a postar pelo /customizarbot" });
  }

  await channel.permissionOverwrites.edit(me, {
    ViewChannel: true,
    ReadMessageHistory: true,
    SendMessages: true,
    SendMessagesInThreads: true,
    AttachFiles: true,
    EmbedLinks: true,
    ManageMessages: true
  }, { reason: "Acesso do bot ao canal criado/configurado" });

  applyConfigChange(interaction, {
    channelPostRoles: { [key]: selected }
  });

  return selected;
}

async function finishChannelCreation(interaction, roleIds = []) {
  const draft = getChannelDraft(interaction);
  if (!draft) {
    await interaction.update({
      content: "⌛ Esse processo expirou. Abra **Canais → Criar canal** novamente.",
      components: []
    }).catch(() => null);
    return;
  }

  await interaction.deferUpdate();

  try {
    const me = await ensureBotCanManageChannels(interaction);
    const cfg = getGuildConfig(interaction.guildId);
    const def = channelResourceDefinition(draft.key);
    const type = channelCreationType(draft.key);
    const selectedRoles = [...new Set((roleIds || []).map(String))]
      .filter(roleId => roleId && roleId !== interaction.guild.id && interaction.guild.roles.cache.has(roleId));

    const managementRoleIds = configuredAccessRoleIds(
      cfg,
      interaction.guild,
      selectedRoles,
      def
    );

    const configuredParentId = def?.parent ? cfg.channels?.[def.parent] : null;
    const configuredParent = configuredParentId
      ? interaction.guild.channels.cache.get(String(configuredParentId))
      : null;

    const options = {
      name: draft.name,
      type,
      parent:
        configuredParent?.type === ChannelType.GuildCategory
          ? configuredParent.id
          : undefined,
      reason: `Recurso ${draft.prettyName} criado pelo /customizarbot`
    };

    if ([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum].includes(type)) {
      options.topic = draft.topic || `Canal de ${draft.prettyName} configurado pelo bot.`;
    }

    if (type === ChannelType.GuildCategory) {
      const isPrivate = Boolean(def?.private || def?.policy === "private");
      options.permissionOverwrites = [
        ...(isPrivate
          ? [{
              id: interaction.guild.roles.everyone.id,
              deny: [PermissionFlagsBits.ViewChannel]
            }]
          : []),
        {
          id: me.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.ManageMessages
          ]
        },
        ...managementRoleIds.map(roleId => ({
          id: roleId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.SendMessages
          ]
        }))
      ];
    } else if (type === ChannelType.GuildStageVoice) {
      options.permissionOverwrites = [
        {
          id: interaction.guild.roles.everyone.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect],
          deny: [PermissionFlagsBits.Speak]
        },
        {
          id: me.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.ManageChannels]
        },
        ...selectedRoles.map(roleId => ({
          id: roleId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak]
        }))
      ];
    } else if (def?.policy === "private") {
      options.permissionOverwrites = [
        {
          id: interaction.guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: me.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.SendMessagesInThreads,
            PermissionFlagsBits.CreatePublicThreads,
            PermissionFlagsBits.CreatePrivateThreads,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks,
            PermissionFlagsBits.ManageMessages,
            PermissionFlagsBits.ManageThreads,
            PermissionFlagsBits.ManageChannels
          ]
        },
        ...managementRoleIds.map(roleId => ({
          id: roleId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.SendMessagesInThreads,
            PermissionFlagsBits.CreatePublicThreads,
            PermissionFlagsBits.CreatePrivateThreads,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks
          ]
        }))
      ];
    } else {
      options.permissionOverwrites = [
        {
          id: interaction.guild.roles.everyone.id,
          deny: [
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.CreatePublicThreads,
            PermissionFlagsBits.CreatePrivateThreads,
            PermissionFlagsBits.SendMessagesInThreads
          ],
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AddReactions
          ]
        },
        {
          id: me.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.SendMessagesInThreads,
            PermissionFlagsBits.CreatePublicThreads,
            PermissionFlagsBits.CreatePrivateThreads,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks,
            PermissionFlagsBits.ManageMessages,
            PermissionFlagsBits.ManageThreads
          ]
        }
      ];
    }

    // Não cria cópia de um canal/categoria que já existe. Primeiro procura
    // um recurso equivalente pelo nome (ignorando emoji, acentos e separadores).
    const expectedParentId = options.parent || null;
    let channel = findEquivalentChannel(interaction.guild, {
      name: draft.name,
      aliases: def?.name ? [def.name] : [],
      prefixAliases: def?.prefixAliases || [],
      type,
      fallbackType: def?.fallbackType
    }, { parentId: expectedParentId, allowAnyParent: true });
    const reusedExisting = Boolean(channel);
    if (!channel) channel = await interaction.guild.channels.create(options);

    let finalRoles = selectedRoles;
    if (
      ![ChannelType.GuildCategory, ChannelType.GuildStageVoice].includes(type) &&
      def?.policy !== "private"
    ) {
      finalRoles = await applyPostingPermissions(
        interaction,
        draft.key,
        channel,
        selectedRoles
      );
    } else {
      finalRoles = managementRoleIds;
      applyConfigChange(interaction, {
        channelPostRoles: { [draft.key]: selectedRoles }
      });
    }

    const configPatch = { channels: { [draft.key]: channel.id } };
    if (!reusedExisting) {
      configPatch.managedChannels = {
        [draft.key]: {
          channelId: channel.id,
          name: channel.name,
          createdBy: interaction.user.id,
          createdAt: Date.now()
        }
      };
    }
    applyConfigChange(interaction, configPatch);

    clearChannelDraft(interaction);

    const roleText = finalRoles.length
      ? finalRoles.map(id => `<@&${id}>`).join(", ")
      : "somente administradores/gerência e o bot";

    const typeText = type === ChannelType.GuildCategory
      ? "categoria"
      : type === ChannelType.GuildStageVoice
        ? "palco"
        : type === ChannelType.GuildForum
          ? "fórum"
          : "canal";

    await interaction.editReply({
      content: [
        `✅ ${typeText[0].toUpperCase() + typeText.slice(1)} ${reusedExisting ? "reaproveitado" : "criado"}: ${channel}`,
        `📌 ${reusedExisting ? "Já existia no servidor e foi vinculado" : "Vinculado automaticamente"} a **${draft.prettyName}**.`,
        type === ChannelType.GuildCategory ? "" : `🔐 **Cargos autorizados:** ${roleText}`
      ].filter(Boolean).join("\n"),
      components: []
    });
  } catch (error) {
    console.error("[customizarobot] Erro ao criar canal:", error);
    await interaction.editReply({
      content: `❌ Não foi possível criar o recurso: ${error.message}`,
      components: []
    }).catch(() => null);
  }
}

async function updateExistingPostingPermissions(interaction, key, roleIds = []) {
  const cfg = getGuildConfig(interaction.guildId);
  const channelId = cfg.channels?.[key];
  const channel = channelId ? interaction.guild.channels.cache.get(String(channelId)) : null;

  if (!channel || !channel.permissionOverwrites) {
    await interaction.update({
      content: "❌ O canal configurado não existe mais ou não aceita permissões de texto.",
      components: []
    }).catch(() => null);
    return;
  }

  await interaction.deferUpdate();
  try {
    const selected = await applyPostingPermissions(interaction, key, channel, roleIds);
    const roleText = selected.length
      ? selected.map(id => `<@&${id}>`).join(", ")
      : "somente administradores/gerência e o bot";

    await interaction.editReply({
      content: `✅ Permissões atualizadas em ${channel}.\n✍️ **Pode postar:** ${roleText}`,
      components: []
    });
  } catch (error) {
    console.error("[customizarobot] Erro ao editar permissões do canal:", error);
    await interaction.editReply({
      content: `❌ Não foi possível editar as permissões: ${error.message}`,
      components: []
    }).catch(() => null);
  }
}


const POLICE_STRUCTURE_CHANNELS = [
  { key: "police_announcements", name: "avisos-policia", topic: "Avisos oficiais da polícia e da delegacia.", private: false },
  { key: "police_reports", name: "boletins", topic: "Boletins de ocorrência e atualizações de casos.", private: false },
  { key: "police_wanted", name: "procurados", topic: "Lista e atualizações de pessoas procuradas.", private: false },
  { key: "police_seizures", name: "apreensoes", topic: "Registro interno de itens apreendidos e seu destino.", private: true },
  { key: "police_arrests", name: "registro-prisoes", topic: "Registro de prisões, libertações e cumprimento de pena.", private: false },
  { key: "police_panel", name: "painel-policial", topic: "Central interna de comandos e operações policiais.", private: true },
];

function policeManagerRoleIds(cfg, guild) {
  return [...new Set([
    cfg.roles?.police,
    cfg.roles?.staff,
    cfg.roles?.all_commands
  ].filter(Boolean).map(String))].filter(id => guild.roles.cache.has(id));
}

function policeChannelOverwrites(interaction, me, roleIds, isPrivate) {
  const overwrites = [
    {
      id: interaction.guild.roles.everyone.id,
      allow: isPrivate ? [] : [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: isPrivate
        ? [PermissionFlagsBits.ViewChannel]
        : [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads, PermissionFlagsBits.SendMessagesInThreads]
    },
    {
      id: me.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.ManageChannels
      ]
    },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    }
  ];

  for (const roleId of roleIds) {
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AddReactions
      ]
    });
  }

  return overwrites;
}

function policeStructureKeys() {
  return ["police_category", ...POLICE_STRUCTURE_CHANNELS.map(item => item.key)];
}

function policeDeleteConfirmationPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const configured = policeStructureKeys().filter(key => Boolean(cfg.channels?.[key]));
  const count = Math.max(0, configured.length - (configured.includes("police_category") ? 1 : 0));

  return {
    content: [
      "⚠️ **Excluir Delegacia?**",
      "",
      count
        ? `Serão removidos até **${count} canal(is)** da estrutura policial e a categoria da delegacia, quando forem recursos gerenciados pelo bot.`
        : "A estrutura policial configurada será limpa do bot e os recursos gerenciados serão removidos quando encontrados.",
      "",
      "✅ **Os dados policiais NÃO serão apagados.**",
      "B.O.s, prisões, procurados, apreensões, multas e históricos continuam salvos no banco de dados.",
      "",
      "Canais vinculados manualmente e que não estejam marcados como gerenciados pelo bot serão preservados."
    ].join("\n"),
    components: [
      new ActionRowBuilder().addComponents(
        button("police:structure:delete:confirm", "Sim, excluir Delegacia", "🗑️", ButtonStyle.Danger),
        button("police:structure:delete:cancel", "Cancelar", "↩️", ButtonStyle.Secondary)
      )
    ]
  };
}

async function deletePoliceStructure(interaction) {
  await interaction.deferUpdate();

  try {
    const me = interaction.guild.members.me || await interaction.guild.members.fetchMe();
    if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
      throw new Error("O bot precisa da permissão **Gerenciar Canais** para excluir a estrutura da Delegacia.");
    }

    const cfg = getGuildConfig(interaction.guildId);
    const categoryId = cfg.channels?.police_category ? String(cfg.channels.police_category) : null;
    const deleted = [];
    const preserved = [];
    const missing = [];

    // Exclui primeiro os canais e deixa a categoria por último.
    for (const item of POLICE_STRUCTURE_CHANNELS) {
      const key = item.key;
      const configuredId = cfg.channels?.[key] ? String(cfg.channels[key]) : null;
      if (!configuredId) continue;

      const managed = cfg.managedChannels?.[key];
      const isManaged = Boolean(managed?.channelId && String(managed.channelId) === configuredId);
      let channel = interaction.guild.channels.cache.get(configuredId) || null;
      if (!channel) channel = await interaction.guild.channels.fetch(configuredId).catch(() => null);

      if (!channel) {
        missing.push(key);
        continue;
      }

      // Segurança: só removemos recursos que o bot registrou como gerenciados.
      if (!isManaged) {
        preserved.push(channel);
        continue;
      }

      await channel.delete("Estrutura policial removida pelo /customizarbot");
      deleted.push(channel.name || item.name);
    }

    if (categoryId) {
      const managedCategory = cfg.managedChannels?.police_category;
      const categoryIsManaged = Boolean(
        managedCategory?.channelId && String(managedCategory.channelId) === categoryId
      );
      let category = interaction.guild.channels.cache.get(categoryId) || null;
      if (!category) category = await interaction.guild.channels.fetch(categoryId).catch(() => null);

      if (category) {
        if (categoryIsManaged) {
          await category.delete("Categoria da Delegacia removida pelo /customizarbot");
          deleted.push(category.name || "Categoria da Delegacia");
        } else {
          preserved.push(category);
        }
      } else {
        missing.push("police_category");
      }
    }

    const channelsPatch = {};
    const managedPatch = {};
    const postRolesPatch = {};
    for (const key of policeStructureKeys()) {
      channelsPatch[key] = null;
      managedPatch[key] = null;
      postRolesPatch[key] = [];
    }

    applyConfigChange(interaction, {
      channels: channelsPatch,
      managedChannels: managedPatch,
      channelPostRoles: postRolesPatch
    }, "police.structure.delete");

    await interaction.editReply({
      content: [
        "✅ **Delegacia removida da configuração do bot.**",
        deleted.length ? `🗑️ Recursos excluídos: **${deleted.length}**.` : "🗑️ Nenhum recurso gerenciado precisou ser excluído.",
        preserved.length ? `🔒 **${preserved.length}** recurso(s) vinculado(s) manualmente foram preservados.` : "",
        missing.length ? `ℹ️ **${missing.length}** recurso(s) já não existiam no Discord.` : "",
        "",
        "📚 **Histórico policial preservado:** B.O.s, prisões, procurados, apreensões, multas e demais registros continuam no banco.",
        "Você pode criar a estrutura novamente a qualquer momento em **/staff → Personalizar Nexora → Canais → Criar estrutura da Polícia**."
      ].filter(Boolean).join("\n"),
      components: []
    });
  } catch (error) {
    console.error("[customizarobot] Erro ao excluir estrutura policial:", error);
    await interaction.editReply({
      content: `❌ Não foi possível excluir a Delegacia: ${error.message}`,
      components: []
    }).catch(() => null);
  }
}

async function createPoliceStructure(interaction) {
  await interaction.deferUpdate();

  try {
    const me = await ensureBotCanManageChannels(interaction);
    const cfg = getGuildConfig(interaction.guildId);
    const roleIds = policeManagerRoleIds(cfg, interaction.guild);
    const currentCategoryId = cfg.channels?.police_category;
    let category = currentCategoryId ? interaction.guild.channels.cache.get(String(currentCategoryId)) : null;
    let categoryCreatedNow = false;

    if (!category || category.type !== ChannelType.GuildCategory) {
      category = findEquivalentChannel(interaction.guild, {
        name: "🚔・DELEGACIA",
        aliases: ["Delegacia", "Polícia", "Policia"],
        type: ChannelType.GuildCategory
      });
      if (!category) {
        category = await interaction.guild.channels.create({
          name: "🚔・DELEGACIA",
          type: ChannelType.GuildCategory,
          reason: "Estrutura policial criada pelo /customizarbot"
        });
        categoryCreatedNow = true;
      }
    }

    const channelPatch = { police_category: category.id };
    const managedPatch = {};
    const currentManagedCategory = cfg.managedChannels?.police_category;
    if (categoryCreatedNow || (currentManagedCategory?.channelId && String(currentManagedCategory.channelId) === String(category.id))) {
      managedPatch.police_category = categoryCreatedNow
        ? {
            channelId: category.id,
            name: category.name,
            createdBy: interaction.user.id,
            createdAt: Date.now(),
            managedBy: "police_structure"
          }
        : { ...currentManagedCategory, managedBy: currentManagedCategory.managedBy || "police_structure" };
    }
    const created = [];
    const reused = [];
    let panelWasCreated = false;

    for (const item of POLICE_STRUCTURE_CHANNELS) {
      const existingId = cfg.channels?.[item.key];
      let channel = existingId ? interaction.guild.channels.cache.get(String(existingId)) : null;
      let channelCreatedNow = false;

      if (!channel || channel.type !== ChannelType.GuildText) {
        channel = findEquivalentChannel(interaction.guild, { name: item.name, type: ChannelType.GuildText }, {
          parentId: category.id,
          allowAnyParent: false
        });
        if (!channel) {
          channel = await interaction.guild.channels.create({
            name: item.name,
            type: ChannelType.GuildText,
            parent: category.id,
            topic: item.topic,
            permissionOverwrites: policeChannelOverwrites(interaction, me, roleIds, item.private),
            reason: `Canal ${item.name} criado pela estrutura policial`
          });
          channelCreatedNow = true;
          created.push(channel);
          if (item.key === "police_panel") panelWasCreated = true;
        } else {
          reused.push(channel);
        }
      } else {
        await channel.setParent(category.id, { lockPermissions: false, reason: "Organização da estrutura policial" }).catch(() => null);
        reused.push(channel);
      }

      channelPatch[item.key] = channel.id;
      const currentManaged = cfg.managedChannels?.[item.key];
      if (channelCreatedNow || (currentManaged?.channelId && String(currentManaged.channelId) === String(channel.id))) {
        managedPatch[item.key] = channelCreatedNow
          ? {
              channelId: channel.id,
              name: channel.name,
              createdBy: interaction.user.id,
              createdAt: Date.now(),
              managedBy: "police_structure"
            }
          : { ...currentManaged, managedBy: currentManaged.managedBy || "police_structure" };
      }
    }

    applyConfigChange(interaction, {
      channels: channelPatch,
      managedChannels: managedPatch
    });

    const panelChannel = interaction.guild.channels.cache.get(String(channelPatch.police_panel));
    if (panelChannel?.isTextBased() && panelWasCreated) {
      const panelEmbed = new EmbedBuilder()
        .setTitle("🚔・CENTRAL DA POLÍCIA")
        .setDescription([
          "Central interna para operações policiais do servidor.",
          "",
          "**Comandos principais**",
          "`/policia painel usuario:@Pessoa` — ficha rápida e ações por botões",
          "`/policia prender` — registrar prisão",
          "`/policia boletim registrar` — criar B.O.",
          "`/policia apreender` — registrar item apreendido",
          "`/policia procurado adicionar` — adicionar à lista de procurados",
          "`/policia ficha` — histórico policial completo",
          "",
          "As ocorrências são encaminhadas automaticamente para os canais corretos da delegacia."
        ].join("\n"))
        .setColor(hexToInt(cfg.theme?.primary, 0x3498DB))
        .setFooter({ text: `${cfg.identity?.brandName || "RP"} • Sistema Policial` })
        .setTimestamp();
      await panelChannel.send({ embeds: [panelEmbed] }).catch(() => null);
    }

    const lines = POLICE_STRUCTURE_CHANNELS.map(item => `• **${dynamicChannelLabel(getGuildConfig(interaction.guildId), item.key)}:** <#${channelPatch[item.key]}>`);
    await interaction.editReply({
      content: [
        `✅ **Estrutura policial pronta em ${category}.**`,
        "",
        ...lines,
        "",
        roleIds.length
          ? `👮 Cargos com acesso interno: ${roleIds.map(id => `<@&${id}>`).join(", ")}`
          : "⚠️ Nenhum cargo **Polícia/Staff** estava configurado. O administrador que criou a estrutura e o bot continuam com acesso aos canais privados.",
        created.length ? `🆕 Criados agora: **${created.length}** canal(is).` : "♻️ Os canais já existentes foram reaproveitados.",
        reused.length ? `♻️ Reaproveitados: **${reused.length}** canal(is).` : ""
      ].filter(Boolean).join("\n"),
      components: []
    });
  } catch (error) {
    console.error("[customizarobot] Erro ao criar estrutura policial:", error);
    await interaction.editReply({
      content: `❌ Não foi possível criar a estrutura da Polícia: ${error.message}`,
      components: []
    }).catch(() => null);
  }
}

function rolesPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const options = ROLE_OPTIONS
    .filter(([value]) => {
      const requiredModule = ROLE_MODULE_REQUIREMENTS[value];
      return !requiredModule || cfg.modules?.[requiredModule] !== false;
    })
    .map(([value, label, description]) => ({
      value,
      label: `${cfg.roles?.[value] ? "✅" : "▫️"} ${label}`.slice(0, 100),
      description: description.slice(0, 100)
    }));

  const menuRows = [];
  for (let i = 0; i < options.length; i += 25) {
    const page = Math.floor(i / 25) + 1;
    const menu = new StringSelectMenuBuilder()
      .setCustomId(page === 1 ? `${PREFIX}:role:key` : `${PREFIX}:role:key:${page}`)
      .setPlaceholder(options.length > 25 ? `Qual cargo configurar? • ${page}` : "Qual cargo você quer configurar?")
      .addOptions(options.slice(i, i + 25));

    menuRows.push(new ActionRowBuilder().addComponents(menu));
  }

  return ephemeral("👥 **Configuração de cargos**\nEscolha qual função do bot deve usar um cargo do seu servidor.", {
    components: menuRows
  });
}

function modulesPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const active = MODULE_OPTIONS.filter(([value]) => cfg.modules?.[value] === true && cfg.moduleOptIn?.[value] === true).length;
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:module:toggle`)
    .setPlaceholder("Escolha um recurso para alterar o status")
    .addOptions(
      MODULE_OPTIONS.map(([value, label, emoji, description]) => ({
        value,
        label: `${cfg.modules?.[value] === true && cfg.moduleOptIn?.[value] === true ? "🟢 ATIVO" : "⚫ DESLIGADO"} • ${label}`.slice(0, 100),
        emoji,
        description: description.slice(0, 100)
      }))
    );

  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary))
    .setTitle("Catálogo de módulos")
    .setDescription([
      `**${active}/${MODULE_OPTIONS.length}** recursos ativos.`,
      "",
      "Selecione um módulo abaixo para ativar ou desativar.",
      "",
      "⚠️ **Ativar um módulo pode criar canais/cargos.** Antes de criar qualquer coisa, o Nexora mostra quantos recursos serão necessários e pede confirmação.",
      "Desativar preserva os dados. Recursos automáticos rastreados do módulo podem ser removidos com confirmação; canais/cargos personalizados são preservados."
    ].join("\n"))
    .setFooter({ text: cfg.identity.footer || PRODUCT.defaultFooter });

  return ephemeral("", {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)]
  });
}

async function syncAliases(interaction) {
  try {
    await syncGuildCommandAliases(
      interaction.guild,
      interaction.client.commands
    );
    return true;
  } catch (error) {
    console.error("[customizarobot] Falha ao sincronizar aliases:", error);
    return false;
  }
}

function requirePermission(interaction) {
  if (!interaction.guildId || !interaction.guild) {
    return "❌ Esse painel só funciona dentro de um servidor.";
  }

  if (!canCustomize(interaction.member)) {
    return "❌ Você precisa de **Gerenciar Servidor** ou **Administrador** para customizar o bot.";
  }

  return null;
}

function applyConfigChange(interaction, patch, actionName = null) {
  const before = getGuildConfig(interaction.guildId);
  const after = updateGuildConfig(interaction.guildId, patch);
  try {
    auditDb.addConfigChange({
      guildId: interaction.guildId,
      staffId: interaction.user.id,
      actionName: actionName || String(interaction.customId || interaction.commandName || "config.update"),
      before,
      after
    });
  } catch (error) {
    console.error("[customizarobot] Falha ao auditar configuração:", error?.message || error);
  }
  return after;
}

function modalValue(interaction, key) {
  return String(interaction.fields.getTextInputValue(key) || "").trim();
}

function parseReplacements(text) {
  const result = {};
  const lines = String(text || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);

  for (const line of lines.slice(0, 40)) {
    const match = line.match(/^(.+?)\s*(?:=>|=)\s*(.*)$/);
    if (!match) continue;

    const from = match[1].trim();
    const to = match[2].trim();
    if (!from || from.length > 100 || to.length > 200) continue;
    result[from] = to;
  }

  return result;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("customizarbot")
    .setDescription("Personaliza o bot somente para este servidor.")
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  skipGlobalLog: true,
  buildPanelPayload: panelPayload,

  async execute(interaction) {
    const denied = requirePermission(interaction);
    if (denied) return interaction.reply(ephemeral(denied));

    // O painel de personalização passa pelo sistema global de branding e pode
    // exigir leitura/normalização de várias configurações. Confirmamos a
    // interação imediatamente para não ultrapassar o limite de ~3s do Discord
    // e evitar DiscordAPIError[10062]: Unknown interaction.
    if (!interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }

    return interaction.editReply(panelPayload(interaction.guildId));
  },

  async handleButton(interaction) {
    if (!String(interaction.customId || "").startsWith(`${PREFIX}:`)) return false;

    const denied = requirePermission(interaction);
    if (denied) {
      await interaction.reply(ephemeral(denied));
      return true;
    }

    const id = interaction.customId;

    if (id === `${PREFIX}:category:identity`) {
      await interaction.reply(categoryPayload(
        "Identidade",
        "Defina como o produto se apresenta dentro deste servidor.",
        [
          button("open:identity", "Marca e universo", "🪪", ButtonStyle.Primary),
          button("open:bot_profile", "Perfil visual", "🖼️", ButtonStyle.Secondary)
        ]
      ));
      return true;
    }
    if (id === `${PREFIX}:category:appearance`) {
      await interaction.reply(categoryPayload(
        "Aparência",
        "Centralize cores, imagens e elementos visuais usados pelos sistemas.",
        [button("open:theme", "Paleta", "🎨", ButtonStyle.Primary), button("open:assets", "Imagens e emojis", "🖼️")]
      ));
      return true;
    }
    if (id === `${PREFIX}:category:systems`) {
      await interaction.reply(categoryPayload(
        "Sistemas",
        "Personalize nomenclaturas e escolha quais recursos ficam ativos.",
        [button("open:social", "Social", "📱"), button("open:economy", "Economia", "💰"), button("open:world", "Mundo", "🌐"), button("open:modules", "Módulos", "🧩", ButtonStyle.Primary)]
      ));
      return true;
    }
    if (id === `${PREFIX}:category:integrations`) {
      await interaction.reply(categoryPayload(
        "Integrações",
        "Vincule canais/cargos manualmente ou verifique somente a estrutura dos módulos que já estão ativos.",
        [button("open:channels", "Canais", "📁", ButtonStyle.Primary), button("open:roles", "Cargos", "👥"), button("structure:repair", "Reparar só ativos", "🩹", ButtonStyle.Secondary) ]
      ));
      return true;
    }
    if (id === `${PREFIX}:category:config`) {
      await interaction.reply(categoryPayload(
        "Configurações",
        "Ajustes avançados de linguagem e comportamento do servidor.",
        [
          button("open:commands", "Nomes dos comandos", "⌨️", ButtonStyle.Primary),
          button("open:replacements", "Substituições", "✏️", ButtonStyle.Secondary)
        ]
      ));
      return true;
    }
    if (id === `${PREFIX}:category:back`) {
      await interaction.update({ ...panelPayload(interaction.guildId), content: null, flags: undefined });
      return true;
    }
    if (id === `${PREFIX}:preview`) {
      await interaction.reply(previewPayload(interaction.guildId));
      return true;
    }

    if (id === `${PREFIX}:structure:repair`) {
      const status = await getInstallStatus(interaction.guild, { scope: "enabled" });
      const missing = status.roles.missing.length + status.channels.missing.length;
      await interaction.update({
        content: [
          "🩹 **Reparar somente módulos ativos**",
          "",
          "Isso **não ativa nenhum sistema novo**. Só recria recursos que estejam faltando nos módulos já ativados.",
          `Recursos que podem ser criados agora: **${missing}**.`,
          "",
          "Você ainda terá o botão **↩️ CTRL Z** na `/central` caso queira desfazer a última criação automática."
        ].join("\n"),
        embeds: [],
        components: [
          new ActionRowBuilder().addComponents(
            button("structure:repair:confirm", missing ? `Reparar ${missing}` : "Executar verificação", "🩹", ButtonStyle.Success),
            button("structure:repair:cancel", "Cancelar", "✖️", ButtonStyle.Secondary)
          )
        ]
      });
      return true;
    }

    if (id === `${PREFIX}:structure:repair:cancel`) {
      const payload = categoryPayload(
        "Integrações",
        "Vincule canais/cargos manualmente ou verifique somente a estrutura dos módulos que já estão ativos.",
        [button("open:channels", "Canais", "📁", ButtonStyle.Primary), button("open:roles", "Cargos", "👥"), button("structure:repair", "Reparar só ativos", "🩹", ButtonStyle.Secondary)]
      );
      await interaction.update({ ...payload, flags: undefined });
      return true;
    }

    if (id === `${PREFIX}:structure:repair:confirm`) {
      await interaction.deferUpdate();
      await interaction.editReply({ content: "🩹 Verificando somente os módulos ativos...", embeds: [], components: [] }).catch(() => null);
      try {
        const result = await repairServer(interaction.guild, { actorId: interaction.user.id });
        const created = result.roles.created.length + result.channels.created.length;
        const missing = result.status.roles.missing.length + result.status.channels.missing.length;
        if (created > 0) {
          supportDb.addUndoAction({
            guildId: interaction.guildId,
            operationId: result.operationId,
            actorId: interaction.user.id,
            actionType: "server.repair",
            label: "Reparo dos módulos ativos",
            payload: { scope: "enabled" }
          });
        }
        await interaction.editReply({
          content: [
            missing ? `⚠️ Verificação concluída com **${missing}** recurso(s) ainda ausente(s).` : "✅ Estrutura dos módulos ativos verificada.",
            `🆕 Criados agora: **${created}**`,
            created ? "↩️ Se não era isso que você queria, abra `/central` e use **CTRL Z**." : "Nenhum canal/cargo novo foi criado.",
            result.errors.length ? `\nFalhas: ${result.errors.slice(0, 5).join(" • ")}` : ""
          ].filter(Boolean).join("\n"),
          embeds: [],
          components: [new ActionRowBuilder().addComponents(button("category:back", "Voltar à central", "↩️", ButtonStyle.Secondary))]
        });
      } catch (error) {
        await interaction.editReply({ content: `❌ Não foi possível reparar a estrutura: ${error.message}`, embeds: [], components: [] });
      }
      return true;
    }

    if (id.startsWith(`${PREFIX}:module:enable:confirm:`)) {
      const key = id.slice(`${PREFIX}:module:enable:confirm:`.length);
      const option = MODULE_OPTIONS.find(([value]) => value === key);
      if (!option) return false;
      const label = option[1];

      await interaction.deferUpdate();
      await interaction.editReply({ content: `🧩 Ativando **${label}** e preparando somente os recursos desse sistema...`, embeds: [], components: [] }).catch(() => null);

      applyConfigChange(interaction, {
        modules: { [key]: true },
        moduleOptIn: { [key]: true }
      }, `module.enable.${key}`);

      try {
        const setupResult = await installModule(interaction.guild, key, { actorId: interaction.user.id });
        const created = setupResult.roles.created.length + setupResult.channels.created.length;
        const missing = setupResult.status.roles.missing.length + setupResult.status.channels.missing.length;

        supportDb.addUndoAction({
          guildId: interaction.guildId,
          operationId: setupResult.operationId,
          actorId: interaction.user.id,
          actionType: "module.enable",
          label: `Ativação do módulo ${label}`,
          payload: { moduleKey: key }
        });

        await interaction.editReply({
          ...modulesPayload(interaction.guildId),
          content: [
            `✅ **${label}** agora está ativo.`,
            created ? `🆕 Foram criados **${created}** recurso(s) exclusivos/necessários para esse sistema.` : "♻️ Nenhum recurso novo precisou ser criado.",
            missing ? `⚠️ Ainda existem **${missing}** recurso(s) ausente(s).` : null,
            "↩️ Mudou de ideia? Use **/central → CTRL Z** para desfazer esta ativação e os recursos criados por ela."
          ].filter(Boolean).join("\n")
        });
      } catch (error) {
        // Se o setup nem conseguiu iniciar (ex.: falta de permissão), não deixamos
        // o módulo marcado como ativo por engano.
        applyConfigChange(interaction, {
          modules: { [key]: false },
          moduleOptIn: { [key]: false }
        }, `module.enable.failed.${key}`);
        await interaction.editReply({
          ...modulesPayload(interaction.guildId),
          content: `❌ **${label}** não foi ativado porque a estrutura não pôde ser preparada: ${error.message}`
        });
      }
      return true;
    }

    if (id === `${PREFIX}:module:enable:cancel`) {
      await interaction.update({ ...modulesPayload(interaction.guildId), content: "✅ Nenhuma alteração foi feita.", flags: undefined });
      return true;
    }

    if (id.startsWith(`${PREFIX}:module:disable:confirm:`)) {
      const key = id.slice(`${PREFIX}:module:disable:confirm:`.length);
      const option = MODULE_OPTIONS.find(([value]) => value === key);
      if (!option) return false;
      const [, label] = option;
      await interaction.deferUpdate();
      try {
        const cleanup = await uninstallModuleResources(interaction.guild, key, { actorId: interaction.user.id });
        applyConfigChange(interaction, {
          modules: { [key]: false },
          moduleOptIn: { [key]: false }
        }, `module.disable.${key}`);
        const removed = Number(cleanup?.deleted?.length || 0);
        const preserved = Number(cleanup?.preserved?.length || 0) + Number(cleanup?.skipped?.length || 0);
        const errors = Number(cleanup?.errors?.length || 0);
        await interaction.editReply({
          ...modulesPayload(interaction.guildId),
          content: [
            `⏸️ **${label}** foi desativado.`,
            removed ? `🧹 **${removed}** recurso(s) automático(s) rastreado(s) foram removidos.` : "🧹 Nenhum recurso automático precisou ser removido.",
            preserved ? `🛡️ **${preserved}** recurso(s) foram preservados por segurança/reutilização.` : null,
            errors ? `⚠️ Houve **${errors}** aviso(s) durante a limpeza. Consulte os logs antes de apagar algo manualmente.` : null,
            "💾 Os dados do sistema foram mantidos para uma futura reativação."
          ].filter(Boolean).join("\n")
        });
      } catch (error) {
        await interaction.editReply({
          ...modulesPayload(interaction.guildId),
          content: `❌ Não foi possível desativar **${label}** com segurança: ${error.message}`
        });
      }
      return true;
    }

    if (id === `${PREFIX}:module:disable:cancel`) {
      await interaction.update({ ...modulesPayload(interaction.guildId), content: "✅ Desativação cancelada. Nenhuma alteração foi feita.", flags: undefined });
      return true;
    }

    if (id === `${PREFIX}:open:identity`) {
      await interaction.showModal(identityModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:bot_profile`) {
      await interaction.showModal(botProfileModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:social`) {
      await interaction.showModal(socialModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:economy`) {
      await interaction.showModal(economyModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:world`) {
      await interaction.showModal(worldModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:theme`) {
      await interaction.showModal(themeModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:assets`) {
      await interaction.showModal(assetsModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:replacements`) {
      await interaction.showModal(replacementsModal(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:commands`) {
      await interaction.reply(commandNamesPayload(interaction.guildId, interaction.client.commands));
      return true;
    }
    if (id === `${PREFIX}:command:reset:ask`) {
      await interaction.update({
        content: "⚠️ Isso vai restaurar **todos os nomes dos slash commands** deste servidor para o padrão Nexora (`/nexora-...`).",
        embeds: [],
        components: [
          new ActionRowBuilder().addComponents(
            button("command:reset:confirm", "Restaurar nomes", "♻️", ButtonStyle.Danger),
            button("open:commands:update", "Cancelar", "↩️", ButtonStyle.Secondary)
          )
        ]
      });
      return true;
    }
    if (id === `${PREFIX}:command:reset:confirm`) {
      resetGuildCommandNames(interaction.guildId);
      await syncAliases(interaction);
      await interaction.update({
        ...commandNamesPayload(interaction.guildId, interaction.client.commands),
        content: "✅ Todos os nomes dos comandos foram restaurados para o padrão Nexora e sincronizados.",
        flags: undefined
      });
      return true;
    }
    if (id === `${PREFIX}:open:commands:update`) {
      await interaction.update({
        ...commandNamesPayload(interaction.guildId, interaction.client.commands),
        flags: undefined
      });
      return true;
    }
    if (id === `${PREFIX}:open:channels`) {
      await interaction.reply(channelsPayload(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:roles`) {
      await interaction.reply(rolesPayload(interaction.guildId));
      return true;
    }
    if (id === `${PREFIX}:open:modules`) {
      await interaction.reply(modulesPayload(interaction.guildId));
      return true;
    }

    if (id === `${PREFIX}:police:structure:create`) {
      await createPoliceStructure(interaction);
      return true;
    }

    if (id === `${PREFIX}:police:structure:delete:start`) {
      await interaction.update(policeDeleteConfirmationPayload(interaction.guildId));
      return true;
    }

    if (id === `${PREFIX}:police:structure:delete:confirm`) {
      await deletePoliceStructure(interaction);
      return true;
    }

    if (id === `${PREFIX}:police:structure:delete:cancel`) {
      await interaction.update({
        ...channelsPayload(interaction.guildId),
        flags: undefined
      });
      return true;
    }

    if (id === `${PREFIX}:channel:create:start`) {
      await interaction.update({
        content: "➕ **Criar canal**\nPrimeiro escolha qual sistema/função esse canal vai representar.",
        components: [
          ...creatableChannelRows(interaction.guildId),
          new ActionRowBuilder().addComponents(button("channel:back", "Voltar", "↩️"))
        ]
      });
      return true;
    }

    if (id === `${PREFIX}:channel:permissions:start`) {
      const menus = configuredPostChannelRows(interaction.guildId);
      if (!menus.length) {
        await interaction.update({
          content: "📭 Ainda não existe nenhum canal de texto configurado para editar. Crie ou vincule um canal primeiro.",
          components: [new ActionRowBuilder().addComponents(button("channel:back", "Voltar", "↩️"))]
        });
        return true;
      }

      await interaction.update({
        content: "🔐 **Quem pode postar**\nEscolha o canal que você quer proteger/editar.",
        components: [
          ...menus,
          new ActionRowBuilder().addComponents(button("channel:back", "Voltar", "↩️"))
        ]
      });
      return true;
    }

    if (id === `${PREFIX}:channel:back`) {
      await interaction.update({
        ...channelsPayload(interaction.guildId),
        flags: undefined
      });
      return true;
    }

    if (id === `${PREFIX}:channel:create:no_roles`) {
      await finishChannelCreation(interaction, []);
      return true;
    }

    if (id === `${PREFIX}:channel:create:cancel`) {
      clearChannelDraft(interaction);
      await interaction.update({
        ...channelsPayload(interaction.guildId),
        flags: undefined
      });
      return true;
    }

    if (id.startsWith(`${PREFIX}:channel:permissions:none:`)) {
      const key = id.slice(`${PREFIX}:channel:permissions:none:`.length);
      if (!CREATABLE_CHANNEL_KEYS.has(key)) return false;
      await updateExistingPostingPermissions(interaction, key, []);
      return true;
    }

    if (id === `${PREFIX}:reset:ask`) {
      const row = new ActionRowBuilder().addComponents(
        button("reset:confirm:first", "Continuar", "⚠️", ButtonStyle.Danger),
        button("reset:cancel", "Cancelar", "↩️", ButtonStyle.Secondary)
      );

      await interaction.update({
        content: "⚠️ Isso restaurará a identidade e as configurações visuais padrão **somente deste servidor**. Canais já criados não serão apagados. Esta ação exige confirmação.",
        embeds: [],
        components: [row]
      });
      return true;
    }

    if (id === `${PREFIX}:reset:confirm:first`) {
      await interaction.update({
        content: [
          "**Confirmação final**",
          "",
          "A identidade, nomenclaturas, tema, módulos, canais e cargos salvos neste servidor voltarão ao padrão da plataforma.",
          "Os canais físicos já criados no Discord não serão excluídos."
        ].join("\n"),
        embeds: [],
        components: [
          new ActionRowBuilder().addComponents(
            button("reset:confirm", "Restaurar agora", "♻️", ButtonStyle.Danger),
            button("reset:cancel", "Cancelar", "↩️", ButtonStyle.Secondary)
          )
        ]
      });
      return true;
    }

    if (id === `${PREFIX}:reset:cancel`) {
      await interaction.update({ ...panelPayload(interaction.guildId), content: null });
      return true;
    }

    if (id === `${PREFIX}:reset:confirm`) {
      resetGuildConfig(interaction.guildId);
      await syncAliases(interaction);

      await interaction.guild.members.editMe({
        nick: null,
        avatar: null,
        reason: "Reset do /customizarbot"
      }).catch(() => null);

      await interaction.update({
        ...panelPayload(interaction.guildId),
        content: "✅ Customizações restauradas para o padrão."
      });
      return true;
    }

    return false;
  },

  async handleSelectMenu(interaction) {
    const id = String(interaction.customId || "");
    if (!id.startsWith(`${PREFIX}:`)) return false;

    const denied = requirePermission(interaction);
    if (denied) {
      await interaction.reply(ephemeral(denied));
      return true;
    }

    if (id.startsWith(`${PREFIX}:command:key:`)) {
      const baseName = String(interaction.values?.[0] || "").toLowerCase();
      if (!interaction.client.commands?.has(baseName)) return false;
      await interaction.showModal(commandNameModal(interaction.guildId, baseName));
      return true;
    }

    if (id.startsWith(`${PREFIX}:channel:create:key`)) {
      const key = interaction.values?.[0];
      if (!CREATABLE_CHANNEL_KEYS.has(key)) return false;
      await interaction.showModal(channelCreateModal(interaction.guildId, key));
      return true;
    }

    if (id === `${PREFIX}:channel:create:roles`) {
      await finishChannelCreation(interaction, interaction.values || []);
      return true;
    }

    if (id.startsWith(`${PREFIX}:channel:permissions:key`)) {
      const key = interaction.values?.[0];
      if (!CREATABLE_CHANNEL_KEYS.has(key)) return false;

      const cfg = getGuildConfig(interaction.guildId);
      const channelId = cfg.channels?.[key];
      if (!channelId) return false;

      const selector = postingRoleSelector(
        `${PREFIX}:channel:permissions:set:${key}`,
        "Selecione os cargos que podem postar"
      );

      await interaction.update({
        content: `🔐 Selecione os cargos que poderão **postar** em <#${channelId}>.\nAdministradores continuam podendo postar mesmo sem serem selecionados.`,
        components: [
          new ActionRowBuilder().addComponents(selector),
          new ActionRowBuilder().addComponents(
            button(`channel:permissions:none:${key}`, "Só administradores", "🔒", ButtonStyle.Secondary),
            button("channel:back", "Cancelar", "↩️", ButtonStyle.Secondary)
          )
        ]
      });
      return true;
    }

    if (id.startsWith(`${PREFIX}:channel:permissions:set:`)) {
      const key = id.slice(`${PREFIX}:channel:permissions:set:`.length);
      if (!CREATABLE_CHANNEL_KEYS.has(key)) return false;
      await updateExistingPostingPermissions(interaction, key, interaction.values || []);
      return true;
    }

    if (id === `${PREFIX}:channel:key` || id.startsWith(`${PREFIX}:channel:key:`)) {
      const key = interaction.values?.[0];
      if (!CHANNEL_OPTIONS.some(([value]) => value === key)) return false;

      const selector = new ChannelSelectMenuBuilder()
        .setCustomId(`${PREFIX}:channel:set:${key}`)
        .setPlaceholder("Selecione o canal")
        .setMinValues(1)
        .setMaxValues(1)
        .addChannelTypes(
          ChannelType.GuildText,
          ChannelType.GuildAnnouncement,
          ChannelType.GuildForum,
          ChannelType.GuildVoice,
          ChannelType.GuildStageVoice,
          ChannelType.GuildCategory
        );

      await interaction.update({
        content: `📁 Agora selecione o canal para **${CHANNEL_OPTIONS.find(([value]) => value === key)?.[1] || key}**.`,
        components: [new ActionRowBuilder().addComponents(selector)]
      });
      return true;
    }

    if (id.startsWith(`${PREFIX}:channel:set:`)) {
      const key = id.slice(`${PREFIX}:channel:set:`.length);
      const channelId = interaction.values?.[0];
      if (!CHANNEL_OPTIONS.some(([value]) => value === key) || !channelId) return false;

      applyConfigChange(interaction, {
        channels: CENTRALIZED_LOG_OPTION_KEYS.has(key)
          ? unifiedLogChannelPatch(channelId)
          : { [key]: channelId }
      });

      await interaction.update({
        content: `✅ Canal configurado: <#${channelId}>.`,
        components: []
      });
      return true;
    }

    if (id === `${PREFIX}:role:key` || id.startsWith(`${PREFIX}:role:key:`)) {
      const key = interaction.values?.[0];
      if (!ROLE_OPTIONS.some(([value]) => value === key)) return false;

      const selector = new RoleSelectMenuBuilder()
        .setCustomId(`${PREFIX}:role:set:${key}`)
        .setPlaceholder("Selecione o cargo")
        .setMinValues(1)
        .setMaxValues(1);

      await interaction.update({
        content: `👥 Agora selecione o cargo para **${ROLE_OPTIONS.find(([value]) => value === key)?.[1] || key}**.`,
        components: [new ActionRowBuilder().addComponents(selector)]
      });
      return true;
    }

    if (id.startsWith(`${PREFIX}:role:set:`)) {
      const key = id.slice(`${PREFIX}:role:set:`.length);
      const roleId = interaction.values?.[0];
      if (!ROLE_OPTIONS.some(([value]) => value === key) || !roleId) return false;

      applyConfigChange(interaction, {
        roles: { [key]: roleId }
      });

      await interaction.update({
        content: `✅ Cargo configurado: <@&${roleId}>.`,
        components: []
      });
      return true;
    }

    if (id === `${PREFIX}:module:toggle`) {
      const key = interaction.values?.[0];
      if (!MODULE_OPTIONS.some(([value]) => value === key)) return false;

      const cfg = getGuildConfig(interaction.guildId);
      const activeNow = cfg.modules?.[key] === true && cfg.moduleOptIn?.[key] === true;
      const next = !activeNow;
      const label = MODULE_OPTIONS.find(([value]) => value === key)?.[1] || key;

      if (next) {
        const status = await getInstallStatus(interaction.guild, { scope: "module", moduleKey: key });
        const missingRoles = status.roles.missing.length;
        const missingChannels = status.channels.missing.length;
        const missing = missingRoles + missingChannels;

        await interaction.update({
          content: [
            `🧩 **Ativar ${label}?**`,
            "",
            `Este sistema precisa de **${missing}** recurso(s) que ainda não existem:`,
            `👥 Cargos: **${missingRoles}** • 📁 Canais/categorias: **${missingChannels}**`,
            missing ? "Se confirmar, o Nexora criará **somente os recursos deste módulo**." : "A estrutura já existe; confirmar apenas libera o módulo.",
            "",
            "Nada será criado antes da sua confirmação. Depois, **/central → CTRL Z** pode desfazer a ativação."
          ].join("\n"),
          embeds: [],
          components: [
            new ActionRowBuilder().addComponents(
              button(`module:enable:confirm:${key}`, `Ativar ${label}`.slice(0, 80), "✅", ButtonStyle.Success),
              button("module:enable:cancel", "Cancelar", "✖️", ButtonStyle.Secondary)
            )
          ]
        });
        return true;
      }

      const status = await getInstallStatus(interaction.guild, { scope: "module", moduleKey: key });
      const tracked = Number(status?.roles?.found?.length || 0) + Number(status?.channels?.found?.length || 0);
      await interaction.update({
        content: [
          `⏸️ **Desativar ${label}?**`,
          "",
          "Os dados do sistema serão preservados.",
          tracked ? `O Nexora vai revisar **${tracked}** recurso(s) ligado(s) ao módulo e remover apenas os recursos automáticos rastreados que forem seguros para apagar.` : "Nenhum recurso automático rastreado foi encontrado para este módulo.",
          "Canais/cargos reutilizados, personalizados ou com conteúdo relevante são preservados.",
          "",
          "Você poderá reativar o módulo depois sem perder o histórico."
        ].join("\n"),
        embeds: [],
        components: [new ActionRowBuilder().addComponents(
          button(`module:disable:confirm:${key}`, `Desativar ${label}`.slice(0, 80), "⏸️", ButtonStyle.Danger),
          button("module:disable:cancel", "Cancelar", "✖️", ButtonStyle.Secondary)
        )]
      });
      return true;
    }

    return false;
  },

  async handleModal(interaction) {
    const id = String(interaction.customId || "");
    if (!id.startsWith(`${PREFIX}:modal:`)) return false;

    const denied = requirePermission(interaction);
    if (denied) {
      await interaction.reply(ephemeral(denied));
      return true;
    }

    try {
      if (id.startsWith(`${PREFIX}:modal:command-name:`)) {
        const baseName = id.slice(`${PREFIX}:modal:command-name:`.length).toLowerCase();
        const requested = modalValue(interaction, "commandName");
        const validation = validateCommandRename(
          interaction.guildId,
          interaction.client.commands,
          baseName,
          requested
        );

        if (!validation.ok) {
          await interaction.reply(ephemeral(`❌ ${validation.error}`));
          return true;
        }

        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }

        setGuildCommandName(
          interaction.guildId,
          validation.base,
          validation.publicName
        );

        const synced = await syncAliases(interaction);
        const restored = validation.base === validation.publicName;

        await interaction.editReply({ content: [
          restored
            ? `✅ O comando voltou ao nome original: **/${validation.base}**.`
            : `✅ **/${validation.base}** agora aparece como **/${validation.publicName}** neste servidor.`,
          synced
            ? "A lista de slash commands já foi sincronizada com o Discord."
            : "⚠️ O nome foi salvo, mas a sincronização com o Discord falhou. Reinicie o bot para tentar novamente."
        ].join("\n") });
        return true;
      }

      if (id.startsWith(`${PREFIX}:modal:channel-create:`)) {
        const key = id.slice(`${PREFIX}:modal:channel-create:`.length);
        if (!CREATABLE_CHANNEL_KEYS.has(key)) return false;

        const cfg = getGuildConfig(interaction.guildId);
        const prettyName = dynamicChannelLabel(cfg, key);
        const name = normalizeChannelName(
          modalValue(interaction, "channelName"),
          normalizeChannelName(prettyName, "canal-rp")
        );
        const topic = modalValue(interaction, "channelTopic").slice(0, 1024);

        setChannelDraft(interaction, {
          key,
          name,
          topic,
          prettyName
        });

        const roleSelector = postingRoleSelector(
          `${PREFIX}:channel:create:roles`,
          "Selecione os cargos que podem postar"
        );

        await interaction.reply(ephemeral([
          `📝 Canal: **#${name}**`,
          `🔗 Função: **${prettyName}**`,
          "",
          "Agora selecione os cargos que terão acesso de publicação/gestão nesse recurso.",
          "Se quiser manter apenas administradores/gerência, use o botão **Só administradores**."
        ].join("\n"), {
          components: [
            new ActionRowBuilder().addComponents(roleSelector),
            new ActionRowBuilder().addComponents(
              button("channel:create:no_roles", "Só administradores", "🔒", ButtonStyle.Secondary),
              button("channel:create:cancel", "Cancelar", "✖️", ButtonStyle.Danger)
            )
          ]
        }));
        return true;
      }

      if (id === `${PREFIX}:modal:identity`) {
        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }

        applyConfigChange(interaction, {
          identity: {
            botNickname: modalValue(interaction, "botNickname"),
            brandName: modalValue(interaction, "brandName") || "Sua comunidade",
            schoolName: modalValue(interaction, "schoolName") || "Seu universo",
            footer: modalValue(interaction, "footer")
          }
        });

        let profileMessage = "";
        try {
          const profileResult = await applyGuildBotProfile(interaction.guild, { only: ["nickname"] });
          if (profileResult?.warnings?.length) {
            profileMessage = ` ⚠️ ${profileResult.warnings.join(" • ")}`;
          } else {
            profileMessage = " O nome do bot também foi aplicado neste servidor.";
          }
        } catch (error) {
          profileMessage = ` As configurações foram salvas, mas o nome do bot não pôde ser atualizado: ${error.message}`;
        }

        await interaction.editReply({ content: `✅ Identidade salva.${profileMessage}` });
        return true;
      }

      if (id === `${PREFIX}:modal:bot_profile`) {
        const avatarUrl = modalValue(interaction, "avatarUrl").trim();
        const bannerUrl = modalValue(interaction, "bannerUrl").trim();
        const bio = modalValue(interaction, "bio").trim();
        const validSource = value => !value || /^https?:\/\//i.test(value);

        if (!validSource(avatarUrl) || !validSource(bannerUrl)) {
          await interaction.reply(ephemeral("❌ Avatar e banner precisam ser uma URL `http(s)` ou um link de mensagem do Discord contendo a imagem."));
          return true;
        }

        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }

        applyConfigChange(interaction, {
          identity: { avatarUrl, bannerUrl, bio }
        });

        let profileMessage = "";
        try {
          const profileResult = await applyGuildBotProfile(interaction.guild, { only: ["avatar", "banner", "bio"] });
          const applied = [];
          if (profileResult?.avatarApplied) applied.push("avatar");
          if (profileResult?.bannerApplied) applied.push("banner");
          if (profileResult?.bioApplied) applied.push("bio");

          if (profileResult?.warnings?.length) {
            profileMessage = `${applied.length ? ` Aplicado: **${applied.join(", ")}**.` : ""} ⚠️ ${profileResult.warnings.join(" • ")}`;
          } else {
            profileMessage = " Avatar, banner e bio foram atualizados neste servidor.";
          }
        } catch (error) {
          profileMessage = ` As configurações foram salvas, mas o perfil visual não pôde ser atualizado: ${error.message}`;
        }

        await interaction.editReply({ content: `✅ Perfil visual salvo.${profileMessage}` });
        return true;
      }

      if (id === `${PREFIX}:modal:social`) {
        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }
        applyConfigChange(interaction, {
          labels: {
            social: modalValue(interaction, "social"),
            microblog: modalValue(interaction, "microblog"),
            match: modalValue(interaction, "match"),
            missions: modalValue(interaction, "missions"),
            mission: modalValue(interaction, "mission")
          }
        });
        await syncAliases(interaction);
        await interaction.editReply({ content: "✅ Nomes de social e missões atualizados. Os slash commands do servidor também foram sincronizados." });
        return true;
      }

      if (id === `${PREFIX}:modal:economy`) {
        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }
        applyConfigChange(interaction, {
          labels: {
            academicPoints: modalValue(interaction, "academicPoints"),
            delinquentPoints: modalValue(interaction, "delinquentPoints"),
            currency: modalValue(interaction, "currency"),
            reputation: modalValue(interaction, "reputation")
          }
        });
        await syncAliases(interaction);
        await interaction.editReply({ content: "✅ Nomes de pontos/economia atualizados." });
        return true;
      }

      if (id === `${PREFIX}:modal:world`) {
        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }
        applyConfigChange(interaction, {
          labels: {
            territories: modalValue(interaction, "territories"),
            gangs: modalValue(interaction, "gangs"),
            clubs: modalValue(interaction, "clubs"),
            classes: modalValue(interaction, "classes"),
            events: modalValue(interaction, "events")
          }
        });
        await syncAliases(interaction);
        await interaction.editReply({ content: "✅ Nomes do mundo atualizados." });
        return true;
      }

      if (id === `${PREFIX}:modal:theme`) {
        const primary = normalizeHex(modalValue(interaction, "primary"), null);
        const secondary = normalizeHex(modalValue(interaction, "secondary"), null);
        const success = normalizeHex(modalValue(interaction, "success"), null);
        const warning = normalizeHex(modalValue(interaction, "warning"), null);
        const error = normalizeHex(modalValue(interaction, "error"), null);

        if (!primary || !secondary || !success || !warning || !error) {
          await interaction.reply(ephemeral("❌ Use cores no formato HEX, por exemplo `#5865F2`."));
          return true;
        }

        applyConfigChange(interaction, { theme: { primary, secondary, success, warning, error } });
        await interaction.reply(ephemeral("✅ Paleta visual atualizada para este servidor."));
        return true;
      }

      if (id === `${PREFIX}:modal:assets`) {
        const validUrl = value => !value || /^https?:\/\//i.test(value);
        const logoUrl = modalValue(interaction, "logoUrl");
        const bannerUrl = modalValue(interaction, "bannerUrl");
        const thumbnailUrl = modalValue(interaction, "thumbnailUrl");
        if (![logoUrl, bannerUrl, thumbnailUrl].every(validUrl)) {
          await interaction.reply(ephemeral("❌ As imagens precisam usar URLs `http://` ou `https://`."));
          return true;
        }
        applyConfigChange(interaction, {
          theme: {
            logoUrl,
            bannerUrl,
            thumbnailUrl,
            currencyEmoji: modalValue(interaction, "currencyEmoji"),
            pointsEmoji: modalValue(interaction, "pointsEmoji")
          }
        });
        await interaction.reply(ephemeral("✅ Recursos visuais atualizados."));
        return true;
      }

      if (id === `${PREFIX}:modal:replacements`) {
        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }
        const replacements = parseReplacements(modalValue(interaction, "replacements"));
        applyConfigChange(interaction, { replacements });
        await syncAliases(interaction);
        await interaction.editReply({ content: `✅ ${Object.keys(replacements).length} substituição(ões) personalizada(s) salva(s).` });
        return true;
      }
    } catch (error) {
      console.error("[customizarobot] Erro no modal:", error);
      const message = `❌ Não foi possível salvar: ${error.message}`;
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: message }).catch(() => null);
      } else {
        await interaction.reply(ephemeral(message)).catch(() => null);
      }
      return true;
    }

    return false;
  }
};
