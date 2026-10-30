const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const db =
  require("../database");

const {
  canManage,
  hasNexoraPermission
} = require("../utils/permissions");

const {
  canGivePoints
} = require("../utils/point-permissions");

const {
  sendLog,
  pointEmbed
} = require("../utils/logs");

const schoolProgression =
  require("../systems/school-progression");
const schoolService = require("../systems/classes/school-service");

const { getChannelId } = require("../utils/guild-customization");
const { moduleColor, appearanceFor } = require("../utils/module-appearance");
const {
  calculateVipPointAward,
  recordVipPointBonus
} = require("../utils/vip-service");
const liveProfiles = require("../systems/profile-live");
const profileCommand = require("./perfil");

const PRIMARY = 0xD946EF;
const SUCCESS = 0x57F287;
const WARNING = 0xFEE75C;
const DANGER = 0xED4245;

const MAX_MASS_USERS = 15;

function formatNumber(value) {
  return new Intl.NumberFormat("pt-BR").format(
    Math.max(0, Number(value) || 0)
  );
}

function getAcademicGoal(member) {
  if (!member?.guild) return null;

  const settings = schoolService.settings(member.guild.id);
  const year = schoolService.currentYear(member, settings);
  if (!year) return null;

  const labels = { 1: "1º Ano", 2: "2º Ano", 3: "3º Ano" };
  const next = { 1: "2º Ano", 2: "3º Ano", 3: "Formatura" };
  const fallbacks = { 1: 80, 2: 120, 3: 180 };

  return {
    year,
    label: labels[year],
    goal: Math.max(1, Number(settings?.thresholds?.[year] || fallbacks[year])),
    next: next[year]
  };
}

function progressBar(value, goal, size = 12) {
  const safe = Math.max(0, Number(value) || 0);
  const safeGoal = Math.max(1, Number(goal) || 1);
  const ratio = Math.min(1, safe / safeGoal);
  const filled = Math.round(ratio * size);

  return (
    "█".repeat(filled) +
    "░".repeat(size - filled)
  );
}

async function maybeProgress(interaction, userId) {
  const member =
    interaction.guild.members.cache.get(userId) ||
    await interaction.guild.members
      .fetch(userId)
      .catch(() => null);

  if (
    !member ||
    typeof schoolProgression?.checkMember !==
      "function"
  ) {
    return false;
  }

  return schoolProgression
    .checkMember(
      interaction.client,
      member
    )
    .catch(() => false);
}

const data =
  new SlashCommandBuilder()
    .setName("pontos")
    .setDescription(
      "Sistema de pontos escolares."
    )
    .addSubcommand(sub =>
      sub
        .setName("adicionar")
        .setDescription("Adiciona pontos.")
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription("Usuário")
            .setRequired(true)
        )
        .addIntegerOption(option =>
          option
            .setName("quantidade")
            .setDescription("Quantidade")
            .setMinValue(1)
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName("motivo")
            .setDescription("Motivo")
            .setRequired(true)
            .setMaxLength(500)
        )
    )
    .addSubcommand(sub => {
      sub
        .setName("massa")
        .setDescription(
          "Adiciona a mesma quantidade de pontos para vários alunos."
        )
        .addUserOption(option =>
          option
            .setName("usuario1")
            .setDescription("Primeiro aluno")
            .setRequired(true)
        )
        .addUserOption(option =>
          option
            .setName("usuario2")
            .setDescription("Segundo aluno")
            .setRequired(true)
        )
        .addIntegerOption(option =>
          option
            .setName("pontos")
            .setDescription(
              "Quantidade que cada aluno receberá."
            )
            .setMinValue(1)
            .setRequired(true)
        );

      for (
        let index = 3;
        index <= MAX_MASS_USERS;
        index++
      ) {
        sub.addUserOption(option =>
          option
            .setName(`usuario${index}`)
            .setDescription(
              `Aluno ${index} (opcional)`
            )
            .setRequired(false)
        );
      }

      sub.addStringOption(option =>
        option
          .setName("motivo")
          .setDescription(
            "Motivo da pontuação (opcional)."
          )
          .setRequired(false)
          .setMaxLength(500)
      );

      return sub;
    })
    .addSubcommand(sub =>
      sub
        .setName("remover")
        .setDescription("Remove pontos.")
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription("Usuário")
            .setRequired(true)
        )
        .addIntegerOption(option =>
          option
            .setName("quantidade")
            .setDescription("Quantidade")
            .setMinValue(1)
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName("motivo")
            .setDescription("Motivo")
            .setRequired(true)
            .setMaxLength(500)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("definir")
        .setDescription("Define os pontos.")
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription("Usuário")
            .setRequired(true)
        )
        .addIntegerOption(option =>
          option
            .setName("quantidade")
            .setDescription("Novo total")
            .setMinValue(0)
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName("motivo")
            .setDescription("Motivo")
            .setRequired(true)
            .setMaxLength(500)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("ver")
        .setDescription("Consulta pontos.")
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription("Usuário")
            .setRequired(false)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("ranking")
        .setDescription("Ranking de pontos.")
    )
    .addSubcommand(sub =>
      sub
        .setName("historico")
        .setDescription("Histórico.")
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription("Usuário")
            .setRequired(true)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("desfazer")
        .setDescription("Desfaz a última alteração de pontos do aluno.")
        .addUserOption(option => option.setName("usuario").setDescription("Aluno").setRequired(true))
        .addStringOption(option => option.setName("tipo").setDescription("Tipo de pontos").setRequired(false).addChoices({name:"Aluno",value:"normal"},{name:"Delinquente",value:"delinquent"}))
    );

async function execute(interaction) {
  const sub =
    interaction.options
      .getSubcommand();

  if (
    ["adicionar", "massa"].includes(sub) &&
    !canGivePoints(
      interaction.member,
      sub === "massa" ? "points.mass" : "points.add"
    )
  ) {
    return interaction.reply({
      content:
        "❌ Você não tem permissão para dar pontos.",
      flags:
        MessageFlags.Ephemeral
    });
  }

  if (
    ["remover","desfazer"].includes(sub) &&
    !(canManage(interaction.member) || hasNexoraPermission(interaction.member, "points.remove"))
  ) {
    return interaction.reply({
      content: "❌ Você não tem permissão para remover pontos.",
      flags: MessageFlags.Ephemeral
    });
  }

  if (
    sub === "definir" &&
    !(canManage(interaction.member) || hasNexoraPermission(interaction.member, "points.set"))
  ) {
    return interaction.reply({
      content: "❌ Você não tem permissão para definir o total de pontos.",
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "desfazer") {
    const target=interaction.options.getUser("usuario",true);
    const type=interaction.options.getString("tipo")||"normal";
    const last=db.getLastReversibleHistory(interaction.guildId,target.id,type);
    if(!last) return interaction.reply({content:"📭 Não há movimentação disponível para desfazer.",flags:MessageFlags.Ephemeral});
    try {
      const result=db.undoHistoryEntry(interaction.guildId,last.id,interaction.user.id);
      await liveProfiles.refreshProfileMessages(interaction.guild,[target.id],profileCommand.renderProfileMessage,interaction.user.id).catch(()=>null);
      return interaction.reply({content:`↶ Alteração **#${last.id}** desfeita para ${target}.\nMovimento original: **${last.amount>0?'+':''}${last.amount}** • ${last.reason}\nTotal atual: **${type==='delinquent'?result.user.delinquent_points:result.user.points}**`,flags:MessageFlags.Ephemeral});
    } catch(error) { return interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}); }
  }

  if (sub === "massa") {
    const amount =
      interaction.options
        .getInteger(
          "pontos",
          true
        );

    const reason =
      interaction.options
        .getString("motivo")
        ?.trim() ||
      "Pontuação em massa.";

    const selectedUsers = [];

    for (
      let index = 1;
      index <= MAX_MASS_USERS;
      index++
    ) {
      const user =
        interaction.options
          .getUser(
            `usuario${index}`
          );

      if (user) {
        selectedUsers.push(user);
      }
    }

    const uniqueUsers =
      [
        ...new Map(
          selectedUsers.map(
            user => [
              user.id,
              user
            ]
          )
        ).values()
      ];

    if (
      uniqueUsers.length < 2
    ) {
      return interaction.reply({
        content:
          "❌ Selecione pelo menos **2 alunos diferentes**.",
        flags:
          MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags:
        MessageFlags.Ephemeral
    });

    const success = [];
    const failed = [];

    for (const user of uniqueUsers) {
      if (user.bot) {
        failed.push({
          user,
          reason: "é um bot"
        });
        continue;
      }

      try {
        const vipAward = await calculateVipPointAward(
          interaction.guild,
          user.id,
          amount,
          reason
        );

        const before =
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

        await sendLog(
          interaction.guild,
          (() => {
            const logChannelId = getChannelId(
              interaction.guildId,
              "logs",
              process.env.LOG_CHANNEL_ID || null
            );
            return interaction.channelId === logChannelId ? null : logChannelId;
          })(),
          pointEmbed(
            user,
            interaction.user,
            vipAward.total,
            Number(
              before?.points
            ) || 0,
            vipAward.reason
          )
        );

        const promoted =
          await maybeProgress(
            interaction,
            user.id
          );

        const after =
          db.getUser(
            interaction.guildId,
            user.id
          );

        success.push({
          user,
          total:
            Number(
              after?.points
            ) || 0,
          promoted,
          awarded: vipAward.total,
          vipBonus: vipAward.bonus
        });
      } catch (error) {
        console.error(
          `❌ Erro ao dar pontos em massa para ${user.tag}:`,
          error
        );

        failed.push({
          user,
          reason:
            error?.message ||
            "erro desconhecido"
        });
      }
    }

    await liveProfiles.refreshProfileMessages(
      interaction.guild,
      success.map(item => item.user.id),
      profileCommand.renderProfileMessage,
      interaction.user.id
    ).catch(() => null);

    const lines =
      success.map(item =>
        [
          `✅ ${item.user} • **+${item.awarded} pts**${item.vipBonus ? ` 💎 *(VIP +${item.vipBonus})*` : ""}`,
          item.promoted
            ? "└ 🎓 **Avançou de ano automaticamente**"
            : `└ Total atual: **${formatNumber(item.total)} pts**`
        ].join("\n")
      );

    if (failed.length) {
      lines.push(
        "",
        "### ⚠️ Não receberam",
        ...failed.map(
          item =>
            `❌ ${item.user} — ${item.reason}`
        )
      );
    }

    const embed =
      new EmbedBuilder()
        .setColor(
          failed.length
            ? moduleColor(interaction.guildId, 'points', 'warning', WARNING)
            : moduleColor(interaction.guildId, 'points', 'success', SUCCESS)
        )
        .setTitle(
          "🏆・PONTUAÇÃO EM MASSA"
        )
        .setDescription(
          lines
            .join("\n")
            .slice(0, 3900)
        )
        .addFields(
          {
            name: "🎯 Valor base",
            value: `**+${amount} pts**${success.some(item => item.vipBonus) ? " • VIP recebe bônus configurado" : ""}`,
            inline: true
          },
          {
            name: "👥 Alunos",
            value: `**${uniqueUsers.length}**`,
            inline: true
          },
          {
            name: "✅ Sucesso",
            value: `**${success.length}**`,
            inline: true
          },
          {
            name: "📝 Motivo",
            value:
              reason.slice(
                0,
                1000
              )
          }
        )
        .setFooter({
          text:
            `Responsável: ${interaction.user.username}`
        })
        .setTimestamp();

    return interaction.editReply({
      embeds: [embed]
    });
  }

  const target =
    interaction.options
      .getUser("usuario") ||
    interaction.user;

  if (sub === "ver") {
    const user =
      db.getUser(
        interaction.guildId,
        target.id
      );

    const member =
      interaction.guild.members.cache.get(
        target.id
      ) ||
      await interaction.guild.members
        .fetch(target.id)
        .catch(() => null);

    const academic =
      getAcademicGoal(member);

    const points =
      Math.max(
        0,
        Number(user?.points) || 0
      );

    const embed =
      new EmbedBuilder()
        .setColor(moduleColor(interaction.guildId, 'points', 'primary', PRIMARY))
        .setAuthor({
          name: target.username,
          iconURL:
            target.displayAvatarURL({
              size: 128
            })
        })
        .setTitle(
          "🏆・PONTOS ESCOLARES"
        )
        .setThumbnail(
          target.displayAvatarURL({
            size: 512
          })
        )
        .addFields({
          name: "📚 Total atual",
          value:
            `**${formatNumber(points)} pontos**`,
          inline: true
        });

    if (academic) {
      embed.addFields(
        {
          name: "🎓 Etapa",
          value:
            `**${academic.label}**`,
          inline: true
        },
        {
          name: "🎯 Próxima meta",
          value:
            `**${academic.next}** • ${academic.goal} pts`,
          inline: true
        },
        {
          name: "📈 Progresso",
          value: [
            `\`${progressBar(points, academic.goal)}\``,
            `**${formatNumber(points)}/${formatNumber(academic.goal)} pts**`
          ].join("\n")
        }
      );
    }

    embed
      .setFooter({
        text:
          "GAKURAN RP IMPACT BR • Progressão Escolar"
      })
      .setTimestamp();

    return interaction.reply({
      embeds: [embed]
    });
  }

  if (sub === "ranking") {
    const rows =
      db.ranking(
        interaction.guildId,
        "normal"
      );

    if (!rows.length) {
      return interaction.reply({
        content:
          "📊 Ainda não há pontos registrados.",
        flags:
          MessageFlags.Ephemeral
      });
    }

    const medals =
      ["🥇", "🥈", "🥉"];

    const text =
      rows
        .map((row, index) =>
          `${medals[index] || "▫️"} **${index + 1}.** <@${row.user_id}>  •  **${formatNumber(row.points)} pts**`
        )
        .join("\n");

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(moduleColor(interaction.guildId, 'points', 'primary', PRIMARY))
          .setTitle(
            "🏆・RANKING DE PONTOS"
          )
          .setDescription(text)
          .setFooter({
            text:
              `Top ${rows.length} • Pontos Escolares`
          })
          .setTimestamp()
      ]
    });
  }

  if (sub === "historico") {
    const rows =
      db.getHistory(
        interaction.guildId,
        target.id,
        "normal"
      );

    const text =
      rows.length
        ? rows
            .map(row => {
              const unix =
                Math.floor(
                  Number(
                    row.created_at
                  ) / 1000
                );

              return [
                `${row.amount >= 0 ? "🟢" : "🔴"} **${row.amount > 0 ? "+" : ""}${row.amount} pts**`,
                `└ ${row.reason}`,
                `-# <@${row.staff_id}> • <t:${unix}:R>`
              ].join("\n");
            })
            .join("\n\n")
        : "Nenhum registro.";

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(moduleColor(interaction.guildId, 'points', 'primary', PRIMARY))
          .setTitle(
            `📋・HISTÓRICO • ${target.username}`
          )
          .setThumbnail(
            target.displayAvatarURL({
              size: 256
            })
          )
          .setDescription(
            text.slice(
              0,
              3900
            )
          )
          .setFooter({
            text:
              "Últimas movimentações de Pontos Escolares"
          })
          .setTimestamp()
      ],
      flags:
        MessageFlags.Ephemeral
    });
  }

  const quantity =
    interaction.options
      .getInteger(
        "quantidade"
      );

  const reason =
    interaction.options
      .getString(
        "motivo"
      );

  const amount =
    sub === "adicionar"
      ? quantity
      : -quantity;

  const vipAward =
    sub === "adicionar"
      ? await calculateVipPointAward(
          interaction.guild,
          target.id,
          quantity,
          reason
        )
      : {
          base: Math.max(0, Number(quantity) || 0),
          bonus: 0,
          total: amount,
          applied: false,
          reason
        };

  const effectiveAmount =
    sub === "adicionar"
      ? vipAward.total
      : amount;

  const effectiveReason =
    sub === "adicionar"
      ? vipAward.reason
      : reason;

  const updated =
    sub === "definir"
      ? db.setPoints(
          interaction.guildId,
          target.id,
          "normal",
          quantity,
          reason,
          interaction.user.id
        )
      : db.changePoints(
          interaction.guildId,
          target.id,
          "normal",
          effectiveAmount,
          effectiveReason,
          interaction.user.id
        );

  if (sub === "adicionar") {
    recordVipPointBonus(
      interaction.guildId,
      target.id,
      vipAward,
      interaction.user.id
    );
  }

  await sendLog(
    interaction.guild,
    (() => {
      const logChannelId = getChannelId(
        interaction.guildId,
        "logs",
        process.env.LOG_CHANNEL_ID || null
      );
      return interaction.channelId === logChannelId ? null : logChannelId;
    })(),
    pointEmbed(
      target,
      interaction.user,
      sub === "definir"
        ? 0
        : effectiveAmount,
      updated.points,
      effectiveReason
    )
  );

  const promoted =
    ["adicionar", "definir"].includes(sub)
      ? await maybeProgress(
          interaction,
          target.id
        )
      : false;

  const finalUser =
    db.getUser(
      interaction.guildId,
      target.id
    );

  await liveProfiles.refreshProfileMessages(
    interaction.guild,
    [target.id],
    profileCommand.renderProfileMessage,
    interaction.user.id
  ).catch(() => null);

  const color =
    sub === "remover"
      ? moduleColor(interaction.guildId, 'points', 'error', DANGER)
      : sub === "definir"
        ? moduleColor(interaction.guildId, 'points', 'primary', PRIMARY)
        : moduleColor(interaction.guildId, 'points', 'success', SUCCESS);

  return interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(color)
        .setTitle(
          promoted
            ? "🎓・PROGRESSÃO CONCLUÍDA"
            : sub === "remover"
              ? "📉・PONTOS REMOVIDOS"
              : sub === "definir"
                ? "🎯・PONTOS DEFINIDOS"
                : "📈・PONTOS ADICIONADOS"
        )
        .setThumbnail(
          target.displayAvatarURL({
            size: 256
          })
        )
        .setDescription(
          promoted
            ? `${target} atingiu a meta e **avançou de ano automaticamente**.`
            : `${target} agora possui **${formatNumber(finalUser?.points)} Pontos Escolares**.`
        )
        .addFields(
          {
            name: "🔢 Alteração",
            value:
              sub === "definir"
                ? `Novo total: **${formatNumber(quantity)}**`
                : sub === "adicionar"
                  ? `**+${effectiveAmount} pts**${vipAward.bonus ? ` 💎 *(base +${quantity} • VIP +${vipAward.bonus})*` : ""}`
                  : `**${amount > 0 ? "+" : ""}${amount} pts**`,
            inline: true
          },
          {
            name: "👮 Responsável",
            value:
              `${interaction.user}`,
            inline: true
          },
          {
            name: "📝 Motivo",
            value:
              String(sub === "adicionar" ? effectiveReason : (reason || "—")).slice(
                0,
                1000
              )
          }
        )
        .setFooter({
          text:
            "GAKURAN RP IMPACT BR • Pontos Escolares"
        })
        .setTimestamp()
    ]
  });
}

module.exports = {
  data,
  execute
};
