const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder
} = require("discord.js");

const clubsDb =
  require("../systems/clubs/database");

const {
  PRIMARY
} = require("../utils/theme");

const {
  safeImageUrl
} = require("../utils/discord-image-url");

/* ==========================================================
                        CONFIGURAÇÃO
========================================================== */

const PAGE_SIZE =
  20;

/* ==========================================================
                          HELPERS
========================================================== */

function getMemberCount(
  guild,
  club
) {
  const role =
    guild.roles.cache.get(
      club.role_id
    );

  if (
    !role
  ) {
    return 0;
  }

  return role.members.filter(
    member =>
      !member.user.bot
  ).size;
}

function vacancyData(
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
    return {
      members,
      available:
        null,
      full:
        false,
      text:
        `♾️ Sem limite • ${members} membro(s)`
    };
  }

  const available =
    Math.max(
      0,
      club.capacity -
      members
    );

  return {
    members,
    available,
    full:
      available <= 0,
    text:
      `${available}/${club.capacity} vaga(s) livre(s)`
  };
}

function shortText(
  value,
  max = 90
) {
  const text =
    String(
      value ||
      ""
    )
      .replace(
        /\s+/g,
        " "
      )
      .trim();

  if (
    !text
  ) {
    return "Sem descrição";
  }

  if (
    text.length <=
    max
  ) {
    return text;
  }

  return (
    text.slice(
      0,
      max - 3
    ) +
    "..."
  );
}

function clampPage(
  page,
  totalPages
) {
  return Math.max(
    0,
    Math.min(
      Math.max(
        0,
        totalPages - 1
      ),
      Number(
        page
      ) ||
      0
    )
  );
}

function getCatalogStats(
  guild,
  clubs
) {
  let totalMembers =
    0;

  let clubsWithVacancy =
    0;

  let fullClubs =
    0;

  for (
    const club
    of clubs
  ) {
    const vacancy =
      vacancyData(
        guild,
        club
      );

    totalMembers +=
      vacancy.members;

    if (
      !club.capacity ||
      vacancy.available >
        0
    ) {
      clubsWithVacancy++;
    }

    if (
      club.capacity &&
      vacancy.full
    ) {
      fullClubs++;
    }
  }

  return {
    totalMembers,
    clubsWithVacancy,
    fullClubs
  };
}

/* ==========================================================
                    SELECT DE CLUBES
========================================================== */

function buildClubSelect(
  guild,
  clubs,
  page
) {
  const start =
    page *
    PAGE_SIZE;

  const visible =
    clubs.slice(
      start,
      start +
      PAGE_SIZE
    );

  const select =
    new StringSelectMenuBuilder()
      .setCustomId(
        `clubs:select:${guild.id}:${page}`
      )
      .setPlaceholder(
        "🏫 Selecione um clube para ver os detalhes"
      )
      .setMinValues(
        1
      )
      .setMaxValues(
        1
      );

  for (
    const club
    of visible
  ) {
    const vacancy =
      vacancyData(
        guild,
        club
      );

    const option =
      new StringSelectMenuOptionBuilder()
        .setLabel(
          club.name.slice(
            0,
            100
          )
        )
        .setValue(
          String(
            club.id
          )
        )
        .setDescription(
          shortText(
            [
              vacancy.text,
              club.location
                ? `• ${club.location}`
                : ""
            ]
              .filter(
                Boolean
              )
              .join(
                " "
              ),
            100
          )
        );

    if (
      club.emoji
    ) {
      try {
        option.setEmoji(
          club.emoji
        );
      } catch {
        // Emoji inválido não quebra o catálogo.
      }
    }

    select.addOptions(
      option
    );
  }

  return new ActionRowBuilder()
    .addComponents(
      select
    );
}

/* ==========================================================
                      CATÁLOGO PRINCIPAL
========================================================== */

function buildCatalogPayload(
  guild,
  requestedPage = 0
) {
  const clubs =
    clubsDb.listClubs(
      guild.id
    );

  if (
    !clubs.length
  ) {
    return {
      content:
        null,

      embeds:
        [
          new EmbedBuilder()
            .setColor(
              PRIMARY
            )
            .setTitle(
              "🏫・CENTRAL DE CLUBES"
            )
            .setDescription(
              "Ainda não existem clubes cadastrados."
            )
        ],

      components:
        []
    };
  }

  const totalPages =
    Math.max(
      1,
      Math.ceil(
        clubs.length /
        PAGE_SIZE
      )
    );

  const page =
    clampPage(
      requestedPage,
      totalPages
    );

  const stats =
    getCatalogStats(
      guild,
      clubs
    );

  const embed =
    new EmbedBuilder()
      .setColor(
        PRIMARY
      )
      .setTitle(
        "🌸・CENTRAL DE CLUBES • KUROGANE"
      )
      .setDescription(
        [
          "Explore os clubes oficiais da escola em um único painel.",
          "",
          "Use o menu abaixo para consultar **descrição, vagas, localização, liderança, membros e imagem** de cada clube.",
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          `🏫 **Clubes cadastrados:** ${clubs.length}`,
          `👥 **Membros nos clubes:** ${stats.totalMembers}`,
          `🎟️ **Clubes com vagas:** ${stats.clubsWithVacancy}`,
          stats.fullClubs
            ? `🔒 **Clubes lotados:** ${stats.fullClubs}`
            : "✨ **Nenhum clube lotado no momento**",
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          "👇 **Escolha um clube no menu abaixo.**"
        ].join(
          "\n"
        )
      )
      .setFooter({
        text:
          totalPages >
            1
            ? `Página ${page + 1}/${totalPages} • GAKURAN RP IMPACT BR`
            : "GAKURAN RP IMPACT BR • Sistema de Clubes"
      })
      .setTimestamp();

  const components =
    [
      buildClubSelect(
        guild,
        clubs,
        page
      )
    ];

  if (
    totalPages >
    1
  ) {
    components.push(
      new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(
              `clubs:page:${guild.id}:${page - 1}`
            )
            .setEmoji(
              "⬅️"
            )
            .setLabel(
              "Anterior"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
            .setDisabled(
              page <=
              0
            ),

          new ButtonBuilder()
            .setCustomId(
              `clubs:page:${guild.id}:${page + 1}`
            )
            .setEmoji(
              "➡️"
            )
            .setLabel(
              "Próxima"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
            .setDisabled(
              page >=
              totalPages - 1
            )
        )
    );
  }

  return {
    content:
      null,

    embeds:
      [
        embed
      ],

    components
  };
}

/* ==========================================================
                       DETALHES DO CLUBE
========================================================== */

function buildClubPayload(
  guild,
  clubId,
  page = 0
) {
  const club =
    clubsDb.getClubById(
      guild.id,
      clubId
    );

  if (
    !club
  ) {
    return {
      content:
        "❌ Esse clube não existe mais.",

      embeds:
        [],

      components:
        [
          new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(
                  `clubs:page:${guild.id}:${page}`
                )
                .setLabel(
                  "Voltar aos clubes"
                )
                .setEmoji(
                  "⬅️"
                )
                .setStyle(
                  ButtonStyle.Secondary
                )
            )
        ]
    };
  }

  const vacancy =
    vacancyData(
      guild,
      club
    );

  const leaderText =
    club.leader_id
      ? `<@${club.leader_id}>`
      : "Não definido";

  const locationText =
    club.location ||
    "Não definida";

  const privateSpace =
    [
      club.text_channel_id
        ? `💬 <#${club.text_channel_id}>`
        : "💬 Chat não criado",

      club.voice_channel_id
        ? `🔊 <#${club.voice_channel_id}>`
        : "🔊 Call não criada"
    ].join(
      "\n"
    );

  const embed =
    new EmbedBuilder()
      .setColor(
        PRIMARY
      )
      .setTitle(
        `${club.emoji || "🏫"}・${club.name}`
      )
      .setDescription(
        [
          club.description ||
            "Nenhuma descrição definida para este clube.",
          "",
          "━━━━━━━━━━━━━━━━━━━━"
        ].join(
          "\n"
        )
      )
      .addFields(
        {
          name:
            "👑 Liderança",

          value:
            leaderText,

          inline:
            true
        },

        {
          name:
            "👥 Membros",

          value:
            `**${vacancy.members}** membro(s)`,

          inline:
            true
        },

        {
          name:
            "🎟️ Vagas",

          value:
            `**${vacancy.text}**`,

          inline:
            true
        },

        {
          name:
            "📍 Localização",

          value:
            locationText,

          inline:
            true
        },

        {
          name:
            "🎭 Cargo",

          value:
            `<@&${club.role_id}>`,

          inline:
            true
        },

        {
          name:
            "📡 Espaço do clube",

          value:
            privateSpace,

          inline:
            false
        }
      )
      .setFooter({
        text:
          "GAKURAN RP IMPACT BR • Sistema de Clubes"
      })
      .setTimestamp();

  const imageUrl =
    safeImageUrl(
      club.image_url
    );

  if (
    imageUrl
  ) {
    embed.setImage(
      imageUrl
    );
  } else if (
    club.image_url
  ) {
    embed.addFields({
      name: "🖼️ Imagem",
      value: "Imagem expirada ou indisponível. O líder pode atualizar o link pelo painel do clube.",
      inline: false
    });
  }

  return {
    content:
      null,

    embeds:
      [
        embed
      ],

    components:
      [
        new ActionRowBuilder()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(
                `clubs:page:${guild.id}:${page}`
              )
              .setLabel(
                "Voltar à Central de Clubes"
              )
              .setEmoji(
                "⬅️"
              )
              .setStyle(
                ButtonStyle.Secondary
              )
          )
      ]
  };
}

/* ==========================================================
                         SLASH COMMAND
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "clubes"
    )
    .setDescription(
      "Abre a central de clubes do servidor."
    )
    .setDMPermission(
      false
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
    return interaction.reply(
      "❌ Use este comando dentro do servidor."
    );
  }

  await interaction.guild.members
    .fetch()
    .catch(
      () =>
        null
    );

  return interaction.reply(
    buildCatalogPayload(
      interaction.guild,
      0
    )
  );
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
      "clubs:"
    )
  ) {
    return false;
  }

  if (
    !interaction.guild
  ) {
    return false;
  }

  const parts =
    customId.split(
      ":"
    );

  const action =
    parts[1];

  const guildId =
    parts[2];

  if (
    guildId !==
    interaction.guildId
  ) {
    return false;
  }

  if (
    action ===
    "page"
  ) {
    const page =
      Number(
        parts[3]
      ) ||
      0;

    await interaction.update(
      buildCatalogPayload(
        interaction.guild,
        page
      )
    );

    return true;
  }

  return false;
}

/* ==========================================================
                         SELECT MENU
========================================================== */

async function handleSelectMenu(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "clubs:select:"
    )
  ) {
    return false;
  }

  if (
    !interaction.guild
  ) {
    return false;
  }

  const parts =
    customId.split(
      ":"
    );

  const guildId =
    parts[2];

  const page =
    Number(
      parts[3]
    ) ||
    0;

  if (
    guildId !==
    interaction.guildId
  ) {
    return false;
  }

  const clubId =
    Number(
      interaction.values?.[0]
    );

  if (
    !clubId
  ) {
    return false;
  }

  await interaction.update(
    buildClubPayload(
      interaction.guild,
      clubId,
      page
    )
  );

  return true;
}

/* ==========================================================
                           EXPORT
========================================================== */

module.exports = {
  data,
  execute,
  handleButton,
  handleSelectMenu
};
