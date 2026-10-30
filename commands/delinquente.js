const {
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const db =
  require("../database");

const reputation =
  require(
    "../systems/reputation/database"
  );

const {
  canManageSchool
} = require(
  "../utils/permissions"
);

const {
  sendLog,
  pointEmbed
} = require(
  "../utils/logs"
);


/*
==========================================================
                        COMANDO
==========================================================
*/

module.exports = {

  data:
    new SlashCommandBuilder()

      .setName(
        "delinquente"
      )

      .setDescription(
        "Sistema de pontos de delinquência."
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
              "Adiciona pontos de delinquência."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Aluno"
                  )

                  .setRequired(
                    true
                  )
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "quantidade"
                  )

                  .setDescription(
                    "Quantidade"
                  )

                  .setMinValue(
                    1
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
                    "Motivo"
                  )

                  .setMaxLength(
                    500
                  )

                  .setRequired(
                    true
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
              "Remove pontos de delinquência."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Aluno"
                  )

                  .setRequired(
                    true
                  )
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "quantidade"
                  )

                  .setDescription(
                    "Quantidade"
                  )

                  .setMinValue(
                    1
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
                    "Motivo"
                  )

                  .setMaxLength(
                    500
                  )

                  .setRequired(
                    true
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
              "Define os pontos de delinquência."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Aluno"
                  )

                  .setRequired(
                    true
                  )
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "quantidade"
                  )

                  .setDescription(
                    "Novo total"
                  )

                  .setMinValue(
                    0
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
                    "Motivo"
                  )

                  .setMaxLength(
                    500
                  )

                  .setRequired(
                    true
                  )
            )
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
              "Consulta os pontos de delinquência."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Aluno"
                  )

                  .setRequired(
                    false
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
              "Ranking de delinquência."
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
              "Histórico de delinquência."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Aluno"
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


    const target =
      interaction.options
        .getUser(
          "usuario"
        ) ||
      interaction.user;


    /*
    ======================================================
                       PERMISSÃO
    ======================================================
    */

    if (
      [
        "adicionar",
        "remover",
        "definir"
      ].includes(
        sub
      ) &&
      !canManageSchool(
        interaction.member
      )
    ) {

      return interaction.reply({

        content:
          "❌ Apenas Administradores, Staff ou Professores podem alterar a pontuação.",

        ephemeral:
          true
      });
    }


    /*
    ======================================================
                           VER
    ======================================================
    */

    if (
      sub ===
      "ver"
    ) {

      const user =
        db.getUser(

          interaction.guildId,

          target.id
        );


      const delinquent =
        Math.max(
          0,
          Number(
            user.delinquent_points ||
            0
          )
        );


      /*
      ====================================================
             SINCRONIZA DELINQUÊNCIA E CRIMINAL
      ====================================================
      */

      const rep =
        reputation.getReputation(

          interaction.guildId,

          target.id
        );


      if (
        Number(
          rep.criminal ||
          0
        ) !==
        delinquent
      ) {

        reputation.setReputation(

          interaction.guildId,

          target.id,

          "criminal",

          delinquent,

          "Sincronização automática com Delinquência.",

          interaction.user.id
        );
      }


      const embed =
        new EmbedBuilder()

          .setAuthor({

            name:
              "Gakuran RP • Delinquência",

            iconURL:
              target.displayAvatarURL({
                size:
                  128
              })
          })

          .setTitle(
            `📛 Delinquência • ${target.username}`
          )

          .setDescription(

            `${target}\n\n` +

            `🚨 **Delinquência:** ${delinquent}\n` +

            `💀 **Reputação Criminal:** ${delinquent}`
          )

          .setThumbnail(
            target.displayAvatarURL({
              size:
                512
            })
          )

          .setColor(
            0xED4245
          )

          .setFooter({
            text:
              "Delinquência e Criminal são sincronizados"
          })

          .setTimestamp();


      return interaction.reply({
        embeds: [
          embed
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

      const rows =
        db.ranking(

          interaction.guildId,

          "delinquent"
        );


      if (
        !rows.length
      ) {

        return interaction.reply({

          content:
            "📊 Ainda não há pontos de delinquência."
        });
      }


      const medals = [
        "🥇",
        "🥈",
        "🥉"
      ];


      const text =
        rows

          .map(
            (
              row,
              index
            ) =>

              `${medals[index] || "🏴"} ` +

              `**${index + 1}.** ` +

              `<@${row.user_id}> — ` +

              `**${row.points} pts**`
          )

          .join(
            "\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setTitle(
              "📛 〔 RANKING DE DELINQUÊNCIA 〕"
            )

            .setDescription(
              text
            )

            .setColor(
              0xED4245
            )

            .setFooter({
              text:
                "GAKURAN RP IMPACT BR"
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

      const rows =
        db.getHistory(

          interaction.guildId,

          target.id,

          "delinquent"
        );


      const text =
        rows.length

          ? rows

              .map(
                row =>

                  `**${row.amount > 0 ? "+" : ""}${row.amount} pts**\n` +

                  `📝 ${row.reason}\n` +

                  `👤 Alterado por: <@${row.staff_id}>\n` +

                  `🕐 ${new Date(
                    row.created_at
                  ).toLocaleString(
                    "pt-BR"
                  )}`
              )

              .join(
                "\n\n"
              )

          : "Nenhum registro.";


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setTitle(
              `📋 〔 DELINQUÊNCIA • ${target.username} 〕`
            )

            .setDescription(
              text
            )

            .setColor(
              0xED4245
            )

            .setTimestamp()
        ],

        ephemeral:
          true
      });
    }


    /*
    ======================================================
                  DADOS DA ALTERAÇÃO
    ======================================================
    */

    const quantity =
      interaction.options
        .getInteger(
          "quantidade",
          true
        );


    const reason =
      interaction.options
        .getString(
          "motivo",
          true
        );


    const before =
      db.getUser(

        interaction.guildId,

        target.id
      );


    const oldTotal =
      Math.max(
        0,
        Number(
          before.delinquent_points ||
          0
        )
      );


    let user;

    let amount =
      0;


    /*
    ======================================================
                         DEFINIR
    ======================================================
    */

    if (
      sub ===
      "definir"
    ) {

      user =
        db.setPoints(

          interaction.guildId,

          target.id,

          "delinquent",

          quantity,

          reason,

          interaction.user.id
        );


      amount =
        quantity -
        oldTotal;
    }


    /*
    ======================================================
                        ADICIONAR
    ======================================================
    */

    if (
      sub ===
      "adicionar"
    ) {

      amount =
        quantity;


      user =
        db.changePoints(

          interaction.guildId,

          target.id,

          "delinquent",

          amount,

          reason,

          interaction.user.id
        );
    }


    /*
    ======================================================
                         REMOVER
    ======================================================

    Nunca deixa Delinquência negativa.
    ======================================================
    */

    if (
      sub ===
      "remover"
    ) {

      const newTotal =
        Math.max(
          0,
          oldTotal -
          quantity
        );


      amount =
        newTotal -
        oldTotal;


      user =
        db.setPoints(

          interaction.guildId,

          target.id,

          "delinquent",

          newTotal,

          reason,

          interaction.user.id
        );
    }


    /*
    ======================================================
               TOTAL FINAL DE DELINQUÊNCIA
    ======================================================
    */

    const delinquentTotal =
      Math.max(
        0,
        Number(
          user.delinquent_points ||
          0
        )
      );


    /*
    ======================================================
             DELINQUÊNCIA = CRIMINAL
    ======================================================

    SEM LIMITE MÁXIMO.

    180 Delinquência = 180 Criminal
    500 Delinquência = 500 Criminal
    ======================================================
    */

    const criminal =
      reputation.setReputation(

        interaction.guildId,

        target.id,

        "criminal",

        delinquentTotal,

        `Delinquência: ${reason}`,

        interaction.user.id
      );


    /*
    ======================================================
                           LOG
    ======================================================
    */

    await sendLog(

      interaction.guild,

      interaction.channelId ===
        process.env
          .DELINQUENT_LOG_CHANNEL_ID

        ? null

        : process.env
            .DELINQUENT_LOG_CHANNEL_ID,

      pointEmbed(

        target,

        interaction.user,

        amount,

        delinquentTotal,

        reason,

        true
      )
    );


    /*
    ======================================================
                        RESPOSTA
    ======================================================
    */

    return interaction.reply({

      embeds: [

        new EmbedBuilder()

          .setTitle(

            sub ===
              "adicionar"

              ? "📛 〔 DELINQUÊNCIA ADICIONADA 〕"

              : sub ===
                  "remover"

                ? "✅ 〔 DELINQUÊNCIA REMOVIDA 〕"

                : "✏️ 〔 DELINQUÊNCIA DEFINIDA 〕"
          )

          .setDescription(

            `👤 **Aluno:** ${target}\n\n` +

            `🚨 **Delinquência:** ${delinquentTotal}\n` +

            `💀 **Criminal:** ${criminal.criminal}\n\n` +

            `📝 **Motivo:** ${reason}\n` +

            `👨‍🏫 **Responsável:** ${interaction.user}`
          )

          .setColor(

            sub ===
              "adicionar"

              ? 0xED4245

              : 0x57F287
          )

          .setFooter({
            text:
              "GAKURAN RP IMPACT BR • Sem limite máximo"
          })

          .setTimestamp()
      ]
    });
  }
};