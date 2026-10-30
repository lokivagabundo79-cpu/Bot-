const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const db = require("../database");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { sendDecisionDM } = require("../utils/dm");
const { sendLog } = require("../utils/logs");
const { getRoleId, getChannelId } = require("../utils/guild-customization");

const PRIMARY = 0xD946EF;
const SUCCESS = 0x57F287;
const WARNING = 0xFEE75C;
const DANGER = 0xED4245;

const APPROVED_ROLE_ID = null;
const PENDING_ROLE_ID = null;

const CLASS_ROLES = [
  {
    key: "class_1a",
    id: null,
    label: "Turma 1-A",
    emoji: "📘"
  },
  {
    key: "class_1b",
    id: null,
    label: "Turma 1-B",
    emoji: "📗"
  },
  {
    key: "class_1c",
    id: null,
    label: "Turma 1-C",
    emoji: "📕"
  }
];

function approvedRoleId(guildId) {
  return getRoleId(guildId, "approved", APPROVED_ROLE_ID);
}

function pendingRoleId(guildId) {
  return getRoleId(guildId, "pending", PENDING_ROLE_ID);
}

function firstYearRoleId(guildId) {
  return getRoleId(guildId, "year_1", APPROVED_ROLE_ID);
}

function resolvedClassRoles(guildId) {
  return CLASS_ROLES.map(info => ({
    ...info,
    id: getRoleId(guildId, info.key, info.id)
  }));
}

function statusLabel(status) {
  if (status === "approved") return "🟢 APROVADO";
  if (status === "rejected") return "🔴 REPROVADO";
  return "🟡 PENDENTE";
}

function statusColor(status) {
  if (status === "approved") return SUCCESS;
  if (status === "rejected") return DANGER;
  return WARNING;
}

async function getMember(guild, userId) {
  return guild.members.cache.get(userId) ||
    await guild.members.fetch(userId).catch(() => null);
}

function getExistingClass(member) {
  if (!member) return null;

  return resolvedClassRoles(member.guild?.id).find(info =>
    member.roles.cache.has(info.id)
  ) || null;
}

function chooseSmallestClass(guild) {
  const roles =
    resolvedClassRoles(guild.id)
      .map(info => ({
        ...info,
        role:
          guild.roles.cache.get(
            info.id
          )
      }))
      .filter(item => item.role);

  if (!roles.length) {
    return null;
  }

  const min =
    Math.min(
      ...roles.map(
        item =>
          item.role.members.size
      )
    );

  const smallest =
    roles.filter(
      item =>
        item.role.members.size === min
    );

  return smallest[
    Math.floor(
      Math.random() *
      smallest.length
    )
  ] || null;
}

async function setPendingRoles(guild, userId) {
  const member =
    await getMember(
      guild,
      userId
    );

  if (!member) {
    return false;
  }

  const pending =
    guild.roles.cache.get(
      pendingRoleId(guild.id)
    );

  const approved =
    guild.roles.cache.get(
      approvedRoleId(guild.id)
    );

  const firstYear =
    guild.roles.cache.get(
      firstYearRoleId(guild.id)
    );

  if (pending) {
    await member.roles
      .add(
        pending,
        "Ficha marcada como pendente"
      )
      .catch(() => null);
  }

  if (
    approved &&
    member.roles.cache.has(
      approved.id
    )
  ) {
    await member.roles
      .remove(
        approved,
        "Ficha marcada como pendente"
      )
      .catch(() => null);
  }

  if (
    firstYear &&
    firstYear.id !== approved?.id &&
    member.roles.cache.has(firstYear.id)
  ) {
    await member.roles
      .remove(
        firstYear,
        "Ficha marcada como pendente"
      )
      .catch(() => null);
  }

  for (const info of resolvedClassRoles(guild.id)) {
    if (
      member.roles.cache.has(
        info.id
      )
    ) {
      await member.roles
        .remove(
          info.id,
          "Ficha voltou para pendente"
        )
        .catch(() => null);
    }
  }

  return true;
}

async function setApprovedRoles(guild, userId) {
  const member =
    await getMember(
      guild,
      userId
    );

  if (!member) {
    return {
      ok: false,
      classRoleId: null
    };
  }

  const pending =
    guild.roles.cache.get(
      pendingRoleId(guild.id)
    );

  const approved =
    guild.roles.cache.get(
      approvedRoleId(guild.id)
    );

  const firstYear =
    guild.roles.cache.get(
      firstYearRoleId(guild.id)
    );

  if (approved) {
    await member.roles
      .add(
        approved,
        "Ficha aprovada"
      )
      .catch(() => null);
  }

  if (firstYear && firstYear.id !== approved?.id) {
    await member.roles
      .add(
        firstYear,
        "Entrada no 1º ano após aprovação"
      )
      .catch(() => null);
  }

  if (
    pending &&
    member.roles.cache.has(
      pending.id
    )
  ) {
    await member.roles
      .remove(
        pending,
        "Ficha aprovada"
      )
      .catch(() => null);
  }

  let classInfo =
    getExistingClass(member);

  if (!classInfo) {
    const selected =
      chooseSmallestClass(
        guild
      );

    if (selected) {
      await member.roles
        .add(
          selected.role,
          "Distribuição automática de turma"
        )
        .catch(() => null);

      classInfo =
        selected;
    }
  }

  return {
    ok: true,
    classRoleId:
      classInfo?.id ||
      classInfo?.role?.id ||
      null
  };
}

async function setRejectedRoles(guild, userId) {
  const member =
    await getMember(
      guild,
      userId
    );

  if (!member) {
    return;
  }

  const pending =
    guild.roles.cache.get(
      pendingRoleId(guild.id)
    );

  const approved =
    guild.roles.cache.get(
      approvedRoleId(guild.id)
    );

  const firstYear =
    guild.roles.cache.get(
      firstYearRoleId(guild.id)
    );

  if (
    pending &&
    member.roles.cache.has(
      pending.id
    )
  ) {
    await member.roles
      .remove(
        pending,
        "Ficha reprovada"
      )
      .catch(() => null);
  }

  if (
    approved &&
    member.roles.cache.has(
      approved.id
    )
  ) {
    await member.roles
      .remove(
        approved,
        "Ficha reprovada"
      )
      .catch(() => null);
  }

  if (
    firstYear &&
    firstYear.id !== approved?.id &&
    member.roles.cache.has(firstYear.id)
  ) {
    await member.roles
      .remove(
        firstYear,
        "Ficha reprovada"
      )
      .catch(() => null);
  }

  for (const info of resolvedClassRoles(guild.id)) {
    if (
      member.roles.cache.has(
        info.id
      )
    ) {
      await member.roles
        .remove(
          info.id,
          "Ficha reprovada"
        )
        .catch(() => null);
    }
  }
}

const data =
  new SlashCommandBuilder()
    .setName("aprovacao")
    .setDescription(
      "Gerencia aprovação de fichas."
    )
    .addSubcommand(sub =>
      sub
        .setName("aprovar")
        .setDescription(
          "Aprova um usuário."
        )
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription(
              "Usuário que será aprovado."
            )
            .setRequired(true)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("reprovar")
        .setDescription(
          "Reprova um usuário."
        )
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription(
              "Usuário que será reprovado."
            )
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName("motivo")
            .setDescription(
              "Motivo da reprovação."
            )
            .setRequired(true)
            .setMaxLength(1000)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("pendente")
        .setDescription(
          "Coloca um usuário como pendente."
        )
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription(
              "Usuário que ficará pendente."
            )
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName("motivo")
            .setDescription(
              "Observação opcional sobre a pendência."
            )
            .setRequired(false)
            .setMaxLength(1000)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("status")
        .setDescription(
          "Consulta o status de aprovação."
        )
        .addUserOption(option =>
          option
            .setName("usuario")
            .setDescription(
              "Usuário consultado."
            )
            .setRequired(false)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName("pendentes")
        .setDescription(
          "Lista todas as fichas pendentes."
        )
    );

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content:
        "❌ Use este comando dentro do servidor.",
      flags:
        MessageFlags.Ephemeral
    });
  }

  const sub =
    interaction.options
      .getSubcommand();

  if (
    [
      "aprovar",
      "reprovar",
      "pendente",
      "pendentes"
    ].includes(sub) &&
    !(canManage(interaction.member) || hasNexoraPermission(interaction.member, "approvals.manage"))
  ) {
    return interaction.reply({
      content:
        "❌ Você não tem permissão para gerenciar aprovações.",
      flags:
        MessageFlags.Ephemeral
    });
  }

  if (sub === "status") {
    const target =
      interaction.options
        .getUser("usuario") ||
      interaction.user;

    const approval =
      db.getApproval(
        interaction.guildId,
        target.id
      );

    const member =
      await getMember(
        interaction.guild,
        target.id
      );

    const classInfo =
      getExistingClass(
        member
      );

    const status =
      approval?.status ||
      "pending";

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(
            statusColor(status)
          )
          .setAuthor({
            name: target.username,
            iconURL:
              target.displayAvatarURL({
                size: 128
              })
          })
          .setTitle(
            "📋・STATUS DA WHITELIST"
          )
          .setThumbnail(
            target.displayAvatarURL({
              size: 512
            })
          )
          .addFields(
            {
              name: "📌 Status",
              value:
                statusLabel(
                  status
                ),
              inline: true
            },
            {
              name: "🏫 Turma",
              value:
                classInfo
                  ? `${classInfo.emoji} <@&${classInfo.id}>`
                  : "—",
              inline: true
            },
            {
              name: "👮 Responsável",
              value:
                approval?.staff_id
                  ? `<@${approval.staff_id}>`
                  : "—",
              inline: true
            }
          )
          .setDescription(
            approval?.reason
              ? `📝 **Observação**\n${String(
                  approval.reason
                ).slice(0, 1600)}`
              : "Nenhuma observação registrada."
          )
          .setFooter({
            text:
              "GAKURAN RP IMPACT BR • Whitelist"
          })
          .setTimestamp()
      ],
      flags:
        MessageFlags.Ephemeral
    });
  }

  if (sub === "pendentes") {
    const rows =
      db.pending(
        interaction.guildId
      );

    if (!rows.length) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(SUCCESS)
            .setTitle(
              "✅・FILA DE WHITELIST"
            )
            .setDescription(
              "Nenhuma ficha pendente no momento."
            )
            .setFooter({
              text:
                "Fila zerada"
            })
            .setTimestamp()
        ],
        flags:
          MessageFlags.Ephemeral
      });
    }

    const text =
      rows
        .map(
          (row, index) =>
            `**${index + 1}.** <@${row.user_id}>`
        )
        .join("\n");

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(WARNING)
          .setTitle(
            "🟡・FICHAS PENDENTES"
          )
          .setDescription(
            text.slice(
              0,
              3900
            )
          )
          .setFooter({
            text:
              `${rows.length} ficha(s) aguardando análise`
          })
          .setTimestamp()
      ],
      flags:
        MessageFlags.Ephemeral
    });
  }

  const target =
    interaction.options
      .getUser(
        "usuario",
        true
      );

  if (sub === "pendente") {
    const reason =
      interaction.options
        .getString("motivo")
        ?.trim() ||
      "Aguardando análise da Staff.";

    db.setApproval(
      interaction.guildId,
      target.id,
      "pending",
      reason,
      interaction.user.id
    );

    const rolesOk =
      await setPendingRoles(
        interaction.guild,
        target.id
      );

    const dmSent =
      await target.send({
        embeds: [
          new EmbedBuilder()
            .setColor(WARNING)
            .setTitle(
              "🟡・SUA FICHA ESTÁ PENDENTE"
            )
            .setDescription(
              "Sua whitelist entrou na fila de análise da Staff."
            )
            .addFields({
              name: "📝 Observação",
              value:
                reason.slice(
                  0,
                  1000
                )
            })
            .setFooter({
              text:
                "GAKURAN RP IMPACT BR"
            })
        ]
      })
        .then(() => true)
        .catch(() => false);

    const embed =
      new EmbedBuilder()
        .setColor(WARNING)
        .setTitle(
          "🟡・FICHA PENDENTE"
        )
        .setThumbnail(
          target.displayAvatarURL({
            size: 256
          })
        )
        .addFields(
          {
            name: "👤 Jogador",
            value: `${target}`,
            inline: true
          },
          {
            name: "👮 Staff",
            value:
              `${interaction.user}`,
            inline: true
          },
          {
            name: "🎭 Cargos",
            value:
              rolesOk
                ? "✅ Atualizados"
                : "⚠️ Falha ao atualizar",
            inline: true
          },
          {
            name: "📝 Observação",
            value:
              reason.slice(
                0,
                1000
              )
          },
          {
            name: "📩 DM",
            value:
              dmSent
                ? "✅ Enviada"
                : "⚠️ Fechada",
            inline: true
          }
        )
        .setFooter({
          text:
            "GAKURAN RP IMPACT BR • Whitelist"
        })
        .setTimestamp();

    await sendLog(
      interaction.guild,
      getChannelId(interaction.guildId, "approval_logs", process.env.APPROVAL_LOG_CHANNEL_ID || null),
      embed
    );

    return interaction.reply({
      embeds: [embed],
      flags:
        MessageFlags.Ephemeral
    });
  }

  if (sub === "aprovar") {
    const reason =
      "Ficha aprovada pela Staff.";

    db.setApproval(
      interaction.guildId,
      target.id,
      "approved",
      reason,
      interaction.user.id
    );

    const roleResult =
      await setApprovedRoles(
        interaction.guild,
        target.id
      );

    const dmSent =
      await sendDecisionDM(
        target,
        true,
        reason,
        interaction.guildId
      );

    const embed =
      new EmbedBuilder()
        .setColor(SUCCESS)
        .setTitle(
          "✅・WHITELIST APROVADA"
        )
        .setThumbnail(
          target.displayAvatarURL({
            size: 256
          })
        )
        .setDescription(
          `${target} foi aprovado e já está pronto para entrar no RP.`
        )
        .addFields(
          {
            name: "🏫 Turma",
            value:
              roleResult.classRoleId
                ? `<@&${roleResult.classRoleId}>`
                : "⚠️ Não definida",
            inline: true
          },
          {
            name: "👮 Staff",
            value:
              `${interaction.user}`,
            inline: true
          },
          {
            name: "📩 DM",
            value:
              dmSent
                ? "✅ Enviada"
                : "⚠️ Fechada",
            inline: true
          }
        )
        .setFooter({
          text:
            "GAKURAN RP IMPACT BR • Whitelist"
        })
        .setTimestamp();

    await sendLog(
      interaction.guild,
      getChannelId(interaction.guildId, "approval_logs", process.env.APPROVAL_LOG_CHANNEL_ID || null),
      embed
    );

    return interaction.reply({
      embeds: [embed],
      flags:
        MessageFlags.Ephemeral
    });
  }

  if (sub === "reprovar") {
    const reason =
      interaction.options
        .getString(
          "motivo",
          true
        )
        .trim();

    db.setApproval(
      interaction.guildId,
      target.id,
      "rejected",
      reason,
      interaction.user.id
    );

    await setRejectedRoles(
      interaction.guild,
      target.id
    );

    const dmSent =
      await sendDecisionDM(
        target,
        false,
        reason,
        interaction.guildId
      );

    const embed =
      new EmbedBuilder()
        .setColor(DANGER)
        .setTitle(
          "❌・WHITELIST REPROVADA"
        )
        .setThumbnail(
          target.displayAvatarURL({
            size: 256
          })
        )
        .setDescription(
          `${target} não foi aprovado nesta análise.`
        )
        .addFields(
          {
            name: "📝 Motivo",
            value:
              reason.slice(
                0,
                1000
              )
          },
          {
            name: "👮 Staff",
            value:
              `${interaction.user}`,
            inline: true
          },
          {
            name: "📩 DM",
            value:
              dmSent
                ? "✅ Enviada"
                : "⚠️ Fechada",
            inline: true
          }
        )
        .setFooter({
          text:
            "GAKURAN RP IMPACT BR • Whitelist"
        })
        .setTimestamp();

    await sendLog(
      interaction.guild,
      getChannelId(interaction.guildId, "approval_logs", process.env.APPROVAL_LOG_CHANNEL_ID || null),
      embed
    );

    return interaction.reply({
      embeds: [embed],
      flags:
        MessageFlags.Ephemeral
    });
  }
}

module.exports = {
  data,
  execute
};
