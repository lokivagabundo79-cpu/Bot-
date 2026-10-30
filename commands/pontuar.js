const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const db =
  require("../database");

const {
  canGivePoints
} = require("../utils/point-permissions");

const {
  sendLog,
  pointEmbed
} = require("../utils/logs");
const { getChannelId } = require("../utils/guild-customization");
const {
  calculateVipPointAward,
  recordVipPointBonus
} = require("../utils/vip-service");
const liveProfiles = require("../systems/profile-live");
const schoolProgression = require("../systems/school-progression");
const profileCommand = require("./perfil");

/* ==========================================================
                         SLASH COMMAND
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "pontuar"
    )
    .setDescription(
      "Sistema rápido de pontuação escolar."
    )
    .addSubcommand(
      sub => {
        sub
          .setName(
            "massa"
          )
          .setDescription(
            "Adiciona a mesma quantidade de pontos para vários alunos."
          )

          /*
          O Discord exige que as opções obrigatórias
          venham antes das opcionais.
          */
          .addUserOption(
            option =>
              option
                .setName(
                  "aluno1"
                )
                .setDescription(
                  "Primeiro aluno."
                )
                .setRequired(
                  true
                )
          )

          .addUserOption(
            option =>
              option
                .setName(
                  "aluno2"
                )
                .setDescription(
                  "Segundo aluno."
                )
                .setRequired(
                  true
                )
          )

          .addIntegerOption(
            option =>
              option
                .setName(
                  "pontos"
                )
                .setDescription(
                  "Quantidade de pontos que cada aluno receberá."
                )
                .setRequired(
                  true
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  10000
                )
          );

        /*
        Depois entram os alunos opcionais.
        */
        for (
          let index = 3;
          index <= 20;
          index++
        ) {
          sub.addUserOption(
            option =>
              option
                .setName(
                  `aluno${index}`
                )
                .setDescription(
                  `Aluno ${index} (opcional).`
                )
                .setRequired(
                  false
                )
          );
        }

        sub.addStringOption(
          option =>
            option
              .setName(
                "motivo"
              )
              .setDescription(
                "Motivo da pontuação. Opcional."
              )
              .setRequired(
                false
              )
              .setMaxLength(
                500
              )
        );

        return sub;
      }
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

  if (
    !canGivePoints(
      interaction.member,
      "points.mass"
    )
  ) {
    return interaction.reply({
      content:
        "❌ Você não tem permissão para pontuar alunos.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  const sub =
    interaction.options
      .getSubcommand();

  if (
    sub !==
    "massa"
  ) {
    return;
  }

  const points =
    interaction.options
      .getInteger(
        "pontos",
        true
      );

  const reason =
    interaction.options
      .getString(
        "motivo"
      )
      ?.trim() ||
    "Pontuação em massa.";

  /*
  Coleta os usuários preenchidos e elimina duplicados.
  */
  const usersMap =
    new Map();

  for (
    let index = 1;
    index <= 20;
    index++
  ) {
    const user =
      interaction.options
        .getUser(
          `aluno${index}`
        );

    if (
      !user ||
      user.bot
    ) {
      continue;
    }

    usersMap.set(
      user.id,
      user
    );
  }

  const users =
    [
      ...usersMap.values()
    ];

  if (
    !users.length
  ) {
    return interaction.reply({
      content:
        "❌ Nenhum aluno válido foi informado.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  await interaction.deferReply({
    flags:
      MessageFlags.Ephemeral
  });

  const success =
    [];

  const failed =
    [];

  /*
  Cada aluno usa a MESMA função do sistema normal.
  Assim:
  - atualiza os pontos;
  - registra no histórico;
  - registra qual Staff realizou a ação.
  */
  for (
    const user
    of users
  ) {
    try {
      const vipAward = await calculateVipPointAward(
        interaction.guild,
        user.id,
        points,
        reason
      );

      const updated =
        db.changePoints(
          interaction.guildId,
          user.id,
          "normal",
          vipAward.total,
          vipAward.reason,
          interaction.user.id
        );

      recordVipPointBonus(
        interaction.guildId,
        user.id,
        vipAward,
        interaction.user.id
      );

      const member = interaction.guild.members.cache.get(user.id) || await interaction.guild.members.fetch(user.id).catch(() => null);
      const promoted = member ? await schoolProgression.checkMember(interaction.client, member).catch(() => false) : false;
      const finalPoints = db.getUser(interaction.guildId, user.id)?.points ?? updated.points;

      success.push({
        user,
        total: finalPoints,
        awarded: vipAward.total,
        vipBonus: vipAward.bonus,
        promoted
      });

      await sendLog(
        interaction.guild,
        interaction.channelId ===
          getChannelId(interaction.guildId, "logs", process.env.LOG_CHANNEL_ID || null)
          ? null
          : getChannelId(interaction.guildId, "logs", process.env.LOG_CHANNEL_ID || null),
        pointEmbed(
          user,
          interaction.user,
          vipAward.total,
          updated.points,
          vipAward.reason
        )
      );
    } catch (
      error
    ) {
      console.error(
        `❌ Erro ao pontuar ${user.tag} em massa:`,
        error
      );

      failed.push(
        user
      );
    }
  }

  await liveProfiles.refreshProfileMessages(
    interaction.guild,
    success.map(item => item.user.id),
    profileCommand.renderProfileMessage,
    interaction.user.id
  ).catch(() => null);

  const successText =
    success.length
      ? success
          .map(
            item =>
              `✅ ${item.user} → **+${item.awarded} pts**${item.vipBonus ? ` 💎 *(VIP +${item.vipBonus})*` : ""}${item.promoted ? " • 🎓 **Promovido automaticamente**" : ` • Total: **${item.total}**`}`
          )
          .join(
            "\n"
          )
          .slice(
            0,
            3000
          )
      : "Nenhum aluno recebeu pontos.";

  const embed =
    new EmbedBuilder()
      .setColor(
        failed.length
          ? 0xFEE75C
          : 0x57F287
      )
      .setTitle(
        "🏆・PONTUAÇÃO EM MASSA"
      )
      .setDescription(
        [
          `🎯 **Pontos base por aluno:** +${points}`,
          success.some(item => item.vipBonus) ? "💎 **VIP:** bônus aplicado automaticamente aos membros elegíveis." : null,
          `👥 **Alunos selecionados:** ${users.length}`,
          `✅ **Pontuados:** ${success.length}`,
          failed.length
            ? `⚠️ **Falhas:** ${failed.length}`
            : null,
          "",
          `📝 **Motivo:** ${reason}`,
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          successText
        ]
          .filter(
            Boolean
          )
          .join(
            "\n"
          )
      )
      .setFooter({
        text:
          `Responsável: ${interaction.user.username}`
      })
      .setTimestamp();

  if (
    failed.length
  ) {
    embed.addFields({
      name:
        "⚠️ Não consegui pontuar",

      value:
        failed
          .map(
            user =>
              `${user}`
          )
          .join(
            "\n"
          )
          .slice(
            0,
            1000
          )
    });
  }

  return interaction.editReply({
    embeds:
      [
        embed
      ]
  });
}

/* ==========================================================
                           EXPORT
========================================================== */

module.exports = {
  data,
  execute
};
