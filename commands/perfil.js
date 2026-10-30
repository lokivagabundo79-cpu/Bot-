const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const db =
  require("../database");

const reputation =
  require(
    "../systems/reputation/database"
  );

const missionDb =
  require(
    "../systems/missions/database"
  );

const achievementDb =
  require(
    "../systems/achievements/database"
  );

const achievementService =
  require(
    "../systems/achievements/service"
  );

const eventDb =
  require(
    "../systems/events/database"
  );

const kurogramPlus =
  require(
    "../systems/kurogramplus/database"
  );

const liveProfiles = require("../systems/profile-live");
const schoolService = require("../systems/classes/school-service");

const {
  getGuildConfig,
  hexToInt
} = require("../utils/guild-customization");


/*
==========================================================
                        CONFIG
==========================================================
*/

const FIRST_YEAR_ROLE_ID =
  null;

const SECOND_YEAR_ROLE_ID =
  null;

const THIRD_YEAR_ROLE_ID =
  null;

const SCHOOL_YEARS = {
  1: {
    label: "1º Ano",
    roleKey: "year_1",
    fallbackRoleId: FIRST_YEAR_ROLE_ID,
    threshold: 80,
    nextLabel: "2º Ano"
  },
  2: {
    label: "2º Ano",
    roleKey: "year_2",
    fallbackRoleId: SECOND_YEAR_ROLE_ID,
    threshold: 120,
    nextLabel: "3º Ano"
  },
  3: {
    label: "3º Ano",
    roleKey: "year_3",
    fallbackRoleId: THIRD_YEAR_ROLE_ID,
    threshold: 180,
    nextLabel: "Formatura"
  }
};


/*
==========================================================
                       APROVAÇÃO
==========================================================
*/

function getApprovalText(
  guildId,
  userId
) {

  if (
    typeof db.getApproval !==
    "function"
  ) {

    return "⚪ Não informado";
  }


  const approval =
    db.getApproval(
      guildId,
      userId
    );


  if (!approval) {

    return "🟡 Pendente";
  }


  if (
    approval.status ===
    "approved"
  ) {

    return "🟢 Aprovado";
  }


  if (
    approval.status ===
    "rejected"
  ) {

    return "🔴 Reprovado";
  }


  return "🟡 Pendente";
}


/*
==========================================================
                    ANO ESCOLAR
==========================================================
*/

function getMemberSchoolYear(member, guildId) {
  if (!member?.roles?.cache) return 1;
  return schoolService.currentYear(
    member,
    schoolService.settings(guildId)
  ) || 1;
}

function makeProgressBar(value, max, size = 10) {
  const safeMax = Math.max(1, Number(max) || 1);
  const safeValue = Math.max(0, Number(value) || 0);
  const ratio = Math.min(1, safeValue / safeMax);
  const filled = Math.round(ratio * size);

  return `${"█".repeat(filled)}${"░".repeat(size - filled)}`;
}

function getSchoolYear(
  points,
  guildId,
  member
) {
  const total = Math.max(0, Number(points || 0));
  const year = getMemberSchoolYear(member, guildId);
  const config = SCHOOL_YEARS[year] || SCHOOL_YEARS[1];
  const schoolSettings = schoolService.settings(guildId);
  const threshold = Math.max(1, Number(schoolSettings?.thresholds?.[year] || config.threshold));
  const remaining = Math.max(0, threshold - total);
  const percentage = Math.min(100, Math.floor((total / threshold) * 100));

  return {
    year: config.label,
    yearNumber: year,
    nextLabel: config.nextLabel,
    threshold,
    remaining,
    percentage,
    progressBar: makeProgressBar(total, threshold),
    complete: total >= threshold
  };
}


/*
==========================================================
                    DADOS KUROGRAM
==========================================================
*/

function getKurogramData(
  guildId,
  userId
) {

  let profile =
    null;

  let posts =
    0;

  let followers =
    0;

  let likes =
    0;

  let verified =
    false;


  /*
  --------------------------------------------------------
  PERFIL
  --------------------------------------------------------
  */

  if (
    typeof db.kurogramGetProfile ===
    "function"
  ) {

    profile =
      db.kurogramGetProfile(
        guildId,
        userId
      );
  }


  /*
  --------------------------------------------------------
  PUBLICAÇÕES
  --------------------------------------------------------
  */

  if (
    typeof db.kurogramCountPosts ===
    "function"
  ) {

    posts =
      Number(
        db.kurogramCountPosts(
          guildId,
          userId
        ) ||
        0
      );
  }


  /*
  --------------------------------------------------------
  SEGUIDORES
  --------------------------------------------------------
  */

  if (
    typeof db.kurogramCountFollowers ===
    "function"
  ) {

    followers =
      Number(
        db.kurogramCountFollowers(
          guildId,
          userId
        ) ||
        0
      );
  }


  /*
  --------------------------------------------------------
  LIKES RECEBIDOS
  --------------------------------------------------------
  */

  if (
    typeof db.kurogramCountReceivedLikes ===
    "function"
  ) {

    likes =
      Number(
        db.kurogramCountReceivedLikes(
          guildId,
          userId
        ) ||
        0
      );
  }


  /*
  --------------------------------------------------------
  VERIFICADO
  --------------------------------------------------------
  */

  if (
    typeof kurogramPlus.isVerified ===
    "function"
  ) {

    verified =
      kurogramPlus.isVerified(
        guildId,
        userId
      );
  }


  return {

    profile,

    posts,

    followers,

    likes,

    verified
  };
}


/*
==========================================================
                        MISSÕES
==========================================================
*/

function getMissionData(
  guildId,
  userId
) {

  if (
    typeof missionDb.getClaims !==
    "function"
  ) {

    return {
      completed:
        0
    };
  }


  const claims =
    missionDb.getClaims(
      guildId,
      userId
    );


  return {

    completed:
      Array.isArray(
        claims
      )

        ? claims.length

        : 0
  };
}


/*
==========================================================
                     CONQUISTAS
==========================================================
*/

function getAchievementData(
  guildId,
  userId
) {

  /*
  Atualiza conquistas
  que já foram cumpridas.
  */

  if (
    typeof achievementService
      .syncAchievements ===
    "function"
  ) {

    achievementService
      .syncAchievements(
        guildId,
        userId
      );
  }


  let total =
    0;


  if (
    typeof achievementDb
      .countAchievements ===
    "function"
  ) {

    total =
      Number(

        achievementDb
          .countAchievements(
            guildId,
            userId
          ) ||

        0
      );
  }


  let title =
    null;


  if (
    typeof achievementService
      .getUserTitle ===
    "function"
  ) {

    title =
      achievementService
        .getUserTitle(
          guildId,
          userId
        );
  }


  return {
    total,
    title
  };
}


/*
==========================================================
                    PRÓXIMO EVENTO
==========================================================
*/

function getNextEvent(
  guildId
) {

  if (
    typeof eventDb.listEvents !==
    "function"
  ) {

    return null;
  }


  const events =
    eventDb.listEvents(
      guildId,
      10
    );


  if (
    !Array.isArray(
      events
    ) ||
    !events.length
  ) {

    return null;
  }


  const future =
    events.find(
      event =>

        Number(
          event.scheduled_at
        ) >
        Date.now()
    );


  return (
    future ||
    events[0] ||
    null
  );
}


/*
==========================================================
                    TEXTO DO EVENTO
==========================================================
*/

function getEventText(
  event
) {

  if (!event) {

    return "Nenhum evento aberto.";
  }


  const timestamp =
    Number(
      event.scheduled_at
    );


  if (
    !Number.isFinite(
      timestamp
    )
  ) {

    return (
      `🎉 **${event.title}**`
    );
  }


  const unix =
    Math.floor(
      timestamp /
      1000
    );


  return (
    `🎉 **${event.title}**\n` +
    `📅 <t:${unix}:F>\n` +
    `⏳ <t:${unix}:R>`
  );
}


/*
==========================================================
                         COMANDO
==========================================================
*/


function buildRefreshRow(userId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`perfil:refresh:${userId}`)
      .setLabel("Atualizar perfil")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Secondary)
  );
}

async function buildProfileEmbed(interaction, target) {
    /*
    ======================================================
                     PONTOS PRINCIPAIS
    ======================================================
    */

    const userData =
      typeof db.getUser ===
        "function"

        ? db.getUser(
            interaction.guildId,
            target.id
          )

        : {
            points:
              0,

            delinquent_points:
              0
          };


    const schoolPoints =
      Number(
        userData?.points ||
        0
      );


    const delinquentPoints =
      Math.max(
        0,
        Number(
          userData
            ?.delinquent_points ||
          0
        )
      );


    /*
    ======================================================
                         REPUTAÇÃO
    ======================================================
    */

    let rep =
      reputation.getReputation(
        interaction.guildId,
        target.id
      );


    /*
    ======================================================
          SINCRONIZAR CRIMINAL COM DELINQUÊNCIA
    ======================================================

    Isso também corrige contas antigas quando
    alguém usar /perfil.
    ======================================================
    */

    if (
      Number(
        rep.criminal ||
        0
      ) !==
      delinquentPoints
    ) {

      rep =
        reputation.setReputation(

          interaction.guildId,

          target.id,

          "criminal",

          delinquentPoints,

          "Sincronização automática do perfil.",

          interaction.user.id
        );
    }


    /*
    ======================================================
                         ANO ESCOLAR
    ======================================================
    */

    const member =
      await interaction.guild.members
        .fetch(target.id)
        .catch(() => null);

    const schoolYear =
      getSchoolYear(
        schoolPoints,
        interaction.guildId,
        member
      );


    /*
    ======================================================
                         KUROGRAM
    ======================================================
    */

    const kurogram =
      getKurogramData(
        interaction.guildId,
        target.id
      );


    /*
    ======================================================
                       CONQUISTAS
    ======================================================
    */

    const achievements =
      getAchievementData(
        interaction.guildId,
        target.id
      );


    /*
    ======================================================
                         MISSÕES
    ======================================================
    */

    const missions =
      getMissionData(
        interaction.guildId,
        target.id
      );


    /*
    ======================================================
                       PRÓXIMO EVENTO
    ======================================================
    */

    const nextEvent =
      getNextEvent(
        interaction.guildId
      );


    /*
    ======================================================
                       TÍTULO ATUAL
    ======================================================
    */

    const titleText =
      achievements.title?.title

        ? (
            `${achievements.title.emoji || "🏷️"} ` +
            `「 ${achievements.title.title} 」`
          )

        : "Nenhum título equipado";


    /*
    ======================================================
                     USERNAME KUROGRAM
    ======================================================
    */

    let kurogramUsername =
      "Perfil não criado";


    if (
      kurogram.profile?.username
    ) {

      kurogramUsername =

        `${kurogram.verified ? "✅ " : ""}` +

        `@${kurogram.profile.username}`;
    }


    /*
    ======================================================
                      STATUS DA CONTA
    ======================================================
    */

    const approvalText =
      getApprovalText(
        interaction.guildId,
        target.id
      );


    /*
    ======================================================
                     TEXTO DO EVENTO
    ======================================================
    */

    const eventText =
      getEventText(
        nextEvent
      );


    /*
    ======================================================
                     VIDA ESCOLAR
    ======================================================
    */

    const config =
      getGuildConfig(
        interaction.guildId
      );

    const academicPointsLabel =
      config.labels?.academicPoints ||
      "Pontos de Aluno";

    const delinquentPointsLabel =
      config.labels?.delinquentPoints ||
      "Pontos de Delinquente";

    const socialLabel =
      config.labels?.social ||
      "Kurogram";

    const progressionStatus =
      schoolYear.complete
        ? (
            schoolYear.yearNumber === 3
              ? "🎓 **Meta final atingida — apto à formatura.**"
              : `✅ **Meta atingida — aguardando progressão para ${schoolYear.nextLabel}.**`
          )
        : `⏳ Faltam **${schoolYear.remaining} pts** para ${schoolYear.nextLabel}.`;

    const schoolText =
      `📘 **Série atual:** ${schoolYear.year}\n` +
      `🏆 **${academicPointsLabel}:** ${schoolPoints}/${schoolYear.threshold}\n` +
      `\`${schoolYear.progressBar}\` **${schoolYear.percentage}%**\n` +
      `${progressionStatus}\n` +
      `🚨 **${delinquentPointsLabel}:** ${delinquentPoints}`;


    /*
    ======================================================
                       REPUTAÇÃO
    ======================================================
    */

    const reputationText =

      `🎓 Escolar: **${Number(
        rep.school ||
        0
      )}**\n` +

      `💀 Criminal: **${Number(
        rep.criminal ||
        0
      )}**\n` +

      `🔥 Popularidade: **${Number(
        rep.popularity ||
        0
      )}**`;


    /*
    ======================================================
                        KUROGRAM
    ======================================================
    */

    const kurogramText =

      `👤 **${kurogramUsername}**\n` +

      (
        kurogram.verified

          ? "✅ Conta verificada\n"

          : ""
      ) +

      `📸 Publicações: **${kurogram.posts}**\n` +

      `💗 Likes recebidos: **${kurogram.likes}**\n` +

      `👥 Seguidores: **${kurogram.followers}**`;


    /*
    ======================================================
                       PROGRESSÃO
    ======================================================
    */

    const progressionText =

      `🎖️ Conquistas: **${achievements.total}**\n` +

      `🎯 Missões resgatadas: **${missions.completed}**`;


    /*
    ======================================================
                          EMBED
    ======================================================
    */

    const embed =
      new EmbedBuilder()

        .setColor(
          hexToInt(
            config.theme?.primary ||
            "#F4A7B9"
          )
        )

        .setAuthor({

          name:
            `${config.identity?.brandName || "Gakuran RP"} • Perfil Geral`,

          iconURL:
            target.displayAvatarURL({
              size:
                128
            })
        })

        .setThumbnail(
          target.displayAvatarURL({
            size:
              512
          })
        )

        .setTitle(
          `👤 ${target.username}`
        )


        /*
        ====================================================
                       IDENTIDADE
        ====================================================
        */

        .setDescription(

          `${target}\n\n` +

          `🏷️ **Título**\n` +
          `${titleText}\n\n` +

          `📋 **Status:** ${approvalText}`
        )


        /*
        ====================================================
                     VIDA ESCOLAR
        ====================================================
        */

        .addFields({

          name:
            "🏫・VIDA ESCOLAR",

          value:
            schoolText,

          inline:
            false
        })


        /*
        ====================================================
                       REPUTAÇÃO
        ====================================================
        */

        .addFields({

          name:
            "⭐・REPUTAÇÃO",

          value:
            reputationText,

          inline:
            false
        })


        /*
        ====================================================
                        KUROGRAM
        ====================================================
        */

        .addFields({

          name:
            `📱・${String(socialLabel).toUpperCase()}`,

          value:
            kurogramText,

          inline:
            false
        })


        /*
        ====================================================
                       PROGRESSÃO
        ====================================================
        */

        .addFields({

          name:
            "🏆・PROGRESSÃO",

          value:
            progressionText,

          inline:
            false
        })


        /*
        ====================================================
                      PRÓXIMO EVENTO
        ====================================================
        */

        .addFields({

          name:
            "📅・PRÓXIMO EVENTO",

          value:
            eventText,

          inline:
            false
        })


        .setFooter({

          text:
            `${config.identity?.footer || config.identity?.brandName || "Gakuran RP"} • Perfil Geral`
        })

        .setTimestamp();



  return embed;
}

async function renderProfileMessage({ guild, target, actorId }) {
  const interaction = {
    guildId: guild.id,
    guild,
    user: { id: String(actorId || guild.client.user?.id || target.id) }
  };

  const embed = await buildProfileEmbed(interaction, target);
  return {
    embeds: [embed],
    components: [buildRefreshRow(target.id)]
  };
}

module.exports = {

  data:
    new SlashCommandBuilder()

      .setName(
        "perfil"
      )

      .setDescription(
        "Mostra o perfil completo do servidor."
      )

      .addUserOption(
        option =>
          option

            .setName(
              "usuario"
            )

            .setDescription(
              "Usuário que deseja visualizar."
            )

            .setRequired(
              false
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
                         USUÁRIO
    ======================================================
    */

    const target =
      interaction.options
        .getUser(
          "usuario"
        ) ||
      interaction.user;


    const payload = await renderProfileMessage({
      guild: interaction.guild,
      target,
      actorId: interaction.user.id
    });

    await interaction.reply(payload);

    const message = await interaction.fetchReply().catch(() => null);
    if (message) {
      liveProfiles.trackProfileMessage(
        interaction.guildId,
        target.id,
        message.channelId,
        message.id
      );
    }

    return message;
  },

  async handleButton(interaction) {
    const customId = String(interaction.customId || "");
    if (!customId.startsWith("perfil:refresh:")) return false;

    const userId = customId.split(":")[2];
    if (!/^\d{16,22}$/.test(String(userId || ""))) {
      await interaction.reply({ content: "❌ Perfil inválido.", ephemeral: true }).catch(() => {});
      return true;
    }

    const member = await interaction.guild.members.fetch(userId).catch(() => null);
    const target = member?.user || await interaction.client.users.fetch(userId).catch(() => null);

    if (!target) {
      await interaction.reply({ content: "❌ Não consegui localizar esse usuário.", ephemeral: true }).catch(() => {});
      return true;
    }

    await interaction.deferUpdate();

    const payload = await renderProfileMessage({
      guild: interaction.guild,
      target,
      actorId: interaction.user.id
    });

    await interaction.editReply(payload);

    if (interaction.message?.id && interaction.channelId) {
      liveProfiles.trackProfileMessage(
        interaction.guildId,
        target.id,
        interaction.channelId,
        interaction.message.id
      );
    }

    return true;
  },

  buildProfileEmbed,
  renderProfileMessage
};