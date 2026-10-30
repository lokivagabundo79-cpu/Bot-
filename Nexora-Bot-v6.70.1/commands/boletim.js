const {
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const db = require("../database");

const {
  canManageSchool
} = require("../utils/permissions");

const {
  COLORS,
  footer,
  line
} = require("../utils/style");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("boletim")
    .setDescription(
      "Gerencia o sistema de boletim escolar."
    )

    // =====================================================
    // VER BOLETIM
    // =====================================================

    .addSubcommand(sub =>
      sub
        .setName("ver")
        .setDescription(
          "Mostra o boletim de um aluno."
        )
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription(
              "Aluno que deseja consultar."
            )
            .setRequired(false)
        )
    )

    // =====================================================
    // DEFINIR NOTA
    // =====================================================

    .addSubcommand(sub =>
      sub
        .setName("definir")
        .setDescription(
          "Define ou altera a nota de um aluno."
        )
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription(
              "Aluno."
            )
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName("materia")
            .setDescription(
              "Matéria."
            )
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addNumberOption(option =>
          option
            .setName("nota")
            .setDescription(
              "Nota de 0 até 10."
            )
            .setMinValue(0)
            .setMaxValue(10)
            .setRequired(true)
        )
    )

    // =====================================================
    // REMOVER NOTA
    // =====================================================

    .addSubcommand(sub =>
      sub
        .setName("nota-remover")
        .setDescription(
          "Remove a nota de uma matéria."
        )
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription(
              "Aluno."
            )
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName("materia")
            .setDescription(
              "Matéria."
            )
            .setRequired(true)
            .setAutocomplete(true)
        )
    )

    // =====================================================
    // ADICIONAR MATÉRIA
    // =====================================================

    .addSubcommand(sub =>
      sub
        .setName("materia-adicionar")
        .setDescription(
          "Adiciona uma nova matéria ao boletim."
        )
        .addStringOption(option =>
          option
            .setName("nome")
            .setDescription(
              "Nome da nova matéria."
            )
            .setRequired(true)
            .setMaxLength(50)
        )
    )

    // =====================================================
    // REMOVER MATÉRIA
    // =====================================================

    .addSubcommand(sub =>
      sub
        .setName("materia-remover")
        .setDescription(
          "Remove uma matéria da lista ativa."
        )
        .addStringOption(option =>
          option
            .setName("nome")
            .setDescription(
              "Matéria que será removida."
            )
            .setRequired(true)
            .setAutocomplete(true)
        )
    )

    // =====================================================
    // LISTAR MATÉRIAS
    // =====================================================

    .addSubcommand(sub =>
      sub
        .setName("materia-listar")
        .setDescription(
          "Lista todas as matérias cadastradas."
        )
    ),

  // =======================================================
  // AUTOCOMPLETE
  // =======================================================

  async autocomplete(interaction) {
    try {
      const subjects =
        db.listSubjects(
          interaction.guildId
        );

      const focused =
        interaction.options.getFocused(
          true
        );

      const search =
        String(
          focused.value || ""
        )
          .toLowerCase()
          .trim();

      const filtered =
        subjects
          .filter(subject =>
            subject.name
              .toLowerCase()
              .includes(search)
          )
          .slice(0, 25);

      await interaction.respond(
        filtered.map(subject => ({
          name: subject.name,
          value: subject.slug
        }))
      );
    } catch (error) {
      console.error(
        "❌ Erro no autocomplete do boletim:",
        error
      );

      await interaction
        .respond([])
        .catch(() => {});
    }
  },

  // =======================================================
  // EXECUÇÃO
  // =======================================================

  async execute(interaction) {
    const sub =
      interaction.options.getSubcommand();

    // =====================================================
    // VER BOLETIM
    // =====================================================

    if (sub === "ver") {
      const target =
        interaction.options.getUser(
          "usuario"
        ) ||
        interaction.user;

      const grades =
        db.getGrades(
          interaction.guildId,
          target.id
        );

      if (!grades.length) {
        const embed =
          new EmbedBuilder()
            .setTitle(
              "📚 〔 BOLETIM ESCOLAR 〕"
            )
            .setDescription(
              `${line()}\n` +
              `👤 **Aluno:** ${target}\n\n` +
              `📭 Nenhuma nota registrada para este aluno.\n` +
              `${line()}`
            )
            .setThumbnail(
              target.displayAvatarURL({
                size: 256
              })
            )
            .setColor(
              COLORS.primary
            )
            .setTimestamp();

        return interaction.reply({
          embeds: [
            footer(embed)
          ]
        });
      }

      const total =
        grades.reduce(
          (sum, item) =>
            sum +
            Number(
              item.grade
            ),
          0
        );

      const average =
        total /
        grades.length;

      const gradesText =
        grades
          .map(item => {
            const grade =
              Number(
                item.grade
              );

            let emoji =
              "🔴";

            if (grade >= 9) {
              emoji = "🟢";
            } else if (
              grade >= 7
            ) {
              emoji = "🔵";
            } else if (
              grade >= 5
            ) {
              emoji = "🟡";
            }

            return (
              `${emoji} **${item.subject_name || item.subject}**\n` +
              `└ ⭐ **${grade.toFixed(1)}**`
            );
          })
          .join("\n\n");

      let averageEmoji =
        "🔴";

      if (average >= 9) {
        averageEmoji = "🟢";
      } else if (
        average >= 7
      ) {
        averageEmoji = "🔵";
      } else if (
        average >= 5
      ) {
        averageEmoji = "🟡";
      }

      let status =
        "❌ BAIXO APROVEITAMENTO";

      if (average >= 7) {
        status =
          "✅ BOM APROVEITAMENTO";
      } else if (
        average >= 5
      ) {
        status =
          "⚠️ PRECISA MELHORAR";
      }

      let color =
        COLORS.danger;

      if (average >= 7) {
        color =
          COLORS.success;
      } else if (
        average >= 5
      ) {
        color =
          COLORS.primary;
      }

      const embed =
        new EmbedBuilder()
          .setTitle(
            `📚 〔 BOLETIM • ${target.username} 〕`
          )
          .setDescription(
            `${line()}\n` +
            `👤 **Aluno:** ${target}\n\n` +

            `📖 **NOTAS REGISTRADAS**\n\n` +
            `${gradesText}\n\n` +

            `${line()}\n` +

            `${averageEmoji} **MÉDIA GERAL**\n` +
            `## ${average.toFixed(1)}\n\n` +

            `📊 **Matérias avaliadas:** ${grades.length}\n` +
            `🎓 **Situação:** ${status}\n` +

            `${line()}`
          )
          .setThumbnail(
            target.displayAvatarURL({
              size: 256
            })
          )
          .setColor(
            color
          )
          .setTimestamp();

      return interaction.reply({
        embeds: [
          footer(embed)
        ]
      });
    }

    // =====================================================
    // DEFINIR NOTA
    // =====================================================

    if (sub === "definir") {
      if (
        !canManageSchool(
          interaction.member
        )
      ) {
        return interaction.reply({
          content:
            "❌ Apenas Administradores, Staff ou Professores podem alterar notas.",
          ephemeral: true
        });
      }

      const target =
        interaction.options.getUser(
          "usuario",
          true
        );

      const subjectValue =
        interaction.options.getString(
          "materia",
          true
        );

      const grade =
        interaction.options.getNumber(
          "nota",
          true
        );

      const subject =
        db.getSubject(
          interaction.guildId,
          subjectValue
        );

      if (
        !subject ||
        !subject.active
      ) {
        return interaction.reply({
          content:
            "❌ Essa matéria não está cadastrada no boletim.",
          ephemeral: true
        });
      }

      try {
        const grades =
          db.setGrade(
            interaction.guildId,
            target.id,
            subject.slug,
            grade,
            interaction.user.id
          );

        const embed =
          new EmbedBuilder()
            .setTitle(
              "📝 〔 NOTA REGISTRADA 〕"
            )
            .setDescription(
              `${line()}\n` +

              `👤 **Aluno**\n` +
              `${target}\n\n` +

              `📖 **Matéria**\n` +
              `${subject.name}\n\n` +

              `⭐ **Nota registrada**\n` +
              `## ${Number(grade).toFixed(1)}\n\n` +

              `👨‍🏫 **Responsável**\n` +
              `${interaction.user}\n\n` +

              `📊 **Total de matérias avaliadas:** ${grades.length}\n` +

              `${line()}`
            )
            .setThumbnail(
              target.displayAvatarURL({
                size: 256
              })
            )
            .setColor(
              COLORS.success
            )
            .setTimestamp();

        return interaction.reply({
          embeds: [
            footer(embed)
          ]
        });
      } catch (error) {
        console.error(
          "❌ Erro ao definir nota:",
          error
        );

        return interaction.reply({
          content:
            `❌ ${error.message || "Não foi possível registrar a nota."}`,
          ephemeral: true
        });
      }
    }

    // =====================================================
    // REMOVER NOTA
    // =====================================================

    if (
      sub === "nota-remover"
    ) {
      if (
        !canManageSchool(
          interaction.member
        )
      ) {
        return interaction.reply({
          content:
            "❌ Apenas Administradores, Staff ou Professores podem remover notas.",
          ephemeral: true
        });
      }

      const target =
        interaction.options.getUser(
          "usuario",
          true
        );

      const subjectValue =
        interaction.options.getString(
          "materia",
          true
        );

      const subject =
        db.getSubject(
          interaction.guildId,
          subjectValue
        );

      if (!subject) {
        return interaction.reply({
          content:
            "❌ Essa matéria não existe.",
          ephemeral: true
        });
      }

      try {
        const removed =
          db.removeGrade(
            interaction.guildId,
            target.id,
            subject.slug
          );

        if (!removed) {
          return interaction.reply({
            content:
              `❌ ${target} não possui nota registrada em **${subject.name}**.`,
            ephemeral: true
          });
        }

        const embed =
          new EmbedBuilder()
            .setTitle(
              "🗑️ 〔 NOTA REMOVIDA 〕"
            )
            .setDescription(
              `${line()}\n` +

              `👤 **Aluno:** ${target}\n\n` +

              `📖 **Matéria:** ${subject.name}\n\n` +

              `👨‍🏫 **Responsável:** ${interaction.user}\n\n` +

              `✅ A nota foi removida com sucesso.\n` +

              `${line()}`
            )
            .setThumbnail(
              target.displayAvatarURL({
                size: 128
              })
            )
            .setColor(
              COLORS.success
            )
            .setTimestamp();

        return interaction.reply({
          embeds: [
            footer(embed)
          ]
        });
      } catch (error) {
        console.error(
          "❌ Erro ao remover nota:",
          error
        );

        return interaction.reply({
          content:
            `❌ ${error.message || "Não foi possível remover a nota."}`,
          ephemeral: true
        });
      }
    }

    // =====================================================
    // ADICIONAR MATÉRIA
    // =====================================================

    if (
      sub === "materia-adicionar"
    ) {
      if (
        !canManageSchool(
          interaction.member
        )
      ) {
        return interaction.reply({
          content:
            "❌ Apenas Administradores, Staff ou Professores podem adicionar matérias.",
          ephemeral: true
        });
      }

      const name =
        interaction.options
          .getString(
            "nome",
            true
          )
          .trim();

      try {
        const subject =
          db.addSubject(
            interaction.guildId,
            name
          );

        const embed =
          new EmbedBuilder()
            .setTitle(
              "📖 〔 MATÉRIA ADICIONADA 〕"
            )
            .setDescription(
              `${line()}\n` +

              `✅ A matéria **${subject.name}** foi adicionada ao sistema escolar.\n\n` +

              `👨‍🏫 **Responsável:** ${interaction.user}\n\n` +

              `📚 Ela já pode ser selecionada em **/boletim definir**.\n` +

              `${line()}`
            )
            .setColor(
              COLORS.success
            )
            .setTimestamp();

        return interaction.reply({
          embeds: [
            footer(embed)
          ]
        });
      } catch (error) {
        console.error(
          "❌ Erro ao adicionar matéria:",
          error
        );

        return interaction.reply({
          content:
            `❌ ${error.message || "Não foi possível adicionar a matéria."}`,
          ephemeral: true
        });
      }
    }

    // =====================================================
    // REMOVER MATÉRIA
    // =====================================================

    if (
      sub === "materia-remover"
    ) {
      if (
        !canManageSchool(
          interaction.member
        )
      ) {
        return interaction.reply({
          content:
            "❌ Apenas Administradores, Staff ou Professores podem remover matérias.",
          ephemeral: true
        });
      }

      const subjectValue =
        interaction.options.getString(
          "nome",
          true
        );

      const subject =
        db.getSubject(
          interaction.guildId,
          subjectValue
        );

      if (
        !subject ||
        !subject.active
      ) {
        return interaction.reply({
          content:
            "❌ Matéria não encontrada.",
          ephemeral: true
        });
      }

      try {
        const removed =
          db.removeSubject(
            interaction.guildId,
            subject.slug
          );

        if (!removed) {
          return interaction.reply({
            content:
              "❌ Não foi possível remover essa matéria.",
            ephemeral: true
          });
        }

        const embed =
          new EmbedBuilder()
            .setTitle(
              "📕 〔 MATÉRIA REMOVIDA 〕"
            )
            .setDescription(
              `${line()}\n` +

              `📖 **Matéria:** ${subject.name}\n\n` +

              `👨‍🏫 **Responsável:** ${interaction.user}\n\n` +

              `✅ A matéria foi removida da lista ativa.\n\n` +

              `⚠️ As notas antigas continuam salvas no banco de dados.\n` +

              `${line()}`
            )
            .setColor(
              COLORS.success
            )
            .setTimestamp();

        return interaction.reply({
          embeds: [
            footer(embed)
          ]
        });
      } catch (error) {
        console.error(
          "❌ Erro ao remover matéria:",
          error
        );

        return interaction.reply({
          content:
            `❌ ${error.message || "Não foi possível remover a matéria."}`,
          ephemeral: true
        });
      }
    }

    // =====================================================
    // LISTAR MATÉRIAS
    // =====================================================

    if (
      sub === "materia-listar"
    ) {
      const subjects =
        db.listSubjects(
          interaction.guildId
        );

      if (!subjects.length) {
        return interaction.reply({
          content:
            "📚 Não há matérias cadastradas."
        });
      }

      const text =
        subjects
          .map(
            (
              subject,
              index
            ) =>
              `**${String(index + 1).padStart(2, "0")}**・📖 ${subject.name}`
          )
          .join("\n");

      const embed =
        new EmbedBuilder()
          .setTitle(
            "📚 〔 MATÉRIAS ESCOLARES 〕"
          )
          .setDescription(
            `${line()}\n` +

            `${text}\n\n` +

            `${line()}\n` +

            `📌 **Total:** ${subjects.length} matéria(s)`
          )
          .setColor(
            COLORS.primary
          )
          .setTimestamp();

      return interaction.reply({
        embeds: [
          footer(embed)
        ]
      });
    }
  }
};