const GROUPS = [
  {
    key: 'points',
    label: '🏆 Pontos',
    description: 'Controle da pontuação escolar.',
    permissions: [
      { key: 'points.add', label: 'Adicionar pontos', description: 'Permite usar /pontos adicionar.' },
      { key: 'points.mass', label: 'Pontuar em massa', description: 'Permite /pontos massa e /pontuar massa.' },
      { key: 'points.remove', label: 'Remover pontos', description: 'Permite retirar pontos de alunos.' },
      { key: 'points.set', label: 'Definir total de pontos', description: 'Permite definir manualmente o total.' }
    ]
  },
  {
    key: 'school',
    label: '🎓 Escola & RP',
    description: 'Ferramentas acadêmicas e de organização do RP.',
    permissions: [
      { key: 'school.manage', label: 'Gerenciar escola', description: 'Boletim, progressão e ações escolares da equipe.' },
      { key: 'rpstatus.manage', label: 'Alterar status do RP', description: 'Permite definir ON RP, LIVRE e OFF RP pelo /rpstatus.' },
      { key: 'warnings.manage', label: 'Gerenciar advertências', description: 'Aplicar, consultar e remover advertências de terceiros.' },
      { key: 'missions.manage', label: 'Gerenciar missões', description: 'Criar, revisar, aprovar e administrar missões.' },
      { key: 'characters.manage', label: 'Gerenciar fichas', description: 'Gerenciar fichas e personagens.' },
      { key: 'approvals.manage', label: 'Gerenciar aprovações', description: 'Aprovar e recusar whitelist/aprovações.' },
      { key: 'events.manage', label: 'Gerenciar eventos', description: 'Criar e administrar eventos.' }
    ]
  },
  {
    key: 'world',
    label: '🌎 Mundo & Sistemas',
    description: 'Sistemas de mundo, economia e equipes.',
    permissions: [
      { key: 'world.manage', label: 'Gangues & territórios', description: 'Gerenciar gangues, organizações e territórios.' },
      { key: 'police.manage', label: 'Polícia', description: 'Gerenciar prisão, multas e recursos policiais.' },
      { key: 'economy.manage', label: 'Economia', description: 'Administrar dinheiro e transações da economia.' },
      { key: 'vip.manage', label: 'Configurar VIP', description: 'Alterar cargo, bônus e painel VIP.' },
      { key: 'teams.manage', label: 'Gerenciar times', description: 'Administrar times/equipes cadastradas.' },
      { key: 'clubs.manage', label: 'Gerenciar clubes', description: 'Abrir e administrar o painel de qualquer clube, cadastrar/remover clubes e gerenciar seus membros.' },
      { key: 'kurogram.manage', label: 'Administrar rede social', description: 'Ações administrativas do Kurogram/rede social.' }
    ]
  },
  {
    key: 'operations',
    label: '🛡️ Operação & Moderação',
    description: 'Permissões operacionais do servidor.',
    permissions: [
      { key: 'tickets.manage', label: 'Gerenciar tickets', description: 'Atender, assumir, fechar e moderar tickets.' },
      { key: 'messages.send', label: 'Enviar mensagens pelo Nexora', description: 'Usar /mensagem para publicar embeds no servidor.' },
      { key: 'security.manage', label: 'Gerenciar segurança', description: 'Alterar Anti-Nuke, Anti-Raid, Anti-Link e proteções.', critical: true },
      { key: 'punishments.manage', label: 'Gerenciar punições', description: 'Registrar, editar, adicionar evidências e revogar punições pelo /punir e pelo fórum.' },
      { key: 'reports.manage', label: 'Gerenciar denúncias', description: 'Assumir, analisar, pedir evidências, decidir e encerrar denúncias de players.' },
      { key: 'moderation.manage', label: 'Moderação avançada', description: 'Ações de banimentos e ferramentas administrativas de moderação.', critical: true }
    ]
  }
];

const PERMISSIONS = GROUPS.flatMap(group => group.permissions.map(permission => ({ ...permission, group: group.key })));
const PERMISSION_KEYS = PERMISSIONS.map(permission => permission.key);
const CRITICAL_KEYS = PERMISSIONS.filter(permission => permission.critical).map(permission => permission.key);

const PRESETS = {
  interviewer: {
    label: '🎙️ Entrevistador',
    description: 'Análise de whitelist: abrir o painel, revisar, aprovar e recusar fichas.',
    permissions: ['approvals.manage']
  },
  professor: {
    label: '🍎 Professor',
    description: 'Pontuação de alunos e ferramentas escolares básicas.',
    permissions: ['points.add', 'points.mass', 'school.manage']
  },
  moderator: {
    label: '🔧 Moderador',
    description: 'Advertências, tickets e moderação.',
    permissions: ['warnings.manage', 'punishments.manage', 'reports.manage', 'tickets.manage', 'moderation.manage']
  },
  coordinator: {
    label: '📚 Coordenador',
    description: 'Gestão acadêmica completa sem segurança crítica.',
    permissions: [
      'points.add', 'points.mass', 'points.remove', 'points.set',
      'school.manage', 'rpstatus.manage', 'warnings.manage', 'missions.manage', 'characters.manage',
      'approvals.manage', 'events.manage', 'tickets.manage', 'messages.send'
    ]
  },
  admin: {
    label: '🛡️ Administrador',
    description: 'Todas as permissões disponíveis nesta Central.',
    permissions: [...PERMISSION_KEYS]
  },
  custom: {
    label: '⚙️ Personalizado',
    description: 'Escolha as permissões manualmente.',
    permissions: []
  }
};

function sanitizePermissions(values) {
  const allowed = new Set(PERMISSION_KEYS);
  return [...new Set((Array.isArray(values) ? values : []).map(String).filter(value => allowed.has(value)))];
}

function presetPermissions(name) {
  const preset = PRESETS[String(name || '').toLowerCase()];
  return preset ? sanitizePermissions(preset.permissions) : [];
}

module.exports = {
  GROUPS,
  PERMISSIONS,
  PERMISSION_KEYS,
  CRITICAL_KEYS,
  PRESETS,
  sanitizePermissions,
  presetPermissions
};
