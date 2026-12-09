const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

const FOOTER = "GAKURAN RP IMPACT BR • KuroMatch";
const { getConfiguredCommandName } = require("../../utils/guild-customization");

const COLOR = 0xec4899;
const MIN_CHARACTER_AGE = 13;
const PASS_COOLDOWN_DAYS = 7;
const MATCHES_PER_PAGE = 5;

function clampText(value, max, fallback = "") {
  const text = String(value ?? "").trim();
  return (text || fallback).slice(0, max);
}

function validateUrl(value) {
  const text = String(value ?? "").trim();

  if (!text) return "";

  try {
    const url = new URL(text);

    if (!["https:", "http:"].includes(url.protocol)) {
      return null;
    }

    return url.toString().slice(0, 1000);
  } catch {
    return null;
  }
}

function normalizeInterests(value) {
  return String(value ?? "")
    .split(/[,\n;|]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((x) => x.slice(0, 30))
    .join(", ");
}

function interestsArray(value) {
  return String(value ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}

function getPopularity(counts) {
  const score =
    Number(counts.likes || 0) +
    Number(counts.superlikes || 0) * 2 +
    Number(counts.matches || 0) * 3;

  if (score >= 30) return "🔥 Em alta";
  if (score >= 15) return "✨ Popular";
  if (score >= 5) return "💕 Conhecido";

  return "🌱 Novo por aqui";
}

function formatInterests(value) {
  const items = String(value ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

  return items.length
    ? items.join(" • ")
    : "Ainda não informado";
}

function dayKeySaoPaulo(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  const map = Object.fromEntries(
    parts.map((p) => [p.type, p.value])
  );

  return `${map.year}-${map.month}-${map.day}`;
}

function recentPassCutoff() {
  return (
    Date.now() -
    PASS_COOLDOWN_DAYS *
      24 *
      60 *
      60 *
      1000
  );
}

function buildProfileEmbed(
  user,
  profile,
  counts
) {

  const displayName =
    profile.display_name ||
    user.username;


  const age =
    Number(
      profile.age ||
      0
    );


  const gender =
    profile.gender ||
    "Não informado";


  const location =
    profile.location ||
    "Não informada";


  const lookingFor =
    profile.looking_for ||
    "Não informado";


  const bio =
    profile.bio ||
    "Sem bio ainda.";


  const phrase =
    profile.phrase

      ? `> ${profile.phrase}`

      : null;


  const interests =
    formatInterests(
      profile.interests
    );


  const popularity =
    getPopularity(
      counts
    );


  const likes =
    Number(
      counts.likes ||
      0
    );


  const superlikes =
    Number(
      counts.superlikes ||
      0
    );


  const matches =
    Number(
      counts.matches ||
      0
    );


  const description =
    [

      `## ${displayName}, ${age}`,

      `-# ${user} • ${gender} • 📍 ${location}`,

      phrase,

      "",

      "### 📝 Sobre mim",

      bio,

      "",

      "### ✨ Interesses",

      interests,

      "",

      `💘 **Procurando:** ${lookingFor}`,

      "",

      "━━━━━━━━━━━━━━━━━━━━",

      `❤️ **${likes}** likes  •  ` +
      `⭐ **${superlikes}** Super Likes  •  ` +
      `💞 **${matches}** matches`,

      `🔥 **${popularity}**`

    ]
      .filter(
        Boolean
      )
      .join(
        "\n"
      );


  const embed =
    new EmbedBuilder()

      .setColor(
        COLOR
      )

      .setAuthor({

        name:
          `KuroMatch • @${user.username}`,

        iconURL:
          user.displayAvatarURL?.({
            extension:
              "png",

            size:
              256
          }) ||
          undefined
      })

      .setDescription(
        description
      )

      .setFooter({
        text:
          FOOTER
      })

      .setTimestamp(

        new Date(
          profile.updated_at ||
          profile.created_at ||
          Date.now()
        )
      );


  const avatar =
    user.displayAvatarURL?.({

      extension:
        "png",

      size:
        512
    });


  const photo =
    profile.photo ||
    avatar;


  const banner =
    profile.banner;


  if (
    banner
  ) {

    embed.setImage(
      banner
    );


    if (
      photo
    ) {

      embed.setThumbnail(
        photo
      );
    }

  } else if (
    photo
  ) {

    embed.setImage(
      photo
    );
  }


  return embed;
}

function buildDiscoveryEmbed(
  user,
  profile,
  remaining
) {

  const displayName =
    profile.display_name ||
    user.username;


  const age =
    Number(
      profile.age ||
      0
    );


  const gender =
    profile.gender ||
    "Não informado";


  const location =
    profile.location ||
    "Não informada";


  const lookingFor =
    profile.looking_for ||
    "Não informado";


  const bio =
    profile.bio ||
    "Sem bio ainda.";


  const phrase =
    profile.phrase

      ? `> ${profile.phrase}`

      : null;


  const description =
    [

      `## ${displayName}, ${age}`,

      `-# ${gender} • 📍 ${location}`,

      phrase,

      "",

      bio,

      "",

      "### ✨ Interesses",

      formatInterests(
        profile.interests
      ),

      "",

      `💘 **Procurando:** ${lookingFor}`

    ]
      .filter(
        Boolean
      )
      .join(
        "\n"
      );


  const totalRemaining =
    Math.max(
      1,
      Number(
        remaining ||
        0
      )
    );


  const embed =
    new EmbedBuilder()

      .setColor(
        COLOR
      )

      .setAuthor({

        name:
          "Descobrir • KuroMatch",

        iconURL:
          user.displayAvatarURL?.({

            extension:
              "png",

            size:
              256
          }) ||
          undefined
      })

      .setDescription(
        description
      )

      .setFooter({

        text:
          `${FOOTER} • ` +
          `${totalRemaining} ` +
          `perfil${totalRemaining === 1 ? "" : "is"} ` +
          `disponível${totalRemaining === 1 ? "" : "is"}`
      });


  const avatar =
    user.displayAvatarURL?.({

      extension:
        "png",

      size:
        512
    });


  const photo =
    profile.photo ||
    avatar;


  const banner =
    profile.banner;


  if (
    banner
  ) {

    embed.setImage(
      banner
    );


    if (
      photo
    ) {

      embed.setThumbnail(
        photo
      );
    }

  } else if (
    photo
  ) {

    embed.setImage(
      photo
    );
  }


  return embed;
}

function buildNoProfilesEmbed(guildId) {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(
      "💕 Fim da descoberta • KuroMatch"
    )
    .setDescription(
      [
        "Você chegou ao fim dos perfis disponíveis por enquanto.",
        "",
        "Isso pode acontecer porque você já viu os perfis elegíveis, curtiu alguém ou passou perfis recentemente.",
        "",
        "❌ **Perfis passados**",
        "Podem voltar a aparecer depois de **7 dias**.",
        "",
        "👁️ **Perfis ocultos ou bloqueados**",
        "Não aparecem na sua descoberta.",
        "",
        "━━━━━━━━━━━━━━━━━━━━",
        "",
        `-# Tente /${getConfiguredCommandName(guildId, "kuromatch")} descobrir novamente mais tarde.`
      ].join("\n")
    )
    .setFooter({
      text: FOOTER
    });
}

function buildMatchEmbed(
  userA,
  userB
) {

  const nameA =
    userA?.globalName ||
    userA?.username ||
    "Usuário";


  const nameB =
    userB?.globalName ||
    userB?.username ||
    "Usuário";


  const usernameA =
    userA?.username ||
    "usuario";


  const usernameB =
    userB?.username ||
    "usuario";


  const mentionA =
    userA?.id
      ? `<@${userA.id}>`
      : String(
          userA ||
          nameA
        );


  const mentionB =
    userB?.id
      ? `<@${userB.id}>`
      : String(
          userB ||
          nameB
        );


  const embed =
    new EmbedBuilder()

      .setColor(
        0xf43f5e
      )

      .setAuthor({

        name:
          "KuroMatch • Novo Match",

        iconURL:
          userA?.displayAvatarURL?.({

            extension:
              "png",

            size:
              256
          }) ||
          undefined
      })

      .setTitle(
        "💞 DEU MATCH!"
      )

      .setDescription(
        [
          `## ${nameA} ❤️ ${nameB}`,

          `-# @${usernameA}  ×  @${usernameB}`,

          "",

          `${mentionA} e ${mentionB} se curtiram no **KuroMatch**.`,

          "",

          "━━━━━━━━━━━━━━━━━━━━",

          "💬 Agora vocês podem conversar.",

          "👤 Use **Ver Perfil** para conhecer melhor o seu match.",

          "",

          "> O resto é com vocês. 👀"
        ]
          .join(
            "\n"
          )
      )

      .setFooter({
        text:
          FOOTER
      })

      .setTimestamp();


  const avatarA =
    userA?.displayAvatarURL?.({

      extension:
        "png",

      size:
        512
    });


  const avatarB =
    userB?.displayAvatarURL?.({

      extension:
        "png",

      size:
        512
    });


  if (
    avatarA
  ) {

    embed.setThumbnail(
      avatarA
    );
  }


  if (
    avatarB
  ) {

    embed.setImage(
      avatarB
    );
  }


  return embed;
}

function buildSuperLikeEmbed(
  fromUser
) {

  const displayName =
    fromUser?.globalName ||
    fromUser?.username ||
    "Alguém";


  const username =
    fromUser?.username ||
    "usuario";


  const mention =
    fromUser?.id

      ? `<@${fromUser.id}>`

      : displayName;


  const embed =
    new EmbedBuilder()

      .setColor(
        0xf59e0b
      )

      .setAuthor({

        name:
          "KuroMatch • Super Like",

        iconURL:
          fromUser?.displayAvatarURL?.({

            extension:
              "png",

            size:
              256
          }) ||
          undefined
      })

      .setTitle(
        "⭐ VOCÊ RECEBEU UM SUPER LIKE!"
      )

      .setDescription(
        [
          `## ${displayName} realmente gostou do seu perfil.`,

          `-# @${username}`,

          "",

          `${mention} enviou um **Super Like** para você.`,

          "",

          "━━━━━━━━━━━━━━━━━━━━",

          "⭐ Um Super Like demonstra interesse especial.",

          "❤️ Isso ainda não significa que vocês deram match.",

          "",

          "> Curta de volta para descobrir. 👀"
        ]
          .join(
            "\n"
          )
      )

      .setFooter({
        text:
          FOOTER
      })

      .setTimestamp();


  const avatar =
    fromUser?.displayAvatarURL?.({

      extension:
        "png",

      size:
        512
    });


  if (
    avatar
  ) {

    embed.setImage(
      avatar
    );
  }


  return embed;
}

function discoveryRow(
  ownerId,
  targetId
) {
  return new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(
          `km:discover:${ownerId}:${targetId}:pass`
        )
        .setLabel("Passar")
        .setEmoji("❌")
        .setStyle(
          ButtonStyle.Secondary
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:discover:${ownerId}:${targetId}:like`
        )
        .setLabel("Curtir")
        .setEmoji("❤️")
        .setStyle(
          ButtonStyle.Success
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:discover:${ownerId}:${targetId}:superlike`
        )
        .setLabel("Super Like")
        .setEmoji("⭐")
        .setStyle(
          ButtonStyle.Primary
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:discover:${ownerId}:${targetId}:view`
        )
        .setLabel("Ver Perfil")
        .setEmoji("👤")
        .setStyle(
          ButtonStyle.Secondary
        )
    );
}

function profileRow(
  ownerId
) {
  return new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(
          `km:profile:${ownerId}:edit`
        )
        .setLabel(
          "Editar perfil"
        )
        .setEmoji("✏️")
        .setStyle(
          ButtonStyle.Primary
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:profile:${ownerId}:matches`
        )
        .setLabel(
          "Matches"
        )
        .setEmoji("💞")
        .setStyle(
          ButtonStyle.Success
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:profile:${ownerId}:config`
        )
        .setLabel(
          "Configurações"
        )
        .setEmoji("⚙️")
        .setStyle(
          ButtonStyle.Secondary
        )
    );
}

function editMenuRows(
  ownerId
) {
  return [
    new ActionRowBuilder()
      .addComponents(

        new ButtonBuilder()
          .setCustomId(
            `km:edit:${ownerId}:identity`
          )
          .setLabel(
            "Identidade"
          )
          .setEmoji("👤")
          .setStyle(
            ButtonStyle.Primary
          ),

        new ButtonBuilder()
          .setCustomId(
            `km:edit:${ownerId}:details`
          )
          .setLabel(
            "Detalhes"
          )
          .setEmoji("✨")
          .setStyle(
            ButtonStyle.Secondary
          ),

        new ButtonBuilder()
          .setCustomId(
            `km:edit:${ownerId}:media`
          )
          .setLabel(
            "Foto & banner"
          )
          .setEmoji("🖼️")
          .setStyle(
            ButtonStyle.Secondary
          ),

        new ButtonBuilder()
          .setCustomId(
            `km:edit:${ownerId}:config`
          )
          .setLabel(
            "Preferências"
          )
          .setEmoji("⚙️")
          .setStyle(
            ButtonStyle.Secondary
          )
      )
  ];
}

function configRow(
  ownerId,
  profile
) {
  return new ActionRowBuilder()
    .addComponents(

      new ButtonBuilder()
        .setCustomId(
          `km:cfg:${ownerId}:enabled`
        )
        .setLabel(
          profile.enabled
            ? "Perfil visível"
            : "Perfil oculto"
        )
        .setEmoji(
          profile.enabled
            ? "👁️"
            : "🙈"
        )
        .setStyle(
          profile.enabled
            ? ButtonStyle.Success
            : ButtonStyle.Danger
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:cfg:${ownerId}:notifications`
        )
        .setLabel(
          profile.notifications
            ? "Notificações ON"
            : "Notificações OFF"
        )
        .setEmoji(
          profile.notifications
            ? "🔔"
            : "🔕"
        )
        .setStyle(
          profile.notifications
            ? ButtonStyle.Success
            : ButtonStyle.Secondary
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:cfg:${ownerId}:allow_superlike`
        )
        .setLabel(
          profile.allow_superlike
            ? "Super Likes ON"
            : "Super Likes OFF"
        )
        .setEmoji("⭐")
        .setStyle(
          profile.allow_superlike
            ? ButtonStyle.Success
            : ButtonStyle.Secondary
        )
    );
}

function matchActionRow(
  ownerId,
  otherUserId,
  guildId
) {
  return new ActionRowBuilder()
    .addComponents(

      new ButtonBuilder()
        .setLabel(
          "Conversar"
        )
        .setEmoji("💬")
        .setStyle(
          ButtonStyle.Link
        )
        .setURL(
          `https://discord.com/users/${otherUserId}`
        ),

      new ButtonBuilder()
        .setCustomId(
          `km:matchprofile:${guildId}:${ownerId}:${otherUserId}`
        )
        .setLabel(
          "Ver Perfil"
        )
        .setEmoji("👤")
        .setStyle(
          ButtonStyle.Primary
        )
    );
}

function makeInput(
  id,
  label,
  style,
  required,
  value,
  maxLength
) {
  const input =
    new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(style)
      .setRequired(required)
      .setMaxLength(
        maxLength
      );

  if (value) {
    input.setValue(
      String(value).slice(
        0,
        maxLength
      )
    );
  }

  return new ActionRowBuilder()
    .addComponents(input);
}

function identityModal(
  ownerId,
  profile = null,
  mode = "identity"
) {
  const creating =
    mode === "create";

  return new ModalBuilder()
    .setCustomId(
      `km:modal:${mode}:${ownerId}`
    )
    .setTitle(
      creating
        ? "Criar seu KuroMatch"
        : "Identidade • KuroMatch"
    )
    .addComponents(
      makeInput(
        "display_name",
        "Nome do personagem",
        TextInputStyle.Short,
        true,
        profile?.display_name,
        32
      ),

      makeInput(
        "age",
        "Idade do personagem (13–99)",
        TextInputStyle.Short,
        true,
        profile?.age,
        3
      ),

      makeInput(
        "gender",
        "Gênero / identidade",
        TextInputStyle.Short,
        true,
        profile?.gender,
        30
      ),

      makeInput(
        "looking_for",
        "Quem você procura?",
        TextInputStyle.Short,
        true,
        profile?.looking_for,
        60
      ),

      makeInput(
        "bio",
        "Sobre você",
        TextInputStyle.Paragraph,
        true,
        profile?.bio,
        500
      )
    );
}

function detailsModal(
  ownerId,
  profile
) {
  return new ModalBuilder()
    .setCustomId(
      `km:modal:details:${ownerId}`
    )
    .setTitle(
      "Detalhes • KuroMatch"
    )
    .addComponents(
      makeInput(
        "phrase",
        "Frase do perfil",
        TextInputStyle.Short,
        false,
        profile?.phrase,
        120
      ),

      makeInput(
        "location",
        "Localização dentro do RP",
        TextInputStyle.Short,
        false,
        profile?.location,
        80
      ),

      makeInput(
        "interests",
        "Interesses separados por vírgulas",
        TextInputStyle.Paragraph,
        false,
        profile?.interests,
        300
      )
    );
}

function mediaModal(
  ownerId,
  profile
) {
  return new ModalBuilder()
    .setCustomId(
      `km:modal:media:${ownerId}`
    )
    .setTitle(
      "Foto & banner • KuroMatch"
    )
    .addComponents(
      makeInput(
        "photo",
        "Link da foto principal",
        TextInputStyle.Short,
        false,
        profile?.photo,
        1000
      ),

      makeInput(
        "banner",
        "Link do banner",
        TextInputStyle.Short,
        false,
        profile?.banner,
        1000
      )
    );
}

function editMenuEmbed() {
  return new EmbedBuilder()
    .setColor(
      COLOR
    )
    .setTitle(
      "✏️ Editar Perfil • KuroMatch"
    )
    .setDescription(
      [
        "Escolha qual parte do seu perfil você quer alterar.",
        "",
        "👤 **Identidade**",
        "-# Nome, idade, gênero, quem procura e bio.",
        "",
        "✨ **Detalhes**",
        "-# Frase, localização e interesses.",
        "",
        "🖼️ **Foto & banner**",
        "-# Personalize as imagens do seu perfil.",
        "",
        "⚙️ **Preferências**",
        "-# Controle visibilidade, notificações e Super Likes.",
        "",
        "━━━━━━━━━━━━━━━━━━━━",
        "",
        "-# Suas alterações ficam salvas no seu perfil."
      ].join("\n")
    )
    .setFooter({
      text:
        FOOTER
    });
}

function configEmbed(
  profile
) {
  const visible =
    Boolean(
      profile.enabled
    );

  const notifications =
    Boolean(
      profile.notifications
    );

  const superLikes =
    Boolean(
      profile.allow_superlike
    );

  return new EmbedBuilder()
    .setColor(
      COLOR
    )
    .setTitle(
      "⚙️ Preferências • KuroMatch"
    )
    .setDescription(
      [
        "### 👁️ Visibilidade",
        visible
          ? "🟢 **Perfil visível**"
          : "🔴 **Perfil oculto**",
        visible
          ? "-# Você pode aparecer na descoberta de outras pessoas."
          : "-# Seu perfil não aparece na descoberta.",
        "",
        "### 🔔 Notificações",
        notifications
          ? "🟢 **Ativadas**"
          : "⚫ **Desativadas**",
        notifications
          ? "-# Você pode receber avisos de matches e Super Likes."
          : "-# Você não receberá esses avisos por DM.",
        "",
        "### ⭐ Super Likes",
        superLikes
          ? "🟢 **Permitidos**"
          : "⚫ **Bloqueados**",
        superLikes
          ? "-# Outras pessoas podem enviar Super Like para você."
          : "-# Seu perfil não aceita novos Super Likes.",
        "",
        "━━━━━━━━━━━━━━━━━━━━",
        "",
        "-# Clique nos botões abaixo para alterar uma opção."
      ].join("\n")
    )
    .setFooter({
      text:
        FOOTER
    });
}

module.exports = {
  FOOTER,
  COLOR,

  MIN_CHARACTER_AGE,
  PASS_COOLDOWN_DAYS,
  MATCHES_PER_PAGE,

  clampText,
  validateUrl,
  normalizeInterests,
  interestsArray,

  getPopularity,
  formatInterests,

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
};