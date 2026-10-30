const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  StringSelectMenuBuilder,
  PermissionFlagsBits
} = require('discord.js');

const organizationDb = require('./database');
const { canManageWorld } = require('../../utils/world-permissions');
const { getGuildConfig, isModuleEnabled } = require('../../utils/guild-customization');
const { safeComponentEmoji } = require('../../utils/component-emoji');

const TYPE_LABELS = Object.freeze({
  gang: 'Gangue', group: 'Grupo', club: 'Clube', race: 'Raça', faction: 'Facção',
  team: 'Equipe', family: 'Família', guild: 'Guilda', custom: 'Organização'
});
const TYPE_EMOJIS = Object.freeze({
  gang: '🏴', group: '👥', club: '🎭', race: '🧬', faction: '⚔️',
  team: '🛡️', family: '👑', guild: '🏰', custom: '🏴'
});
const STATUS_LABELS = Object.freeze({
  active: '🟢 Ativa', recruiting: '🟣 Recrutando', paused: '🟡 Pausada',
  suspended: '🔴 Suspensa', archived: '⚫ Arquivada'
});
const RECRUITMENT_LABELS = Object.freeze({
  open: 'Aberto', approval: 'Por aprovação', invite: 'Somente convite', closed: 'Fechado'
});
const VISIBILITY_LABELS = Object.freeze({
  public: 'Pública', members: 'Somente membros', staff: 'Somente Staff'
});
const MISSION_TYPE_LABELS = Object.freeze({
  daily: 'Diária', weekly: 'Semanal', special: 'Especial', story: 'História', event: 'Evento', progressive: 'Progressiva'
});
const DIFFICULTY_LABELS = Object.freeze({ easy: 'Fácil', normal: 'Normal', hard: 'Difícil', elite: 'Elite' });
const LOG_LABELS = Object.freeze({
  'organization.create': 'Organização criada',
  'organization.update': 'Organização atualizada',
  'member.upsert': 'Membro atualizado',
  'member.remove': 'Membro removido',
  'mission.create': 'Missão criada',
  'mission.update': 'Missão atualizada',
  'mission.delete': 'Missão removida',
  'mission.participant.add': 'Participante adicionado',
  'mission.participant.remove': 'Participante removido',
  'media.add': 'Mídia adicionada',
  'media.delete': 'Mídia removida',
  'application.create': 'Candidatura enviada',
  'application.review': 'Candidatura em análise',
  'application.approved': 'Candidatura aprovada',
  'application.rejected': 'Candidatura recusada',
  'discord.catalog.sync': 'Catálogo do Discord sincronizado'
});

const refreshTimers = new Map();
let reconcileTimer = null;

function moduleActive(guildId) {
  const cfg = getGuildConfig(guildId);
  return Boolean(
    isModuleEnabled(guildId, 'organizations') &&
    cfg?.modules?.organizations === true &&
    cfg?.moduleOptIn?.organizations === true &&
    organizationDb.getSettings(guildId).enabled !== false
  );
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function compact(value, max = 180) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1))}…` : text;
}

function colorValue(value) {
  const parsed = Number.parseInt(String(value || '#5865F2').replace('#', ''), 16);
  return Number.isFinite(parsed) ? parsed : 0x5865F2;
}

function userIsOrganizationMember(guildId, organizationId, userId) {
  const row = organizationDb.getMember(guildId, organizationId, userId);
  return Boolean(row && row.status === 'active');
}

function userCanManageOrganization(member, organization) {
  if (!member || !organization) return false;
  if (canManageWorld(member)) return true;
  const userId = String(member.id || member.user?.id || '');
  return userId === String(organization.leader_id || '') || userId === String(organization.co_leader_id || '');
}

function userCanViewOrganization(member, organization) {
  if (!member || !organization) return false;
  if (userCanManageOrganization(member, organization)) return true;
  if (organization.visibility === 'public') return true;
  if (organization.visibility === 'members') {
    return userIsOrganizationMember(organization.guild_id, organization.id, member.id || member.user?.id);
  }
  return false;
}

function accessibleOrganizations(member, { query = '', includeArchived = false, guildId = null } = {}) {
  const resolvedGuildId = member?.guild?.id || guildId;
  if (!resolvedGuildId) return [];
  guildId = String(resolvedGuildId);
  let rows = organizationDb.listOrganizations(guildId, { includeArchived });
  rows = rows.filter(org => userCanViewOrganization(member, org));
  const q = String(query || '').trim().toLowerCase();
  if (q) rows = rows.filter(org => `${org.name} ${org.tag || ''} ${org.description || ''} ${TYPE_LABELS[org.type] || org.type}`.toLowerCase().includes(q));
  return rows;
}

function publicOrganizations(guildId) {
  return organizationDb.listOrganizations(guildId)
    .filter(org => org.visibility === 'public' && !['archived', 'suspended'].includes(org.status));
}

function organizationSummary(guildId, organization) {
  const detail = organizationDb.detail(guildId, organization.id);
  return {
    ...organization,
    memberCount: Number(detail?.stats?.members || 0),
    activeMissions: Number(detail?.stats?.missionsActive || 0),
    pendingApplications: Number(detail?.stats?.pendingApplications || 0)
  };
}

function buildOrganizationPanelPayload(guild, member, { page = 0, scope = 'all' } = {}) {
  const allAccessible = accessibleOrganizations(member, { guildId: guild.id });
  let source = allAccessible;
  if (scope === 'mine') {
    const userId = String(member?.id || member?.user?.id || '');
    source = allAccessible.filter(org =>
      userIsOrganizationMember(guild.id, org.id, userId) || userCanManageOrganization(member, org)
    );
  }

  const pageSize = 4;
  const totalPages = Math.max(1, Math.ceil(source.length / pageSize));
  page = Math.min(Math.max(0, Number(page) || 0), totalPages - 1);
  const visible = source.slice(page * pageSize, page * pageSize + pageSize).map(org => organizationSummary(guild.id, org));
  const summaries = source.map(org => organizationSummary(guild.id, org));
  const totalMembers = summaries.reduce((sum, org) => sum + Number(org.memberCount || 0), 0);
  const activeMissions = summaries.reduce((sum, org) => sum + Number(org.activeMissions || 0), 0);
  const recruiting = summaries.filter(org => !['closed', 'invite'].includes(org.recruitment_status)).length;

  const header = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('🏴・CENTRAL DE ORGANIZAÇÕES')
    .setDescription(scope === 'mine'
      ? 'Mostrando **suas organizações**. Selecione um card pelo botão numerado para abrir a gestão/ficha completa.'
      : 'Todas as organizações que você pode visualizar aparecem como cards abaixo. Não precisa pesquisar por nome.')
    .addFields(
      { name: 'Organizações', value: String(source.length), inline: true },
      { name: 'Recrutando', value: String(recruiting), inline: true },
      { name: 'Membros', value: String(totalMembers), inline: true },
      { name: 'Missões ativas', value: String(activeMissions), inline: true },
      { name: 'Página', value: `${page + 1}/${totalPages}`, inline: true },
      { name: 'Visualização', value: scope === 'mine' ? '👤 Minhas' : '🌐 Todas', inline: true }
    )
    .setFooter({ text: 'Nexora • Dashboard e Discord sincronizados' });

  const embeds = [header];
  for (let index = 0; index < visible.length; index++) {
    const org = visible[index];
    const card = new EmbedBuilder()
      .setColor(colorValue(org.color))
      .setTitle(`${index + 1}. ${TYPE_EMOJIS[org.type] || '🏴'} ${org.tag ? `[${org.tag}] ` : ''}${compact(org.name, 120)}`)
      .setDescription(compact(org.description || org.lore || 'Sem descrição.', 420) || 'Sem descrição.')
      .addFields(
        { name: 'Status', value: STATUS_LABELS[org.status] || org.status, inline: true },
        { name: 'Líder', value: org.leader_id ? `<@${org.leader_id}>` : 'Não definido', inline: true },
        { name: 'Membros', value: `${org.memberCount}${org.capacity ? `/${org.capacity}` : ''}`, inline: true },
        { name: 'Recrutamento', value: RECRUITMENT_LABELS[org.recruitment_status] || org.recruitment_status, inline: true },
        { name: 'Missões', value: String(org.activeMissions || 0), inline: true },
        { name: 'Base', value: compact(org.location, 80) || '—', inline: true }
      );
    const thumb = safeHttpUrl(org.logo_url || org.thumbnail_url);
    if (thumb) card.setThumbnail(thumb);
    embeds.push(card);
  }

  if (!visible.length) {
    header.addFields({ name: 'Nenhuma organização aqui', value: scope === 'mine'
      ? 'Você ainda não participa nem gerencia uma organização.'
      : 'Nenhuma organização está disponível para sua conta neste servidor.' });
  }

  const components = [];
  if (visible.length) {
    components.push(new ActionRowBuilder().addComponents(
      ...visible.map((org, index) => new ButtonBuilder()
        .setCustomId(`orgs:panel:view:${org.id}`)
        .setLabel(`${index + 1} • ${compact(org.tag || org.name, 28)}`)
        .setEmoji(safeComponentEmoji(TYPE_EMOJIS[org.type], '🏴'))
        .setStyle(index === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary))
    ));
  }

  components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`orgs:panel:prev:${Math.max(0, page - 1)}:${scope}`).setLabel('Anterior').setEmoji('◀️').setStyle(ButtonStyle.Secondary).setDisabled(page <= 0),
    new ButtonBuilder().setCustomId(`orgs:panel:refresh:${page}:${scope}`).setLabel('Atualizar').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('orgs:panel:mine:0:mine').setLabel('Minhas').setEmoji('👤').setStyle(scope === 'mine' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('orgs:panel:all:0:all').setLabel('Todas').setEmoji('🌐').setStyle(scope === 'all' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`orgs:panel:next:${Math.min(totalPages - 1, page + 1)}:${scope}`).setLabel('Próxima').setEmoji('▶️').setStyle(ButtonStyle.Secondary).setDisabled(page >= totalPages - 1)
  ));

  return { embeds, components };
}

function buildCatalogPayload(guild, { organizations = null, query = '', privatePanel = false } = {}) {
  const source = (organizations || publicOrganizations(guild.id)).map(org => organizationSummary(guild.id, org));
  const rows = source.slice(0, 25);
  const totalMembers = source.reduce((sum, org) => sum + Number(org.memberCount || 0), 0);
  const activeMissions = source.reduce((sum, org) => sum + Number(org.activeMissions || 0), 0);
  const recruiting = source.filter(org => !['closed', 'invite'].includes(org.recruitment_status)).length;

  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('🏴・PAINEL DE ORGANIZAÇÕES')
    .setDescription([
      privatePanel
        ? 'Escolha uma organização abaixo. O catálogo inclui tudo que você tem permissão para visualizar.'
        : 'Catálogo sincronizado com a Dashboard Nexora. Selecione uma organização para abrir a ficha completa.',
      query ? `\n🔎 Busca: **${compact(query, 80)}**` : '',
      source.length > 25 ? '\n> O catálogo público mostra até 25 opções. Use `/nexora-organizacoes` para navegar pelo painel paginado.' : ''
    ].filter(Boolean).join(''))
    .addFields(
      { name: 'Organizações', value: String(source.length), inline: true },
      { name: 'Recrutando', value: String(recruiting), inline: true },
      { name: 'Membros', value: String(totalMembers), inline: true },
      { name: 'Missões ativas', value: String(activeMissions), inline: true }
    )
    .setFooter({ text: 'Nexora • Dashboard e Discord sincronizados' })
    .setTimestamp();

  const components = [];
  if (rows.length) {
    const select = new StringSelectMenuBuilder()
      .setCustomId('orgs:select:catalog')
      .setPlaceholder('🏴 Selecione uma organização...')
      .addOptions(rows.map(org => ({
        label: compact(`${org.tag ? `[${org.tag}] ` : ''}${org.name}`, 100),
        value: String(org.id),
        description: compact(`${TYPE_LABELS[org.type] || 'Organização'} • ${STATUS_LABELS[org.status]?.replace(/^\S+\s*/, '') || org.status} • ${org.memberCount} membro(s)`, 100),
        emoji: safeComponentEmoji(TYPE_EMOJIS[org.type], '🏴')
      })));
    components.push(new ActionRowBuilder().addComponents(select));
  }

  components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('orgs:catalog:refresh').setLabel('Atualizar').setEmoji(safeComponentEmoji('🔄')).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('orgs:catalog:mine').setLabel('Minhas organizações').setEmoji('👤').setStyle(ButtonStyle.Secondary)
  ));

  if (!rows.length) embed.addFields({ name: 'Nenhuma organização disponível', value: 'Crie uma organização na Dashboard ou ajuste a visibilidade para **Pública**.' });
  return { embeds: [embed], components };
}

function buildOrganizationEmbed(guild, organization, { view = 'summary' } = {}) {
  const detail = organizationDb.detail(guild.id, organization.id);
  if (!detail) return null;
  const org = detail.organization;
  const type = TYPE_LABELS[org.type] || 'Organização';
  const description = compact(org.description || org.lore || 'Sem descrição.', 3900) || 'Sem descrição.';
  const embed = new EmbedBuilder()
    .setColor(colorValue(org.color))
    .setTitle(`${TYPE_EMOJIS[org.type] || '🏴'} ${org.tag ? `[${org.tag}] ` : ''}${org.name}`)
    .setDescription(description)
    .addFields(
      { name: 'Tipo', value: type, inline: true },
      { name: 'Status', value: STATUS_LABELS[org.status] || org.status, inline: true },
      { name: 'Visibilidade', value: VISIBILITY_LABELS[org.visibility] || org.visibility, inline: true },
      { name: '👑 Líder', value: org.leader_id ? `<@${org.leader_id}>` : 'Não definido', inline: true },
      { name: '👥 Membros', value: `${detail.stats.members}${org.capacity ? ` / ${org.capacity}` : ''}`, inline: true },
      { name: '🎯 Missões ativas', value: String(detail.stats.missionsActive), inline: true },
      { name: '📍 Base / território', value: compact(org.location, 1024) || 'Não definido', inline: true },
      { name: '📋 Recrutamento', value: RECRUITMENT_LABELS[org.recruitment_status] || org.recruitment_status, inline: true },
      { name: '🕒 Atualização', value: `<t:${Math.floor(Number(org.updated_at || Date.now()) / 1000)}:R>`, inline: true }
    )
    .setFooter({ text: `Nexora • Organizações • ID ${org.id}` })
    .setTimestamp(Number(org.updated_at || Date.now()));

  const thumb = safeHttpUrl(org.logo_url || org.thumbnail_url);
  if (thumb) embed.setThumbnail(thumb);
  const banner = safeHttpUrl(org.banner_url || org.gif_url);
  if (banner) embed.setImage(banner);

  if (view === 'info') {
    embed.setDescription(compact(org.lore || org.description || 'Nenhuma lore/informação adicional cadastrada.', 3900));
    embed.setFields(
      { name: 'Tipo', value: type, inline: true },
      { name: 'Sigla', value: org.tag || '—', inline: true },
      { name: 'Base / território', value: compact(org.location, 1024) || '—', inline: true },
      { name: 'Líder', value: org.leader_id ? `<@${org.leader_id}>` : '—', inline: true },
      { name: 'Vice-líder', value: org.co_leader_id ? `<@${org.co_leader_id}>` : '—', inline: true },
      { name: 'Orientador', value: org.advisor_id ? `<@${org.advisor_id}>` : '—', inline: true }
    );
  }

  return { embed, detail };
}


function buildPublicCardPayload(guild, organization) {
  const built = buildOrganizationEmbed(guild, organization);
  if (!built) return null;
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`orgs:view:${organization.id}`).setLabel('Ver organização').setEmoji('🏴').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`orgs:members:${organization.id}`).setLabel('Membros').setEmoji('👥').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`orgs:missions:${organization.id}`).setLabel('Missões').setEmoji('🎯').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`orgs:recruit:${organization.id}`).setLabel('Recrutamento').setEmoji('📋').setStyle(ButtonStyle.Secondary)
  );
  return { embeds:[built.embed], components:[buttons] };
}

function organizationActionComponents(member, organization) {
  const canManage = userCanManageOrganization(member, organization);
  const isMember = userIsOrganizationMember(organization.guild_id, organization.id, member?.id || member?.user?.id);
  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`orgs:members:${organization.id}`).setLabel('Membros').setEmoji('👥').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`orgs:missions:${organization.id}`).setLabel('Missões').setEmoji('🎯').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`orgs:media:${organization.id}`).setLabel('Mídia').setEmoji('🖼️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`orgs:recruit:${organization.id}`).setLabel('Recrutamento').setEmoji('📋').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`orgs:info:${organization.id}`).setLabel('Informações').setEmoji('📖').setStyle(ButtonStyle.Secondary)
    )
  ];

  if (canManage) {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`orgs:manage:${organization.id}`).setLabel('Gerenciar').setEmoji('⚙️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`orgs:addmember:${organization.id}`).setLabel('Adicionar membro').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`orgs:edit:${organization.id}`).setLabel('Editar').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`orgs:createmission:${organization.id}`).setLabel('Criar missão').setEmoji('🎯').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`orgs:logs:${organization.id}`).setLabel('Logs').setEmoji('📜').setStyle(ButtonStyle.Secondary)
    ));
  } else if (!isMember && ['open', 'approval'].includes(organization.recruitment_status)) {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`orgs:apply:${organization.id}`).setLabel('Enviar candidatura').setEmoji('📝').setStyle(ButtonStyle.Success)
    ));
  }
  return rows;
}

function buildMembersPayload(guild, organization, member) {
  const detail = organizationDb.detail(guild.id, organization.id);
  const active = (detail?.members || []).filter(row => row.status !== 'removed');
  const lines = active.slice(0, 25).map(row => {
    const status = row.status === 'active' ? '🟢' : row.status === 'away' ? '🟡' : '⚪';
    return `${status} <@${row.user_id}>${row.character_name ? ` • **${compact(row.character_name, 40)}**` : ''} • ${compact(row.role_name || 'Membro', 40)}`;
  });
  const embed = new EmbedBuilder()
    .setColor(colorValue(organization.color))
    .setTitle(`👥 Membros • ${organization.name}`)
    .setDescription(lines.length ? lines.join('\n') : 'Nenhum membro cadastrado.')
    .setFooter({ text: `${active.length} registro(s) • Dashboard e Discord sincronizados` });
  const components = [];
  if (userCanManageOrganization(member, organization) && active.length) {
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`orgs:memberselect:${organization.id}`)
        .setPlaceholder('Gerenciar um membro...')
        .addOptions(active.slice(0, 25).map(row => ({
          label: compact(row.character_name || guild.members.cache.get(row.user_id)?.displayName || row.user_id, 100),
          value: String(row.user_id),
          description: compact(`${row.role_name || 'Membro'} • ${row.status}`, 100),
          emoji: row.user_id === organization.leader_id ? '👑' : row.user_id === organization.co_leader_id ? '⭐' : '👤'
        })))
    ));
  }
  return { embeds: [embed], components };
}

function buildMissionsPayload(guild, organization) {
  const missions = organizationDb.listMissions(guild.id, organization.id);
  const rows = missions.filter(m => ['active', 'paused'].includes(m.status)).slice(0, 12);
  const embed = new EmbedBuilder()
    .setColor(colorValue(organization.color))
    .setTitle(`🎯 Missões • ${organization.name}`)
    .setDescription(rows.length ? rows.map(mission => {
      const participants = organizationDb.listMissionParticipants(guild.id, mission.id).length;
      const deadline = mission.deadline_at ? ` • <t:${Math.floor(mission.deadline_at / 1000)}:R>` : '';
      return `**#${mission.id} ${compact(mission.title, 70)}**\n${MISSION_TYPE_LABELS[mission.mission_type] || mission.mission_type} • ${DIFFICULTY_LABELS[mission.difficulty] || mission.difficulty} • **${mission.progress_current}/${mission.progress_target}** • 👥 ${participants}${deadline}${mission.reward ? `\n🎁 ${compact(mission.reward, 120)}` : ''}`;
    }).join('\n\n') : 'Nenhuma missão ativa no momento.')
    .setFooter({ text: `${missions.filter(m => m.status === 'completed').length} concluída(s)` });
  const firstBanner = rows.map(row => safeHttpUrl(row.banner_url)).find(Boolean);
  if (firstBanner) embed.setImage(firstBanner);
  return { embeds: [embed], components: [] };
}

function buildMediaPayload(guild, organization) {
  const rows = organizationDb.listMedia(guild.id, organization.id);
  const links = rows.slice(0, 15).map(media => `• **${compact(media.label || media.media_type, 60)}** — [abrir mídia](${media.url})`);
  const embed = new EmbedBuilder()
    .setColor(colorValue(organization.color))
    .setTitle(`🖼️ Mídia • ${organization.name}`)
    .setDescription(links.length ? links.join('\n') : 'Nenhuma mídia adicionada à galeria.')
    .setFooter({ text: `${rows.length} arquivo(s) na galeria` });
  const image = rows.map(row => safeHttpUrl(row.url)).find(Boolean) || safeHttpUrl(organization.banner_url || organization.gif_url);
  if (image) embed.setImage(image);
  return { embeds: [embed], components: [] };
}

function buildLogsPayload(guild, organization) {
  const rows = organizationDb.listLogs(guild.id, organization.id, 12);
  const embed = new EmbedBuilder()
    .setColor(colorValue(organization.color))
    .setTitle(`📜 Logs • ${organization.name}`)
    .setDescription(rows.length ? rows.map(row => {
      const actor = row.actor_id ? `<@${row.actor_id}>` : 'Sistema';
      return `• <t:${Math.floor(row.created_at / 1000)}:R> • **${LOG_LABELS[row.action] || row.action}** • ${actor}`;
    }).join('\n') : 'Nenhuma alteração registrada.')
    .setFooter({ text: 'Histórico compartilhado com a Dashboard' });
  return { embeds: [embed], components: [] };
}

function buildRecruitmentPayload(guild, organization, member) {
  const canManage = userCanManageOrganization(member, organization);
  const pending = organizationDb.listApplications(guild.id, organization.id)
    .filter(app => ['pending', 'review'].includes(app.status));
  const embed = new EmbedBuilder()
    .setColor(colorValue(organization.color))
    .setTitle(`📋 Recrutamento • ${organization.name}`)
    .setDescription([
      `Status: **${RECRUITMENT_LABELS[organization.recruitment_status] || organization.recruitment_status}**`,
      `Candidaturas pendentes: **${pending.length}**`,
      organization.capacity ? `Vagas: **${Math.max(0, organization.capacity - organizationDb.listMembers(guild.id, organization.id).filter(row => row.status === 'active').length)}**` : 'Vagas: **sem limite definido**'
    ].join('\n'));
  const components = [];
  if (canManage && pending.length) {
    for (const app of pending.slice(0, 4)) {
      embed.addFields({
        name: `${app.character_name || guild.members.cache.get(app.user_id)?.displayName || app.user_id}`,
        value: `${compact(app.message || 'Sem mensagem.', 180)}\n<@${app.user_id}> • <t:${Math.floor(app.created_at / 1000)}:R>`
      });
      components.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`orgs:appapprove:${organization.id}:${app.id}`).setLabel(`Aprovar #${app.id}`).setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`orgs:appreject:${organization.id}:${app.id}`).setLabel(`Recusar #${app.id}`).setStyle(ButtonStyle.Danger)
      ));
    }
  } else if (!canManage && !userIsOrganizationMember(guild.id, organization.id, member?.id || member?.user?.id) && ['open', 'approval'].includes(organization.recruitment_status)) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`orgs:apply:${organization.id}`).setLabel('Enviar candidatura').setEmoji('📝').setStyle(ButtonStyle.Success)
    ));
  }
  return { embeds: [embed], components: components.slice(0, 4) };
}

function buildManagePayload(guild, organization) {
  const detail = organizationDb.detail(guild.id, organization.id);
  const state = organizationDb.getDiscordPanel(guild.id);
  const embed = new EmbedBuilder()
    .setColor(colorValue(organization.color))
    .setTitle(`⚙️ Gestão • ${organization.name}`)
    .setDescription('As alterações abaixo usam o **mesmo banco da Dashboard**. Nada é cadastrado duas vezes.')
    .addFields(
      { name: 'Membros ativos', value: String(detail?.stats?.members || 0), inline: true },
      { name: 'Candidaturas', value: String(detail?.stats?.pendingApplications || 0), inline: true },
      { name: 'Missões ativas', value: String(detail?.stats?.missionsActive || 0), inline: true },
      { name: 'Catálogo Discord', value: state.channelId ? `<#${state.channelId}>` : 'Ainda não criado', inline: true },
      { name: 'Última sincronização', value: state.lastSyncAt ? `<t:${Math.floor(state.lastSyncAt / 1000)}:R>` : 'Nunca', inline: true }
    );
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`orgs:catalogsync:${organization.id}`).setLabel('Sincronizar catálogo').setEmoji('🔄').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`orgs:addmember:${organization.id}`).setLabel('Adicionar membro').setEmoji('➕').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`orgs:createmission:${organization.id}`).setLabel('Criar missão').setEmoji('🎯').setStyle(ButtonStyle.Success)
  );
  const siteUrl = safeHttpUrl(process.env.NEXORA_SITE_URL || process.env.SITE_URL || '');
  if (siteUrl) {
    row.addComponents(new ButtonBuilder().setLabel('Abrir Dashboard').setEmoji('🌐').setStyle(ButtonStyle.Link).setURL(siteUrl));
  }
  return { embeds: [embed], components: [row] };
}

async function syncMemberDiscordRoles(guild, organization, userId, { remove = false, leader = false } = {}) {
  const member = await guild.members.fetch(String(userId)).catch(() => null);
  if (!member || member.user?.bot) return { ok: false, changed: 0, reason: 'member_not_found' };
  let changed = 0;
  const memberRoleId = organization.discord_member_role_id ? String(organization.discord_member_role_id) : null;
  const leaderRoleId = organization.discord_leader_role_id ? String(organization.discord_leader_role_id) : null;
  const roleExists = id => Boolean(id && guild.roles.cache.has(id));
  try {
    if (remove) {
      const ids = [memberRoleId, leaderRoleId].filter(roleExists).filter(id => member.roles.cache.has(id));
      if (ids.length) { await member.roles.remove(ids, 'Nexora • Organizações'); changed += ids.length; }
      return { ok: true, changed };
    }
    if (roleExists(memberRoleId) && !member.roles.cache.has(memberRoleId)) {
      await member.roles.add(memberRoleId, 'Nexora • membro de organização'); changed++;
    }
    if (leader) {
      if (roleExists(leaderRoleId) && !member.roles.cache.has(leaderRoleId)) {
        await member.roles.add(leaderRoleId, 'Nexora • liderança de organização'); changed++;
      }
    } else if (roleExists(leaderRoleId) && member.roles.cache.has(leaderRoleId) && String(organization.leader_id || '') !== String(userId)) {
      await member.roles.remove(leaderRoleId, 'Nexora • liderança transferida'); changed++;
    }
    return { ok: true, changed };
  } catch (error) {
    return { ok: false, changed, reason: error?.message || 'role_sync_failed' };
  }
}

async function findOrCreateCatalogChannel(guild, state) {
  let channel = state.channelId ? guild.channels.cache.get(String(state.channelId)) : null;
  if (channel && !channel.isTextBased?.()) channel = null;
  if (!channel) {
    channel = guild.channels.cache.find(item => item.isTextBased?.() && ['🏴・organizações', '🏴・organizacoes', 'organizacoes', 'organizações'].includes(String(item.name || '').toLowerCase())) || null;
  }
  if (!channel) {
    const me = guild.members.me;
    if (!me?.permissions?.has?.(PermissionFlagsBits.ManageChannels)) throw new Error('O Nexora precisa de Gerenciar Canais para criar 🏴・organizações automaticamente.');
    try {
      channel = await guild.channels.create({
        name: '🏴・organizações',
        type: ChannelType.GuildText,
        topic: 'Catálogo de organizações sincronizado automaticamente pelo Nexora.',
        reason: 'Nexora • catálogo automático de organizações'
      });
    } catch {
      channel = await guild.channels.create({
        name: 'organizacoes',
        type: ChannelType.GuildText,
        topic: 'Catálogo de organizações sincronizado automaticamente pelo Nexora.',
        reason: 'Nexora • catálogo automático de organizações'
      });
    }
  }
  return channel;
}



async function syncOrganizationCard(guild, channel, organization) {
  const existing = organizationDb.getDiscordCard(guild.id, organization.id);
  if (organization.visibility !== 'public' || ['archived','suspended'].includes(organization.status)) {
    if (existing) {
      const oldChannel = guild.channels.cache.get(String(existing.channelId));
      const oldMessage = oldChannel?.isTextBased?.() ? await oldChannel.messages.fetch(String(existing.messageId)).catch(() => null) : null;
      if (oldMessage) await oldMessage.delete().catch(() => null);
      organizationDb.deleteDiscordCard(guild.id, organization.id);
    }
    return null;
  }
  const payload = buildPublicCardPayload(guild, organization);
  if (!payload) return null;
  let message = null;
  if (existing && String(existing.channelId) === String(channel.id)) {
    message = await channel.messages.fetch(String(existing.messageId)).catch(() => null);
  } else if (existing) {
    const oldChannel = guild.channels.cache.get(String(existing.channelId));
    const oldMessage = oldChannel?.isTextBased?.() ? await oldChannel.messages.fetch(String(existing.messageId)).catch(() => null) : null;
    if (oldMessage) await oldMessage.delete().catch(() => null);
  }
  if (message) await message.edit(payload);
  else message = await channel.send(payload);
  organizationDb.setDiscordCard(guild.id, organization.id, channel.id, message.id);
  return message;
}

async function syncAllPublicCards(guild, channel) {
  const visible = publicOrganizations(guild.id);
  const visibleIds = new Set(visible.map(org => Number(org.id)));
  for (const organization of visible) {
    await syncOrganizationCard(guild, channel, organization);
  }
  for (const card of organizationDb.listDiscordCards(guild.id)) {
    if (visibleIds.has(Number(card.organizationId))) continue;
    const oldChannel = guild.channels.cache.get(String(card.channelId));
    const oldMessage = oldChannel?.isTextBased?.() ? await oldChannel.messages.fetch(String(card.messageId)).catch(() => null) : null;
    if (oldMessage) await oldMessage.delete().catch(() => null);
    organizationDb.deleteDiscordCard(guild.id, card.organizationId);
  }
  return { count: visible.length };
}
async function ensureCatalog(guild, { actorId = null, force = false } = {}) {
  if (!guild?.id) throw new Error('Servidor inválido.');
  if (!force && !moduleActive(guild.id)) return { ok: false, skipped: true, reason: 'module_disabled' };
  let state = organizationDb.getDiscordPanel(guild.id);
  if (!state.enabled && !force) return { ok: false, skipped: true, reason: 'panel_disabled' };
  try {
    const channel = await findOrCreateCatalogChannel(guild, state);
    const payload = buildCatalogPayload(guild);
    let message = null;
    if (state.messageId && String(state.channelId || '') === String(channel.id)) {
      message = await channel.messages.fetch(String(state.messageId)).catch(() => null);
    }
    if (!message) {
      const recent = await channel.messages.fetch({ limit: 30 }).catch(() => null);
      message = recent?.find?.(item => item.author?.id === guild.client.user.id && item.components?.some(row => row.components?.some(component => String(component.customId || '').startsWith('orgs:select:')))) || null;
    }
    if (message) await message.edit(payload);
    else message = await channel.send(payload);
    if (!message.pinned) await message.pin('Nexora • painel fixo de organizações').catch(() => null);
    await syncAllPublicCards(guild, channel);
    state = organizationDb.recordDiscordPanelSync(guild.id, { channelId: channel.id, messageId: message.id, error: '' }, actorId);
    organizationDb.log({ guildId: guild.id, actorId, action: 'discord.catalog.sync', details: { channelId: channel.id, messageId: message.id } });
    return { ok: true, channel, message, state };
  } catch (error) {
    organizationDb.recordDiscordPanelSync(guild.id, { channelId: state.channelId, messageId: state.messageId, error: error?.message || String(error) }, actorId);
    throw error;
  }
}

function scheduleGuildRefresh(guild, { actorId = null, delay = 700 } = {}) {
  if (!guild?.id) return;
  const key = String(guild.id);
  const old = refreshTimers.get(key);
  if (old) clearTimeout(old);
  const timer = setTimeout(() => {
    refreshTimers.delete(key);
    ensureCatalog(guild, { actorId }).catch(error => {
      console.warn(`⚠️ Organizações: catálogo não sincronizado em ${guild.name}: ${error?.message || error}`);
    });
  }, Math.max(100, Number(delay) || 700));
  timer.unref?.();
  refreshTimers.set(key, timer);
}

async function reconcileAll(client) {
  for (const guild of client.guilds.cache.values()) {
    if (!moduleActive(guild.id)) continue;
    const state = organizationDb.getDiscordPanel(guild.id);
    if (!state.enabled || !state.autoSync) continue;
    await ensureCatalog(guild).catch(error => {
      console.warn(`⚠️ Organizações: reconciliação falhou em ${guild.name}: ${error?.message || error}`);
    });
  }
}

function registerOrganizationDiscordSystem(client) {
  client.once('ready', () => {
    setTimeout(() => reconcileAll(client), 2500).unref?.();
    if (!reconcileTimer) {
      reconcileTimer = setInterval(() => reconcileAll(client), 5 * 60 * 1000);
      reconcileTimer.unref?.();
    }
  });
}

module.exports = {
  TYPE_LABELS,
  TYPE_EMOJIS,
  STATUS_LABELS,
  RECRUITMENT_LABELS,
  VISIBILITY_LABELS,
  MISSION_TYPE_LABELS,
  DIFFICULTY_LABELS,
  moduleActive,
  safeHttpUrl,
  compact,
  userCanManageOrganization,
  userCanViewOrganization,
  accessibleOrganizations,
  publicOrganizations,
  organizationSummary,
  buildOrganizationPanelPayload,
  buildCatalogPayload,
  buildOrganizationEmbed,
  buildPublicCardPayload,
  organizationActionComponents,
  buildMembersPayload,
  buildMissionsPayload,
  buildMediaPayload,
  buildRecruitmentPayload,
  buildLogsPayload,
  buildManagePayload,
  syncMemberDiscordRoles,
  syncOrganizationCard,
  syncAllPublicCards,
  ensureCatalog,
  scheduleGuildRefresh,
  reconcileAll,
  registerOrganizationDiscordSystem
};
