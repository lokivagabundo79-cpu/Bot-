const HIDDEN_FROM_SLASH = new Set([
  // Núcleo/configuração: agora ficam dentro de /central ou /staff.
  "setup",
  "customizarobot",
  "seguranca",
  "auditoria",
  "bot",
  "compras",

  // Ferramentas internas/administrativas. Kurogram Admin/Likes ficam visíveis também como slash por pedido da operação.
  "aprovacao",
  "automissoes",
  "deletar",
  "equilibrar",
  "fichas",
  "kuroxadmin",
  "painel",
  "pontuar",
  "ranking-dislikes",
  "vip-configurar",

  // Brincadeiras foram reunidas em /interacao.
  "amaldicoar",
  "bença",
  "jogar-tomate",
  "rato-frito"
]);

const STAFF_TOOLS = Object.freeze([
  {
    command: "customizarbot",
    label: "Personalizar Nexora",
    emoji: "🎨",
    category: "config",
    description: "Nome, visual, canais, cargos, módulos e identidade."
  },
  {
    command: "seguranca",
    label: "Segurança avançada",
    emoji: "🛡️",
    category: "config",
    description: "Anti-Nuke, Anti-Raid, Anti-Link, backups e lockdown."
  },
  {
    command: "auditoria",
    label: "Auditoria da Staff",
    emoji: "🔎",
    category: "config",
    description: "Ações administrativas, falhas e histórico da equipe."
  },
  {
    command: "painel",
    label: "Criador de painéis",
    emoji: "🧱",
    category: "config",
    description: "Crie painéis personalizados sem poluir os slash commands."
  },
  {
    command: "aprovacao",
    label: "Aprovações / Whitelist",
    emoji: "✅",
    category: "rp",
    description: "Aprovar, reprovar e consultar pendências."
  },
  {
    command: "fichas",
    label: "Administração de fichas",
    emoji: "📚",
    category: "rp",
    description: "Sincronizar, atualizar, histórico e canal oficial."
  },
  {
    command: "automissoes",
    label: "Missões automáticas",
    emoji: "🎯",
    category: "rp",
    description: "Rotação automática e geração manual do quadro."
  },
  {
    command: "equilibrar",
    label: "Equilibrar turmas",
    emoji: "🎓",
    category: "rp",
    description: "Redistribuição administrativa de alunos."
  },
  {
    command: "rpstatus",
    label: "Status do RP",
    emoji: "🎭",
    category: "rp",
    description: "Controle do status do palco/canal de RP."
  },
  {
    command: "kurogram-admin",
    label: "Admin da rede social",
    emoji: "📱",
    category: "social",
    description: "Painel administrativo da rede social."
  },
  {
    command: "kurogram-likes",
    label: "Likes / seguidores",
    emoji: "❤️",
    category: "social",
    description: "Editar métricas e perfis da rede social."
  },
  {
    command: "kuroxadmin",
    label: "Admin do microblog",
    emoji: "🗯️",
    category: "social",
    description: "Administração do microblog e métricas."
  },
  {
    command: "ranking-dislikes",
    label: "Ranking de dislikes",
    emoji: "👎",
    category: "social",
    description: "Consulta administrativa do ranking de dislikes."
  },
  {
    command: "vip-configurar",
    label: "Configurar VIP",
    emoji: "💎",
    category: "economy",
    description: "Cargo, bônus, preço, duração e painel VIP."
  },
  {
    command: "deletar",
    label: "Limpeza de dados",
    emoji: "🗑️",
    category: "danger",
    description: "Ferramentas de exclusão administrativa. Use com cuidado."
  }
]);

const STAFF_TOOL_BY_COMMAND = new Map(
  STAFF_TOOLS.map(item => [item.command, item])
);

function isSlashVisible(commandName) {
  const name = String(commandName || "").toLowerCase();
  if (!name) return false;
  return !HIDDEN_FROM_SLASH.has(name);
}

function getStaffTool(commandName) {
  return STAFF_TOOL_BY_COMMAND.get(String(commandName || "").toLowerCase()) || null;
}

module.exports = {
  HIDDEN_FROM_SLASH,
  STAFF_TOOLS,
  isSlashVisible,
  getStaffTool
};
