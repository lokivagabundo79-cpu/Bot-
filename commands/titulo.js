const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const achievementDb =
  require("../systems/achievements/database");

const service =
  require("../systems/achievements/service");

const {
  canManage
} = require("../utils/permissions");


const COLOR =
  0xF1C40F;


module.exports = {

  data:
    new SlashCommandBuilder()

      .setName(
        "titulo"
      )

      .setDescription(
        "Gerencia os títulos personalizados do RP."
      )


      /*
      ======================================================
                          VER
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "ver"
            )

            .setDescription(
              "Mostra o título de um jogador."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Jogador que deseja visualizar."
                  )

                  .setRequired(
                    false
                  )
            )
      )


      /*
      ======================================================
                         CRIAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "criar"
            )

            .setDescription(
              "Cria e equipa um título personalizado."
            )

            /*
            OBRIGATÓRIOS PRIMEIRO
            */

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Jogador que receberá o título."
                  )

                  .setRequired(
                    true
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "titulo"
                  )

                  .setDescription(
                    "Nome do título."
                  )

                  .setRequired(
                    true
                  )

                  .setMinLength(
                    2
                  )

                  .setMaxLength(
                    60
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "motivo"
                  )

                  .setDescription(
                    "Motivo pelo qual o jogador recebeu o título."
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    500
                  )
            )

            /*
            OPCIONAL POR ÚLTIMO
            */

            .addStringOption(
              option =>
                option

                  .setName(
                    "emoji"
                  )

                  .setDescription(
                    "Emoji do título. Exemplo: 👑"
                  )

                  .setRequired(
                    false
                  )

                  .setMaxLength(
                    32
                  )
            )
      )


      /*
      ======================================================
                         EDITAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "editar"
            )

            .setDescription(
              "Edita o título personalizado de um jogador."
            )

            /*
            OBRIGATÓRIOS PRIMEIRO
            */

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Jogador."
                  )

                  .setRequired(
                    true
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "titulo"
                  )

                  .setDescription(
                    "Novo nome do título."
                  )

                  .setRequired(
                    true
                  )

                  .setMinLength(
                    2
                  )

                  .setMaxLength(
                    60
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "motivo"
                  )

                  .setDescription(
                    "Motivo da alteração."
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    500
                  )
            )

            /*
            OPCIONAL POR ÚLTIMO
            */

            .addStringOption(
              option =>
                option

                  .setName(
                    "emoji"
                  )

                  .setDescription(
                    "Novo emoji. Vazio mantém o atual."
                  )

                  .setRequired(
                    false
                  )

                  .setMaxLength(
                    32
                  )
            )
      )


      /*
      ======================================================
                        REMOVER
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "remover"
            )

            .setDescription(
              "Remove o título de um jogador."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Jogador."
                  )

                  .setRequired(
                    true
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "motivo"
                  )

                  .setDescription(
                    "Motivo da remoção."
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    500
                  )
            )
      ),


  /*
  ========================================================
                       EXECUTE
  ========================================================
  */

  async execute(
    interaction
  ) {

    const sub =
      interaction.options
        .getSubcommand();


    /*
    ======================================================
                          VER
    ======================================================
    */

    if (
      sub ===
      "ver"
    ) {

      const target =
        interaction.options
          .getUser(
            "usuario"
          ) ||
        interaction.user;


      const title =
        service.getUserTitle(
          interaction.guildId,
          target.id
        );


      if (
        !title
      ) {

        return interaction.reply({

          content:
            `🏷️ ${target} não possui título.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      const embed =
        new EmbedBuilder()

          .setColor(
            COLOR
          )

          .setThumbnail(
            target.displayAvatarURL({
              size:
                256
            })
          )

          .setTitle(
            `${title.emoji || "🏷️"}・TÍTULO`
          )

          .setDescription(
            `## 「 ${title.title} 」\n\n${target}`
          )

          .setFooter({
            text:
              "GAKURAN RP IMPACT BR • Títulos"
          })

          .setTimestamp();


      if (
        title.source ===
          "custom" &&
        title.reason
      ) {

        embed.addFields({

          name:
            "📜 Motivo",

          value:
            title.reason,

          inline:
            false
        });
      }


      return interaction.reply({

        embeds: [
          embed
        ]
      });
    }


    /*
    ======================================================
                    PERMISSÃO STAFF
    ======================================================
    */

    if (
      !canManage(
        interaction.member
      )
    ) {

      return interaction.reply({

        content:
          "❌ Você não tem permissão para gerenciar títulos.",

        flags:
          MessageFlags.Ephemeral
      });
    }


    const target =
      interaction.options
        .getUser(
          "usuario",
          true
        );


    if (
      target.bot
    ) {

      return interaction.reply({

        content:
          "❌ Não é possível criar títulos para bots.",

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                         CRIAR
    ======================================================
    */

    if (
      sub ===
      "criar"
    ) {

      const existing =
        achievementDb.getCustomTitle(
          interaction.guildId,
          target.id
        );


      if (
        existing
      ) {

        return interaction.reply({

          content:
            `❌ ${target} já possui o título **${existing.title}**.\n` +
            "Use `/titulo editar` para alterar.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const title =
        interaction.options
          .getString(
            "titulo",
            true
          )
          .trim();


      const reason =
        interaction.options
          .getString(
            "motivo",
            true
          )
          .trim();


      const emoji =
        interaction.options
          .getString(
            "emoji"
          )
          ?.trim() ||
        "🏷️";


      const created =
        achievementDb.setCustomTitle(

          interaction.guildId,

          target.id,

          title,

          emoji,

          reason,

          interaction.user.id
        );


      achievementDb.clearSelectedTitle(
        interaction.guildId,
        target.id
      );


      await target
        .send({

          embeds: [

            new EmbedBuilder()

              .setColor(
                COLOR
              )

              .setTitle(
                "🎖️・VOCÊ RECEBEU UM TÍTULO"
              )

              .setDescription(
                `${created.emoji} ## 「 ${created.title} 」\n\n` +
                `📜 **Motivo:** ${created.reason}`
              )

              .setFooter({
                text:
                  "GAKURAN RP IMPACT BR"
              })

              .setTimestamp()
          ]
        })

        .catch(
          () =>
            null
        );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "🎖️・TÍTULO CRIADO"
            )

            .setDescription(
              `${created.emoji} ## 「 ${created.title} 」\n\n` +
              `👤 **Jogador:** ${target}\n` +
              `📜 **Motivo:** ${created.reason}\n\n` +
              "✅ O título já foi equipado no perfil."
            )

            .setThumbnail(
              target.displayAvatarURL({
                size:
                  256
              })
            )

            .setFooter({
              text:
                "GAKURAN RP IMPACT BR • Títulos"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                         EDITAR
    ======================================================
    */

    if (
      sub ===
      "editar"
    ) {

      const current =
        achievementDb.getCustomTitle(
          interaction.guildId,
          target.id
        );


      if (
        !current
      ) {

        return interaction.reply({

          content:
            `❌ ${target} não possui um título personalizado.\n` +
            "Use `/titulo criar` primeiro.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const title =
        interaction.options
          .getString(
            "titulo",
            true
          )
          .trim();


      const reason =
        interaction.options
          .getString(
            "motivo",
            true
          )
          .trim();


      const emoji =
        interaction.options
          .getString(
            "emoji"
          )
          ?.trim() ||
        current.emoji ||
        "🏷️";


      const updated =
        achievementDb.setCustomTitle(

          interaction.guildId,

          target.id,

          title,

          emoji,

          reason,

          interaction.user.id
        );


      await target
        .send({

          embeds: [

            new EmbedBuilder()

              .setColor(
                COLOR
              )

              .setTitle(
                "✏️・SEU TÍTULO FOI ATUALIZADO"
              )

              .setDescription(
                `${updated.emoji} ## 「 ${updated.title} 」\n\n` +
                `📜 **Motivo:** ${updated.reason}`
              )

              .setFooter({
                text:
                  "GAKURAN RP IMPACT BR"
              })

              .setTimestamp()
          ]
        })

        .catch(
          () =>
            null
        );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "✏️・TÍTULO ATUALIZADO"
            )

            .setDescription(
              `${updated.emoji} ## 「 ${updated.title} 」\n\n` +
              `👤 **Jogador:** ${target}\n` +
              `📜 **Motivo:** ${updated.reason}`
            )

            .setThumbnail(
              target.displayAvatarURL({
                size:
                  256
              })
            )

            .setFooter({
              text:
                "GAKURAN RP IMPACT BR • Títulos"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                        REMOVER
    ======================================================
    */

    if (
      sub ===
      "remover"
    ) {

      const current =
        service.getUserTitle(
          interaction.guildId,
          target.id
        );


      if (
        !current
      ) {

        return interaction.reply({

          content:
            `🏷️ ${target} não possui título para remover.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      const reason =
        interaction.options
          .getString(
            "motivo",
            true
          )
          .trim();


      achievementDb.clearCustomTitle(
        interaction.guildId,
        target.id
      );


      achievementDb.clearSelectedTitle(
        interaction.guildId,
        target.id
      );


      await target
        .send({

          embeds: [

            new EmbedBuilder()

              .setColor(
                0xED4245
              )

              .setTitle(
                "🗑️・SEU TÍTULO FOI REMOVIDO"
              )

              .setDescription(
                `**Título removido:** ${current.emoji || "🏷️"} 「 ${current.title} 」\n\n` +
                `📜 **Motivo:** ${reason}`
              )

              .setFooter({
                text:
                  "GAKURAN RP IMPACT BR"
              })

              .setTimestamp()
          ]
        })

        .catch(
          () =>
            null
        );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              0xED4245
            )

            .setTitle(
              "🗑️・TÍTULO REMOVIDO"
            )

            .setDescription(
              `👤 **Jogador:** ${target}\n` +
              `🏷️ **Título:** ${current.emoji || "🏷️"} 「 ${current.title} 」\n` +
              `📜 **Motivo:** ${reason}`
            )

            .setFooter({
              text:
                "GAKURAN RP IMPACT BR • Títulos"
            })

            .setTimestamp()
        ]
      });
    }
  }
};