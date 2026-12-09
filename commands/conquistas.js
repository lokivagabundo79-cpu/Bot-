const {
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const service =
  require(
    "../systems/achievements/service"
  );


const COLOR =
  0xF1C40F;


/*
==========================================================
                    BARRA
==========================================================
*/

function progressBar(
  current,
  goal
) {

  const percent =
    Math.max(
      0,
      Math.min(
        1,
        current / goal
      )
    );


  const filled =
    Math.round(
      percent * 10
    );


  return (
    "█".repeat(
      filled
    ) +
    "░".repeat(
      10 - filled
    )
  );
}


/*
==========================================================
                    COMANDO
==========================================================
*/

module.exports = {

  data:
    new SlashCommandBuilder()

      .setName(
        "conquistas"
      )

      .setDescription(
        "Mostra as conquistas do RP."
      )

      .addUserOption(
        option =>
          option

            .setName(
              "usuario"
            )

            .setDescription(
              "Usuário que deseja consultar."
            )

            .setRequired(
              false
            )
      ),


  async execute(
    interaction
  ) {

    const target =
      interaction.options
        .getUser(
          "usuario"
        ) ||
      interaction.user;


    const newlyUnlocked =
      service.syncAchievements(
        interaction.guildId,
        target.id
      );


    const achievements =
      service.getAchievementStatus(
        interaction.guildId,
        target.id
      );


    const unlocked =
      achievements.filter(
        achievement =>
          achievement.unlocked
      );


    const locked =
      achievements.filter(
        achievement =>
          !achievement.unlocked
      );


    /*
    ======================================================
                    DESBLOQUEADAS
    ======================================================
    */

    const unlockedText =
      unlocked.length
        ?
          unlocked
            .map(
              achievement => {

                let text =
                  `${achievement.emoji} **${achievement.name}** ✅`;


                if (
                  achievement.title
                ) {

                  text +=
                    `\n└ 🎖️ Título: **「 ${achievement.title} 」**`;
                }


                return text;
              }
            )
            .join(
              "\n\n"
            )
        :
          "Nenhuma conquista ainda.";


    /*
    ======================================================
                       BLOQUEADAS
    ======================================================
    */

    const lockedText =
      locked.length
        ?
          locked
            .map(
              achievement => {

                const current =
                  Math.min(
                    achievement.current,
                    achievement.goal
                  );


                return (
                  `${achievement.emoji} **${achievement.name}** 🔒\n` +
                  `${achievement.description}\n` +
                  `\`${progressBar(
                    current,
                    achievement.goal
                  )}\` ` +
                  `**${current}/${achievement.goal}**`
                );
              }
            )
            .join(
              "\n\n"
            )
        :
          "🏆 Todas as conquistas foram desbloqueadas!";


    const embed =
      new EmbedBuilder()

        .setColor(
          COLOR
        )

        .setAuthor({
          name:
            "Gakuran • Conquistas",

          iconURL:
            target.displayAvatarURL({
              size: 128
            })
        })

        .setThumbnail(
          target.displayAvatarURL({
            size: 256
          })
        )

        .setTitle(
          `🏆 Conquistas de ${target.username}`
        )

        .addFields(

          {
            name:
              `✅ Desbloqueadas • ${unlocked.length}`,

            value:
              unlockedText.slice(
                0,
                1024
              )
          },

          {
            name:
              `🔒 Restantes • ${locked.length}`,

            value:
              lockedText.slice(
                0,
                1024
              )
          }
        )

        .setFooter({
          text:
            `${unlocked.length}/${achievements.length} conquistas • GAKURAN RP IMPACT BR`
        })

        .setTimestamp();


    if (
      newlyUnlocked.length
    ) {

      embed.setDescription(
        "🎉 **Nova conquista desbloqueada!**\n" +
        newlyUnlocked
          .map(
            achievement =>
              `${achievement.emoji} **${achievement.name}**`
          )
          .join(
            "\n"
          )
      );
    }


    return interaction.reply({
      embeds: [
        embed
      ]
    });
  }
};