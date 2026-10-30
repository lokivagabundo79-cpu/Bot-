const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const {
  canManageClubs
} = require("../utils/world-permissions");

const {
  getRoleId,
  getChannelId
} = require("../utils/guild-customization");

const {
  installChannelResource
} = require("../utils/server-installer");

const clubsDb =
  require(
    "../systems/clubs/database"
  );

const rolePermissionDb =
  require(
    "../systems/permissions/database"
  );

const {
  safeImageUrl
} = require(
  "../utils/discord-image-url"
);

/* ==========================================================
                        CONFIGURAÇÃO
========================================================== */

const CLUB_LEADER_ROLE_ID = null;
const CLUBS_CATEGORY_ID = null;

const COLOR =
  0xD946EF;

/* ==========================================================
                          HELPERS
========================================================== */

function isClubManager(
  interaction
) {
  return canManageClubs(
    interaction.member
  );
}

function clubLeaderRoleId(guildId) {
  return getRoleId(
    guildId,
    "club_leader",
    CLUB_LEADER_ROLE_ID
  );
}

function clubsCategoryId(guildId) {
  return getChannelId(
    guildId,
    "clubs_category",
    CLUBS_CATEGORY_ID
  );
}

function hasLeaderRole(
  member
) {
  const roleId = clubLeaderRoleId(
    member?.guild?.id
  );

  return Boolean(
    roleId &&
    member?.roles?.cache?.has(
      roleId
    )
  );
}

function isValidUrl(
  value
) {
  const text =
    String(
      value ||
      ""
    ).trim();

  if (!text) {
    return true;
  }

  return Boolean(
    safeImageUrl(
      text
    )
  );
}

function extractUserId(
  value
) {
  const match =
    String(
      value ||
      ""
    ).match(
      /\d{17,20}/
    );

  return (
    match?.[0] ||
    null
  );
}

function getMemberCount(
  guild,
  club
) {
  const role =
    guild.roles.cache.get(
      club.role_id
    );

  if (!role) {
    return 0;
  }

  return role.members.filter(
    member =>
      !member.user.bot
  ).size;
}

function vacancyText(
  guild,
  club
) {
  const members =
    getMemberCount(
      guild,
      club
    );

  if (
    !club.capacity
  ) {
    return `♾️ Sem limite • ${members} membro(s)`;
  }

  const available =
    Math.max(
      0,
      club.capacity -
      members
    );

  return `${available}/${club.capacity} vaga(s) livres`;
}

function clubPanelEmbed(
  guild,
  club
) {
  const embed =
    new EmbedBuilder()
      .setColor(
        COLOR
      )
      .setTitle(
        `👑・PAINEL DO LÍDER • ${club.emoji || "🏫"} ${club.name}`
      )
      .setDescription(
        [
          "Gerencie seu clube por este painel.",
          "",
          `📝 **Como funciona:** ${club.description || "Não definido"}`,
          `📍 **Localização:** ${club.location || "Não definida"}`,
          `🎟️ **Vagas:** ${vacancyText(guild, club)}`,
          `👥 **Membros:** ${getMemberCount(guild, club)}`,
          `🎭 **Cargo:** <@&${club.role_id}>`,
          `👑 **Líder:** ${club.leader_id ? `<@${club.leader_id}>` : "Não definido"}`,
          "",
          club.text_channel_id
            ? `💬 **Chat:** <#${club.text_channel_id}>`
            : "💬 **Chat:** Ainda não criado",
          club.voice_channel_id
            ? `🔊 **Call:** <#${club.voice_channel_id}>`
            : "🔊 **Call:** Ainda não criada"
        ].join(
          "\n"
        )
      )
      .setFooter({
        text:
          "Use os botões abaixo para administrar o clube."
      })
      .setTimestamp();

  const imageUrl =
    safeImageUrl(
      club.image_url
    );

  if (
    imageUrl
  ) {
    embed.setThumbnail(
      imageUrl
    );
  } else if (
    club.image_url
  ) {
    embed.addFields({
      name: "🖼️ Imagem",
      value: "O link salvo expirou ou não é mais utilizável. Edite o clube para trocar a imagem.",
      inline: false
    });
  }

  return embed;
}

function clubPanelComponents(
  club
) {
  return [
    new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `clubleader:edit:${club.id}`
          )
          .setLabel(
            "Editar clube"
          )
          .setEmoji(
            "✏️"
          )
          .setStyle(
            ButtonStyle.Primary
          ),

        new ButtonBuilder()
          .setCustomId(
            `clubleader:channels:${club.id}`
          )
          .setLabel(
            "Criar chat/call"
          )
          .setEmoji(
            "💬"
          )
          .setStyle(
            ButtonStyle.Secondary
          ),

        new ButtonBuilder()
          .setCustomId(
            `clubleader:add:${club.id}`
          )
          .setLabel(
            "Adicionar membro"
          )
          .setEmoji(
            "➕"
          )
          .setStyle(
            ButtonStyle.Success
          ),

        new ButtonBuilder()
          .setCustomId(
            `clubleader:remove:${club.id}`
          )
          .setLabel(
            "Remover membro"
          )
          .setEmoji(
            "➖"
          )
          .setStyle(
            ButtonStyle.Danger
          ),

        new ButtonBuilder()
          .setCustomId(
            `clubleader:members:${club.id}`
          )
          .setLabel(
            "Membros"
          )
          .setEmoji(
            "👥"
          )
          .setStyle(
            ButtonStyle.Secondary
          )
      )
  ];
}

function panelPayload(
  guild,
  club
) {
  return {
    content:
      null,

    embeds:
      [
        clubPanelEmbed(
          guild,
          club
        )
      ],

    components:
      clubPanelComponents(
        club
      )
  };
}

async function resolveClubForUser(
  interaction,
  requestedName = null
) {
  const guild =
    interaction.guild;

  const userId =
    interaction.user.id;

  if (
    requestedName
  ) {
    const requested =
      clubsDb.getClubByName(
        guild.id,
        requestedName
      ) ||
      clubsDb.getClubBySlug(
        guild.id,
        requestedName
      );

    if (!requested) {
      return {
        ok:
          false,

        reason:
          "not_found"
      };
    }

    if (
      isClubManager(
        interaction
      )
    ) {
      return {
        ok:
          true,

        club:
          requested
      };
    }

    if (
      requested.leader_id ===
      userId
    ) {
      return {
        ok:
          true,

        club:
          requested
      };
    }

    return {
      ok:
        false,

      reason:
        "not_leader"
    };
  }

  const byLeader =
    clubsDb.getClubByLeader(
      guild.id,
      userId
    );

  if (
    byLeader
  ) {
    return {
      ok:
        true,

      club:
        byLeader
    };
  }

  /*
  Compatibilidade com clubes antigos:
  se a pessoa possui o cargo global de Líder de Clube
  e exatamente UM cargo de clube, vincula automaticamente.
  */
  if (
    hasLeaderRole(
      interaction.member
    )
  ) {
    const matches =
      clubsDb.listClubs(
        guild.id
      ).filter(
        club =>
          interaction.member.roles.cache.has(
            club.role_id
          )
      );

    if (
      matches.length ===
      1
    ) {
      const linked =
        clubsDb.setLeader({
          guildId:
            guild.id,

          clubId:
            matches[0].id,

          leaderId:
            userId
        });

      return {
        ok:
          true,

        club:
          linked
      };
    }

    if (
      matches.length >
      1
    ) {
      return {
        ok:
          false,

        reason:
          "multiple",

        clubs:
          matches
      };
    }
  }

  return {
    ok:
      false,

    reason:
      "none"
  };
}

function canManageClub(
  interaction,
  club
) {
  /*
    O vínculo salvo no próprio clube é a fonte de verdade.
    O cargo global de Líder de Clube é apenas uma conveniência visual/legada
    e não pode bloquear um líder corretamente cadastrado quando estiver
    ausente, tiver sido apagado ou ainda não tiver sido configurado.
  */
  return Boolean(
    isClubManager(
      interaction
    ) ||
    (
      club?.leader_id &&
      String(club.leader_id) ===
        String(interaction.user?.id)
    )
  );
}

/* ==========================================================
                    PERMISSÕES DOS CANAIS
========================================================== */

function clubManagerRoleIds(
  guild
) {
  if (!guild) {
    return [];
  }

  const roleIds =
    new Set();

  for (
    const key
    of [
      "staff",
      "admin",
      "all_commands",
      "world_manager"
    ]
  ) {
    const roleId =
      getRoleId(
        guild.id,
        key,
        key === "staff"
          ? process.env.STAFF_ROLE_ID || null
          : null
      );

    if (
      roleId &&
      guild.roles.cache.has(
        roleId
      )
    ) {
      roleIds.add(
        String(roleId)
      );
    }
  }

  for (
    const assignment
    of rolePermissionDb.listRolePermissions(
      guild.id
    )
  ) {
    const permissions =
      new Set(
        assignment.permissions || []
      );

    if (
      permissions.has(
        "clubs.manage"
      ) ||
      permissions.has(
        "world.manage"
      )
    ) {
      const roleId =
        String(
          assignment.roleId
        );

      if (
        guild.roles.cache.has(
          roleId
        )
      ) {
        roleIds.add(
          roleId
        );
      }
    }
  }

  return [
    ...roleIds
  ];
}

function textOverwrites(
  guild,
  clubRole,
  leaderId
) {
  const overwrites =
    [
      {
        id:
          guild.roles.everyone.id,

        deny:
          [
            PermissionFlagsBits.ViewChannel
          ]
      },

      {
        id:
          clubRole.id,

        allow:
          [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AddReactions,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks
          ]
      }
    ];

  if (
    leaderId
  ) {
    overwrites.push({
      id:
        leaderId,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages
        ]
    });
  }

  for (
    const managerRoleId
    of clubManagerRoleIds(
      guild
    )
  ) {
    overwrites.push({
      id:
        managerRoleId,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages,
          PermissionFlagsBits.ManageChannels
        ]
    });
  }

  if (
    guild.members.me
  ) {
    overwrites.push({
      id:
        guild.members.me.id,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ManageMessages
        ]
    });
  }

  return overwrites;
}

function voiceOverwrites(
  guild,
  clubRole,
  leaderId
) {
  const overwrites =
    [
      {
        id:
          guild.roles.everyone.id,

        deny:
          [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.Connect
          ]
      },

      {
        id:
          clubRole.id,

        allow:
          [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.Connect,
            PermissionFlagsBits.Speak,
            PermissionFlagsBits.Stream,
            PermissionFlagsBits.UseVAD
          ]
      }
    ];

  if (
    leaderId
  ) {
    overwrites.push({
      id:
        leaderId,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
          PermissionFlagsBits.Stream,
          PermissionFlagsBits.MoveMembers,
          PermissionFlagsBits.MuteMembers,
          PermissionFlagsBits.DeafenMembers
        ]
    });
  }

  for (
    const managerRoleId
    of clubManagerRoleIds(
      guild
    )
  ) {
    overwrites.push({
      id:
        managerRoleId,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
          PermissionFlagsBits.Stream,
          PermissionFlagsBits.MoveMembers,
          PermissionFlagsBits.MuteMembers,
          PermissionFlagsBits.DeafenMembers
        ]
    });
  }

  if (
    guild.members.me
  ) {
    overwrites.push({
      id:
        guild.members.me.id,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.MoveMembers
        ]
    });
  }

  return overwrites;
}

async function resolveClubsCategory(
  interaction
) {
  const guild =
    interaction.guild;

  if (!guild) {
    throw new Error(
      "Servidor não encontrado."
    );
  }

  const configuredId =
    clubsCategoryId(
      guild.id
    );

  let category =
    configuredId
      ? (
          guild.channels.cache.get(
            configuredId
          ) ||
          await guild.channels
            .fetch(
              configuredId
            )
            .catch(
              () =>
                null
            )
        )
      : null;

  if (
    category?.type ===
      ChannelType.GuildCategory
  ) {
    return category;
  }

  // Atualiza o cache antes de tentar reaproveitar uma categoria já existente.
  await guild.channels
    .fetch()
    .catch(
      () =>
        null
    );

  try {
    const ensured =
      await installChannelResource(
        guild,
        "clubs_category",
        {
          actorId:
            interaction.user?.id ||
            null
        }
      );

    const categoryId =
      ensured?.channelId ||
      clubsCategoryId(
        guild.id
      );

    category =
      categoryId
        ? (
            guild.channels.cache.get(
              categoryId
            ) ||
            await guild.channels
              .fetch(
                categoryId
              )
              .catch(
                () =>
                  null
              )
          )
        : null;
  } catch (error) {
    const code =
      Number(
        error?.code ||
        error?.rawError?.code ||
        0
      );

    if (code === 50013) {
      throw new Error(
        "A categoria de Clubes está ausente e eu não tenho permissão para recriá-la. Dê ao bot a permissão Gerenciar Canais e tente novamente."
      );
    }

    throw new Error(
      `A categoria de Clubes está ausente e não consegui repará-la automaticamente: ${error?.message || "erro desconhecido"}`
    );
  }

  if (
    !category ||
    category.type !==
      ChannelType.GuildCategory
  ) {
    throw new Error(
      "Não consegui localizar nem recriar a categoria de Clubes."
    );
  }

  return category;
}

async function ensureClubChannels(
  interaction,
  club
) {
  const guild =
    interaction.guild;

  const category =
    await resolveClubsCategory(
      interaction
    );

  const clubRole =
    guild.roles.cache.get(
      club.role_id
    );

  if (!clubRole) {
    throw new Error(
      "Cargo do clube não encontrado."
    );
  }

  let textChannel =
    club.text_channel_id
      ? (
          guild.channels.cache.get(
            club.text_channel_id
          ) ||
          await guild.channels
            .fetch(
              club.text_channel_id
            )
            .catch(
              () =>
                null
            )
        )
      : null;

  let voiceChannel =
    club.voice_channel_id
      ? (
          guild.channels.cache.get(
            club.voice_channel_id
          ) ||
          await guild.channels
            .fetch(
              club.voice_channel_id
            )
            .catch(
              () =>
                null
            )
        )
      : null;

  if (
    !textChannel
  ) {
    textChannel =
      await guild.channels.create({
        name:
          `${club.emoji || "🏫"}・${club.slug}`
            .slice(
              0,
              100
            ),

        type:
          ChannelType.GuildText,

        parent:
          category.id,

        topic:
          `Chat privado do clube ${club.name}.`,

        permissionOverwrites:
          textOverwrites(
            guild,
            clubRole,
            club.leader_id
          ),

        reason:
          `Painel do líder • ${club.name}`
      });
  }

  if (
    !voiceChannel
  ) {
    voiceChannel =
      await guild.channels.create({
        name:
          `🔊・${club.name}`
            .slice(
              0,
              100
            ),

        type:
          ChannelType.GuildVoice,

        parent:
          category.id,

        permissionOverwrites:
          voiceOverwrites(
            guild,
            clubRole,
            club.leader_id
          ),

        reason:
          `Painel do líder • ${club.name}`
      });
  }

  return clubsDb.updateChannels({
    guildId:
      guild.id,

    roleId:
      club.role_id,

    textChannelId:
      textChannel.id,

    voiceChannelId:
      voiceChannel.id
  });
}

/* ==========================================================
                         SLASH COMMAND
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "lider"
    )
    .setDescription(
      "Painel de administração dos líderes de clube."
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "clube"
          )
          .setDescription(
            "Abre o painel do seu clube."
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "clube"
                )
                .setDescription(
                  "Nome do clube. Staff pode escolher qualquer um."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  80
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "cadastrar"
          )
          .setDescription(
            "Cadastra um clube e define seu líder. Somente Staff."
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "nome"
                )
                .setDescription(
                  "Nome do clube."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  80
                )
          )
          .addRoleOption(
            option =>
              option
                .setName(
                  "cargo"
                )
                .setDescription(
                  "Cargo dos membros do clube."
                )
                .setRequired(
                  true
                )
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "lider"
                )
                .setDescription(
                  "Líder responsável pelo clube."
                )
                .setRequired(
                  true
                )
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "vagas"
                )
                .setDescription(
                  "Capacidade total. Use 0 para sem limite."
                )
                .setRequired(
                  false
                )
                .setMinValue(
                  0
                )
                .setMaxValue(
                  500
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "descricao"
                )
                .setDescription(
                  "Como funciona o clube."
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
                  "localizacao"
                )
                .setDescription(
                  "Onde o clube fica."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  300
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "imagem"
                )
                .setDescription(
                  "URL da imagem do clube/local."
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
                  "emoji"
                )
                .setDescription(
                  "Emoji do clube."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  16
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "excluir"
          )
          .setDescription(
            "Remove um clube do sistema. Somente Staff."
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "clube"
                )
                .setDescription(
                  "Nome do clube."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  80
                )
          )
          .addBooleanOption(
            option =>
              option
                .setName(
                  "apagar_canais"
                )
                .setDescription(
                  "Apaga também chat e call do clube."
                )
                .setRequired(
                  false
                )
          )
    );

/* ==========================================================
                           EXECUTE
========================================================== */

async function execute(
  interaction
) {
  if (
    !interaction.guild
  ) {
    return interaction.reply({
      content:
        "❌ Use este comando dentro do servidor.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  const sub =
    interaction.options
      .getSubcommand();

  /* ======================= CADASTRAR ====================== */

  if (
    sub ===
    "cadastrar"
  ) {
    if (
      !isClubManager(
        interaction
      )
    ) {
      return interaction.reply({
        content:
          "❌ Você não possui a permissão **Gerenciar clubes** para cadastrar clubes.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const name =
      interaction.options.getString(
        "nome",
        true
      );

    const role =
      interaction.options.getRole(
        "cargo",
        true
      );

    const leader =
      interaction.options.getUser(
        "lider",
        true
      );

    const capacity =
      interaction.options.getInteger(
        "vagas"
      ) ??
      0;

    const description =
      interaction.options.getString(
        "descricao"
      ) ||
      "";

    const location =
      interaction.options.getString(
        "localizacao"
      ) ||
      "";

    const imageUrl =
      interaction.options.getString(
        "imagem"
      );

    const emoji =
      interaction.options.getString(
        "emoji"
      ) ||
      "🏫";

    if (
      !isValidUrl(
        imageUrl
      )
    ) {
      return interaction.reply({
        content:
          "❌ A imagem precisa usar uma URL HTTP(S) válida e não pode ser um link temporário do Discord já expirado.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    try {
      const club =
        clubsDb.upsertClub({
          guildId:
            interaction.guildId,

          roleId:
            role.id,

          leaderId:
            leader.id,

          name,

          emoji,

          description,

          location,

          imageUrl,

          capacity,

          createdBy:
            interaction.user.id
        });

      const leaderMember =
        await interaction.guild.members
          .fetch(
            leader.id
          )
          .catch(
            () =>
              null
          );

      if (
        leaderMember
      ) {
        await leaderMember.roles
          .add(
            role,
            "Líder vinculado ao clube"
          )
          .catch(
            () =>
              null
          );

        const leaderRole =
          interaction.guild.roles.cache.get(
            clubLeaderRoleId(interaction.guildId)
          );

        if (
          leaderRole
        ) {
          await leaderMember.roles
            .add(
              leaderRole,
              "Líder de clube"
            )
            .catch(
              () =>
                null
            );
        }
      }

      const createdEmbed =
        new EmbedBuilder()
          .setColor(
            0x57F287
          )
          .setTitle(
            "✅・CLUBE CADASTRADO"
          )
          .setDescription(
            [
              `${club.emoji} **${club.name}**`,
              "",
              `👑 **Líder:** ${leader}`,
              `🎭 **Cargo:** ${role}`,
              `🎟️ **Capacidade:** ${club.capacity || "Sem limite"}`,
              `📍 **Localização:** ${club.location || "Não definida"}`,
              "",
              "O líder já pode usar `/lider clube`."
            ].join(
              "\n"
            )
          )
          .setTimestamp();

      const createdImageUrl =
        safeImageUrl(
          club.image_url
        );

      if (
        createdImageUrl
      ) {
        createdEmbed.setThumbnail(
          createdImageUrl
        );
      }

      return interaction.reply({
        embeds:
          [
            createdEmbed
          ],

        flags:
          MessageFlags.Ephemeral
      });
    } catch (
      error
    ) {
      console.error(
        "❌ Erro ao cadastrar clube:",
        error
      );

      return interaction.reply({
        content:
          `❌ Não consegui cadastrar o clube: ${error.message}`,

        flags:
          MessageFlags.Ephemeral
      });
    }
  }

  /* ======================== EXCLUIR ======================= */

  if (
    sub ===
    "excluir"
  ) {
    if (
      !isClubManager(
        interaction
      )
    ) {
      return interaction.reply({
        content:
          "❌ Você não possui a permissão **Gerenciar clubes** para excluir clubes.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const name =
      interaction.options.getString(
        "clube",
        true
      );

    const deleteChannels =
      interaction.options.getBoolean(
        "apagar_canais"
      ) ||
      false;

    const club =
      clubsDb.getClubByName(
        interaction.guildId,
        name
      ) ||
      clubsDb.getClubBySlug(
        interaction.guildId,
        name
      );

    if (
      !club
    ) {
      return interaction.reply({
        content:
          "❌ Clube não encontrado.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      deleteChannels
    ) {
      for (
        const channelId
        of [
          club.text_channel_id,
          club.voice_channel_id
        ].filter(
          Boolean
        )
      ) {
        const channel =
          interaction.guild.channels.cache.get(
            channelId
          ) ||
          await interaction.guild.channels
            .fetch(
              channelId
            )
            .catch(
              () =>
                null
            );

        if (
          channel
        ) {
          await channel
            .delete(
              `Clube excluído por ${interaction.user.tag}`
            )
            .catch(
              () =>
                null
            );
        }
      }
    }

    clubsDb.removeClub(
      interaction.guildId,
      club.role_id
    );

    return interaction.reply({
      content:
        `🗑️ O clube **${club.name}** foi removido do sistema.`,

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* ========================= CLUBE ======================== */

  if (
    sub ===
    "clube"
  ) {
    /*
      Não fazemos pré-bloqueio pelo cargo global.
      resolveClubForUser() valida o líder pelo leader_id persistido no clube
      e continua permitindo Staff/Gerenciar clubes. Isso evita o antigo
      <@&null> e mantém o painel funcionando mesmo se o cargo global sumir.
    */
    await interaction.guild.members
      .fetch()
      .catch(
        () =>
          null
      );

    const requested =
      interaction.options.getString(
        "clube"
      );

    const resolved =
      await resolveClubForUser(
        interaction,
        requested
      );

    if (
      !resolved.ok
    ) {
      const messages =
        {
          not_found:
            "❌ Clube não encontrado.",

          not_leader:
            "❌ Você não é o líder desse clube.",

          multiple:
            "⚠️ Você está vinculado a mais de um clube. Use `/lider clube clube:NOME` para escolher.",

          none:
            "❌ Não encontrei nenhum clube vinculado a você."
        };

      return interaction.reply({
        content:
          messages[
            resolved.reason
          ] ||
          "❌ Não foi possível localizar seu clube.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      ...panelPayload(
        interaction.guild,
        resolved.club
      ),

      flags:
        MessageFlags.Ephemeral
    });
  }
}

/* ==========================================================
                           BOTÕES
========================================================== */

async function handleButton(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "clubleader:"
    )
  ) {
    return false;
  }

  const [
    ,
    action,
    rawClubId
  ] =
    customId.split(
      ":"
    );

  const clubId =
    Number(
      rawClubId
    );

  const club =
    clubsDb.getClubById(
      interaction.guildId,
      clubId
    );

  if (
    !club
  ) {
    await interaction.reply({
      content:
        "❌ Clube não encontrado.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    !canManageClub(
      interaction,
      club
    )
  ) {
    await interaction.reply({
      content:
        "❌ Você não pode administrar esse clube.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  /* ========================= EDITAR ======================= */

  if (
    action ===
    "edit"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `clubleader:editmodal:${club.id}`
        )
        .setTitle(
          `Editar • ${club.name}`
            .slice(
              0,
              45
            )
        );

    const name =
      new TextInputBuilder()
        .setCustomId(
          "name"
        )
        .setLabel(
          "Nome do clube"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          80
        )
        .setValue(
          club.name
        );

    const description =
      new TextInputBuilder()
        .setCustomId(
          "description"
        )
        .setLabel(
          "Como funciona o clube"
        )
        .setStyle(
          TextInputStyle.Paragraph
        )
        .setRequired(
          false
        )
        .setMaxLength(
          1000
        );

    if (
      club.description
    ) {
      description.setValue(
        club.description.slice(
          0,
          1000
        )
      );
    }

    const location =
      new TextInputBuilder()
        .setCustomId(
          "location"
        )
        .setLabel(
          "Localização"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          false
        )
        .setMaxLength(
          300
        );

    if (
      club.location
    ) {
      location.setValue(
        club.location.slice(
          0,
          300
        )
      );
    }

    const image =
      new TextInputBuilder()
        .setCustomId(
          "image"
        )
        .setLabel(
          "URL da imagem"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          false
        )
        .setMaxLength(
          1000
        );

    if (
      club.image_url
    ) {
      image.setValue(
        club.image_url.slice(
          0,
          1000
        )
      );
    }

    const capacity =
      new TextInputBuilder()
        .setCustomId(
          "capacity"
        )
        .setLabel(
          "Capacidade total (0 = sem limite)"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          3
        )
        .setValue(
          String(
            club.capacity ||
            0
          )
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          name
        ),

      new ActionRowBuilder()
        .addComponents(
          description
        ),

      new ActionRowBuilder()
        .addComponents(
          location
        ),

      new ActionRowBuilder()
        .addComponents(
          image
        ),

      new ActionRowBuilder()
        .addComponents(
          capacity
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  /* ======================== CANAIS ======================== */

  if (
    action ===
    "channels"
  ) {
    await interaction.deferReply({
      flags:
        MessageFlags.Ephemeral
    });

    try {
      const updated =
        await ensureClubChannels(
          interaction,
          club
        );

      await interaction.editReply({
        content: [
          "✅ **ESPAÇO DO CLUBE PRONTO**",
          "",
          `💬 Chat: <#${updated.text_channel_id}>`,
          `🔊 Call: <#${updated.voice_channel_id}>`,
          "",
          "Somente membros do clube, o líder e a Staff possuem acesso."
        ].join(
          "\n"
        )
      });
    } catch (
      error
    ) {
      console.error(
        "❌ Erro ao criar canais do clube:",
        error
      );

      await interaction.editReply({
        content:
          `❌ Não consegui criar os canais: ${error.message}`
      });
    }

    return true;
  }

  /* ==================== ADICIONAR MEMBRO ================== */

  if (
    action ===
    "add"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `clubleader:addmodal:${club.id}`
        )
        .setTitle(
          "Adicionar membro"
        );

    const user =
      new TextInputBuilder()
        .setCustomId(
          "user"
        )
        .setLabel(
          "ID ou menção do usuário"
        )
        .setPlaceholder(
          "Ex.: 123456789012345678"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          user
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  /* ===================== REMOVER MEMBRO =================== */

  if (
    action ===
    "remove"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `clubleader:removemodal:${club.id}`
        )
        .setTitle(
          "Remover membro"
        );

    const user =
      new TextInputBuilder()
        .setCustomId(
          "user"
        )
        .setLabel(
          "ID ou menção do usuário"
        )
        .setPlaceholder(
          "Ex.: 123456789012345678"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          user
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  /* ========================= MEMBROS ====================== */

  if (
    action ===
    "members"
  ) {
    await interaction.guild.members
      .fetch()
      .catch(
        () =>
          null
      );

    const role =
      interaction.guild.roles.cache.get(
        club.role_id
      );

    const members =
      role
        ? role.members
            .filter(
              member =>
                !member.user.bot
            )
            .map(
              member =>
                member
            )
        : [];

    const list =
      members.length
        ? members
            .slice(
              0,
              40
            )
            .map(
              (
                member,
                index
              ) =>
                `**${index + 1}.** ${member}`
            )
            .join(
              "\n"
            )
        : "Nenhum membro no clube.";

    await interaction.update({
      embeds:
        [
          new EmbedBuilder()
            .setColor(
              COLOR
            )
            .setTitle(
              `👥・MEMBROS • ${club.name}`
            )
            .setDescription(
              [
                `🎟️ **${vacancyText(interaction.guild, club)}**`,
                "",
                list
              ].join(
                "\n"
              )
            )
            .setFooter({
              text:
                `${members.length} membro(s)`
            })
            .setTimestamp()
        ],

      components:
        [
          new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(
                  `clubleader:back:${club.id}`
                )
                .setLabel(
                  "Voltar ao painel"
                )
                .setEmoji(
                  "⬅️"
                )
                .setStyle(
                  ButtonStyle.Secondary
                )
            )
        ]
    });

    return true;
  }

  if (
    action ===
    "back"
  ) {
    const refreshed =
      clubsDb.getClubById(
        interaction.guildId,
        club.id
      );

    await interaction.update(
      panelPayload(
        interaction.guild,
        refreshed
      )
    );

    return true;
  }

  return false;
}

/* ==========================================================
                           MODAIS
========================================================== */

async function handleModal(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "clubleader:"
    )
  ) {
    return false;
  }

  const [
    ,
    action,
    rawClubId
  ] =
    customId.split(
      ":"
    );

  const clubId =
    Number(
      rawClubId
    );

  const club =
    clubsDb.getClubById(
      interaction.guildId,
      clubId
    );

  if (
    !club
  ) {
    await interaction.reply({
      content:
        "❌ Clube não encontrado.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    !canManageClub(
      interaction,
      club
    )
  ) {
    await interaction.reply({
      content:
        "❌ Você não pode administrar esse clube.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  /* ====================== EDITAR MODAL ==================== */

  if (
    action ===
    "editmodal"
  ) {
    const name =
      interaction.fields
        .getTextInputValue(
          "name"
        )
        .trim();

    const description =
      interaction.fields
        .getTextInputValue(
          "description"
        )
        .trim();

    const location =
      interaction.fields
        .getTextInputValue(
          "location"
        )
        .trim();

    const imageUrl =
      interaction.fields
        .getTextInputValue(
          "image"
        )
        .trim();

    const capacityRaw =
      interaction.fields
        .getTextInputValue(
          "capacity"
        )
        .trim();

    const capacity =
      Number(
        capacityRaw
      );

    if (
      !Number.isInteger(
        capacity
      ) ||
      capacity < 0 ||
      capacity > 500
    ) {
      await interaction.reply({
        content:
          "❌ A capacidade precisa ser um número de 0 a 500.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      !isValidUrl(
        imageUrl
      )
    ) {
      await interaction.reply({
        content:
          "❌ A imagem precisa usar uma URL HTTP(S) válida e não pode ser um link temporário do Discord já expirado.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const sameName =
      clubsDb.getClubByName(
        interaction.guildId,
        name
      );

    if (
      sameName &&
      sameName.id !==
        club.id
    ) {
      await interaction.reply({
        content:
          "❌ Já existe outro clube com esse nome.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const updated =
      clubsDb.updateClubProfile({
        guildId:
          interaction.guildId,

        clubId:
          club.id,

        name,

        description,

        location,

        imageUrl,

        capacity
      });

    /*
    Mantém os nomes dos canais sincronizados
    quando o líder renomeia o clube.
    */
    if (
      updated.text_channel_id
    ) {
      const textChannel =
        interaction.guild.channels.cache.get(
          updated.text_channel_id
        ) ||
        await interaction.guild.channels
          .fetch(
            updated.text_channel_id
          )
          .catch(
            () =>
              null
          );

      if (
        textChannel
      ) {
        await textChannel
          .setName(
            `${updated.emoji || "🏫"}・${updated.slug}`
              .slice(
                0,
                100
              ),
            "Clube atualizado pelo painel do líder"
          )
          .catch(
            () =>
              null
          );
      }
    }

    if (
      updated.voice_channel_id
    ) {
      const voiceChannel =
        interaction.guild.channels.cache.get(
          updated.voice_channel_id
        ) ||
        await interaction.guild.channels
          .fetch(
            updated.voice_channel_id
          )
          .catch(
            () =>
              null
          );

      if (
        voiceChannel
      ) {
        await voiceChannel
          .setName(
            `🔊・${updated.name}`
              .slice(
                0,
                100
              ),
            "Clube atualizado pelo painel do líder"
          )
          .catch(
            () =>
              null
          );
      }
    }

    await interaction.reply({
      content:
        `✅ **${updated.name}** foi atualizado. As mudanças já aparecem em \`/clubes\`.`,

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  /* ==================== ADICIONAR MODAL =================== */

  if (
    action ===
    "addmodal"
  ) {
    const userId =
      extractUserId(
        interaction.fields
          .getTextInputValue(
            "user"
          )
      );

    if (
      !userId
    ) {
      await interaction.reply({
        content:
          "❌ Informe um ID ou menção válida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await interaction.guild.members
      .fetch()
      .catch(
        () =>
          null
      );

    const target =
      interaction.guild.members.cache.get(
        userId
      ) ||
      await interaction.guild.members
        .fetch(
          userId
        )
        .catch(
          () =>
            null
        );

    if (
      !target
    ) {
      await interaction.reply({
        content:
          "❌ Não encontrei esse usuário no servidor.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      target.user.bot
    ) {
      await interaction.reply({
        content:
          "❌ Bots não podem entrar em clubes.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      target.roles.cache.has(
        club.role_id
      )
    ) {
      await interaction.reply({
        content:
          `⚠️ ${target} já faz parte de **${club.name}**.`,

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      club.capacity &&
      getMemberCount(
        interaction.guild,
        club
      ) >=
        club.capacity &&
      !isClubManager(
        interaction
      )
    ) {
      await interaction.reply({
        content:
          "❌ O clube está sem vagas disponíveis.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    try {
      await target.roles.add(
        club.role_id,
        `Adicionado ao clube ${club.name} por ${interaction.user.tag}`
      );

      await interaction.reply({
        content:
          `✅ ${target} entrou em **${club.name}**.`,

        flags:
          MessageFlags.Ephemeral
      });
    } catch (
      error
    ) {
      console.error(
        "❌ Erro ao adicionar membro ao clube:",
        error
      );

      await interaction.reply({
        content:
          "❌ Não consegui adicionar o cargo do clube. Confira a hierarquia dos cargos do bot.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return true;
  }

  /* ===================== REMOVER MODAL ==================== */

  if (
    action ===
    "removemodal"
  ) {
    const userId =
      extractUserId(
        interaction.fields
          .getTextInputValue(
            "user"
          )
      );

    if (
      !userId
    ) {
      await interaction.reply({
        content:
          "❌ Informe um ID ou menção válida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      userId ===
      club.leader_id
    ) {
      await interaction.reply({
        content:
          "❌ O líder do clube não pode ser removido por esse botão.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const target =
      interaction.guild.members.cache.get(
        userId
      ) ||
      await interaction.guild.members
        .fetch(
          userId
        )
        .catch(
          () =>
            null
        );

    if (
      !target
    ) {
      await interaction.reply({
        content:
          "❌ Não encontrei esse usuário no servidor.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      !target.roles.cache.has(
        club.role_id
      )
    ) {
      await interaction.reply({
        content:
          `⚠️ ${target} não faz parte de **${club.name}**.`,

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    try {
      await target.roles.remove(
        club.role_id,
        `Removido do clube ${club.name} por ${interaction.user.tag}`
      );

      await interaction.reply({
        content:
          `✅ ${target} foi removido de **${club.name}**.`,

        flags:
          MessageFlags.Ephemeral
      });
    } catch (
      error
    ) {
      console.error(
        "❌ Erro ao remover membro do clube:",
        error
      );

      await interaction.reply({
        content:
          "❌ Não consegui remover o cargo do clube. Confira a hierarquia dos cargos do bot.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return true;
  }

  return false;
}

/* ==========================================================
                           EXPORT
========================================================== */

module.exports = {
  data,
  execute,
  handleButton,
  handleModal
};
