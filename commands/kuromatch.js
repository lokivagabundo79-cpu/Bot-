const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const kmdb = require(
  "../systems/kuromatch/database"
);

const {
  COLOR,
  FOOTER,
  identityModal,
  editMenuRows,
  editMenuEmbed
} = require(
  "../systems/kuromatch/utils"
);

const {
  handleKuroMatchInteraction,
  getDiscoveryPayload,
  buildProfilePayload,
  buildMatchesPayload,
  configPayload
} = require(
  "../systems/kuromatch/handlers"
);

const { getConfiguredCommandName } = require("../utils/guild-customization");

function matchCommand(guildId, subcommand) {
  return `/${getConfiguredCommandName(guildId, "kuromatch")} ${subcommand}`;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("kuromatch")
    .setDescription(
      "💕 Sistema de matches do servidor"
    )
    .setDMPermission(false)

    // =========================
    // CRIAR PERFIL
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("criar")
        .setDescription(
          "Cria seu perfil no sistema de matches"
        )
    )

    // =========================
    // VER PERFIL
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("perfil")
        .setDescription(
          "Mostra um perfil do sistema de matches"
        )
        .addUserOption((opt) =>
          opt
            .setName("usuario")
            .setDescription(
              "Usuário que você quer visualizar"
            )
            .setRequired(false)
        )
    )

    // =========================
    // DESCOBRIR
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("descobrir")
        .setDescription(
          "Descubra novos perfis"
        )
    )

    // =========================
    // MATCHES
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("matches")
        .setDescription(
          "Mostra seus matches"
        )
    )

    // =========================
    // CURTIDAS
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("curtidas")
        .setDescription(
          "Mostra quantas curtidas você recebeu"
        )
    )

    // =========================
    // EDITAR
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("editar")
        .setDescription(
          "Edita seu perfil"
        )
    )

    // =========================
    // CONFIGURAÇÕES
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("config")
        .setDescription(
          "Configura seu perfil de matches"
        )
    )

    // =========================
    // BLOQUEAR
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("bloquear")
        .setDescription(
          "Bloqueia um usuário no sistema de matches"
        )
        .addUserOption((opt) =>
          opt
            .setName("usuario")
            .setDescription(
              "Usuário que você deseja bloquear"
            )
            .setRequired(true)
        )
    )

    // =========================
    // DESBLOQUEAR
    // =========================
    .addSubcommand((sub) =>
      sub
        .setName("desbloquear")
        .setDescription(
          "Desbloqueia um usuário no sistema de matches"
        )
        .addUserOption((opt) =>
          opt
            .setName("usuario")
            .setDescription(
              "Usuário que você deseja desbloquear"
            )
            .setRequired(true)
        )
    ),

  // =====================================================
  // EXECUTE
  // =====================================================

  async execute(interaction) {
    try {
      const sub =
        interaction.options.getSubcommand();

      const guildId =
        interaction.guildId;

      const userId =
        interaction.user.id;

      // =========================
      // CRIAR
      // =========================

      if (sub === "criar") {
        const existing =
          kmdb.getProfile(
            guildId,
            userId
          );

        if (existing) {
          await interaction.reply({
            content:
              "💕 Você já possui um perfil.\n" +
              `Use \`${matchCommand(guildId, "editar")}\` para alterar suas informações.`,

            flags:
              MessageFlags.Ephemeral
          });

          return;
        }

        await interaction.showModal(
          identityModal(
            userId,
            null,
            "create"
          )
        );

        return;
      }

      // =========================
      // PERFIL
      // =========================

      if (sub === "perfil") {
        const target =
          interaction.options.getUser(
            "usuario"
          ) ||
          interaction.user;

        if (target.bot) {
          await interaction.reply({
            content:
              "❌ Bots não possuem perfil no KuroMatch.",

            flags:
              MessageFlags.Ephemeral
          });

          return;
        }

        const payload =
          await buildProfilePayload(
            interaction.client,
            guildId,
            target.id,

            target.id === userId
              ? userId
              : null
          );

        if (!payload) {
          await interaction.reply({
            content:
              "❌ Esse usuário ainda não possui perfil no KuroMatch.",

            flags:
              MessageFlags.Ephemeral
          });

          return;
        }

        await interaction.reply({
          ...payload,

          flags:
            MessageFlags.Ephemeral
        });

        return;
      }

      // =========================
      // VERIFICAR PERFIL
      // =========================

      const ownProfile =
        kmdb.getProfile(
          guildId,
          userId
        );

      if (
        !ownProfile &&
        ![
          "bloquear",
          "desbloquear"
        ].includes(sub)
      ) {
        await interaction.reply({
          content:
            "💕 Você ainda não possui um perfil.\n" +
            `Use \`${matchCommand(guildId, "criar")}\` primeiro.`,

          flags:
            MessageFlags.Ephemeral
        });

        return;
      }

      // =========================
      // DESCOBRIR
      // =========================

      if (
        sub === "descobrir"
      ) {
        await interaction.deferReply({
          flags:
            MessageFlags.Ephemeral
        });

        const payload =
          await getDiscoveryPayload(
            interaction.guild,
            userId
          );

        await interaction.editReply(
          payload
        );

        return;
      }

      // =========================
      // MATCHES
      // =========================

      if (
        sub === "matches"
      ) {
        await interaction.deferReply({
          flags:
            MessageFlags.Ephemeral
        });

        const payload =
          await buildMatchesPayload(
            interaction,
            0,
            userId
          );

        await interaction.editReply(
          payload
        );

        return;
      }

      // =========================
      // CURTIDAS
      // =========================

      if (
        sub === "curtidas"
      ) {
        const counts =
          kmdb.getProfileCounts(
            guildId,
            userId
          );

        const likes =
          Number(
            counts?.likes || 0
          );

        const superlikes =
          Number(
            counts?.superlikes || 0
          );

        const commonLikes =
          Math.max(
            0,
            likes - superlikes
          );

        const matches =
          Number(
            counts?.matches || 0
          );

        const embed =
          new EmbedBuilder()
            .setColor(COLOR)
            .setTitle(
              "❤️ Curtidas • KuroMatch"
            )
            .setDescription(
              [
                likes > 0
                  ? "Você recebeu **" + likes + " curtida" + (likes === 1 ? "" : "s") + "** no total."
                  : "Você ainda não recebeu curtidas.",

                "",

                "❤️ **Curtidas comuns:** " + commonLikes,
                "⭐ **Super Likes:** " + superlikes,
                "💞 **Matches ativos:** " + matches,

                "",
                "━━━━━━━━━━━━━━━━━━━━",
                "",

                "🔒 **Privacidade**",
                "A identidade de quem curtiu você continua escondida até acontecer um **match**.",

                likes === 0
                  ? `\n-# Use ${matchCommand(guildId, "descobrir")} para encontrar novos perfis.`
                  : ""
              ]
                .filter(Boolean)
                .join("\n")
            )
            .setFooter({
              text: FOOTER
            })
            .setTimestamp();

        await interaction.reply({
          embeds: [
            embed
          ],

          flags:
            MessageFlags.Ephemeral
        });

        return;
      }

      // =========================
      // EDITAR
      // =========================

      if (
        sub === "editar"
      ) {
        await interaction.reply({
          embeds: [
            editMenuEmbed()
          ],

          components:
            editMenuRows(
              userId
            ),

          flags:
            MessageFlags.Ephemeral
        });

        return;
      }

      // =========================
      // CONFIG
      // =========================

      if (
        sub === "config"
      ) {
        const payload =
          configPayload(
            guildId,
            userId
          );

        if (!payload) {
          await interaction.reply({
            content:
              "❌ Crie seu perfil primeiro.",

            flags:
              MessageFlags.Ephemeral
          });

          return;
        }

        await interaction.reply({
          ...payload,

          flags:
            MessageFlags.Ephemeral
        });

        return;
      }

      // =========================
      // BLOQUEAR
      // =========================

      if (
        sub === "bloquear"
      ) {
        const target =
          interaction.options.getUser(
            "usuario",
            true
          );

        if (
          target.id === userId
        ) {
          await interaction.reply({
            content:
              "❌ Você não pode bloquear a si mesmo.",

            flags:
              MessageFlags.Ephemeral
          });

          return;
        }

        if (target.bot) {
          await interaction.reply({
            content:
              "❌ Bots não participam do KuroMatch.",

            flags:
              MessageFlags.Ephemeral
          });

          return;
        }

        kmdb.blockUser(
          guildId,
          userId,
          target.id
        );

        const embed =
          new EmbedBuilder()
            .setColor(0xef4444)
            .setTitle(
              "🚫 Usuário bloqueado • KuroMatch"
            )
            .setDescription(
              [
                String(target) + " foi bloqueado no KuroMatch.",
                "",
                "A partir de agora:",
                "• Vocês não aparecem na descoberta um do outro.",
                "• Likes entre vocês são removidos.",
                "• Um match ativo entre vocês é encerrado.",
                "",
                "-# O bloqueio é privado. A outra pessoa não recebe um aviso do KuroMatch."
              ].join("\n")
            )
            .setThumbnail(
              target.displayAvatarURL({
                extension: "png",
                size: 256
              })
            )
            .setFooter({
              text: FOOTER
            })
            .setTimestamp();

        await interaction.reply({
          embeds: [
            embed
          ],

          flags:
            MessageFlags.Ephemeral
        });

        return;
      }

      // =========================
      // DESBLOQUEAR
      // =========================

      if (
        sub === "desbloquear"
      ) {
        const target =
          interaction.options.getUser(
            "usuario",
            true
          );

        if (
          target.id === userId
        ) {
          await interaction.reply({
            content:
              "❌ Você não pode desbloquear a si mesmo.",

            flags:
              MessageFlags.Ephemeral
          });

          return;
        }

        kmdb.unblockUser(
          guildId,
          userId,
          target.id
        );

        const embed =
          new EmbedBuilder()
            .setColor(COLOR)
            .setTitle(
              "✅ Usuário desbloqueado • KuroMatch"
            )
            .setDescription(
              [
                String(target) + " foi desbloqueado.",
                "",
                "Vocês poderão voltar a aparecer um para o outro quando estiverem elegíveis na descoberta.",
                "",
                "-# Likes e matches removidos pelo bloqueio não são restaurados automaticamente."
              ].join("\n")
            )
            .setThumbnail(
              target.displayAvatarURL({
                extension: "png",
                size: 256
              })
            )
            .setFooter({
              text: FOOTER
            })
            .setTimestamp();

        await interaction.reply({
          embeds: [
            embed
          ],

          flags:
            MessageFlags.Ephemeral
        });

        return;
      }

    } catch (error) {
      console.error(
        "[KuroMatch] Erro no comando:",
        error
      );

      const payload = {
        content:
          "❌ Ocorreu um erro ao executar o KuroMatch.\n" +
          "Verifique o console do bot.",

        flags:
          MessageFlags.Ephemeral
      };

      try {
        if (
          interaction.replied ||
          interaction.deferred
        ) {
          await interaction.followUp(
            payload
          );
        } else {
          await interaction.reply(
            payload
          );
        }
      } catch {}
    }
  },

  // =====================================================
  // BOTÕES
  // =====================================================
  //
  // Seu index.js pode chamar command.handleButton()
  // sem precisar criar outro interactionCreate.
  //

  async handleButton(interaction) {
    if (
      !interaction.customId?.startsWith(
        "km:"
      )
    ) {
      return false;
    }

    return handleKuroMatchInteraction(
      interaction
    );
  },

  // =====================================================
  // MODAIS
  // =====================================================

  async handleModal(interaction) {
    if (
      !interaction.customId?.startsWith(
        "km:"
      )
    ) {
      return false;
    }

    return handleKuroMatchInteraction(
      interaction
    );
  },

  // =====================================================
  // SELECT MENU
  // =====================================================

  async handleSelectMenu(
    interaction
  ) {
    if (
      !interaction.customId?.startsWith(
        "km:"
      )
    ) {
      return false;
    }

    return handleKuroMatchInteraction(
      interaction
    );
  }
};