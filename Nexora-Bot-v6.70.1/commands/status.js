const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const db = require("../database");
const schoolService = require("../systems/classes/school-service");

const PRIMARY = 0xD946EF;

const YEAR_ROLES = {
  1: {
    key: "year_1",
    id: null,
    label: "1º Ano",
    emoji: "🎒",
    goal: 80
  },
  2: {
    key: "year_2",
    id: null,
    label: "2º Ano",
    emoji: "📘",
    goal: 120
  },
  3: {
    key: "year_3",
    id: null,
    label: "3º Ano",
    emoji: "🎓",
    goal: 180
  }
};


function approvalLabel(status) {
  if (status === "approved") return "🟢 Aprovado";
  if (status === "rejected") return "🔴 Reprovado";
  return "🟡 Pendente";
}

function getYear(member) {
  if (!member?.guild) return null;
  return schoolService.currentYear(
    member,
    schoolService.settings(member.guild.id)
  );
}

function getClass(member) {
  if (!member?.guild) return null;
  return schoolService.currentClasses(member)[0] || null;
}

function progressBar(value, goal, size = 12) {
  const safe = Math.max(0, Number(value) || 0);
  const safeGoal = Math.max(1, Number(goal) || 1);
  const ratio = Math.min(1, safe / safeGoal);
  const filled = Math.round(ratio * size);

  return (
    "█".repeat(filled) +
    "░".repeat(size - filled)
  );
}

function formatNumber(value) {
  return new Intl.NumberFormat("pt-BR").format(
    Math.max(0, Number(value) || 0)
  );
}

const data = new SlashCommandBuilder()
  .setName("status")
  .setDescription("Mostra o perfil acadêmico de um jogador.")
  .addUserOption(option =>
    option
      .setName("usuario")
      .setDescription("Jogador que deseja consultar.")
      .setRequired(false)
  );

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: "❌ Use este comando dentro do servidor.",
      flags: MessageFlags.Ephemeral
    });
  }

  const target =
    interaction.options.getUser("usuario") ||
    interaction.user;

  const member =
    interaction.guild.members.cache.get(target.id) ||
    await interaction.guild.members
      .fetch(target.id)
      .catch(() => null);

  const userData =
    db.getUser(
      interaction.guildId,
      target.id
    );

  const approval =
    db.getApproval(
      interaction.guildId,
      target.id
    );

  const year = getYear(member);
  const classInfo = getClass(member);

  const points =
    Math.max(
      0,
      Number(userData?.points) || 0
    );

  const delinquent =
    Math.max(
      0,
      Number(userData?.delinquent_points) || 0
    );

  const schoolSettings = schoolService.settings(interaction.guildId);
  const yearConfig =
    year
      ? {
          ...YEAR_ROLES[year],
          goal: Math.max(1, Number(schoolSettings?.thresholds?.[year] || YEAR_ROLES[year].goal))
        }
      : null;

  let progressionText =
    "Sem ano escolar identificado.";

  if (yearConfig) {
    const targetText =
      year === 3
        ? "Meta de formatura"
        : "Meta para avançar";

    progressionText = [
      `${yearConfig.emoji} **${yearConfig.label}**`,
      `${targetText}: **${formatNumber(yearConfig.goal)} pts**`,
      `\`${progressBar(points, yearConfig.goal)}\` **${Math.min(
        100,
        Math.floor(
          (points / Math.max(1, yearConfig.goal)) * 100
        )
      )}%**`
    ].join("\n");
  }

  const embed =
    new EmbedBuilder()
      .setColor(PRIMARY)
      .setAuthor({
        name: target.username,
        iconURL: target.displayAvatarURL({
          size: 128
        })
      })
      .setTitle("🌸・PERFIL ACADÊMICO")
      .setThumbnail(
        target.displayAvatarURL({
          size: 512
        })
      )
      .setDescription(
        [
          `${target}`,
          "",
          progressionText
        ].join("\n")
      )
      .addFields(
        {
          name: "📋 Aprovação",
          value: approvalLabel(
            approval?.status
          ),
          inline: true
        },
        {
          name: "🏫 Turma",
          value: classInfo
            ? (classInfo.roleId ? `<@&${classInfo.roleId}>` : `🏫 ${classInfo.name}`)
            : "—",
          inline: true
        },
        {
          name: "🏆 Pontos",
          value: `**${formatNumber(points)}**`,
          inline: true
        },
        {
          name: "📛 Delinquência",
          value: `**${formatNumber(delinquent)} pts**`,
          inline: true
        },
        {
          name: "🪪 ID",
          value: `\`${target.id}\``,
          inline: true
        },
        {
          name: "📌 Situação",
          value:
            year === 3 && yearConfig && points >= yearConfig.goal
              ? "🎓 Apto à formatura"
              : yearConfig && points >= yearConfig.goal
                ? "✨ Meta atingida"
                : "📚 Em progresso",
          inline: true
        }
      )
      .setFooter({
        text:
          "GAKURAN RP IMPACT BR • Perfil Acadêmico"
      })
      .setTimestamp();

  if (approval?.reason) {
    embed.addFields({
      name: "📝 Última avaliação",
      value: String(
        approval.reason
      ).slice(0, 1000)
    });
  }

  return interaction.reply({
    embeds: [embed]
  });
}

module.exports = {
  data,
  execute
};
