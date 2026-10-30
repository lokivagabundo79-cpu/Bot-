const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const { PRIMARY } = require('../utils/theme');
const { applyModuleAppearance } = require('../utils/module-appearance');
const schoolDb = require('../systems/classes/school-database');
const schoolService = require('../systems/classes/school-service');

async function fetchMembers(guild) {
  await guild.members.fetch().catch(() => null);
  schoolService.ensureDefaults(guild);
}

function classesForGuild(guild, year = null) {
  return schoolDb.listClasses(guild.id, { activeOnly: true, year });
}

function classCount(guild, item) {
  const role = item.roleId ? guild.roles.cache.get(String(item.roleId)) : null;
  return role ? role.members.filter(member => !member.user?.bot).size : null;
}

function yearLabel(year) {
  return `${Number(year)}º Ano`;
}

function buildNavigation(guild, activeYear = null, activeClassId = null) {
  const rows = [];
  const top = [
    new ButtonBuilder()
      .setCustomId(`classes:home:${guild.id}`)
      .setLabel('Resumo')
      .setEmoji('🏫')
      .setStyle(!activeYear && !activeClassId ? ButtonStyle.Primary : ButtonStyle.Secondary),
    ...[1, 2, 3].map(year => new ButtonBuilder()
      .setCustomId(`classes:year:${guild.id}:${year}`)
      .setLabel(yearLabel(year))
      .setStyle(Number(activeYear) === year ? ButtonStyle.Primary : ButtonStyle.Secondary))
  ];
  rows.push(new ActionRowBuilder().addComponents(top));

  if (activeYear) {
    const classes = classesForGuild(guild, activeYear).slice(0, 20);
    for (let i = 0; i < classes.length && rows.length < 5; i += 5) {
      rows.push(new ActionRowBuilder().addComponents(
        classes.slice(i, i + 5).map(item => new ButtonBuilder()
          .setCustomId(`classes:view:${guild.id}:${item.id}`)
          .setLabel(String(item.name || 'Turma').slice(0, 80))
          .setStyle(String(activeClassId || '') === String(item.id) ? ButtonStyle.Primary : ButtonStyle.Secondary))
      ));
    }
  }
  return rows;
}

function buildHome(guild) {
  const classes = classesForGuild(guild);
  const byYear = { 1: [], 2: [], 3: [] };
  for (const item of classes) byYear[item.year]?.push({ ...item, count: classCount(guild, item) });

  const lines = [];
  for (const year of [1, 2, 3]) {
    lines.push(`**${yearLabel(year)}**`);
    if (!byYear[year].length) {
      lines.push('— Nenhuma turma cadastrada.');
    } else {
      for (const item of byYear[year]) {
        const roleText = item.count === null
          ? '⚠ cargo não vinculado'
          : `${item.count} aluno(s)`;
        lines.push(`🏫 **${item.name}**${item.roomName ? ` • ${item.roomName}` : ''} — ${roleText}`);
      }
    }
    lines.push('');
  }

  const valid = classes.map(item => classCount(guild, item)).filter(value => typeof value === 'number');
  const total = valid.reduce((sum, value) => sum + value, 0);
  const missing = classes.filter(item => classCount(guild, item) === null).length;
  const embed = new EmbedBuilder()
    .setColor(PRIMARY)
    .setTitle('🏫・TURMAS • NEXORA')
    .setDescription(lines.join('\n').slice(0, 3900))
    .addFields(
      { name: '👥 Vínculos em turmas', value: `**${total}**`, inline: true },
      { name: '🏫 Turmas ativas', value: `**${classes.length}**`, inline: true },
      { name: '🔗 Sem cargo', value: `**${missing}**`, inline: true }
    )
    .setFooter({ text: 'Escolha 1º, 2º ou 3º Ano para abrir as turmas • vínculos são configurados na Dashboard Nexora' });
  applyModuleAppearance(embed, guild.id, 'classes', { footer:false });

  return { embeds: [embed], components: buildNavigation(guild) };
}

function buildYear(guild, year) {
  const y = Math.max(1, Math.min(3, Number(year) || 1));
  const classes = classesForGuild(guild, y);
  const lines = classes.map(item => {
    const count = classCount(guild, item);
    return `🏫 **${item.name}**${item.roomName ? ` • ${item.roomName}` : ''}\n└ ${count === null ? '⚠ Cargo não vinculado' : `👥 ${count} aluno(s)`}`;
  });
  const embed = new EmbedBuilder()
    .setColor(PRIMARY)
    .setTitle(`🎓・${yearLabel(y)} • TURMAS`)
    .setDescription(lines.length ? lines.join('\n\n').slice(0, 3900) : 'Nenhuma turma cadastrada para este ano.')
    .setFooter({ text: 'Clique em uma turma abaixo para ver os alunos' });
  applyModuleAppearance(embed, guild.id, 'classes', { footer:false });
  return { embeds: [embed], components: buildNavigation(guild, y) };
}

function resolveClass(guild, input) {
  const value = String(input || '').trim();
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  return classesForGuild(guild).find(item =>
    String(item.id) === value ||
    String(item.name || '').toLowerCase() === value.toLowerCase() ||
    String(item.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === normalized
  ) || null;
}

function buildRoster(guild, classIdOrName) {
  const item = resolveClass(guild, classIdOrName);
  if (!item) {
    return { content: '❌ Turma não encontrada. Abra `/turmas ver` e escolha o ano.', embeds: [], components: buildNavigation(guild) };
  }
  const role = item.roleId ? guild.roles.cache.get(String(item.roleId)) : null;
  if (!role) {
    return {
      content: `❌ A turma **${item.name}** ainda não possui um cargo válido vinculado.\nAbra a Dashboard → **Vínculos → Cargos → Turmas** e escolha/crie o cargo.`,
      embeds: [],
      components: buildNavigation(guild, item.year, item.id)
    };
  }
  const members = [...role.members.values()]
    .filter(member => !member.user?.bot)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'));
  const lines = members.map((member, index) => `**${index + 1}.** ${member}`);
  const embed = new EmbedBuilder()
    .setColor(PRIMARY)
    .setTitle(`🏫・${String(item.name).toUpperCase()}`)
    .setDescription(lines.length ? lines.join('\n').slice(0, 3900) : 'Nenhum aluno nessa turma.')
    .addFields(
      { name: '📚 Ano', value: yearLabel(item.year), inline: true },
      { name: '🚪 Sala', value: item.roomName || 'Não definida', inline: true },
      { name: '👥 Alunos', value: String(members.length), inline: true },
      { name: '🔗 Cargo', value: role.toString(), inline: false }
    )
    .setFooter({ text: 'Lista baseada no cargo vinculado à turma' });
  applyModuleAppearance(embed, guild.id, 'classes', { footer:false });
  return { content: null, embeds: [embed], components: buildNavigation(guild, item.year, item.id) };
}

const data = new SlashCommandBuilder()
  .setName('turmas')
  .setDescription('Visualiza as turmas cadastradas no Nexora.')
  .addSubcommand(sub => sub.setName('ver').setDescription('Abre o painel das turmas.'))
  .addSubcommand(sub => sub
    .setName('alunos')
    .setDescription('Mostra os alunos de uma turma.')
    .addStringOption(option => option
      .setName('turma')
      .setDescription('Nome ou ID da turma. Ex.: Turma 2-A')
      .setRequired(true)));

async function execute(interaction) {
  if (!interaction.guild) return interaction.reply({ content: '❌ Use este comando dentro do servidor.', flags: MessageFlags.Ephemeral });
  await fetchMembers(interaction.guild);
  const sub = interaction.options.getSubcommand();
  if (sub === 'ver') return interaction.reply(buildHome(interaction.guild));
  return interaction.reply(buildRoster(interaction.guild, interaction.options.getString('turma', true)));
}

async function handleButton(interaction) {
  const customId = interaction.customId || '';
  if (!customId.startsWith('classes:')) return false;
  const parts = customId.split(':');
  const action = parts[1];
  const guildId = parts[2];
  const value = parts.slice(3).join(':');
  if (guildId !== interaction.guildId) return false;

  await fetchMembers(interaction.guild);
  let payload = null;
  if (action === 'home') payload = buildHome(interaction.guild);
  else if (action === 'year') payload = buildYear(interaction.guild, Number(value));
  else if (action === 'view') payload = buildRoster(interaction.guild, value);
  if (!payload) return false;

  await interaction.deferUpdate();
  await interaction.editReply(payload);
  return true;
}

module.exports = { data, execute, handleButton };
