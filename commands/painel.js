const {
  SlashCommandBuilder,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  MessageFlags
} = require("discord.js");

const crypto =
  require("node:crypto");

const {
  canManage
} = require("../utils/permissions");

/* ==========================================================
                    PAINEL UNIVERSAL
========================================================== */

const DEFAULT_COLOR =
  0xC0005A;

const DRAFT_TTL_MS =
  15 * 60 * 1000;

const drafts =
  new Map();

/* ==========================================================
                         HELPERS
========================================================== */

function cleanupDrafts() {
  const now =
    Date.now();

  for (
    const [
      id,
      draft
    ]
    of drafts
  ) {
    if (
      now -
      draft.createdAt >
      DRAFT_TTL_MS
    ) {
      drafts.delete(
        id
      );
    }
  }
}

function parseColor(
  value
) {
  const raw =
    String(
      value ||
      ""
    )
      .trim()
      .replace(
        /^#/,
        ""
      );

  if (
    !raw
  ) {
    return DEFAULT_COLOR;
  }

  if (
    !/^[0-9a-fA-F]{6}$/.test(
      raw
    )
  ) {
    return null;
  }

  return parseInt(
    raw,
    16
  );
}

function isValidHttpUrl(
  value
) {
  const text =
    String(
      value ||
      ""
    ).trim();

  if (
    !text
  ) {
    return true;
  }

  try {
    const url =
      new URL(
        text
      );

    return (
      url.protocol ===
        "http:" ||
      url.protocol ===
        "https:"
    );
  } catch {
    return false;
  }
}

function clean(
  value,
  max
) {
  return String(
    value ??
    ""
  )
    .trim()
    .slice(
      0,
      max
    );
}

function makeDraftId() {
  return crypto
    .randomBytes(
      8
    )
    .toString(
      "hex"
    );
}

function buildModal(
  draftId
) {
  const modal =
    new ModalBuilder()
      .setCustomId(
        `universal-panel:${draftId}`
      )
      .setTitle(
        "Criar painel"
      );

  const content =
    new TextInputBuilder()
      .setCustomId(
        "content"
      )
      .setLabel(
        "Conteúdo do painel"
      )
      .setPlaceholder(
        "Use **negrito**, ## títulos, • listas, emojis, menções..."
      )
      .setStyle(
        TextInputStyle.Paragraph
      )
      .setRequired(
        true
      )
      .setMaxLength(
        3500
      );

  const extra =
    new TextInputBuilder()
      .setCustomId(
        "extra"
      )
      .setLabel(
        "Continuação (opcional)"
      )
      .setPlaceholder(
        "Use apenas se o painel for muito grande."
      )
      .setStyle(
        TextInputStyle.Paragraph
      )
      .setRequired(
        false
      )
      .setMaxLength(
        1500
      );

  const footer =
    new TextInputBuilder()
      .setCustomId(
        "footer"
      )
      .setLabel(
        "Rodapé (opcional)"
      )
      .setPlaceholder(
        "Ex.: GAKURAN RP IMPACT BR"
      )
      .setStyle(
        TextInputStyle.Short
      )
      .setRequired(
        false
      )
      .setMaxLength(
        500
      );

  const image =
    new TextInputBuilder()
      .setCustomId(
        "image"
      )
      .setLabel(
        "Imagem grande - URL (opcional)"
      )
      .setPlaceholder(
        "https://..."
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

  const thumbnail =
    new TextInputBuilder()
      .setCustomId(
        "thumbnail"
      )
      .setLabel(
        "Imagem pequena - URL (opcional)"
      )
      .setPlaceholder(
        "https://..."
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

  modal.addComponents(
    new ActionRowBuilder()
      .addComponents(
        content
      ),

    new ActionRowBuilder()
      .addComponents(
        extra
      ),

    new ActionRowBuilder()
      .addComponents(
        footer
      ),

    new ActionRowBuilder()
      .addComponents(
        image
      ),

    new ActionRowBuilder()
      .addComponents(
        thumbnail
      )
  );

  return modal;
}

function buildEmbeds({
  title,
  content,
  extra,
  footer,
  image,
  thumbnail,
  color
}) {
  const first =
    new EmbedBuilder()
      .setColor(
        color
      )
      .setTitle(
        title
      );

  const combined =
    [
      content,
      extra
    ]
      .filter(
        Boolean
      )
      .join(
        "\n\n"
      );

  /*
  Se couber, fica em UM embed contínuo,
  igual ao painel da imagem.
  */
  if (
    combined.length <=
    4096
  ) {
    first.setDescription(
      combined
    );

    if (
      footer
    ) {
      first.setFooter({
        text:
          footer
      });
    }

    if (
      image
    ) {
      first.setImage(
        image
      );
    }

    if (
      thumbnail
    ) {
      first.setThumbnail(
        thumbnail
      );
    }

    return [
      first
    ];
  }

  /*
  Se for muito grande, divide em dois blocos,
  mantendo a mesma cor e aparência.
  */
  first.setDescription(
    content
  );

  if (
    thumbnail
  ) {
    first.setThumbnail(
      thumbnail
    );
  }

  const second =
    new EmbedBuilder()
      .setColor(
        color
      )
      .setDescription(
        extra
      );

  if (
    footer
  ) {
    second.setFooter({
      text:
        footer
    });
  }

  if (
    image
  ) {
    second.setImage(
      image
    );
  }

  return [
    first,
    second
  ];
}

/* ==========================================================
                         COMANDO
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "painel"
    )
    .setDescription(
      "Cria um painel personalizado em qualquer canal."
    )
    .setDMPermission(
      false
    )

    .addStringOption(
      option =>
        option
          .setName(
            "titulo"
          )
          .setDescription(
            "Título que aparecerá no topo do painel."
          )
          .setRequired(
            true
          )
          .setMaxLength(
            256
          )
    )

    .addChannelOption(
      option =>
        option
          .setName(
            "canal"
          )
          .setDescription(
            "Canal onde o painel será publicado."
          )
          .setRequired(
            true
          )
          .addChannelTypes(
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement
          )
    )

    .addStringOption(
      option =>
        option
          .setName(
            "cor"
          )
          .setDescription(
            "Cor HEX do painel. Ex.: #C0005A"
          )
          .setRequired(
            false
          )
          .setMaxLength(
            7
          )
    );

/* ==========================================================
                           EXECUTE
========================================================== */

async function execute(
  interaction
) {
  if (
    !canManage(
      interaction.member
    )
  ) {
    return interaction.reply({
      content:
        "❌ Apenas a Staff pode criar painéis.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  cleanupDrafts();

  const title =
    clean(
      interaction.options.getString(
        "titulo",
        true
      ),
      256
    );

  const channel =
    interaction.options.getChannel(
      "canal",
      true
    );

  const colorInput =
    interaction.options.getString(
      "cor"
    );

  const color =
    parseColor(
      colorInput
    );

  if (
    color ===
    null
  ) {
    return interaction.reply({
      content:
        "❌ Cor inválida. Use HEX com 6 caracteres, por exemplo `#C0005A`.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  if (
    !channel?.isTextBased?.()
  ) {
    return interaction.reply({
      content:
        "❌ Escolha um canal de texto válido.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  const draftId =
    makeDraftId();

  drafts.set(
    draftId,
    {
      guildId:
        interaction.guildId,

      userId:
        interaction.user.id,

      channelId:
        channel.id,

      title,

      color,

      createdAt:
        Date.now()
    }
  );

  return interaction.showModal(
    buildModal(
      draftId
    )
  );
}

/* ==========================================================
                           MODAL
========================================================== */

async function handleModal(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "universal-panel:"
    )
  ) {
    return false;
  }

  cleanupDrafts();

  const draftId =
    customId.split(
      ":"
    )[1];

  const draft =
    drafts.get(
      draftId
    );

  if (
    !draft
  ) {
    await interaction.reply({
      content:
        "❌ Esse formulário expirou. Abra `/staff → Criador de painéis` novamente.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    draft.guildId !==
      interaction.guildId ||
    draft.userId !==
      interaction.user.id
  ) {
    await interaction.reply({
      content:
        "❌ Esse painel não pertence a você.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    !canManage(
      interaction.member
    )
  ) {
    drafts.delete(
      draftId
    );

    await interaction.reply({
      content:
        "❌ Você não possui mais permissão para publicar painéis.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const content =
    clean(
      interaction.fields
        .getTextInputValue(
          "content"
        ),
      3500
    );

  const extra =
    clean(
      interaction.fields
        .getTextInputValue(
          "extra"
        ),
      1500
    );

  const footer =
    clean(
      interaction.fields
        .getTextInputValue(
          "footer"
        ),
      500
    );

  const image =
    clean(
      interaction.fields
        .getTextInputValue(
          "image"
        ),
      1000
    );

  const thumbnail =
    clean(
      interaction.fields
        .getTextInputValue(
          "thumbnail"
        ),
      1000
    );

  if (
    !content
  ) {
    await interaction.reply({
      content:
        "❌ O conteúdo do painel não pode ficar vazio.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    !isValidHttpUrl(
      image
    ) ||
    !isValidHttpUrl(
      thumbnail
    )
  ) {
    await interaction.reply({
      content:
        "❌ A imagem ou thumbnail possui uma URL inválida. Use um link começando com `http://` ou `https://`.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const channel =
    interaction.guild.channels.cache.get(
      draft.channelId
    ) ||
    await interaction.guild.channels
      .fetch(
        draft.channelId
      )
      .catch(
        () =>
          null
      );

  if (
    !channel ||
    !channel.isTextBased()
  ) {
    drafts.delete(
      draftId
    );

    await interaction.reply({
      content:
        "❌ O canal escolhido não existe mais ou não aceita mensagens.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  await interaction.deferReply({
    flags:
      MessageFlags.Ephemeral
  });

  try {
    const embeds =
      buildEmbeds({
        title:
          draft.title,

        content,

        extra,

        footer,

        image,

        thumbnail,

        color:
          draft.color
      });

    const message =
      await channel.send({
        embeds
      });

    drafts.delete(
      draftId
    );

    return interaction.editReply({
      content: [
        "✅ **PAINEL PUBLICADO**",
        "",
        `📢 **Canal:** ${channel}`,
        `📝 **Título:** ${draft.title}`,
        `🎨 **Cor:** \`#${draft.color.toString(16).padStart(6, "0").toUpperCase()}\``,
        "",
        `🔗 **Mensagem:** ${message.url}`
      ].join(
        "\n"
      )
    });

  } catch (
    error
  ) {
    console.error(
      "❌ Erro ao publicar /painel:",
      error
    );

    return interaction.editReply({
      content: [
        "❌ Não consegui publicar o painel.",
        "",
        `\`${String(
          error?.message ||
          error
        ).slice(
          0,
          1200
        )}\``,
        "",
        "Confira se o bot possui permissão para **Ver Canal**, **Enviar Mensagens** e **Inserir Links** no canal escolhido."
      ].join(
        "\n"
      )
    });
  }
}

module.exports = {
  data,
  execute,
  handleModal
};
