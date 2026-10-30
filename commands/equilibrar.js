const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  EmbedBuilder
} = require('discord.js');
const crypto = require('node:crypto');
const schoolService = require('../systems/classes/school-service');

const data = new SlashCommandBuilder()
  .setName('equilibrar')
  .setDescription('Equilibra os alunos entre as turmas cadastradas no Nexora.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addIntegerOption(option =>
    option
      .setName('ano')
      .setDescription('Ano escolar que será equilibrado.')
      .addChoices(
        { name: '1º Ano', value: 1 },
        { name: '2º Ano', value: 2 },
        { name: '3º Ano', value: 3 }
      )
  );

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ Use este comando dentro do servidor.', flags: MessageFlags.Ephemeral });
  }
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({ content: '❌ Apenas administradores podem equilibrar as turmas.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    await interaction.guild.members.fetch();
  } catch (error) {
    console.error('❌ Erro ao buscar membros em /equilibrar:', error);
    return interaction.editReply('❌ Não consegui buscar os membros. Verifique o intent **Server Members / Guild Members**.');
  }

  const year = Number(interaction.options.getInteger('ano') || 1);
  try {
    schoolService.ensureDefaults(interaction.guild);
    const seed = crypto.randomUUID();
    const plan = schoolService.buildPlan(interaction.guild, 'balance', year, seed);
    const preview = schoolService.planSummary(plan);
    if (!preview.totalStudents) return interaction.editReply(`⚠️ Não encontrei alunos do **${year}º ano** para equilibrar.`);

    const result = await schoolService.executePlan(interaction.guild, plan, interaction.user.id);
    const counts = preview.classes.map(item => Number(item.after || 0));
    const difference = counts.length ? Math.max(...counts) - Math.min(...counts) : 0;
    const embed = new EmbedBuilder()
      .setColor(result.failed.length ? 0xFEE75C : 0x57F287)
      .setTitle('⚖️・TURMAS EQUILIBRADAS')
      .setDescription([
        `🎓 **Ano:** ${year}º`,
        `👥 **Alunos analisados:** ${preview.totalStudents}`,
        `🔁 **Alunos alterados:** ${result.changed}`,
        result.failed.length ? `⚠️ **Falhas:** ${result.failed.length}` : '✅ **Nenhuma falha.**',
        '',
        ...preview.classes.map(item => `• **${item.name}** — ${item.before} → **${item.after}** aluno(s)`),
        '',
        `⚖️ **Diferença final:** ${difference}`,
        '💾 Pontos, missões, advertências e demais dados não são alterados.'
      ].join('\n'))
      .setFooter({ text: `NEXORA • Executado por ${interaction.user.username}` })
      .setTimestamp();

    if (result.failed.length) {
      embed.addFields({
        name: '⚠️ Falhas',
        value: result.failed.slice(0, 15).map(item => `<@${item.userId}> • ${item.error}`).join('\n').slice(0, 1000)
      });
    }
    return interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error('❌ Erro em /equilibrar:', error);
    return interaction.editReply(`❌ ${String(error?.message || error)}`);
  }
}

module.exports = { data, execute };
