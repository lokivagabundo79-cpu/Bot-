const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");


const COLOR = 0xED4245;


/*
==========================================================
                    FRASES ALEATÓRIAS
==========================================================
*/

const FRASES = [

  "🍅 **TOMA!** Um tomate acertou em cheio.",

  "🍅 O tomate voou pelo corredor da Kurogane e encontrou seu alvo.",

  "💥 **PLOC!** O tomate explodiu com precisão assustadora.",

  "🍅 Tentou desviar... mas o tomate fez curva.",

  "🚨 Ataque de tomate autorizado pela administração.",

  "🍅 Foi atingido por um tomate de qualidade duvidosa.",

  "💀 Nem deu tempo de reagir. O tomate já tinha chegado.",

  "🍅 Um tomate misterioso surgiu do nada e acertou o alvo.",

  "🎯 Precisão: **100%**. Dignidade: **0%**.",

  "🍅 A Kurogane acaba de registrar mais uma vítima do tomate."
];


/*
==========================================================
                    QUANTIDADE ALEATÓRIA
==========================================================
*/

function randomTomatoes() {

  return Math.floor(
    Math.random() * 5
  ) + 1;
}


/*
==========================================================
                    FRASE ALEATÓRIA
==========================================================
*/

function randomPhrase() {

  return FRASES[
    Math.floor(
      Math.random() *
      FRASES.length
    )
  ];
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
        "jogar-tomate"
      )

      .setDescription(
        "Joga um tomate em alguém."
      )

      /*
      O próprio Discord limita o comando
      para Administradores.
      */

      .setDefaultMemberPermissions(
        PermissionFlagsBits.Administrator
      )

      .addUserOption(
        option =>
          option

            .setName(
              "usuario"
            )

            .setDescription(
              "Pessoa que vai levar o tomate."
            )

            .setRequired(
              true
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

    /*
    ======================================================
                 SEGUNDA PROTEÇÃO ADMIN
    ======================================================
    */

    if (
      !interaction.memberPermissions
        ?.has(
          PermissionFlagsBits.Administrator
        )
    ) {

      return interaction.reply({

        content:
          "⛔ Só **Administradores** podem jogar tomates.",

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


    /*
    ======================================================
                   NÃO ATACAR BOT
    ======================================================
    */

    if (
      target.bot
    ) {

      return interaction.reply({

        content:
          "🤖 Você tentou jogar um tomate em um bot. Ele não sentiu nada.",

        flags:
          MessageFlags.Ephemeral
      });
    }


    const tomatoes =
      randomTomatoes();


    const phrase =
      randomPhrase();


    /*
    ======================================================
                       EMBED
    ======================================================
    */

    const embed =
      new EmbedBuilder()

        .setColor(
          COLOR
        )

        .setTitle(
          "🍅・ATAQUE DE TOMATE"
        )

        .setDescription(

          `# 🍅💥 ${target}\n\n` +

          `${phrase}\n\n` +

          `━━━━━━━━━━━━━━━━━━━━\n` +

          `🍅 **Tomates lançados:** ${tomatoes}\n` +

          `👮 **Responsável:** ${interaction.user}\n\n` +

          `-# Você acaba de ser oficialmente tomateado pela administração.`
        )

        .setThumbnail(
          target.displayAvatarURL({
            size:
              256
          })
        )

        .setFooter({
          text:
            "GAKURAN RP IMPACT BR • Tribunal do Tomate"
        })

        .setTimestamp();


    return interaction.reply({

      content:
        `🍅 ${target} **TOMA TOMATE!**`,

      embeds: [
        embed
      ],

      allowedMentions: {

        users: [
          target.id
        ]
      }
    });
  }
};