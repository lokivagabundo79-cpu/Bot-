/* NEXORA_RESTORE_CLASSIC_PUBLISH_2026 — restaura formulario de publicar */
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  FileUploadBuilder,
  LabelBuilder,
  UserSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  ThreadAutoArchiveDuration,
  AttachmentBuilder,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  PermissionFlagsBits
} = require("discord.js");

const path = require("node:path");
const db = require("../database");
const kurogramPlus = require("../systems/kurogramplus/database");
const kurogramNext = require("../systems/kurogram-next/database");
const { canManageSocial } = require("../systems/kurogram-admin/service");
const { getChannelId, getGuildConfig, getConfiguredCommandName } = require("../utils/guild-customization");
const { kurogramVipSettings } = require("../utils/vip-service");


/* =========================================================
   CONFIGURAÇÃO
========================================================= */

const KUROGRAM_CHANNEL_ID =
  process.env.KUROGRAM_CHANNEL_ID || null;

const KUROGRAM_EXTRA_CHANNEL_ID =
  process.env.KUROGRAM_EXTRA_CHANNEL_ID || null;

const KUROGRAM_CHANNEL_IDS = [
  KUROGRAM_CHANNEL_ID,
  KUROGRAM_EXTRA_CHANNEL_ID
];

const KUROGRAM_COLOR = 0xF4A7B9;

const MAX_FEED = 10;
const MAX_RANKING = 10;
const MAX_POSTS_PROFILE = 10;

const MAX_VIDEO_BYTES =
  50 * 1024 * 1024;

const MAX_IMAGE_BYTES =
  25 * 1024 * 1024;

const DEFAULT_POST_COOLDOWN_MINUTES = 60;

/* =========================================================
   PUBLICAR SIMPLES — UMA TELA, SEM 14 CAMPOS

   O usuário envia de 1 a 5 mídias. Se for um vídeo isolado,
   é Reel; se forem fotos, é post ou carrossel automaticamente.
   O formulário é privado e publica apenas ao ser enviado.
========================================================= */

function simplePublishModal() {
  const upload = new FileUploadBuilder()
    .setCustomId('kurogram_quick_media')
    .setMinValues(1)
    .setMaxValues(5)
    // @discordjs/builders 1.14.1 não expõe setFileTypes().
    // Aceita o upload no Discord e valida tipo/tamanho em validateQuickMedia().
    .setRequired(true);

  const caption = new TextInputBuilder()
    .setCustomId('kurogram_quick_caption')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(1000)
    .setPlaceholder('O que você quer compartilhar?');

  const location = new TextInputBuilder()
    .setCustomId('kurogram_quick_location')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(100)
    .setPlaceholder('Ex.: Colégio Kurogane');

  const tags = new UserSelectMenuBuilder()
    .setCustomId('kurogram_quick_tags')
    .setMinValues(0)
    .setMaxValues(5)
    .setRequired(false)
    .setPlaceholder('Selecione pessoas, se quiser');

  return new ModalBuilder()
    .setCustomId('kurogram_quick_publish_v1')
    .setTitle('Nova publicação')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Fotos ou vídeo')
        .setDescription('1 foto, até 5 fotos (carrossel) ou 1 vídeo (Reel)')
        .setFileUploadComponent(upload),
      new LabelBuilder()
        .setLabel('Legenda · opcional')
        .setTextInputComponent(caption),
      new LabelBuilder()
        .setLabel('Local · opcional')
        .setTextInputComponent(location),
      new LabelBuilder()
        .setLabel('Marcar pessoas · opcional')
        .setUserSelectMenuComponent(tags)
    );
}

function validateQuickMedia(uploaded) {
  const files = Array.from(uploaded || []);
  if (files.length < 1 || files.length > 5) {
    throw new Error('Envie entre 1 e 5 arquivos.');
  }
  const types = files.map(file => detectMediaType(file));
  if (types.some(t => t == null)) {
    throw new Error('Aceitamos fotos (PNG, JPG, WEBP etc.) ou um vídeo (MP4, MOV, WEBM).');
  }
  if (types.includes('video') && (files.length !== 1 || types[0] !== 'video')) {
    throw new Error('Para postar um Reel, envie somente 1 vídeo, sem fotos junto.');
  }
  for (const [i, file] of files.entries()) {
    const limit = types[i] === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (Number(file.size) > limit) {
      throw new Error(`Arquivo ${i + 1} é muito grande: limite de ${types[i] === 'video' ? '50 MB para vídeo' : '25 MB para foto'}.`);
    }
  }
  return { files, kind: types[0] === 'video' ? 'reel' : 'post' };
}

const KUROGRAM_PUBLISH_DRAFT_TTL_MS = 15 * 60 * 1000;
const kurogramPublishDrafts = new Map();

function publishDraftKey(guildId, userId) {
  return `${String(guildId || "")}:${String(userId || "")}`;
}

function setPublishDraft(guildId, userId, draft) {
  const key = publishDraftKey(guildId, userId);
  const value = {
    ...draft,
    guildId: String(guildId || ""),
    userId: String(userId || ""),
    expiresAt: Date.now() + KUROGRAM_PUBLISH_DRAFT_TTL_MS
  };
  kurogramPublishDrafts.set(key, value);
  setTimeout(() => {
    const current = kurogramPublishDrafts.get(key);
    if (current && current.expiresAt <= Date.now()) kurogramPublishDrafts.delete(key);
  }, KUROGRAM_PUBLISH_DRAFT_TTL_MS + 1000).unref?.();
  return value;
}

function getPublishDraft(guildId, userId) {
  const key = publishDraftKey(guildId, userId);
  const draft = kurogramPublishDrafts.get(key) || null;
  if (!draft) return null;
  if (draft.expiresAt <= Date.now()) {
    kurogramPublishDrafts.delete(key);
    return null;
  }
  return draft;
}

function deletePublishDraft(guildId, userId) {
  kurogramPublishDrafts.delete(publishDraftKey(guildId, userId));
}

function buildPublishDraftPayload(draft) {
  const extra = Array.isArray(draft?.extraMedia) ? draft.extraMedia : [];
  const tagged = Array.isArray(draft?.taggedUsers) ? draft.taggedUsers : [];
  const count = 1 + extra.length;
  const caption = String(draft?.caption || "").trim();

  const embed = new EmbedBuilder()
    .setColor(KUROGRAM_COLOR)
    .setTitle("📸 Rascunho • Kurogram")
    .setDescription(
      `🖼️ **Mídias:** ${count}/5\n` +
      `✏️ **Legenda:** ${caption ? truncate(caption, 350) : "—"}\n` +
      `👥 **Marcações:** ${tagged.length ? tagged.map(user => `<@${user.id}>`).join(" ") : "—"}\n\n` +
      "Use **••• Mais opções** para adicionar até 4 fotos extras, legenda e marcações."
    )
    .setThumbnail(draft?.mediaUrl || null)
    .setFooter({ text: "O rascunho expira em 15 minutos." });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("kurogram_publish_confirm")
      .setLabel("Publicar")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("kurogram_publish_more")
      .setLabel("••• Mais opções")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("kurogram_publish_cancel")
      .setLabel("Cancelar")
      .setEmoji("✖️")
      .setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row] };
}

function buildPublishMoreModal(draft) {
  const modal = new ModalBuilder()
    .setCustomId("kurogram_publish_more_modal")
    .setTitle("Mais opções • Kurogram");

  const mediaUpload = new FileUploadBuilder()
    .setCustomId("extra_media")
    .setMinValues(0)
    .setMaxValues(4)
    // FileUploadBuilder em discord.js 14.27 não possui setFileTypes().
    // Os arquivos são validados no recebimento do modal.
    .setRequired(false);

  const captionInput = new TextInputBuilder()
    .setCustomId("caption")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(1000);

  if (String(draft?.caption || "").trim()) {
    captionInput.setValue(String(draft.caption).slice(0, 1000));
  }

  const tagSelect = new UserSelectMenuBuilder()
    .setCustomId("tags")
    .setMinValues(0)
    .setMaxValues(5)
    .setRequired(false)
    .setPlaceholder("Selecione até 5 pessoas");

  if (Array.isArray(draft?.taggedUsers) && draft.taggedUsers.length) {
    tagSelect.setDefaultUsers(...draft.taggedUsers.map(user => user.id).slice(0, 5));
  }

  modal.addLabelComponents(
    new LabelBuilder()
      .setLabel("Mais fotos")
      .setDescription("Opcional • até 4 imagens extras")
      .setFileUploadComponent(mediaUpload),
    new LabelBuilder()
      .setLabel("Legenda")
      .setDescription("Opcional")
      .setTextInputComponent(captionInput),
    new LabelBuilder()
      .setLabel("Marcar pessoas")
      .setDescription("Opcional • até 5 usuários")
      .setUserSelectMenuComponent(tagSelect)
  );

  return modal;
}

function getPostCooldownMinutes(guildId, userId = null) {
  const raw = Number(getGuildConfig(guildId)?.socialSettings?.postCooldownMinutes);
  const standard = Number.isFinite(raw) ? Math.max(0, Math.min(10080, Math.floor(raw))) : DEFAULT_POST_COOLDOWN_MINUTES;
  if (!userId) return standard;
  try {
    const vip = kurogramVipSettings(guildId, userId);
    if (vip.cooldownEnabled) return Math.max(0, Math.min(10080, Number(vip.cooldownMinutes) || 20));
  } catch {}
  return standard;
}

function getPostCooldownMs(guildId, userId = null) {
  return getPostCooldownMinutes(guildId, userId) * 60 * 1000;
}

function kurogramVipPresentation(guildId, userId) {
  let vip = null;
  try { vip = kurogramVipSettings(guildId, userId); } catch {}
  const saved = vip?.customizationEnabled ? (vip.customization || {}) : {};
  const rawColor = String(saved.kurogramColor || '').trim();
  const color = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? Number.parseInt(rawColor.slice(1), 16) : KUROGRAM_COLOR;
  const banner = vip?.customizationEnabled && /^https?:\/\//i.test(String(saved.kurogramBannerUrl || '')) ? String(saved.kurogramBannerUrl) : null;
  const frames = { sakura:'🌸 Sakura', gold:'👑 Gold', neon:'⚡ Neon', royal:'💜 Royal', minimal:'✦ Minimal' };
  const frame = vip?.customizationEnabled ? String(saved.kurogramFrame || 'sakura') : '';
  return {
    badge:Boolean(vip?.badgeEnabled),
    customization:Boolean(vip?.customizationEnabled),
    color, banner, frame, frameLabel:frames[frame] || (frame ? `✦ ${frame}` : '')
  };
}


/* =========================================================
   COOLDOWN DE POSTAGEM
========================================================= */

function isAdministrator(
  context
) {
  try {
    if (
      context.memberPermissions?.has(
        PermissionFlagsBits.Administrator
      )
    ) {
      return true;
    }

    if (
      context.member?.permissions?.has?.(
        PermissionFlagsBits.Administrator
      )
    ) {
      return true;
    }
  } catch {
    // Se não for possível ler a permissão, aplica o cooldown.
  }

  return false;
}


function getPostCooldownRemaining(
  guildId,
  userId
) {
  const posts =
    getUserPosts(
      guildId,
      userId,
      1
    );

  const lastPost =
    posts?.[0];

  if (
    !lastPost?.created_at
  ) {
    return 0;
  }

  const elapsed =
    Date.now() -
    Number(
      lastPost.created_at
    );

  return Math.max(
    0,
    getPostCooldownMs(guildId, userId) -
    elapsed
  );
}


function formatCooldown(
  milliseconds
) {
  const totalSeconds =
    Math.max(
      1,
      Math.ceil(
        milliseconds /
        1000
      )
    );

  const minutes =
    Math.floor(
      totalSeconds /
      60
    );

  const seconds =
    totalSeconds %
    60;

  if (
    minutes >=
    60
  ) {
    const hours =
      Math.floor(
        minutes /
        60
      );

    const restMinutes =
      minutes %
      60;

    return restMinutes
      ? `${hours}h ${restMinutes}min`
      : `${hours}h`;
  }

  if (
    minutes >
    0
  ) {
    return seconds
      ? `${minutes}min ${seconds}s`
      : `${minutes}min`;
  }

  return `${seconds}s`;
}


/* =========================================================
   CONTA VERIFICADA
========================================================= */

function isKurogramVerified(
  guildId,
  userId
) {

  try {

    return (
      typeof kurogramPlus.isVerified ===
        "function" &&
      kurogramPlus.isVerified(
        guildId,
        userId
      )
    );

  } catch (
    error
  ) {

    console.error(
      "❌ Erro ao consultar verificação do Kurogram:",
      error
    );

    return false;
  }
}


/* =========================================================
   AVATAR
========================================================= */

function getAvatar(
  user,
  size = 512
) {
  return user.displayAvatarURL({
    extension: "png",
    size
  });
}


/* =========================================================
   USERNAME
========================================================= */

function cleanUsername(
  username
) {
  return String(
    username || ""
  )
    .toLowerCase()
    .trim()
    .replace(/^@/, "")
    .replace(
      /[^a-z0-9._]/g,
      ""
    )
    .slice(
      0,
      30
    );
}


function validUsername(
  username
) {
  return /^[a-z0-9._]{2,30}$/.test(
    username
  );
}


/* =========================================================
   AVATAR URL
========================================================= */

function validAvatarUrl(
  url
) {
  if (!url) {
    return true;
  }

  try {
    const parsed =
      new URL(url);

    return (
      parsed.protocol ===
        "http:" ||
      parsed.protocol ===
        "https:"
    );
  } catch {
    return false;
  }
}


/* =========================================================
   TEXTO
========================================================= */

function truncate(
  text,
  max = 1000
) {
  const value =
    String(
      text || ""
    );

  if (
    value.length <= max
  ) {
    return value;
  }

  return (
    value.slice(
      0,
      max - 3
    ) +
    "..."
  );
}


/* =========================================================
   LINKS
========================================================= */

function messageLink(
  guildId,
  channelId,
  messageId
) {
  if (
    !guildId ||
    !channelId ||
    !messageId
  ) {
    return null;
  }

  return (
    "https://discord.com/channels/" +
    `${guildId}/${channelId}/${messageId}`
  );
}


function threadLink(
  guildId,
  threadId
) {
  if (
    !guildId ||
    !threadId
  ) {
    return null;
  }

  return (
    "https://discord.com/channels/" +
    `${guildId}/${threadId}`
  );
}


/* =========================================================
   LINK DE MENSAGEM DO DISCORD
========================================================= */

function parseDiscordMessageLink(
  link
) {
  const value =
    String(
      link || ""
    )
      .trim();

  const match =
    value.match(
      /https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/i
    );

  if (!match) {
    return null;
  }

  return {
    guildId:
      match[1],

    channelId:
      match[2],

    messageId:
      match[3]
  };
}


/* =========================================================
   TÓPICO
========================================================= */

function makeThreadName(
  username,
  postId
) {
  return (
    `Comentários — @${username} • #${postId}`
  )
    .replace(
      /[\r\n\t]/g,
      " "
    )
    .slice(
      0,
      100
    );
}


/* =========================================================
   TIPO DE MÍDIA
========================================================= */

function detectMediaType(
  attachment
) {
  if (!attachment) {
    return null;
  }

  const contentType =
    String(
      attachment.contentType || ""
    )
      .toLowerCase();

  const name =
    String(
      attachment.name || ""
    )
      .toLowerCase();

  if (
    contentType.startsWith(
      "image/"
    ) ||
    /\.(png|jpg|jpeg|gif|webp|bmp|avif)$/i
      .test(name)
  ) {
    return "image";
  }

  if (
    contentType.startsWith(
      "video/"
    ) ||
    /\.(mp4|webm|mov|m4v)$/i
      .test(name)
  ) {
    return "video";
  }

  return null;
}


/* =========================================================
   FOTO DO PUBLICAR
========================================================= */

function getPhotoAttachment(
  interaction
) {
  try {
    const media =
      interaction.options
        .getAttachment(
          "midia",
          false
        );

    if (media) {
      return media;
    }
  } catch {}


  try {
    const image =
      interaction.options
        .getAttachment(
          "imagem",
          false
        );

    if (image) {
      return image;
    }
  } catch {}


  try {
    const subcommand =
      interaction.options.data.find(
        option =>
          option.name ===
          "publicar"
      );

    const option =
      (
        subcommand?.options ||
        []
      )
        .find(
          item =>
            item.name ===
              "midia" ||
            item.name ===
              "imagem"
        );

    if (
      option?.attachment
    ) {
      return option.attachment;
    }

    if (
      option?.value
    ) {
      return (
        interaction.options
          .resolved
          ?.attachments
          ?.get(
            option.value
          ) ||
        null
      );
    }

  } catch {}

  return null;
}


function getExtraMediaAttachments(interaction) {
  const items = [];
  for (const name of ["midia2", "midia3", "midia4", "midia5"]) {
    try {
      const attachment = interaction.options.getAttachment(name, false);
      if (!attachment) continue;
      const type = detectMediaType(attachment);
      if (type !== "image") continue;
      items.push({ url: attachment.url, type, size: attachment.size, name: attachment.name });
    } catch {}
  }
  return items;
}


/* =========================================================
   DISCORD CDN
========================================================= */

function isDiscordCdnUrl(
  url
) {
  try {
    const host =
      new URL(url)
        .hostname
        .toLowerCase();

    return (
      host ===
        "cdn.discordapp.com" ||
      host ===
        "media.discordapp.net" ||
      host.endsWith(
        ".discordapp.com"
      ) ||
      host.endsWith(
        ".discordapp.net"
      )
    );
  } catch {
    return false;
  }
}


/* =========================================================
   VÍDEO URL
========================================================= */

function isVideoUrl(
  url
) {
  if (!url) {
    return false;
  }

  try {
    return /\.(mp4|webm|mov|m4v)$/i
      .test(
        new URL(url)
          .pathname
      );
  } catch {
    return false;
  }
}


function getVideoNameFromUrl(
  url
) {
  try {
    const name =
      new URL(url)
        .pathname
        .split("/")
        .pop();

    if (
      name &&
      /\.(mp4|webm|mov|m4v)$/i
        .test(name)
    ) {
      return decodeURIComponent(
        name
      );
    }

  } catch {}

  return "reel.mp4";
}


function getVideoExtension(
  fileName
) {
  const extension =
    path.extname(
      String(
        fileName || ""
      )
    )
      .toLowerCase();

  if (
    [
      ".mp4",
      ".webm",
      ".mov",
      ".m4v"
    ].includes(
      extension
    )
  ) {
    return extension;
  }

  return ".mp4";
}


/* =========================================================
   EXTENSÃO DE IMAGEM
========================================================= */

function getImageExtension(
  fileName
) {
  const extension =
    path.extname(
      String(
        fileName || ""
      )
    )
      .toLowerCase();

  if (
    [
      ".png",
      ".jpg",
      ".jpeg",
      ".gif",
      ".webp",
      ".bmp",
      ".avif"
    ].includes(
      extension
    )
  ) {
    return extension;
  }

  return ".png";
}


/* =========================================================
   BAIXAR IMAGEM
========================================================= */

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
      "A imagem é muito grande para o Kurogram."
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
      "A imagem é muito grande para o Kurogram."
    );
  }

  const buffer =
    Buffer.from(
      await response.arrayBuffer()
    );

  if (
    buffer.length >
    MAX_IMAGE_BYTES
  ) {
    throw new Error(
      "A imagem é muito grande para o Kurogram."
    );
  }

  return buffer;
}


/* =========================================================
   BAIXAR VÍDEO
========================================================= */

async function downloadVideo(
  url,
  size = null
) {
  if (
    size &&
    size >
      MAX_VIDEO_BYTES
  ) {
    throw new Error(
      "O vídeo é muito grande para o Kurogram."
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
      "Não consegui baixar o vídeo."
    );
  }


  const contentLength =
    Number(
      response.headers.get(
        "content-length"
      ) || 0
    );


  if (
    contentLength >
    MAX_VIDEO_BYTES
  ) {
    throw new Error(
      "O vídeo é muito grande para o Kurogram."
    );
  }


  const buffer =
    Buffer.from(
      await response
        .arrayBuffer()
    );


  if (
    buffer.length >
    MAX_VIDEO_BYTES
  ) {
    throw new Error(
      "O vídeo é muito grande para o Kurogram."
    );
  }


  return buffer;
}


/* =========================================================
   LINK DIRETO DE VÍDEO
========================================================= */

async function getVideoFromDirectUrl(
  url
) {
  if (
    !isDiscordCdnUrl(
      url
    )
  ) {
    throw new Error(
      "O link direto precisa ser um vídeo hospedado no Discord."
    );
  }


  if (
    !isVideoUrl(
      url
    )
  ) {
    throw new Error(
      "Esse link não parece ser um arquivo de vídeo."
    );
  }


  const buffer =
    await downloadVideo(
      url
    );


  return {
    message:
      null,

    attachment: {
      url,

      name:
        getVideoNameFromUrl(
          url
        ),

      size:
        buffer.length
    },

    buffer
  };
}


/* =========================================================
   BUSCAR VÍDEO DA MENSAGEM
========================================================= */

async function getVideoFromMessage(
  interaction,
  link
) {
  const input =
    String(
      link || ""
    )
      .trim();


  /*
  ========================================================
  LINK DIRETO
  ========================================================
  */

  if (
    isDiscordCdnUrl(
      input
    ) &&
    isVideoUrl(
      input
    )
  ) {
    return getVideoFromDirectUrl(
      input
    );
  }


  /*
  ========================================================
  LINK DA MENSAGEM
  ========================================================
  */

  const parsed =
    parseDiscordMessageLink(
      input
    );


  if (!parsed) {
    throw new Error(
      "Use o link da mensagem do Discord ou o link direto do vídeo."
    );
  }


  if (
    parsed.guildId !==
    interaction.guildId
  ) {
    throw new Error(
      "A mensagem precisa ser deste servidor."
    );
  }


  const channel =
    await interaction.client
      .channels
      .fetch(
        parsed.channelId
      )
      .catch(
        () => null
      );


  if (
    !channel ||
    !channel.isTextBased() ||
    !channel.messages
  ) {
    throw new Error(
      "Não consegui acessar o canal dessa mensagem."
    );
  }


  const message =
    await channel.messages
      .fetch(
        parsed.messageId
      )
      .catch(
        () => null
      );


  if (!message) {
    throw new Error(
      "Não consegui encontrar essa mensagem."
    );
  }


  /*
  ========================================================
  ANEXO NORMAL
  ========================================================
  */

  const attachment =
    message.attachments
      .find(
        file =>
          detectMediaType(
            file
          ) ===
          "video"
      );


  if (attachment) {
    let buffer;

    try {
      buffer =
        await downloadVideo(
          attachment.url,
          attachment.size
        );

    } catch (
      error
    ) {

      if (
        !attachment.proxyURL
      ) {
        throw error;
      }

      buffer =
        await downloadVideo(
          attachment.proxyURL,
          attachment.size
        );
    }


    return {
      message,

      attachment: {
        url:
          attachment.url,

        name:
          attachment.name ||
          getVideoNameFromUrl(
            attachment.url
          ),

        size:
          attachment.size ||
          buffer.length
      },

      buffer
    };
  }


  /*
  ========================================================
  LINK NO TEXTO
  ========================================================
  */

  const urls =
    new Set(
      String(
        message.content ||
        ""
      )
        .match(
          /https?:\/\/[^\s<>"')\]]+/gi
        ) ||
        []
    );


  /*
  ========================================================
  LINKS DOS EMBEDS
  ========================================================
  */

  for (
    const embed
    of message.embeds
  ) {
    const candidates = [
      embed.video?.url,
      embed.video?.proxyURL,

      embed.data
        ?.video
        ?.url,

      embed.data
        ?.video
        ?.proxy_url,

      embed.url,
      embed.data?.url
    ];


    for (
      const candidate
      of candidates
    ) {
      if (
        candidate
      ) {
        urls.add(
          candidate
        );
      }
    }
  }


  /*
  ========================================================
  TESTAR URLS
  ========================================================
  */

  for (
    const url
    of urls
  ) {
    if (
      !isVideoUrl(
        url
      )
    ) {
      continue;
    }


    try {
      const buffer =
        await downloadVideo(
          url
        );


      return {
        message,

        attachment: {
          url,

          name:
            getVideoNameFromUrl(
              url
            ),

          size:
            buffer.length
        },

        buffer
      };

    } catch {}
  }


  throw new Error(
    "Essa mensagem não possui um vídeo ou link de vídeo reconhecido."
  );
}


/* =========================================================
   COMPATIBILIDADE DE NOTIFICAÇÃO
========================================================= */

function createNotification(
  ...args
) {
  if (
    typeof db.kurogramCreateNotification ===
    "function"
  ) {
    return db.kurogramCreateNotification(
      ...args
    );
  }


  if (
    typeof db.kurogramAddNotification ===
    "function"
  ) {
    return db.kurogramAddNotification(
      ...args
    );
  }


  return null;
}


/* =========================================================
   NOTIFICAÇÃO DE RESPOSTA A COMENTÁRIO
   - Marca o autor no tópico.
   - Envia DM com link direto para a resposta.
   - Falha de DM nunca impede a publicação da resposta.
========================================================= */

async function notifyCommentReply({
  interaction,
  targetUser,
  targetUserId,
  targetProfile,
  commenterProfile,
  postId,
  thread,
  replyMessage,
  content
}) {
  if (
    !targetUserId ||
    targetUserId === interaction.user.id
  ) {
    return {
      dmSent: false
    };
  }

  const user =
    targetUser ||
    await interaction.client.users
      .fetch(targetUserId)
      .catch(() => null);

  if (
    !user ||
    user.bot
  ) {
    return {
      dmSent: false
    };
  }

  const responderName =
    commenterProfile?.display_name ||
    interaction.user.globalName ||
    interaction.user.username;

  const responderUsername =
    commenterProfile?.username ||
    cleanUsername(interaction.user.username) ||
    "usuario";

  const targetUsername =
    targetProfile?.username ||
    user.username ||
    "usuario";

  const link =
    messageLink(
      interaction.guildId,
      thread?.id,
      replyMessage?.id
    );

  const guildName =
    interaction.guild?.name ||
    "este servidor";

  const embed =
    new EmbedBuilder()
      .setColor(KUROGRAM_COLOR)
      .setTitle("💬 Responderam seu comentário")
      .setDescription(
        [
          `**${responderName}** (@${responderUsername}) respondeu ao seu comentário no Kurogram.`,
          "",
          `> ${truncate(content, 700)}`
        ].join("\n")
      )
      .setFooter({
        text: `${guildName} • Post #${postId} • @${targetUsername}`
      })
      .setTimestamp();

  const payload = {
    embeds: [embed],
    allowedMentions: {
      parse: []
    }
  };

  if (
    link
  ) {
    payload.components = [
      new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setLabel("Abrir resposta")
            .setEmoji("💬")
            .setStyle(ButtonStyle.Link)
            .setURL(link)
        )
    ];
  }

  const dmSent =
    await user
      .send(payload)
      .then(() => true)
      .catch(() => false);

  return {
    dmSent
  };
}


/* =========================================================
   POSTS DO USUÁRIO
========================================================= */

function getUserPosts(
  guildId,
  userId,
  limit
) {
  if (
    typeof db.kurogramGetUserPosts ===
    "function"
  ) {
    const owned = db.kurogramGetUserPosts(
      guildId,
      userId,
      limit
    );
    let collaborative = [];
    try {
      collaborative = kurogramNext.db.prepare(`SELECT p.* FROM kurogram_collaborators c JOIN kurogram_posts p ON p.id=c.post_id AND p.guild_id=c.guild_id WHERE c.guild_id=? AND c.user_id=? AND c.accepted=1 ORDER BY p.created_at DESC LIMIT ?`).all(String(guildId),String(userId),Number(limit)||25);
    } catch {}
    return [...owned, ...collaborative].filter((post,index,all)=>all.findIndex(item=>Number(item.id)===Number(post.id))===index).sort((a,b)=>Number(b.created_at||0)-Number(a.created_at||0)).slice(0,Number(limit)||25);
  }


  if (
    typeof db.kurogramGetPostsByUser ===
    "function"
  ) {
    return db.kurogramGetPostsByUser(
      guildId,
      userId,
      limit
    );
  }


  return [];
}


/* =========================================================
   PERFIL
========================================================= */

function getProfileOrCreate(
  guildId,
  user
) {
  let profile =
    db.kurogramGetProfile(
      guildId,
      user.id
    );


  if (profile) {
    return profile;
  }


  let username =
    cleanUsername(
      user.username
    );


  if (
    !validUsername(
      username
    )
  ) {
    username =
      `user${user.id.slice(-6)}`;
  }


  profile =
    db.kurogramCreateProfile(
      guildId,
      user.id,
      username,
      getAvatar(
        user
      )
    );


  if (profile) {
    return profile;
  }


  const fallback =
    `${username.slice(0, 23)}_${user.id.slice(-6)}`;


  return (
    db.kurogramCreateProfile(
      guildId,
      user.id,
      fallback,
      getAvatar(
        user
      )
    ) ||
    db.kurogramGetProfile(
      guildId,
      user.id
    )
  );
}


/* =========================================================
   EMBED DO PERFIL
========================================================= */

function buildProfileEmbed(
  guildId,
  target
) {
  const profile = getProfileOrCreate(guildId, target);
  const followers = typeof db.kurogramCountDisplayedFollowers === "function"
    ? db.kurogramCountDisplayedFollowers(guildId, target.id)
    : db.kurogramCountFollowers(guildId, target.id);
  const following = db.kurogramCountFollowing(guildId, target.id);
  const posts = db.kurogramCountPosts(guildId, target.id);
  const likes = typeof db.kurogramCountDisplayedReceivedLikes === "function"
    ? db.kurogramCountDisplayedReceivedLikes(guildId, target.id)
    : (typeof db.kurogramCountReceivedLikes === "function" ? db.kurogramCountReceivedLikes(guildId, target.id) : 0);
  const username = profile?.username || cleanUsername(target.username);
  const displayName = profile?.display_name || target.username;
  const verified = isKurogramVerified(guildId, target.id);
  const bio = profile?.bio || "Nenhuma biografia definida.";
  const avatar = profile?.avatar_url || getAvatar(target);
  const vipStyle = kurogramVipPresentation(guildId, target.id);
  const vipBadge = vipStyle.badge ? " 💎" : "";
  const frameLine = vipStyle.customization && vipStyle.frameLabel ? `\n🌸 **Estilo VIP:** ${vipStyle.frameLabel}` : "";
  const meta = kurogramNext.getProfileMeta(guildId, target.id);
  const note = kurogramNext.getActiveNote(guildId, target.id);
  const pinned = kurogramNext.getPinnedPosts(guildId, target.id);
  const themeColors = { default:vipStyle.color, sakura:0xF3A6C8, dark:0x23272A, neon:0x9B5DE5, minimal:0xAAB2BD };
  const profileColor = vipStyle.customization ? vipStyle.color : (themeColors[meta.theme] || vipStyle.color);
  const extras = [
    meta.pronouns ? `🪪 **Pronomes:** ${meta.pronouns}` : null,
    meta.status_text ? `💭 **Status:** ${meta.status_text}` : null,
    meta.location_text ? `📍 **Local RP:** ${meta.location_text}` : null,
    meta.music_url ? `🎵 **Música:** ${meta.music_url}` : null,
    note ? `📝 **Nota:** ${note.content}` : null,
    meta.privacy === 'private' ? '🔒 **Perfil privado**' : null,
    pinned.length ? `📌 **Fixados:** ${pinned.map(item => `#${item.id}`).join(', ')}` : null
  ].filter(Boolean).join('\n');

  const embed = new EmbedBuilder()
    .setColor(profileColor)
    .setAuthor({ name: `Kurogram${vipStyle.badge ? " • VIP" : ""}`, iconURL: avatar })
    .setThumbnail(avatar)
    .setTitle(`✦ ${verified ? "☑️ " : ""}@${username}${vipBadge}`)
    .setDescription(
      `## ${displayName}${verified ? " ☑️" : ""}${vipBadge}\n` +
      `${verified ? "☑️ Verificado • " : ""}${vipStyle.badge ? "💎 VIP • " : ""}*@${username}*${frameLine}\n\n` +
      `${bio}${extras ? `\n\n${extras}` : ''}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📸 **${posts}** publicações\n` +
      `💗 **${likes}** likes recebidos\n` +
      `👥 **${followers}** seguidores\n` +
      `➕ **${following}** seguindo`
    )
    .setFooter({ text: `Kurogram${vipStyle.badge ? " • VIP" : ""} • Gakuran RP` })
    .setTimestamp();
  if (vipStyle.banner) embed.setImage(vipStyle.banner);
  return embed;
}


/* =========================================================
   BOTÕES PERFIL
========================================================= */

function buildProfileButtons(
  guildId,
  viewerId,
  targetId
) {
  const row =
    new ActionRowBuilder();


  if (
    viewerId ===
    targetId
  ) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(
          "kurogram_edit_profile"
        )
        .setLabel(
          "Editar perfil"
        )
        .setEmoji(
          "✏️"
        )
        .setStyle(
          ButtonStyle.Primary
        )
    );

  } else {

    const following =
      db.kurogramIsFollowing(
        guildId,
        viewerId,
        targetId
      );


    row.addComponents(
      new ButtonBuilder()
        .setCustomId(
          `kurogram_follow_${targetId}`
        )
        .setLabel(
          following
            ?
              "Seguindo"
            :
              "Seguir"
        )
        .setEmoji(
          following
            ?
              "✅"
            :
              "➕"
        )
        .setStyle(
          following
            ?
              ButtonStyle.Secondary
            :
              ButtonStyle.Primary
        )
    );
  }


  row.addComponents(
    new ButtonBuilder()
      .setCustomId(
        `kurogram_posts_${targetId}`
      )
      .setLabel(
        "Publicações"
      )
      .setEmoji(
        "📸"
      )
      .setStyle(
        ButtonStyle.Secondary
      )
  );

  if (viewerId !== targetId) {
    row.addComponents(new ButtonBuilder().setCustomId(`kurogram_profilereport_${targetId}`).setLabel("Denunciar").setEmoji("🚩").setStyle(ButtonStyle.Secondary));
  }

  return row;
}


/* =========================================================
   CONTADORES DO POST
========================================================= */

function postStats(
  guildId,
  post
) {
  return {
    likes:
      typeof db.kurogramCountDisplayedLikes ===
      "function"
        ?
          db.kurogramCountDisplayedLikes(
            guildId,
            post.id
          )
        :
          db.kurogramCountLikes(
            guildId,
            post.id
          ),

    dislikes:
      typeof db.kurogramCountDislikes ===
      "function"
        ?
          db.kurogramCountDislikes(
            guildId,
            post.id
          )
        :
          0,

    reposts:
      typeof db.kurogramCountReposts ===
      "function"
        ?
          db.kurogramCountReposts(
            guildId,
            post.id
          )
        :
          0,

    tags:
      typeof db.kurogramGetTags ===
      "function"
        ?
          db.kurogramGetTags(
            guildId,
            post.id
          )
        :
          []
  };
}


/* =========================================================
   AUTOR DO POST ORIGINAL
========================================================= */

function getOriginalRepostUsername(
  guildId,
  post
) {
  if (
    !post.repost_of
  ) {
    return null;
  }


  const original =
    db.kurogramGetPost(
      guildId,
      post.repost_of
    );


  if (!original) {
    return null;
  }


  return (
    db.kurogramGetProfile(
      guildId,
      original.user_id
    )
      ?.username ||
    "usuario"
  );
}


/* =========================================================
   BOTÕES DO POST
========================================================= */

function buildPostActionRows(guildId, post) {
  const { likes, dislikes, reposts } = postStats(guildId, post);
  const comments = typeof db.kurogramCountComments === "function"
    ? db.kurogramCountComments(guildId, post.id)
    : 0;

  // Reacoes em uma linha; publicar comentarios e abrir Mais opcoes na outra.
  // Nao passa do limite de cinco botoes por linha do Discord.
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`kurogram_like_${post.id}`).setLabel(String(likes)).setEmoji("💗").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`kurogram_dislike_${post.id}`).setLabel(String(dislikes)).setEmoji("👎").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`kurogram_repost_${post.id}`).setLabel(String(reposts)).setEmoji("🔁").setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`kurogram_comment_${post.id}`).setLabel("Comentar").setEmoji("💬").setStyle(ButtonStyle.Primary)
  );

  const commentsUrl = threadLink(guildId, post.thread_id);
  if (commentsUrl) {
    row2.addComponents(
      new ButtonBuilder().setLabel(`Comentários (${comments})`).setEmoji("📖").setStyle(ButtonStyle.Link).setURL(commentsUrl)
    );
  } else {
    row2.addComponents(
      new ButtonBuilder().setCustomId(`kurogram_comments_${post.id}`).setLabel(`Comentários (${comments})`).setEmoji("📖").setStyle(ButtonStyle.Secondary)
    );
  }

  // Mesmo texto do botao do rascunho; mostra as acoes em menu privado.
  row2.addComponents(
    new ButtonBuilder().setCustomId(`kurogram_post_more_${post.id}`).setLabel("••• Mais opções").setStyle(ButtonStyle.Secondary)
  );

  return [row1, row2];
}

/** Menu privado: reutiliza os handlers de ações já presentes no Kurogram. */
function buildPostMoreMenu(guildId, post) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`kurogram_author_${post.id}`).setLabel("Ver autor").setEmoji("👤").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`kurogram_save_${post.id}`).setLabel("Salvar").setEmoji("🔖").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`kurogram_report_${post.id}`).setLabel("Denunciar").setEmoji("🚩").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`kurogram_collab_${post.id}`).setLabel("Colab").setEmoji("🤝").setStyle(ButtonStyle.Secondary)
  );
  const shareUrl = messageLink(guildId, post.channel_id, post.message_id);
  // Mensagens ainda não publicadas não possuem link de compartilhamento.
  row.addComponents(shareUrl
    ? new ButtonBuilder().setLabel("Compartilhar").setEmoji("📤").setStyle(ButtonStyle.Link).setURL(shareUrl)
    : new ButtonBuilder().setCustomId(`kurogram_share_unavailable_${post.id}`).setLabel("Compartilhar").setEmoji("📤").setStyle(ButtonStyle.Secondary).setDisabled(true)
  );
  return [row];
}


/* =========================================================
   REFERÊNCIA DA MÍDIA NO CARD
========================================================= */

function resolveMediaRef(
  post,
  message = null,
  override = null
) {
  /*
  Components V2 renderiza a mídia de forma mais estável
  quando o card aponta para attachment://arquivo e o
  anexo existente é explicitamente preservado no edit.
  */
  if (
    message
      ?.attachments
      ?.size
  ) {
    const attachment =
      message.attachments
        .find(
          item =>
            detectMediaType(
              item
            ) ===
            (
              post.media_type ||
              "image"
            )
        ) ||
      message.attachments
        .first();


    if (
      attachment?.name
    ) {
      return (
        `attachment://${attachment.name}`
      );
    }
  }


  if (
    override
  ) {
    return override;
  }


  return (
    post.image_url ||
    null
  );
}


/* =========================================================
   NOVO CARD DO KUROGRAM
   COMPONENTS V2
========================================================= */


// NEXORA_CAROUSEL_POST_FIX_2026: uma imagem por vez, com navegacao nas publicacoes.
function getPostCarouselSources(guildId, post, message = null, firstMediaRef = null) {
  const stored = kurogramNext.getPostMedia(guildId, post.id) || [];
  const attachments = message?.attachments?.values
    ? [...message.attachments.values()]
    : [];
  const findAttachment = (index) => {
    const filenamePattern = index === 0
      ? new RegExp('^kurogram-(?:photo|reel)-' + post.id + '\\.(?:png|jpe?g|webp|gif|avif|bmp|mp4|webm|mov|m4v)$', 'i')
      : new RegExp('^kurogram-photo-' + post.id + '-' + (index + 1) + '\\.(?:png|jpe?g|webp|gif|avif|bmp)$', 'i');
    return attachments.find(file => filenamePattern.test(String(file.name || ''))) || null;
  };
  const media = stored.length ? stored.slice(0, 5) : [{
    media_url: firstMediaRef || post.image_url || null,
    media_type: post.media_type || 'image'
  }];
  return media.map((item, index) => {
    const attachment = findAttachment(index);
    return {
      type: item.media_type || 'image',
      url: attachment?.name
        ? 'attachment://' + attachment.name
        : (index === 0 && firstMediaRef ? firstMediaRef : item.media_url)
    };
  }).filter(item => item.url);
}

function getPostCarouselPage(message, postId) {
  const stack = [...(message?.components || [])];
  while (stack.length) {
    const component = stack.pop();
    if (!component) continue;
    let data = component;
    try { if (typeof component.toJSON === 'function') data = component.toJSON(); }
    catch { data = component.data || component; }
    const customId = data?.custom_id || data?.customId || data?.data?.custom_id || '';
    const match = /^kurogram_carousel_(?:prev|next|counter)_(\d+)_(\d+)$/.exec(customId);
    if (match && Number(match[1]) === Number(postId)) return Number(match[2]);
    if (Array.isArray(data?.components)) stack.push(...data.components);
  }
  return 0;
}


function buildPostContainer(guildId, post, mediaRef = null, pageIndex = 0, sourceMessage = null) {
  const profile = db.kurogramGetProfile(guildId, post.user_id);
  const entity = kurogramNext.getPostEntity(guildId, post.id);
  const username = entity?.username || profile?.username || "usuario";
  const displayName = entity?.name || profile?.display_name || username;
  const verified = Boolean(entity?.verified) || isKurogramVerified(guildId, post.user_id);
  const avatar = entity?.logo_url || profile?.avatar_url || null;
  const mediaType = post.media_type || "image";
  const { likes, dislikes, reposts, tags } = postStats(guildId, post);
  const vipStyle = kurogramVipPresentation(guildId, post.user_id);
  const vipBadge = vipStyle.badge ? " 💎 VIP" : "";
  const frameText = vipStyle.customization && vipStyle.frameLabel ? ` • ${vipStyle.frameLabel}` : "";

  const container = new ContainerBuilder().setAccentColor(vipStyle.color);
  const headerText = new TextDisplayBuilder().setContent(
    `### ✦ Kurogram • ${verified ? "☑️ " : ""}@${username}${vipBadge}\n` +
    `## ${displayName}${verified ? " ☑️" : ""}${vipStyle.badge ? " 💎" : ""}\n` +
    `${verified ? "-# ☑️ Conta verificada • " : "-# "}${vipStyle.badge ? "💎 VIP • " : ""}@${username}${frameText}`
  );

  if (avatar) {
    container.addSectionComponents(new SectionBuilder().addTextDisplayComponents(headerText).setThumbnailAccessory(
      new ThumbnailBuilder().setURL(avatar).setDescription(`Foto de @${username}`)
    ));
  } else container.addTextDisplayComponents(headerText);

  // NEXORA_RESTORE_PUBLIC_CAROUSEL_2026: uma imagem por vez na propria publicacao.
  const mediaItems = getPostCarouselSources(guildId, post, sourceMessage, mediaRef);
  const page = Math.max(0, Math.min(mediaItems.length - 1, Number(pageIndex) || 0));
  if (mediaItems.length) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder()
        .setURL(mediaItems[page].url)
        .setDescription((mediaItems[page].type === 'video' ? 'Vídeo' : 'Foto') + ' ' + (page + 1) + ' de ' + mediaItems.length + ' de @' + username)
    ));
  }
  // Uma imagem de cada vez, com botoes abaixo (sem mosaico).
  if (mediaItems.length > 1) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('kurogram_carousel_prev_' + post.id + '_' + page)
        .setLabel('Anterior').setEmoji('⬅️').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId('kurogram_carousel_counter_' + post.id + '_' + page)
        .setLabel((page + 1) + ' / ' + mediaItems.length).setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder().setCustomId('kurogram_carousel_next_' + post.id + '_' + page)
        .setLabel('Próxima').setEmoji('➡️').setStyle(ButtonStyle.Secondary).setDisabled(page === mediaItems.length - 1)
    ));
  }

  const lines = [];
  if (entity) lines.push(`🏫 **Perfil oficial • ${entity.entity_type}**`);
  const originalUsername = getOriginalRepostUsername(guildId, post);
  if (post.repost_of) lines.push(originalUsername ? `🔁 **Republicação de @${originalUsername}**` : "🔁 **Republicação**");
  if (post.caption) lines.push(truncate(post.caption, 1500));
  // NEXORA_CLASSIC_LOCATION_CARD
  const postLocation = typeof kurogramNext.getPostLocation === 'function' ? String(kurogramNext.getPostLocation(guildId, post.id) || '') : '';
  if (postLocation) lines.push('📍 **Local:** ' + postLocation.replace(/[@\x60*<>]/g, ''));
  if (tags.length) lines.push(`🏷️ **Com:** ${tags.map(tag => `<@${tag.user_id}>`).join(" ")}`);
  const collaborators = kurogramNext.getCollaborators(guildId, post.id).filter(item => Number(item.accepted) === 1);
  if (collaborators.length) lines.push(`🤝 **Colaboração:** ${collaborators.map(item => `<@${item.user_id}>`).join(" ")}`);
  if (mediaType === "video") lines.push("🎬 **REEL**");
  if (!lines.length) lines.push("-# Publicação no Kurogram");

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(lines.join("\n\n")),
    new TextDisplayBuilder().setContent(`-# 💗 ${likes}  •  👎 ${dislikes}  •  🔁 ${reposts}  •  Post #${post.id}${vipStyle.badge ? " • 💎 VIP" : ""}`)
  );
  container.addActionRowComponents(...buildPostActionRows(guildId, post));
  return container;
}


/* =========================================================
   EMBED ANTIGO
   SÓ PARA COMPATIBILIDADE
========================================================= */

function buildLegacyPostEmbed(
  guildId,
  post
) {
  const profile =
    db.kurogramGetProfile(
      guildId,
      post.user_id
    );


  const username =
    profile?.username ||
    "usuario";


  const displayName =
    profile?.display_name ||
    username;


  const verified =
    isKurogramVerified(
      guildId,
      post.user_id
    );


  const avatar =
    profile?.avatar_url ||
    undefined;


  const vipStyle =
    kurogramVipPresentation(
      guildId,
      post.user_id
    );


  const mediaType =
    post.media_type ||
    "image";


  const {
    likes,
    dislikes,
    reposts,
    tags
  } =
    postStats(
      guildId,
      post
    );


  let description =
    `## ${displayName}${verified ? " ☑️" : ""}${vipStyle.badge ? " 💎" : ""}\n` +
    `${verified ? "☑️ Verificado • " : ""}${vipStyle.badge ? "💎 VIP • " : ""}*@${username}*${vipStyle.customization && vipStyle.frameLabel ? `\n🌸 ${vipStyle.frameLabel}` : ""}`;


  const originalUsername =
    getOriginalRepostUsername(
      guildId,
      post
    );


  if (
    post.repost_of
  ) {
    description +=
      originalUsername
        ?
          `\n\n🔁 **Republicação de @${originalUsername}**`
        :
          "\n\n🔁 **Republicação**";
  }


  if (
    post.caption
  ) {
    description +=
      `\n\n${truncate(
        post.caption,
        1500
      )}`;
  }


  if (
    tags.length
  ) {
    description +=
      `\n\n🏷️ **Com:** ${tags
        .map(
          tag =>
            `<@${tag.user_id}>`
        )
        .join(" ")}`;
  }


  if (
    mediaType ===
    "video"
  ) {
    description +=
      "\n\n🎬 **REEL**";
  }


  const embed =
    new EmbedBuilder()
      .setColor(
        vipStyle.color
      )
      .setAuthor({
        name:
          `Kurogram${vipStyle.badge ? " • VIP" : ""} • ${verified ? "☑️ " : ""}@${username}`,

        iconURL:
          avatar
      })
      .setDescription(
        description
      )
      .setFooter({
        text:
          `💗 ${likes}  •  ` +
          `👎 ${dislikes}  •  ` +
          `🔁 ${reposts}  •  ` +
          `Post #${post.id}`
      })
      .setTimestamp(
        post.created_at
      );


  if (
    mediaType ===
      "image" &&
    post.image_url
  ) {
    embed.setImage(
      post.image_url
    );
  }


  return embed;
}


/* =========================================================
   VER SE MENSAGEM É COMPONENTS V2
========================================================= */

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


/* =========================================================
   PRESERVAR ANEXOS EM EDIÇÕES
========================================================= */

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


/* =========================================================
   ATUALIZAR POST PELO BOTÃO
========================================================= */

async function refreshInteractionPost(
  interaction,
  post
) {
  if (
    isComponentsV2Message(
      interaction.message
    )
  ) {
    return interaction.update({
      attachments:
        retainedAttachments(
          interaction.message
        ),

      components: [
        buildPostContainer(
          interaction.guildId,
          post,
          resolveMediaRef(
            post,
            interaction.message
          ),
          getPostCarouselPage(interaction.message, post.id),
          interaction.message
        )
      ]
    });
  }


  return interaction.update({
    embeds: [
      buildLegacyPostEmbed(
        interaction.guildId,
        post
      )
    ],

    components:
      buildPostActionRows(
        interaction.guildId,
        post
      )
  });
}


/* =========================================================
   ATUALIZAR POST POR MESSAGE.EDIT
========================================================= */

async function refreshMessagePost(
  message,
  guildId,
  post
) {
  if (
    isComponentsV2Message(
      message
    )
  ) {
    return message.edit({
      attachments:
        retainedAttachments(
          message
        ),

      components: [
        buildPostContainer(
          guildId,
          post,
          resolveMediaRef(
            post,
            message
          ),
          getPostCarouselPage(message, post.id),
          message
        )
      ]
    });
  }


  return message.edit({
    embeds: [
      buildLegacyPostEmbed(
        guildId,
        post
      )
    ],

    components:
      buildPostActionRows(
        guildId,
        post
      )
  });
}


/* =========================================================
   CANAL KUROGRAM
========================================================= */

async function getKurogramChannel(
  client,
  guildId,
  preferredChannelId = null
) {
  const primaryChannelId =
    getChannelId(
      guildId,
      "social",
      KUROGRAM_CHANNEL_ID
    );

  const extraChannelId =
    getChannelId(
      guildId,
      "social_extra",
      KUROGRAM_EXTRA_CHANNEL_ID
    );

  const allowedChannelIds = [
    primaryChannelId,
    extraChannelId
  ].filter(Boolean);

  const channelId =
    allowedChannelIds.includes(
      preferredChannelId
    )
      ? preferredChannelId
      : primaryChannelId;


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
      "Não foi possível publicar: configure um canal válido em /customizarbot → Canais → Rede social e dê ao Nexora permissão de Ver canal, Enviar mensagens e Anexar arquivos."
    );
  }


  if (
    channel.guildId &&
    channel.guildId !==
      guildId
  ) {
    throw new Error(
      "O canal configurado pertence a outro servidor."
    );
  }


  return channel;
}



/* =========================================================
   RECUPERAÇÃO DE POSTS ÓRFÃOS
   - Um post pode continuar visível no Discord depois de uma
     troca/reset do banco.
   - Usuários comuns apenas recebem o link encontrado.
   - Ferramentas administrativas podem reindexar o registro.
========================================================= */

function serializeMessageComponents(message) {
  try {
    return (message?.components || []).map(component =>
      typeof component?.toJSON === "function" ? component.toJSON() : component
    );
  } catch {
    return [];
  }
}

function collectComponentStrings(value, keyFilter = null, out = []) {
  if (value === null || value === undefined) return out;
  if (typeof value === "string") {
    if (!keyFilter) out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectComponentStrings(item, keyFilter, out);
    return out;
  }
  if (typeof value !== "object") return out;

  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") {
      if (!keyFilter || keyFilter.has(key)) out.push(item);
    } else {
      collectComponentStrings(item, keyFilter, out);
    }
  }
  return out;
}

function discordMessageContainsPostId(message, postId) {
  const serialized = serializeMessageComponents(message);
  const strings = collectComponentStrings(serialized, null, []);
  const id = String(postId);
  return strings.some(value =>
    value.includes(`Post #${id}`) ||
    value === `kurogram_like_${id}` ||
    value === `kurogram_dislike_${id}` ||
    value === `kurogram_repost_${id}` ||
    value === `kurogram_comment_${id}` ||
    value === `kurogram_comments_${id}` ||
    value === `kurogram_author_${id}`
  );
}

async function findDiscordPostMessageById(
  client,
  guildId,
  postId,
  { preferredChannelId = null, maxMessages = 500 } = {}
) {
  const primary = getChannelId(guildId, "social", KUROGRAM_CHANNEL_ID);
  const extra = getChannelId(guildId, "social_extra", KUROGRAM_EXTRA_CHANNEL_ID);
  const channelIds = [...new Set([preferredChannelId, primary, extra].filter(Boolean))];
  const safeMax = Math.max(100, Math.min(1500, Number(maxMessages) || 500));

  for (const channelId of channelIds) {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased?.() || !channel.messages?.fetch) continue;
    if (channel.guildId && String(channel.guildId) !== String(guildId)) continue;

    let before = null;
    let scanned = 0;
    while (scanned < safeMax) {
      const limit = Math.min(100, safeMax - scanned);
      const batch = await channel.messages.fetch({ limit, ...(before ? { before } : {}) }).catch(() => null);
      if (!batch?.size) break;

      for (const message of batch.values()) {
        if (discordMessageContainsPostId(message, postId)) return message;
      }

      scanned += batch.size;
      before = batch.last()?.id || null;
      if (batch.size < limit || !before) break;
    }
  }

  return null;
}

function parseRecoveredPostMessage(message, guildId, postId) {
  const serialized = serializeMessageComponents(message);
  const contents = collectComponentStrings(serialized, new Set(["content"]), []);
  const header = contents.find(text => /@[^\s]+/.test(text) && /Kurogram|Instagram/i.test(text)) || contents[0] || "";
  const usernameMatch = header.match(/@([a-zA-Z0-9._-]{2,32})/);
  const username = usernameMatch?.[1] || null;
  const profile = username && typeof db.kurogramGetProfileByUsername === "function"
    ? db.kurogramGetProfileByUsername(guildId, username)
    : null;

  const bodyBlock = contents.find(text =>
    text !== header &&
    !text.includes(`Post #${postId}`) &&
    !/^\s*-#\s*💗/.test(text)
  ) || "";

  const caption = bodyBlock
    .split("\n")
    .filter(line => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (/^🔁\s*\*\*/.test(trimmed)) return false;
      if (/^🏷️\s*\*\*/.test(trimmed)) return false;
      if (/^🎬\s*\*\*REEL\*\*/.test(trimmed)) return false;
      if (/^-#\s*Publicação no Kurogram/i.test(trimmed)) return false;
      return true;
    })
    .join("\n")
    .trim();

  const attachment = message.attachments?.first?.() || null;
  const contentType = String(attachment?.contentType || attachment?.content_type || "").toLowerCase();
  const fileName = String(attachment?.name || "").toLowerCase();
  const mediaType = contentType.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(fileName)
    ? "video"
    : "image";
  const imageUrl = attachment?.url || attachment?.proxyURL || null;

  return {
    profile,
    username,
    caption,
    mediaType,
    imageUrl,
    channelId: message.channelId || message.channel?.id || null,
    messageId: message.id,
    threadId: message.thread?.id || null,
    createdAt: message.createdTimestamp || Date.now()
  };
}

async function recoverPostById(
  client,
  guildId,
  postId,
  { preferredChannelId = null, maxMessages = 500 } = {}
) {
  const current = db.kurogramGetPost(guildId, postId);
  if (current) return { post: current, recovered: false, alreadyIndexed: true, message: null };

  const elsewhere = typeof db.kurogramGetPostAnyGuild === "function"
    ? db.kurogramGetPostAnyGuild(postId)
    : null;
  if (elsewhere && String(elsewhere.guild_id) !== String(guildId)) {
    return { post: null, recovered: false, reason: "other_guild", message: null };
  }

  const message = await findDiscordPostMessageById(client, guildId, postId, {
    preferredChannelId,
    maxMessages
  });
  if (!message) return { post: null, recovered: false, reason: "not_found", message: null };

  const parsed = parseRecoveredPostMessage(message, guildId, postId);
  if (!parsed.profile) {
    return {
      post: null,
      recovered: false,
      reason: "profile_missing",
      username: parsed.username,
      message
    };
  }
  if (!parsed.imageUrl) {
    return {
      post: null,
      recovered: false,
      reason: "media_missing",
      username: parsed.username,
      message
    };
  }

  if (typeof db.kurogramRecoverPost !== "function") {
    return { post: null, recovered: false, reason: "recovery_unavailable", message };
  }

  const post = db.kurogramRecoverPost({
    guildId,
    postId,
    userId: parsed.profile.user_id,
    imageUrl: parsed.imageUrl,
    caption: parsed.caption,
    mediaType: parsed.mediaType,
    channelId: parsed.channelId,
    messageId: parsed.messageId,
    threadId: parsed.threadId,
    createdAt: parsed.createdAt
  });

  console.warn(`♻️ Kurogram: Post #${postId} reindexado a partir da mensagem ${parsed.messageId}.`);
  return { post, recovered: true, message, username: parsed.username };
}

/* =========================================================
   TÓPICO DE COMENTÁRIOS
========================================================= */

async function createCommentsThread(
  message,
  profile,
  postId
) {
  try {

    const thread =
      await message.startThread({
        name:
          makeThreadName(
            profile.username,
            postId
          ),

        autoArchiveDuration:
          ThreadAutoArchiveDuration.OneDay,

        reason:
          `Comentários do Kurogram • Post #${postId}`
      });


    /*
    O tópico fica limpo.
    Os comentários são enviados como cards pelo bot.
    */
    return thread;

  } catch (
    error
  ) {

    console.error(
      "❌ Erro ao criar tópico:",
      error
    );

    return null;
  }
}


/* =========================================================
   PUBLICAR POST
========================================================= */

async function publishPost(
  context,
  {
    owner,
    mediaUrl,
    mediaType,
    caption = "",
    repostOf = null,
    taggedUsers = [],
    videoBuffer = null,
    videoFileName = null,
    imageSize = null,
    imageFileName = null,
    extraMedia = [],
    location = "",
    skipCooldown = false
  }
) {
  const guildId =
    context.guildId;


  /*
  ========================================================
  COOLDOWN DE 1 HORA

  Administradores do Discord são imunes.
  Vale para foto, Reel e repost, pois todos passam
  por publishPost().
  ========================================================
  */

  if (
    !skipCooldown &&
    !isAdministrator(
      context
    )
  ) {
    const remaining =
      getPostCooldownRemaining(
        guildId,
        owner.id
      );

    if (
      remaining >
      0
    ) {
      throw new Error(
        "Você precisa esperar **" +
        formatCooldown(
          remaining
        ) +
        "** para publicar novamente no Kurogram.\n\n" +
        `⏳ O cooldown entre postagens é de **${formatCooldown(getPostCooldownMs(guildId, owner.id))}**.`
      );
    }
  }


  const profile =
    getProfileOrCreate(
      guildId,
      owner
    );


  const moderation = kurogramNext.moderateText(guildId, owner.id, caption);
  if (!moderation.ok) {
    throw new Error(moderation.reason || "Conteúdo bloqueado pela moderação do Kurogram.");
  }

  const postId =
    db.kurogramCreatePost(
      guildId,
      owner.id,
      mediaUrl,
      caption,
      mediaType,
      repostOf
    );


  try {
    if (typeof kurogramNext.setPostLocation === "function") {
      kurogramNext.setPostLocation(guildId, postId, String(location || "").slice(0, 100));
    }
    kurogramNext.setPostMedia(guildId, postId, [
      { url: mediaUrl, type: mediaType },
      ...Array.isArray(extraMedia) ? extraMedia : []
    ]);

    /*
    ========================================================
    MARCAÇÕES
    ========================================================
    */

    for (
      const user
      of taggedUsers
    ) {
      if (
        !user ||
        user.bot ||
        user.id ===
          owner.id
      ) {
        continue;
      }


      if (
        typeof db.kurogramAddTag ===
        "function"
      ) {
        db.kurogramAddTag(
          guildId,
          postId,
          user.id
        );
      }


      createNotification(
        guildId,
        user.id,
        "tag",
        owner.id,
        postId,
        `Você foi marcado por @${profile.username}.`
      );
    }


    let post =
      db.kurogramGetPost(
        guildId,
        postId
      );


    const channel =
      await getKurogramChannel(
        context.client,
        guildId,
        context.channelId
      );


    /*
    ========================================================
    COMPONENTS V2
    ========================================================
    */

    const payload = {
      flags:
        MessageFlags.IsComponentsV2
    };


    let mediaRef =
      mediaUrl;


    /*
    ========================================================
    MÍDIA COMO ANEXO INTERNO
    ========================================================
    */

    if (
      mediaType ===
      "image"
    ) {
      const imageBuffer =
        await downloadImage(
          mediaUrl,
          imageSize
        );

      const extension =
        getImageExtension(
          imageFileName
        );

      const fileName =
        `kurogram-photo-${postId}${extension}`;

      payload.files = [
        new AttachmentBuilder(
          imageBuffer,
          {
            name:
              fileName
          }
        )
      ];

      mediaRef =
        `attachment://${fileName}`;
    }



    if (mediaType === "image" && extraMedia.length) {
      for (const [index, item] of extraMedia.slice(0, 4).entries()) {
        const imageBuffer = await downloadImage(item.url, item.size);
        const extension = getImageExtension(item.name);
        payload.files ||= [];
        payload.files.push(new AttachmentBuilder(imageBuffer, {
          name: `kurogram-photo-${postId}-${index + 2}${extension}`
        }));
      }
    }

    if (
      mediaType ===
      "video"
    ) {
      if (
        !videoBuffer
      ) {
        throw new Error(
          "Não consegui carregar o vídeo do Reel."
        );
      }

      const extension =
        getVideoExtension(
          videoFileName
        );

      const fileName =
        `kurogram-reel-${postId}${extension}`;

      payload.files = [
        new AttachmentBuilder(
          videoBuffer,
          {
            name:
              fileName
          }
        )
      ];

      mediaRef =
        `attachment://${fileName}`;
    }


    /*
    ========================================================
    CARD
    ========================================================
    */

    payload.components = [
      buildPostContainer(
        guildId,
        post,
        mediaRef
      )
    ];


    const message =
      await channel.send(
        payload
      );


    /*
    ========================================================
    COMENTÁRIOS
    ========================================================
    */

    const thread =
      await createCommentsThread(
        message,
        profile,
        postId
      );


    /*
    ========================================================
    SALVAR IDS DO DISCORD
    ========================================================
    */

    if (
      typeof db.kurogramSetPostDiscordData ===
      "function"
    ) {
      db.kurogramSetPostDiscordData(
        guildId,
        postId,
        channel.id,
        message.id,
        thread?.id ||
          null
      );
    }


    post =
      db.kurogramGetPost(
        guildId,
        postId
      );


    /*
    ========================================================
    ATUALIZAR BOTÃO DOS COMENTÁRIOS
    ========================================================
    */

    await message.edit({
      attachments:
        retainedAttachments(
          message
        ),

      components: [
        buildPostContainer(
          guildId,
          post,
          resolveMediaRef(
            post,
            message
          ),
            0,
            message
        )
      ]
    });


    return {
      post,
      message,
      thread
    };

  } catch (
    error
  ) {

    try {
      db.kurogramDeletePost(
        guildId,
        postId,
        owner.id
      );
    } catch {}


    throw error;
  }
}


/* =========================================================
   IMAGEM PARA REPOST
========================================================= */

async function getImageForRepost(
  context,
  post
) {
  if (
    post.channel_id &&
    post.message_id
  ) {
    const channel =
      await context.client
        .channels
        .fetch(
          post.channel_id
        )
        .catch(
          () =>
            null
        );

    if (
      channel
        ?.isTextBased() &&
      channel.messages
    ) {
      const message =
        await channel.messages
          .fetch(
            post.message_id
          )
          .catch(
            () =>
              null
          );

      const attachment =
        message
          ?.attachments
          ?.find(
            item =>
              detectMediaType(
                item
              ) ===
              "image"
          );

      if (
        attachment
      ) {
        return {
          url:
            attachment.url,

          size:
            attachment.size,

          fileName:
            attachment.name ||
            "imagem.png"
        };
      }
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

      fileName:
        "imagem.png"
    };
  }

  throw new Error(
    "Não consegui encontrar a imagem original."
  );
}


/* =========================================================
   VÍDEO PARA REPOST
========================================================= */

async function getVideoForRepost(
  context,
  post
) {
  if (
    post.channel_id &&
    post.message_id
  ) {
    const channel =
      await context.client
        .channels
        .fetch(
          post.channel_id
        )
        .catch(
          () => null
        );


    if (
      channel
        ?.isTextBased() &&
      channel.messages
    ) {
      const message =
        await channel.messages
          .fetch(
            post.message_id
          )
          .catch(
            () => null
          );


      const attachment =
        message
          ?.attachments
          ?.find(
            item =>
              detectMediaType(
                item
              ) ===
              "video"
          );


      if (
        attachment
      ) {
        return {
          buffer:
            await downloadVideo(
              attachment.url,
              attachment.size
            ),

          fileName:
            attachment.name ||
            "reel.mp4",

          url:
            attachment.url
        };
      }
    }
  }


  if (
    post.image_url
  ) {
    return {
      buffer:
        await downloadVideo(
          post.image_url
        ),

      fileName:
        getVideoNameFromUrl(
          post.image_url
        ),

      url:
        post.image_url
    };
  }


  throw new Error(
    "Não consegui encontrar o vídeo original."
  );
}


function canCommentOnPost(guildId, viewerId, post) {
  if (!post) return false;
  if (String(viewerId) === String(post.user_id)) return true;
  if (kurogramNext.isBlocked(guildId, viewerId, post.user_id)) return false;
  const meta = kurogramNext.getProfileMeta(guildId, post.user_id);
  if (meta.comments_mode === "off") return false;
  if (meta.comments_mode === "following") {
    return db.kurogramIsFollowing(guildId, post.user_id, viewerId);
  }
  return true;
}


/* =========================================================
   MODAL DE COMENTÁRIO
========================================================= */

function buildCommentModal(
  postId
) {
  const modal =
    new ModalBuilder()
      .setCustomId(
        `kurogram_comment_${postId}`
      )
      .setTitle(
        `Comentar • Post #${postId}`
      );

  const content =
    new TextInputBuilder()
      .setCustomId(
        "content"
      )
      .setLabel(
        "Seu comentário"
      )
      .setPlaceholder(
        "Escreva seu comentário..."
      )
      .setStyle(
        TextInputStyle.Paragraph
      )
      .setRequired(
        true
      )
      .setMinLength(
        1
      )
      .setMaxLength(
        1000
      );

  modal.addComponents(
    new ActionRowBuilder()
      .addComponents(
        content
      )
  );

  return modal;
}


/* =========================================================
   GARANTIR TÓPICO DE COMENTÁRIOS
========================================================= */

async function ensureCommentsThread(
  interaction,
  post
) {
  if (
    post.thread_id
  ) {
    const existing =
      await interaction.client
        .channels
        .fetch(
          post.thread_id
        )
        .catch(
          () =>
            null
        );

    if (
      existing?.isThread?.()
    ) {
      if (
        existing.archived
      ) {
        await existing
          .setArchived(
            false,
            "Novo comentário no Kurogram"
          )
          .catch(
            () =>
              null
          );
      }

      return existing;
    }
  }

  if (
    !post.channel_id ||
    !post.message_id
  ) {
    return null;
  }

  const channel =
    await interaction.client
      .channels
      .fetch(
        post.channel_id
      )
      .catch(
        () =>
          null
      );

  if (
    !channel?.isTextBased() ||
    !channel.messages
  ) {
    return null;
  }

  const message =
    await channel.messages
      .fetch(
        post.message_id
      )
      .catch(
        () =>
          null
      );

  if (
    !message
  ) {
    return null;
  }

  const profile =
    db.kurogramGetProfile(
      interaction.guildId,
      post.user_id
    ) || {
      username:
        "usuario"
    };

  const thread =
    await createCommentsThread(
      message,
      profile,
      post.id
    );

  if (
    thread &&
    typeof db.kurogramSetPostDiscordData ===
      "function"
  ) {
    db.kurogramSetPostDiscordData(
      interaction.guildId,
      post.id,
      post.channel_id,
      post.message_id,
      thread.id
    );
  }

  return thread;
}


/* =========================================================
   CARD DE COMENTÁRIO
========================================================= */

function buildCommentCard({
  guildId,
  user,
  profile,
  content,
  postId,
  replyToProfile = null
}) {
  const username =
    profile?.username ||
    cleanUsername(
      user.username
    ) ||
    "usuario";

  const displayName =
    profile?.display_name ||
    user.globalName ||
    user.displayName ||
    user.username;

  const avatar =
    profile?.avatar_url ||
    getAvatar(
      user,
      256
    );

  const verified =
    isKurogramVerified(
      guildId,
      user.id
    );

  const lines =
    [];

  if (
    replyToProfile
  ) {
    const targetUsername =
      replyToProfile.username ||
      "usuario";

    lines.push(
      `↩️ **Respondendo a @${targetUsername}**`
    );
  }

  lines.push(
    String(
      content ||
      ""
    )
      .trim()
      .slice(
        0,
        1800
      )
  );

  return new EmbedBuilder()
    .setColor(
      KUROGRAM_COLOR
    )
    .setAuthor({
      name:
        `${displayName}${verified ? " ☑️" : ""} • @${username}`,

      iconURL:
        avatar
    })
    .setDescription(
      lines.join(
        "\n\n"
      )
    )
    .setFooter({
      text:
        `Kurogram • Post #${postId}`
    })
    .setTimestamp();
}


/* =========================================================
   BOTÃO RESPONDER COMENTÁRIO
========================================================= */

function buildCommentReplyRow(
  postId,
  targetUserId,
  commentId = null,
  guildId = null
) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`kurogram_creply_${postId}_${targetUserId}`).setLabel("Responder").setEmoji("↩️").setStyle(ButtonStyle.Secondary)
  );
  if (commentId) {
    const likes = guildId ? kurogramNext.countCommentLikes(guildId, commentId) : 0;
    row.addComponents(
      new ButtonBuilder().setCustomId(`kurogram_clike_${commentId}`).setLabel(likes ? String(likes) : "Curtir").setEmoji("💗").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`kurogram_cdelete_${commentId}`).setLabel("Apagar").setEmoji("🗑️").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`kurogram_creport_${commentId}`).setLabel("Denunciar").setEmoji("🚩").setStyle(ButtonStyle.Secondary)
    );
  }
  return row;
}


/* =========================================================
   MODAL RESPONDER COMENTÁRIO
========================================================= */

function buildCommentReplyModal(
  postId,
  targetUserId,
  targetUsername
) {
  const safeUsername =
    String(
      targetUsername ||
      "usuario"
    )
      .slice(
        0,
        25
      );

  const modal =
    new ModalBuilder()
      .setCustomId(
        `kurogram_creplymodal_${postId}_${targetUserId}`
      )
      .setTitle(
        `Responder @${safeUsername}`
      );

  const content =
    new TextInputBuilder()
      .setCustomId(
        "content"
      )
      .setLabel(
        "Sua resposta"
      )
      .setPlaceholder(
        `Responder @${safeUsername}...`
      )
      .setStyle(
        TextInputStyle.Paragraph
      )
      .setRequired(
        true
      )
      .setMinLength(
        1
      )
      .setMaxLength(
        1000
      );

  modal.addComponents(
    new ActionRowBuilder()
      .addComponents(
        content
      )
  );

  return modal;
}


/* =========================================================
   MODAL EDITAR PERFIL
========================================================= */

function buildEditProfileModal(
  guildId,
  user
) {
  const profile =
    getProfileOrCreate(
      guildId,
      user
    );


  const modal =
    new ModalBuilder()
      .setCustomId(
        "kurogram_edit_profile"
      )
      .setTitle(
        "Editar perfil • Kurogram"
      );


  const username =
    new TextInputBuilder()
      .setCustomId(
        "username"
      )
      .setLabel(
        "Nome de usuário"
      )
      .setRequired(
        true
      )
      .setMaxLength(
        30
      )
      .setStyle(
        TextInputStyle.Short
      )
      .setValue(
        profile?.username ||
        cleanUsername(
          user.username
        )
      );


  const displayName =
    new TextInputBuilder()
      .setCustomId(
        "display_name"
      )
      .setLabel(
        "Nome de exibição"
      )
      .setRequired(
        true
      )
      .setMaxLength(
        50
      )
      .setStyle(
        TextInputStyle.Short
      )
      .setValue(
        profile?.display_name ||
        user.username
      );


  const bio =
    new TextInputBuilder()
      .setCustomId(
        "bio"
      )
      .setLabel(
        "Biografia"
      )
      .setRequired(
        false
      )
      .setMaxLength(
        200
      )
      .setStyle(
        TextInputStyle.Paragraph
      );


  if (
    profile?.bio
  ) {
    bio.setValue(
      profile.bio
    );
  }


  const avatar =
    new TextInputBuilder()
      .setCustomId(
        "avatar_url"
      )
      .setLabel(
        "URL da foto de perfil"
      )
      .setRequired(
        false
      )
      .setMaxLength(
        500
      )
      .setStyle(
        TextInputStyle.Short
      );


  if (
    profile?.avatar_url
  ) {
    avatar.setValue(
      profile.avatar_url
    );
  }


  modal.addComponents(

    new ActionRowBuilder()
      .addComponents(
        username
      ),

    new ActionRowBuilder()
      .addComponents(
        displayName
      ),

    new ActionRowBuilder()
      .addComponents(
        bio
      ),

    new ActionRowBuilder()
      .addComponents(
        avatar
      )
  );


  return modal;
}


/* =========================================================
   PEGAR MARCAÇÕES
========================================================= */

function getTaggedUsers(
  interaction
) {
  return [
    "marcar1",
    "marcar2",
    "marcar3",
    "marcar4",
    "marcar5"
  ]
    .map(
      name => {
        try {
          return (
            interaction.options
              .getUser(
                name,
                false
              ) ||
            null
          );

        } catch {
          return null;
        }
      }
    )
    .filter(
      Boolean
    )
    .filter(
      (
        user,
        index,
        array
      ) =>
        array.findIndex(
          item =>
            item.id ===
            user.id
        ) ===
        index
    );
}


/* =========================================================
   ADICIONAR OPÇÕES DE MARCAÇÃO
========================================================= */

function addTagOptions(
  subcommand
) {
  for (
    let number = 1;
    number <= 5;
    number++
  ) {
    subcommand.addUserOption(
      option =>
        option
          .setName(
            `marcar${number}`
          )
          .setDescription(
            "Pessoa marcada."
          )
          .setRequired(
            false
          )
    );
  }


  return subcommand;
}


/* =========================================================
   ATUALIZAR UM POST PELO ID
   Usado pelo painel de likes da Staff.
========================================================= */

async function refreshPostById(
  client,
  guildId,
  postId
) {
  const post =
    db.kurogramGetPost(
      guildId,
      postId
    );

  if (
    !post ||
    !post.channel_id ||
    !post.message_id
  ) {
    return false;
  }

  const channel =
    await client.channels
      .fetch(
        post.channel_id
      )
      .catch(
        () => null
      );

  if (
    !channel ||
    !channel.isTextBased?.() ||
    !channel.messages
  ) {
    return false;
  }

  const message =
    await channel.messages
      .fetch(
        post.message_id
      )
      .catch(
        () => null
      );

  if (!message) {
    return false;
  }

  await refreshMessagePost(
    message,
    guildId,
    db.kurogramGetPost(
      guildId,
      postId
    )
  );

  return true;
}


/* =========================================================
   COMANDO
========================================================= */

const command = {

  data:
    new SlashCommandBuilder()
      .setName(
        "kurogram"
      )
      .setDescription(
        "Rede social do servidor."
      )


      /* =====================================================
         PERFIL
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "perfil"
            )
            .setDescription(
              "Mostra um perfil."
            )
            .addUserOption(
              option =>
                option
                  .setName(
                    "usuario"
                  )
                  .setDescription(
                    "Usuário."
                  )
                  .setRequired(
                    false
                  )
            )
      )


      /* =====================================================
         EDITAR
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "editar"
            )
            .setDescription(
              "Edita seu perfil."
            )
      )


      /* =====================================================
         PUBLICAR — FORMULARIO CLASSICO
      ===================================================== */

      .addSubcommand(sub => sub
        .setName("publicar")
        .setDescription("Abre formulario com midia, legenda, local e marcacoes."))

            /* =====================================================
         POSTAR REEL
      ===================================================== */

      .addSubcommand(
        sub =>
          addTagOptions(
            sub
              .setName(
                "reel"
              )
              .setDescription(
                "Publica um vídeo na rede social."
              )
              .addStringOption(
                option =>
                  option
                    .setName(
                      "mensagem"
                    )
                    .setDescription(
                      "Link da mensagem ou link direto do vídeo no Discord."
                    )
                    .setRequired(
                      true
                    )
              )
              .addStringOption(
                option =>
                  option
                    .setName(
                      "legenda"
                    )
                    .setDescription(
                      "Legenda do Reel."
                    )
                    .setRequired(
                      false
                    )
                    .setMaxLength(
                      1000
                    )
              )
          )
      )


      /* =====================================================
         REELS
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "reels"
            )
            .setDescription(
              "Mostra os Reels recentes."
            )
      )


      /* =====================================================
         FEED
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "feed"
            )
            .setDescription(
              "Mostra seu feed."
            )
            .addStringOption(option => option.setName("tipo").setDescription("Tipo do feed.").setRequired(false).addChoices(
              { name:"Seguindo", value:"following" },
              { name:"Em alta", value:"trending" },
              { name:"Recentes", value:"recent" }
            ))
      )


      /* =====================================================
         POSTAGEM
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "postagem"
            )
            .setDescription(
              "Visualiza uma publicação."
            )
            .addIntegerOption(
              option =>
                option
                  .setName(
                    "id"
                  )
                  .setDescription(
                    "ID da publicação."
                  )
                  .setMinValue(
                    1
                  )
                  .setRequired(
                    true
                  )
            )
      )


      /* =====================================================
         SEGUIR
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "seguir"
            )
            .setDescription(
              "Segue uma pessoa."
            )
            .addUserOption(
              option =>
                option
                  .setName(
                    "usuario"
                  )
                  .setDescription(
                    "Pessoa."
                  )
                  .setRequired(
                    true
                  )
            )
      )


      /* =====================================================
         DEIXAR DE SEGUIR
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "deixar_de_seguir"
            )
            .setDescription(
              "Deixa de seguir uma pessoa."
            )
            .addUserOption(
              option =>
                option
                  .setName(
                    "usuario"
                  )
                  .setDescription(
                    "Pessoa."
                  )
                  .setRequired(
                    true
                  )
            )
      )


      /* =====================================================
         SEGUIDORES
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "seguidores"
            )
            .setDescription(
              "Mostra seguidores."
            )
            .addUserOption(
              option =>
                option
                  .setName(
                    "usuario"
                  )
                  .setDescription(
                    "Perfil."
                  )
                  .setRequired(
                    false
                  )
            )
      )


      /* =====================================================
         SEGUINDO
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "seguindo"
            )
            .setDescription(
              "Mostra quem um perfil segue."
            )
            .addUserOption(
              option =>
                option
                  .setName(
                    "usuario"
                  )
                  .setDescription(
                    "Perfil."
                  )
                  .setRequired(
                    false
                  )
            )
      )


      /* =====================================================
         APAGAR
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "apagar"
            )
            .setDescription(
              "Apaga uma publicação sua."
            )
            .addIntegerOption(
              option =>
                option
                  .setName(
                    "id"
                  )
                  .setDescription(
                    "ID da publicação."
                  )
                  .setMinValue(
                    1
                  )
                  .setRequired(
                    true
                  )
            )
      )


      /* =====================================================
         RANKING FAMOSOS
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "ranking-famosos"
            )
            .setDescription(
              "Ranking de seguidores."
            )
      )


      /* =====================================================
         RANKING LIKES
      ===================================================== */

      .addSubcommand(
        sub =>
          sub
            .setName(
              "ranking-likes"
            )
            .setDescription(
              "Ranking de likes."
            )
      )

      // Atualiza os botões de publicações antigas sem alterar os dados no banco.
      .addSubcommand(
        sub => sub
          .setName("reparar-post")
          .setDescription("Staff: restaura o menu de uma publicação antiga.")
          .addIntegerOption(option => option
            .setName("id")
            .setDescription("Número do post no Kurogram.")
            .setMinValue(1)
            .setRequired(true))
      ),


  /* =======================================================
     EXECUTE
  ======================================================= */

  async execute(
    interaction
  ) {
    const sub =
      interaction.options
        .getSubcommand();


    /* =====================================================
       REPARAR PUBLICAÇÃO ANTIGA — APENAS STAFF
    ===================================================== */
    if (sub === "reparar-post") {
      if (!interaction.guildId || !(
        canManageSocial(interaction.member, interaction.guildId) ||
        isAdministrator(interaction)
      )) {
        return interaction.reply({
          content: "⛔ Apenas a Staff autorizada pode atualizar publicações.",
          flags: MessageFlags.Ephemeral
        });
      }
      const postId = interaction.options.getInteger("id", true);
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post) {
        return interaction.reply({
          content: `❌ Post #${postId} não encontrado no banco deste servidor.`,
          flags: MessageFlags.Ephemeral
        });
      }
      // O Discord exige resposta em até três segundos, inclusive quando
      // é necessário buscar a mensagem histórica pela API.
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const updated = await refreshPostById(interaction.client, interaction.guildId, postId);
        return interaction.editReply({
          content: updated
            ? `✅ Post #${postId} atualizado: o menu ••• foi restaurado, sem alterar curtidas, comentários ou mídias.`
            : `⚠️ Não localizei a mensagem original do post #${postId}. Verifique se o bot tem acesso ao canal e se o post ainda existe.`
        });
      } catch (error) {
        console.error(`[Kurogram] Erro ao reparar post #${postId}:`, error);
        return interaction.editReply({ content: `❌ Não foi possível reparar o post #${postId}. Consulte os logs do bot.` });
      }
    }

    /* =====================================================
       PERFIL
    ===================================================== */

    if (
      sub ===
      "perfil"
    ) {
      const target =
        interaction.options
          .getUser(
            "usuario"
          ) ||
        interaction.user;


      if (!kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, target.id)) {
        return interaction.reply({ content:"🔒 Este perfil é privado. Envie um pedido para seguir para ver o conteúdo.", flags:MessageFlags.Ephemeral });
      }
      kurogramNext.recordProfileView(interaction.guildId, target.id, interaction.user.id);
      return interaction.reply({
        embeds: [buildProfileEmbed(interaction.guildId,target)],
        components: [buildProfileButtons(interaction.guildId,interaction.user.id,target.id)]
      });
    }


    /* =====================================================
       EDITAR
    ===================================================== */

    if (
      sub ===
      "editar"
    ) {
      return interaction.showModal(
        buildEditProfileModal(
          interaction.guildId,
          interaction.user
        )
      );
    }


    /* =====================================================
       PUBLICAR — FORMULARIO CLASSICO
    ===================================================== */

    if (sub === "publicar") {
      return interaction.showModal(simplePublishModal());
    }

        /* =====================================================
       REEL
    ===================================================== */

    if (
      sub ===
      "reel"
    ) {
      const link =
        interaction.options
          .getString(
            "mensagem",
            true
          );


      const caption =
        interaction.options
          .getString(
            "legenda"
          ) ||
        "";


      const taggedUsers =
        getTaggedUsers(
          interaction
        );


      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });


      try {

        const video =
          await getVideoFromMessage(
            interaction,
            link
          );


        const result =
          await publishPost(
            interaction,
            {
              owner:
                interaction.user,

              mediaUrl:
                video
                  .attachment
                  .url,

              mediaType:
                "video",

              caption,

              taggedUsers,

              videoBuffer:
                video.buffer,

              videoFileName:
                video
                  .attachment
                  .name
            }
          );


        const postLink =
          messageLink(
            interaction.guildId,
            result.message.channelId,
            result.message.id
          );


        let content =
          "✅ **Reel publicado no Kurogram!**\n\n" +
          `🎬 **Reel #${result.post.id}**\n` +
          `📢 Canal: <#${result.message.channelId}>`;


        if (
          postLink
        ) {
          content +=
            `\n🔗 ${postLink}`;
        }


        if (
          result.thread
        ) {
          content +=
            `\n💬 Comentários: <#${result.thread.id}>`;
        }


        return interaction.editReply({
          content
        });

      } catch (
        error
      ) {

        console.error(
          "❌ Erro ao publicar Reel:",
          error
        );


        return interaction.editReply({
          content:
            `❌ ${error.message || "Não foi possível publicar o Reel."}`
        });
      }
    }


    /* =====================================================
       REELS
    ===================================================== */

    if (
      sub ===
      "reels"
    ) {
      if (
        typeof db.kurogramGetReels !==
        "function"
      ) {
        return interaction.reply({
          content:
            "🎬 Ainda não há Reels.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const reels =
        db.kurogramGetReels(
          interaction.guildId,
          MAX_FEED
        );


      if (
        !reels.length
      ) {
        return interaction.reply({
          content:
            "🎬 Ainda não há Reels.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        reels
          .map(
            post => {

              const profile =
                db.kurogramGetProfile(
                  interaction.guildId,
                  post.user_id
                );


              const username =
                profile?.username ||
                "usuario";


              const link =
                messageLink(
                  interaction.guildId,
                  post.channel_id,
                  post.message_id
                );


              return (
                `🎬 **Reel #${post.id}** • @${username}` +
                (
                  link
                    ?
                      `\n🔗 ${link}`
                    :
                      ""
                )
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
              KUROGRAM_COLOR
            )
            .setTitle(
              "🎬 Reels • Kurogram"
            )
            .setDescription(
              text
            )
            .setTimestamp()
        ],

        flags:
          MessageFlags.Ephemeral
      });
    }


    /* =====================================================
       FEED
    ===================================================== */

    if (
      sub ===
      "feed"
    ) {
      const feedType = interaction.options.getString("tipo", false) || "following";
      const posts = kurogramNext.feed(
        interaction.guildId,
        interaction.user.id,
        feedType,
        MAX_FEED
      );


      if (
        !posts.length
      ) {
        return interaction.reply({
          content:
            "📸 Seu feed está vazio.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        posts
          .map(
            post => {

              const profile =
                db.kurogramGetProfile(
                  interaction.guildId,
                  post.user_id
                );


              const username =
                profile?.username ||
                "usuario";


              const type =
                (
                  post.media_type ||
                  "image"
                ) ===
                "video"
                  ?
                    "🎬 Reel"
                  :
                    "📸 Foto";


              const link =
                messageLink(
                  interaction.guildId,
                  post.channel_id,
                  post.message_id
                );


              return (
                `${type} **#${post.id}** • @${username}` +
                (
                  link
                    ?
                      `\n🔗 ${link}`
                    :
                      ""
                )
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
              KUROGRAM_COLOR
            )
            .setTitle(
              `✦ Feed ${feedType === "trending" ? "Em alta" : feedType === "recent" ? "Recentes" : "Seguindo"} • Kurogram`
            )
            .setDescription(
              text
            )
            .setTimestamp()
        ],

        flags:
          MessageFlags.Ephemeral
      });
    }


    /* =====================================================
       POSTAGEM
    ===================================================== */

    if (
      sub ===
      "postagem"
    ) {
      const postId =
        interaction.options
          .getInteger(
            "id",
            true
          );


      let post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!post) {
        const foundMessage =
          await findDiscordPostMessageById(
            interaction.client,
            interaction.guildId,
            postId,
            { preferredChannelId: interaction.channelId, maxMessages: 500 }
          );

        if (foundMessage) {
          const orphanLink =
            messageLink(
              interaction.guildId,
              foundMessage.channelId,
              foundMessage.id
            );

          return interaction.reply({
            content:
              `⚠️ **Post #${postId} existe no Discord, mas o registro dele sumiu do banco do Kurogram.**\n` +
              `A Staff pode abrir o Kurogram Admin/likes para reindexar essa publicação automaticamente.` +
              (orphanLink ? `\n🔗 ${orphanLink}` : ""),

            flags:
              MessageFlags.Ephemeral
          });
        }

        const elsewhere =
          typeof db.kurogramGetPostAnyGuild === "function"
            ? db.kurogramGetPostAnyGuild(postId)
            : null;

        return interaction.reply({
          content:
            elsewhere
              ? `❌ Post #${postId} pertence a outro servidor.`
              : `❌ Post #${postId} não existe no banco deste servidor.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (!kurogramNext.isPostVisible(interaction.guildId, postId) || !kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, post.user_id)) {
        return interaction.reply({content:"🔒 Essa publicação não está disponível para você.",flags:MessageFlags.Ephemeral});
      }
      kurogramNext.recordPostView(interaction.guildId, postId, interaction.user.id);

      const link =
        messageLink(
          interaction.guildId,
          post.channel_id,
          post.message_id
        );


      if (
        link
      ) {
        return interaction.reply({
          content:
            `🔗 **Post #${postId}:** ${link}`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      return interaction.reply({
        embeds: [
          buildLegacyPostEmbed(
            interaction.guildId,
            post
          )
        ],

        components:
          buildPostActionRows(
            interaction.guildId,
            post
          ),

        flags:
          MessageFlags.Ephemeral
      });
    }


    /* =====================================================
       SEGUIR
    ===================================================== */

    if (
      sub ===
      "seguir"
    ) {
      const target =
        interaction.options
          .getUser(
            "usuario",
            true
          );


      if (
        target.id ===
        interaction.user.id
      ) {
        return interaction.reply({
          content:
            "❌ Você não pode seguir você mesmo.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      getProfileOrCreate(
        interaction.guildId,
        target
      );


      if (
        db.kurogramIsFollowing(
          interaction.guildId,
          interaction.user.id,
          target.id
        )
      ) {
        return interaction.reply({
          content:
            `ℹ️ Você já segue ${target}.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (kurogramNext.isBlocked(interaction.guildId, interaction.user.id, target.id)) {
        return interaction.reply({ content:"⛔ Não é possível seguir esse perfil.", flags:MessageFlags.Ephemeral });
      }

      const followRequest = kurogramNext.requestFollow(interaction.guildId, interaction.user.id, target.id);
      if (followRequest.private) {
        if (followRequest.created) {
          createNotification(interaction.guildId,target.id,"follow_request",interaction.user.id,null,"Você recebeu um pedido para seguir no Kurogram.");
        }
        return interaction.reply({ content:followRequest.created ? `📨 Pedido para seguir ${target} enviado.` : `ℹ️ Seu pedido para seguir ${target} já está pendente.`, flags:MessageFlags.Ephemeral });
      }

      db.kurogramFollow(interaction.guildId,interaction.user.id,target.id);
      createNotification(interaction.guildId,target.id,"follow",interaction.user.id,null,"Uma pessoa começou a seguir você.");
      return interaction.reply({ content:`💗 Você começou a seguir ${target}.`, flags:MessageFlags.Ephemeral });
    }


    /* =====================================================
       DEIXAR DE SEGUIR
    ===================================================== */

    if (
      sub ===
      "deixar_de_seguir"
    ) {
      const target =
        interaction.options
          .getUser(
            "usuario",
            true
          );


      const removed =
        db.kurogramUnfollow(
          interaction.guildId,
          interaction.user.id,
          target.id
        );


      return interaction.reply({
        content:
          removed
            ?
              `✅ Você deixou de seguir ${target}.`
            :
              `ℹ️ Você não segue ${target}.`,

        flags:
          MessageFlags.Ephemeral
      });
    }


    /* =====================================================
       SEGUIDORES / SEGUINDO
    ===================================================== */

    if (
      sub ===
        "seguidores" ||
      sub ===
        "seguindo"
    ) {
      const target =
        interaction.options
          .getUser(
            "usuario"
          ) ||
        interaction.user;


      const users =
        sub ===
        "seguidores"
          ?
            db.kurogramGetFollowers(
              interaction.guildId,
              target.id,
              20
            )
          :
            db.kurogramGetFollowing(
              interaction.guildId,
              target.id,
              20
            );


      if (
        !users.length
      ) {
        return interaction.reply({
          content:
            sub ===
            "seguidores"
              ?
                `${target} ainda não possui seguidores.`
              :
                `${target} ainda não segue ninguém.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      const list =
        users
          .map(
            (
              user,
              index
            ) =>
              `**${index + 1}.** <@${user.user_id}>`
          )
          .join(
            "\n"
          );


      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(
              KUROGRAM_COLOR
            )
            .setTitle(
              sub ===
              "seguidores"
                ?
                  "👥 Seguidores • Kurogram"
                :
                  "➕ Seguindo • Kurogram"
            )
            .setDescription(
              list
            )
            .setTimestamp()
        ],

        flags:
          MessageFlags.Ephemeral
      });
    }


    /* =====================================================
       APAGAR
    ===================================================== */

    if (
      sub ===
      "apagar"
    ) {
      const postId =
        interaction.options
          .getInteger(
            "id",
            true
          );


      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!post) {
        return interaction.reply({
          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (
        post.user_id !==
        interaction.user.id
      ) {
        return interaction.reply({
          content:
            "❌ Você só pode apagar suas próprias publicações.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });


      if (
        post.thread_id
      ) {
        const thread =
          await interaction.client
            .channels
            .fetch(
              post.thread_id
            )
            .catch(
              () => null
            );


        if (
          thread &&
          typeof thread.delete ===
            "function"
        ) {
          await thread
            .delete(
              "Publicação apagada."
            )
            .catch(
              () => {}
            );
        }
      }


      if (
        post.channel_id &&
        post.message_id
      ) {
        const channel =
          await interaction.client
            .channels
            .fetch(
              post.channel_id
            )
            .catch(
              () => null
            );


        const message =
          channel?.isTextBased() &&
          channel.messages
            ?
              await channel.messages
                .fetch(
                  post.message_id
                )
                .catch(
                  () => null
                )
            :
              null;


        if (
          message
        ) {
          await message
            .delete()
            .catch(
              () => {}
            );
        }
      }


      db.kurogramDeletePost(
        interaction.guildId,
        postId,
        interaction.user.id
      );


      return interaction.editReply({
        content:
          `🗑️ Post #${postId} apagado.`
      });
    }


    /* =====================================================
       RANKING FAMOSOS
    ===================================================== */

    if (
      sub ===
      "ranking-famosos"
    ) {
      if (
        typeof db.kurogramGetTopFamous !==
        "function"
      ) {
        return interaction.reply({
          content:
            "👥 Ranking vazio.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const ranking =
        db.kurogramGetTopFamous(
          interaction.guildId,
          MAX_RANKING
        );


      if (
        !ranking.length
      ) {
        return interaction.reply({
          content:
            "👥 Ranking vazio.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const medals = [
        "🥇",
        "🥈",
        "🥉"
      ];


      const text =
        ranking
          .map(
            (
              item,
              index
            ) =>
              `${medals[index] || "✦"} **${index + 1}.** <@${item.user_id}>\n` +
              `└ 👥 **${item.followers}** seguidores`
          )
          .join(
            "\n\n"
          );


      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(
              KUROGRAM_COLOR
            )
            .setTitle(
              "👑 Ranking de Famosos • Kurogram"
            )
            .setDescription(
              text
            )
            .setTimestamp()
        ]
      });
    }


    /* =====================================================
       RANKING LIKES
    ===================================================== */

    if (
      sub ===
      "ranking-likes"
    ) {
      if (
        typeof db.kurogramGetTopLikedUsers !==
        "function"
      ) {
        return interaction.reply({
          content:
            "💗 Ranking vazio.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const ranking =
        db.kurogramGetTopLikedUsers(
          interaction.guildId,
          MAX_RANKING
        );


      if (
        !ranking.length
      ) {
        return interaction.reply({
          content:
            "💗 Ranking vazio.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const medals = [
        "🥇",
        "🥈",
        "🥉"
      ];


      const text =
        ranking
          .map(
            (
              item,
              index
            ) =>
              `${medals[index] || "✦"} **${index + 1}.** <@${item.user_id}>\n` +
              `└ 💗 **${item.likes}** likes`
          )
          .join(
            "\n\n"
          );


      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(
              KUROGRAM_COLOR
            )
            .setTitle(
              "💗 Ranking de Likes • Kurogram"
            )
            .setDescription(
              text
            )
            .setTimestamp()
        ]
      });
    }
  },


  /* =======================================================
     BOTÕES
  ======================================================= */

  async handleButton(
    interaction
  ) {


    // Navegacao do carrossel de fotos. Atualiza somente o card da publicacao.
    if (/^kurogram_carousel_(?:prev|next)_\d+_\d+$/.test(interaction.customId)) {
      const match = /^kurogram_carousel_(prev|next)_(\d+)_(\d+)$/.exec(interaction.customId);
      const postId = Number(match[2]);
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post || String(post.message_id || '') !== String(interaction.message?.id || '')) {
        await interaction.reply({ content: '❌ Publicação não encontrada.', flags: MessageFlags.Ephemeral });
        return true;
      }
      if (!kurogramNext.isPostVisible(interaction.guildId, postId) ||
          !kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, post.user_id)) {
        await interaction.reply({ content: '🔒 Publicação indisponível para você.', flags: MessageFlags.Ephemeral });
        return true;
      }
      const medias = getPostCarouselSources(interaction.guildId, post, interaction.message, resolveMediaRef(post, interaction.message));
      if (medias.length < 2) {
        await interaction.reply({ content: 'Esta publicação possui somente uma mídia.', flags: MessageFlags.Ephemeral });
        return true;
      }
      const current = Number(match[3]);
      const next = Math.min(medias.length - 1, Math.max(0, current + (match[1] === 'next' ? 1 : -1)));
      await interaction.update({
        attachments: retainedAttachments(interaction.message),
        components: [buildPostContainer(interaction.guildId, post, resolveMediaRef(post, interaction.message), next, interaction.message)]
      });
      return true;
    }

    // Compatibilidade: visualizadores privados de versoes antigas (nao criamos novos).
    if (/^kurogram_pcarousel_(?:prev|next)_\d+_\d+_\d+$/.test(interaction.customId)) {
      await interaction.reply({
        content: 'Essa visualizacao antiga foi desativada. Abra a publicacao original.',
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    // Menu privado, visível somente para quem clicou nos três pontos.
    // Não edita a mensagem pública e não altera qualquer registro no banco.
    if (/^kurogram_post_more_\d+$/.test(interaction.customId)) {
      const postId = Number(interaction.customId.slice("kurogram_post_more_".length));
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post) {
        await interaction.reply({
          content: "❌ Publicação não encontrada.",
          flags: MessageFlags.Ephemeral
        });
        return true;
      }
      if (!kurogramNext.isPostVisible(interaction.guildId, postId) ||
          !kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, post.user_id)) {
        await interaction.reply({
          content: "🔒 Essa publicação não está disponível para você.",
          flags: MessageFlags.Ephemeral
        });
        return true;
      }
      await interaction.reply({
        content: `**Mais opções • Post #${postId}**`,
        components: buildPostMoreMenu(interaction.guildId, post),
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    if (interaction.customId === "kurogram_publish_more") {
      const draft = getPublishDraft(interaction.guildId, interaction.user.id);
      if (!draft) {
        await interaction.reply({
          content: "⌛ Esse rascunho expirou. Use `/kurogram publicar` novamente.",
          flags: MessageFlags.Ephemeral
        });
        return true;
      }

      await interaction.showModal(buildPublishMoreModal(draft));
      return true;
    }

    if (interaction.customId === "kurogram_publish_cancel") {
      deletePublishDraft(interaction.guildId, interaction.user.id);
      await interaction.update({
        content: "🗑️ Rascunho cancelado.",
        embeds: [],
        components: []
      });
      return true;
    }

    if (interaction.customId === "kurogram_publish_confirm") {
      const draft = getPublishDraft(interaction.guildId, interaction.user.id);
      if (!draft) {
        await interaction.reply({
          content: "⌛ Esse rascunho expirou. Use `/kurogram publicar` novamente.",
          flags: MessageFlags.Ephemeral
        });
        return true;
      }

      await interaction.deferUpdate();

      try {
        const result = await publishPost(interaction, {
          owner: interaction.user,
          mediaUrl: draft.mediaUrl,
          mediaType: "image",
          caption: draft.caption || "",
          taggedUsers: draft.taggedUsers || [],
          imageSize: draft.imageSize,
          imageFileName: draft.imageFileName,
          extraMedia: draft.extraMedia || []
        });

        deletePublishDraft(interaction.guildId, interaction.user.id);

        const link = messageLink(
          interaction.guildId,
          result.message.channelId,
          result.message.id
        );

        let content =
          "✅ **Publicado no Kurogram!**\n\n" +
          `📸 **Post #${result.post.id}**\n` +
          `📢 Canal: <#${result.message.channelId}>`;

        if (link) content += `\n🔗 ${link}`;
        if (result.thread) content += `\n💬 Comentários: <#${result.thread.id}>`;

        await interaction.editReply({
          content,
          embeds: [],
          components: []
        });
      } catch (error) {
        console.error("❌ Erro ao publicar rascunho do Kurogram:", error);
        await interaction.editReply({
          content: `❌ ${error.message || "Não foi possível publicar."}`,
          embeds: [],
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId("kurogram_publish_confirm")
                .setLabel("Tentar novamente")
                .setEmoji("🔁")
                .setStyle(ButtonStyle.Primary),
              new ButtonBuilder()
                .setCustomId("kurogram_publish_more")
                .setLabel("••• Mais opções")
                .setStyle(ButtonStyle.Secondary),
              new ButtonBuilder()
                .setCustomId("kurogram_publish_cancel")
                .setLabel("Cancelar")
                .setStyle(ButtonStyle.Danger)
            )
          ]
        });
      }

      return true;
    }


    if (interaction.customId.startsWith('kurogram_save_')) {
      const postId = Number(interaction.customId.replace('kurogram_save_', ''));
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post) { await interaction.reply({content:'❌ Publicação não encontrada.',flags:MessageFlags.Ephemeral}); return true; }
      const saved = kurogramPlus.savePost(interaction.guildId, interaction.user.id, postId);
      await interaction.reply({content:saved?`🔖 Post #${postId} salvo.`:`ℹ️ Post #${postId} já estava salvo.`,flags:MessageFlags.Ephemeral});
      return true;
    }

    if (interaction.customId.startsWith('kurogram_profilereport_')) {
      const targetId=String(interaction.customId.replace('kurogram_profilereport_',''));
      if(targetId===interaction.user.id) return interaction.reply({content:'❌ Você não pode denunciar seu próprio perfil.',flags:MessageFlags.Ephemeral});
      const modal=new ModalBuilder().setCustomId(`kurogram_profilereportmodal_${targetId}`).setTitle('Denunciar perfil • Kurogram');
      modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Motivo').setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(true)),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('details').setLabel('Detalhes').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(false)));
      return interaction.showModal(modal);
    }

    if (interaction.customId.startsWith('kurogram_creport_')) {
      const commentId=Number(interaction.customId.replace('kurogram_creport_',''));
      const comment=kurogramNext.db.prepare('SELECT * FROM kurogram_comments WHERE guild_id=? AND id=?').get(String(interaction.guildId),commentId);
      if(!comment) return interaction.reply({content:'❌ Comentário não encontrado.',flags:MessageFlags.Ephemeral});
      const modal=new ModalBuilder().setCustomId(`kurogram_creportmodal_${commentId}`).setTitle('Denunciar comentário');
      modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Motivo').setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(true)),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('details').setLabel('Detalhes').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(false)));
      return interaction.showModal(modal);
    }

    if (interaction.customId.startsWith('kurogram_collab_')) {
      const postId = Number(interaction.customId.replace('kurogram_collab_', ''));
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post) return interaction.reply({content:'❌ Publicação não encontrada.',flags:MessageFlags.Ephemeral});
      if (String(post.user_id) !== String(interaction.user.id)) return interaction.reply({content:'❌ Somente o autor pode convidar colaboradores.',flags:MessageFlags.Ephemeral});
      const modal = new ModalBuilder().setCustomId(`kurogram_collabmodal_${postId}`).setTitle('Convidar colaborador');
      modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('user_id').setLabel('Discord ID do colaborador').setStyle(TextInputStyle.Short).setMinLength(17).setMaxLength(20).setRequired(true)));
      return interaction.showModal(modal);
    }

    if (interaction.customId.startsWith('kurogram_report_')) {
      const postId = Number(interaction.customId.replace('kurogram_report_', ''));
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post) { await interaction.reply({content:'❌ Publicação não encontrada.',flags:MessageFlags.Ephemeral}); return true; }
      const modal = new ModalBuilder().setCustomId(`kurogram_reportmodal_${postId}`).setTitle(`Denunciar • Post #${postId}`);
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Motivo').setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(true)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('details').setLabel('Explique o problema').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true))
      );
      await interaction.showModal(modal); return true;
    }

    if (interaction.customId.startsWith('kurogram_clike_')) {
      const commentId = Number(interaction.customId.replace('kurogram_clike_', ''));
      const exists = kurogramNext.db.prepare('SELECT 1 FROM kurogram_comments WHERE guild_id=? AND id=?').get(interaction.guildId, commentId);
      if (!exists) { await interaction.reply({content:'❌ Comentário não encontrado.',flags:MessageFlags.Ephemeral}); return true; }
      const liked = kurogramNext.hasLikedComment(interaction.guildId, commentId, interaction.user.id);
      if (liked) kurogramNext.unlikeComment(interaction.guildId, commentId, interaction.user.id); else kurogramNext.likeComment(interaction.guildId, commentId, interaction.user.id);
      const count = kurogramNext.countCommentLikes(interaction.guildId, commentId);
      await interaction.reply({content:`${liked?'🤍 Curtida removida':'💗 Comentário curtido'} • ${count} like(s).`,flags:MessageFlags.Ephemeral}); return true;
    }

    if (interaction.customId.startsWith('kurogram_cdelete_')) {
      const commentId = Number(interaction.customId.replace('kurogram_cdelete_', ''));
      const comment = kurogramNext.db.prepare('SELECT * FROM kurogram_comments WHERE guild_id=? AND id=?').get(interaction.guildId, commentId);
      if (!comment) { await interaction.reply({content:'❌ Comentário não encontrado.',flags:MessageFlags.Ephemeral}); return true; }
      const staff = canManageSocial(interaction.member, interaction.guildId);
      if (comment.user_id !== interaction.user.id && !staff) { await interaction.reply({content:'⛔ Você só pode apagar seus comentários.',flags:MessageFlags.Ephemeral}); return true; }
      db.kurogramDeleteComment(interaction.guildId, commentId, staff ? null : interaction.user.id);
      kurogramNext.db.prepare('DELETE FROM kurogram_comment_likes WHERE guild_id=? AND comment_id=?').run(interaction.guildId, commentId);
      await interaction.message?.delete?.().catch(()=>null);
      if (!interaction.replied && !interaction.deferred) await interaction.reply({content:'🗑️ Comentário apagado.',flags:MessageFlags.Ephemeral}).catch(()=>null);
      return true;
    }

    /* =====================================================
       EDITAR PERFIL
    ===================================================== */

    if (
      interaction.customId ===
      "kurogram_edit_profile"
    ) {
      await interaction.showModal(
        buildEditProfileModal(
          interaction.guildId,
          interaction.user
        )
      );

      return true;
    }


    /* =====================================================
       RESPONDER COMENTÁRIO
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_creply_"
        )
    ) {
      const raw =
        interaction.customId
          .replace(
            "kurogram_creply_",
            ""
          );

      const splitAt =
        raw.indexOf(
          "_"
        );

      if (
        splitAt ===
        -1
      ) {
        return false;
      }

      const postId =
        Number(
          raw.slice(
            0,
            splitAt
          )
        );

      const targetUserId =
        raw.slice(
          splitAt +
          1
        );

      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );

      if (
        !post
      ) {
        await interaction.reply({
          content:
            "❌ Essa publicação não existe mais.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const targetUser =
        await interaction.client
          .users
          .fetch(
            targetUserId
          )
          .catch(
            () =>
              null
          );

      const targetProfile =
        targetUser
          ? getProfileOrCreate(
              interaction.guildId,
              targetUser
            )
          : db.kurogramGetProfile(
              interaction.guildId,
              targetUserId
            );

      if (!canCommentOnPost(interaction.guildId, interaction.user.id, post)) {
        await interaction.reply({content:"🔒 O autor restringiu os comentários desta publicação.",flags:MessageFlags.Ephemeral});
        return true;
      }

      await interaction.showModal(
        buildCommentReplyModal(
          postId,
          targetUserId,
          targetProfile?.username ||
            targetUser?.username ||
            "usuario"
        )
      );

      return true;
    }


    /* =====================================================
       COMENTAR
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_comment_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_comment_",
              ""
            )
        );

      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );

      if (
        !post
      ) {
        await interaction.reply({
          content:
            "❌ Essa publicação não existe mais.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (!canCommentOnPost(interaction.guildId, interaction.user.id, post)) {
        await interaction.reply({content:"🔒 O autor restringiu os comentários desta publicação.",flags:MessageFlags.Ephemeral});
        return true;
      }

      await interaction.showModal(
        buildCommentModal(
          postId
        )
      );

      return true;
    }


    /* =====================================================
       COMENTÁRIOS
       - Posts novos já possuem tópico.
       - Posts antigos sem tópico ganham um ao clicar.
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_comments_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_comments_",
              ""
            )
        );


      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!post) {
        await interaction.reply({
          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      if (post.thread_id) {
        await interaction.reply({
          content:
            `💬 Comentários: <#${post.thread_id}>`,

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
        let message =
          interaction.message ||
          null;


        if (
          (!message ||
            message.id !== post.message_id) &&
          post.channel_id &&
          post.message_id
        ) {
          const channel =
            await interaction.client
              .channels
              .fetch(
                post.channel_id
              )
              .catch(
                () => null
              );


          message =
            channel?.isTextBased() &&
            channel.messages
              ? await channel.messages
                  .fetch(
                    post.message_id
                  )
                  .catch(
                    () => null
                  )
              : null;
        }


        if (!message) {
          return interaction.editReply({
            content:
              "❌ Não consegui encontrar a mensagem original da publicação."
          });
        }


        const profile =
          db.kurogramGetProfile(
            interaction.guildId,
            post.user_id
          ) || {
            username:
              "usuario"
          };


        const thread =
          await createCommentsThread(
            message,
            profile,
            postId
          );


        if (!thread) {
          return interaction.editReply({
            content:
              "❌ Não consegui criar o tópico de comentários. Verifique as permissões de tópicos do bot."
          });
        }


        if (
          typeof db.kurogramSetPostDiscordData ===
          "function"
        ) {
          db.kurogramSetPostDiscordData(
            interaction.guildId,
            postId,
            message.channelId,
            message.id,
            thread.id
          );
        }


        const updatedPost =
          db.kurogramGetPost(
            interaction.guildId,
            postId
          );


        await refreshMessagePost(
          message,
          interaction.guildId,
          updatedPost
        ).catch(
          () => {}
        );


        return interaction.editReply({
          content:
            `💬 Comentários: <#${thread.id}>`
        });

      } catch (error) {
        console.error(
          "❌ Erro ao abrir comentários:",
          error
        );


        return interaction.editReply({
          content:
            "❌ Não foi possível abrir os comentários dessa publicação."
        });
      }
    }


    /* =====================================================
       LIKE
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_like_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_like_",
              ""
            )
        );


      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!post) {
        await interaction.reply({
          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      if (
        db.kurogramHasLiked(
          interaction.guildId,
          postId,
          interaction.user.id
        )
      ) {
        db.kurogramUnlikePost(
          interaction.guildId,
          postId,
          interaction.user.id
        );

      } else {

        if (
          typeof db.kurogramUndislikePost ===
          "function"
        ) {
          db.kurogramUndislikePost(
            interaction.guildId,
            postId,
            interaction.user.id
          );
        }


        db.kurogramLikePost(
          interaction.guildId,
          postId,
          interaction.user.id
        );


        if (
          post.user_id !==
          interaction.user.id
        ) {
          createNotification(
            interaction.guildId,
            post.user_id,
            "like",
            interaction.user.id,
            postId,
            "Alguém curtiu sua publicação."
          );
        }
      }


      await refreshInteractionPost(
        interaction,
        db.kurogramGetPost(
          interaction.guildId,
          postId
        )
      );


      return true;
    }


    /* =====================================================
       DISLIKE
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_dislike_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_dislike_",
              ""
            )
        );


      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!post) {
        await interaction.reply({
          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      if (
        typeof db.kurogramHasDisliked !==
        "function"
      ) {
        await interaction.reply({
          content:
            "❌ Sistema de dislike não disponível.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      if (
        db.kurogramHasDisliked(
          interaction.guildId,
          postId,
          interaction.user.id
        )
      ) {
        db.kurogramUndislikePost(
          interaction.guildId,
          postId,
          interaction.user.id
        );

      } else {

        db.kurogramUnlikePost(
          interaction.guildId,
          postId,
          interaction.user.id
        );


        db.kurogramDislikePost(
          interaction.guildId,
          postId,
          interaction.user.id
        );
      }


      await refreshInteractionPost(
        interaction,
        db.kurogramGetPost(
          interaction.guildId,
          postId
        )
      );


      return true;
    }


    /* =====================================================
       REPOST
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_repost_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_repost_",
              ""
            )
        );


      const clickedPost =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!clickedPost) {
        await interaction.reply({
          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      const original =
        clickedPost.repost_of
          ?
            (
              db.kurogramGetPost(
                interaction.guildId,
                clickedPost.repost_of
              ) ||
              clickedPost
            )
          :
            clickedPost;


      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });


      try {

        let videoBuffer =
          null;

        let videoFileName =
          null;

        let imageSize =
          null;

        let imageFileName =
          null;

        let mediaUrl =
          original.image_url;


        if (
          (
            original.media_type ||
            "image"
          ) ===
          "video"
        ) {
          const video =
            await getVideoForRepost(
              interaction,
              original
            );

          videoBuffer =
            video.buffer;

          videoFileName =
            video.fileName;

          mediaUrl =
            video.url;

        } else {
          const image =
            await getImageForRepost(
              interaction,
              original
            );

          mediaUrl =
            image.url;

          imageSize =
            image.size;

          imageFileName =
            image.fileName;
        }


        const result =
          await publishPost(
            interaction,
            {
              owner:
                interaction.user,

              mediaUrl,

              mediaType:
                original.media_type ||
                "image",

              caption:
                original.caption ||
                "",

              repostOf:
                original.id,

              taggedUsers:
                [],

              videoBuffer,

              videoFileName,

              imageSize,

              imageFileName
            }
          );


        await refreshMessagePost(
          interaction.message,
          interaction.guildId,
          db.kurogramGetPost(
            interaction.guildId,
            clickedPost.id
          )
        )
          .catch(
            () => {}
          );


        if (
          original.user_id !==
          interaction.user.id
        ) {
          createNotification(
            interaction.guildId,
            original.user_id,
            "repost",
            interaction.user.id,
            result.post.id,
            "Alguém republicou sua publicação."
          );
        }


        return interaction.editReply({
          content:
            "🔁 **Republicado!**\n" +
            messageLink(
              interaction.guildId,
              result.message.channelId,
              result.message.id
            )
        });

      } catch (
        error
      ) {

        console.error(
          "❌ Erro ao republicar:",
          error
        );


        return interaction.editReply({
          content:
            `❌ ${error.message || "Não foi possível republicar."}`
        });
      }
    }


    /* =====================================================
       SEGUIR AUTOR DO POST
    ===================================================== */

    /* =====================================================
       VER AUTOR DO POST
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_author_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_author_",
              ""
            )
        );

      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );

      if (
        !post
      ) {
        await interaction.reply({
          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      const target =
        await interaction.client
          .users
          .fetch(
            post.user_id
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
            "❌ Não consegui encontrar o autor da publicação.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      getProfileOrCreate(
        interaction.guildId,
        target
      );


      await interaction.reply({
        embeds: [
          buildProfileEmbed(
            interaction.guildId,
            target
          )
        ],

        components: [
          buildProfileButtons(
            interaction.guildId,
            interaction.user.id,
            target.id
          )
        ],

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    if (
      interaction.customId
        .startsWith(
          "kurogram_followpost_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_followpost_",
              ""
            )
        );


      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!post) {
        await interaction.reply({
          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      if (
        post.user_id ===
        interaction.user.id
      ) {
        await interaction.reply({
          content:
            "❌ Você não pode seguir você mesmo.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      if (
        db.kurogramIsFollowing(
          interaction.guildId,
          interaction.user.id,
          post.user_id
        )
      ) {
        await interaction.reply({
          content:
            "ℹ️ Você já segue o autor.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      db.kurogramFollow(
        interaction.guildId,
        interaction.user.id,
        post.user_id
      );


      createNotification(
        interaction.guildId,
        post.user_id,
        "follow",
        interaction.user.id,
        null,
        "Uma pessoa começou a seguir você."
      );


      await interaction.reply({
        content:
          `💗 Você começou a seguir <@${post.user_id}>.`,

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    /* =====================================================
       SEGUIR PELO PERFIL
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_follow_"
        )
    ) {
      const targetId =
        interaction.customId
          .replace(
            "kurogram_follow_",
            ""
          );


      if (
        targetId ===
        interaction.user.id
      ) {
        await interaction.reply({
          content:
            "❌ Você não pode seguir você mesmo.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      const target =
        await interaction.client
          .users
          .fetch(
            targetId
          )
          .catch(
            () => null
          );


      if (!target) {
        await interaction.reply({
          content:
            "❌ Usuário não encontrado.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      getProfileOrCreate(
        interaction.guildId,
        target
      );


      const following =
        db.kurogramIsFollowing(
          interaction.guildId,
          interaction.user.id,
          targetId
        );


      if (following) {
        db.kurogramUnfollow(interaction.guildId,interaction.user.id,targetId);
      } else {
        if (kurogramNext.isBlocked(interaction.guildId, interaction.user.id, targetId)) {
          await interaction.reply({content:"⛔ Não é possível seguir esse perfil.",flags:MessageFlags.Ephemeral});
          return true;
        }
        const request = kurogramNext.requestFollow(interaction.guildId,interaction.user.id,targetId);
        if (request.private) {
          if(request.created) createNotification(interaction.guildId,targetId,"follow_request",interaction.user.id,null,"Você recebeu um pedido para seguir no Kurogram.");
          await interaction.reply({content:request.created?`📨 Pedido para seguir ${target} enviado.`:`ℹ️ Seu pedido já está pendente.`,flags:MessageFlags.Ephemeral});
          return true;
        }
        db.kurogramFollow(interaction.guildId,interaction.user.id,targetId);
        createNotification(interaction.guildId,targetId,"follow",interaction.user.id,null,"Uma pessoa começou a seguir você.");
      }


      await interaction.update({
        embeds: [
          buildProfileEmbed(
            interaction.guildId,
            target
          )
        ],

        components: [
          buildProfileButtons(
            interaction.guildId,
            interaction.user.id,
            targetId
          )
        ]
      });


      return true;
    }


    /* =====================================================
       POSTS DO PERFIL
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_posts_"
        )
    ) {
      const targetId =
        interaction.customId
          .replace(
            "kurogram_posts_",
            ""
          );


      if (!kurogramNext.canViewProfile(interaction.guildId, interaction.user.id, targetId)) {
        await interaction.reply({content:"🔒 Este perfil é privado.",flags:MessageFlags.Ephemeral});
        return true;
      }
      kurogramNext.recordProfileView(interaction.guildId,targetId,interaction.user.id);
      const posts = getUserPosts(interaction.guildId,targetId,MAX_POSTS_PROFILE * 2)
        .filter(post => kurogramNext.isPostVisible(interaction.guildId, post.id))
        .slice(0, MAX_POSTS_PROFILE);


      if (
        !posts.length
      ) {
        await interaction.reply({
          content:
            "📸 Esse perfil ainda não possui publicações.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }


      const text =
        posts
          .map(
            post => {

              const type =
                (
                  post.media_type ||
                  "image"
                ) ===
                "video"
                  ?
                    "🎬"
                  :
                    "📸";


              const link =
                messageLink(
                  interaction.guildId,
                  post.channel_id,
                  post.message_id
                );


              return (
                `${type} **Post #${post.id}**` +
                (
                  link
                    ?
                      `\n🔗 ${link}`
                    :
                      ""
                )
              );
            }
          )
          .join(
            "\n\n"
          );


      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(
              KUROGRAM_COLOR
            )
            .setTitle(
              "📸 Publicações • Kurogram"
            )
            .setDescription(
              text
            )
            .setTimestamp()
        ],

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    return false;
  },


  /* =======================================================
     MODAL
  ======================================================= */

  async handleModal(
    interaction
  ) {

    if (interaction.customId === 'kurogram_quick_publish_v1') {
      // Upload de mídia pode demorar: reconheça o envio de forma privada imediatamente.
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const uploaded = interaction.fields.getUploadedFiles('kurogram_quick_media', true);
        const {files, kind} = validateQuickMedia(uploaded?.values());
        const first = files[0];
        const caption = String(interaction.fields.getTextInputValue('kurogram_quick_caption') || '').trim();
        const location = String(interaction.fields.getTextInputValue('kurogram_quick_location') || '').trim();
        let taggedUsers = [];
        try {
          taggedUsers = Array.from(interaction.fields.getSelectedUsers('kurogram_quick_tags', false)?.values() || [])
            .filter(user => !user.bot && user.id !== interaction.user.id)
            .slice(0, 5);
        } catch (error) {
          console.error('Kurogram: falha ao ler usuários marcados:', error);
        }

        const result = await publishPost(interaction, {
          owner: interaction.user,
          mediaUrl: first.url,
          mediaType: kind === 'reel' ? 'video' : 'image',
          caption: caption.slice(0, 1000),
          location: location.slice(0, 100),
          taggedUsers,
          imageSize: first.size,
          imageFileName: first.name,
          videoBuffer: kind === 'reel' ? await downloadVideo(first.url, first.size) : null,
          videoFileName: kind === 'reel' ? first.name : null,
          extraMedia: kind === 'post'
            ? files.slice(1).map(file => ({ url:file.url, type:'image', size:file.size, name:file.name }))
            : []
        });
        const link = messageLink(interaction.guildId, result.message.channelId, result.message.id);
        return interaction.editReply({
          content: `✅ **${kind === 'reel' ? 'Reel' : files.length > 1 ? 'Carrossel' : 'Foto'} publicado!**` +
            `\n📸 Post #${result.post.id}` + (link ? `\n🔗 ${link}` : `\n<#${result.message.channelId}>`)
        });
      } catch (error) {
        console.error('Kurogram: erro na publicação rápida:', error);
        return interaction.editReply({
          content: `❌ **Não foi possível publicar.**\n${String(error.message || 'Erro inesperado.').slice(0, 1500)}`
        });
      }
    }



    if (interaction.customId === "kurogram_publish_more_modal") {
      const draft = getPublishDraft(interaction.guildId, interaction.user.id);
      if (!draft) {
        await interaction.reply({
          content: "⌛ Esse rascunho expirou. Use `/kurogram publicar` novamente.",
          flags: MessageFlags.Ephemeral
        });
        return true;
      }

      let uploaded = [];
      try {
        uploaded = Array.from(
          interaction.fields.getUploadedFiles("extra_media", false)?.values?.() || []
        );
      } catch {
        uploaded = [];
      }

      const extraMedia = [];
      for (const attachment of uploaded.slice(0, 4)) {
        if (detectMediaType(attachment) !== "image") {
          await interaction.reply({
            content: "❌ Em **Mais fotos**, envie somente imagens (PNG, JPG, WEBP etc.).",
            flags: MessageFlags.Ephemeral
          });
          return true;
        }
        if (Number(attachment.size || 0) > MAX_IMAGE_BYTES) {
          await interaction.reply({
            content: `❌ **${attachment.name || "Imagem"}** é grande demais para o Kurogram.`,
            flags: MessageFlags.Ephemeral
          });
          return true;
        }

        extraMedia.push({
          url: attachment.url,
          type: "image",
          size: attachment.size,
          name: attachment.name
        });
      }

      let taggedUsers = [];
      try {
        taggedUsers = Array.from(
          interaction.fields.getSelectedUsers("tags", false)?.values?.() || []
        )
          .filter(user => user && !user.bot && user.id !== interaction.user.id)
          .slice(0, 5);
      } catch {
        taggedUsers = [];
      }

      let caption = "";
      try {
        caption = String(
          interaction.fields.getTextInputValue("caption") || ""
        ).trim();
      } catch {}

      const updated = setPublishDraft(
        interaction.guildId,
        interaction.user.id,
        {
          ...draft,
          caption,
          taggedUsers,
          extraMedia
        }
      );

      const payload = buildPublishDraftPayload(updated);

      if (typeof interaction.isFromMessage === "function" && interaction.isFromMessage()) {
        await interaction.update(payload);
      } else {
        await interaction.reply({
          ...payload,
          flags: MessageFlags.Ephemeral
        });
      }

      return true;
    }

    if (interaction.customId.startsWith('kurogram_profilereportmodal_')) {
      const targetId=String(interaction.customId.replace('kurogram_profilereportmodal_',''));
      const reason=interaction.fields.getTextInputValue('reason'); const details=interaction.fields.getTextInputValue('details')||'';
      const id=kurogramNext.createContentReport(interaction.guildId,{reporterId:interaction.user.id,targetId,contentType:'profile',contentId:targetId,reason,details});
      return interaction.reply({content:`🚩 Perfil denunciado. Protocolo **KGR-${String(id).padStart(4,'0')}**.`,flags:MessageFlags.Ephemeral});
    }

    if (interaction.customId.startsWith('kurogram_creportmodal_')) {
      const commentId=Number(interaction.customId.replace('kurogram_creportmodal_',''));
      const comment=kurogramNext.db.prepare('SELECT * FROM kurogram_comments WHERE guild_id=? AND id=?').get(String(interaction.guildId),commentId);
      if(!comment) return interaction.reply({content:'❌ Comentário não encontrado.',flags:MessageFlags.Ephemeral});
      const reason=interaction.fields.getTextInputValue('reason'); const details=interaction.fields.getTextInputValue('details')||'';
      const id=kurogramNext.createContentReport(interaction.guildId,{reporterId:interaction.user.id,targetId:comment.user_id,contentType:'comment',contentId:String(commentId),reason,details});
      return interaction.reply({content:`🚩 Comentário denunciado. Protocolo **KGR-${String(id).padStart(4,'0')}**.`,flags:MessageFlags.Ephemeral});
    }

    if (interaction.customId.startsWith('kurogram_collabmodal_')) {
      const postId=Number(interaction.customId.replace('kurogram_collabmodal_',''));
      const post=db.kurogramGetPost(interaction.guildId,postId);
      if(!post||String(post.user_id)!==String(interaction.user.id)) return interaction.reply({content:'❌ Publicação inválida.',flags:MessageFlags.Ephemeral});
      const userId=String(interaction.fields.getTextInputValue('user_id')||'').replace(/\D/g,'');
      if(!/^\d{17,20}$/.test(userId)||userId===interaction.user.id) return interaction.reply({content:'❌ Discord ID inválido.',flags:MessageFlags.Ephemeral});
      const user=await interaction.client.users.fetch(userId).catch(()=>null);
      if(!user||user.bot) return interaction.reply({content:'❌ Usuário não encontrado.',flags:MessageFlags.Ephemeral});
      const created=kurogramNext.addCollaborator(interaction.guildId,postId,userId);
      if(created){ createNotification(interaction.guildId,userId,'collab_invite',interaction.user.id,postId,`@${getUsername(interaction.guildId,interaction.user.id)} convidou você para colaborar no Post #${postId}.`); }
      return interaction.reply({content:created?`🤝 Convite enviado para ${user}. Ele pode aceitar em **/kurogramplus central → Colaborações**.`:'ℹ️ Esse usuário já foi convidado para essa publicação.',flags:MessageFlags.Ephemeral});
    }

    if (interaction.customId.startsWith('kurogram_reportmodal_')) {
      const postId = Number(interaction.customId.replace('kurogram_reportmodal_', ''));
      const post = db.kurogramGetPost(interaction.guildId, postId);
      if (!post) { await interaction.reply({content:'❌ Publicação não encontrada.',flags:MessageFlags.Ephemeral}); return true; }
      const reason = interaction.fields.getTextInputValue('reason').trim();
      const details = interaction.fields.getTextInputValue('details').trim();
      const link = messageLink(interaction.guildId, post.channel_id, post.message_id) || `Post #${postId}`;
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      try {
        const reportId = kurogramNext.createContentReport(interaction.guildId,{reporterId:interaction.user.id,targetId:post.user_id,contentType:'post',contentId:String(postId),reason,details});
        let protocol = null;
        try {
          const denuncia = require('./denuncia');
          if (typeof denuncia?.helpers?.createReport === 'function') {
            const result = await denuncia.helpers.createReport(interaction.guild,{reporterUserId:interaction.user.id,targetUserId:post.user_id,reason:`Kurogram: ${reason}`,details,placeTime:'Kurogram',witnesses:'',evidence:`Post #${postId}\n${link}`,attachmentUrl:'',attachmentName:''});
            protocol = result?.report?.id ? `DEN-${String(result.report.id).padStart(4,'0')}` : null;
          }
        } catch (error) {
          console.warn('⚠️ Denúncia Kurogram registrada localmente, mas integração com /denuncia falhou:', error?.message || error);
        }
        await interaction.editReply({content:`🚩 Denúncia enviada. Registro Kurogram **KGR-${String(reportId).padStart(4,'0')}**${protocol?` • Protocolo **${protocol}**`:''}.`});
      } catch (error) {
        await interaction.editReply({content:`❌ ${error.message || 'Não foi possível registrar a denúncia.'}`});
      }
      return true;
    }

    /* =====================================================
       PUBLICAR RESPOSTA A COMENTÁRIO
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_creplymodal_"
        )
    ) {
      const raw =
        interaction.customId
          .replace(
            "kurogram_creplymodal_",
            ""
          );

      const splitAt =
        raw.indexOf(
          "_"
        );

      if (
        splitAt ===
        -1
      ) {
        return false;
      }

      const postId =
        Number(
          raw.slice(
            0,
            splitAt
          )
        );

      const targetUserId =
        raw.slice(
          splitAt +
          1
        );

      const content =
        interaction.fields
          .getTextInputValue(
            "content"
          )
          .trim();

      if (
        !content
      ) {
        await interaction.reply({
          content:
            "❌ A resposta não pode ficar vazia.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );

      if (
        !post
      ) {
        await interaction.reply({
          content:
            "❌ Essa publicação não existe mais.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (!canCommentOnPost(interaction.guildId, interaction.user.id, post)) {
        await interaction.reply({content:"🔒 O autor restringiu os comentários desta publicação.",flags:MessageFlags.Ephemeral});
        return true;
      }

      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });

      try {
        const thread =
          await ensureCommentsThread(
            interaction,
            post
          );

        if (
          !thread
        ) {
          return interaction.editReply({
            content:
              "❌ Não consegui abrir o tópico de comentários dessa publicação."
          });
        }

        const commenterProfile =
          getProfileOrCreate(
            interaction.guildId,
            interaction.user
          );

        const targetUser =
          await interaction.client
            .users
            .fetch(
              targetUserId
            )
            .catch(
              () =>
                null
            );

        const targetProfile =
          targetUser
            ? getProfileOrCreate(
                interaction.guildId,
                targetUser
              )
            : (
                db.kurogramGetProfile(
                  interaction.guildId,
                  targetUserId
                ) || {
                  username:
                    "usuario"
                }
              );

        const commentId = typeof db.kurogramAddComment === "function"
          ? db.kurogramAddComment(interaction.guildId,postId,interaction.user.id,content)
          : null;

        const replyMessage =
          await thread.send({
            content:
              targetUserId !== interaction.user.id
                ? `<@${targetUserId}>`
                : undefined,

            embeds: [
              buildCommentCard({
                guildId:
                  interaction.guildId,

                user:
                  interaction.user,

                profile:
                  commenterProfile,

                content,

                postId,

                replyToProfile:
                  targetProfile
              })
            ],

            components: [
              buildCommentReplyRow(
                postId,
                interaction.user.id,
                commentId,
                interaction.guildId
              )
            ],

            allowedMentions: {
              parse: [],
              users:
                targetUserId !== interaction.user.id
                  ? [targetUserId]
                  : []
            }
          });

        /*
        Notificação externa da resposta:
        além da marcação no tópico, tenta enviar uma DM
        com link direto para a mensagem respondida.
        */
        await notifyCommentReply({
          interaction,
          targetUser,
          targetUserId,
          targetProfile,
          commenterProfile,
          postId,
          thread,
          replyMessage,
          content
        }).catch(() => null);

        /*
        Notifica quem recebeu a resposta.
        */
        if (
          targetUserId !==
          interaction.user.id
        ) {
          createNotification(
            interaction.guildId,
            targetUserId,
            "comment",
            interaction.user.id,
            postId,
            `@${commenterProfile.username} respondeu ao seu comentário.`
          );
        }

        /*
        Também avisa o dono da publicação se ele não
        for a pessoa respondida nem quem respondeu.
        */
        if (
          post.user_id !==
            interaction.user.id &&
          post.user_id !==
            targetUserId
        ) {
          createNotification(
            interaction.guildId,
            post.user_id,
            "comment",
            interaction.user.id,
            postId,
            `@${commenterProfile.username} respondeu nos comentários da sua publicação.`
          );
        }

        const freshPost =
          db.kurogramGetPost(
            interaction.guildId,
            postId
          );

        if (
          freshPost?.channel_id &&
          freshPost?.message_id
        ) {
          const channel =
            await interaction.client
              .channels
              .fetch(
                freshPost.channel_id
              )
              .catch(
                () =>
                  null
              );

          const message =
            channel?.isTextBased() &&
            channel.messages
              ? await channel.messages
                  .fetch(
                    freshPost.message_id
                  )
                  .catch(
                    () =>
                      null
                  )
              : null;

          if (
            message
          ) {
            await refreshMessagePost(
              message,
              interaction.guildId,
              freshPost
            ).catch(
              () =>
                null
            );
          }
        }

        return interaction.editReply({
          content:
            `✅ Resposta publicada em <#${thread.id}>.`
        });

      } catch (
        error
      ) {
        console.error(
          "❌ Erro ao responder comentário no Kurogram:",
          error
        );

        return interaction.editReply({
          content:
            `❌ ${error.message || "Não foi possível publicar a resposta."}`
        });
      }
    }


    /* =====================================================
       PUBLICAR COMENTÁRIO
    ===================================================== */

    if (
      interaction.customId
        .startsWith(
          "kurogram_comment_"
        )
    ) {
      const postId =
        Number(
          interaction.customId
            .replace(
              "kurogram_comment_",
              ""
            )
        );

      const content =
        interaction.fields
          .getTextInputValue(
            "content"
          )
          .trim();

      if (
        !content
      ) {
        await interaction.reply({
          content:
            "❌ O comentário não pode ficar vazio.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );

      if (
        !post
      ) {
        await interaction.reply({
          content:
            "❌ Essa publicação não existe mais.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (!canCommentOnPost(interaction.guildId, interaction.user.id, post)) {
        await interaction.reply({content:"🔒 O autor restringiu os comentários desta publicação.",flags:MessageFlags.Ephemeral});
        return true;
      }

      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });

      try {
        const thread =
          await ensureCommentsThread(
            interaction,
            post
          );

        if (
          !thread
        ) {
          return interaction.editReply({
            content:
              "❌ Não consegui abrir o tópico de comentários dessa publicação."
          });
        }

        const commenterProfile =
          getProfileOrCreate(
            interaction.guildId,
            interaction.user
          );

        const commentId =
          typeof db.kurogramAddComment ===
            "function"
            ? db.kurogramAddComment(
                interaction.guildId,
                postId,
                interaction.user.id,
                content
              )
            : null;

        await thread.send({
          embeds: [
            buildCommentCard({
              guildId:
                interaction.guildId,

              user:
                interaction.user,

              profile:
                commenterProfile,

              content,

              postId
            })
          ],

          components: [
            buildCommentReplyRow(
              postId,
              interaction.user.id,
              commentId,
              interaction.guildId
            )
          ],

          allowedMentions: {
            parse: []
          }
        });

        if (
          post.user_id !==
          interaction.user.id
        ) {
          createNotification(
            interaction.guildId,
            post.user_id,
            "comment",
            interaction.user.id,
            postId,
            `@${commenterProfile.username} comentou na sua publicação.`
          );
        }

        const freshPost =
          db.kurogramGetPost(
            interaction.guildId,
            postId
          );

        if (
          freshPost?.channel_id &&
          freshPost?.message_id
        ) {
          const channel =
            await interaction.client
              .channels
              .fetch(
                freshPost.channel_id
              )
              .catch(
                () =>
                  null
              );

          const message =
            channel?.isTextBased() &&
            channel.messages
              ? await channel.messages
                  .fetch(
                    freshPost.message_id
                  )
                  .catch(
                    () =>
                      null
                  )
              : null;

          if (
            message
          ) {
            await refreshMessagePost(
              message,
              interaction.guildId,
              freshPost
            ).catch(
              () =>
                null
            );
          }
        }

        return interaction.editReply({
          content:
            `✅ Comentário publicado em <#${thread.id}>.`
        });

      } catch (
        error
      ) {
        console.error(
          "❌ Erro ao comentar no Kurogram:",
          error
        );

        return interaction.editReply({
          content:
            `❌ ${error.message || "Não foi possível publicar o comentário."}`
        });
      }
    }


    if (
      interaction.customId !==
      "kurogram_edit_profile"
    ) {
      return false;
    }


    const username =
      cleanUsername(
        interaction.fields
          .getTextInputValue(
            "username"
          )
      );


    const displayName =
      interaction.fields
        .getTextInputValue(
          "display_name"
        )
        .trim();


    const bio =
      interaction.fields
        .getTextInputValue(
          "bio"
        )
        .trim();


    const avatarUrl =
      interaction.fields
        .getTextInputValue(
          "avatar_url"
        )
        .trim();


    if (
      !validUsername(
        username
      )
    ) {
      await interaction.reply({
        content:
          "❌ Nome de usuário inválido.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }


    if (
      !displayName
    ) {
      await interaction.reply({
        content:
          "❌ Nome de exibição inválido.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }


    if (
      !validAvatarUrl(
        avatarUrl
      )
    ) {
      await interaction.reply({
        content:
          "❌ URL da foto inválida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }


    getProfileOrCreate(
      interaction.guildId,
      interaction.user
    );


    try {

      db.kurogramUpdateProfile(
        interaction.guildId,
        interaction.user.id,
        username,
        displayName,
        bio
      );


      if (
        typeof db.kurogramUpdateAvatar ===
        "function"
      ) {
        db.kurogramUpdateAvatar(
          interaction.guildId,
          interaction.user.id,
          avatarUrl ||
            getAvatar(
              interaction.user
            )
        );
      }

    } catch (
      error
    ) {

      console.error(
        "❌ Erro ao editar perfil:",
        error
      );


      await interaction.reply({
        content:
          `❌ ${error.message || "Não foi possível editar o perfil."}`,

        flags:
          MessageFlags.Ephemeral
      });


      return true;
    }


    await interaction.reply({
      content:
        "✅ Perfil atualizado.",

      embeds: [
        buildProfileEmbed(
          interaction.guildId,
          interaction.user
        )
      ],

      components: [
        buildProfileButtons(
          interaction.guildId,
          interaction.user.id,
          interaction.user.id
        )
      ],

      flags:
        MessageFlags.Ephemeral
    });


    return true;
  }
};


command.helpers = {
  ...(command.helpers || {}),
  refreshPostById,
  publishPost,
  buildPostContainer,
  findDiscordPostMessageById,
  recoverPostById
};

module.exports =
  command;