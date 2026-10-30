const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  EmbedBuilder
} = require("discord.js");

const db =
  require(
    "../database"
  );

const kurogram =
  require(
    "./kurogram"
  );

const {
  getRoleId
} = require("../utils/guild-customization");

const {
  canManage,
  hasNexoraPermission
} = require("../utils/permissions");

const {
  sendKurogramAdminLog
} = require("../systems/kurogram-admin/service");

const COLOR =
  0xF4A7B9;


function canManageLikes(
  interaction
) {
  if (
    (canManage(
      interaction.member
    ) || hasNexoraPermission(interaction.member, "kurogram.manage"))
  ) {
    return true;
  }

  const roles =
    interaction.member?.roles?.cache;

  if (!roles) {
    return false;
  }

  const configuredRoleId =
    getRoleId(
      interaction.guildId,
      "social_admin",
      null
    );

  if (
    configuredRoleId &&
    roles.has(
      configuredRoleId
    )
  ) {
    return true;
  }

  return false;
}


function privateReply(
  content
) {
  return {
    content,
    flags:
      MessageFlags.Ephemeral
  };
}


function buildStatsEmbed(
  interaction,
  postId
) {
  const stats =
    db.kurogramGetLikeStats(
      interaction.guildId,
      postId
    );

  return new EmbedBuilder()
    .setColor(
      COLOR
    )
    .setTitle(
      `💗 Likes • Kurogram #${postId}`
    )
    .setDescription(
      [
        `👤 **Likes reais:** ${stats.real}`,
        `🎭 **Likes manipulados:** ${stats.manipulated}`,
        `💗 **Total exibido:** ${stats.displayed}`,
        "",
        `🛠️ **Staff:** ${interaction.user}`
      ].join(
        "\n"
      )
    )
    .setFooter({
      text:
        "Kurogram • Controle de likes"
    })
    .setTimestamp();
}


function buildProfileStatsEmbed(
  interaction,
  target
) {
  const stats =
    db.kurogramGetProfileLikeStats(
      interaction.guildId,
      target.id
    );

  const profile =
    db.kurogramGetProfile(
      interaction.guildId,
      target.id
    );

  const manualText =
    stats.overridden
      ? `**${stats.override}**`
      : "Não definido";

  return new EmbedBuilder()
    .setColor(
      COLOR
    )
    .setTitle(
      "💗 Likes do Perfil • Kurogram"
    )
    .setThumbnail(
      target.displayAvatarURL({
        extension: "png",
        size: 256
      })
    )
    .setDescription(
      [
        `👤 **Perfil:** ${target}`,
        profile?.username
          ? `🏷️ **@${profile.username}**`
          : null,
        "",
        `📊 **Total automático:** ${stats.automatic}`,
        `🛠️ **Total definido pela Staff:** ${manualText}`,
        `💗 **Total exibido no perfil:** ${stats.displayed}`,
        "",
        stats.overridden
          ? "⚠️ O valor manual substitui o total automático apenas no **perfil e no ranking de likes**."
          : "✅ O perfil está usando o total calculado automaticamente pelas publicações.",
        "",
        `🛠️ **Staff:** ${interaction.user}`
      ]
        .filter(Boolean)
        .join("\n")
    )
    .setFooter({
      text:
        "Kurogram • Controle de likes do perfil"
    })
    .setTimestamp();
}


async function refreshPublicPost(
  interaction,
  postId
) {
  const helper =
    kurogram
      ?.helpers
      ?.refreshPostById;

  if (
    typeof helper !==
    "function"
  ) {
    return false;
  }

  return helper(
    interaction.client,
    interaction.guildId,
    postId
  ).catch(
    () => false
  );
}


const data =
  new SlashCommandBuilder()
    .setName(
      "kurogram-likes"
    )
    .setDescription(
      "Manipula os likes exibidos na rede social."
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "adicionar"
          )
          .setDescription(
            "Adiciona likes manipulados."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "post"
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
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Quantidade a adicionar."
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  1000000
                )
                .setRequired(
                  true
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "remover"
          )
          .setDescription(
            "Remove likes manipulados."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "post"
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
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Quantidade a remover."
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  1000000
                )
                .setRequired(
                  true
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "definir"
          )
          .setDescription(
            "Define apenas os likes manipulados."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "post"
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
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Quantidade manipulada."
                )
                .setMinValue(
                  0
                )
                .setMaxValue(
                  1000000
                )
                .setRequired(
                  true
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "total"
          )
          .setDescription(
            "Define exatamente o total de likes exibido."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "post"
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
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Total que aparecerá publicamente."
                )
                .setMinValue(
                  0
                )
                .setMaxValue(
                  1000000
                )
                .setRequired(
                  true
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "resetar"
          )
          .setDescription(
            "Remove todos os likes manipulados."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "post"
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

    .addSubcommand(
      sub =>
        sub
          .setName(
            "ver"
          )
          .setDescription(
            "Mostra likes reais, manipulados e exibidos."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "post"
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

    .addSubcommand(
      sub =>
        sub
          .setName(
            "perfil"
          )
          .setDescription(
            "Define o total de likes exibido no perfil de uma pessoa."
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "usuario"
                )
                .setDescription(
                  "Perfil que terá os likes editados."
                )
                .setRequired(
                  true
                )
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Total exato de likes que aparecerá no perfil e ranking."
                )
                .setMinValue(
                  0
                )
                .setMaxValue(
                  1000000
                )
                .setRequired(
                  true
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "perfil-ver"
          )
          .setDescription(
            "Mostra os likes automáticos e o total exibido de um perfil."
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "usuario"
                )
                .setDescription(
                  "Perfil que deseja consultar."
                )
                .setRequired(
                  true
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "perfil-resetar"
          )
          .setDescription(
            "Remove a edição manual e volta a contar os likes automaticamente."
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "usuario"
                )
                .setDescription(
                  "Perfil que voltará ao cálculo automático."
                )
                .setRequired(
                  true
                )
          )
    );


module.exports = {
  data,

  /*
  Não precisa aparecer no log global normal.
  */
  skipGlobalLog:
    true,

  async execute(
    interaction
  ) {
    if (
      !interaction.guildId
    ) {
      return interaction.reply(
        privateReply(
          "❌ Esse comando só funciona dentro do servidor."
        )
      );
    }

    if (
      !canManageLikes(
        interaction
      )
    ) {
      return interaction.reply(
        privateReply(
          "❌ Você não possui um dos cargos autorizados para manipular likes."
        )
      );
    }

    const sub =
      interaction.options
        .getSubcommand();

    if (
      sub === "perfil" ||
      sub === "perfil-ver" ||
      sub === "perfil-resetar"
    ) {
      const target =
        interaction.options
          .getUser(
            "usuario",
            true
          );

      const profile =
        db.kurogramGetProfile(
          interaction.guildId,
          target.id
        );

      if (!profile) {
        return interaction.reply(
          privateReply(
            `❌ ${target} ainda não possui um perfil no Kurogram.`
          )
        );
      }

      const beforeProfileStats =
        db.kurogramGetProfileLikeStats(
          interaction.guildId,
          target.id
        );

      if (
        sub === "perfil"
      ) {
        db.kurogramSetProfileLikeOverride(
          interaction.guildId,
          target.id,
          interaction.options
            .getInteger(
              "quantidade",
              true
            ),
          interaction.user.id
        );
      }

      if (
        sub === "perfil-resetar"
      ) {
        db.kurogramResetProfileLikeOverride(
          interaction.guildId,
          target.id
        );
      }

      const message =
        sub === "perfil"
          ? "✅ Likes exibidos no perfil atualizados."
          : sub === "perfil-resetar"
            ? "✅ Edição manual removida. O perfil voltou ao cálculo automático."
            : null;

      if (sub === "perfil" || sub === "perfil-resetar") {
        const afterProfileStats = db.kurogramGetProfileLikeStats(
          interaction.guildId,
          target.id
        );

        await sendKurogramAdminLog(interaction.guild, {
          action: sub === "perfil"
            ? "Likes do perfil editados"
            : "Likes manuais do perfil resetados",
          staff: interaction.user,
          targetId: target.id,
          details: [
            `💗 **${beforeProfileStats.displayed}** → **${afterProfileStats.displayed}**`,
            `📊 Automático: **${afterProfileStats.automatic}**`
          ]
        });
      }

      return interaction.reply({
        content: message || undefined,
        embeds: [
          buildProfileStatsEmbed(
            interaction,
            target
          )
        ],
        flags:
          MessageFlags.Ephemeral
      });
    }

    const postId =
      interaction.options
        .getInteger(
          "post",
          true
        );

    let post =
      db.kurogramGetPost(
        interaction.guildId,
        postId
      );

    let recovery = null;
    if (!post && typeof kurogram?.helpers?.recoverPostById === "function") {
      recovery = await kurogram.helpers.recoverPostById(
        interaction.client,
        interaction.guildId,
        postId,
        { preferredChannelId: interaction.channelId, maxMessages: 1000 }
      ).catch(() => null);
      post = recovery?.post || db.kurogramGetPost(interaction.guildId, postId);
    }

    if (!post) {
      const link = recovery?.message
        ? `https://discord.com/channels/${interaction.guildId}/${recovery.message.channelId}/${recovery.message.id}`
        : null;
      const detail = recovery?.reason === "profile_missing"
        ? `A mensagem ainda existe no Discord, mas o perfil ${recovery.username ? `@${recovery.username}` : "do autor"} também não está no banco. Não é seguro reconstruir o dono automaticamente.`
        : recovery?.reason === "other_guild"
          ? "Esse ID pertence a outro servidor."
          : "A publicação não foi encontrada no banco nem pôde ser reindexada a partir do Discord.";
      return interaction.reply(
        privateReply(
          `❌ Não consegui abrir a publicação #${postId}.\n${detail}${link ? `\n🔗 ${link}` : ""}`
        )
      );
    }

    if (
      sub ===
      "ver"
    ) {
      if (recovery?.recovered) {
        await sendKurogramAdminLog(interaction.guild, {
          action: "Publicação reindexada",
          staff: interaction.user,
          targetId: post.user_id,
          details: [
            `📸 Publicação: **#${postId}**`,
            `♻️ Registro reconstruído a partir da mensagem existente no Discord.`
          ]
        });
      }
      return interaction.reply({
        content: recovery?.recovered
          ? "♻️ A publicação estava órfã e foi reindexada no banco antes da consulta."
          : undefined,
        embeds: [
          buildStatsEmbed(
            interaction,
            postId
          )
        ],
        flags:
          MessageFlags.Ephemeral
      });
    }

    const beforePostStats = db.kurogramGetLikeStats(
      interaction.guildId,
      postId
    );

    if (
      sub ===
      "adicionar"
    ) {
      db.kurogramAddFakeLikes(
        interaction.guildId,
        postId,
        interaction.options
          .getInteger(
            "quantidade",
            true
          ),
        interaction.user.id
      );
    }

    if (
      sub ===
      "remover"
    ) {
      db.kurogramRemoveFakeLikes(
        interaction.guildId,
        postId,
        interaction.options
          .getInteger(
            "quantidade",
            true
          ),
        interaction.user.id
      );
    }

    if (
      sub ===
      "definir"
    ) {
      db.kurogramSetFakeLikes(
        interaction.guildId,
        postId,
        interaction.options
          .getInteger(
            "quantidade",
            true
          ),
        interaction.user.id
      );
    }

    if (
      sub ===
      "total"
    ) {
      const target =
        interaction.options
          .getInteger(
            "quantidade",
            true
          );

      const real =
        db.kurogramCountLikes(
          interaction.guildId,
          postId
        );

      if (
        target <
        real
      ) {
        return interaction.reply(
          privateReply(
            `❌ A publicação já possui **${real} like(s) real(is)**. ` +
            `O total não pode ficar abaixo disso sem apagar curtidas reais.`
          )
        );
      }

      db.kurogramSetFakeLikes(
        interaction.guildId,
        postId,
        target -
          real,
        interaction.user.id
      );
    }

    if (
      sub ===
      "resetar"
    ) {
      db.kurogramResetFakeLikes(
        interaction.guildId,
        postId,
        interaction.user.id
      );
    }

    const afterPostStats = db.kurogramGetLikeStats(
      interaction.guildId,
      postId
    );

    const actionLabels = {
      adicionar: "Likes manipulados adicionados",
      remover: "Likes manipulados removidos",
      definir: "Likes manipulados definidos",
      total: "Total de likes definido",
      resetar: "Likes manipulados resetados"
    };

    await sendKurogramAdminLog(interaction.guild, {
      action: actionLabels[sub] || "Likes de publicação alterados",
      staff: interaction.user,
      targetId: post.user_id,
      details: [
        `📸 Publicação: **#${postId}**`,
        `💗 Total exibido: **${beforePostStats.displayed}** → **${afterPostStats.displayed}**`,
        `👤 Reais: **${afterPostStats.real}** • 🎭 Manipulados: **${afterPostStats.manipulated}**`
      ]
    });

    const refreshed =
      await refreshPublicPost(
        interaction,
        postId
      );

    const content =
      (recovery?.recovered ? "♻️ Publicação reindexada a partir do Discord.\n" : "") +
      (refreshed
        ?
          "✅ Likes atualizados e publicação sincronizada."
        :
          "✅ Likes atualizados no banco. A mensagem pública não pôde ser atualizada automaticamente.");

    return interaction.reply({
      content,
      embeds: [
        buildStatsEmbed(
          interaction,
          postId
        )
      ],
      flags:
        MessageFlags.Ephemeral
    });
  }
};
