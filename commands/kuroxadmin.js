const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  EmbedBuilder
} = require("discord.js");

const db =
  require(
    "../systems/kurox/database"
  );

const kurox =
  require(
    "./kurox"
  );

const {
  getRoleId
} = require("../utils/guild-customization");

const {
  canManage
} = require("../utils/permissions");


const COLOR =
  0xF4A7B9;


/*
==========================================================
                       HELPERS
==========================================================
*/

function eph(
  content,
  extra = {}
) {

  return {
    content,
    flags:
      MessageFlags.Ephemeral,
    ...extra
  };
}


function canManageLikes(
  interaction
) {
  if (
    canManage(
      interaction.member
    )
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


async function refreshPost(
  interaction,
  postId
) {

  const helper =
    kurox
      ?.helpers
      ?.refreshDiscordPost;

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
    () =>
      false
  );
}


function statsEmbed(
  interaction,
  postId
) {

  const post =
    db.getPost(
      interaction.guildId,
      postId
    );

  if (!post) {
    return null;
  }

  const stats =
    db.getLikeStats(
      interaction.guildId,
      postId
    );

  return new EmbedBuilder()
    .setColor(
      COLOR
    )
    .setTitle(
      `💗 Likes • Post #${postId}`
    )
    .setDescription(
      [
        `👤 **Reais:** ${stats.real}`,
        `🎭 **Manipulados:** ${stats.manipulated}`,
        `💗 **Exibidos:** ${stats.displayed}`,
        "",
        `🛠️ **Staff:** ${interaction.user}`
      ].join(
        "\n"
      )
    )
    .setFooter({
      text:
        "kuroX • Painel administrativo"
    })
    .setTimestamp();
}


/*
==========================================================
                     SLASH COMMAND
==========================================================
*/

const data =
  new SlashCommandBuilder()

    .setName(
      "kuroxadmin"
    )

    .setDescription(
      "Administração do microblog."
    )

    .addSubcommandGroup(
      group =>
        group

          .setName(
            "likes"
          )

          .setDescription(
            "Manipula a quantidade de likes exibida."
          )

          .addSubcommand(
            sub =>
              sub

                .setName(
                  "adicionar"
                )

                .setDescription(
                  "Adiciona likes manipulados a um post."
                )

                .addIntegerOption(
                  option =>
                    option
                      .setName(
                        "post"
                      )
                      .setDescription(
                        "ID do post."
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
                        "Quantidade que será adicionada."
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
                  "Remove likes manipulados de um post."
                )

                .addIntegerOption(
                  option =>
                    option
                      .setName(
                        "post"
                      )
                      .setDescription(
                        "ID do post."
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
                        "Quantidade manipulada que será removida."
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
                  "Define a quantidade de likes manipulados."
                )

                .addIntegerOption(
                  option =>
                    option
                      .setName(
                        "post"
                      )
                      .setDescription(
                        "ID do post."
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
                        "Quantidade de likes manipulados."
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
                  "Define exatamente o total de likes que o público verá."
                )

                .addIntegerOption(
                  option =>
                    option
                      .setName(
                        "post"
                      )
                      .setDescription(
                        "ID do post."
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
                        "Total público desejado."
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
                  "Remove todos os likes manipulados do post."
                )

                .addIntegerOption(
                  option =>
                    option
                      .setName(
                        "post"
                      )
                      .setDescription(
                        "ID do post."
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
                        "ID do post."
                      )
                      .setMinValue(
                        1
                      )
                      .setRequired(
                        true
                      )
                )
          )
    );


module.exports = {

  data,

  async execute(
    interaction
  ) {

    if (
      !canManageLikes(
        interaction
      )
    ) {
      return interaction.reply(
        eph(
          "❌ Você não possui um dos cargos autorizados para manipular likes."
        )
      );
    }


    const group =
      interaction.options
        .getSubcommandGroup(
          false
        );

    const sub =
      interaction.options
        .getSubcommand();


    if (
      group !==
      "likes"
    ) {
      return interaction.reply(
        eph(
          "❌ Grupo administrativo inválido."
        )
      );
    }


    const postId =
      interaction.options
        .getInteger(
          "post",
          true
        );

    const post =
      db.getPost(
        interaction.guildId,
        postId
      );


    if (!post) {
      return interaction.reply(
        eph(
          `❌ Post #${postId} não existe.`
        )
      );
    }


    if (
      sub ===
      "ver"
    ) {

      const embed =
        statsEmbed(
          interaction,
          postId
        );

      return interaction.reply({
        embeds:
          [
            embed
          ],
        flags:
          MessageFlags.Ephemeral
      });
    }


    if (
      sub ===
      "adicionar"
    ) {

      const quantity =
        interaction.options
          .getInteger(
            "quantidade",
            true
          );

      db.addFakeLikes(
        interaction.guildId,
        postId,
        quantity,
        interaction.user.id
      );
    }


    if (
      sub ===
      "remover"
    ) {

      const quantity =
        interaction.options
          .getInteger(
            "quantidade",
            true
          );

      db.removeFakeLikes(
        interaction.guildId,
        postId,
        quantity,
        interaction.user.id
      );
    }


    if (
      sub ===
      "definir"
    ) {

      const quantity =
        interaction.options
          .getInteger(
            "quantidade",
            true
          );

      db.setFakeLikes(
        interaction.guildId,
        postId,
        quantity,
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
        db.countLikes(
          interaction.guildId,
          postId
        );


      if (
        target <
        real
      ) {
        return interaction.reply(
          eph(
            `❌ Esse post já possui **${real} like(s) real(is)**. ` +
            `O total exibido não pode ser definido abaixo disso sem apagar likes reais.`
          )
        );
      }


      db.setFakeLikes(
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

      db.resetFakeLikes(
        interaction.guildId,
        postId,
        interaction.user.id
      );
    }


    await refreshPost(
      interaction,
      postId
    );


    const embed =
      statsEmbed(
        interaction,
        postId
      );


    return interaction.reply({
      content:
        "✅ Likes do post atualizados.",
      embeds:
        [
          embed
        ],
      flags:
        MessageFlags.Ephemeral
    });
  }
};
