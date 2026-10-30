const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const db =
  require("../database");

const {
  getChannelId
} = require("../utils/guild-customization");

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

const ANNOUNCEMENTS_CHANNEL_ID = null;

const COLOR =
  0xD946EF;

const TIMEZONE_OFFSET =
  "-03:00";


/*
==========================================================
                   DATA / HORÁRIO
==========================================================
*/

function parseDate(
  dateText,
  timeText
) {

  const dateMatch =
    String(dateText || "")
      .trim()
      .match(
        /^(\d{2})\/(\d{2})\/(\d{4})$/
      );


  const timeMatch =
    String(timeText || "")
      .trim()
      .match(
        /^(\d{2}):(\d{2})$/
      );


  if (
    !dateMatch ||
    !timeMatch
  ) {
    return null;
  }


  const day =
    Number(
      dateMatch[1]
    );

  const month =
    Number(
      dateMatch[2]
    );

  const year =
    Number(
      dateMatch[3]
    );

  const hour =
    Number(
      timeMatch[1]
    );

  const minute =
    Number(
      timeMatch[2]
    );


  if (
    day < 1 ||
    day > 31 ||
    month < 1 ||
    month > 12 ||
    year < 2026 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }


  const pad =
    number =>
      String(number)
        .padStart(
          2,
          "0"
        );


  const iso =
    `${year}-${pad(month)}-${pad(day)}` +
    `T${pad(hour)}:${pad(minute)}:00` +
    TIMEZONE_OFFSET;


  const timestamp =
    Date.parse(
      iso
    );


  if (
    Number.isNaN(
      timestamp
    )
  ) {
    return null;
  }


  /*
  Confere se a data realmente existe.
  Exemplo: 31/02 não pode passar.
  */

  const check =
    new Date(
      timestamp
    );


  const brazilDate =
    new Intl.DateTimeFormat(
      "pt-BR",
      {
        timeZone:
          "America/Sao_Paulo",

        day:
          "2-digit",

        month:
          "2-digit",

        year:
          "numeric"
      }
    ).format(
      check
    );


  if (
    brazilDate !==
    `${pad(day)}/${pad(month)}/${year}`
  ) {
    return null;
  }


  return timestamp;
}


/*
==========================================================
                 CANAL DE ANÚNCIOS
==========================================================
*/

async function getAnnouncementsChannel(
  client,
  guildId
) {

  const channelId =
    getChannelId(
      guildId,
      "announcements",
      ANNOUNCEMENTS_CHANNEL_ID
    );

  const channel =
    await client.channels
      .fetch(
        channelId
      )
      .catch(
        () => null
      );


  if (
    !channel ||
    !channel.isTextBased() ||
    typeof channel.send !==
      "function"
  ) {

    throw new Error(
      "Não consegui acessar o canal de Anúncios."
    );
  }


  return channel;
}


/*
==========================================================
                   EMBED AGENDAMENTO
==========================================================
*/

function buildAppointmentEmbed(
  appointment,
  creatorId
) {

  const unix =
    Math.floor(
      Number(
        appointment.scheduled_at
      ) /
      1000
    );


  return new EmbedBuilder()

    .setColor(
      COLOR
    )

    .setTitle(
      `📅・${appointment.title}`
    )

    .setDescription(
      appointment.description ||
      "Nenhuma descrição informada."
    )

    .addFields(

      {
        name:
          "🗓️ Data e horário",

        value:
          `<t:${unix}:F>\n` +
          `⏳ <t:${unix}:R>`,

        inline:
          false
      },

      {
        name:
          "👤 Agendado por",

        value:
          `<@${creatorId}>`,

        inline:
          true
      },

      {
        name:
          "🆔 Agendamento",

        value:
          `#${appointment.id}`,

        inline:
          true
      }
    )

    .setFooter({
      text:
        "GAKURAN RP IMPACT BR • Agendamento"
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
        "agendar"
      )

      .setDescription(
        "Sistema público de agendamentos do servidor."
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
              "Cria um novo agendamento nos Anúncios."
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "titulo"
                  )

                  .setDescription(
                    "Título do agendamento."
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    100
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "data"
                  )

                  .setDescription(
                    "Data no formato DD/MM/AAAA."
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    10
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "hora"
                  )

                  .setDescription(
                    "Horário no formato HH:MM."
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    5
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "descricao"
                  )

                  .setDescription(
                    "Descrição do agendamento."
                  )

                  .setRequired(
                    false
                  )

                  .setMaxLength(
                    1500
                  )
            )
      )


      /*
      ======================================================
                        LISTAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "listar"
            )

            .setDescription(
              "Mostra todos os próximos agendamentos."
            )
      )


      /*
      ======================================================
                       CANCELAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "cancelar"
            )

            .setDescription(
              "Cancela um agendamento."
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "id"
                  )

                  .setDescription(
                    "ID do agendamento."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    1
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
                         CRIAR
    ======================================================
    */

    if (
      sub ===
      "criar"
    ) {

      /*
      Somente quem já tem permissão de gerenciamento
      pode criar anúncios para evitar spam.
      */

      if (
        !canManage(
          interaction.member
        )
      ) {

        return interaction.reply({

          content:
            "❌ Você não tem permissão para criar agendamentos públicos.",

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


      const date =
        interaction.options
          .getString(
            "data",
            true
          );


      const time =
        interaction.options
          .getString(
            "hora",
            true
          );


      const description =
        interaction.options
          .getString(
            "descricao"
          )
          ?.trim() ||
        "";


      const scheduledAt =
        parseDate(
          date,
          time
        );


      if (
        !scheduledAt
      ) {

        return interaction.reply({

          content:
            "❌ Data ou horário inválido.\n\nUse:\n`data: DD/MM/AAAA`\n`hora: HH:MM`",

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (
        scheduledAt <=
        Date.now()
      ) {

        return interaction.reply({

          content:
            "❌ Você não pode criar um agendamento no passado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });


      try {

        /*
        ----------------------------------------------------
        CANAL FIXO: ANÚNCIOS
        ----------------------------------------------------
        */

        const announcements =
          await getAnnouncementsChannel(
            interaction.client,
            interaction.guildId
          );


        /*
        ----------------------------------------------------
        SALVAR NO BANCO
        ----------------------------------------------------
        */

        const announcementsChannelId =
          getChannelId(
            interaction.guildId,
            "announcements",
            ANNOUNCEMENTS_CHANNEL_ID
          );

        const appointmentId =
          db.createAppointment(
            interaction.guildId,
            interaction.user.id,
            announcementsChannelId,
            title,
            scheduledAt,
            description
          );


        const appointment =
          db.getAppointment(
            interaction.guildId,
            appointmentId
          );


        /*
        ----------------------------------------------------
        PUBLICAR PARA TODO MUNDO
        ----------------------------------------------------
        */

        const announcementMessage =
          await announcements.send({

            embeds: [
              buildAppointmentEmbed(
                appointment,
                interaction.user.id
              )
            ]
          });


        /*
        ----------------------------------------------------
        CONFIRMAÇÃO PARA STAFF
        ----------------------------------------------------
        */

        return interaction.editReply({

          content:
            `✅ **Agendamento criado e publicado!**\n\n` +
            `📢 Canal: <#${announcementsChannelId}>\n` +
            `🆔 ID: **#${appointmentId}**\n` +
            `🔗 ${announcementMessage.url}`
        });


      } catch (
        error
      ) {

        console.error(
          "❌ Erro ao criar agendamento:",
          error
        );


        return interaction.editReply({

          content:
            "❌ Não consegui publicar o agendamento no canal de Anúncios.\n\n" +
            `Confira se o bot pode **Ver o canal**, **Enviar mensagens** e **Inserir links** em <#${getChannelId(interaction.guildId, "announcements", ANNOUNCEMENTS_CHANNEL_ID)}>.`
        });
      }
    }


    /*
    ======================================================
                        LISTAR
    ======================================================
    */

    if (
      sub ===
      "listar"
    ) {

      const appointments =
        db.listAppointments(
          interaction.guildId,
          20
        );


      if (
        !appointments.length
      ) {

        return interaction.reply({

          content:
            "📅 Não existem agendamentos futuros.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        appointments
          .map(
            appointment => {

              const unix =
                Math.floor(
                  Number(
                    appointment.scheduled_at
                  ) /
                  1000
                );


              return (
                `### 📅 #${appointment.id} • ${appointment.title}\n` +
                `<t:${unix}:F> • <t:${unix}:R>\n` +
                (
                  appointment.description
                    ?
                      `${appointment.description.slice(0, 180)}\n`
                    :
                      ""
                ) +
                `👤 <@${appointment.user_id}>`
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
              "📆・AGENDA GAKURAN"
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                "GAKURAN RP IMPACT BR • Próximos agendamentos"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                       CANCELAR
    ======================================================
    */

    if (
      sub ===
      "cancelar"
    ) {

      if (
        !canManage(
          interaction.member
        )
      ) {

        return interaction.reply({

          content:
            "❌ Você não tem permissão para cancelar agendamentos.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const appointmentId =
        interaction.options
          .getInteger(
            "id",
            true
          );


      const appointment =
        db.getAppointment(
          interaction.guildId,
          appointmentId
        );


      if (
        !appointment
      ) {

        return interaction.reply({

          content:
            "❌ Agendamento não encontrado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (
        appointment.cancelled
      ) {

        return interaction.reply({

          content:
            "ℹ️ Esse agendamento já foi cancelado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const cancelled =
        db.cancelAppointment(
          interaction.guildId,
          appointmentId
        );


      if (
        !cancelled
      ) {

        return interaction.reply({

          content:
            "❌ Não foi possível cancelar esse agendamento.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      /*
      ----------------------------------------------------
      AVISAR PUBLICAMENTE DO CANCELAMENTO
      ----------------------------------------------------
      */

      try {

        const announcements =
          await getAnnouncementsChannel(
            interaction.client,
            interaction.guildId
          );


        const unix =
          Math.floor(
            Number(
              appointment.scheduled_at
            ) /
            1000
          );


        await announcements.send({

          embeds: [

            new EmbedBuilder()

              .setColor(
                0xED4245
              )

              .setTitle(
                "❌・AGENDAMENTO CANCELADO"
              )

              .setDescription(
                `O agendamento **${appointment.title}** foi cancelado.`
              )

              .addFields(

                {
                  name:
                    "📅 Horário que estava marcado",

                  value:
                    `<t:${unix}:F>`,

                  inline:
                    false
                },

                {
                  name:
                    "🆔 Agendamento",

                  value:
                    `#${appointment.id}`,

                  inline:
                    true
                },

                {
                  name:
                    "👤 Cancelado por",

                  value:
                    `${interaction.user}`,

                  inline:
                    true
                }
              )

              .setFooter({
                text:
                  "GAKURAN RP IMPACT BR • Agendamento"
              })

              .setTimestamp()
          ]
        });


      } catch (
        error
      ) {

        console.error(
          "❌ Erro ao anunciar cancelamento:",
          error
        );
      }


      return interaction.reply({

        content:
          `✅ Agendamento **#${appointmentId}** cancelado.`,

        flags:
          MessageFlags.Ephemeral
      });
    }
  }
};