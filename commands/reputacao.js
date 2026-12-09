const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const reputation =
  require(
    "../systems/reputation/database"
  );

const {
  canManage
} = require(
  "../utils/permissions"
);


/*
==========================================================
                        CONFIG
==========================================================
*/

const COLOR =
  0x9B59B6;


const TYPES = {

  escolar: {
    field:
      "school",

    name:
      "Escolar",

    emoji:
      "🎓"
  },

  criminal: {
    field:
      "criminal",

    name:
      "Criminal",

    emoji:
      "💀"
  },

  popularidade: {
    field:
      "popularity",

    name:
      "Popularidade",

    emoji:
      "🔥"
  }
};


/*
==========================================================
                    EMBED REPUTAÇÃO
==========================================================
*/

function buildReputationEmbed(
  user,
  data
) {

  return new EmbedBuilder()

    .setColor(
      COLOR
    )

    .setAuthor({
      name:
        "Gakuran RP • Reputação",

      iconURL:
        user.displayAvatarURL({
          size:
            128
        })
    })

    .setThumbnail(
      user.displayAvatarURL({
        size:
          512
      })
    )

    .setTitle(
      `⭐ Reputação • ${user.username}`
    )

    .setDescription(
      `${user}\n\n` +
      "A reputação representa como o personagem é visto dentro do RP."
    )

    .addFields(

      {
        name:
          "🎓 Escolar",

        value:
          `**${Number(
            data.school ||
            0
          )}**`,

        inline:
          true
      },

      {
        name:
          "💀 Criminal",

        value:
          `**${Number(
            data.criminal ||
            0
          )}**`,

        inline:
          true
      },

      {
        name:
          "🔥 Popularidade",

        value:
          `**${Number(
            data.popularity ||
            0
          )}**`,

        inline:
          true
      }
    )

    .setFooter({
      text:
        "GAKURAN RP IMPACT BR • Reputação"
    })

    .setTimestamp();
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
        "reputacao"
      )

      .setDescription(
        "Sistema de reputação do RP."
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
              "Mostra a reputação de alguém."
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
            )
      )


      /*
      ======================================================
                        ADICIONAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "adicionar"
            )

            .setDescription(
              "Adiciona reputação."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Usuário."
                  )

                  .setRequired(
                    true
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "tipo"
                  )

                  .setDescription(
                    "Tipo de reputação."
                  )

                  .setRequired(
                    true
                  )

                  .addChoices(

                    {
                      name:
                        "🎓 Escolar",

                      value:
                        "escolar"
                    },

                    {
                      name:
                        "💀 Criminal",

                      value:
                        "criminal"
                    },

                    {
                      name:
                        "🔥 Popularidade",

                      value:
                        "popularidade"
                    }
                  )
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "quantidade"
                  )

                  .setDescription(
                    "Quantidade que será adicionada."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    1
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
              "Remove reputação."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Usuário."
                  )

                  .setRequired(
                    true
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "tipo"
                  )

                  .setDescription(
                    "Tipo de reputação."
                  )

                  .setRequired(
                    true
                  )

                  .addChoices(

                    {
                      name:
                        "🎓 Escolar",

                      value:
                        "escolar"
                    },

                    {
                      name:
                        "💀 Criminal",

                      value:
                        "criminal"
                    },

                    {
                      name:
                        "🔥 Popularidade",

                      value:
                        "popularidade"
                    }
                  )
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "quantidade"
                  )

                  .setDescription(
                    "Quantidade que será removida."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    1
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
      )


      /*
      ======================================================
                         DEFINIR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "definir"
            )

            .setDescription(
              "Define uma reputação."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Usuário."
                  )

                  .setRequired(
                    true
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "tipo"
                  )

                  .setDescription(
                    "Tipo de reputação."
                  )

                  .setRequired(
                    true
                  )

                  .addChoices(

                    {
                      name:
                        "🎓 Escolar",

                      value:
                        "escolar"
                    },

                    {
                      name:
                        "💀 Criminal",

                      value:
                        "criminal"
                    },

                    {
                      name:
                        "🔥 Popularidade",

                      value:
                        "popularidade"
                    }
                  )
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "quantidade"
                  )

                  .setDescription(
                    "Novo valor da reputação."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    0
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
      )


      /*
      ======================================================
                         RANKING
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "ranking"
            )

            .setDescription(
              "Mostra o ranking de reputação."
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "tipo"
                  )

                  .setDescription(
                    "Ranking desejado."
                  )

                  .setRequired(
                    true
                  )

                  .addChoices(

                    {
                      name:
                        "🎓 Escolar",

                      value:
                        "escolar"
                    },

                    {
                      name:
                        "💀 Criminal",

                      value:
                        "criminal"
                    },

                    {
                      name:
                        "🔥 Popularidade",

                      value:
                        "popularidade"
                    }
                  )
            )
      )


      /*
      ======================================================
                        HISTÓRICO
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "historico"
            )

            .setDescription(
              "Mostra o histórico de reputação."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Usuário."
                  )

                  .setRequired(
                    true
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


      const data =
        reputation.getReputation(

          interaction.guildId,

          target.id
        );


      return interaction.reply({

        embeds: [

          buildReputationEmbed(
            target,
            data
          )
        ]
      });
    }


    /*
    ======================================================
                         RANKING
    ======================================================
    */

    if (
      sub ===
      "ranking"
    ) {

      const type =
        interaction.options
          .getString(
            "tipo",
            true
          );


      const info =
        TYPES[
          type
        ];


      const ranking =
        reputation.getRanking(

          interaction.guildId,

          type,

          10
        );


      if (
        !ranking.length
      ) {

        return interaction.reply({

          content:
            "📊 Ainda não existe reputação registrada.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const medals = [
        "🥇",
        "🥈",
        "🥉"
      ];


      const text =
        ranking

          .map(
            (
              item,
              index
            ) =>

              `${medals[index] || "🏅"} ` +

              `**${index + 1}.** ` +

              `<@${item.user_id}> — ` +

              `${info.emoji} **${item.reputation}**`
          )

          .join(
            "\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              `${info.emoji} Ranking • ${info.name}`
            )

            .setDescription(
              text
            )

            .setFooter({
              text:
                "GAKURAN RP IMPACT BR • Reputação"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                        HISTÓRICO
    ======================================================
    */

    if (
      sub ===
      "historico"
    ) {

      if (
        !canManage(
          interaction.member
        )
      ) {

        return interaction.reply({

          content:
            "❌ Você não tem permissão.",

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


      const history =
        reputation.getHistory(

          interaction.guildId,

          target.id,

          10
        );


      if (
        !history.length
      ) {

        return interaction.reply({

          content:
            "📋 Nenhuma alteração registrada.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const typeNames = {

        school:
          "🎓 Escolar",

        criminal:
          "💀 Criminal",

        popularity:
          "🔥 Popularidade"
      };


      const text =
        history

          .map(
            item => {

              const sign =
                item.amount >= 0
                  ? "+"
                  : "";


              return (

                `${typeNames[item.type] || item.type}\n` +

                `**${sign}${item.amount}** ` +

                `• ${item.old_value} → ${item.new_value}\n` +

                `📝 ${item.reason}\n` +

                (
                  item.staff_id

                    ? `👮 <@${item.staff_id}>\n`

                    : ""
                ) +

                `<t:${Math.floor(
                  item.created_at /
                  1000
                )}:R>`
              );
            }
          )

          .join(
            "\n\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              `📋 Histórico • ${target.username}`
            )

            .setDescription(
              text
            )

            .setFooter({
              text:
                "GAKURAN RP IMPACT BR"
            })
        ],

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                 ALTERAÇÕES ADMINISTRATIVAS
    ======================================================
    */

    if (
      !canManage(
        interaction.member
      )
    ) {

      return interaction.reply({

        content:
          "❌ Você não tem permissão.",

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


    const type =
      interaction.options
        .getString(
          "tipo",
          true
        );


    const quantidade =
      interaction.options
        .getInteger(
          "quantidade",
          true
        );


    const motivo =
      interaction.options
        .getString(
          "motivo",
          true
        );


    const info =
      TYPES[
        type
      ];


    let data;

    let changeText;


    /*
    ======================================================
                        ADICIONAR
    ======================================================
    */

    if (
      sub ===
      "adicionar"
    ) {

      data =
        reputation.changeReputation(

          interaction.guildId,

          target.id,

          type,

          quantidade,

          motivo,

          interaction.user.id
        );


      changeText =
        `+${quantidade}`;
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

      const before =
        reputation.getReputation(

          interaction.guildId,

          target.id
        );


      const oldValue =
        Number(
          before[
            info.field
          ] ||
          0
        );


      data =
        reputation.changeReputation(

          interaction.guildId,

          target.id,

          type,

          -quantidade,

          motivo,

          interaction.user.id
        );


      const removed =
        oldValue -
        Number(
          data[
            info.field
          ] ||
          0
        );


      changeText =
        `-${removed}`;
    }


    /*
    ======================================================
                         DEFINIR
    ======================================================
    */

    if (
      sub ===
      "definir"
    ) {

      data =
        reputation.setReputation(

          interaction.guildId,

          target.id,

          type,

          quantidade,

          motivo,

          interaction.user.id
        );


      changeText =
        `Definido para ${quantidade}`;
    }


    /*
    ======================================================
                        RESPOSTA
    ======================================================
    */

    return interaction.reply({

      embeds: [

        new EmbedBuilder()

          .setColor(
            COLOR
          )

          .setTitle(
            "⭐ Reputação atualizada"
          )

          .setThumbnail(
            target.displayAvatarURL({
              size:
                256
            })
          )

          .addFields(

            {
              name:
                "👤 Jogador",

              value:
                `${target}`,

              inline:
                true
            },

            {
              name:
                `${info.emoji} Tipo`,

              value:
                info.name,

              inline:
                true
            },

            {
              name:
                "📈 Alteração",

              value:
                `**${changeText}**`,

              inline:
                true
            },

            {
              name:
                "⭐ Valor atual",

              value:
                `**${data[info.field]}**`,

              inline:
                true
            },

            {
              name:
                "📝 Motivo",

              value:
                motivo
            },

            {
              name:
                "👮 Responsável",

              value:
                `${interaction.user}`
            }
          )

          .setFooter({
            text:
              "GAKURAN RP IMPACT BR • Sem limite máximo"
          })

          .setTimestamp()
      ],

      flags:
        MessageFlags.Ephemeral
    });
  }
};