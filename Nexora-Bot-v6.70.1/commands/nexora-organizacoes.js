const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle
} = require('discord.js');

const organizationDb = require('../systems/organizations/database');
const orgDiscord = require('../systems/organizations/discord-service');

function idFromText(value) {
  return String(value || '').match(/\d{16,22}/)?.[0] || null;
}

function clean(value, max = 1000) {
  return String(value ?? '').trim().slice(0, max);
}

function withValue(input, value, max = 4000) {
  const text = clean(value, max);
  if (text) input.setValue(text);
  return input;
}

function isEphemeralInteractionMessage(interaction) {
  try { return Boolean(interaction.message?.flags?.has?.(MessageFlags.Ephemeral)); } catch { return false; }
}

async function ephemeral(interaction, payload) {
  const data = { ...payload, flags: MessageFlags.Ephemeral };
  if (interaction.replied || interaction.deferred) return interaction.followUp(data);
  return interaction.reply(data);
}

async function panelResponse(interaction, payload) {
  if (isEphemeralInteractionMessage(interaction) && (interaction.isButton?.() || interaction.isStringSelectMenu?.())) {
    return interaction.update(payload);
  }
  return ephemeral(interaction, payload);
}

function backRow(organizationId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`orgs:view:${organizationId}`).setLabel('Voltar à organização').setEmoji('↩️').setStyle(ButtonStyle.Secondary)
  );
}

function panelHomeRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('orgs:panel:home:0:all').setLabel('Voltar às organizações').setEmoji('🏴').setStyle(ButtonStyle.Secondary)
  );
}

function ensureOrganizationsModule(interaction) {
  if (orgDiscord.moduleActive(interaction.guildId)) return true;
  return false;
}

function getOrganizationForInteraction(interaction, organizationId, { manage = false } = {}) {
  const organization = organizationDb.getOrganization(interaction.guildId, organizationId);
  if (!organization) throw new Error('Organização não encontrada.');
  if (!orgDiscord.userCanViewOrganization(interaction.member, organization)) throw new Error('Você não pode visualizar esta organização.');
  if (manage && !orgDiscord.userCanManageOrganization(interaction.member, organization)) throw new Error('Somente líder, vice-líder ou Staff podem gerenciar esta organização.');
  return organization;
}

async function showOrganization(interaction, organizationId) {
  const organization = getOrganizationForInteraction(interaction, organizationId);
  const built = orgDiscord.buildOrganizationEmbed(interaction.guild, organization);
  if (!built) throw new Error('Não consegui carregar os dados da organização.');
  return panelResponse(interaction, {
    embeds: [built.embed],
    components: [...orgDiscord.organizationActionComponents(interaction.member, organization), panelHomeRow()]
  });
}

function resolveInternalRole(guildId, organizationId, value) {
  const text = clean(value, 80);
  if (!text) return null;
  const roles = organizationDb.listRoles(guildId, organizationId);
  const byId = roles.find(role => String(role.id) === text);
  if (byId) return byId.id;
  const byName = roles.find(role => String(role.name).toLowerCase() === text.toLowerCase());
  return byName?.id || null;
}

function addMemberModal(organization) {
  return new ModalBuilder()
    .setCustomId(`orgs:addmembermodal:${organization.id}`)
    .setTitle(`Adicionar membro • ${clean(organization.name, 24)}`)
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('user').setLabel('Discord ID ou menção').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('character').setLabel('Nome do personagem').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('role').setLabel('Cargo interno (nome ou ID)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(80).setPlaceholder('Ex.: Membro, Recruta, 12')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('status').setLabel('Status: active / away / pending').setStyle(TextInputStyle.Short).setRequired(false).setValue('active').setMaxLength(20)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('notes').setLabel('Observações').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500))
    );
}

function editOrganizationModal(organization) {
  return new ModalBuilder()
    .setCustomId(`orgs:editmodal:${organization.id}`)
    .setTitle(`Editar • ${clean(organization.name, 32)}`)
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('name').setLabel('Nome').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(clean(organization.name, 80))),
      new ActionRowBuilder().addComponents(withValue(new TextInputBuilder().setCustomId('tag').setLabel('Sigla / tag').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(16), organization.tag, 16)),
      new ActionRowBuilder().addComponents(withValue(new TextInputBuilder().setCustomId('description').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000), organization.description, 1000)),
      new ActionRowBuilder().addComponents(withValue(new TextInputBuilder().setCustomId('location').setLabel('Base / território / local').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(240), organization.location, 240)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('recruitment').setLabel('Recrutamento: open / approval / invite / closed').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(20).setValue(clean(organization.recruitment_status, 20)))
    );
}

function missionModal(organization) {
  return new ModalBuilder()
    .setCustomId(`orgs:missionmodal:${organization.id}`)
    .setTitle(`Nova missão • ${clean(organization.name, 26)}`)
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Título').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(120)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('description').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('type').setLabel('Tipo: daily / weekly / special / story / event').setStyle(TextInputStyle.Short).setRequired(false).setValue('special').setMaxLength(20)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reward').setLabel('Recompensa').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(300)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('target').setLabel('Meta numérica').setStyle(TextInputStyle.Short).setRequired(false).setValue('1').setMaxLength(12))
    );
}

function applyModal(organization) {
  return new ModalBuilder()
    .setCustomId(`orgs:applymodal:${organization.id}`)
    .setTitle(`Candidatura • ${clean(organization.name, 30)}`)
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('character').setLabel('Nome do personagem').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('message').setLabel('Por que deseja entrar?').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1200)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('experience').setLabel('Experiência / contexto RP').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(700)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('availability').setLabel('Disponibilidade').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(200))
    );
}

function rejectModal(organizationId, applicationId) {
  return new ModalBuilder()
    .setCustomId(`orgs:rejectmodal:${organizationId}:${applicationId}`)
    .setTitle('Recusar candidatura')
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Motivo (opcional)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(800))
    );
}

function memberEditModal(organizationId, member) {
  return new ModalBuilder()
    .setCustomId(`orgs:membereditmodal:${organizationId}:${member.user_id}`)
    .setTitle('Editar membro')
    .addComponents(
      new ActionRowBuilder().addComponents(withValue(new TextInputBuilder().setCustomId('character').setLabel('Nome do personagem').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100), member.character_name, 100)),
      new ActionRowBuilder().addComponents(withValue(new TextInputBuilder().setCustomId('role').setLabel('Cargo interno (nome ou ID)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(80), member.role_name || member.organization_role_id || '', 80)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('status').setLabel('Status: active / away / pending').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(20).setValue(clean(member.status || 'active', 20))),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('points').setLabel('Pontos / contribuição').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(12).setValue(String(Number(member.points || 0)))),
      new ActionRowBuilder().addComponents(withValue(new TextInputBuilder().setCustomId('notes').setLabel('Observações').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500), member.notes, 500))
    );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('organizacoes')
    .setDescription('Abre a central visual de organizações do Nexora.'),

  async execute(interaction) {
    if (!interaction.guild) return ephemeral(interaction, { content: '❌ Este comando só funciona em servidores.' });
    if (!ensureOrganizationsModule(interaction)) return ephemeral(interaction, { content: '❌ O módulo **Organizações** está desativado neste servidor. Ative-o na Dashboard Nexora para usar este painel.' });
    try {
      return interaction.reply({
        ...orgDiscord.buildOrganizationPanelPayload(interaction.guild, interaction.member, { page: 0, scope: 'all' }),
        flags: MessageFlags.Ephemeral
      });
    } catch (error) {
      console.error('❌ Organizações: falha ao abrir painel:', error);
      return ephemeral(interaction, { content: `❌ Não consegui abrir o painel de organizações. ${clean(error?.message || 'Tente novamente em alguns segundos.', 250)}` });
    }
  },

  async handleSelectMenu(interaction) {
    const customId = String(interaction.customId || '');
    if (!customId.startsWith('orgs:')) return false;
    if (!ensureOrganizationsModule(interaction)) return ephemeral(interaction, { content: '❌ O módulo **Organizações** está desativado. Este painel antigo não aceita mais interações.' });

    if (customId.startsWith('orgs:select:')) {
      return showOrganization(interaction, interaction.values?.[0]);
    }

    if (customId.startsWith('orgs:memberselect:')) {
      const organizationId = customId.split(':')[2];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const userId = interaction.values?.[0];
      const row = organizationDb.getMember(interaction.guildId, organization.id, userId);
      if (!row) return ephemeral(interaction, { content: '❌ Membro não encontrado.' });
      const embed = new EmbedBuilder()
        .setColor(Number.parseInt(String(organization.color || '#5865F2').replace('#', ''), 16) || 0x5865F2)
        .setTitle(`👤 Gerenciar membro • ${row.character_name || interaction.guild.members.cache.get(userId)?.displayName || userId}`)
        .setDescription(`<@${userId}>`)
        .addFields(
          { name: 'Cargo interno', value: row.role_name || 'Membro', inline: true },
          { name: 'Status', value: row.status || 'active', inline: true },
          { name: 'Pontos', value: String(row.points || 0), inline: true }
        );
      const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`orgs:memberedit:${organization.id}:${userId}`).setLabel('Editar').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`orgs:setleader:${organization.id}:${userId}`).setLabel('Definir líder').setEmoji('👑').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`orgs:setvice:${organization.id}:${userId}`).setLabel('Definir vice').setEmoji('⭐').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`orgs:memberremove:${organization.id}:${userId}`).setLabel('Remover').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
      );
      return panelResponse(interaction, { embeds: [embed], components: [buttons, backRow(organization.id)] });
    }

    return false;
  },

  async handleButton(interaction) {
    const customId = String(interaction.customId || '');
    if (!customId.startsWith('orgs:')) return false;
    if (!ensureOrganizationsModule(interaction)) return ephemeral(interaction, { content: '❌ O módulo **Organizações** está desativado. Este painel antigo não aceita mais interações.' });
    const parts = customId.split(':');
    const action = parts[1];
    const organizationId = parts[2];

    if (action === 'panel') {
      const op = parts[2];
      if (op === 'view') return showOrganization(interaction, parts[3]);

      const requestedPage = Math.max(0, Number.parseInt(parts[3] || '0', 10) || 0);
      let scope = parts[4] === 'mine' ? 'mine' : 'all';
      let page = requestedPage;
      if (op === 'home' || op === 'all') { scope = 'all'; page = 0; }
      if (op === 'mine') { scope = 'mine'; page = 0; }
      return panelResponse(interaction, orgDiscord.buildOrganizationPanelPayload(interaction.guild, interaction.member, { page, scope }));
    }

    if (action === 'catalog') {
      const op = parts[2];
      if (op === 'refresh') {
        const organizations = orgDiscord.accessibleOrganizations(interaction.member);
        return panelResponse(interaction, orgDiscord.buildCatalogPayload(interaction.guild, { organizations, privatePanel: true }));
      }
      if (op === 'mine') {
        const mine = organizationDb.listOrganizations(interaction.guildId)
          .filter(org => organizationDb.getMember(interaction.guildId, org.id, interaction.user.id)?.status === 'active' || orgDiscord.userCanManageOrganization(interaction.member, org));
        return panelResponse(interaction, orgDiscord.buildCatalogPayload(interaction.guild, { organizations: mine, privatePanel: true }));
      }
    }

    if (action === 'view') return showOrganization(interaction, organizationId);

    if (action === 'members') {
      const organization = getOrganizationForInteraction(interaction, organizationId);
      const payload = orgDiscord.buildMembersPayload(interaction.guild, organization, interaction.member);
      payload.components.push(backRow(organization.id));
      return panelResponse(interaction, payload);
    }

    if (action === 'missions') {
      const organization = getOrganizationForInteraction(interaction, organizationId);
      const payload = orgDiscord.buildMissionsPayload(interaction.guild, organization);
      payload.components.push(backRow(organization.id));
      return panelResponse(interaction, payload);
    }

    if (action === 'media') {
      const organization = getOrganizationForInteraction(interaction, organizationId);
      const payload = orgDiscord.buildMediaPayload(interaction.guild, organization);
      payload.components.push(backRow(organization.id));
      return panelResponse(interaction, payload);
    }

    if (action === 'info') {
      const organization = getOrganizationForInteraction(interaction, organizationId);
      const built = orgDiscord.buildOrganizationEmbed(interaction.guild, organization, { view: 'info' });
      return panelResponse(interaction, { embeds: [built.embed], components: [backRow(organization.id)] });
    }

    if (action === 'recruit') {
      const organization = getOrganizationForInteraction(interaction, organizationId);
      const payload = orgDiscord.buildRecruitmentPayload(interaction.guild, organization, interaction.member);
      payload.components.push(backRow(organization.id));
      return panelResponse(interaction, payload);
    }

    if (action === 'manage') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const payload = orgDiscord.buildManagePayload(interaction.guild, organization);
      payload.components.push(backRow(organization.id));
      return panelResponse(interaction, payload);
    }

    if (action === 'logs') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const payload = orgDiscord.buildLogsPayload(interaction.guild, organization);
      payload.components.push(backRow(organization.id));
      return panelResponse(interaction, payload);
    }

    if (action === 'addmember') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      return interaction.showModal(addMemberModal(organization));
    }

    if (action === 'edit') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      return interaction.showModal(editOrganizationModal(organization));
    }

    if (action === 'createmission') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      return interaction.showModal(missionModal(organization));
    }

    if (action === 'apply') {
      const organization = getOrganizationForInteraction(interaction, organizationId);
      if (organizationDb.getMember(interaction.guildId, organization.id, interaction.user.id)?.status === 'active') return ephemeral(interaction, { content: 'ℹ️ Você já é membro desta organização.' });
      if (!['open', 'approval'].includes(organization.recruitment_status)) return ephemeral(interaction, { content: '❌ O recrutamento desta organização não aceita candidaturas agora.' });
      return interaction.showModal(applyModal(organization));
    }

    if (action === 'catalogsync') {
      getOrganizationForInteraction(interaction, organizationId, { manage: true });
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await orgDiscord.ensureCatalog(interaction.guild, { actorId: interaction.user.id, force: true });
      return interaction.editReply({ content: `✅ Catálogo sincronizado em ${result.channel}. A mensagem fixa foi atualizada.` });
    }

    if (action === 'appapprove') {
      const applicationId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const application = organizationDb.reviewApplication(interaction.guildId, organization.id, applicationId, { status: 'approved', reviewedBy: interaction.user.id });
      if (!application) return ephemeral(interaction, { content: '❌ Candidatura não encontrada.' });
      await orgDiscord.syncMemberDiscordRoles(interaction.guild, organizationDb.getOrganization(interaction.guildId, organization.id), application.user_id, { leader: false });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `✅ <@${application.user_id}> foi aprovado(a) e sincronizado(a) com a Dashboard.` });
    }

    if (action === 'appreject') {
      const applicationId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      return interaction.showModal(rejectModal(organization.id, applicationId));
    }

    if (action === 'memberedit') {
      const userId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const row = organizationDb.getMember(interaction.guildId, organization.id, userId);
      if (!row) return ephemeral(interaction, { content: '❌ Membro não encontrado.' });
      return interaction.showModal(memberEditModal(organization.id, row));
    }

    if (action === 'memberremove') {
      const userId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      organizationDb.removeMember(interaction.guildId, organization.id, userId, interaction.user.id);
      const updated = organizationDb.getOrganization(interaction.guildId, organization.id);
      await orgDiscord.syncMemberDiscordRoles(interaction.guild, updated, userId, { remove: true });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `✅ <@${userId}> foi removido(a) da organização.` });
    }

    if (action === 'setleader') {
      const userId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const row = organizationDb.getMember(interaction.guildId, organization.id, userId);
      if (!row) return ephemeral(interaction, { content: '❌ Escolha um membro cadastrado.' });
      const oldLeader = organization.leader_id;
      const updated = organizationDb.updateOrganization(interaction.guildId, organization.id, { leaderId: userId, coLeaderId: String(organization.co_leader_id || '') === String(userId) ? null : organization.co_leader_id }, interaction.user.id);
      if (oldLeader && oldLeader !== userId) await orgDiscord.syncMemberDiscordRoles(interaction.guild, updated, oldLeader, { leader: false });
      await orgDiscord.syncMemberDiscordRoles(interaction.guild, updated, userId, { leader: true });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `👑 <@${userId}> agora é o líder de **${updated.name}**.` });
    }

    if (action === 'setvice') {
      const userId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      if (String(organization.leader_id || '') === String(userId)) return ephemeral(interaction, { content: '❌ O líder não pode ser também o vice-líder.' });
      const row = organizationDb.getMember(interaction.guildId, organization.id, userId);
      if (!row) return ephemeral(interaction, { content: '❌ Escolha um membro cadastrado.' });
      const updated = organizationDb.updateOrganization(interaction.guildId, organization.id, { coLeaderId: userId }, interaction.user.id);
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `⭐ <@${userId}> agora é vice-líder de **${updated.name}**.` });
    }

    return false;
  },

  async handleModal(interaction) {
    const customId = String(interaction.customId || '');
    if (!customId.startsWith('orgs:')) return false;
    if (!ensureOrganizationsModule(interaction)) return ephemeral(interaction, { content: '❌ O módulo **Organizações** foi desativado antes desta ação ser concluída.' });
    const parts = customId.split(':');
    const action = parts[1];
    const organizationId = parts[2];

    if (action === 'addmembermodal') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const userId = idFromText(interaction.fields.getTextInputValue('user'));
      if (!userId) return ephemeral(interaction, { content: '❌ Informe um Discord ID ou menção válida.' });
      const discordMember = await interaction.guild.members.fetch(userId).catch(() => null);
      if (!discordMember || discordMember.user?.bot) return ephemeral(interaction, { content: '❌ Esse usuário não está no servidor ou é um bot.' });
      const roleId = resolveInternalRole(interaction.guildId, organization.id, interaction.fields.getTextInputValue('role'));
      const row = organizationDb.upsertMember({
        guildId: interaction.guildId,
        organizationId: organization.id,
        userId,
        characterName: interaction.fields.getTextInputValue('character'),
        roleId,
        status: interaction.fields.getTextInputValue('status') || 'active',
        notes: interaction.fields.getTextInputValue('notes'),
        actorId: interaction.user.id
      });
      await orgDiscord.syncMemberDiscordRoles(interaction.guild, organizationDb.getOrganization(interaction.guildId, organization.id), userId, { leader: String(organization.leader_id || '') === userId });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `✅ <@${row.user_id}> foi adicionado(a) a **${organization.name}** e já aparece na Dashboard.` });
    }

    if (action === 'editmodal') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const updated = organizationDb.updateOrganization(interaction.guildId, organization.id, {
        name: interaction.fields.getTextInputValue('name'),
        tag: interaction.fields.getTextInputValue('tag'),
        description: interaction.fields.getTextInputValue('description'),
        location: interaction.fields.getTextInputValue('location'),
        recruitmentStatus: interaction.fields.getTextInputValue('recruitment') || organization.recruitment_status
      }, interaction.user.id);
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `✅ **${updated.name}** foi atualizada. A Dashboard e o catálogo do Discord usarão os novos dados.` });
    }

    if (action === 'missionmodal') {
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const mission = organizationDb.createMission({
        guildId: interaction.guildId,
        organizationId: organization.id,
        title: interaction.fields.getTextInputValue('title'),
        description: interaction.fields.getTextInputValue('description'),
        missionType: interaction.fields.getTextInputValue('type') || 'special',
        reward: interaction.fields.getTextInputValue('reward'),
        progressTarget: Number.parseInt(interaction.fields.getTextInputValue('target'), 10) || 1,
        actorId: interaction.user.id
      });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `🎯 Missão **${mission.title}** criada em **${organization.name}**.` });
    }

    if (action === 'applymodal') {
      const organization = getOrganizationForInteraction(interaction, organizationId);
      const application = organizationDb.createApplication({
        guildId: interaction.guildId,
        organizationId: organization.id,
        userId: interaction.user.id,
        characterName: interaction.fields.getTextInputValue('character'),
        message: interaction.fields.getTextInputValue('message'),
        answers: {
          experience: interaction.fields.getTextInputValue('experience'),
          availability: interaction.fields.getTextInputValue('availability')
        },
        actorId: interaction.user.id
      });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `✅ Candidatura #${application.id} enviada para **${organization.name}**. O líder e a Staff verão a mesma solicitação na Dashboard.` });
    }

    if (action === 'rejectmodal') {
      const applicationId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const application = organizationDb.reviewApplication(interaction.guildId, organization.id, applicationId, {
        status: 'rejected',
        reviewNote: interaction.fields.getTextInputValue('reason'),
        reviewedBy: interaction.user.id
      });
      if (!application) return ephemeral(interaction, { content: '❌ Candidatura não encontrada.' });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `❌ Candidatura de <@${application.user_id}> recusada.` });
    }

    if (action === 'membereditmodal') {
      const userId = parts[3];
      const organization = getOrganizationForInteraction(interaction, organizationId, { manage: true });
      const existing = organizationDb.getMember(interaction.guildId, organization.id, userId);
      if (!existing) return ephemeral(interaction, { content: '❌ Membro não encontrado.' });
      const roleId = resolveInternalRole(interaction.guildId, organization.id, interaction.fields.getTextInputValue('role')) || existing.organization_role_id;
      const row = organizationDb.upsertMember({
        guildId: interaction.guildId,
        organizationId: organization.id,
        userId,
        characterName: interaction.fields.getTextInputValue('character'),
        roleId,
        status: interaction.fields.getTextInputValue('status') || existing.status,
        points: Number.parseInt(interaction.fields.getTextInputValue('points'), 10) || 0,
        notes: interaction.fields.getTextInputValue('notes'),
        actorId: interaction.user.id
      });
      await orgDiscord.syncMemberDiscordRoles(interaction.guild, organizationDb.getOrganization(interaction.guildId, organization.id), userId, { leader: String(organization.leader_id || '') === String(userId) });
      orgDiscord.scheduleGuildRefresh(interaction.guild, { actorId: interaction.user.id });
      return ephemeral(interaction, { content: `✅ <@${row.user_id}> atualizado(a) na organização e na Dashboard.` });
    }

    return false;
  }
};
