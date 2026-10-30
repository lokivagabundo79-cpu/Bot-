const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");

const eventDb =
  require(
    "../systems/events/database"
  );

const reputation =
  require(
    "../systems/reputation/database"
  );

const {
  canManage,
  hasNexoraPermission
} = require(
  "../utils/permissions"
);

const { moduleColor, applyModuleAppearance } = require("../utils/module-appearance");


/*
==========================================================
                       CONFIG
==========================================================
*/

const COLOR =
  0xE91E63;


/*
Railway normalmente roda em UTC.

O horário digitado no comando será interpretado
como horário de Brasília (-03:00).
*/

const TIMEZONE_OFFSET =
  process.env.EVENT_TIMEZONE_OFFSET ||
  "-03:00";


/*
==========================================================
                  DATA DD/MM/AAAA
==========================================================
*/

function parseDate(
  dateText,
  timeText
) {

  const dateParts =
    dateText.split("/");

  const timeParts =
    timeText.split(":");


  if (
    dateParts.length !== 3 ||
    timeParts.length !== 2
  ) {
    return null;
  }


  const day =
    Number(
      dateParts[0]
    );

  const month =
    Number(
      dateParts[1]
    );

  const year =
    Number(
      dateParts[2]
    );

  const hour =
    Number(
      timeParts[0]
    );

  const minute =
    Number(
      timeParts[1]
    );


  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute)
  ) {
    return null;
  }


  if (
    day < 1 ||
    day > 31 ||
    month < 1 ||
    month > 12 ||
    year < 2020 ||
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


  return timestamp;
}


/*
==========================================================
                 NOME DA RECOMPENSA
==========================================================
*/

function rewardName(
  type
) {

  if (
    type ===
    "escolar"
  ) {
    return "🎓 Reputação Escolar";
  }


  if (
    type ===
    "criminal"
  ) {
    return "💀 Reputação Criminal";
  }


  if (
    type ===
    "popularidade"
  ) {
    return "🔥 Popularidade";
  }


  return "Sem recompensa";
}


/*
==========================================================
                    STATUS EVENTO
==========================================================
*/

function eventStatus(
  event
) {

  if (
    event.status ===
    "closed"
  ) {

    return "🔴 Encerrado";
  }


  if (
    Date.now() >=
    event.scheduled_at
  ) {

    return "🟢 Em andamento";
  }


  return "🟡 Inscrições abertas";
}


/*
==========================================================
                    EMBED EVENTO
==========================================================
*/

function buildEventEmbed(
  guildId,
  event
) {

  const participants =
    eventDb.countParticipants(
      guildId,
      event.id
    );


  const unix =
    Math.floor(
      event.scheduled_at /
      1000
    );


  let rewardText =
    "Nenhuma";


  if (
    event.reward_type !==
    "none" &&
    event.reward_amount >
      0
  ) {

    rewardText =
      `+${event.reward_amount} ` +
      rewardName(
        event.reward_type
      );
  }


  const embed = new EmbedBuilder()

    .setColor(
      event.status ===
        "closed"
        ?
          moduleColor(guildId, 'events', 'error', 0xED4245)
        :
          moduleColor(guildId, 'events', 'primary', COLOR)
    )

    .setTitle(
      `🎉 ${event.title}`
    )

    .setDescription(
      event.description ||
      "Evento do servidor."
    )

    .addFields(

      {
        name:
          "📅 Data",

        value:
          `<t:${unix}:F>\n<t:${unix}:R>`,

        inline:
          false
      },

      {
        name:
          "📌 Status",

        value:
          eventStatus(
            event
          ),

        inline:
          true
      },

      {
        name:
          "👥 Participantes",

        value:
          `**${participants}**`,

        inline:
          true
      },

      {
        name:
          "🎁 Recompensa",

        value:
          rewardText,

        inline:
          false
      },

      {
        name:
          "👤 Organizador",

        value:
          `<@${event.creator_id}>`,

        inline:
          true
      }
    )

    .setFooter({
      text:
        `Evento #${event.id} • GAKURAN RP IMPACT BR`
    })

    .setTimestamp();

  return applyModuleAppearance(embed, guildId, 'events', { color: false, thumbnail: true, banner: true, footer: true });
}


/*
==========================================================
                    BOTÕES EVENTO
==========================================================
*/

function buildEventButtons(
  event
) {

  const closed =
    event.status ===
    "closed";


  return new ActionRowBuilder()

    .addComponents(

      new ButtonBuilder()

        .setCustomId(
          `event_join_${event.id}`
        )

        .setLabel(
          "Participar"
        )

        .setEmoji(
          "🎟️"
        )

        .setStyle(
          ButtonStyle.Success
        )

        .setDisabled(
          closed
        ),


      new ButtonBuilder()

        .setCustomId(
          `event_leave_${event.id}`
        )

        .setLabel(
          "Sair"
        )

        .setEmoji(
          "🚪"
        )

        .setStyle(
          ButtonStyle.Secondary
        )

        .setDisabled(
          closed
        )
    );
}


/*
==========================================================
              ATUALIZAR MENSAGEM ORIGINAL
==========================================================
*/

async function refreshEventMessage(
  interaction,
  event
) {

  if (
    !event.channel_id ||
    !event.message_id
  ) {
    return false;
  }


  const channel =
    await interaction.client
      .channels
      .fetch(
        event.channel_id
      )
      .catch(
        () => null
      );


  if (
    !channel ||
    !channel.isTextBased() ||
    !channel.messages
  ) {
    return false;
  }


  const message =
    await channel.messages
      .fetch(
        event.message_id
      )
      .catch(
        () => null
      );


  if (!message) {
    return false;
  }


  await message.edit({

    embeds: [
      buildEventEmbed(
        interaction.guildId,
        event
      )
    ],

    components: [
      buildEventButtons(
        event
      )
    ]
  });


  return true;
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
        "eventos"
      )

      .setDescription(
        "Sistema de eventos do servidor."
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
              "Cria um novo evento."
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "titulo"
                  )

                  .setDescription(
                    "Nome do evento."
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
                    "Data: DD/MM/AAAA"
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
                    "Hora: HH:MM"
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
                    "Descrição do evento."
                  )

                  .setRequired(
                    false
                  )

                  .setMaxLength(
                    1000
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "recompensa"
                  )

                  .setDescription(
                    "Recompensa por participar."
                  )

                  .setRequired(
                    false
                  )

                  .addChoices(

                    {
                      name:
                        "Nenhuma",

                      value:
                        "none"
                    },

                    {
                      name:
                        "🎓 Reputação Escolar",

                      value:
                        "escolar"
                    },

                    {
                      name:
                        "💀 Reputação Criminal",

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
                    "Quantidade de reputação."
                  )

                  .setRequired(
                    false
                  )

                  .setMinValue(
                    1
                  )

                  .setMaxValue(
                    100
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
              "Mostra os próximos eventos."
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
              "Mostra um evento."
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "id"
                  )

                  .setDescription(
                    "ID do evento."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    1
                  )
            )
      )


      /*
      ======================================================
                    PARTICIPANTES
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "participantes"
            )

            .setDescription(
              "Mostra os participantes."
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "id"
                  )

                  .setDescription(
                    "ID do evento."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    1
                  )
            )
      )


      /*
      ======================================================
                       ENCERRAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "encerrar"
            )

            .setDescription(
              "Encerra um evento e entrega as recompensas."
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "id"
                  )

                  .setDescription(
                    "ID do evento."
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

      if (
        !(canManage(interaction.member) || hasNexoraPermission(interaction.member, "events.manage"))
      ) {

        return interaction.reply({

          content:
            "❌ Você não tem permissão para criar eventos.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const title =
        interaction.options
          .getString(
            "titulo",
            true
          );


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
          ) ||
        "";


      const rewardType =
        interaction.options
          .getString(
            "recompensa"
          ) ||
        "none";


      let rewardAmount =
        interaction.options
          .getInteger(
            "quantidade"
          ) ||
        0;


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
            "❌ Data ou hora inválida. Use `DD/MM/AAAA` e `HH:MM`.",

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
            "❌ O evento precisa ser marcado para uma data futura.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (
        rewardType !==
        "none" &&
        rewardAmount <= 0
      ) {

        return interaction.reply({

          content:
            "❌ Informe a quantidade da recompensa.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (
        rewardType ===
        "none"
      ) {

        rewardAmount =
          0;
      }


      const event =
        eventDb.createEvent(
          interaction.guildId,
          title,
          description,
          scheduledAt,
          interaction.user.id,
          rewardType,
          rewardAmount
        );


      await interaction.reply({

        embeds: [
          buildEventEmbed(
            interaction.guildId,
            event
          )
        ],

        components: [
          buildEventButtons(
            event
          )
        ]
      });


      const message =
        await interaction
          .fetchReply();


      eventDb.setDiscordData(
        interaction.guildId,
        event.id,
        message.channelId,
        message.id
      );


      return;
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

      const events =
        eventDb.listEvents(
          interaction.guildId,
          10
        );


      if (
        !events.length
      ) {

        return interaction.reply({

          content:
            "📅 Não existem eventos abertos no momento.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        events
          .map(
            event => {

              const unix =
                Math.floor(
                  event.scheduled_at /
                  1000
                );


              const participants =
                eventDb.countParticipants(
                  interaction.guildId,
                  event.id
                );


              return (
                `🎉 **#${event.id} • ${event.title}**\n` +
                `📅 <t:${unix}:F>\n` +
                `👥 ${participants} participante(s)\n` +
                `📌 ${eventStatus(event)}`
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
              moduleColor(interaction.guildId, 'events', 'primary', COLOR)
            )

            .setTitle(
              "📅 Eventos • Gakuran RP"
            )

            .setDescription(
              text
            )

            .setFooter({
              text:
                "Use /eventos ver para abrir os detalhes."
            })

            .setTimestamp()
        ]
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

      const eventId =
        interaction.options
          .getInteger(
            "id",
            true
          );


      const event =
        eventDb.getEvent(
          interaction.guildId,
          eventId
        );


      if (!event) {

        return interaction.reply({

          content:
            "❌ Evento não encontrado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      return interaction.reply({

        embeds: [
          buildEventEmbed(
            interaction.guildId,
            event
          )
        ],

        components: [
          buildEventButtons(
            event
          )
        ]
      });
    }


    /*
    ======================================================
                    PARTICIPANTES
    ======================================================
    */

    if (
      sub ===
      "participantes"
    ) {

      const eventId =
        interaction.options
          .getInteger(
            "id",
            true
          );


      const event =
        eventDb.getEvent(
          interaction.guildId,
          eventId
        );


      if (!event) {

        return interaction.reply({

          content:
            "❌ Evento não encontrado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const participants =
        eventDb.getParticipants(
          interaction.guildId,
          eventId,
          100
        );


      if (
        !participants.length
      ) {

        return interaction.reply({

          content:
            `👥 O evento **${event.title}** ainda não possui participantes.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        participants
          .map(
            (
              participant,
              index
            ) =>
              `**${index + 1}.** <@${participant.user_id}>`
          )
          .join(
            "\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              moduleColor(interaction.guildId, 'events', 'primary', COLOR)
            )

            .setTitle(
              `👥 Participantes • ${event.title}`
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                `${participants.length} participante(s)`
            })
        ]
      });
    }


    /*
    ======================================================
                       ENCERRAR
    ======================================================
    */

    if (
      sub ===
      "encerrar"
    ) {

      if (
        !(canManage(interaction.member) || hasNexoraPermission(interaction.member, "events.manage"))
      ) {

        return interaction.reply({

          content:
            "❌ Você não tem permissão para encerrar eventos.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const eventId =
        interaction.options
          .getInteger(
            "id",
            true
          );


      const event =
        eventDb.getEvent(
          interaction.guildId,
          eventId
        );


      if (!event) {

        return interaction.reply({

          content:
            "❌ Evento não encontrado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (
        event.status ===
        "closed"
      ) {

        return interaction.reply({

          content:
            "❌ Esse evento já foi encerrado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });


      const participants =
        eventDb.getParticipants(
          interaction.guildId,
          eventId,
          1000
        );


      let rewarded =
        0;


      /*
      ====================================================
                     DAR RECOMPENSAS
      ====================================================
      */

      if (
        event.reward_type !==
          "none" &&
        event.reward_amount >
          0
      ) {

        for (
          const participant
          of participants
        ) {

          if (
            eventDb.hasReward(
              interaction.guildId,
              eventId,
              participant.user_id
            )
          ) {
            continue;
          }


          try {

            reputation.changeReputation(
              interaction.guildId,
              participant.user_id,
              event.reward_type,
              event.reward_amount,
              `Participação no evento: ${event.title}`,
              interaction.user.id
            );


            eventDb.markReward(
              interaction.guildId,
              eventId,
              participant.user_id
            );


            rewarded++;


          } catch (
            error
          ) {

            console.error(
              `❌ Erro ao recompensar ${participant.user_id}:`,
              error
            );
          }
        }
      }


      eventDb.closeEvent(
        interaction.guildId,
        eventId
      );


      const closedEvent =
        eventDb.getEvent(
          interaction.guildId,
          eventId
        );


      await refreshEventMessage(
        interaction,
        closedEvent
      )
        .catch(
          () => false
        );


      return interaction.editReply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              moduleColor(interaction.guildId, 'events', 'success', 0x57F287)
            )

            .setTitle(
              "✅ Evento encerrado"
            )

            .setDescription(
              `🎉 **${event.title}**\n\n` +
              `👥 Participantes: **${participants.length}**\n` +
              (
                event.reward_type !==
                  "none"
                  ?
                    `🎁 Recompensas entregues: **${rewarded}**`
                  :
                    "🎁 Evento sem recompensa."
              )
            )

            .setFooter({
              text:
                `Evento #${event.id}`
            })

            .setTimestamp()
        ]
      });
    }
  },


  /*
  ========================================================
                       BOTÕES
  ========================================================
  */

  async handleButton(
    interaction
  ) {

    const customId =
      interaction.customId ||
      "";


    if (
      !customId.startsWith(
        "event_join_"
      ) &&
      !customId.startsWith(
        "event_leave_"
      )
    ) {

      return false;
    }


    /*
    Reconhecemos o botão.
    Confirma a interação imediatamente.
    */

    await interaction
      .deferUpdate();


    const joining =
      customId.startsWith(
        "event_join_"
      );


    const eventId =
      Number(
        customId.replace(
          joining
            ?
              "event_join_"
            :
              "event_leave_",
          ""
        )
      );


    const event =
      eventDb.getEvent(
        interaction.guildId,
        eventId
      );


    if (!event) {

      await interaction.followUp({

        content:
          "❌ Esse evento não existe mais.",

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    if (
      event.status ===
      "closed"
    ) {

      await interaction.followUp({

        content:
          "❌ Esse evento já foi encerrado.",

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    /*
    ======================================================
                       PARTICIPAR
    ======================================================
    */

    if (
      joining
    ) {

      if (
        eventDb.isParticipant(
          interaction.guildId,
          eventId,
          interaction.user.id
        )
      ) {

        await interaction.followUp({

          content:
            "ℹ️ Você já está participando desse evento.",

          flags:
            MessageFlags.Ephemeral
        });


        return true;
      }


      eventDb.joinEvent(
        interaction.guildId,
        eventId,
        interaction.user.id
      );


      const freshEvent =
        eventDb.getEvent(
          interaction.guildId,
          eventId
        );


      await interaction.editReply({

        embeds: [
          buildEventEmbed(
            interaction.guildId,
            freshEvent
          )
        ],

        components: [
          buildEventButtons(
            freshEvent
          )
        ]
      });


      await interaction.followUp({

        content:
          `🎟️ Você entrou no evento **${event.title}**!`,

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    /*
    ======================================================
                         SAIR
    ======================================================
    */

    if (
      !eventDb.isParticipant(
        interaction.guildId,
        eventId,
        interaction.user.id
      )
    ) {

      await interaction.followUp({

        content:
          "ℹ️ Você não está participando desse evento.",

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    eventDb.leaveEvent(
      interaction.guildId,
      eventId,
      interaction.user.id
    );


    const freshEvent =
      eventDb.getEvent(
        interaction.guildId,
        eventId
      );


    await interaction.editReply({

      embeds: [
        buildEventEmbed(
          interaction.guildId,
          freshEvent
        )
      ],

      components: [
        buildEventButtons(
          freshEvent
        )
      ]
    });


    await interaction.followUp({

      content:
        `🚪 Você saiu do evento **${event.title}**.`,

      flags:
        MessageFlags.Ephemeral
    });


    return true;
  }
};