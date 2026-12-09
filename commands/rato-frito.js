const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");


const COLOR = 0x7A4E2D;


/*
==========================================================
                    FRASES ALEATÓRIAS
==========================================================
*/

const FRASES = [

  "🐀🍳 O chef da Kurogane preparou uma iguaria duvidosa.",

  "🍽️ Seu pedido chegou: **1 rato frito crocante**.",

  "🐀🔥 Direto da cozinha clandestina da Kurogane.",

  "👨‍🍳 O cozinheiro disse que era frango... claramente não era.",

  "🐀🍴 Bom apetite. Não faça perguntas sobre a procedência.",

  "💀 O cardápio de hoje atingiu níveis preocupantes.",

  "🍳 Crocante por fora, suspeito por dentro.",

  "🐀 O rato perdeu a batalha contra a frigideira.",

  "🔥 Preparado com amor, óleo e várias decisões questionáveis.",

  "🍽️ Prato especial da casa: **Rato Frito Premium**.",

  "🐀✨ Receita tradicional que absolutamente ninguém pediu.",

  "💀 A vigilância sanitária acaba de sair do servidor.",

  "🍳 O chef recomenda acompanhar com... arrependimento.",

  "🐀🔥 Frito até ficar irreconhecível. Perfeito.",

  "🍽️ Parabéns! Você foi escolhido para experimentar o prato do dia."
];


/*
==========================================================
                   ACOMPANHAMENTOS
==========================================================
*/

const ACOMPANHAMENTOS = [

  "🥤 Suco misterioso",
  "🍚 Arroz de procedência duvidosa",
  "🥔 Batata frita",
  "🥬 Uma folha de alface",
  "🧃 Tang de uva",
  "🍜 Miojo",
  "🥚 Ovo frito",
  "🧅 Cebola",
  "🌶️ Molho extremamente suspeito",
  "🧄 Alho torrado"
];


/*
==========================================================
                     ALEATÓRIO
==========================================================
*/

function randomItem(array) {

  return array[
    Math.floor(
      Math.random() *
      array.length
    )
  ];
}


function randomQuantity() {

  return Math.floor(
    Math.random() * 4
  ) + 1;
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
        "rato-frito"
      )

      .setDescription(
        "Dá um delicioso rato frito para alguém."
      )

      .addUserOption(
        option =>
          option

            .setName(
              "usuario"
            )

            .setDescription(
              "Quem vai receber o rato frito."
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

    const target =
      interaction.options
        .getUser(
          "usuario",
          true
        );


    /*
    ======================================================
                       BLOQUEAR BOT
    ======================================================
    */

    if (
      target.bot
    ) {

      return interaction.reply({

        content:
          "🤖 O bot recusou o rato frito. Pelo menos alguém aqui tem bom senso.",

        flags:
          MessageFlags.Ephemeral
      });
    }


    const quantidade =
      randomQuantity();


    const frase =
      randomItem(
        FRASES
      );


    const acompanhamento =
      randomItem(
        ACOMPANHAMENTOS
      );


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
          "🐀🍳・RATO FRITO"
        )

        .setThumbnail(
          target.displayAvatarURL({
            size:
              256
          })
        )

        .setDescription(

          `# 🍽️ PEDIDO ENTREGUE\n\n` +

          `${target} acaba de receber um presente de ${interaction.user}.\n\n` +

          `${frase}\n\n` +

          `━━━━━━━━━━━━━━━━━━━━\n\n` +

          `🐀 **Ratos fritos:** ${quantidade}\n` +

          `🍴 **Acompanhamento:** ${acompanhamento}\n` +

          `👨‍🍳 **Enviado por:** ${interaction.user}\n\n` +

          `-# A administração da Kurogane não se responsabiliza pelas consequências.`
        )

        .setFooter({
          text:
            "GAKURAN RP IMPACT BR • Culinária questionável"
        })

        .setTimestamp();


    return interaction.reply({

      content:
        `🐀🍳 ${target}, **SEU RATO FRITO CHEGOU!**`,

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