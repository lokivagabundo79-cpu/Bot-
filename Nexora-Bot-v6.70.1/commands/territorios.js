const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const territories =
  require(
    "../systems/territories/catalog"
  );

const pointsDb =
  require("../database");

const { getChannelId, getRoleId } = require("../utils/guild-customization");
const { canManageWorld } = require("../utils/world-permissions");

/* ==========================================================
                        CONFIGURAÇÃO
========================================================== */

const COLOR =
  0xD946EF;

const PAGE_SIZE =
  5;

/*
Opcional.

Se você colocar TERRITORY_TICKET_CATEGORY_ID no .env,
todos os tickets de compra irão para essa categoria.

Se não colocar, o bot tenta localizar automaticamente
a categoria onde fica o canal "ticket".
*/
const TICKET_CATEGORY_ID =
  String(
    process.env
      .TERRITORY_TICKET_CATEGORY_ID ||
    ""
  ).trim();

/*
Cargo adicional que pode visualizar e atender
os tickets de compra de território.
*/
const TERRITORY_TICKET_VIEW_ROLE_ID = null;

/* ==========================================================
                          HELPERS
========================================================== */

function formatPrice(
  value
) {
  const price =
    Math.max(
      0,
      Number(
        value
      ) || 0
    );

  if (
    price <= 0
  ) {
    return "Não definido";
  }

  return `${price.toLocaleString(
    "pt-BR"
  )} ¥`;
}

function formatPointsPrice(
  value
) {
  const price =
    Math.max(
      0,
      Number(
        value
      ) || 0
    );

  if (
    price <= 0
  ) {
    return "Não definido";
  }

  return `${price.toLocaleString(
    "pt-BR"
  )} pontos`;
}

function controlText(
  territory
) {
  if (
    territory.gang_name
  ) {
    return `🏴 ${territory.gang_name}${
      territory.gang_tag
        ? ` [${territory.gang_tag}]`
        : ""
    }`;
  }

  if (territory.owner_user_id) {
    return `👤 <@${territory.owner_user_id}>`;
  }

  return "🟢 Livre";
}

function shortText(
  value,
  max = 140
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
    return "Sem descrição.";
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
      ) || 0
    )
  );
}

function slugify(
  value
) {
  return String(
    value ||
    "territorio"
  )
    .normalize(
      "NFD"
    )
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .toLowerCase()
    .replace(
      /[^a-z0-9]+/g,
      "-"
    )
    .replace(
      /^-+|-+$/g,
      ""
    )
    .slice(
      0,
      45
    ) ||
    "territorio";
}

function getPointsBalance(
  guildId,
  userId
) {
  try {
    const user =
      pointsDb.getUser(
        guildId,
        userId
      );

    return Math.max(
      0,
      Number(
        user?.points
      ) || 0
    );
  } catch {
    return 0;
  }
}

async function resolveTicketParentId(
  guild
) {
  const configuredCategoryId =
    getChannelId(
      guild.id,
      "ticket_category",
      TICKET_CATEGORY_ID || null
    );

  if (
    configuredCategoryId
  ) {
    const configured =
      guild.channels.cache.get(
        configuredCategoryId
      ) ||
      await guild.channels
        .fetch(
          configuredCategoryId
        )
        .catch(
          () =>
            null
        );

    if (
      configured?.type ===
      ChannelType.GuildCategory
    ) {
      return configured.id;
    }
  }

  await guild.channels
    .fetch()
    .catch(
      () =>
        null
    );

  /*
  Primeiro tenta usar a mesma categoria do canal
  de atendimento/ticket que já existe no servidor.
  */
  const panel =
    guild.channels.cache.find(
      channel =>
        channel.type ===
          ChannelType.GuildText &&
        [
          "ticket",
          "tickets",
          "atendimento",
          "suporte"
        ].includes(
          String(
            channel.name ||
            ""
          ).toLowerCase()
        ) &&
        channel.parentId
    );

  if (
    panel?.parentId
  ) {
    return panel.parentId;
  }

  /*
  Se não encontrar o painel, procura uma categoria
  com nome relacionado a tickets.
  */
  const category =
    guild.channels.cache.find(
      channel =>
        channel.type ===
          ChannelType.GuildCategory &&
        /ticket|atendimento|suporte/i.test(
          channel.name ||
          ""
        )
    );

  return (
    category?.id ||
    null
  );
}

function ticketPermissionOverwrites(
  guild,
  buyerId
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
          buyerId,

        allow:
          [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks
          ]
      }
    ];

  const staffRoleId =
    getRoleId(
      guild.id,
      "staff",
      process.env.STAFF_ROLE_ID || null
    );

  const staffRole =
    staffRoleId
      ? guild.roles.cache.get(
          staffRoleId
        )
      : null;

  if (
    staffRole
  ) {
    overwrites.push({
      id:
        staffRole.id,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageMessages,
          PermissionFlagsBits.ManageChannels
        ]
    });
  }

  const ticketViewRole =
    guild.roles.cache.get(
      getRoleId(
        guild.id,
        "territory_ticket_view",
        TERRITORY_TICKET_VIEW_ROLE_ID
      )
    );

  if (
    ticketViewRole
  ) {
    overwrites.push({
      id:
        ticketViewRole.id,

      allow:
        [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks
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

/* ==========================================================
                         TELA PRINCIPAL
========================================================== */

function buildCatalogPayload(
  guildId,
  requestedPage = 0
) {
  const all =
    territories.listTerritories(
      guildId
    );

  if (
    !all.length
  ) {
    return {
      content:
        "🗺️ Ainda não existem territórios cadastrados.",

      embeds:
        [],

      components:
        []
    };
  }

  const totalPages =
    Math.max(
      1,
      Math.ceil(
        all.length /
        PAGE_SIZE
      )
    );

  const page =
    clampPage(
      requestedPage,
      totalPages
    );

  const start =
    page *
    PAGE_SIZE;

  const visible =
    all.slice(
      start,
      start +
      PAGE_SIZE
    );

  const header =
    new EmbedBuilder()
      .setColor(
        COLOR
      )
      .setTitle(
        "🗺️・TERRITÓRIOS • KUROGANE"
      )
      .setFooter({
        text:
          `${all.length} território(s) • Página ${page + 1}/${totalPages} • Clique em um botão para ver os detalhes`
      });

  const cards =
    visible.map(
      (
        territory,
        index
      ) => {
        const number =
          start +
          index +
          1;

        const embed =
          new EmbedBuilder()
            .setColor(
              territory.gang_color ||
              COLOR
            )
            .setTitle(
              `${number}. ${territory.name}`
            );

        /*
        Catálogo compacto:
        mostra somente o nome e a foto.
        Preço, pontos, situação, descrição e compra
        continuam aparecendo quando o território é aberto.
        */
        if (
          territory.image_url
        ) {
          embed.setThumbnail(
            territory.image_url
          );
        }

        return embed;
      }
    );

  const territoryButtons =
    new ActionRowBuilder();

  for (
    const territory
    of visible
  ) {
    territoryButtons.addComponents(
      new ButtonBuilder()
        .setCustomId(
          `territories:view:${guildId}:${territory.id}:${page}`
        )
        .setLabel(
          territory.name.slice(
            0,
            80
          )
        )
        .setEmoji(
          "🗺️"
        )
        .setStyle(
          ButtonStyle.Secondary
        )
    );
  }

  const components =
    [
      territoryButtons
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
              `territories:page:${guildId}:${page - 1}`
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
              page <= 0
            ),

          new ButtonBuilder()
            .setCustomId(
              `territories:page:${guildId}:${page + 1}`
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
        header,
        ...cards
      ],

    components
  };
}

/* ==========================================================
                       DETALHES DO TERRITÓRIO
========================================================== */

function buildTerritoryPayload(
  guildId,
  territoryId,
  page
) {
  const territory =
    territories.getTerritoryById(
      guildId,
      territoryId
    );

  if (
    !territory
  ) {
    return {
      content:
        "❌ Esse território não existe mais.",

      embeds:
        [],

      components:
        [
          new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(
                  `territories:page:${guildId}:${page}`
                )
                .setLabel(
                  "Voltar aos territórios"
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

  const controlled =
    Boolean(
      territory.gang_id ||
      territory.gang_name ||
      territory.owner_user_id
    );

  const embed =
    new EmbedBuilder()
      .setColor(
        territory.gang_color ||
        COLOR
      )
      .setTitle(
        `🗺️・${territory.name}`
      )
      .setDescription(
        territory.description ||
        "Nenhuma descrição definida."
      )
      .addFields(
        {
          name:
            "💴 Preço em ¥",

          value:
            `**${formatPrice(
              territory.price
            )}**`,

          inline:
            true
        },

        {
          name:
            "🏆 Preço em Pontos",

          value:
            `**${formatPointsPrice(
              territory.points_price
            )}**`,

          inline:
            true
        },

        {
          name:
            "📌 Situação",

          value:
            controlled
              ? "🔴 Possui responsável"
              : "🟢 Livre",

          inline:
            true
        },

        {
          name:
            "🆔 Território",

          value:
            `#${territory.id}`,

          inline:
            true
        },

        {
          name:
            "🏴 Controle",

          value:
            controlText(territory),

          inline:
            false
        },

        {
          name:
            "👑 Responsável",

          value:
            territory.owner_user_id
              ? `<@${territory.owner_user_id}>`
              : territory.gang_leader_id
                ? `<@${territory.gang_leader_id}>`
                : "—",

          inline:
            true
        },

        {
          name:
            "💰 Renda Semanal",

          value:
            territory.weekly_income > 0
              ? `**${Number(territory.weekly_income).toLocaleString("pt-BR")} ¥**`
              : "Não definida",

          inline:
            true
        },

        {
          name:
            "📈 Demanda",

          value:
            territory.demand || "Não definida",

          inline:
            true
        },

        {
          name:
            "📋 Task do Território",

          value:
            territory.task || "Nenhuma task definida.",

          inline:
            false
        }
      )
      .setFooter({
        text:
          controlled
            ? "Território já possui proprietário ou controle."
            : "Escolha uma forma de compra abaixo."
      })
      .setTimestamp();

  if (
    territory.image_url
  ) {
    embed.setImage(
      territory.image_url
    );
  }

  const row =
    new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `territories:page:${guildId}:${page}`
          )
          .setLabel(
            "Voltar aos territórios"
          )
          .setEmoji(
            "⬅️"
          )
          .setStyle(
            ButtonStyle.Secondary
          )
      );

  if (
    !controlled &&
    Number(
      territory.price
    ) >
      0
  ) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(
          `territories:buy:${guildId}:${territory.id}:${page}:yen`
        )
        .setLabel(
          "Comprar por ¥"
        )
        .setEmoji(
          "💴"
        )
        .setStyle(
          ButtonStyle.Success
        )
    );
  }

  if (
    !controlled &&
    Number(
      territory.points_price
    ) >
      0
  ) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(
          `territories:buy:${guildId}:${territory.id}:${page}:points`
        )
        .setLabel(
          "Comprar por Pontos"
        )
        .setEmoji(
          "🏆"
        )
        .setStyle(
          ButtonStyle.Primary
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

    components:
      [
        row
      ]
  };
}

/* ==========================================================
                       ABRIR TICKET DE COMPRA
========================================================== */

async function openPurchaseTicket(
  interaction,
  territory,
  paymentMethod
) {
  const guild =
    interaction.guild;

  const buyer =
    interaction.user;

  const currentTerritory =
    territories.getTerritoryById(
      guild.id,
      territory.id
    );

  if (
    !currentTerritory
  ) {
    return interaction.reply({
      content:
        "❌ Esse território não existe mais.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  if (
    currentTerritory.gang_id ||
    currentTerritory.gang_name ||
    currentTerritory.owner_user_id
  ) {
    return interaction.reply({
      content:
        "❌ Esse território já está dominado e não está disponível para compra.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  const price =
    paymentMethod ===
      "points"
      ? Number(
          currentTerritory.points_price
        ) || 0
      : Number(
          currentTerritory.price
        ) || 0;

  if (
    price <= 0
  ) {
    return interaction.reply({
      content:
        "❌ Essa forma de pagamento não está disponível para este território.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  let pointsBalance =
    null;

  if (
    paymentMethod ===
    "points"
  ) {
    pointsBalance =
      getPointsBalance(
        guild.id,
        buyer.id
      );

    if (
      pointsBalance <
      price
    ) {
      return interaction.reply({
        content: [
          "❌ **Você não possui pontos suficientes.**",
          "",
          `🏆 Necessário: **${price.toLocaleString("pt-BR")} pontos**`,
          `💳 Você possui: **${pointsBalance.toLocaleString("pt-BR")} pontos**`,
          `📉 Faltam: **${(price - pointsBalance).toLocaleString("pt-BR")} pontos**`
        ].join(
          "\n"
        ),

        flags:
          MessageFlags.Ephemeral
      });
    }
  }

  const existing =
    territories.getOpenPurchaseTicket(
      guild.id,
      currentTerritory.id,
      buyer.id
    );

  if (
    existing?.channel_id
  ) {
    const channel =
      guild.channels.cache.get(
        existing.channel_id
      ) ||
      await guild.channels
        .fetch(
          existing.channel_id
        )
        .catch(
          () =>
            null
        );

    if (
      channel
    ) {
      return interaction.reply({
        content:
          `⚠️ Você já possui um ticket aberto para este território: ${channel}`,

        flags:
          MessageFlags.Ephemeral
      });
    }

    territories.closePurchaseTicket(
      existing.id
    );
  }

  await interaction.deferReply({
    flags:
      MessageFlags.Ephemeral
  });

  try {
    const parentId =
      await resolveTicketParentId(
        guild
      );

    const channel =
      await guild.channels.create({
        name:
          `compra-${slugify(
            currentTerritory.name
          )}-${slugify(
            buyer.username
          )}`
            .slice(
              0,
              100
            ),

        type:
          ChannelType.GuildText,

        parent:
          parentId ||
          undefined,

        topic:
          `Compra do território ${currentTerritory.name} • Comprador ${buyer.id} • Pagamento ${paymentMethod}`,

        permissionOverwrites:
          ticketPermissionOverwrites(
            guild,
            buyer.id
          ),

        reason:
          `Ticket de compra do território ${currentTerritory.name} aberto por ${buyer.tag}`
      });

    const ticket =
      territories.createPurchaseTicket({
        guildId:
          guild.id,

        territoryId:
          currentTerritory.id,

        buyerId:
          buyer.id,

        paymentMethod,

        quotedPrice:
          price,

        channelId:
          channel.id
      });

    const staffRoleId =
      getRoleId(
        interaction.guildId,
        "staff",
        process.env.STAFF_ROLE_ID || null
      );

    const paymentText =
      paymentMethod ===
        "points"
        ? `🏆 **${price.toLocaleString("pt-BR")} pontos**`
        : `💴 **${price.toLocaleString("pt-BR")} ¥**`;

    const ticketEmbed =
      new EmbedBuilder()
        .setColor(
          COLOR
        )
        .setTitle(
          "🛒・COMPRA DE TERRITÓRIO"
        )
        .setDescription(
          [
            `${buyer} quer comprar **${currentTerritory.name}**.`,
            "",
            "A Staff deve verificar a compra e usar o botão abaixo para entregar o território ao comprador."
          ].join(
            "\n"
          )
        )
        .addFields(
          {
            name:
              "🗺️ Território",

            value:
              `**${currentTerritory.name}** • #${currentTerritory.id}`,

            inline:
              true
          },

          {
            name:
              "👤 Comprador",

            value:
              `${buyer}`,

            inline:
              true
          },

          {
            name:
              "💳 Forma de pagamento",

            value:
              paymentText,

            inline:
              true
          },

          {
            name:
              "🏆 Saldo de pontos",

            value:
              paymentMethod ===
                "points"
                ? `**${pointsBalance.toLocaleString("pt-BR")} pontos**`
                : "Não se aplica",

            inline:
              true
          },

          {
            name:
              "📌 Status",

            value:
              "🟡 Aguardando atendimento da Staff",

            inline:
              true
          },

          {
            name:
              "🆔 Ticket",

            value:
              `#${ticket.id}`,

            inline:
              true
          }
        )
        .setFooter({
          text:
            paymentMethod ===
              "points"
              ? "Nenhum ponto foi descontado ao abrir o ticket."
              : "O pagamento em ¥ será confirmado pela Staff."
        })
        .setTimestamp();

    if (
      currentTerritory.image_url
    ) {
      ticketEmbed.setImage(
        currentTerritory.image_url
      );
    }

    const content =
      [
        `${buyer}`,
        staffRoleId
          ? `<@&${staffRoleId}>`
          : null
      ]
        .filter(
          Boolean
        )
        .join(
          " "
        );

    await channel.send({
      content:
        content ||
        undefined,

      embeds:
        [
          ticketEmbed
        ],

      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`territories:approve:${guild.id}:${ticket.id}`)
            .setLabel("Aprovar e entregar")
            .setEmoji("✅")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`territories:cancel:${guild.id}:${ticket.id}`)
            .setLabel("Cancelar compra")
            .setEmoji("❌")
            .setStyle(ButtonStyle.Danger)
        )
      ],

      allowedMentions:
        {
          users:
            [
              buyer.id
            ],

          roles:
            staffRoleId
              ? [
                  staffRoleId
                ]
              : []
        }
    });

    return interaction.editReply({
      content: [
        "✅ **TICKET DE COMPRA ABERTO**",
        "",
        `🗺️ Território: **${currentTerritory.name}**`,
        `💳 Pagamento: ${paymentText}`,
        `🎫 Ticket: ${channel}`,
        "",
        paymentMethod ===
          "points"
          ? "🏆 Seus pontos **ainda não foram descontados**. A Staff fará a confirmação no atendimento."
          : "💴 A Staff fará a confirmação do pagamento no atendimento."
      ].join(
        "\n"
      )
    });
  } catch (
    error
  ) {
    console.error(
      "❌ Erro ao abrir ticket de compra de território:",
      error
    );

    return interaction.editReply({
      content: [
        "❌ Não consegui abrir o ticket de compra.",
        "",
        "Confira se o bot possui **Gerenciar Canais** e está acima dos cargos necessários.",
        "",
        `Erro: \`${String(
          error?.message ||
          error
        ).slice(
          0,
          700
        )}\``
      ].join(
        "\n"
      )
    });
  }
}

/* ==========================================================
                         SLASH COMMAND
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "territorios"
    )
    .setDescription(
      "Abre o catálogo interativo de territórios."
    );

/* ==========================================================
                           EXECUTE
========================================================== */

async function execute(
  interaction
) {
  if (
    !interaction.guildId
  ) {
    return interaction.reply({
      content:
        "❌ Use este comando dentro do servidor.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  return interaction.reply(
    buildCatalogPayload(
      interaction.guildId,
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
      "territories:"
    )
  ) {
    return false;
  }

  if (
    !interaction.guildId
  ) {
    await interaction.reply({
      content:
        "❌ Esse painel só funciona dentro do servidor.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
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
    await interaction.reply({
      content:
        "❌ Esse painel pertence a outro servidor.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "page"
  ) {
    const page =
      Number(
        parts[3]
      ) || 0;

    await interaction.update(
      buildCatalogPayload(
        guildId,
        page
      )
    );

    return true;
  }

  if (
    action ===
    "view"
  ) {
    const territoryId =
      Number(
        parts[3]
      );

    const page =
      Number(
        parts[4]
      ) || 0;

    await interaction.update(
      buildTerritoryPayload(
        guildId,
        territoryId,
        page
      )
    );

    return true;
  }

  if (
    action ===
    "approve"
  ) {
    if (!canManageWorld(interaction.member)) {
      await interaction.reply({ content: "❌ Apenas a Staff pode aprovar compras de território.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const ticketId = Number(parts[3]);
    const ticket = territories.getPurchaseTicketById(ticketId);
    if (!ticket || ticket.guild_id !== guildId || ticket.status !== "open") {
      await interaction.reply({ content: "❌ Esse ticket já foi resolvido ou não existe.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const territory = territories.getTerritoryById(guildId, ticket.territory_id);
    if (!territory) {
      await interaction.reply({ content: "❌ O território não existe mais.", flags: MessageFlags.Ephemeral });
      return true;
    }

    if (territory.owner_user_id || territory.gang_id || territory.gang_name) {
      await interaction.reply({ content: "❌ Esse território já possui proprietário ou controle de gangue.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const quotedPrice = Math.max(0, Number(ticket.quoted_price) || 0);
    if (ticket.payment_method === "points") {
      const balance = getPointsBalance(guildId, ticket.buyer_id);
      const required = quotedPrice || Math.max(0, Number(territory.points_price) || 0);
      if (balance < required) {
        await interaction.reply({
          content: `❌ O comprador não possui mais pontos suficientes. Necessário: **${required.toLocaleString("pt-BR")}** • Saldo: **${balance.toLocaleString("pt-BR")}**.`,
          flags: MessageFlags.Ephemeral
        });
        return true;
      }
      if (required > 0) {
        pointsDb.changePoints(
          guildId,
          ticket.buyer_id,
          "student",
          -required,
          `Compra do território ${territory.name}`,
          interaction.user.id
        );
      }
    }

    territories.setOwner(guildId, territory.id, ticket.buyer_id);
    territories.setPurchaseTicketStatus(ticket.id, "approved", interaction.user.id);

    const paymentText = ticket.payment_method === "points"
      ? `🏆 ${(quotedPrice || territory.points_price || 0).toLocaleString("pt-BR")} pontos`
      : `💴 ${(quotedPrice || territory.price || 0).toLocaleString("pt-BR")} ¥`;

    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(0x57F287)
          .setTitle("✅・COMPRA APROVADA")
          .setDescription(`**${territory.name}** foi entregue a <@${ticket.buyer_id}>.`)
          .addFields(
            { name: "👤 Proprietário", value: `<@${ticket.buyer_id}>`, inline: true },
            { name: "💳 Pagamento", value: paymentText, inline: true },
            { name: "🛠️ Aprovado por", value: `${interaction.user}`, inline: true }
          )
          .setFooter({ text: "O proprietário já pode usar /territorio painel." })
          .setTimestamp()
      ],
      components: []
    });
    return true;
  }

  if (
    action ===
    "cancel"
  ) {
    if (!canManageWorld(interaction.member)) {
      await interaction.reply({ content: "❌ Apenas a Staff pode cancelar compras de território.", flags: MessageFlags.Ephemeral });
      return true;
    }

    const ticketId = Number(parts[3]);
    const ticket = territories.getPurchaseTicketById(ticketId);
    if (!ticket || ticket.guild_id !== guildId || ticket.status !== "open") {
      await interaction.reply({ content: "❌ Esse ticket já foi resolvido ou não existe.", flags: MessageFlags.Ephemeral });
      return true;
    }

    territories.setPurchaseTicketStatus(ticket.id, "cancelled", interaction.user.id);
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(0xED4245)
          .setTitle("❌・COMPRA CANCELADA")
          .setDescription(`A compra do território foi cancelada por ${interaction.user}.`)
          .setTimestamp()
      ],
      components: []
    });
    return true;
  }

  if (
    action ===
    "buy"
  ) {
    const territoryId =
      Number(
        parts[3]
      );

    const paymentMethod =
      parts[5];

    if (
      ![
        "yen",
        "points"
      ].includes(
        paymentMethod
      )
    ) {
      await interaction.reply({
        content:
          "❌ Forma de pagamento inválida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const territory =
      territories.getTerritoryById(
        guildId,
        territoryId
      );

    if (
      !territory
    ) {
      await interaction.reply({
        content:
          "❌ Território não encontrado.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await openPurchaseTicket(
      interaction,
      territory,
      paymentMethod
    );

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
  handleButton
};
