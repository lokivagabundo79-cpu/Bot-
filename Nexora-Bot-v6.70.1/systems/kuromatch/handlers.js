const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder
} = require("discord.js");

const kmdb = require("./database");

const { getConfiguredCommandName } = require("../../utils/guild-customization");

function matchCommand(guildId, subcommand) {
  return `/${getConfiguredCommandName(guildId, "kuromatch")} ${subcommand}`;
}

const {
  FOOTER,
  COLOR,
  MIN_CHARACTER_AGE,
  MATCHES_PER_PAGE,
  clampText,
  validateUrl,
  normalizeInterests,
  interestsArray,
  dayKeySaoPaulo,
  recentPassCutoff,
  buildProfileEmbed,
  buildDiscoveryEmbed,
  buildNoProfilesEmbed,
  buildMatchEmbed,
  buildSuperLikeEmbed,
  discoveryRow,
  profileRow,
  editMenuRows,
  configRow,
  matchActionRow,
  identityModal,
  detailsModal,
  mediaModal,
  editMenuEmbed,
  configEmbed
} = require("./utils");

function ownerOnly(
  interaction,
  ownerId
) {
  return (
    interaction.user.id ===
    ownerId
  );
}

async function privateReply(
  interaction,
  payload
) {
  const data = {
    ...payload,
    flags: MessageFlags.Ephemeral
  };

  if (
    interaction.replied ||
    interaction.deferred
  ) {
    return interaction.followUp(
      data
    );
  }

  return interaction.reply(
    data
  );
}

function parseProfileScore(
  viewerProfile,
  candidate
) {
  let score = 0;

  const viewerInterests =
    new Set(
      interestsArray(
        viewerProfile?.interests
      )
    );

  const candidateInterests =
    interestsArray(
      candidate.interests
    );

  for (
    const item
    of candidateInterests
  ) {
    if (
      viewerInterests.has(
        item
      )
    ) {
      score += 3;
    }
  }

  const wanted =
    String(
      viewerProfile?.looking_for ||
      ""
    ).toLowerCase();

  const candidateGender =
    String(
      candidate.gender ||
      ""
    ).toLowerCase();

  if (
    wanted.includes("todos") ||
    wanted.includes("qualquer") ||
    (
      candidateGender &&
      wanted.includes(
        candidateGender
      )
    )
  ) {
    score += 5;
  }

  const reverseWanted =
    String(
      candidate.looking_for ||
      ""
    ).toLowerCase();

  const viewerGender =
    String(
      viewerProfile?.gender ||
      ""
    ).toLowerCase();

  if (
    reverseWanted.includes(
      "todos"
    ) ||
    reverseWanted.includes(
      "qualquer"
    ) ||
    (
      viewerGender &&
      reverseWanted.includes(
        viewerGender
      )
    )
  ) {
    score += 3;
  }

  return (
    score +
    Math.random()
  );
}

async function getDiscoveryPayload(
  guild,
  viewerId
) {
  const viewerProfile =
    kmdb.getProfile(
      guild.id,
      viewerId
    );

  if (!viewerProfile) {
    return {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle(
            "💕 KuroMatch"
          )
          .setDescription(
            `Crie seu perfil primeiro com \`${matchCommand(guild.id, "criar")}\`.`
          )
          .setFooter({
            text: FOOTER
          })
      ],
      components: []
    };
  }

  if (!viewerProfile.enabled) {
    return {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle(
            "🙈 Seu perfil está oculto"
          )
          .setDescription(
            `Ative seu perfil em \`${matchCommand(guild.id, "config")}\` antes de usar a descoberta.`
          )
          .setFooter({
            text: FOOTER
          })
      ],
      components: []
    };
  }

  const cutoff =
    recentPassCutoff();

  const candidates =
    kmdb.getDiscoveryCandidates(
      guild.id,
      viewerId,
      cutoff,
      30
    );

  const valid = [];

  for (
    const candidate
    of candidates
  ) {
    let user;

    try {
      user =
        await guild.client.users.fetch(
          candidate.user_id
        );
    } catch {
      continue;
    }

    if (user.bot) {
      continue;
    }

    valid.push({
      profile: candidate,
      user,
      score:
        parseProfileScore(
          viewerProfile,
          candidate
        )
    });
  }

  valid.sort(
    (a, b) =>
      b.score -
      a.score
  );

  const selected =
    valid[0];

  if (!selected) {
    return {
      embeds: [
        buildNoProfilesEmbed(guild.id)
      ],
      components: []
    };
  }

  const remaining =
    kmdb.getDiscoveryCount(
      guild.id,
      viewerId,
      cutoff
    );

  return {
    embeds: [
      buildDiscoveryEmbed(
        selected.user,
        selected.profile,
        remaining
      )
    ],

    components: [
      discoveryRow(
        viewerId,
        selected.profile.user_id
      )
    ]
  };
}

async function buildProfilePayload(
  client,
  guildId,
  targetId,
  ownerId = null
) {
  const profile =
    kmdb.getProfile(
      guildId,
      targetId
    );

  if (!profile) {
    return null;
  }

  let user;

  try {
    user =
      await client.users.fetch(
        targetId
      );
  } catch {
    return null;
  }

  const counts =
    kmdb.getProfileCounts(
      guildId,
      targetId
    );

  const payload = {
    embeds: [
      buildProfileEmbed(
        user,
        profile,
        counts
      )
    ],

    components: []
  };

  if (
    ownerId &&
    ownerId === targetId
  ) {
    payload.components = [
      profileRow(
        ownerId
      )
    ];
  }

  return payload;
}

async function notifyMatch(
  client,
  guildId,
  userAId,
  userBId
) {
  const profileA =
    kmdb.getProfile(
      guildId,
      userAId
    );

  const profileB =
    kmdb.getProfile(
      guildId,
      userBId
    );

  let userA;
  let userB;

  try {
    [
      userA,
      userB
    ] =
      await Promise.all([
        client.users.fetch(
          userAId
        ),

        client.users.fetch(
          userBId
        )
      ]);
  } catch {
    return;
  }

  const embed =
    buildMatchEmbed(
      userA,
      userB
    );

  const sends = [];

  if (
    profileA?.notifications
  ) {
    sends.push(
      userA.send({
        embeds: [
          embed
        ],

        components: [
          matchActionRow(
            userAId,
            userBId,
            guildId
          )
        ]
      }).catch(
        () => null
      )
    );
  }

  if (
    profileB?.notifications
  ) {
    sends.push(
      userB.send({
        embeds: [
          embed
        ],

        components: [
          matchActionRow(
            userBId,
            userAId,
            guildId
          )
        ]
      }).catch(
        () => null
      )
    );
  }

  await Promise.allSettled(
    sends
  );
}

async function notifySuperLike(
  client,
  guildId,
  fromUserId,
  toUserId
) {
  const targetProfile =
    kmdb.getProfile(
      guildId,
      toUserId
    );

  if (
    !targetProfile?.notifications
  ) {
    return;
  }

  let fromUser;
  let toUser;

  try {
    [
      fromUser,
      toUser
    ] =
      await Promise.all([
        client.users.fetch(
          fromUserId
        ),

        client.users.fetch(
          toUserId
        )
      ]);
  } catch {
    return;
  }

  const row =
    new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `km:superback:${guildId}:${toUserId}:${fromUserId}`
          )
          .setLabel(
            "Curtir de volta"
          )
          .setEmoji("❤️")
          .setStyle(
            ButtonStyle.Success
          ),

        new ButtonBuilder()
          .setCustomId(
            `km:superprofile:${guildId}:${toUserId}:${fromUserId}`
          )
          .setLabel(
            "Ver perfil"
          )
          .setEmoji("👤")
          .setStyle(
            ButtonStyle.Secondary
          )
      );

  await toUser.send({
    embeds: [
      buildSuperLikeEmbed(
        fromUser
      )
    ],

    components: [
      row
    ]
  }).catch(
    () => null
  );
}

async function buildMatchesPayload(
  interaction,
  page = 0,
  userId =
    interaction.user.id
) {

  const guildId =
    interaction.guildId;


  const total =
    kmdb.getMatchesCount(
      guildId,
      userId
    );


  const totalPages =
    Math.max(
      1,
      Math.ceil(
        total /
        MATCHES_PER_PAGE
      )
    );


  const safePage =
    Math.max(
      0,
      Math.min(
        page,
        totalPages - 1
      )
    );


  const matches =
    kmdb.getMatchesPage(
      guildId,
      userId,
      MATCHES_PER_PAGE,
      safePage *
        MATCHES_PER_PAGE
    );


  const entries =
    [];


  const options =
    [];


  for (
    let i = 0;
    i < matches.length;
    i += 1
  ) {

    const match =
      matches[i];


    const profile =
      kmdb.getProfile(
        guildId,
        match.other_user
      );


    let other;


    try {

      other =
        await interaction.client.users.fetch(
          match.other_user
        );


    } catch {

      other =
        null;
    }


    const displayName =
      profile?.display_name ||
      other?.username ||
      "Usuário";


    const discordUsername =
      other?.username ||
      "usuario";


    const age =
      Number(
        profile?.age ||
        0
      );


    const gender =
      profile?.gender ||
      "Não informado";


    const location =
      profile?.location ||
      "Localização não informada";


    const lookingFor =
      profile?.looking_for ||
      "Não informado";


    const interests =
      String(
        profile?.interests ||
        ""
      )
        .split(",")
        .map(
          item =>
            item.trim()
        )
        .filter(
          Boolean
        )
        .slice(
          0,
          6
        );


    const interestsText =
      interests.length

        ? interests.join(
            " • "
          )

        : "Ainda não informado";


    const unix =
      Math.floor(
        Number(
          match.created_at ||
          Date.now()
        ) /
        1000
      );


    const position =
      safePage *
        MATCHES_PER_PAGE +
      i +
      1;


    entries.push(

      `❤️ **${position}. ${displayName}${age ? `, ${age}` : ""}**\n` +

      `-# @${discordUsername} • <@${match.other_user}>\n` +

      `📍 ${location}  •  👤 ${gender}\n` +

      `✨ ${interestsText}\n` +

      `💘 **Procurando:** ${lookingFor}\n` +

      `-# 💞 Match <t:${unix}:R>`
    );


    options.push({

      label:
        `Desfazer com ${displayName}`
          .slice(
            0,
            100
          ),

      description:
        age

          ? `${displayName}, ${age} • Remover match`
              .slice(
                0,
                100
              )

          : "Remover este match",

      value:
        match.other_user
    });
  }


  const embed =
    new EmbedBuilder()

      .setColor(
        COLOR
      )

      .setTitle(
        "💞 Seus Matches • KuroMatch"
      )

      .setDescription(

        entries.length

          ? entries.join(
              "\n\n━━━━━━━━━━━━━━━━━━━━\n\n"
            )

          : (
              "Você ainda não possui nenhum match ativo.\n\n" +
              `Use \`${matchCommand(guild.id, "descobrir")}\` e encontre alguém interessante. 💕`
            )
      )

      .setFooter({

        text:
          `${FOOTER} • ` +
          `${total} match${total === 1 ? "" : "es"} • ` +
          `Página ${safePage + 1}/${totalPages}`
      })

      .setTimestamp();


  const components =
    [];


  /*
  ========================================================
                       PAGINAÇÃO
  ========================================================
  */

  if (
    totalPages > 1
  ) {

    components.push(

      new ActionRowBuilder()

        .addComponents(

          new ButtonBuilder()

            .setCustomId(
              `km:matches:${userId}:${safePage - 1}`
            )

            .setLabel(
              "Anterior"
            )

            .setEmoji(
              "⬅️"
            )

            .setStyle(
              ButtonStyle.Secondary
            )

            .setDisabled(
              safePage <= 0
            ),


          new ButtonBuilder()

            .setCustomId(
              `km:matches:${userId}:${safePage + 1}`
            )

            .setLabel(
              "Próxima"
            )

            .setEmoji(
              "➡️"
            )

            .setStyle(
              ButtonStyle.Secondary
            )

            .setDisabled(
              safePage >=
              totalPages - 1
            )
        )
    );
  }


  /*
  ========================================================
                    DESFAZER MATCH
  ========================================================
  */

  if (
    options.length
  ) {

    components.push(

      new ActionRowBuilder()

        .addComponents(

          new StringSelectMenuBuilder()

            .setCustomId(
              `km:unmatchselect:${userId}`
            )

            .setPlaceholder(
              "💔 Desfazer um match"
            )

            .addOptions(
              options
            )
        )
    );
  }


  return {

    embeds: [
      embed
    ],

    components
  };
}

function configPayload(
  guildId,
  userId
) {
  const profile =
    kmdb.getProfile(
      guildId,
      userId
    );

  if (!profile) {
    return null;
  }

  return {
    embeds: [
      configEmbed(
        profile
      )
    ],

    components: [
      configRow(
        userId,
        profile
      )
    ]
  };
}

async function handleDiscoverButton(
  interaction,
  parts
) {

  const ownerId =
    parts[2];


  const targetId =
    parts[3];


  const action =
    parts[4];


  /*
  ========================================================
                      SEGURANÇA
  ========================================================
  */

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {

    await privateReply(
      interaction,
      {
        content:
          "❌ Esse painel não pertence a você."
      }
    );


    return;
  }


  /*
  ========================================================
                     VER PERFIL
  ========================================================
  */

  if (
    action ===
    "view"
  ) {

    const payload =
      await buildProfilePayload(

        interaction.client,

        interaction.guildId,

        targetId
      );


    if (
      !payload
    ) {

      await privateReply(
        interaction,
        {
          content:
            "❌ Esse perfil não está mais disponível."
        }
      );


      return;
    }


    await privateReply(
      interaction,
      payload
    );


    return;
  }


  /*
  ========================================================
                   PROCESSAR AÇÃO
  ========================================================
  */

  await interaction.deferUpdate();


  const periodKey =
    dayKeySaoPaulo();


  const result =
    kmdb.processSwipe(

      interaction.guildId,

      ownerId,

      targetId,

      action,

      periodKey
    );


  /*
  ========================================================
                        ERROS
  ========================================================
  */

  if (
    !result.ok
  ) {

    const messages = {

      blocked:
        "❌ Esse perfil não está disponível.",


      target_unavailable:
        "❌ Esse perfil foi desativado.",


      super_disabled:
        "⭐ Essa pessoa desativou o recebimento de Super Likes.",


      super_limit:
        `⭐ Você já usou seus ${
          result.limit ||
          kmdb.SUPER_LIKE_DAILY_LIMIT ||
          3
        } Super Likes de hoje.`,


      self:
        "❌ Você não pode curtir o próprio perfil.",


      invalid_action:
        "❌ Essa ação não é válida."
    };


    await interaction.followUp({

      content:
        messages[
          result.reason
        ] ||
        "❌ Não foi possível concluir essa ação.",

      flags:
        MessageFlags.Ephemeral
    });


    return;
  }


  /*
  ========================================================
                 SUPER LIKES RESTANTES
  ========================================================
  */

  const superLikesRemaining =
    typeof kmdb.getSuperLikesRemaining ===
      "function"

      ? kmdb.getSuperLikesRemaining(
          interaction.guildId,
          ownerId,
          periodKey
        )

      : null;


  /*
  ========================================================
                          MATCH
  ========================================================
  */

  if (
    result.matched
  ) {

    let owner;
    let target;


    try {

      [
        owner,
        target
      ] =
        await Promise.all([

          interaction.client.users.fetch(
            ownerId
          ),

          interaction.client.users.fetch(
            targetId
          )
        ]);


    } catch {

      owner =
        interaction.user;


      target = {

        id:
          targetId,

        username:
          "usuario",

        globalName:
          null,

        toString:
          () =>
            `<@${targetId}>`
      };
    }


    await interaction.editReply({

      embeds: [

        buildMatchEmbed(
          owner,
          target
        )
      ],

      components: [

        matchActionRow(

          ownerId,

          targetId,

          interaction.guildId
        )
      ]
    });


    /*
    ======================================================
                     AVISO EXTRA
    ======================================================
    */

    if (
      action ===
        "superlike" &&

      result.upgradedToSuper
    ) {

      await interaction.followUp({

        content:
          "⭐ **Seu Super Like virou um match!**\n" +
          (
            superLikesRemaining !==
            null

              ? `Você ainda possui **${superLikesRemaining} de ${kmdb.SUPER_LIKE_DAILY_LIMIT}** Super Likes hoje.`

              : ""
          ),

        flags:
          MessageFlags.Ephemeral
      });
    }


    if (
      result.matchCreated
    ) {

      await notifyMatch(

        interaction.client,

        interaction.guildId,

        ownerId,

        targetId
      );
    }


    return;
  }


  /*
  ========================================================
               MOSTRAR PRÓXIMO PERFIL
  ========================================================
  */

  const payload =
    await getDiscoveryPayload(
      interaction.guild,
      ownerId
    );


  await interaction.editReply(
    payload
  );


  /*
  ========================================================
               FEEDBACK DA AÇÃO
  ========================================================
  */

  if (
    action ===
    "pass"
  ) {

    await interaction.followUp({

      content:
        "❌ **Perfil passado.**\n" +
        "Esse perfil poderá aparecer novamente depois de **7 dias**.",

      flags:
        MessageFlags.Ephemeral
    });


    return;
  }


  if (
    action ===
    "like"
  ) {

    await interaction.followUp({

      content:
        "❤️ **Curtida enviada!**\n" +
        "Se essa pessoa curtir você também, vocês vão dar **match**.",

      flags:
        MessageFlags.Ephemeral
    });


    return;
  }


  if (
    action ===
      "superlike" &&

    result.upgradedToSuper
  ) {

    await interaction.followUp({

      content:
        "⭐ **Super Like enviado!**\n" +
        (
          superLikesRemaining !==
          null

            ? `Você ainda possui **${superLikesRemaining} de ${kmdb.SUPER_LIKE_DAILY_LIMIT}** Super Likes hoje.`

            : "Seu Super Like foi enviado com sucesso."
        ),

      flags:
        MessageFlags.Ephemeral
    });


    await notifySuperLike(

      interaction.client,

      interaction.guildId,

      ownerId,

      targetId
    );
  }
}

async function handleProfileButton(
  interaction,
  parts
) {
  const ownerId =
    parts[2];

  const action =
    parts[3];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse painel não pertence a você."
      }
    );

    return;
  }

  if (
    action === "edit"
  ) {
    await privateReply(
      interaction,
      {
        embeds: [
          editMenuEmbed()
        ],

        components:
          editMenuRows(
            ownerId
          )
      }
    );

    return;
  }

  if (
    action === "matches"
  ) {
    await privateReply(
      interaction,

      await buildMatchesPayload(
        interaction,
        0,
        ownerId
      )
    );

    return;
  }

  if (
    action === "config"
  ) {
    const payload =
      configPayload(
        interaction.guildId,
        ownerId
      );

    if (!payload) {
      await privateReply(
        interaction,
        {
          content:
            "❌ Crie seu perfil primeiro."
        }
      );

      return;
    }

    await privateReply(
      interaction,
      payload
    );
  }
}

async function handleEditButton(
  interaction,
  parts
) {
  const ownerId =
    parts[2];

  const section =
    parts[3];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse painel não pertence a você."
      }
    );

    return;
  }

  const profile =
    kmdb.getProfile(
      interaction.guildId,
      ownerId
    );

  if (!profile) {
    await privateReply(
      interaction,
      {
        content:
          `❌ Crie seu perfil primeiro com \`${matchCommand(interaction.guildId, "criar")}\`.`
      }
    );

    return;
  }

  if (
    section === "identity"
  ) {
    await interaction.showModal(
      identityModal(
        ownerId,
        profile,
        "identity"
      )
    );

    return;
  }

  if (
    section === "details"
  ) {
    await interaction.showModal(
      detailsModal(
        ownerId,
        profile
      )
    );

    return;
  }

  if (
    section === "media"
  ) {
    await interaction.showModal(
      mediaModal(
        ownerId,
        profile
      )
    );

    return;
  }

  if (
    section === "config"
  ) {
    const payload =
      configPayload(
        interaction.guildId,
        ownerId
      );

    await interaction.update(
      payload
    );
  }
}

async function handleConfigButton(
  interaction,
  parts
) {
  const ownerId =
    parts[2];

  const key =
    parts[3];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse painel não pertence a você."
      }
    );

    return;
  }

  const profile =
    kmdb.getProfile(
      interaction.guildId,
      ownerId
    );

  if (!profile) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Crie seu perfil primeiro."
      }
    );

    return;
  }

  const current =
    Boolean(
      profile[key]
    );

  kmdb.setConfigValue(
    interaction.guildId,
    ownerId,
    key,
    !current
  );

  await interaction.update(
    configPayload(
      interaction.guildId,
      ownerId
    )
  );
}

async function handleMatchesPage(
  interaction,
  parts
) {
  const ownerId =
    parts[2];

  const page =
    Number(
      parts[3] || 0
    );

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse painel não pertence a você."
      }
    );

    return;
  }

  await interaction.update(
    await buildMatchesPayload(
      interaction,
      page,
      ownerId
    )
  );
}

async function handleUnmatchSelect(
  interaction,
  parts
) {
  const ownerId =
    parts[2];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse painel não pertence a você."
      }
    );

    return;
  }

  const otherId =
    interaction.values?.[0];

  if (
    !otherId ||
    !kmdb.hasActiveMatch(
      interaction.guildId,
      ownerId,
      otherId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse match não está mais ativo."
      }
    );

    return;
  }


  let otherUser = null;

  try {
    otherUser =
      await interaction.client.users.fetch(
        otherId
      );
  } catch {}


  const profile =
    kmdb.getProfile(
      interaction.guildId,
      otherId
    );


  const displayName =
    profile?.display_name ||
    otherUser?.globalName ||
    otherUser?.username ||
    "esse usuário";


  const row =
    new ActionRowBuilder()
      .addComponents(

        new ButtonBuilder()
          .setCustomId(
            `km:unmatch:${ownerId}:${otherId}:yes`
          )
          .setLabel(
            "Desfazer match"
          )
          .setEmoji("💔")
          .setStyle(
            ButtonStyle.Danger
          ),

        new ButtonBuilder()
          .setCustomId(
            `km:unmatch:${ownerId}:${otherId}:no`
          )
          .setLabel(
            "Cancelar"
          )
          .setEmoji("↩️")
          .setStyle(
            ButtonStyle.Secondary
          )
      );


  const embed =
    new EmbedBuilder()
      .setColor(
        0xef4444
      )
      .setTitle(
        "💔 Desfazer Match • KuroMatch"
      )
      .setDescription(
        [
          `Tem certeza que deseja desfazer seu match com **${displayName}**?`,
          "",
          `<@${otherId}>`,
          "",
          "Se você confirmar:",
          "• O match será encerrado.",
          "• Os likes entre vocês serão removidos.",
          "• Vocês não aparecerão um para o outro por **7 dias**.",
          "• Depois disso, poderão se encontrar novamente.",
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          "⚠️ **Essa ação não restaura o match automaticamente.**"
        ].join("\n")
      )
      .setFooter({
        text:
          FOOTER
      });


  if (
    otherUser
  ) {
    embed.setThumbnail(
      otherUser.displayAvatarURL({
        extension:
          "png",

        size:
          256
      })
    );
  }


  await interaction.update({
    embeds: [
      embed
    ],

    components: [
      row
    ]
  });
}

async function handleUnmatchConfirm(
  interaction,
  parts
) {
  const ownerId =
    parts[2];

  const otherId =
    parts[3];

  const answer =
    parts[4];


  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse painel não pertence a você."
      }
    );

    return;
  }


  if (
    answer === "yes"
  ) {

    if (
      !kmdb.hasActiveMatch(
        interaction.guildId,
        ownerId,
        otherId
      )
    ) {
      await interaction.update(
        await buildMatchesPayload(
          interaction,
          0,
          ownerId
        )
      );

      await interaction.followUp({
        content:
          "❌ Esse match já não está ativo.",

        flags:
          MessageFlags.Ephemeral
      });

      return;
    }


    kmdb.deactivateMatch(
      interaction.guildId,
      ownerId,
      otherId
    );


    await interaction.update(
      await buildMatchesPayload(
        interaction,
        0,
        ownerId
      )
    );


    await interaction.followUp({
      content:
        "💔 **Match desfeito.**\n" +
        "Os likes foram removidos e vocês não aparecerão um para o outro durante **7 dias**.",

      flags:
        MessageFlags.Ephemeral
    });


    return;
  }


  await interaction.update(
    await buildMatchesPayload(
      interaction,
      0,
      ownerId
    )
  );


  await interaction.followUp({
    content:
      "↩️ Ação cancelada. Seu match continua ativo.",

    flags:
      MessageFlags.Ephemeral
  });
}

async function handleMatchProfile(
  interaction,
  parts
) {
  const guildId =
    parts[2];

  const ownerId =
    parts[3];

  const targetId =
    parts[4];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    if (
      interaction.guildId
    ) {
      await privateReply(
        interaction,
        {
          content:
            "❌ Esse botão não pertence a você."
        }
      );
    } else {
      await interaction.reply({
        content:
          "❌ Esse botão não pertence a você."
      });
    }

    return;
  }

  const payload =
    await buildProfilePayload(
      interaction.client,
      guildId,
      targetId
    );

  if (!payload) {
    if (
      interaction.guildId
    ) {
      await privateReply(
        interaction,
        {
          content:
            "❌ Perfil indisponível."
        }
      );
    } else {
      await interaction.reply({
        content:
          "❌ Perfil indisponível."
      });
    }

    return;
  }

  if (
    interaction.guildId
  ) {
    await privateReply(
      interaction,
      payload
    );
  } else {
    await interaction.reply(
      payload
    );
  }
}

async function handleSuperBack(
  interaction,
  parts
) {
  const guildId =
    parts[2];

  const ownerId =
    parts[3];

  const targetId =
    parts[4];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await interaction.reply({
      content:
        "❌ Esse botão não pertence a você."
    });

    return;
  }

  const result =
    kmdb.processSwipe(
      guildId,
      ownerId,
      targetId,
      "like",
      dayKeySaoPaulo()
    );

  if (!result.ok) {
    await interaction.reply({
      content:
        "❌ Não foi possível curtir esse perfil de volta."
    });

    return;
  }

  if (
    !result.matched
  ) {
    await interaction.update({
      content:
        "❤️ Você curtiu de volta.",

      embeds: [],
      components: []
    });

    return;
  }

  let owner;
  let target;

  try {
    [
      owner,
      target
    ] =
      await Promise.all([
        interaction.client.users.fetch(
          ownerId
        ),

        interaction.client.users.fetch(
          targetId
        )
      ]);
  } catch {
    await interaction.update({
      content:
        "💞 Deu match!",

      embeds: [],
      components: []
    });

    return;
  }

  await interaction.update({
    embeds: [
      buildMatchEmbed(
        owner,
        target
      )
    ],

    components: [
      matchActionRow(
        ownerId,
        targetId,
        guildId
      )
    ]
  });

  if (
    result.matchCreated
  ) {
    await notifyMatch(
      interaction.client,
      guildId,
      ownerId,
      targetId
    );
  }
}

async function handleSuperProfile(
  interaction,
  parts
) {
  const guildId =
    parts[2];

  const ownerId =
    parts[3];

  const targetId =
    parts[4];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await interaction.reply({
      content:
        "❌ Esse botão não pertence a você."
    });

    return;
  }

  const payload =
    await buildProfilePayload(
      interaction.client,
      guildId,
      targetId
    );

  if (!payload) {
    await interaction.reply({
      content:
        "❌ Perfil indisponível."
    });

    return;
  }

  await interaction.reply(
    payload
  );
}

async function handleModal(
  interaction
) {
  const parts =
    interaction.customId.split(":");

  const mode =
    parts[2];

  const ownerId =
    parts[3];

  if (
    !ownerOnly(
      interaction,
      ownerId
    )
  ) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Esse formulário não pertence a você."
      }
    );

    return;
  }

  const guildId =
    interaction.guildId;


  /*
  ========================================================
                   IDENTIDADE / CRIAÇÃO
  ========================================================
  */

  if (
    mode === "create" ||
    mode === "identity"
  ) {
    const displayName =
      clampText(
        interaction.fields.getTextInputValue(
          "display_name"
        ),
        32
      );

    const ageRaw =
      clampText(
        interaction.fields.getTextInputValue(
          "age"
        ),
        3
      );

    const gender =
      clampText(
        interaction.fields.getTextInputValue(
          "gender"
        ),
        30
      );

    const lookingFor =
      clampText(
        interaction.fields.getTextInputValue(
          "looking_for"
        ),
        60
      );

    const bio =
      clampText(
        interaction.fields.getTextInputValue(
          "bio"
        ),
        500
      );

    const age =
      Number(ageRaw);

    if (
      !Number.isInteger(age) ||
      age < MIN_CHARACTER_AGE ||
      age > 99
    ) {
      await privateReply(
        interaction,
        {
          content:
            `❌ A idade do personagem precisa ser um número entre ${MIN_CHARACTER_AGE} e 99.`
        }
      );

      return;
    }

    if (
      !displayName ||
      !gender ||
      !lookingFor ||
      !bio
    ) {
      await privateReply(
        interaction,
        {
          content:
            "❌ Preencha todos os campos obrigatórios."
        }
      );

      return;
    }

    const profile =
      kmdb.createOrUpdateIdentity(
        guildId,
        ownerId,
        {
          display_name:
            displayName,

          age,

          gender,

          looking_for:
            lookingFor,

          bio
        }
      );

    const user =
      await interaction.client.users.fetch(
        ownerId
      );

    const counts =
      kmdb.getProfileCounts(
        guildId,
        ownerId
      );

    await privateReply(
      interaction,
      {
        content:
          mode === "create"
            ? (
                "💕 **Perfil criado!**\n" +
                "Seu KuroMatch já está ativo. Use os botões abaixo para completar **frase, localização, interesses, foto e banner**."
              )
            : (
                "✅ **Identidade atualizada!**\n" +
                "As novas informações já aparecem no seu perfil."
              ),

        embeds: [
          buildProfileEmbed(
            user,
            profile,
            counts
          )
        ],

        components:
          editMenuRows(
            ownerId
          )
      }
    );

    return;
  }


  const currentProfile =
    kmdb.getProfile(
      guildId,
      ownerId
    );

  if (!currentProfile) {
    await privateReply(
      interaction,
      {
        content:
          "❌ Crie seu perfil primeiro."
      }
    );

    return;
  }


  /*
  ========================================================
                         DETALHES
  ========================================================
  */

  if (
    mode === "details"
  ) {
    const phrase =
      clampText(
        interaction.fields.getTextInputValue(
          "phrase"
        ),
        120
      );

    const location =
      clampText(
        interaction.fields.getTextInputValue(
          "location"
        ),
        80
      );

    const interests =
      normalizeInterests(
        interaction.fields.getTextInputValue(
          "interests"
        )
      );

    const profile =
      kmdb.updateDetails(
        guildId,
        ownerId,
        {
          phrase,
          location,
          interests
        }
      );

    const user =
      await interaction.client.users.fetch(
        ownerId
      );

    const counts =
      kmdb.getProfileCounts(
        guildId,
        ownerId
      );

    await privateReply(
      interaction,
      {
        content:
          "✨ **Detalhes atualizados!**\n" +
          "Sua frase, localização e interesses foram salvos.",

        embeds: [
          buildProfileEmbed(
            user,
            profile,
            counts
          )
        ],

        components:
          editMenuRows(
            ownerId
          )
      }
    );

    return;
  }


  /*
  ========================================================
                           MÍDIA
  ========================================================
  */

  if (
    mode === "media"
  ) {
    const photoRaw =
      interaction.fields.getTextInputValue(
        "photo"
      );

    const bannerRaw =
      interaction.fields.getTextInputValue(
        "banner"
      );

    const photo =
      validateUrl(
        photoRaw
      );

    const banner =
      validateUrl(
        bannerRaw
      );

    if (
      photo === null ||
      banner === null
    ) {
      await privateReply(
        interaction,
        {
          content:
            "❌ Use links válidos começando com http:// ou https://.\n" +
            "Você também pode deixar o campo vazio para remover a imagem."
        }
      );

      return;
    }

    const profile =
      kmdb.updateMedia(
        guildId,
        ownerId,
        {
          photo,
          banner
        }
      );

    const user =
      await interaction.client.users.fetch(
        ownerId
      );

    const counts =
      kmdb.getProfileCounts(
        guildId,
        ownerId
      );

    await privateReply(
      interaction,
      {
        content:
          "🖼️ **Visual atualizado!**\n" +
          "Sua foto e seu banner foram salvos.",

        embeds: [
          buildProfileEmbed(
            user,
            profile,
            counts
          )
        ],

        components:
          editMenuRows(
            ownerId
          )
      }
    );
  }
}

async function handleKuroMatchInteraction(
  interaction
) {
  try {
    if (
      interaction.isModalSubmit()
    ) {
      if (
        !interaction.customId.startsWith(
          "km:modal:"
        )
      ) {
        return false;
      }

      await handleModal(
        interaction
      );

      return true;
    }

    if (
      interaction.isStringSelectMenu()
    ) {
      if (
        !interaction.customId.startsWith(
          "km:"
        )
      ) {
        return false;
      }

      const parts =
        interaction.customId.split(
          ":"
        );

      if (
        parts[1] ===
        "unmatchselect"
      ) {
        await handleUnmatchSelect(
          interaction,
          parts
        );

        return true;
      }

      return false;
    }

    if (
      !interaction.isButton()
    ) {
      return false;
    }

    if (
      !interaction.customId.startsWith(
        "km:"
      )
    ) {
      return false;
    }

    const parts =
      interaction.customId.split(
        ":"
      );

    const type =
      parts[1];

    if (
      type === "discover"
    ) {
      await handleDiscoverButton(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "profile"
    ) {
      await handleProfileButton(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "edit"
    ) {
      await handleEditButton(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "cfg"
    ) {
      await handleConfigButton(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "matches"
    ) {
      await handleMatchesPage(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "unmatch"
    ) {
      await handleUnmatchConfirm(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "matchprofile"
    ) {
      await handleMatchProfile(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "superback"
    ) {
      await handleSuperBack(
        interaction,
        parts
      );

      return true;
    }

    if (
      type === "superprofile"
    ) {
      await handleSuperProfile(
        interaction,
        parts
      );

      return true;
    }

    return false;
  } catch (error) {
    console.error(
      "[KuroMatch] Erro de interação:",
      error
    );

    try {
      if (
        interaction.isButton() ||
        interaction.isStringSelectMenu()
      ) {
        if (
          !interaction.replied &&
          !interaction.deferred
        ) {
          await privateReply(
            interaction,
            {
              content:
                "❌ Ocorreu um erro no KuroMatch. Tente novamente."
            }
          );
        }
      } else if (
        interaction.isModalSubmit() &&
        !interaction.replied &&
        !interaction.deferred
      ) {
        await privateReply(
          interaction,
          {
            content:
              "❌ Ocorreu um erro ao salvar seu perfil."
          }
        );
      }
    } catch {}

    return true;
  }
}

module.exports = {
  handleKuroMatchInteraction,
  getDiscoveryPayload,
  buildProfilePayload,
  buildMatchesPayload,
  configPayload
};