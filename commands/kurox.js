const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ThreadAutoArchiveDuration,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SectionBuilder,
  ThumbnailBuilder
} = require("discord.js");

const db = require("../systems/kurox/database");
const service = require("../systems/kurox/service");

const KUROX_COLOR = 0xF4A7B9;
const PAGE_SIZE = 10;

const MAX_IMAGE_BYTES =
  25 * 1024 * 1024;

function eph(content, extra = {}) {
  return {
    content,
    flags: MessageFlags.Ephemeral,
    ...extra
  };
}

function replyCountForPost(guildId, post) {
  if (post.reply_to_post_id) {
    return db.countReplies(guildId, post.id);
  }
  return db.countThreadReplies(guildId, post.id);
}

function postCounts(guildId, post) {
  return {
    likes: db.countDisplayedLikes(guildId, post.id),
    dislikes: db.countDislikes(guildId, post.id),
    replies: replyCountForPost(guildId, post),
    reposts: db.countReposts(guildId, post.id)
  };
}


function isVerifiedProfile(
  profile
) {
  return Boolean(
    Number(
      profile?.verified
    )
  );
}


function profileUsername(
  profile
) {
  return (
    profile?.username ||
    "usuario"
  );
}


function profileDisplayName(
  profile
) {
  return (
    profile?.display_name ||
    profile?.username ||
    "Usuário"
  );
}


function profileInline(
  profile
) {
  return (
    `${profileDisplayName(profile)}` +
    `${isVerifiedProfile(profile) ? " ☑️" : ""}`
  );
}

function buildPostEmbed(guildId, post, imageOverride = null) {
  const profile = db.getProfile(guildId, post.user_id);
  const counts = postCounts(guildId, post);
  const lines = [];

  if (post.repost_of) {
    const original = db.getPost(guildId, post.repost_of);
    const originalProfile = original
      ? db.getProfile(guildId, original.user_id)
      : null;

    lines.push(`🔁 **${profile ? `@${profile.username}` : "Alguém"} repostou**`);

    if (original) {
      lines.push(
        `**${service.profileDisplay(originalProfile)}**\n` +
        `${service.renderKuroxMentions(guildId, original.content || "Publicação sem texto.").content}`
      );
    } else {
      lines.push("*A publicação original foi removida.*");
    }
  } else if (post.quote_of) {
    const original = db.getPost(guildId, post.quote_of);
    const originalProfile = original
      ? db.getProfile(guildId, original.user_id)
      : null;

    if (post.content) lines.push(service.renderKuroxMentions(guildId, post.content).content);
    lines.push("━━━━━━━━━━━━━━━━━━━━");

    if (original) {
      lines.push(
        `> **${service.profileDisplay(originalProfile)}**\n` +
        `> ${service.renderKuroxMentions(guildId, original.content || "Publicação sem texto.").content}`
      );
    } else {
      lines.push("> *A publicação citada foi removida.*");
    }
  } else {
    if (post.reply_to_post_id) {
      const parent = db.getPost(guildId, post.reply_to_post_id);
      const parentProfile = parent
        ? db.getProfile(guildId, parent.user_id)
        : null;
      lines.push(`↩️ **Respondendo a ${parentProfile ? `@${parentProfile.username}` : "uma publicação"}**`);
    }

    lines.push(service.renderKuroxMentions(guildId, post.content || "").content);
  }

  const embed = new EmbedBuilder()
    .setColor(KUROX_COLOR)
    .setAuthor({
      name: `𝕏 kuroX • ${service.profileDisplay(profile)}`,
      iconURL: profile?.avatar_url || undefined
    })
    .setDescription(lines.filter(Boolean).join("\n\n") || "-")
    .setFooter({
      text:
        `💗 ${counts.likes}  •  👎 ${counts.dislikes}  •  ` +
        `💬 ${counts.replies}  •  🔁 ${counts.reposts}  •  ` +
        `Post #${post.id}`
    })
    .setTimestamp(post.created_at);

  let imageUrl =
    imageOverride ||
    post.image_url;

  if (post.repost_of && !imageUrl) {
    imageUrl = db.getPost(guildId, post.repost_of)?.image_url || null;
  }
  if (post.quote_of && !imageUrl) {
    imageUrl = db.getPost(guildId, post.quote_of)?.image_url || null;
  }

  if (imageUrl) embed.setImage(imageUrl);
  return embed;
}


/* ==========================================================
                  CARD DO POST • COMPONENTS V2
========================================================== */

function buildPostContainer(
  guildId,
  post,
  imageRef = null
) {
  const profile =
    db.getProfile(
      guildId,
      post.user_id
    );

  const counts =
    postCounts(
      guildId,
      post
    );

  const username =
    profileUsername(
      profile
    );

  const displayName =
    profileDisplayName(
      profile
    );

  const verified =
    isVerifiedProfile(
      profile
    );

  const avatar =
    profile?.avatar_url ||
    null;

  const createdAt =
    Number(
      post.created_at ||
      Date.now()
    );

  const unix =
    Math.floor(
      createdAt /
      1000
    );

  const container =
    new ContainerBuilder()
      .setAccentColor(
        KUROX_COLOR
      );

  /*
  ========================================================
  CABEÇALHO / AUTOR
  ========================================================
  */

  const headerText =
    new TextDisplayBuilder()
      .setContent(
        `### 𝕏 kuroX • ${verified ? "☑️ " : ""}@${username}\n` +
        `## ${displayName}${verified ? " ☑️" : ""}\n` +
        `-# ${verified ? "☑️ Conta verificada • " : ""}@${username}`
      );

  if (
    avatar
  ) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          headerText
        )
        .setThumbnailAccessory(
          new ThumbnailBuilder()
            .setURL(
              avatar
            )
            .setDescription(
              `Foto de @${username}`
            )
        )
    );

  } else {
    container.addTextDisplayComponents(
      headerText
    );
  }

  /*
  ========================================================
  TEXTO / REPOST / CITAÇÃO / COMENTÁRIO
  ========================================================
  */

  const lines =
    [];

  if (
    post.repost_of
  ) {
    const original =
      db.getPost(
        guildId,
        post.repost_of
      );

    const originalProfile =
      original
        ? db.getProfile(
            guildId,
            original.user_id
          )
        : null;

    lines.push(
      `🔁 **@${username} republicou**`
    );

    if (
      original
    ) {
      lines.push(
        `> **${profileInline(originalProfile)}** ` +
        `@${profileUsername(originalProfile)}\n` +
        `> ${service.renderKuroxMentions(
          guildId,
          original.content ||
            "Publicação sem texto."
        ).content}`
      );

    } else {
      lines.push(
        "*A publicação original foi removida.*"
      );
    }

  } else if (
    post.quote_of
  ) {
    const original =
      db.getPost(
        guildId,
        post.quote_of
      );

    const originalProfile =
      original
        ? db.getProfile(
            guildId,
            original.user_id
          )
        : null;

    if (
      post.content
    ) {
      lines.push(
        service.renderKuroxMentions(
          guildId,
          post.content
        ).content
      );
    }

    if (
      original
    ) {
      lines.push(
        `> **${profileInline(originalProfile)}** ` +
        `@${profileUsername(originalProfile)}\n` +
        `> ${service.renderKuroxMentions(
          guildId,
          original.content ||
            "Publicação sem texto."
        ).content}`
      );

    } else {
      lines.push(
        "> *A publicação citada foi removida.*"
      );
    }

  } else {
    if (
      post.reply_to_post_id
    ) {
      const parent =
        db.getPost(
          guildId,
          post.reply_to_post_id
        );

      const parentProfile =
        parent
          ? db.getProfile(
              guildId,
              parent.user_id
            )
          : null;

      lines.push(
        `↩️ **Respondendo a ${
          parentProfile
            ? `@${profileUsername(parentProfile)}`
            : "uma publicação"
        }**`
      );
    }

    if (
      post.content
    ) {
      lines.push(
        service.renderKuroxMentions(
          guildId,
          post.content
        ).content
      );
    }
  }

  if (
    !lines.length
  ) {
    lines.push(
      "-# Publicação no kuroX"
    );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        lines.join(
          "\n\n"
        )
      )
  );

  /*
  ========================================================
  IMAGEM
  ========================================================
  */

  if (
    imageRef
  ) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder()
        .addItems(
          new MediaGalleryItemBuilder()
            .setURL(
              imageRef
            )
            .setDescription(
              `Imagem de @${username}`
            )
        )
    );
  }

  /*
  ========================================================
  CONTADORES
  ========================================================
  */

  container.addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        `-# 💗 ${counts.likes}  •  ` +
        `👎 ${counts.dislikes}  •  ` +
        `💬 ${counts.replies}  •  ` +
        `🔁 ${counts.reposts}  •  ` +
        `Post #${post.id}  •  <t:${unix}:R>`
      )
  );

  /*
  ========================================================
  BOTÕES
  ========================================================
  */

  container.addActionRowComponents(
    ...buildPostRows(
      guildId,
      post
    )
  );

  return container;
}

function isComponentsV2Message(
  message
) {
  return Boolean(
    message
      ?.flags
      ?.has
      ?.
      (
        MessageFlags.IsComponentsV2
      )
  );
}


function retainedAttachments(
  message
) {
  if (
    !message
      ?.attachments
      ?.size
  ) {
    return [];
  }

  return [
    ...message.attachments.values()
  ];
}


function buildPostRows(
  guildId,
  post
) {
  const likes =
    db.countDisplayedLikes(
      guildId,
      post.id
    );

  const dislikes =
    db.countDislikes(
      guildId,
      post.id
    );

  const comments =
    replyCountForPost(
      guildId,
      post
    );

  const reposts =
    db.countReposts(
      guildId,
      post.id
    );

  const row1 =
    new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `kurox_like_${post.id}`
          )
          .setLabel(
            String(
              likes
            )
          )
          .setEmoji(
            "💗"
          )
          .setStyle(
            ButtonStyle.Secondary
          ),

        new ButtonBuilder()
          .setCustomId(
            `kurox_dislike_${post.id}`
          )
          .setLabel(
            String(
              dislikes
            )
          )
          .setEmoji(
            "👎"
          )
          .setStyle(
            ButtonStyle.Secondary
          ),

        new ButtonBuilder()
          .setCustomId(
            `kurox_reply_${post.id}`
          )
          .setLabel(
            "Comentar"
          )
          .setEmoji(
            "💬"
          )
          .setStyle(
            ButtonStyle.Primary
          )
      );

  if (
    !post.reply_to_post_id
  ) {
    row1.addComponents(
      new ButtonBuilder()
        .setCustomId(
          `kurox_repost_${post.id}`
        )
        .setLabel(
          String(
            reposts
          )
        )
        .setEmoji(
          "🔁"
        )
        .setStyle(
          ButtonStyle.Secondary
        )
    );
  }

  row1.addComponents(
    new ButtonBuilder()
      .setCustomId(
        `kurox_comments_${post.id}`
      )
      .setLabel(
        `Comentários (${comments})`
      )
      .setEmoji(
        "📖"
      )
      .setStyle(
        ButtonStyle.Secondary
      )
  );

  const row2 =
    new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `kurox_author_${post.id}`
          )
          .setLabel(
            "Ver autor"
          )
          .setEmoji(
            "👤"
          )
          .setStyle(
            ButtonStyle.Secondary
          ),

        new ButtonBuilder()
          .setCustomId(
            `kurox_followpost_${post.id}`
          )
          .setLabel(
            "Seguir autor"
          )
          .setEmoji(
            "➕"
          )
          .setStyle(
            ButtonStyle.Primary
          )
      );

  return [
    row1,
    row2
  ];
}


/* ==========================================================
               COMENTÁRIOS SEM TÓPICO/THREAD
========================================================== */

function getConversationComments(
  guildId,
  postId
) {
  const root =
    db.getRootPost(
      guildId,
      postId
    );

  if (
    !root
  ) {
    return {
      root:
        null,
      comments:
        []
    };
  }

  const tree =
    typeof db.getPostTree ===
      "function"
      ? db.getPostTree(
          guildId,
          root.id
        )
      : [
          root,
          ...db.getReplies(
            guildId,
            root.id,
            100
          )
        ];

  return {
    root,
    comments:
      tree.filter(
        item =>
          item.id !==
          root.id
      )
  };
}


function buildCommentsEmbed(
  guildId,
  postId
) {
  const {
    root,
    comments
  } =
    getConversationComments(
      guildId,
      postId
    );

  const embed =
    new EmbedBuilder()
      .setColor(
        KUROX_COLOR
      )
      .setTitle(
        `💬 Comentários • Post #${root?.id || postId}`
      );

  if (
    !root
  ) {
    return embed.setDescription(
      "❌ Publicação não encontrada."
    );
  }

  if (
    !comments.length
  ) {
    return embed
      .setDescription(
        "Ainda não há comentários nessa publicação."
      )
      .setFooter({
        text:
          "kuroX • Comentários privados"
      });
  }

  const blocks =
    [];

  let totalLength =
    0;

  for (
    const comment
    of comments.slice(
      0,
      25
    )
  ) {
    const profile =
      db.getProfile(
        guildId,
        comment.user_id
      );

    const parent =
      comment.reply_to_post_id
        ? db.getPost(
            guildId,
            comment.reply_to_post_id
          )
        : null;

    const parentProfile =
      parent
        ? db.getProfile(
            guildId,
            parent.user_id
          )
        : null;

    const verified =
      isVerifiedProfile(
        profile
      );

    const unix =
      Math.floor(
        Number(
          comment.created_at ||
          Date.now()
        ) /
        1000
      );

    const replyLine =
      parent &&
      parent.id !==
        root.id
        ? `↩️ Respondendo a @${profileUsername(parentProfile)}\n`
        : "";

    const content =
      service.sanitizeContent(
        comment.content ||
        "",
        280
      );

    const block =
      [
        `**${profileDisplayName(profile)}${verified ? " ☑️" : ""}** • @${profileUsername(profile)}`,
        replyLine +
          (
            content ||
            "*Comentário sem texto.*"
          ),
        `-# <t:${unix}:R>`
      ].join(
        "\n"
      );

    if (
      totalLength +
      block.length >
      3800
    ) {
      break;
    }

    blocks.push(
      block
    );

    totalLength +=
      block.length +
      2;
  }

  embed
    .setDescription(
      blocks.join(
        "\n\n"
      )
    )
    .setFooter({
      text:
        `${comments.length} comentário(s) • kuroX`
    });

  return embed;
}


async function removeLegacyCommentsThread(
  client,
  guildId,
  post
) {
  const root =
    db.getRootPost(
      guildId,
      post.id
    );

  if (
    !root?.thread_id
  ) {
    return false;
  }

  const thread =
    await client.channels
      .fetch(
        root.thread_id
      )
      .catch(
        () =>
          null
      );

  if (
    thread?.isThread?.()
  ) {
    await thread
      .delete(
        "kuroX agora usa comentários sem tópicos"
      )
      .catch(
        () =>
          null
      );
  }

  db.setPostThread(
    guildId,
    root.id,
    null
  );

  return true;
}


function buildProfileEmbed(guildId, profile) {
  const followers = db.countFollowers(guildId, profile.user_id);
  const following = db.countFollowing(guildId, profile.user_id);
  const posts = db.countUserPosts(guildId, profile.user_id);
  const likes = db.countDisplayedReceivedLikes(guildId, profile.user_id);

  const verified =
    isVerifiedProfile(
      profile
    );

  let description =
    `## ${profile.display_name}${verified ? " ☑️" : ""}\n` +
    `${verified ? "☑️ **Conta verificada** • " : ""}@${profile.username}\n\n` +
    `${profile.bio || "Nenhuma biografia definida."}\n\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👥 **${followers}** seguidores  •  ` +
    `➕ **${following}** seguindo\n` +
    `📝 **${posts}** posts  •  ` +
    `💗 **${likes}** curtidas recebidas`;

  if (profile.pinned_post_id) {
    const pinned = db.getPost(guildId, profile.pinned_post_id);
    if (pinned) {
      const link = service.messageLink(guildId, pinned.channel_id, pinned.message_id);
      description += `\n\n📌 **Post fixado #${pinned.id}**${link ? `\n${link}` : ""}`;
    }
  }

  return new EmbedBuilder()
    .setColor(KUROX_COLOR)
    .setTitle("𝕏 kuroX")
    .setThumbnail(profile.avatar_url || null)
    .setDescription(description)
    .setFooter({ text: "kuroX • O que está acontecendo na Kurogane agora?" });
}

function buildListEmbed(title, posts, guildId) {
  const description = posts.length
    ? posts.map(post => {
        const profile = db.getProfile(guildId, post.user_id);
        const link = service.messageLink(guildId, post.channel_id, post.message_id);
        const text = service.sanitizeContent(post.content || "Repost/Quote", 120);
        return (
          `**#${post.id} • ${profile ? `@${profile.username}` : "@usuario"}**\n` +
          `${text || "Publicação sem texto."}${link ? `\n🔗 ${link}` : ""}`
        );
      }).join("\n\n")
    : "Nenhuma publicação encontrada.";

  return new EmbedBuilder()
    .setColor(KUROX_COLOR)
    .setTitle(title)
    .setDescription(description.slice(0, 4000))
    .setTimestamp();
}

function buildFeedRows(userId, page, hasNext) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`kurox_feed_${userId}_${Math.max(0, page - 1)}`)
        .setLabel("Anterior")
        .setEmoji("⬅️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page <= 0),
      new ButtonBuilder()
        .setCustomId(`kurox_feed_${userId}_${page + 1}`)
        .setLabel("Próxima")
        .setEmoji("➡️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!hasNext)
    )
  ];
}


function isImageAttachment(
  attachment
) {
  if (
    !attachment
  ) {
    return false;
  }

  const contentType =
    String(
      attachment.contentType ||
      ""
    )
      .toLowerCase();

  const name =
    String(
      attachment.name ||
      ""
    )
      .toLowerCase();

  return (
    contentType.startsWith(
      "image/"
    ) ||
    /\.(png|jpg|jpeg|gif|webp|bmp|avif)$/i
      .test(
        name
      )
  );
}


function getImageExtension(
  fileName
) {
  const match =
    String(
      fileName ||
      ""
    )
      .toLowerCase()
      .match(
        /\.(png|jpg|jpeg|gif|webp|bmp|avif)$/
      );

  return match
    ? `.${match[1]}`
    : ".png";
}


async function downloadImage(
  url,
  size = null
) {
  if (
    size &&
    size >
      MAX_IMAGE_BYTES
  ) {
    throw new Error(
      "A imagem é muito grande para o kuroX."
    );
  }

  const response =
    await fetch(
      url
    );

  if (
    !response.ok
  ) {
    throw new Error(
      "Não consegui carregar a imagem enviada."
    );
  }

  const contentType =
    String(
      response.headers.get(
        "content-type"
      ) ||
      ""
    )
      .toLowerCase();

  if (
    contentType &&
    !contentType.startsWith(
      "image/"
    )
  ) {
    throw new Error(
      "O arquivo enviado não é uma imagem válida."
    );
  }

  const contentLength =
    Number(
      response.headers.get(
        "content-length"
      ) ||
      0
    );

  if (
    contentLength >
    MAX_IMAGE_BYTES
  ) {
    throw new Error(
      "A imagem é muito grande para o kuroX."
    );
  }

  const buffer =
    Buffer.from(
      await response
        .arrayBuffer()
    );

  if (
    buffer.length >
    MAX_IMAGE_BYTES
  ) {
    throw new Error(
      "A imagem é muito grande para o kuroX."
    );
  }

  return buffer;
}


function imageFromMessage(
  message
) {
  if (
    !message
      ?.attachments
      ?.size
  ) {
    return null;
  }

  const attachment =
    message.attachments
      .find(
        item =>
          isImageAttachment(
            item
          )
      ) ||
    message.attachments
      .first();

  if (
    !attachment
  ) {
    return null;
  }

  return {
    url:
      attachment.url,

    size:
      attachment.size ||
      null,

    name:
      attachment.name ||
      "imagem.png"
  };
}


async function getPostImageSource(
  client,
  post
) {
  if (
    !post
  ) {
    return null;
  }

  if (
    post.channel_id &&
    post.message_id
  ) {
    const message =
      await getPostMessage(
        client,
        post
      );

    const source =
      imageFromMessage(
        message
      );

    if (
      source
    ) {
      return source;
    }
  }

  if (
    post.image_url
  ) {
    return {
      url:
        post.image_url,

      size:
        null,

      name:
        "imagem.png"
    };
  }

  return null;
}


function ensureAllowedChannel(interaction) {
  if (service.isAllowedChannel(interaction.guildId, interaction.channelId)) return;
  throw new Error(
    "O kuroX só pode ser utilizado nos canais oficiais.\n\n" +
    service.allowedChannelsText(interaction.guildId)
  );
}

async function getPostMessage(client, post) {
  if (!post?.channel_id || !post?.message_id) return null;
  const channel = await client.channels.fetch(post.channel_id).catch(() => null);
  if (!channel?.isTextBased() || !channel.messages) return null;
  return channel.messages.fetch(post.message_id).catch(() => null);
}

async function ensureRootThread(interaction, post) {
  const root = db.getRootPost(interaction.guildId, post.id);
  if (!root) throw new Error("Publicação original não encontrada.");

  if (root.thread_id) {
    const existing = await interaction.client.channels.fetch(root.thread_id).catch(() => null);
    if (existing?.isThread()) {
      if (existing.archived) {
        await existing.setArchived(false, "Novo comentário no kuroX").catch(() => {});
      }
      return existing;
    }
  }

  const message = await getPostMessage(interaction.client, root);
  if (!message) {
    throw new Error("A mensagem original não está mais disponível para abrir respostas.");
  }

  const profile = db.getProfile(interaction.guildId, root.user_id);
  const thread = await message.startThread({
    name: `Comentários — @${profile?.username || "usuario"} • #${root.id}`.slice(0, 100),
    autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
    reason: `Respostas do kuroX • Post #${root.id}`
  });

  db.setPostThread(interaction.guildId, root.id, thread.id);
  await refreshDiscordPost(interaction.client, interaction.guildId, root.id).catch(() => {});
  return thread;
}

async function refreshDiscordPost(client, guildId, postId) {
  const post = db.getPost(guildId, postId);
  if (!post) return false;

  const message =
    await getPostMessage(
      client,
      post
    );

  if (!message) return false;

  const imageSource =
    imageFromMessage(
      message
    );

  /*
  Posts novos usam Components V2.
  Posts antigos continuam no embed legado.
  */
  if (
    isComponentsV2Message(
      message
    )
  ) {
    await message.edit({
      // Não envie "attachments" no edit.
      // O Discord mantém os anexos existentes automaticamente quando
      // essa propriedade é omitida, evitando que a foto suma ao atualizar
      // curtidas, comentários ou reposts.
      components: [
        buildPostContainer(
          guildId,
          post,
          // Em edições, use a URL CDN real do anexo.
          // "attachment://arquivo" só é seguro quando o arquivo
          // está sendo enviado no mesmo payload.
          imageSource?.url ||
            post.image_url ||
            null
        )
      ],

      allowedMentions: {
        parse: []
      }
    });

    return true;
  }

  await message.edit({
    embeds: [
      buildPostEmbed(
        guildId,
        post,
        imageSource?.url ||
          post.image_url ||
          null
      )
    ],

    components:
      buildPostRows(
        guildId,
        post
      ),

    allowedMentions: {
      parse: []
    }
  });

  return true;
}

async function createRootThreadSoft(interaction, post, message) {
  try {
    const profile = db.getProfile(interaction.guildId, post.user_id);
    const thread = await message.startThread({
      name: `Comentários — @${profile?.username || "usuario"} • #${post.id}`.slice(0, 100),
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
      reason: `Respostas do kuroX • Post #${post.id}`
    });
    db.setPostThread(interaction.guildId, post.id, thread.id);
    return thread;
  } catch (error) {
    console.error("⚠️ Não foi possível criar a thread do kuroX:", error.message);
    return null;
  }
}

async function publishRootPost(interaction, {
  content,
  imageUrl = null,
  imageAttachment = null,
  repostOf = null,
  quoteOf = null
}) {
  ensureAllowedChannel(interaction);
  service.assertCanInteract(interaction.guildId, interaction.user.id, "create");

  const wait = service.cooldown(`post:${interaction.guildId}:${interaction.user.id}`, 3000);
  if (wait) throw new Error(`Espere ${wait}s antes de publicar novamente.`);

  const profile = service.getOrCreateProfile(interaction.guildId, interaction.user);
  const safeContent = service.sanitizeContent(content, 500);

  let imageSource =
    imageAttachment
      ? {
          url:
            imageAttachment.url,
          size:
            imageAttachment.size ||
            null,
          name:
            imageAttachment.name ||
            "imagem.png"
        }
      : imageUrl
        ? {
            url:
              imageUrl,
            size:
              null,
            name:
              "imagem.png"
          }
        : null;

  if (
    !imageSource &&
    (
      repostOf ||
      quoteOf
    )
  ) {
    const original =
      db.getPost(
        interaction.guildId,
        repostOf ||
          quoteOf
      );

    imageSource =
      await getPostImageSource(
        interaction.client,
        original
      );
  }

  if (!safeContent && !imageSource && !repostOf) {
    throw new Error("A publicação não pode ficar vazia.");
  }

  const post = db.createPost(interaction.guildId, interaction.user.id, {
    content: safeContent,
    imageUrl:
      imageSource?.url ||
      null,
    repostOf,
    quoteOf
  });

  service.storeHashtags(interaction.guildId, post.id, safeContent);
  const rendered = service.renderKuroxMentions(interaction.guildId, safeContent);

  try {
    const payload = {
      flags:
        MessageFlags.IsComponentsV2,

      allowedMentions:
        {
          parse:
            []
        }
    };

    let imageRef =
      null;

    if (
      imageSource
    ) {
      const imageBuffer =
        await downloadImage(
          imageSource.url,
          imageSource.size
        );

      const extension =
        getImageExtension(
          imageSource.name
        );

      const fileName =
        `kurox-photo-${post.id}${extension}`;

      // Envie o arquivo como AttachmentPayload simples. Isso evita
      // incompatibilidades do AttachmentBuilder/REST que podem gerar:
      // "The resource must be a string, Buffer or a valid file stream."
      if (!Buffer.isBuffer(imageBuffer)) {
        throw new Error("Falha interna ao preparar a imagem do kuroX.");
      }

      payload.files =
        [
          {
            attachment: imageBuffer,
            name: fileName
          }
        ];

      imageRef =
        `attachment://${fileName}`;
    }

    payload.components =
      [
        buildPostContainer(
          interaction.guildId,
          {
            ...post,
            content:
              rendered.content
          },
          imageRef
        )
      ];

    const message =
      await interaction.channel.send(
        payload
      );

    db.setPostDiscordData(interaction.guildId, post.id, message.channelId, message.id, null);
    const stored = db.getPost(interaction.guildId, post.id);

    /*
    Não cria mais tópico/thread automático.
    Comentários ficam no banco e são exibidos
    somente no painel privado.
    */
    const thread =
      null;

    service.notifyMentions(
      interaction.guildId,
      stored,
      profile,
      rendered.mentionedProfiles
    );

    return {
      post: db.getPost(interaction.guildId, post.id),
      message,
      thread
    };
  } catch (error) {
    db.deletePost(interaction.guildId, post.id, interaction.user.id);
    throw error;
  }
}

async function publishReply(
  interaction,
  parentPostId,
  content
) {
  service.assertCanInteract(
    interaction.guildId,
    interaction.user.id,
    "create"
  );

  const wait =
    service.cooldown(
      `reply:${interaction.guildId}:${interaction.user.id}`,
      2000
    );

  if (
    wait
  ) {
    throw new Error(
      `Espere ${wait}s antes de comentar novamente.`
    );
  }

  const parent =
    db.getPost(
      interaction.guildId,
      parentPostId
    );

  if (
    !parent
  ) {
    throw new Error(
      `Post #${parentPostId} não existe.`
    );
  }

  const root =
    db.getRootPost(
      interaction.guildId,
      parentPostId
    );

  if (
    !root ||
    !service.isAllowedChannel(
      interaction.guildId,
      root.channel_id
    )
  ) {
    throw new Error(
      "A publicação original não pertence a um canal oficial do kuroX."
    );
  }

  const safeContent =
    service.sanitizeContent(
      content,
      500
    );

  if (
    !safeContent
  ) {
    throw new Error(
      "O comentário não pode ficar vazio."
    );
  }

  const profile =
    service.getOrCreateProfile(
      interaction.guildId,
      interaction.user
    );

  /*
  O comentário continua sendo um kurox_post ligado
  ao post pai, então contadores, respostas em cadeia,
  histórico e notificações continuam funcionando.
  Só não existe mensagem/thread pública no Discord.
  */
  const reply =
    db.createPost(
      interaction.guildId,
      interaction.user.id,
      {
        content:
          safeContent,
        replyToPostId:
          parent.id
      }
    );

  service.storeHashtags(
    interaction.guildId,
    reply.id,
    safeContent
  );

  const rendered =
    service.renderKuroxMentions(
      interaction.guildId,
      safeContent
    );

  if (
    parent.user_id !==
    interaction.user.id
  ) {
    db.createNotification(
      interaction.guildId,
      parent.user_id,
      "reply",
      interaction.user.id,
      parent.id,
      `@${profile.username} comentou na sua publicação.`
    );
  }

  /*
  Se for resposta a outro comentário, avisa também
  o dono da publicação quando forem pessoas diferentes.
  */
  if (
    root.user_id !==
      interaction.user.id &&
    root.user_id !==
      parent.user_id
  ) {
    db.createNotification(
      interaction.guildId,
      root.user_id,
      "reply",
      interaction.user.id,
      root.id,
      `@${profile.username} comentou na sua publicação.`
    );
  }

  service.notifyMentions(
    interaction.guildId,
    reply,
    profile,
    rendered.mentionedProfiles
  );

  /*
  Remove qualquer tópico antigo desse post, caso ele
  tenha sido criado por uma versão anterior do sistema.
  */
  await removeLegacyCommentsThread(
    interaction.client,
    interaction.guildId,
    root
  ).catch(
    () =>
      null
  );

  await refreshDiscordPost(
    interaction.client,
    interaction.guildId,
    root.id
  ).catch(
    () =>
      null
  );

  return {
    reply:
      db.getPost(
        interaction.guildId,
        reply.id
      ),

    root,

    message:
      null,

    thread:
      null
  };
}

async function deleteDiscordArtifacts(client, guildId, post) {
  if (!post) return;

  if (!post.reply_to_post_id && post.thread_id) {
    const thread = await client.channels.fetch(post.thread_id).catch(() => null);
    if (thread?.isThread()) {
      await thread.delete("Publicação removida do kuroX").catch(() => {});
    }

    const message = await getPostMessage(client, post);
    if (message) await message.delete().catch(() => {});
    return;
  }

  const tree = db.getPostTree(guildId, post.id);
  for (const item of tree.reverse()) {
    const message = await getPostMessage(client, item);
    if (message) await message.delete().catch(() => {});
  }
}

function buildEditModal(profile) {
  const modal = new ModalBuilder()
    .setCustomId("kurox_edit_profile")
    .setTitle("Editar perfil • kuroX");

  const username = new TextInputBuilder()
    .setCustomId("username")
    .setLabel("Nome de usuário")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(30)
    .setValue(profile.username);

  const display = new TextInputBuilder()
    .setCustomId("display_name")
    .setLabel("Nome de exibição")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(50)
    .setValue(profile.display_name);

  const bio = new TextInputBuilder()
    .setCustomId("bio")
    .setLabel("Biografia")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(200)
    .setValue(profile.bio || "");

  const avatar = new TextInputBuilder()
    .setCustomId("avatar_url")
    .setLabel("URL da foto de perfil")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(500)
    .setValue(profile.avatar_url || "");

  modal.addComponents(
    new ActionRowBuilder().addComponents(username),
    new ActionRowBuilder().addComponents(display),
    new ActionRowBuilder().addComponents(bio),
    new ActionRowBuilder().addComponents(avatar)
  );

  return modal;
}

function buildReplyModal(postId) {
  const modal = new ModalBuilder()
    .setCustomId(`kurox_reply_${postId}`)
    .setTitle("Comentar no kuroX");

  const input = new TextInputBuilder()
    .setCustomId("reply_content")
    .setLabel("Seu comentário")
    .setPlaceholder("Escreva seu comentário...")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(500);

  modal.addComponents(new ActionRowBuilder().addComponents(input));
  return modal;
}

const data = new SlashCommandBuilder()
  .setName("kurox")
  .setDescription("Microblog e feed social do servidor.")

  .addSubcommand(sub =>
    sub.setName("perfil")
      .setDescription("Mostra um perfil do microblog.")
      .addUserOption(o => o.setName("usuario").setDescription("Usuário.").setRequired(false))
  )
  .addSubcommand(sub =>
    sub.setName("editar").setDescription("Edita seu perfil do microblog.")
  )
  .addSubcommand(sub =>
    sub.setName("postar")
      .setDescription("Publica no microblog.")
      .addStringOption(o => o.setName("texto").setDescription("Texto da publicação.").setRequired(true).setMaxLength(500))
      .addAttachmentOption(o => o.setName("imagem").setDescription("Imagem opcional.").setRequired(false))
  )
  .addSubcommand(sub =>
    sub.setName("responder")
      .setDescription("Responde uma publicação.")
      .addIntegerOption(o => o.setName("post").setDescription("ID da publicação.").setRequired(true).setMinValue(1))
      .addStringOption(o => o.setName("resposta").setDescription("Sua resposta.").setRequired(true).setMaxLength(500))
  )
  .addSubcommand(sub =>
    sub.setName("apagar")
      .setDescription("Apaga uma publicação sua.")
      .addIntegerOption(o => o.setName("post").setDescription("ID da publicação.").setRequired(true).setMinValue(1))
  )
  .addSubcommand(sub =>
    sub.setName("feed").setDescription("Mostra o feed do microblog.")
  )
  .addSubcommand(sub =>
    sub.setName("perfil-posts")
      .setDescription("Mostra posts de um perfil.")
      .addUserOption(o => o.setName("usuario").setDescription("Usuário.").setRequired(false))
  )
  .addSubcommand(sub =>
    sub.setName("seguidores")
      .setDescription("Mostra seguidores.")
      .addUserOption(o => o.setName("usuario").setDescription("Usuário.").setRequired(false))
  )
  .addSubcommand(sub =>
    sub.setName("seguindo")
      .setDescription("Mostra quem o perfil segue.")
      .addUserOption(o => o.setName("usuario").setDescription("Usuário.").setRequired(false))
  )
  .addSubcommand(sub =>
    sub.setName("seguir")
      .setDescription("Segue uma pessoa no microblog.")
      .addUserOption(o => o.setName("usuario").setDescription("Pessoa.").setRequired(true))
  )
  .addSubcommand(sub =>
    sub.setName("deixar-de-seguir")
      .setDescription("Deixa de seguir uma pessoa.")
      .addUserOption(o => o.setName("usuario").setDescription("Pessoa.").setRequired(true))
  )
  .addSubcommand(sub =>
    sub.setName("tendencias").setDescription("Mostra as hashtags em alta.")
  )
  .addSubcommand(sub =>
    sub.setName("buscar")
      .setDescription("Busca publicações do microblog.")
      .addStringOption(o => o.setName("texto").setDescription("Texto para buscar.").setRequired(false).setMaxLength(100))
      .addUserOption(o => o.setName("usuario").setDescription("Autor.").setRequired(false))
      .addStringOption(o => o.setName("hashtag").setDescription("Hashtag sem #.").setRequired(false).setMaxLength(50))
  )
  .addSubcommand(sub =>
    sub.setName("fixar")
      .setDescription("Fixa uma publicação sua no perfil.")
      .addIntegerOption(o => o.setName("post").setDescription("ID do post.").setRequired(true).setMinValue(1))
  )
  .addSubcommand(sub =>
    sub.setName("notificacoes").setDescription("Mostra suas notificações do microblog.")
  )
  .addSubcommand(sub =>
    sub.setName("repostar")
      .setDescription("Reposta uma publicação.")
      .addIntegerOption(o => o.setName("post").setDescription("ID do post.").setRequired(true).setMinValue(1))
  )
  .addSubcommand(sub =>
    sub.setName("citar")
      .setDescription("Cita uma publicação com comentário.")
      .addIntegerOption(o => o.setName("post").setDescription("ID do post.").setRequired(true).setMinValue(1))
      .addStringOption(o => o.setName("comentario").setDescription("Seu comentário.").setRequired(true).setMaxLength(500))
  );

module.exports = {
  data,

  async execute(interaction) {
    if (!interaction.guildId || interaction.user.bot) {
      return interaction.reply(eph("❌ O kuroX só pode ser usado por pessoas dentro do servidor."));
    }

    const sub = interaction.options.getSubcommand();

    if (!service.canView(interaction.guildId, interaction.user.id)) {
      return interaction.reply(eph("❌ Sua conta está banida do kuroX."));
    }

    if (sub === "perfil") {
      const target = interaction.options.getUser("usuario") || interaction.user;
      if (target.bot) return interaction.reply(eph("❌ Bots não possuem perfil no kuroX."));
      const profile = service.getOrCreateProfile(interaction.guildId, target);
      return interaction.reply({ embeds: [buildProfileEmbed(interaction.guildId, profile)] });
    }

    if (sub === "editar") {
      const profile = service.getOrCreateProfile(interaction.guildId, interaction.user);
      return interaction.showModal(buildEditModal(profile));
    }

    if (sub === "postar") {
      try {
        ensureAllowedChannel(interaction);
        service.assertCanInteract(interaction.guildId, interaction.user.id, "create");
      } catch (error) {
        return interaction.reply(eph(`❌ ${error.message}`));
      }

      const text = interaction.options.getString("texto", true);
      const image = interaction.options.getAttachment("imagem", false);

      if (
        image &&
        !isImageAttachment(
          image
        )
      ) {
        return interaction.reply(
          eph(
            "❌ O arquivo enviado não parece ser uma imagem."
          )
        );
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const result = await publishRootPost(interaction, {
          content: text,
          imageAttachment:
            image ||
            null
        });
        return interaction.editReply({
          content:
            `𝕏 **Publicado no kuroX!**\n` +
            service.messageLink(interaction.guildId, result.message.channelId, result.message.id)
        });
      } catch (error) {
        return interaction.editReply({ content: `❌ ${error.message}` });
      }
    }

    if (sub === "responder") {
      const postId = interaction.options.getInteger("post", true);
      const content = interaction.options.getString("resposta", true);
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        await publishReply(
          interaction,
          postId,
          content
        );

        return interaction.editReply({
          content:
            "💬 **Comentário publicado!**"
        });
      } catch (error) {
        return interaction.editReply({ content: `❌ ${error.message}` });
      }
    }

    if (sub === "apagar") {
      const postId = interaction.options.getInteger("post", true);
      const post = db.getPost(interaction.guildId, postId);
      if (!post) return interaction.reply(eph(`❌ Post #${postId} não existe.`));
      if (post.user_id !== interaction.user.id) {
        return interaction.reply(eph("❌ Você só pode apagar suas próprias publicações."));
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await deleteDiscordArtifacts(interaction.client, interaction.guildId, post);
      const result = db.deletePost(interaction.guildId, postId, interaction.user.id);
      return interaction.editReply({
        content: result.deleted ? `🗑️ Post #${postId} apagado.` : "❌ Não foi possível apagar o post."
      });
    }

    if (sub === "feed") {
      const page = 0;
      const posts = db.getFeed(interaction.guildId, interaction.user.id, PAGE_SIZE, 0);
      const hasNext = db.countFeed(interaction.guildId) > PAGE_SIZE;
      return interaction.reply({
        embeds: [buildListEmbed("𝕏 Feed • kuroX", posts, interaction.guildId)],
        components: buildFeedRows(interaction.user.id, page, hasNext),
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === "perfil-posts") {
      const target = interaction.options.getUser("usuario") || interaction.user;
      const profile = service.getOrCreateProfile(interaction.guildId, target);
      const posts = db.getUserPosts(interaction.guildId, target.id, 10, 0);
      return interaction.reply({
        embeds: [buildListEmbed(`𝕏 Posts de @${profile.username}`, posts, interaction.guildId)],
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === "seguidores" || sub === "seguindo") {
      const target = interaction.options.getUser("usuario") || interaction.user;
      const profile = service.getOrCreateProfile(interaction.guildId, target);
      const rows = sub === "seguidores"
        ? db.getFollowers(interaction.guildId, target.id, 30)
        : db.getFollowing(interaction.guildId, target.id, 30);
      const text = rows.length
        ? rows.map((item, i) => `${i + 1}. <@${item.user_id}>`).join("\n")
        : "Nenhum usuário encontrado.";
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(KUROX_COLOR)
            .setTitle(sub === "seguidores" ? `👥 Seguidores de @${profile.username}` : `➕ @${profile.username} está seguindo`)
            .setDescription(text)
        ],
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === "seguir" || sub === "deixar-de-seguir") {
      const target = interaction.options.getUser("usuario", true);
      if (target.bot) return interaction.reply(eph("❌ Você não pode seguir bots."));
      if (target.id === interaction.user.id) {
        return interaction.reply(eph("❌ Você não pode seguir você mesmo."));
      }

      service.getOrCreateProfile(interaction.guildId, interaction.user);
      const targetProfile = service.getOrCreateProfile(interaction.guildId, target);

      if (sub === "seguir") {
        const added = db.follow(interaction.guildId, interaction.user.id, target.id);
        if (!added) return interaction.reply(eph(`ℹ️ Você já segue @${targetProfile.username}.`));
        const actor = db.getProfile(interaction.guildId, interaction.user.id);
        db.createNotification(
          interaction.guildId,
          target.id,
          "follow",
          interaction.user.id,
          null,
          `@${actor.username} começou a seguir você.`
        );
        return interaction.reply(eph(`➕ Você começou a seguir @${targetProfile.username}.`));
      }

      const removed = db.unfollow(interaction.guildId, interaction.user.id, target.id);
      return interaction.reply(eph(
        removed
          ? `✅ Você deixou de seguir @${targetProfile.username}.`
          : `ℹ️ Você não seguia @${targetProfile.username}.`
      ));
    }

    if (sub === "tendencias") {
      const trends = db.getTrends(interaction.guildId, Date.now() - 7 * 24 * 60 * 60 * 1000, 10);
      const text = trends.length
        ? trends.map((item, i) => `**${i + 1}. #${item.tag}** — ${item.total} post${item.total === 1 ? "" : "s"}`).join("\n")
        : "Nenhuma hashtag em alta ainda.";
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor(KUROX_COLOR).setTitle("🔥 Tendências no kuroX").setDescription(text)],
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === "buscar") {
      const text = interaction.options.getString("texto", false)?.trim() || null;
      const user = interaction.options.getUser("usuario", false);
      const hashtagRaw = interaction.options.getString("hashtag", false)?.trim() || null;
      const hashtag = hashtagRaw ? hashtagRaw.replace(/^#/, "").toLowerCase() : null;

      if (!text && !user && !hashtag) {
        return interaction.reply(eph("❌ Informe texto, usuário ou hashtag para buscar."));
      }

      const posts = db.searchPosts(interaction.guildId, {
        text,
        userId: user?.id || null,
        hashtag,
        limit: 20
      });

      return interaction.reply({
        embeds: [buildListEmbed("🔎 Busca • kuroX", posts, interaction.guildId)],
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === "fixar") {
      const postId = interaction.options.getInteger("post", true);
      const post = db.getPost(interaction.guildId, postId);
      if (!post || post.user_id !== interaction.user.id || post.reply_to_post_id) {
        return interaction.reply(eph("❌ Você só pode fixar uma publicação principal sua."));
      }
      service.getOrCreateProfile(interaction.guildId, interaction.user);
      db.setPinnedPost(interaction.guildId, interaction.user.id, post.id);
      return interaction.reply(eph(`📌 Post #${post.id} fixado no seu perfil.`));
    }

    if (sub === "notificacoes") {
      const notifications = db.getNotifications(interaction.guildId, interaction.user.id, 20);
      const text = notifications.length
        ? notifications.map(item => {
            const state = item.read ? "" : "🆕 ";
            return `${state}${item.content}${item.post_id ? ` • #${item.post_id}` : ""}`;
          }).join("\n\n")
        : "Você não possui notificações.";
      db.markAllNotificationsRead(interaction.guildId, interaction.user.id);
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor(KUROX_COLOR).setTitle("🔔 Notificações • kuroX").setDescription(text.slice(0, 4000))],
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === "repostar") {
      try {
        ensureAllowedChannel(interaction);
        service.assertCanInteract(interaction.guildId, interaction.user.id, "create");
      } catch (error) {
        return interaction.reply(eph(`❌ ${error.message}`));
      }

      const postId = interaction.options.getInteger("post", true);
      const original = db.getPost(interaction.guildId, postId);
      if (!original) return interaction.reply(eph(`❌ Post #${postId} não existe.`));

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const result = await publishRootPost(interaction, { content: "", repostOf: original.id });
        if (original.user_id !== interaction.user.id) {
          const actor = db.getProfile(interaction.guildId, interaction.user.id);
          db.createNotification(
            interaction.guildId,
            original.user_id,
            "repost",
            interaction.user.id,
            original.id,
            `@${actor?.username || interaction.user.username} repostou sua publicação.`
          );
        }
        await refreshDiscordPost(interaction.client, interaction.guildId, original.id).catch(() => {});
        return interaction.editReply({
          content: `🔁 **Repostado!**\n${service.messageLink(interaction.guildId, result.message.channelId, result.message.id)}`
        });
      } catch (error) {
        return interaction.editReply({ content: `❌ ${error.message}` });
      }
    }

    if (sub === "citar") {
      try {
        ensureAllowedChannel(interaction);
        service.assertCanInteract(interaction.guildId, interaction.user.id, "create");
      } catch (error) {
        return interaction.reply(eph(`❌ ${error.message}`));
      }

      const postId = interaction.options.getInteger("post", true);
      const comment = interaction.options.getString("comentario", true);
      const original = db.getPost(interaction.guildId, postId);
      if (!original) return interaction.reply(eph(`❌ Post #${postId} não existe.`));

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const result = await publishRootPost(interaction, {
          content: comment,
          quoteOf: original.id
        });
        return interaction.editReply({
          content: `💬 **Citação publicada!**\n${service.messageLink(interaction.guildId, result.message.channelId, result.message.id)}`
        });
      } catch (error) {
        return interaction.editReply({ content: `❌ ${error.message}` });
      }
    }
  },

  async handleButton(interaction) {
    if (!interaction.customId.startsWith("kurox_")) return false;

    if (!service.canView(interaction.guildId, interaction.user.id)) {
      await interaction.reply(eph("❌ Sua conta está banida do kuroX."));
      return true;
    }

    if (interaction.customId.startsWith("kurox_feed_")) {
      const [, , ownerId, pageRaw] = interaction.customId.split("_");
      if (interaction.user.id !== ownerId) {
        await interaction.reply(eph("❌ Esse feed pertence a outra pessoa."));
        return true;
      }
      const page = Math.max(0, Number(pageRaw) || 0);
      const offset = page * PAGE_SIZE;
      const posts = db.getFeed(interaction.guildId, ownerId, PAGE_SIZE, offset);
      const hasNext = db.countFeed(interaction.guildId) > offset + PAGE_SIZE;
      await interaction.update({
        embeds: [buildListEmbed(`𝕏 Feed • Página ${page + 1}`, posts, interaction.guildId)],
        components: buildFeedRows(ownerId, page, hasNext)
      });
      return true;
    }

    const postId = Number(interaction.customId.split("_").pop());
    const post = db.getPost(interaction.guildId, postId);

    if (interaction.customId.startsWith("kurox_like_")) {
      if (!post) {
        await interaction.reply(eph("❌ Publicação não encontrada."));
        return true;
      }
      try {
        service.assertCanInteract(interaction.guildId, interaction.user.id, "view");
      } catch (error) {
        await interaction.reply(eph(`❌ ${error.message}`));
        return true;
      }

      if (db.hasLiked(interaction.guildId, postId, interaction.user.id)) {
        db.removeLike(interaction.guildId, postId, interaction.user.id);
      } else {
        // Like e dislike são mutuamente exclusivos.
        db.removeDislike(
          interaction.guildId,
          postId,
          interaction.user.id
        );

        db.addLike(interaction.guildId, postId, interaction.user.id);

        if (post.user_id !== interaction.user.id) {
          const actor = service.getOrCreateProfile(interaction.guildId, interaction.user);
          db.createNotification(
            interaction.guildId,
            post.user_id,
            "like",
            interaction.user.id,
            postId,
            `@${actor.username} curtiu sua publicação.`
          );
        }
      }

      const freshPost =
        db.getPost(
          interaction.guildId,
          postId
        );

      const currentImage =
        imageFromMessage(
          interaction.message
        );

      if (
        isComponentsV2Message(
          interaction.message
        )
      ) {
        await interaction.update({
          // Omitindo "attachments", o Discord preserva a imagem atual.
          // Passar novamente os objetos de Attachment aqui podia fazer
          // o anexo ser removido na atualização do botão de curtida.
          components: [
            buildPostContainer(
              interaction.guildId,
              freshPost,
              // A imagem já existe na mensagem. Ao atualizar o botão,
              // reaproveita a URL CDN em vez de attachment://.
              currentImage?.url ||
                freshPost.image_url ||
                null
            )
          ]
        });

      } else {
        await interaction.update({
          embeds: [
            buildPostEmbed(
              interaction.guildId,
              freshPost,
              currentImage?.url ||
                freshPost.image_url ||
                null
            )
          ],

          components:
            buildPostRows(
              interaction.guildId,
              freshPost
            )
        });
      }
      return true;
    }

    if (interaction.customId.startsWith("kurox_dislike_")) {
      if (!post) {
        await interaction.reply(
          eph("❌ Publicação não encontrada.")
        );
        return true;
      }

      try {
        service.assertCanInteract(
          interaction.guildId,
          interaction.user.id,
          "view"
        );
      } catch (error) {
        await interaction.reply(
          eph(`❌ ${error.message}`)
        );
        return true;
      }

      if (
        db.hasDisliked(
          interaction.guildId,
          postId,
          interaction.user.id
        )
      ) {
        db.removeDislike(
          interaction.guildId,
          postId,
          interaction.user.id
        );
      } else {
        // Não deixa o mesmo usuário manter like e dislike ao mesmo tempo.
        db.removeLike(
          interaction.guildId,
          postId,
          interaction.user.id
        );

        db.addDislike(
          interaction.guildId,
          postId,
          interaction.user.id
        );
      }

      const freshPost =
        db.getPost(
          interaction.guildId,
          postId
        );

      const currentImage =
        imageFromMessage(
          interaction.message
        );

      if (
        isComponentsV2Message(
          interaction.message
        )
      ) {
        await interaction.update({
          components: [
            buildPostContainer(
              interaction.guildId,
              freshPost,
              currentImage?.url ||
                freshPost.image_url ||
                null
            )
          ]
        });

      } else {
        await interaction.update({
          embeds: [
            buildPostEmbed(
              interaction.guildId,
              freshPost,
              currentImage?.url ||
                freshPost.image_url ||
                null
            )
          ],

          components:
            buildPostRows(
              interaction.guildId,
              freshPost
            )
        });
      }

      return true;
    }

    if (interaction.customId.startsWith("kurox_reply_")) {
      if (!post) {
        await interaction.reply(eph("❌ Publicação não encontrada."));
        return true;
      }
      try {
        service.assertCanInteract(interaction.guildId, interaction.user.id, "create");
      } catch (error) {
        await interaction.reply(eph(`❌ ${error.message}`));
        return true;
      }
      await interaction.showModal(buildReplyModal(postId));
      return true;
    }

    if (
      interaction.customId.startsWith(
        "kurox_comments_"
      ) ||
      interaction.customId.startsWith(
        "kurox_thread_"
      )
    ) {
      if (!post) {
        await interaction.reply(
          eph(
            "❌ Publicação não encontrada."
          )
        );

        return true;
      }

      /*
      Se o post veio de uma versão antiga e ainda
      possui tópico, remove o tópico automaticamente.
      */
      await removeLegacyCommentsThread(
        interaction.client,
        interaction.guildId,
        post
      ).catch(
        () =>
          null
      );

      await interaction.reply({
        embeds: [
          buildCommentsEmbed(
            interaction.guildId,
            post.id
          )
        ],

        flags:
          MessageFlags.Ephemeral
      });

      await refreshDiscordPost(
        interaction.client,
        interaction.guildId,
        db.getRootPost(
          interaction.guildId,
          post.id
        )?.id ||
          post.id
      ).catch(
        () =>
          null
      );

      return true;
    }

    if (interaction.customId.startsWith("kurox_repost_")) {
      if (!post) {
        await interaction.reply(eph("❌ Publicação não encontrada."));
        return true;
      }
      try {
        ensureAllowedChannel(interaction);
        service.assertCanInteract(interaction.guildId, interaction.user.id, "create");
      } catch (error) {
        await interaction.reply(eph(`❌ ${error.message}`));
        return true;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const result = await publishRootPost(interaction, { content: "", repostOf: post.id });
        if (post.user_id !== interaction.user.id) {
          const actor = db.getProfile(interaction.guildId, interaction.user.id);
          db.createNotification(
            interaction.guildId,
            post.user_id,
            "repost",
            interaction.user.id,
            post.id,
            `@${actor?.username || interaction.user.username} repostou sua publicação.`
          );
        }
        await refreshDiscordPost(interaction.client, interaction.guildId, post.id).catch(() => {});
        return interaction.editReply({
          content: `🔁 **Repostado!**\n${service.messageLink(interaction.guildId, result.message.channelId, result.message.id)}`
        });
      } catch (error) {
        return interaction.editReply({ content: `❌ ${error.message}` });
      }
    }

    if (
      interaction.customId
        .startsWith(
          "kurox_author_"
        )
    ) {
      if (
        !post
      ) {
        await interaction.reply(
          eph(
            "❌ Publicação não encontrada."
          )
        );

        return true;
      }

      const profile =
        db.getProfile(
          interaction.guildId,
          post.user_id
        );

      if (
        !profile
      ) {
        await interaction.reply(
          eph(
            "❌ Não consegui encontrar o perfil do autor."
          )
        );

        return true;
      }

      const components =
        [];

      if (
        post.user_id !==
        interaction.user.id
      ) {
        components.push(
          new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(
                  `kurox_followpost_${post.id}`
                )
                .setLabel(
                  "Seguir autor"
                )
                .setEmoji(
                  "➕"
                )
                .setStyle(
                  ButtonStyle.Primary
                )
            )
        );
      }

      await interaction.reply({
        embeds: [
          buildProfileEmbed(
            interaction.guildId,
            profile
          )
        ],

        components,

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }


    if (interaction.customId.startsWith("kurox_followpost_")) {
      if (!post) {
        await interaction.reply(eph("❌ Publicação não encontrada."));
        return true;
      }
      if (post.user_id === interaction.user.id) {
        await interaction.reply(eph("❌ Você não pode seguir você mesmo."));
        return true;
      }

      const targetProfile = db.getProfile(interaction.guildId, post.user_id);
      const added = db.follow(interaction.guildId, interaction.user.id, post.user_id);
      if (!added) {
        await interaction.reply(eph(`ℹ️ Você já segue @${targetProfile?.username || "usuario"}.`));
        return true;
      }

      const actor = service.getOrCreateProfile(interaction.guildId, interaction.user);
      db.createNotification(
        interaction.guildId,
        post.user_id,
        "follow",
        interaction.user.id,
        null,
        `@${actor.username} começou a seguir você.`
      );
      await interaction.reply(eph(`➕ Você começou a seguir @${targetProfile?.username || "usuario"}.`));
      return true;
    }

    return false;
  },

  async handleModal(interaction) {
    if (!interaction.customId.startsWith("kurox_")) return false;

    if (interaction.customId === "kurox_edit_profile") {
      const username = service.cleanUsername(interaction.fields.getTextInputValue("username"));
      const displayName = interaction.fields.getTextInputValue("display_name").trim();
      const bio = interaction.fields.getTextInputValue("bio").trim();
      const avatarUrl = interaction.fields.getTextInputValue("avatar_url").trim();

      if (!service.validUsername(username)) {
        await interaction.reply(eph("❌ Username inválido. Use 2–30 caracteres: letras, números, ponto ou _."));
        return true;
      }
      if (!displayName) {
        await interaction.reply(eph("❌ Nome de exibição inválido."));
        return true;
      }
      if (!service.validHttpUrl(avatarUrl)) {
        await interaction.reply(eph("❌ URL da foto de perfil inválida."));
        return true;
      }

      const existing = db.getProfileByUsername(interaction.guildId, username);
      if (existing && existing.user_id !== interaction.user.id) {
        await interaction.reply(eph("❌ Esse @username já está sendo usado."));
        return true;
      }

      service.getOrCreateProfile(interaction.guildId, interaction.user);
      const profile = db.updateProfile(interaction.guildId, interaction.user.id, {
        username,
        displayName: displayName.slice(0, 50),
        bio: bio.slice(0, 200),
        avatarUrl: avatarUrl || service.avatarOf(interaction.user)
      });

      await interaction.reply({
        content: "✅ Perfil do kuroX atualizado.",
        embeds: [buildProfileEmbed(interaction.guildId, profile)],
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    if (interaction.customId.startsWith("kurox_reply_")) {
      const postId = Number(interaction.customId.replace("kurox_reply_", ""));
      const content = interaction.fields.getTextInputValue("reply_content");
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        await publishReply(
          interaction,
          postId,
          content
        );

        await interaction.editReply({
          content:
            "💬 **Comentário publicado!**"
        });
      } catch (error) {
        await interaction.editReply({ content: `❌ ${error.message}` });
      }
      return true;
    }

    return false;
  },

  // Exportado para o comando administrativo reaproveitar atualização/remoção.
  helpers: {
    refreshDiscordPost,
    getPostMessage,
    deleteDiscordArtifacts,
    buildPostEmbed,
    buildPostRows
  }
};
