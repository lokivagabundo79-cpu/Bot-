const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");

const db = require("../database");
const { PRIMARY } = require("../utils/theme");
const schoolService = require("../systems/classes/school-service");

/* ==========================================================
                    RANKING ACADÊMICO
========================================================== */

const YEAR_CONFIG = {
  "1": { label: "1º Ano", emoji: "🎒", fallbackGoal: 80 },
  "2": { label: "2º Ano", emoji: "📘", fallbackGoal: 120 },
  "3": { label: "3º Ano", emoji: "🎓", fallbackGoal: 180 }
};

const TOP_LIMIT = 10;

function medal(position) {
  if (position === 1) return "🥇";
  if (position === 2) return "🥈";
  if (position === 3) return "🥉";
  return `**${position}.**`;
}

function formatPoints(value) {
  return new Intl.NumberFormat("pt-BR").format(Math.max(0, Number(value) || 0));
}

function goalFor(guildId, year) {
  const config = YEAR_CONFIG[String(year)];
  const settings = schoolService.settings(guildId);
  return Math.max(1, Number(settings?.thresholds?.[Number(year)] || config?.fallbackGoal || 1));
}

function progressBar(points, goal) {
  const safePoints = Math.max(0, Number(points) || 0);
  const safeGoal = Math.max(1, Number(goal) || 1);
  const percentage = Math.min(100, Math.floor((safePoints / safeGoal) * 100));
  const filled = Math.round(percentage / 10);
  return "█".repeat(filled) + "░".repeat(10 - filled) + ` ${percentage}%`;
}

function buildYearButtons(guildId, activeYear = null) {
  const row = new ActionRowBuilder();
  for (const [year, config] of Object.entries(YEAR_CONFIG)) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`school-ranking:${guildId}:${year}`)
        .setLabel(config.label)
        .setEmoji(config.emoji)
        .setStyle(activeYear === year ? ButtonStyle.Primary : ButtonStyle.Secondary)
    );
  }
  return row;
}

function buildHome(guild) {
  const embed = new EmbedBuilder()
    .setColor(PRIMARY)
    .setTitle("🌸・RANKING ACADÊMICO • KUROGANE")
    .setDescription("Escolha um ano abaixo para abrir o ranking.")
    .addFields(
      {
        name: "🎒 1º Ano",
        value: `**${formatPoints(goalFor(guild.id, 1))} pts** para avançar`,
        inline: true
      },
      {
        name: "📘 2º Ano",
        value: `**${formatPoints(goalFor(guild.id, 2))} pts** para avançar`,
        inline: true
      },
      {
        name: "🎓 3º Ano",
        value: `**${formatPoints(goalFor(guild.id, 3))} pts** para formatura`,
        inline: true
      }
    )
    .setFooter({ text: "GAKURAN RP IMPACT BR • Ranking Acadêmico" })
    .setTimestamp();

  return { embeds: [embed], components: [buildYearButtons(guild.id)] };
}

/* ==========================================================
                    BUSCAR RANKING DO ANO
========================================================== */

async function getYearRanking(guild, year) {
  const config = YEAR_CONFIG[String(year)];
  if (!config) return [];

  await guild.members.fetch().catch(() => null);
  schoolService.ensureDefaults(guild);
  const settings = schoolService.settings(guild.id);

  // A fonte da verdade agora é o ano reconhecido pelo sistema escolar. Isso
  // inclui cargo genérico (1º/2º/3º Ano), cargo de turma (2-A, 2-B...) e a
  // recuperação automática de cargos antigos pelo nome. Assim o ranking não
  // depende mais de existir um cargo genérico configurado para cada ano.
  const students = schoolService.studentsForYear(guild, Number(year), settings);

  return students
    .map(member => {
      const userData = db.getUser(guild.id, member.id);
      return {
        member,
        points: Math.max(0, Number(userData?.points) || 0)
      };
    })
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      return a.member.displayName.localeCompare(b.member.displayName, "pt-BR");
    });
}

async function buildYearPayload(interaction, year) {
  const config = YEAR_CONFIG[String(year)];
  if (!config) return null;

  const ranking = await getYearRanking(interaction.guild, year);
  const goal = goalFor(interaction.guildId, year);
  const top = ranking.slice(0, TOP_LIMIT);

  const lines = top.map((entry, index) => {
    const position = index + 1;
    return [
      `${medal(position)} ${entry.member}`,
      `> 📚 **${formatPoints(entry.points)}/${formatPoints(goal)} pontos**`,
      `> \`${progressBar(entry.points, goal)}\``
    ].join("\n");
  });

  const requesterIndex = ranking.findIndex(entry => entry.member.id === interaction.user.id);
  const description = [
    `### ${config.emoji} ${config.label}`,
    `Meta: **${formatPoints(goal)} Pontos Escolares**`,
    "",
    "━━━━━━━━━━━━━━━━━━━━",
    "",
    lines.length ? lines.join("\n\n") : "Ainda não há alunos reconhecidos nesse ano.",
    "",
    "━━━━━━━━━━━━━━━━━━━━"
  ];

  if (requesterIndex !== -1) {
    const requester = ranking[requesterIndex];
    description.push(
      "",
      `👤 **Sua posição:** #${requesterIndex + 1} de ${ranking.length}`,
      `📚 **Seus pontos:** ${formatPoints(requester.points)}/${formatPoints(goal)}`,
      `\`${progressBar(requester.points, goal)}\``
    );
  }

  const embed = new EmbedBuilder()
    .setColor(PRIMARY)
    .setTitle(`🌸・RANKING • ${config.label.toUpperCase()}`)
    .setDescription(description.join("\n").slice(0, 4096))
    .setFooter({ text: `Top ${Math.min(TOP_LIMIT, ranking.length)} • ${ranking.length} aluno(s)` })
    .setTimestamp();

  return {
    content: null,
    embeds: [embed],
    components: [buildYearButtons(interaction.guildId, String(year))]
  };
}

const data = new SlashCommandBuilder()
  .setName("ranking")
  .setDescription("Abre o ranking acadêmico por ano escolar.")
  .setDMPermission(false);

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: "❌ Use esse comando dentro do servidor.",
      flags: MessageFlags.Ephemeral
    });
  }
  return interaction.reply(buildHome(interaction.guild));
}

async function handleButton(interaction) {
  const customId = interaction.customId || "";
  if (!customId.startsWith("school-ranking:")) return false;

  const [, guildId, year] = customId.split(":");
  if (guildId !== interaction.guildId) return false;
  if (!YEAR_CONFIG[year]) return false;

  await interaction.deferUpdate();
  const payload = await buildYearPayload(interaction, year);
  await interaction.editReply(payload);
  return true;
}

module.exports = { data, execute, handleButton };
