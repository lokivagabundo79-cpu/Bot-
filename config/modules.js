const MODULE_CATALOG = Object.freeze([
  { key: "social", label: "Rede social", webLabel: "Social", emoji: "📱", icon: "📸", category: "Comunidade", description: "Perfis, publicações, comentários e seguidores.", marketplace: true, defaultEnabled: false },
  { key: "microblog", label: "Microblog", webLabel: "Microblog", emoji: "🗯️", icon: "🗯️", category: "Comunidade", description: "Postagens rápidas, interações e tendências.", marketplace: true, defaultEnabled: false },
  { key: "match", label: "Matches", webLabel: "Matches", emoji: "💕", icon: "💞", category: "Comunidade", description: "Perfis, curtidas e combinações entre membros.", marketplace: true, defaultEnabled: false },
  { key: "missions", label: "Missões", webLabel: "Missões", emoji: "🎯", icon: "🎯", category: "RP", description: "Quadro, contratos, recompensas e rotações.", marketplace: true, defaultEnabled: false },
  { key: "points", label: "Pontos", webLabel: "Pontos", emoji: "⭐", icon: "⭐", category: "RP", description: "Progressão e pontuação dos membros.", marketplace: true, defaultEnabled: false },
  { key: "economy", label: "Economia", webLabel: "Economia", emoji: "💴", icon: "💴", category: "RP", description: "Carteira, pagamentos, extratos e ranking.", marketplace: true, defaultEnabled: false },
  { key: "business", label: "Empresas", webLabel: "Empresas", emoji: "🏢", icon: "🏪", category: "RP", description: "Caixas, funcionários e operações comerciais.", marketplace: true, defaultEnabled: false },
  { key: "territories", label: "Territórios", webLabel: "Territórios", emoji: "🗺️", icon: "🗺️", category: "RP", description: "Locais, contratos, sócios e propriedades.", marketplace: true, defaultEnabled: false },
  { key: "gangs", label: "Gangues", webLabel: "Gangues", emoji: "🏴", icon: "🐉", category: "RP", description: "Sistema legado de gangues. Migre para Organizações para gestão unificada.", marketplace: true, defaultEnabled: false, legacy: true, supersededBy: "organizations" },
  { key: "clubs", label: "Clubes", webLabel: "Clubes & Propostas", emoji: "🏫", icon: "🎭", category: "RP", description: "Propostas da Staff e catálogo oficial de clubes com identidade visual.", marketplace: true, defaultEnabled: false },
  { key: "journalism", label: "Jornalismo", webLabel: "Nexora News", emoji: "📰", icon: "📰", category: "Comunidade", description: "Redação editorial, revisão de matérias e publicação no Discord.", marketplace: true, defaultEnabled: false },
  { key: "sports", label: "Ranking de Atletas", webLabel: "Ranking de Atletas", emoji: "🏆", icon: "🏆", category: "RP", description: "Atletas, modalidades, competições e temporadas com pontuação auditável.", marketplace: true, defaultEnabled: false },
  { key: "classes", label: "Turmas", webLabel: "Turmas", emoji: "🎓", icon: "🏫", category: "RP", description: "Turmas, boletins, progressão escolar e distribuição.", marketplace: true, defaultEnabled: false },
  { key: "medical", label: "Atendimento", webLabel: "Enfermaria", emoji: "🏥", icon: "🩺", category: "RP", description: "Prontuários, atendimentos e enfermaria.", marketplace: true, defaultEnabled: false },
  { key: "police", label: "Polícia", webLabel: "Polícia", emoji: "🚔", icon: "🚓", category: "RP", description: "Boletins, prisões, multas e apreensões.", marketplace: true, defaultEnabled: false },
  { key: "giveaways", label: "Sorteios", webLabel: "Sorteios", emoji: "🎁", icon: "🎁", category: "Comunidade", description: "Sorteios com participação e vencedores.", marketplace: true, defaultEnabled: false },
  { key: "events", label: "Eventos", webLabel: "Eventos", emoji: "📅", icon: "📅", category: "Comunidade", description: "Eventos, agendamentos e controle do status do RP.", marketplace: true, defaultEnabled: false },
  { key: "suggestions", label: "Sugestões", webLabel: "Sugestões", emoji: "💡", icon: "💡", category: "Comunidade", description: "Painel de sugestões e revisão da Staff.", marketplace: true, defaultEnabled: false },
  { key: "warnings", label: "Advertências", webLabel: "Advertências", emoji: "⚠️", icon: "⚠️", category: "Staff", description: "Advertências, denúncias e histórico disciplinar.", marketplace: true, defaultEnabled: false },
  { key: "punishments", label: "Punições", webLabel: "Punições", emoji: "🔨", icon: "🔨", category: "Staff", description: "Punições temporárias ou permanentes com fórum, evidências, DM, histórico e expiração automática.", marketplace: true, defaultEnabled: false },
  { key: "reports", label: "Denúncias", webLabel: "Denúncias", emoji: "🚨", icon: "🚨", category: "Staff", description: "Painel público para denúncias de players, análise privada da Staff, evidências, decisões e integração com punições.", marketplace: true, defaultEnabled: false },
  { key: "approvals", label: "Aprovações", webLabel: "Aprovações", emoji: "✅", icon: "✅", category: "Staff", description: "Whitelist e decisões de aprovação.", marketplace: true, defaultEnabled: false },
  { key: "reputation", label: "Reputação", webLabel: "Reputação", emoji: "🔥", icon: "🏆", category: "RP", description: "Reputação, conquistas e títulos personalizados.", marketplace: true, defaultEnabled: false },
  { key: "vip", label: "VIP", webLabel: "VIP", emoji: "💎", icon: "💎", category: "Comercial", description: "Cargo VIP, bônus de pontos e central exclusiva.", marketplace: true, defaultEnabled: false },
  { key: "characters", label: "Fichas & Perfis", webLabel: "Fichas & Whitelist", emoji: "📜", icon: "🪪", category: "RP", description: "Perfil, fichas, personagens, whitelist e diário de RP.", marketplace: true, defaultEnabled: false },
  { key: "tickets", label: "Tickets", webLabel: "Tickets", emoji: "🎫", icon: "🎫", category: "Staff", description: "Atendimento privado, painel e logs de suporte.", marketplace: true, defaultEnabled: false },
  { key: "teams", label: "Times", webLabel: "Times", emoji: "🏆", icon: "🛡️", category: "RP", description: "Equipes, convites, elenco, aprovação e catálogo.", marketplace: true, defaultEnabled: false },
  { key: "organizations", label: "Organizações", webLabel: "Organizações", emoji: "🛡️", icon: "🏴", category: "RP", description: "Gangues, grupos, clubes, raças, facções, membros, recrutamento, mídia e missões em uma única central.", marketplace: true, defaultEnabled: false },
  { key: "commerce", label: "Loja & Vendas", webLabel: "Loja & Vendas", emoji: "🛒", icon: "🛒", category: "Comercial", description: "Produtos, estoque, cupons, pedidos, avaliações e entrega de cargos.", marketplace: true, defaultEnabled: false },
  { key: "community", label: "Comunidade & XP", webLabel: "Comunidade & XP", emoji: "🌟", icon: "🌟", category: "Comunidade", description: "Níveis, XP por atividade, ranking e recompensa diária.", marketplace: true, defaultEnabled: false },
  { key: "automations", label: "Automações", webLabel: "Automações", emoji: "⚡", icon: "⚡", category: "Automação", description: "Gatilhos de entrada/mensagem com ações de mensagem e cargos.", marketplace: true, defaultEnabled: false },
  { key: "activity", label: "Monitor de Atividade", webLabel: "Atividade & Inatividade", emoji: "👤", icon: "👤", category: "Comunidade", description: "Inatividade por membro, última mensagem, presença, filtros e ausências justificadas.", marketplace: true, defaultEnabled: false },
  { key: "security", label: "Segurança", webLabel: "Segurança", emoji: "🛡️", icon: "🛡️", category: "Segurança", description: "Anti-nuke, anti-raid, links suspeitos, backups e logs.", marketplace: true, defaultEnabled: true },

  // Sistemas auxiliares: fazem parte do runtime, mas não poluem o marketplace principal.
  { key: "interactions", label: "Interações", webLabel: "Interações", emoji: "🎭", icon: "🎭", category: "Comunidade", description: "Brincadeiras e interações leves da comunidade.", marketplace: false, defaultEnabled: true },
  { key: "welcome", label: "Boas-vindas & Saída", webLabel: "Boas-vindas", emoji: "👋", icon: "👋", category: "Comunidade", description: "Mensagens automáticas de entrada e saída.", marketplace: false, defaultEnabled: true }
]);

const MODULE_KEYS = Object.freeze(MODULE_CATALOG.map(item => item.key));
const MARKETPLACE_MODULES = Object.freeze(MODULE_CATALOG.filter(item => item.marketplace !== false));
const MODULE_BY_KEY = Object.freeze(Object.fromEntries(MODULE_CATALOG.map(item => [item.key, item])));
const MODULE_LABELS = Object.freeze(Object.fromEntries(MODULE_CATALOG.map(item => [item.key, item.webLabel || item.label])));
const MODULE_DEFAULTS = Object.freeze(Object.fromEntries(MODULE_CATALOG.map(item => [item.key, item.defaultEnabled === true])));

const COMMAND_MODULE_MAP = Object.freeze({
  agendar: "events",
  banimento: "warnings",
  banimentos: "warnings",
  boletim: "classes",
  conquistas: "reputation",
  delinquente: "points",
  lider: "clubs",
  status: "points",
  titulo: "reputation",

  kurogram: "social",
  "kurogram-likes": "social",
  "kurogram-admin": "social",
  kurogramplus: "social",
  "ranking-dislikes": "social",
  kurox: "microblog",
  kuroxadmin: "microblog",
  kuromatch: "match",

  missoes: "missions",
  automissoes: "missions",
  pontos: "points",
  pontuar: "points",
  ranking: "points",
  economia: "economy",
  empresa: "business",
  territorios: "territories",
  territorio: "territories",
  gangue: "gangs",
  clubes: "clubs",
  clube: "clubs",
  jornalismo: "journalism",
  "ranking-atletas": "sports",
  turmas: "classes",
  equilibrar: "classes",
  atendimento: "medical",
  ticket: "tickets",
  policia: "police",
  multa: "police",
  sorteio: "giveaways",
  eventos: "events",
  rpstatus: "events",
  sugestoes: "suggestions",
  advertencia: "warnings",
  punir: "punishments",
  denuncia: "reports",
  aprovacao: "approvals",
  reputacao: "reputation",
  vip: "vip",
  perfil: "characters",
  ficha: "characters",
  fichas: "characters",
  diario: "characters",
  time: "teams",
  times: "teams",
  "organizacoes": "organizations",
  loja: "commerce",
  comunidade: "community",

  interacao: "interactions",
  amaldicoar: "interactions",
  "bença": "interactions",
  benca: "interactions",
  "jogar-tomate": "interactions",
  "rato-frito": "interactions",

  seguranca: "security"
});

const CORE_COMMANDS = Object.freeze(new Set([
  "ajuda",
  "central",
  "staff",
  "start",
  "customizarbot",
  "customizarobot",
  "setup",
  "bot",
  "auditoria",
  "painel",
  "deletar",
  "compras",
  "boasvindas",
  "vip-configurar",
  "mensagem",
  "mensagem-canal",
  "celular"
]));

function getModuleDefinition(key) {
  return MODULE_BY_KEY[String(key || "")] || null;
}

function getCommandModule(commandName) {
  return COMMAND_MODULE_MAP[String(commandName || "").toLowerCase()] || null;
}

module.exports = {
  MODULE_CATALOG,
  MODULE_KEYS,
  MARKETPLACE_MODULES,
  MODULE_BY_KEY,
  MODULE_LABELS,
  MODULE_DEFAULTS,
  COMMAND_MODULE_MAP,
  CORE_COMMANDS,
  getModuleDefinition,
  getCommandModule
};
