const db = require("./database");
const { getChannelId } = require("../../utils/guild-customization");

const KUROX_CHANNEL_IDS = [
  process.env.KUROX_CHANNEL_ID || null,
  process.env.KUROX_EXTRA_CHANNEL_ID || null
];

function getKuroxChannelIds(guildId) {
  return [
    getChannelId(guildId, "microblog", KUROX_CHANNEL_IDS[0]),
    getChannelId(guildId, "microblog_extra", KUROX_CHANNEL_IDS[1])
  ].filter(Boolean);
}

const COOLDOWNS = new Map();


/*
==========================================================
                      USERNAME
==========================================================
*/

function cleanUsername(
  value
) {
  return String(
    value || ""
  )
    .toLowerCase()
    .trim()
    .replace(
      /^@/,
      ""
    )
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
  value
) {
  return /^[a-z0-9._]{2,30}$/.test(
    String(
      value || ""
    )
  );
}


/*
==========================================================
                         URL
==========================================================
*/

function validHttpUrl(
  value
) {

  if (!value) {
    return true;
  }


  try {

    const url =
      new URL(
        value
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


/*
==========================================================
                        AVATAR
==========================================================
*/

function avatarOf(
  user,
  size = 512
) {

  return user.displayAvatarURL({
    extension:
      "png",

    size
  });
}


/*
==========================================================
                    CRIAR PERFIL
==========================================================
*/

function getOrCreateProfile(
  guildId,
  user
) {

  let profile =
    db.getProfile(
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


  /*
  Se o nome do Discord não gerar
  username válido, cria um automático.
  */

  if (
    !validUsername(
      username
    )
  ) {

    username =
      `user${user.id.slice(-6)}`;
  }


  /*
  Verifica username duplicado.
  */

  const existing =
    db.getProfileByUsername(
      guildId,
      username
    );


  if (existing) {

    username =
      `${username.slice(0, 22)}_${user.id.slice(-6)}`;
  }


  return db.createProfile(

    guildId,

    user.id,

    username,

    user.globalName ||
      user.username,

    avatarOf(
      user
    )
  );
}


/*
==========================================================
                CANAIS OFICIAIS
==========================================================
*/

function isAllowedChannel(
  guildId,
  channelId
) {

  return getKuroxChannelIds(guildId).includes(
    String(
      channelId
    )
  );
}


function allowedChannelsText(guildId) {

  return getKuroxChannelIds(guildId)
    .map(
      id =>
        `<#${id}>`
    )
    .join(
      "\n"
    );
}


/*
==========================================================
                  LIMPAR CONTEÚDO
==========================================================
*/

function sanitizeContent(
  input,
  max = 500
) {

  return String(
    input || ""
  )

    .replace(
      /@everyone/gi,
      "@\u200beveryone"
    )

    .replace(
      /@here/gi,
      "@\u200bhere"
    )

    .trim()

    .slice(
      0,
      max
    );
}


/*
==========================================================
                     HASHTAGS
==========================================================
*/

function extractHashtags(
  content
) {

  const matches =
    String(
      content || ""
    )
      .match(
        /#[\p{L}\p{N}_]{2,50}/gu
      ) ||
    [];


  return [
    ...new Set(
      matches.map(
        tag =>
          tag
            .slice(
              1
            )
            .toLowerCase()
      )
    )
  ]
    .slice(
      0,
      20
    );
}


/*
==========================================================
                     MENÇÕES
==========================================================
*/

function extractUsernames(
  content
) {

  const matches =
    String(
      content || ""
    )
      .match(
        /@[a-z0-9._]{2,30}/gi
      ) ||
    [];


  return [
    ...new Set(
      matches.map(
        item =>
          cleanUsername(
            item
          )
      )
    )
  ]
    .slice(
      0,
      20
    );
}


function escapeRegex(
  value
) {

  return String(
    value
  )
    .replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
}


function renderKuroxMentions(
  guildId,
  content
) {

  let output =
    String(
      content || ""
    );


  const usernames =
    extractUsernames(
      output
    );


  const mentionedProfiles =
    [];


  for (
    const username
    of usernames
  ) {

    const profile =
      db.getProfileByUsername(
        guildId,
        username
      );


    if (!profile) {

      continue;
    }


    mentionedProfiles.push(
      profile
    );


    const regex =
      new RegExp(
        `@${escapeRegex(username)}\\b`,
        "gi"
      );


    output =
      output.replace(
        regex,
        `<@${profile.user_id}>`
      );
  }


  return {

    content:
      output,

    mentionedProfiles
  };
}


/*
==========================================================
               SALVAR HASHTAGS
==========================================================
*/

function storeHashtags(
  guildId,
  postId,
  content
) {

  db.replaceHashtags(

    guildId,

    postId,

    extractHashtags(
      content
    )
  );
}


/*
==========================================================
              NOTIFICAR MENÇÕES
==========================================================
*/

function notifyMentions(
  guildId,
  post,
  actorProfile,
  mentionedProfiles
) {

  for (
    const profile
    of mentionedProfiles
  ) {

    if (
      profile.user_id ===
      post.user_id
    ) {

      continue;
    }


    db.createNotification(

      guildId,

      profile.user_id,

      "mention",

      actorProfile.user_id,

      post.id,

      `@${actorProfile.username} mencionou você no kuroX.`
    );
  }
}


/*
==========================================================
                    RESTRIÇÕES
==========================================================
*/

function restrictionState(
  guildId,
  userId
) {

  return {

    banned:
      Boolean(
        db.getRestriction(
          guildId,
          userId,
          "ban"
        )
      ),

    muted:
      Boolean(
        db.getRestriction(
          guildId,
          userId,
          "mute"
        )
      )
  };
}


function canView(
  guildId,
  userId
) {

  return !restrictionState(
    guildId,
    userId
  ).banned;
}


function canCreateContent(
  guildId,
  userId
) {

  const state =
    restrictionState(
      guildId,
      userId
    );


  return (
    !state.banned &&
    !state.muted
  );
}


function assertCanInteract(
  guildId,
  userId,
  mode = "create"
) {

  const state =
    restrictionState(
      guildId,
      userId
    );


  if (
    state.banned
  ) {

    throw new Error(
      "Sua conta está banida do kuroX."
    );
  }


  if (
    mode ===
      "create" &&
    state.muted
  ) {

    throw new Error(
      "Sua conta está silenciada no kuroX."
    );
  }
}


/*
==========================================================
                     COOLDOWN
==========================================================
*/

function cooldown(
  key,
  durationMs
) {

  const now =
    Date.now();


  const expires =
    COOLDOWNS.get(
      key
    ) ||
    0;


  if (
    expires >
    now
  ) {

    return Math.ceil(
      (
        expires -
        now
      ) /
      1000
    );
  }


  COOLDOWNS.set(
    key,
    now +
      durationMs
  );


  return 0;
}


/*
==========================================================
                        LINKS
==========================================================
*/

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


/*
==========================================================
                         DATA
==========================================================
*/

function formatDate(
  timestamp
) {

  try {

    return new Intl.DateTimeFormat(
      "pt-BR",
      {

        timeZone:
          "America/Sao_Paulo",

        day:
          "2-digit",

        month:
          "2-digit",

        year:
          "numeric",

        hour:
          "2-digit",

        minute:
          "2-digit"
      }
    )
      .format(
        new Date(
          timestamp
        )
      );

  } catch {

    return new Date(
      timestamp
    )
      .toLocaleString(
        "pt-BR"
      );
  }
}


/*
==========================================================
                     VERIFICADO
==========================================================
*/

function verifiedMark(
  profile
) {

  return Number(
    profile?.verified
  ) === 1

    ? " ✔"

    : "";
}


/*
==========================================================
                   NOME DO PERFIL
==========================================================
*/

function profileDisplay(
  profile
) {

  if (!profile) {

    return "@usuario";
  }


  return (
    `${profile.display_name}` +
    `${verifiedMark(profile)}` +
    ` • @${profile.username}`
  );
}


/*
==========================================================
                 BUSCAR USUÁRIO DISCORD
==========================================================
*/

async function resolveDiscordUser(
  client,
  userId
) {

  return client.users
    .fetch(
      userId
    )
    .catch(
      () => null
    );
}


/*
==========================================================
              BUSCAR USUÁRIO PELO @ KUROX
==========================================================
*/

async function resolveKuroxUsername(
  client,
  guildId,
  raw
) {

  const username =
    cleanUsername(
      raw
    );


  const profile =
    db.getProfileByUsername(
      guildId,
      username
    );


  if (!profile) {

    return null;
  }


  const user =
    await resolveDiscordUser(
      client,
      profile.user_id
    );


  return {
    profile,
    user
  };
}


/*
==========================================================
                    EXPORTAÇÕES
==========================================================
*/

module.exports = {

  KUROX_CHANNEL_IDS,
  getKuroxChannelIds,

  cleanUsername,
  validUsername,
  validHttpUrl,

  avatarOf,
  getOrCreateProfile,

  isAllowedChannel,
  allowedChannelsText,

  sanitizeContent,

  extractHashtags,
  extractUsernames,

  renderKuroxMentions,
  storeHashtags,
  notifyMentions,

  restrictionState,
  canView,
  canCreateContent,
  assertCanInteract,

  cooldown,

  messageLink,
  threadLink,

  formatDate,

  verifiedMark,
  profileDisplay,

  resolveDiscordUser,
  resolveKuroxUsername

};