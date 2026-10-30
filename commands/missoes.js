const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

const missionDb = require("../systems/missions/database");
const missionDecisions = require("../systems/missions/decisions");
const missionReview = require("../systems/missions/review");
const missionContracts = require("../systems/missions/contracts");
const missionManualBoard = require("../systems/missions/manual-board");
const missionBoardCooldown = require("../systems/missions/board-cooldown");
const missionRewards = require("../systems/missions/rewards");
const reputation = require("../systems/reputation/database");
const pointsDb = require("../database");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { getChannelId, getRoleId } = require("../utils/guild-customization");

const COLOR = 0xD946EF;
const PLAYER_CONTRACT_REVIEW_CHANNEL_ID = null;
const PLAYER_CONTRACT_MIN_POINTS = 51;

const MISSION_MANAGER_ROLE_ID = null;

function playerContractReviewChannelId(guildId) {
  return getChannelId(
    guildId,
    "missions_review",
    PLAYER_CONTRACT_REVIEW_CHANNEL_ID
  );
}

function missionManagerRoleId(guildId) {
  return getRoleId(
    guildId,
    "mission_manager",
    MISSION_MANAGER_ROLE_ID
  );
}

function canManageMissions(member) {
  return Boolean(
    canManage(member) ||
    hasNexoraPermission(member, "missions.manage") ||
    member?.roles?.cache?.has(
      missionManagerRoleId(member?.guild?.id)
    )
  );
}


const REWARD_LABELS = {
  none: "Sem recompensa",
  escolar: "🎓 Pontos Escolares",
  criminal: "💀 Delinquência",
  popularidade: "🔥 Popularidade"
};

const DIFFICULTY_LABELS = {
  easy: "🟢 Fácil",
  medium: "🟡 Média",
  hard: "🔴 Difícil"
};

const CATEGORY_LABELS = {
  estudante: "🎓 Estudante",
  crime: "💀 Crime",
  popularidade: "🔥 Popularidade",
  independente: "🕶️ Independente"
};


/* ==========================================================
                         EXPIRAÇÃO
========================================================== */

function expireMissionsSafely(guildId = null) {
  try {
    if (typeof missionDb.expireOverdueMissions !== "function") return 0;
    return missionDb.expireOverdueMissions(guildId);
  } catch (error) {
    console.error("❌ Erro ao expirar missões:", error);
    return 0;
  }
}

const EXPIRATION_TIMER_KEY = Symbol.for("gakuran.missions.expirationTimer");

if (!globalThis[EXPIRATION_TIMER_KEY]) {
  expireMissionsSafely();

  globalThis[EXPIRATION_TIMER_KEY] = setInterval(() => {
    expireMissionsSafely();
  }, 60 * 1000);

  if (typeof globalThis[EXPIRATION_TIMER_KEY].unref === "function") {
    globalThis[EXPIRATION_TIMER_KEY].unref();
  }
}

/* ==========================================================
                           PRAZO
========================================================== */

function parseDeadline(value) {
  if (!value) return null;

  const text = String(value).trim().toLowerCase();
  const relative = text.match(/^(\d+)\s*(m|min|h|d|sem|semana|semanas)$/i);

  if (relative) {
    const amount = Number(relative[1]);
    const unit = String(relative[2]).toLowerCase();

    if (!Number.isFinite(amount) || amount <= 0) return false;

    const multipliers = {
      m: 60 * 1000,
      min: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
      sem: 7 * 24 * 60 * 60 * 1000,
      semana: 7 * 24 * 60 * 60 * 1000,
      semanas: 7 * 24 * 60 * 60 * 1000
    };

    return Date.now() + amount * multipliers[unit];
  }

  const match = text.match(
    /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/
  );

  if (!match) return false;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (
    day < 1 ||
    day > 31 ||
    month < 1 ||
    month > 12 ||
    year < 2026 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return false;
  }

  const pad = number =>
    String(number).padStart(2, "0");

  const timestamp = Date.parse(
    `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00-03:00`
  );

  if (Number.isNaN(timestamp)) {
    return false;
  }

  const formatted = new Intl.DateTimeFormat(
    "pt-BR",
    {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }
  ).format(
    new Date(timestamp)
  );

  if (
    formatted !==
    `${pad(day)}/${pad(month)}/${year}`
  ) {
    return false;
  }

  return timestamp;
}

/* ==========================================================
                     HELPERS VISUAIS
========================================================== */

function statusLabel(status) {
  const labels = {
    pending: "⏳ Aguardando resposta",
    active: "🎯 Ativa",
    review: "🕵️ Em análise",
    expired: "⚫ Expirada",
    completed: "✅ Concluída",
    declined: "🚫 Recusada",
    cancelled: "❌ Cancelada"
  };

  return labels[status] || "🎯 Ativa";
}

function rewardText(mission) {
  return missionRewards.summarize(
    mission,
    mission?.guild_id || mission?.guildId || null
  );
}

function getContractForMission(mission) {
  if (!mission?.guild_id || !mission?.id) {
    return null;
  }

  if (!missionContracts.isContractMission(mission)) {
    return null;
  }

  try {
    return missionContracts.getContractByMission(
      mission.guild_id,
      mission.id
    );
  } catch {
    return null;
  }
}

function missionOrigin(mission) {
  if (missionContracts.isContractMission(mission)) {
    return "🤝 **Contrato de Jogador**";
  }

  const type =
    mission?.reward_type ||
    "none";

  if (type === "escolar") {
    return "🏫 **Grêmio Estudantil**";
  }

  if (type === "criminal") {
    return "🌑 **Submundo**";
  }

  if (type === "popularidade") {
    return "📱 **Kurogram**";
  }

  return "🕶️ **Independente**";
}

function passedByText(mission) {
  const contract = getContractForMission(mission);

  if (contract?.requester_id) {
    if (Number(contract.anonymous) === 1) {
      return "🎭 **Contratante Anônimo**";
    }

    return `🤝 <@${contract.requester_id}>`;
  }

  if (mission.reward_type === "escolar") {
    return "🏫 **Grêmio Estudantil**";
  }

  if (mission.reward_type === "criminal") {
    return "⚖️ **Tribunal do Crime**";
  }

  if (mission.reward_type === "popularidade") {
    return "🔥 **Popularidade**";
  }

  return "🕶️ **Independente**";
}

function deadlineText(mission) {
  if (!mission?.due_at) {
    return "Sem prazo";
  }

  const unix =
    Math.floor(
      Number(
        mission.due_at
      ) / 1000
    );

  return `<t:${unix}:F>\n-# ⏳ <t:${unix}:R>`;
}

function assignedText(mission) {
  const unix =
    Math.floor(
      Number(
        mission?.assigned_at ||
        Date.now()
      ) / 1000
    );

  return `<t:${unix}:F>\n-# <t:${unix}:R>`;
}

function shortText(
  value,
  max = 160
) {
  const text =
    String(
      value || ""
    ).trim();

  return text.length <= max
    ? text
    : `${text.slice(0, max - 3)}...`;
}

function missionColor(mission) {
  const status =
    mission?.status ||
    "active";

  if (status === "expired") {
    return 0x2B2D31;
  }

  if (status === "completed") {
    return 0x57F287;
  }

  if (status === "review") {
    return 0x5865F2;
  }

  if (status === "declined") {
    return 0x6B7280;
  }

  if (status === "cancelled") {
    return 0xED4245;
  }

  if (status === "pending") {
    return 0xF59E0B;
  }

  if (mission?.difficulty === "hard") {
    return 0xED4245;
  }

  if (mission?.difficulty === "medium") {
    return 0xF59E0B;
  }

  if (mission?.difficulty === "easy") {
    return 0x57F287;
  }

  return COLOR;
}

function getLatestReviewSafe(mission) {
  if (
    !mission?.guild_id ||
    !mission?.id
  ) {
    return null;
  }

  try {
    return missionReview.getLatestRequest(
      mission.guild_id,
      mission.id
    );
  } catch {
    return null;
  }
}

function buildMissionEmbed(mission) {
  const status =
    mission?.status ||
    "active";

  const difficulty =
    DIFFICULTY_LABELS[
      mission?.difficulty
    ] ||
    "⚔️ Não definida";

  const embed =
    new EmbedBuilder()
      .setColor(
        missionColor(mission)
      )
      .setTitle(
        `☠️ MISSÃO #${mission.id} — ${mission.title}`
      )
      .setDescription(
        [
          mission.description,
          "",
          "━━━━━━━━━━━━━━━━━━━━"
        ].join("\n")
      )
      .addFields(
        {
          name: "👤 Jogador",
          value: `<@${mission.user_id}>`,
          inline: true
        },
        {
          name: "📌 Status",
          value: statusLabel(status),
          inline: true
        },
        {
          name: "⚔️ Dificuldade",
          value: difficulty,
          inline: true
        },
        {
          name: "📜 Origem",
          value: missionOrigin(mission),
          inline: true
        },
        {
          name: "🎁 Recompensas",
          value: rewardText(mission),
          inline: false
        },
        {
          name: "📅 Recebida em",
          value: assignedText(mission),
          inline: true
        },
        {
          name: "⏰ Prazo",
          value: deadlineText(mission),
          inline: false
        },
        {
          name: "🕶️ Passada por",
          value: passedByText(mission),
          inline: true
        }
      )
      .setFooter({
        text:
          "GAKURAN RP IMPACT BR • Kurogane Missions"
      });

  const missionCharacter =
    getCharacterForMission(
      mission
    );

  if (missionCharacter) {
    embed.addFields({
      name:
        "🎭 Personagem",

      value:
        `**#${missionCharacter.character_id} — ${missionCharacter.character_name}**`,

      inline:
        true
    });
  }

  if (
    status ===
    "review"
  ) {
    const review =
      getLatestReviewSafe(
        mission
      );

    if (review) {
      const unix =
        Math.floor(
          Number(
            review.requested_at ||
            Date.now()
          ) / 1000
        );

      embed.addFields({
        name:
          "🕵️ Pedido de conclusão",

        value: [
          `Enviado <t:${unix}:R>.`,

          review.submission_text
            ? `\n**Comprovação / relato:**\n${shortText(
                review.submission_text,
                900
              )}`
            : "\n-# Nenhuma comprovação adicional foi enviada."
        ].join("\n"),

        inline:
          false
      });
    }
  }

  if (
    status === "completed" &&
    mission.completed_by
  ) {
    const unix =
      Math.floor(
        Number(
          mission.completed_at ||
          Date.now()
        ) / 1000
      );

    embed.addFields({
      name:
        "✅ Conclusão",

      value:
        `<@${mission.completed_by}>\n` +
        `-# <t:${unix}:F> • <t:${unix}:R>`,

      inline:
        false
    });
  }

  if (
    status === "cancelled" &&
    mission.cancelled_by
  ) {
    const unix =
      Math.floor(
        Number(
          mission.cancelled_at ||
          Date.now()
        ) / 1000
      );

    embed.addFields({
      name:
        "❌ Cancelamento",

      value:
        `<@${mission.cancelled_by}>\n` +
        `-# <t:${unix}:F> • <t:${unix}:R>`,

      inline:
        false
    });
  }

  if (
    status ===
    "expired"
  ) {
    const unix =
      Math.floor(
        Number(
          mission.expired_at ||
          mission.due_at ||
          Date.now()
        ) / 1000
      );

    embed.addFields({
      name:
        "⚫ Expiração",

      value:
        `<t:${unix}:F>\n` +
        "-# O prazo desta missão terminou.",

      inline:
        false
    });
  }

  return embed;
}

function missionLine(mission) {
  const due =
    mission?.due_at
      ? (() => {
          const unix =
            Math.floor(
              Number(
                mission.due_at
              ) / 1000
            );

          return `<t:${unix}:d> • <t:${unix}:R>`;
        })()
      : "Sem prazo";

  return [
    `### ${statusLabel(
      mission.status
    )} • #${mission.id} — ${mission.title}`,

    `> ${shortText(
      mission.description,
      180
    )}`,

    `📜 ${missionOrigin(
      mission
    )}  •  🎁 ${rewardText(
      mission
    )}`,

    `⏰ ${due}`
  ].join("\n");
}

/* ==========================================================
                   DECISÃO DA MISSÃO
========================================================== */

function missionDecisionRow(mission) {
  const isContract =
    missionContracts.isContractMission(
      mission
    );

  if (isContract) {
    return new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `mission:decision:${mission.guild_id}:${mission.id}:${mission.user_id}:accept`
          )
          .setLabel(
            "Aceitar contrato"
          )
          .setEmoji(
            "✅"
          )
          .setStyle(
            ButtonStyle.Success
          ),

        new ButtonBuilder()
          .setCustomId(
            `mission:decision:${mission.guild_id}:${mission.id}:${mission.user_id}:decline`
          )
          .setLabel(
            "Recusar contrato"
          )
          .setEmoji(
            "❌"
          )
          .setStyle(
            ButtonStyle.Danger
          )
      );
  }

  const refusalCount =
    missionDecisions
      .getWeeklyRefusalCount(
        mission.guild_id,
        mission.user_id
      );

  const remaining =
    Math.max(
      0,
      3 - refusalCount
    );

  return new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(
          `mission:decision:${mission.guild_id}:${mission.id}:${mission.user_id}:accept`
        )
        .setLabel(
          "Aceitar missão"
        )
        .setEmoji(
          "✅"
        )
        .setStyle(
          ButtonStyle.Success
        ),

      new ButtonBuilder()
        .setCustomId(
          `mission:decision:${mission.guild_id}:${mission.id}:${mission.user_id}:decline`
        )
        .setLabel(
          remaining > 0
            ? `Recusar • ${remaining}/3`
            : "Recusas esgotadas"
        )
        .setEmoji(
          "❌"
        )
        .setStyle(
          ButtonStyle.Danger
        )
        .setDisabled(
          remaining <= 0
        )
    );
}

async function sendPendingMissionDm(
  user,
  mission
) {
  const contract =
    getContractForMission(
      mission
    );

  if (contract) {
    try {
      await user.send({
        content: [
          "🤝 **NOVO CONTRATO APROVADO PELA STAFF**",
          "",
          Number(contract.anonymous) === 1
            ? "🎭 **Contratante:** Anônimo"
            : `👤 **Contratante:** <@${contract.requester_id}>`,
          `💰 **Pagamento RP:** ${contract.payment_text || "Não informado"}`,
          "",
          "A Staff aprovou a proposta e ela foi enviada para você.",
          "Você ainda pode aceitar ou recusar o contrato.",
          "",
          "-# Recusar um contrato de jogador não consome suas recusas semanais e não gera missão HARD."
        ].join("\n"),

        embeds: [
          buildMissionEmbed(
            mission
          )
        ],

        components: [
          missionDecisionRow(
            mission
          )
        ]
      });

      return true;
    } catch {
      return false;
    }
  }

  const refusalCount =
    missionDecisions
      .getWeeklyRefusalCount(
        mission.guild_id,
        user.id
      );

  const remaining =
    Math.max(
      0,
      3 - refusalCount
    );

  const hard =
    String(
      mission.difficulty || ""
    ).startsWith(
      "hard"
    );

  try {
    await user.send({
      content: [
        hard
          ? "💀 **NOVA MISSÃO HARD**"
          : "🎯 **NOVA MISSÃO RECEBIDA**",

        "",

        hard
          ? "Você recusou uma missão e recebeu uma consequência mais difícil."
          : "Uma nova missão foi atribuída ao seu personagem.",

        "",

        "Escolha abaixo se deseja aceitar ou recusar.",

        remaining > 0
          ? `❌ **Recusas disponíveis nesta semana:** ${remaining}/3`
          : "🚫 **Você não possui mais recusas disponíveis nesta semana.**"
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          mission
        )
      ],

      components: [
        missionDecisionRow(
          mission
        )
      ]
    });

    return true;
  } catch {
    return false;
  }
}

async function handleMissionDecisionButton(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "mission:decision:"
    )
  ) {
    return false;
  }

  const parts =
    customId.split(":");

  const guildId =
    parts[2];

  const missionId =
    Number(
      parts[3]
    );

  const ownerId =
    parts[4];

  const action =
    parts[5];

  if (
    !guildId ||
    !missionId ||
    !ownerId ||
    ![
      "accept",
      "decline"
    ].includes(action)
  ) {
    await interaction.reply({
      content:
        "❌ Esse botão de missão é inválido."
    });

    return true;
  }

  if (
    interaction.user.id !==
    ownerId
  ) {
    await interaction.reply({
      content:
        "❌ Essa missão não pertence a você."
    });

    return true;
  }

  expireMissionsSafely(
    guildId
  );

  const current =
    missionDb.getMission(
      guildId,
      missionId
    );

  if (
    !current ||
    String(
      current.user_id
    ) !==
    String(
      ownerId
    )
  ) {
    await interaction.reply({
      content:
        "❌ Não encontrei essa missão."
    });

    return true;
  }

  if (
    current.status ===
    "expired"
  ) {
    await interaction.update({
      content: [
        "⚫ **MISSÃO EXPIRADA**",
        "",
        "O prazo desta missão terminou.",
        "Ela não pode mais ser aceita ou recusada."
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          current
        )
      ],

      components:
        []
    });

    return true;
  }

  if (
    current.status !==
    "pending"
  ) {
    await interaction.update({
      content:
        `ℹ️ Essa missão já foi respondida. Status: **${statusLabel(
          current.status
        )}**`,

      embeds: [
        buildMissionEmbed(
          current
        )
      ],

      components:
        []
    });

    return true;
  }

  const contract =
    getContractForMission(
      current
    );

  if (
    action ===
    "accept"
  ) {
    const accepted =
      missionDecisions
        .acceptMission(
          guildId,
          missionId,
          ownerId
        );

    if (!accepted) {
      await interaction.reply({
        content:
          contract
            ? "❌ Não foi possível aceitar esse contrato."
            : "❌ Não foi possível aceitar essa missão."
      });

      return true;
    }

    if (contract) {
      missionContracts.markTargetAccepted(
        guildId,
        missionId,
        ownerId
      );

      const requester =
        await interaction.client.users
          .fetch(
            contract.requester_id
          )
          .catch(
            () => null
          );

      if (requester) {
        await requester.send({
          content: [
            "✅ **CONTRATO ACEITO**",
            "",
            `<@${ownerId}> aceitou seu contrato **#${contract.id} — ${contract.title}**.`,
            "",
            "Agora a missão está ativa para o jogador."
          ].join("\n")
        }).catch(() => null);
      }

      await interaction.update({
        content: [
          "✅ **CONTRATO ACEITO**",
          "",
          `O contrato **#${contract.id} — ${contract.title}** agora está ativo.`,
          "",
          `💰 **Pagamento RP:** ${contract.payment_text || "Não informado"}`,
          "",
          "Quando terminar, avise a Staff. Somente a Staff pode concluir a missão."
        ].join("\n"),

        embeds: [
          buildMissionEmbed(
            accepted
          )
        ],

        components:
          []
      });

      return true;
    }

    await interaction.update({
      content: [
        "✅ **MISSÃO ACEITA**",
        "",
        `A missão **#${accepted.id} — ${accepted.title}** agora está ativa.`,
        "",
        "Quando terminar, avise a Staff. Somente a Staff pode concluir a missão."
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          accepted
        )
      ],

      components:
        []
    });

    return true;
  }

  if (contract) {
    const declinedContract =
      missionContracts
        .declineMissionByTarget({
          guildId,
          missionId,
          targetUserId:
            ownerId
        });

    if (!declinedContract.ok) {
      await interaction.reply({
        content:
          "❌ Não foi possível recusar esse contrato."
      });

      return true;
    }

    const declinedMission =
      missionDb.getMission(
        guildId,
        missionId
      );

    const requester =
      await interaction.client.users
        .fetch(
          contract.requester_id
        )
        .catch(
          () => null
        );

    if (requester) {
      await requester.send({
        content: [
          "❌ **CONTRATO RECUSADO PELO JOGADOR**",
          "",
          `<@${ownerId}> recusou seu contrato **#${contract.id} — ${contract.title}**.`,
          "",
          "-# Essa recusa não gera punição para o jogador."
        ].join("\n")
      }).catch(() => null);
    }

    await interaction.update({
      content: [
        "❌ **CONTRATO RECUSADO**",
        "",
        `Você recusou o contrato **#${contract.id} — ${contract.title}**.`,
        "",
        "-# Contratos de jogadores podem ser recusados sem consumir seu limite semanal."
      ].join("\n"),

      embeds: declinedMission
        ? [
            buildMissionEmbed(
              declinedMission
            )
          ]
        : [],

      components:
        []
    });

    return true;
  }

  const declined =
    missionDecisions
      .declineMission(
        guildId,
        missionId,
        ownerId
      );

  if (
    !declined.ok &&
    declined.reason ===
    "limit"
  ) {
    await interaction.reply({
      content: [
        "🚫 **LIMITE DE RECUSAS ATINGIDO**",
        "",
        "Você já recusou **3 missões nesta semana**.",
        "Essa missão precisa ser aceita."
      ].join("\n")
    });

    return true;
  }

  if (!declined.ok) {
    await interaction.reply({
      content:
        "❌ Não foi possível recusar essa missão."
    });

    return true;
  }

  const declinedMission =
    missionDb.getMission(
      guildId,
      missionId
    );

  const hardMission =
    missionDecisions
      .createHardMissionFrom(
        declinedMission,
        declined.count
      );

  await interaction.update({
    content: [
      "❌ **MISSÃO RECUSADA**",
      "",
      `Você recusou **#${declinedMission.id} — ${declinedMission.title}**.`,
      `📊 **Recusas nesta semana:** ${declined.count}/3`,
      "",
      "💀 Uma missão mais difícil foi enviada como consequência."
    ].join("\n"),

    embeds: [
      buildMissionEmbed(
        declinedMission
      )
    ],

    components:
      []
  });

  const hardSent =
    await sendPendingMissionDm(
      interaction.user,
      hardMission
    );

  if (!hardSent) {
    missionDecisions
      .cancelPendingMission(
        hardMission.guild_id,
        hardMission.id,
        hardMission.assigned_by
      );

    await interaction.followUp({
      content:
        "⚠️ A missão HARD foi criada, mas não consegui enviá-la. Ela foi cancelada para não ficar presa no sistema."
    });
  }

  return true;
}

/* ==========================================================
                    QUADRO DE MISSÕES
========================================================== */

function getBoardCategory(categoryId) {
  return missionManualBoard.getCategory(
    categoryId
  );
}

function getBoardMissions(
  guildId,
  categoryId
) {
  return missionManualBoard
    .listMissions(
      guildId,
      categoryId
    )
    .slice(
      0,
      20
    );
}

function getBoardMissionTemplate(
  guildId,
  templateId
) {
  return missionManualBoard
    .getMissionTemplate(
      guildId,
      templateId
    );
}

function boardDifficultyText(
  mission
) {
  return missionManualBoard
    .difficultyText(
      mission?.difficulty
    );
}

function boardDeadlineText(
  mission
) {
  if (
    !mission?.deadlineMs
  ) {
    return "Sem prazo";
  }

  const ms =
    Number(
      mission.deadlineMs
    );

  if (
    !Number.isFinite(ms) ||
    ms <= 0
  ) {
    return "Sem prazo";
  }

  const minute =
    60 * 1000;

  const hour =
    60 * minute;

  const day =
    24 * hour;

  if (
    ms % day ===
    0
  ) {
    const days =
      Math.round(
        ms / day
      );

    return `${days} dia(s)`;
  }

  if (
    ms % hour ===
    0
  ) {
    const hours =
      Math.round(
        ms / hour
      );

    return `${hours} hora(s)`;
  }

  const minutes =
    Math.max(
      1,
      Math.round(
        ms / minute
      )
    );

  return `${minutes} minuto(s)`;
}

function boardTemplateIdText(
  mission
) {
  const id =
    Number(
      mission?.numericId ||
      String(
        mission?.id ||
        ""
      ).replace(
        /^mb-/i,
        ""
      )
    );

  return Number.isInteger(id) && id > 0
    ? `#${id}`
    : String(
        mission?.id ||
        "?"
      );
}

function buildMissionButtonRows(
  missions
) {
  const buttons =
    missions.map(
      mission => {
        const difficulty =
          missionManualBoard
            .DIFFICULTIES?.[
              mission.difficulty
            ];

        return new ButtonBuilder()
          .setCustomId(
            `mission:board:view:${mission.id}`
          )
          .setLabel(
            String(
              mission.title
            ).slice(
              0,
              70
            )
          )
          .setEmoji(
            difficulty?.emoji ||
            "🎯"
          )
          .setStyle(
            ButtonStyle.Secondary
          );
      }
    );

  const rows =
    [];

  for (
    let i = 0;
    i < buttons.length;
    i += 5
  ) {
    rows.push(
      new ActionRowBuilder()
        .addComponents(
          ...buttons.slice(
            i,
            i + 5
          )
        )
    );
  }

  return rows.slice(
    0,
    4
  );
}

function buildMissionBoardHome() {
  const embed =
    new EmbedBuilder()
      .setColor(COLOR)
      .setTitle("🎯 CENTRAL DE MISSÕES • GAKURAN IMPACT")
      .setDescription([
        "Escolha seu caminho, pegue uma missão e movimente o RP.",
        "Cada categoria entrega recompensas diferentes — incluindo **Pontos, Yen, itens e roupas colecionáveis**.",
        "",
        "**🎓 ESTUDANTE**",
        "> Escola, Grêmio, clubes, eventos e relações acadêmicas.",
        "",
        "**💀 CRIME**",
        "> Contatos, informação, influência de rua e negociações do submundo.",
        "",
        "**🔥 POPULARIDADE**",
        "> Kurogram, influência, relações sociais e cenas públicas.",
        "",
        "**🕶️ INDEPENDENTE**",
        "> Histórias pessoais, favores, decisões e situações inesperadas.",
        "",
        "━━━━━━━━━━━━━━━━━━━━",
        "**💎 SISTEMA DE RECOMPENSAS**",
        "🟢 Fácil → recompensa básica + chance de item",
        "🟡 Média → recompensa maior + item/roupa rara",
        "🔴 Difícil → pacote alto + roupa épica garantida nas missões automáticas",
        "",
        "⏳ **1 missão do quadro por conta a cada dia.**",
        "✅ A recompensa só é entregue após a Staff aprovar a conclusão.",
        "🎒 Use `/missoes inventario` para ver roupas e itens conquistados."
      ].join("\n"))
      .setFooter({ text: "GAKURAN RP IMPACT • Missões V5" })
      .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("mission:board:category:estudante").setLabel("Estudante").setEmoji("🎓").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("mission:board:category:crime").setLabel("Crime").setEmoji("💀").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("mission:board:category:popularidade").setLabel("Popularidade").setEmoji("🔥").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("mission:board:category:independente").setLabel("Independente").setEmoji("🕶️").setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

function buildMissionBoardCategory(
  guildId,
  categoryId
) {
  const category =
    getBoardCategory(
      categoryId
    );

  if (!category) {
    return null;
  }

  const missions =
    getBoardMissions(
      guildId,
      categoryId
    );

  const text =
    missions
      .map(
        mission =>
          (
            `### ${boardDifficultyText(
              mission
            )} • ${mission.title}\n` +
            `-# ID do quadro: **${boardTemplateIdText(mission)}**\n` +
            `> ${shortText(
              mission.description,
              140
            )}\n` +
            `🎁 ${rewardText(mission)}`
          )
      )
      .join(
        "\n\n"
      );

  const color =
    categoryId ===
    "crime"
      ? 0xED4245
      : categoryId ===
        "popularidade"
        ? 0xF59E0B
        : categoryId ===
          "independente"
          ? 0x6B7280
          : COLOR;

  const embed =
    new EmbedBuilder()
      .setColor(
        color
      )
      .setTitle(
        `${category.emoji} Missões • ${category.name}`
      )
      .setDescription(
        [
          category.description,
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          text ||
            "Nenhuma missão disponível nessa categoria.",
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          missions.length
            ? "Escolha abaixo qual missão deseja visualizar."
            : "A Staff ainda não publicou missões nessa categoria."
        ]
          .join("\n")
          .slice(
            0,
            4000
          )
      )
      .setFooter({
        text:
          `${missions.length} missão(ões) disponível(is)`
      })
      .setTimestamp();

  return {
    embeds: [
      embed
    ],

    components:
      buildMissionButtonRows(
        missions
      )
  };
}

function buildMissionBoardPreview(
  guildId,
  templateId
) {
  const mission =
    getBoardMissionTemplate(
      guildId,
      templateId
    );

  if (!mission) {
    return null;
  }

  const category =
    getBoardCategory(
      mission.category
    );

  const color =
    mission.category ===
    "crime"
      ? 0xED4245
      : mission.category ===
        "popularidade"
        ? 0xF59E0B
        : mission.category ===
          "independente"
          ? 0x6B7280
          : COLOR;

  const embed =
    new EmbedBuilder()
      .setColor(
        color
      )
      .setTitle(
        `${category?.emoji || "🎯"} ${mission.title}`
      )
      .setDescription(
        `${mission.description}\n\n━━━━━━━━━━━━━━━━━━━━`
      )
      .addFields(
        {
          name:
            "🆔 ID do quadro",

          value:
            boardTemplateIdText(
              mission
            ),

          inline:
            true
        },

        {
          name:
            "⚔️ Dificuldade",

          value:
            boardDifficultyText(
              mission
            ),

          inline:
            true
        },

        {
          name:
            "🎁 Recompensa",

          value:
            rewardText(mission),

          inline:
            true
        },

        {
          name:
            "⏰ Prazo",

          value:
            boardDeadlineText(
              mission
            ),

          inline:
            true
        },

        {
          name:
            "📂 Categoria",

          value:
            `${category?.emoji || "🎯"} ${category?.name || mission.category}`,

          inline:
            true
        },

        {
          name:
            "🧩 Tipo",

          value:
            "📋 Missão publicada pela Staff",

          inline:
            true
        }
      )
      .setFooter({
        text:
          "Ao pegar, a missão fica imediatamente Ativa."
      })
      .setTimestamp();

  const row =
    new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `mission:board:claim:${mission.id}`
          )
          .setLabel(
            "Pegar missão"
          )
          .setEmoji(
            "📌"
          )
          .setStyle(
            ButtonStyle.Success
          ),

        new ButtonBuilder()
          .setCustomId(
            `mission:board:back:${mission.category}`
          )
          .setLabel(
            "Voltar"
          )
          .setEmoji(
            "↩️"
          )
          .setStyle(
            ButtonStyle.Secondary
          )
      );

  return {
    embeds: [
      embed
    ],

    components: [
      row
    ]
  };
}

function claimBoardMission({
  guildId,
  userId,
  templateId
}) {
  return missionBoardCooldown
    .claimWithDailyCooldown({
      guildId,
      userId,
      templateId,

      claimFn: () =>
        missionManualBoard
          .claimMission({
            guildId,
            userId,
            templateId
          })
    });
}

async function handleMissionBoardButton(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "mission:board:"
    )
  ) {
    return false;
  }

  if (
    customId.startsWith(
      "mission:board:category:"
    )
  ) {
    const categoryId =
      customId.split(":")[3];

    const payload =
      buildMissionBoardCategory(
        interaction.guildId,
        categoryId
      );

    if (!payload) {
      await interaction.reply({
        content:
          "❌ Categoria inválida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await interaction.reply({
      ...payload,

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    customId.startsWith(
      "mission:board:view:"
    )
  ) {
    const templateId =
      customId.slice(
        "mission:board:view:".length
      );

    const payload =
      buildMissionBoardPreview(
        interaction.guildId,
        templateId
      );

    if (!payload) {
      await interaction.update({
        content:
          "❌ Essa missão não existe mais.",

        embeds:
          [],

        components:
          []
      });

      return true;
    }

    await interaction.update(
      payload
    );

    return true;
  }

  if (
    customId.startsWith(
      "mission:board:back:"
    )
  ) {
    const categoryId =
      customId.slice(
        "mission:board:back:".length
      );

    const payload =
      buildMissionBoardCategory(
        interaction.guildId,
        categoryId
      );

    if (!payload) {
      await interaction.update({
        content:
          "❌ Categoria inválida.",

        embeds:
          [],

        components:
          []
      });

      return true;
    }

    await interaction.update(
      payload
    );

    return true;
  }

  if (
    customId.startsWith(
      "mission:board:claim:"
    )
  ) {
    if (!interaction.guildId) {
      await interaction.reply({
        content:
          "❌ Use o quadro dentro do servidor.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const templateId =
      customId.slice(
        "mission:board:claim:".length
      );

    let result;

    try {
      result =
        claimBoardMission({
          guildId:
            interaction.guildId,

          userId:
            interaction.user.id,

          templateId
        });
    } catch (error) {
      console.error(
        "❌ Erro ao retirar missão do quadro:",
        error
      );

      await interaction.reply({
        content:
          "❌ Ocorreu um erro ao retirar essa missão do quadro.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      !result.ok &&
      result.reason ===
      "daily_cooldown"
    ) {
      const resetAt =
        Number(
          result.resetAt ||
          missionBoardCooldown.getNextResetAt()
        );

      const resetUnix =
        Math.floor(
          resetAt / 1000
        );

      await interaction.reply({
        content: [
          "⏳ **COOLDOWN DE MISSÕES**",
          "",
          "Você já retirou **1 missão do quadro hoje**.",
          "",
          "📌 O limite é de **1 missão por dia por conta do Discord**.",
          "🎭 Trocar de personagem não libera outra missão.",
          "",
          `🕛 **Libera novamente:** <t:${resetUnix}:R>`,
          `📅 **Reset:** <t:${resetUnix}:F>`
        ].join("\n"),

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      !result.ok &&
      result.reason ===
      "already_active"
    ) {
      const missionId =
        result.mission?.id ||
        result.missionId ||
        "?";

      await interaction.reply({
        content:
          `⚠️ Você já possui essa missão ativa como **#${missionId}**.`,

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (!result.ok) {
      await interaction.reply({
        content:
          result.reason === "not_found"
            ? "❌ Essa missão foi removida do quadro."
            : "❌ Não foi possível pegar essa missão.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await interaction.update({
      content: [
        "📌 **MISSÃO RETIRADA DO QUADRO**",
        "",
        `Você pegou **#${result.mission.id} — ${result.mission.title}**.`,
        "🎯 Ela já está **Ativa**.",
        "",
        "Quando terminar, avise a Staff. Somente a Staff pode concluir a missão."
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          result.mission
        )
      ],

      components:
        []
    });

    return true;
  }

  return false;
}

/* ==========================================================
                  CONTRATOS ENTRE JOGADORES
========================================================== */

function contractStatusLabel(status) {
  const labels = {
    pending_staff: "🕵️ Aguardando Staff",
    approved_sent: "📨 Aprovado • aguardando jogador",
    accepted: "✅ Aceito pelo jogador",
    rejected_staff: "❌ Reprovado pela Staff",
    target_declined: "🚫 Recusado pelo jogador",
    delivery_failed: "⚠️ Falha ao entregar",
    completed: "🏁 Concluído",
    cancelled: "❌ Cancelado"
  };

  return labels[status] || status || "Desconhecido";
}

function contractDueText(contract) {
  if (!contract?.due_at) {
    return "Sem prazo";
  }

  const unix =
    Math.floor(
      Number(contract.due_at) /
      1000
    );

  return `<t:${unix}:F>\n-# ⏳ <t:${unix}:R>`;
}

function buildContractReviewEmbed(contract) {
  const color =
    contract.status === "rejected_staff" ||
    contract.status === "target_declined" ||
    contract.status === "cancelled"
      ? 0xED4245
      : contract.status === "accepted" ||
        contract.status === "completed"
        ? 0x57F287
        : contract.status === "delivery_failed"
          ? 0xF59E0B
          : 0x5865F2;

  const embed =
    new EmbedBuilder()
      .setColor(color)
      .setTitle(
        `🤝 CONTRATO #${contract.id} — ${contract.title}`
      )
      .setDescription(
        [
          contract.description,
          "",
          "━━━━━━━━━━━━━━━━━━━━"
        ].join("\n")
      )
      .addFields(
        {
          name: "👤 Contratante • Staff",
          value: `<@${contract.requester_id}>`,
          inline: true
        },
        {
          name: "🎭 Identidade para o alvo",
          value:
            Number(contract.anonymous) === 1
              ? "🔒 Anônima"
              : "👁️ Visível",
          inline: true
        },
        {
          name: "🎯 Jogador que receberá",
          value: `<@${contract.target_user_id}>`,
          inline: true
        },
        {
          name: "📌 Status",
          value: contractStatusLabel(contract.status),
          inline: true
        },
        {
          name: "💰 Pagamento RP",
          value: contract.payment_text || "Não informado",
          inline: true
        },
        {
          name: "⏰ Prazo",
          value: contractDueText(contract),
          inline: true
        },
        {
          name: "📅 Pedido em",
          value: `<t:${Math.floor(Number(contract.created_at) / 1000)}:F>`,
          inline: true
        }
      )
      .setFooter({
        text: "GAKURAN RP IMPACT BR • Contratos entre jogadores"
      });

  if (contract.rejection_reason) {
    embed.addFields({
      name: "📝 Motivo da reprovação",
      value: shortText(
        contract.rejection_reason,
        1000
      ),
      inline: false
    });
  }

  if (contract.reviewed_by) {
    embed.addFields({
      name: "🛡️ Analisado por",
      value: `<@${contract.reviewed_by}>`,
      inline: true
    });
  }

  return embed;
}

function contractReviewRow(contract) {
  return new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(
          `mission:contract:approve:${contract.id}`
        )
        .setLabel("Aprovar")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId(
          `mission:contract:reject:${contract.id}`
        )
        .setLabel("Reprovar")
        .setEmoji("❌")
        .setStyle(ButtonStyle.Danger)
    );
}

async function notifyContractRequester(
  client,
  contract,
  content
) {
  if (!contract?.requester_id) {
    return;
  }

  const requester =
    await client.users
      .fetch(contract.requester_id)
      .catch(() => null);

  if (!requester) {
    return;
  }

  await requester.send({
    content
  }).catch(() => null);
}

async function updateStoredContractMessage(
  client,
  contract
) {
  if (
    !contract?.review_channel_id ||
    !contract?.review_message_id
  ) {
    return;
  }

  const channel =
    await client.channels
      .fetch(contract.review_channel_id)
      .catch(() => null);

  if (!channel?.isTextBased()) {
    return;
  }

  const message =
    await channel.messages
      .fetch(contract.review_message_id)
      .catch(() => null);

  if (!message) {
    return;
  }

  await message.edit({
    content:
      contract.status === "rejected_staff"
        ? "❌ **CONTRATO REPROVADO PELA STAFF**"
        : contract.status === "delivery_failed"
          ? "⚠️ **CONTRATO APROVADO, MAS NÃO FOI POSSÍVEL ENTREGAR AO JOGADOR**"
          : "✅ **CONTRATO APROVADO PELA STAFF**",
    embeds: [
      buildContractReviewEmbed(contract)
    ],
    components: []
  }).catch(() => null);
}

async function handlePlayerContractButton(
  interaction
) {
  const customId =
    interaction.customId || "";

  if (!customId.startsWith("mission:contract:")) {
    return false;
  }

  if (
    interaction.channelId !==
    playerContractReviewChannelId(interaction.guildId)
  ) {
    await interaction.reply({
      content:
        "❌ Esse painel só pode ser usado no canal de análise de contratos.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  if (!canManageMissions(interaction.member)) {
    await interaction.reply({
      content:
        "❌ Apenas a Staff pode analisar contratos.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  const parts = customId.split(":");
  const action = parts[2];
  const contractId = Number(parts[3]);

  if (
    !contractId ||
    !["approve", "reject"].includes(action)
  ) {
    await interaction.reply({
      content: "❌ Contrato inválido.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  const contract =
    missionContracts.getContract(
      interaction.guildId,
      contractId
    );

  if (!contract) {
    await interaction.reply({
      content: "❌ Esse contrato não existe.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  if (contract.status !== "pending_staff") {
    await interaction.update({
      content:
        `ℹ️ Esse contrato já foi analisado. Status: **${contractStatusLabel(contract.status)}**`,
      embeds: [
        buildContractReviewEmbed(contract)
      ],
      components: []
    });

    return true;
  }

  if (action === "reject") {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `mission:contract:reject-modal:${contract.id}`
        )
        .setTitle(
          `Reprovar contrato #${contract.id}`
        );

    const reason =
      new TextInputBuilder()
        .setCustomId("reason")
        .setLabel("Motivo da reprovação")
        .setPlaceholder(
          "Ex.: contrato incompatível com o RP atual..."
        )
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMinLength(3)
        .setMaxLength(1000);

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(reason)
    );

    await interaction.showModal(modal);
    return true;
  }

  if (
    contract.due_at &&
    Number(contract.due_at) <= Date.now()
  ) {
    await interaction.reply({
      content:
        "⚠️ O prazo informado pelo jogador já venceu. Reprove o contrato e peça para ele enviar novamente com outro prazo.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  let mission;

  try {
    mission =
      missionDecisions.createPendingMission(
        {
          guildId: interaction.guildId,
          userId: contract.target_user_id,
          title: contract.title,
          description: [
            contract.description,
            "",
            "### 💰 PAGAMENTO RP",
            contract.payment_text || "Não informado",
            "",
            "-# O pagamento é um acordo de RP entre os jogadores e não adiciona pontos automaticamente."
          ].join("\n"),
          rewardType: "none",
          rewardAmount: 0,
          assignedBy: contract.requester_id,
          dueAt: contract.due_at || null
        },
        {
          difficulty: "medium",
          source: `player_contract:${contract.id}`
        }
      );
  } catch (error) {
    console.error(
      "❌ Erro ao criar missão de contrato:",
      error
    );

    await interaction.reply({
      content:
        "❌ Não consegui transformar esse contrato em missão.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  const approved =
    missionContracts.approveByStaff(
      interaction.guildId,
      contract.id,
      interaction.user.id,
      mission.id
    );

  if (!approved.ok) {
    missionDecisions.cancelPendingMission(
      interaction.guildId,
      mission.id,
      interaction.user.id
    );

    await interaction.reply({
      content:
        "❌ Esse contrato já foi analisado por outra pessoa da Staff.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  const target =
    await interaction.client.users
      .fetch(contract.target_user_id)
      .catch(() => null);

  const dmSent =
    target
      ? await sendPendingMissionDm(
          target,
          mission
        )
      : false;

  if (!dmSent) {
    missionDecisions.cancelPendingMission(
      interaction.guildId,
      mission.id,
      interaction.user.id
    );

    missionContracts.markDeliveryFailed(
      interaction.guildId,
      contract.id
    );

    const failed =
      missionContracts.getContract(
        interaction.guildId,
        contract.id
      );

    await interaction.update({
      content:
        "⚠️ **CONTRATO APROVADO, MAS A DM DO JOGADOR ESTÁ FECHADA**",
      embeds: [
        buildContractReviewEmbed(failed)
      ],
      components: []
    });

    await notifyContractRequester(
      interaction.client,
      failed,
      [
        "⚠️ **SEU CONTRATO FOI APROVADO, MAS NÃO CONSEGUI ENTREGÁ-LO**",
        "",
        `O contrato **#${failed.id} — ${failed.title}** foi aprovado pela Staff, porém a DM do jogador está fechada ou indisponível.`,
        "",
        "Peça para o jogador liberar as mensagens privadas e envie o contrato novamente."
      ].join("\n")
    );

    return true;
  }

  const fresh =
    missionContracts.getContract(
      interaction.guildId,
      contract.id
    );

  await interaction.update({
    content:
      "✅ **CONTRATO APROVADO E ENVIADO AO JOGADOR**",
    embeds: [
      buildContractReviewEmbed(fresh)
    ],
    components: []
  });

  await notifyContractRequester(
    interaction.client,
    fresh,
    [
      "✅ **SEU CONTRATO FOI APROVADO PELA STAFF**",
      "",
      `O contrato **#${fresh.id} — ${fresh.title}** foi enviado para <@${fresh.target_user_id}>.`,
      Number(fresh.anonymous) === 1
        ? "🎭 Sua identidade foi ocultada para o jogador."
        : "👁️ Sua identidade foi mostrada para o jogador.",
      "",
      "Agora o jogador pode aceitar ou recusar."
    ].join("\n")
  );

  return true;
}

async function handlePlayerContractModal(
  interaction
) {
  const customId =
    interaction.customId || "";

  if (!customId.startsWith("mission:contract:reject-modal:")) {
    return false;
  }

  if (!canManageMissions(interaction.member)) {
    await interaction.reply({
      content:
        "❌ Apenas a Staff pode reprovar contratos.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  const contractId =
    Number(
      customId.split(":")[3]
    );

  const reason =
    interaction.fields
      .getTextInputValue("reason")
      .trim();

  const result =
    missionContracts.rejectByStaff(
      interaction.guildId,
      contractId,
      interaction.user.id,
      reason
    );

  if (!result.ok) {
    await interaction.reply({
      content:
        "❌ Esse contrato não está mais aguardando análise.",
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  await updateStoredContractMessage(
    interaction.client,
    result.contract
  );

  await notifyContractRequester(
    interaction.client,
    result.contract,
    [
      "❌ **SEU CONTRATO FOI REPROVADO PELA STAFF**",
      "",
      `**Contrato #${result.contract.id}:** ${result.contract.title}`,
      "",
      "### 📝 Motivo",
      reason
    ].join("\n")
  );

  await interaction.reply({
    content:
      `❌ Contrato **#${result.contract.id} — ${result.contract.title}** reprovado.`,
    flags: MessageFlags.Ephemeral
  });

  return true;
}

/* ==========================================================
                 SISTEMA DE ANÁLISE
========================================================== */

function reviewActionRow(
  guildId,
  missionId,
  userId
) {
  return new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(
          `mission:review:approve:${guildId}:${missionId}:${userId}`
        )
        .setLabel(
          "Aprovar"
        )
        .setEmoji(
          "✅"
        )
        .setStyle(
          ButtonStyle.Success
        ),

      new ButtonBuilder()
        .setCustomId(
          `mission:review:reject:${guildId}:${missionId}:${userId}`
        )
        .setLabel(
          "Reprovar"
        )
        .setEmoji(
          "❌"
        )
        .setStyle(
          ButtonStyle.Danger
        )
    );
}

function buildReviewEmbed(request) {
  const mission =
    missionDb.getMission(
      request.guild_id,
      request.mission_id
    );

  const requestedUnix =
    Math.floor(
      Number(
        request.requested_at ||
        Date.now()
      ) / 1000
    );

  if (!mission) {
    return new EmbedBuilder()
      .setColor(
        0xED4245
      )
      .setTitle(
        `❌ Pedido #${request.id}`
      )
      .setDescription(
        "A missão relacionada a este pedido não foi encontrada."
      );
  }

  return new EmbedBuilder()
    .setColor(
      0x5865F2
    )
    .setTitle(
      `🕵️ ANÁLISE • MISSÃO #${mission.id}`
    )
    .setDescription(
      [
        `### ${mission.title}`,
        "",
        `> ${shortText(
          mission.description,
          700
        )}`,
        "",
        "━━━━━━━━━━━━━━━━━━━━",
        "",
        `👤 **Jogador:** <@${mission.user_id}>`,
        `⚔️ **Dificuldade:** ${DIFFICULTY_LABELS[mission.difficulty] || mission.difficulty || "Não definida"}`,
        `🎁 **Recompensa:** ${rewardText(mission)}`,
        `⏰ **Prazo:** ${deadlineText(mission)}`,
        `📨 **Solicitado:** <t:${requestedUnix}:F> • <t:${requestedUnix}:R>`,
        "",
        "### 📝 COMPROVAÇÃO / RELATO",

        request.submission_text
          ? request.submission_text
          : "-# O jogador não enviou texto adicional."
      ]
        .join("\n")
        .slice(
          0,
          4000
        )
    )
    .setFooter({
      text:
        `Pedido #${request.id} • Aprovar entrega a recompensa`
    });
}

function buildReviewPanelPayload(
  guildId
) {
  const requests =
    missionReview.listPendingRequests(
      guildId,
      5
    );

  if (!requests.length) {
    return {
      content:
        "✅ **Não existem pedidos de conclusão aguardando análise.**",

      embeds:
        [],

      components:
        []
    };
  }

  return {
    content: [
      `🕵️ **PEDIDOS DE CONCLUSÃO — ${requests.length} exibido(s)**`,
      "",
      "Aprovar conclui a missão e entrega os pontos.",
      "Reprovar abre um campo para informar o motivo."
    ].join("\n"),

    embeds:
      requests.map(
        buildReviewEmbed
      ),

    components:
      requests.map(
        request =>
          reviewActionRow(
            request.guild_id,
            request.mission_id,
            request.user_id
          )
      )
  };
}

async function sendReviewNotificationToStaff(
  client,
  mission,
  request
) {
  const unix =
    Math.floor(
      Number(
        request.requested_at ||
        Date.now()
      ) / 1000
    );

  if (
    missionContracts.isContractMission(
      mission
    )
  ) {
    const contract =
      getContractForMission(
        mission
      );

    const channel =
      await client.channels
        .fetch(
          playerContractReviewChannelId(mission.guild_id)
        )
        .catch(() => null);

    if (
      channel?.isTextBased()
    ) {
      await channel.send({
        content: [
          "🕵️ **CONTRATO ENVIADO PARA ANÁLISE DE CONCLUSÃO**",
          "",
          `👤 **Jogador:** <@${mission.user_id}>`,
          contract
            ? `🤝 **Contratante:** <@${contract.requester_id}>`
            : null,
          `🎯 **Missão:** #${mission.id} — ${mission.title}`,
          `📨 **Enviado:** <t:${unix}:R>`,
          "",
          "Use `/missoes analises` para aprovar ou reprovar a conclusão."
        ].filter(Boolean).join("\n")
      }).catch(() => null);
    }

    return;
  }

  if (!mission?.assigned_by) {
    return;
  }

  const staff =
    await client.users
      .fetch(
        mission.assigned_by
      )
      .catch(
        () =>
          null
      );

  if (
    !staff ||
    staff.bot
  ) {
    return;
  }

  await staff.send({
    content: [
      "🕵️ **PEDIDO DE CONCLUSÃO RECEBIDO**",
      "",
      `<@${mission.user_id}> pediu análise da missão **#${mission.id} — ${mission.title}**.`,
      `📨 Enviado <t:${unix}:R>.`,
      "",
      "Use `/missoes analises` no servidor para aprovar ou reprovar."
    ].join("\n")
  })
    .catch(
      () =>
        null
    );
}

async function reviewReply(
  interaction,
  payload
) {
  if (
    interaction.deferred ||
    interaction.replied
  ) {
    return interaction.editReply(
      payload
    );
  }

  return interaction.reply({
    ...payload,

    flags:
      payload.flags ??
      MessageFlags.Ephemeral
  });
}

async function deliverMissionReward(
  interaction,
  mission
) {
  return missionRewards.grantMissionReward(
    interaction,
    mission
  );
}

async function approveReview(
  interaction,
  guildId,
  missionId,
  expectedUserId
) {
  if (
    !canManageMissions(
      interaction.member
    )
  ) {
    await reviewReply(
      interaction,
      {
        content:
          "❌ Você não tem permissão para aprovar missões."
      }
    );

    return true;
  }

  const current =
    missionDb.getMission(
      guildId,
      missionId
    );

  if (
    !current ||
    String(
      current.user_id
    ) !==
    String(
      expectedUserId
    )
  ) {
    await reviewReply(
      interaction,
      {
        content:
          "❌ Essa missão não existe mais ou o pedido é inválido."
      }
    );

    return true;
  }

  const result =
    missionReview.approveRequest(
      guildId,
      missionId,
      interaction.user.id
    );

  if (!result.ok) {
    await reviewReply(
      interaction,
      {
        content:
          "❌ Esse pedido não está mais aguardando análise."
      }
    );

    return true;
  }

  const reward =
    await deliverMissionReward(
      interaction,
      result.mission
    );

  if (!reward.ok) {
    missionReview.rollbackApproval(
      guildId,
      missionId
    );

    await reviewReply(
      interaction,
      {
        content: [
          "❌ **A recompensa falhou.**",
          "",
          "A aprovação foi desfeita e a missão voltou para **🕵️ Em análise**.",
          "Nenhum ponto foi perdido."
        ].join("\n")
      }
    );

    return true;
  }

  const completedContract =
    getContractForMission(
      result.mission
    );

  if (completedContract) {
    missionContracts.markCompletedByMission(
      guildId,
      missionId
    );

    await notifyContractRequester(
      interaction.client,
      completedContract,
      [
        "🏁 **CONTRATO CONCLUÍDO**",
        "",
        `<@${result.mission.user_id}> teve a conclusão do contrato **#${completedContract.id} — ${completedContract.title}** aprovada pela Staff.`,
        "",
        `💰 **Pagamento RP combinado:** ${completedContract.payment_text || "Não informado"}`,
        "",
        "-# O pagamento é combinado em RP entre vocês; o bot não transfere dinheiro automaticamente."
      ].join("\n")
    );
  }

  const user =
    await interaction.client.users
      .fetch(
        result.mission.user_id
      )
      .catch(
        () =>
          null
      );

  if (user) {
    await user.send({
      content: [
        "✅ **MISSÃO APROVADA**",
        "",
        `Sua conclusão da missão **#${result.mission.id} — ${result.mission.title}** foi aprovada.`,

        reward.rewarded
          ? `🎁 ${rewardText(result.mission)} entregue.`
          : "🎁 Esta missão não possuía recompensa."
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          result.mission
        )
      ]
    })
      .catch(
        () =>
          null
      );
  }

  if (
    interaction.isButton()
  ) {
    const payload =
      buildReviewPanelPayload(
        guildId
      );

    await interaction.update(
      payload
    );
  } else {
    await reviewReply(
      interaction,
      {
        content: [
          `✅ Missão **#${result.mission.id} — ${result.mission.title}** aprovada.`,

          reward.rewarded
            ? `🎁 ${rewardText(result.mission)} entregue.`
            : "🎁 Sem recompensa."
        ].join("\n"),

        embeds: [
          buildMissionEmbed(
            result.mission
          )
        ]
      }
    );
  }

  return true;
}

async function handleMissionReviewButton(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "mission:review:"
    )
  ) {
    return false;
  }

  const parts =
    customId.split(":");

  const action =
    parts[2];

  const guildId =
    parts[3];

  const missionId =
    Number(
      parts[4]
    );

  const userId =
    parts[5];

  if (
    !guildId ||
    !missionId ||
    !userId ||
    ![
      "approve",
      "reject"
    ].includes(
      action
    )
  ) {
    await interaction.reply({
      content:
        "❌ Botão de análise inválido.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    !canManageMissions(
      interaction.member
    )
  ) {
    await interaction.reply({
      content:
        "❌ Você não tem permissão para analisar missões.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "approve"
  ) {
    return approveReview(
      interaction,
      guildId,
      missionId,
      userId
    );
  }

  const request =
    missionReview.getPendingRequest(
      guildId,
      missionId
    );

  if (!request) {
    await interaction.reply({
      content:
        "❌ Esse pedido não está mais aguardando análise.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const modal =
    new ModalBuilder()
      .setCustomId(
        `mission:review:reject-modal:${guildId}:${missionId}:${userId}`
      )
      .setTitle(
        `Reprovar missão #${missionId}`
      );

  const reason =
    new TextInputBuilder()
      .setCustomId(
        "reason"
      )
      .setLabel(
        "Por que a conclusão foi reprovada?"
      )
      .setPlaceholder(
        "Ex.: A cena ainda não cumpriu o segundo objetivo..."
      )
      .setStyle(
        TextInputStyle.Paragraph
      )
      .setRequired(
        true
      )
      .setMinLength(
        3
      )
      .setMaxLength(
        1000
      );

  modal.addComponents(
    new ActionRowBuilder()
      .addComponents(
        reason
      )
  );

  await interaction.showModal(
    modal
  );

  return true;
}

async function handleMissionReviewModal(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "mission:review:reject-modal:"
    )
  ) {
    return false;
  }

  const parts =
    customId.split(":");

  const guildId =
    parts[3];

  const missionId =
    Number(
      parts[4]
    );

  const userId =
    parts[5];

  if (
    !guildId ||
    !missionId ||
    !userId
  ) {
    await interaction.reply({
      content:
        "❌ Pedido de análise inválido.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    !canManageMissions(
      interaction.member
    )
  ) {
    await interaction.reply({
      content:
        "❌ Você não tem permissão para reprovar missões.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const reason =
    interaction.fields
      .getTextInputValue(
        "reason"
      )
      .trim();

  const result =
    missionReview.rejectRequest(
      guildId,
      missionId,
      interaction.user.id,
      reason
    );

  if (
    !result.ok ||
    String(
      result.mission?.user_id
    ) !==
    String(
      userId
    )
  ) {
    await interaction.reply({
      content:
        "❌ Esse pedido não está mais aguardando análise.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const user =
    await interaction.client.users
      .fetch(
        userId
      )
      .catch(
        () =>
          null
      );

  if (user) {
    await user.send({
      content: [
        "❌ **CONCLUSÃO REPROVADA**",
        "",
        `A missão **#${result.mission.id} — ${result.mission.title}** voltou para **🎯 Ativa**.`,
        "",
        "### 📝 Motivo da Staff",
        reason,
        "",
        "Faça o que falta e avise a Staff novamente."
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          result.mission
        )
      ]
    })
      .catch(
        () =>
          null
      );
  }

  await interaction.reply({
    content: [
      `❌ Missão **#${result.mission.id} — ${result.mission.title}** reprovada.`,
      "🎯 Ela voltou para **Ativa**.",
      "",
      `📝 **Motivo:** ${reason}`
    ].join("\n"),

    flags:
      MessageFlags.Ephemeral
  });

  return true;
}

/* ==========================================================
                    SLASH COMMANDS
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "missoes"
    )
    .setDescription(
      "Sistema de missões do servidor."
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "passar"
          )
          .setDescription(
            "Passa uma missão para um jogador."
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "usuario"
                )
                .setDescription(
                  "Jogador que receberá a missão."
                )
                .setRequired(
                  true
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "titulo"
                )
                .setDescription(
                  "Título da missão."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  100
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "descricao"
                )
                .setDescription(
                  "O que o jogador precisa fazer."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  1500
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "recompensa"
                )
                .setDescription(
                  "Recompensa ao concluir."
                )
                .setRequired(
                  false
                )
                .addChoices(
                  {
                    name:
                      "Sem recompensa",
                    value:
                      "none"
                  },
                  {
                    name:
                      "Pontos Escolares",
                    value:
                      "escolar"
                  },
                  {
                    name:
                      "Delinquência",
                    value:
                      "criminal"
                  },
                  {
                    name:
                      "Popularidade",
                    value:
                      "popularidade"
                  }
                )
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Quantidade da recompensa."
                )
                .setRequired(
                  false
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  100
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "prazo"
                )
                .setDescription(
                  "Ex.: 3d, 12h ou 10/09/2026 20:00"
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  16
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
            "Mostra as missões de um jogador."
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "usuario"
                )
                .setDescription(
                  "Jogador. Vazio = você."
                )
                .setRequired(
                  false
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "status"
                )
                .setDescription(
                  "Tipo de missão."
                )
                .setRequired(
                  false
                )
                .addChoices(
                  {
                    name:
                      "Aguardando resposta",
                    value:
                      "pending"
                  },
                  {
                    name:
                      "Ativas",
                    value:
                      "active"
                  },
                  {
                    name:
                      "Em análise",
                    value:
                      "review"
                  },
                  {
                    name:
                      "Expiradas",
                    value:
                      "expired"
                  },
                  {
                    name:
                      "Concluídas",
                    value:
                      "completed"
                  },
                  {
                    name:
                      "Recusadas",
                    value:
                      "declined"
                  },
                  {
                    name:
                      "Canceladas",
                    value:
                      "cancelled"
                  },
                  {
                    name:
                      "Todas",
                    value:
                      "all"
                  }
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "adicionar-quadro"
          )
          .setDescription(
            "Staff: adiciona uma missão ao quadro público."
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "titulo"
                )
                .setDescription(
                  "Título da missão."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  100
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "descricao"
                )
                .setDescription(
                  "O que o jogador precisa fazer."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  3000
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "categoria"
                )
                .setDescription(
                  "Setor do quadro."
                )
                .setRequired(
                  true
                )
                .addChoices(
                  {
                    name:
                      "🎓 Estudante",
                    value:
                      "estudante"
                  },
                  {
                    name:
                      "💀 Crime",
                    value:
                      "crime"
                  },
                  {
                    name:
                      "🔥 Popularidade",
                    value:
                      "popularidade"
                  },
                  {
                    name:
                      "🕶️ Independente",
                    value:
                      "independente"
                  }
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "dificuldade"
                )
                .setDescription(
                  "Dificuldade da missão."
                )
                .setRequired(
                  true
                )
                .addChoices(
                  {
                    name:
                      "🟢 Fácil",
                    value:
                      "easy"
                  },
                  {
                    name:
                      "🟡 Média",
                    value:
                      "medium"
                  },
                  {
                    name:
                      "🔴 Difícil",
                    value:
                      "hard"
                  }
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "recompensa"
                )
                .setDescription(
                  "Recompensa ao concluir."
                )
                .setRequired(
                  false
                )
                .addChoices(
                  {
                    name:
                      "Sem recompensa",
                    value:
                      "none"
                  },
                  {
                    name:
                      "Pontos Escolares",
                    value:
                      "escolar"
                  },
                  {
                    name:
                      "Delinquência",
                    value:
                      "criminal"
                  },
                  {
                    name:
                      "Popularidade",
                    value:
                      "popularidade"
                  }
                )
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Quantidade da recompensa."
                )
                .setRequired(
                  false
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  100
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "prazo"
                )
                .setDescription(
                  "Ex.: 3d, 12h ou 10/09/2026 20:00."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  20
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "editar-quadro"
          )
          .setDescription(
            "Staff: edita uma missão já publicada no quadro."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "id"
                )
                .setDescription(
                  "ID da missão no quadro. Ex.: 12."
                )
                .setRequired(
                  true
                )
                .setMinValue(
                  1
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "titulo"
                )
                .setDescription(
                  "Novo título."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  100
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "descricao"
                )
                .setDescription(
                  "Nova descrição."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  3000
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "categoria"
                )
                .setDescription(
                  "Nova categoria."
                )
                .setRequired(
                  false
                )
                .addChoices(
                  {
                    name:
                      "🎓 Estudante",
                    value:
                      "estudante"
                  },
                  {
                    name:
                      "💀 Crime",
                    value:
                      "crime"
                  },
                  {
                    name:
                      "🔥 Popularidade",
                    value:
                      "popularidade"
                  },
                  {
                    name:
                      "🕶️ Independente",
                    value:
                      "independente"
                  }
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "dificuldade"
                )
                .setDescription(
                  "Nova dificuldade."
                )
                .setRequired(
                  false
                )
                .addChoices(
                  {
                    name:
                      "🟢 Fácil",
                    value:
                      "easy"
                  },
                  {
                    name:
                      "🟡 Média",
                    value:
                      "medium"
                  },
                  {
                    name:
                      "🔴 Difícil",
                    value:
                      "hard"
                  }
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "recompensa"
                )
                .setDescription(
                  "Nova recompensa."
                )
                .setRequired(
                  false
                )
                .addChoices(
                  {
                    name:
                      "Sem recompensa",
                    value:
                      "none"
                  },
                  {
                    name:
                      "Pontos Escolares",
                    value:
                      "escolar"
                  },
                  {
                    name:
                      "Delinquência",
                    value:
                      "criminal"
                  },
                  {
                    name:
                      "Popularidade",
                    value:
                      "popularidade"
                  }
                )
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "quantidade"
                )
                .setDescription(
                  "Nova quantidade da recompensa."
                )
                .setRequired(
                  false
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  100
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "prazo"
                )
                .setDescription(
                  "Novo prazo. Use 'sem' para remover."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  20
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "remover-quadro"
          )
          .setDescription(
            "Staff: remove uma missão do quadro público."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "id"
                )
                .setDescription(
                  "ID da missão no quadro."
                )
                .setRequired(
                  true
                )
                .setMinValue(
                  1
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "limpar-quadro"
          )
          .setDescription(
            "Staff: remove todas as missões publicadas no quadro."
          )
          .addBooleanOption(
            option =>
              option
                .setName(
                  "confirmar"
                )
                .setDescription(
                  "Confirme que deseja remover todas as missões do quadro."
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
            "quadro"
          )
          .setDescription(
            "Abre o quadro de missões do servidor."
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "contrato"
          )
          .setDescription(
            "Propõe uma missão para outro jogador, sujeita à aprovação da Staff."
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "usuario"
                )
                .setDescription(
                  "Jogador que receberá o contrato."
                )
                .setRequired(
                  true
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "titulo"
                )
                .setDescription(
                  "Título do contrato."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  100
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "descricao"
                )
                .setDescription(
                  "O que o jogador precisa fazer."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  1500
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "pagamento"
                )
                .setDescription(
                  "Pagamento combinado em RP: dinheiro, item, favor etc."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  500
                )
          )
          .addBooleanOption(
            option =>
              option
                .setName(
                  "anonimo"
                )
                .setDescription(
                  "Esconde sua identidade do jogador que receberá o contrato."
                )
                .setRequired(
                  false
                )
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "prazo"
                )
                .setDescription(
                  "Ex.: 3d, 12h ou 10/09/2026 20:00"
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  16
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "analises"
          )
          .setDescription(
            "Mostra pedidos de conclusão aguardando a Staff."
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "todas"
          )
          .setDescription(
            "Mostra todas as missões ativas."
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "inventario"
          )
          .setDescription(
            "Mostra roupas e itens conquistados em missões."
          )
          .addUserOption(
            option =>
              option
                .setName(
                  "usuario"
                )
                .setDescription(
                  "Jogador. Vazio = você."
                )
                .setRequired(
                  false
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "concluir"
          )
          .setDescription(
            "Conclui uma missão ativa e entrega a recompensa. Somente Staff."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "id"
                )
                .setDescription(
                  "ID da missão."
                )
                .setRequired(
                  true
                )
                .setMinValue(
                  1
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "cancelar"
          )
          .setDescription(
            "Cancela uma missão ativa ou pendente."
          )
          .addIntegerOption(
            option =>
              option
                .setName(
                  "id"
                )
                .setDescription(
                  "ID da missão."
                )
                .setRequired(
                  true
                )
                .setMinValue(
                  1
                )
          )
    );

/* ==========================================================
                          EXECUTE
========================================================== */

async function execute(
  interaction
) {
  const sub =
    interaction.options
      .getSubcommand();

  if (
    interaction.guildId
  ) {
    expireMissionsSafely(
      interaction.guildId
    );
  }

  /* =================== ADICIONAR AO QUADRO ================= */

  if (
    sub ===
    "adicionar-quadro"
  ) {
    if (
      !interaction.guildId
    ) {
      return interaction.reply({
        content:
          "❌ Use esse comando dentro do servidor.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode adicionar missões ao quadro.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const title =
      interaction.options
        .getString(
          "titulo",
          true
        )
        .trim();

    const description =
      interaction.options
        .getString(
          "descricao",
          true
        )
        .trim();

    const category =
      interaction.options
        .getString(
          "categoria",
          true
        );

    const difficulty =
      interaction.options
        .getString(
          "dificuldade",
          true
        );

    const rewardType =
      interaction.options
        .getString(
          "recompensa"
        ) ||
      "none";

    const rewardAmount =
      interaction.options
        .getInteger(
          "quantidade"
        ) ||
      0;

    const deadlineInput =
      interaction.options
        .getString(
          "prazo"
        );

    if (
      rewardType !==
        "none" &&
      rewardAmount <=
        0
    ) {
      return interaction.reply({
        content:
          "❌ Você escolheu uma recompensa. Informe também a `quantidade`.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    let deadlineMs =
      null;

    if (
      deadlineInput
    ) {
      const dueAt =
        parseDeadline(
          deadlineInput
        );

      if (
        dueAt ===
        false
      ) {
        return interaction.reply({
          content:
            "❌ Prazo inválido. Use `3d`, `12h`, `30m` ou `DD/MM/AAAA HH:MM`.",

          flags:
            MessageFlags.Ephemeral
        });
      }

      if (
        dueAt <=
        Date.now()
      ) {
        return interaction.reply({
          content:
            "❌ O prazo precisa estar no futuro.",

          flags:
            MessageFlags.Ephemeral
        });
      }

      deadlineMs =
        Math.max(
          60 * 1000,
          dueAt - Date.now()
        );
    }

    let mission;

    try {
      mission =
        missionManualBoard
          .createMissionTemplate({
            guildId:
              interaction.guildId,

            category,
            title,
            description,
            difficulty,
            rewardType,
            rewardAmount,
            deadlineMs,

            createdBy:
              interaction.user.id
          });
    } catch (error) {
      console.error(
        "❌ Erro ao adicionar missão ao quadro:",
        error
      );

      return interaction.reply({
        content:
          `❌ Não consegui adicionar a missão ao quadro.\n\n\`${String(error?.message || error).slice(0, 1000)}\``,

        flags:
          MessageFlags.Ephemeral
      });
    }

    const categoryInfo =
      getBoardCategory(
        mission.category
      );

    return interaction.reply({
      content: [
        "✅ **MISSÃO ADICIONADA AO QUADRO**",
        "",
        `🆔 **ID:** ${boardTemplateIdText(mission)}`,
        `🎯 **Título:** ${mission.title}`,
        `📂 **Categoria:** ${categoryInfo?.emoji || "🎯"} ${categoryInfo?.name || mission.category}`,
        `⚔️ **Dificuldade:** ${boardDifficultyText(mission)}`,
        `🎁 **Recompensa:** ${rewardText(mission)}`,
        `⏰ **Prazo:** ${boardDeadlineText(mission)}`,
        "",
        "📋 Ela já aparece em `/missoes quadro`."
      ].join("\n"),

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* ===================== EDITAR QUADRO ==================== */

  if (
    sub ===
    "editar-quadro"
  ) {
    if (
      !interaction.guildId
    ) {
      return interaction.reply({
        content:
          "❌ Use esse comando dentro do servidor.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode editar o quadro.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const id =
      interaction.options
        .getInteger(
          "id",
          true
        );

    const title =
      interaction.options
        .getString(
          "titulo"
        );

    const description =
      interaction.options
        .getString(
          "descricao"
        );

    const category =
      interaction.options
        .getString(
          "categoria"
        );

    const difficulty =
      interaction.options
        .getString(
          "dificuldade"
        );

    const rewardType =
      interaction.options
        .getString(
          "recompensa"
        );

    const rewardAmount =
      interaction.options
        .getInteger(
          "quantidade"
        );

    const deadlineInput =
      interaction.options
        .getString(
          "prazo"
        );

    const hasAnyChange =
      title !== null ||
      description !== null ||
      category !== null ||
      difficulty !== null ||
      rewardType !== null ||
      rewardAmount !== null ||
      deadlineInput !== null;

    if (
      !hasAnyChange
    ) {
      return interaction.reply({
        content:
          "❌ Informe pelo menos um campo para alterar.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    let deadlineMs =
      undefined;

    if (
      deadlineInput !==
      null
    ) {
      const cleanDeadline =
        String(
          deadlineInput
        )
          .trim()
          .toLowerCase();

      if (
        [
          "sem",
          "nenhum",
          "nenhuma",
          "none",
          "0"
        ].includes(
          cleanDeadline
        )
      ) {
        deadlineMs =
          null;
      } else {
        const dueAt =
          parseDeadline(
            deadlineInput
          );

        if (
          dueAt ===
          false
        ) {
          return interaction.reply({
            content:
              "❌ Prazo inválido. Use `3d`, `12h`, `30m`, `DD/MM/AAAA HH:MM` ou `sem`.",

            flags:
              MessageFlags.Ephemeral
          });
        }

        if (
          dueAt <=
          Date.now()
        ) {
          return interaction.reply({
            content:
              "❌ O prazo precisa estar no futuro.",

            flags:
              MessageFlags.Ephemeral
          });
        }

        deadlineMs =
          Math.max(
            60 * 1000,
            dueAt - Date.now()
          );
      }
    }

    const result =
      missionManualBoard
        .updateMissionTemplate({
          guildId:
            interaction.guildId,

          templateId:
            `mb-${id}`,

          category,
          title,
          description,
          difficulty,
          rewardType,
          rewardAmount,
          deadlineMs,

          updatedBy:
            interaction.user.id
        });

    if (
      !result.ok
    ) {
      const messages = {
        not_found:
          "❌ Essa missão não existe no quadro ou já foi removida.",

        invalid_category:
          "❌ Categoria inválida.",

        invalid_text:
          "❌ Título ou descrição inválidos.",

        invalid_reward:
          "❌ A recompensa selecionada precisa ter uma quantidade maior que zero."
      };

      return interaction.reply({
        content:
          messages[
            result.reason
          ] ||
          "❌ Não consegui editar essa missão.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const mission =
      result.mission;

    const categoryInfo =
      getBoardCategory(
        mission.category
      );

    return interaction.reply({
      content: [
        "✅ **MISSÃO DO QUADRO ATUALIZADA**",
        "",
        `🆔 **ID:** ${boardTemplateIdText(mission)}`,
        `🎯 **Título:** ${mission.title}`,
        `📂 **Categoria:** ${categoryInfo?.emoji || "🎯"} ${categoryInfo?.name || mission.category}`,
        `⚔️ **Dificuldade:** ${boardDifficultyText(mission)}`,
        `🎁 **Recompensa:** ${rewardText(mission)}`,
        `⏰ **Prazo:** ${boardDeadlineText(mission)}`
      ].join("\n"),

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* ==================== REMOVER DO QUADRO ================= */

  if (
    sub ===
    "remover-quadro"
  ) {
    if (
      !interaction.guildId
    ) {
      return interaction.reply({
        content:
          "❌ Use esse comando dentro do servidor.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode remover missões do quadro.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const id =
      interaction.options
        .getInteger(
          "id",
          true
        );

    const result =
      missionManualBoard
        .removeMissionTemplate({
          guildId:
            interaction.guildId,

          templateId:
            `mb-${id}`,

          removedBy:
            interaction.user.id
        });

    if (
      !result.ok
    ) {
      return interaction.reply({
        content:
          "❌ Essa missão não existe no quadro ou já foi removida.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      content: [
        "🗑️ **MISSÃO REMOVIDA DO QUADRO**",
        "",
        `🆔 **ID:** #${id}`,
        `🎯 **Título:** ${result.mission?.title || "Missão"}`,
        "",
        "Jogadores não poderão mais retirar novas cópias dessa missão.",
        "-# Quem já havia pegado continua com a missão ativa normalmente."
      ].join("\n"),

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* ===================== LIMPAR QUADRO ==================== */

  if (
    sub ===
    "limpar-quadro"
  ) {
    if (
      !interaction.guildId
    ) {
      return interaction.reply({
        content:
          "❌ Use esse comando dentro do servidor.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode limpar o quadro de missões.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const confirmed =
      interaction.options
        .getBoolean(
          "confirmar",
          true
        );

    if (
      !confirmed
    ) {
      return interaction.reply({
        content:
          "✅ Operação cancelada. Nenhuma missão foi removida.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const result =
      missionManualBoard
        .clearMissionBoard({
          guildId:
            interaction.guildId,

          removedBy:
            interaction.user.id
        });

    if (
      !result.removed
    ) {
      return interaction.reply({
        content:
          "📭 O `/missoes quadro` já está vazio.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      content: [
        "🧹 **QUADRO DE MISSÕES LIMPO**",
        "",
        `🗑️ **${result.removed} missão(ões)** foram removidas do \`/missoes quadro\`.`,
        "",
        "Isso remove apenas as missões disponíveis no quadro.",
        "Quem já pegou uma missão continua com ela normalmente."
      ].join(
        "\n"
      ),

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* ========================= QUADRO ======================= */

  if (
    sub ===
    "quadro"
  ) {
    if (
      !interaction.guildId
    ) {
      return interaction.reply({
        content:
          "❌ Use esse comando dentro do servidor.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply(
      buildMissionBoardHome()
    );
  }

  /* ====================== INVENTÁRIO ===================== */

  if (
    sub ===
    "inventario"
  ) {
    if (!interaction.guildId) {
      return interaction.reply({
        content: "❌ Use esse comando dentro do servidor.",
        flags: MessageFlags.Ephemeral
      });
    }

    const target =
      interaction.options.getUser("usuario") ||
      interaction.user;

    const rows = missionRewards.listInventory(
      interaction.guildId,
      target.id,
      30
    );

    const roupas = rows.filter(item => item.item_type === "roupa");
    const itens = rows.filter(item => item.item_type !== "roupa");

    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setAuthor({
        name: `Inventário de Missões • ${target.username}`,
        iconURL: target.displayAvatarURL()
      })
      .setTitle("🎒 Recompensas Colecionáveis")
      .setDescription(
        rows.length
          ? missionRewards.inventoryText(interaction.guildId, target.id)
          : "Nenhuma roupa ou item de missão foi conquistado ainda."
      )
      .addFields(
        { name: "👕 Roupas", value: `**${roupas.length}** tipo(s)`, inline: true },
        { name: "🎁 Itens", value: `**${itens.length}** tipo(s)`, inline: true },
        { name: "🏆 Missões concluídas", value: `**${missionDb.getCompletedCount(interaction.guildId, target.id)}**`, inline: true }
      )
      .setFooter({ text: "Itens e roupas são conquistas do sistema de RP." })
      .setTimestamp();

    return interaction.reply({
      embeds: [embed],
      flags: target.id === interaction.user.id ? MessageFlags.Ephemeral : undefined
    });
  }

  /* ======================== CONTRATO ====================== */

  if (
    sub ===
    "contrato"
  ) {
    if (!interaction.guildId) {
      return interaction.reply({
        content:
          "❌ Use esse comando dentro do servidor.",
        flags: MessageFlags.Ephemeral
      });
    }

    const target =
      interaction.options
        .getUser(
          "usuario",
          true
        );

    const title =
      interaction.options
        .getString(
          "titulo",
          true
        )
        .trim();

    const description =
      interaction.options
        .getString(
          "descricao",
          true
        )
        .trim();

    const payment =
      interaction.options
        .getString(
          "pagamento"
        );

    const anonymous =
      interaction.options
        .getBoolean(
          "anonimo"
        ) ?? false;

    const deadlineInput =
      interaction.options
        .getString(
          "prazo"
        );

    let requesterPoints;

    try {
      requesterPoints =
        pointsDb.getUser(
          interaction.guildId,
          interaction.user.id
        );
    } catch (error) {
      console.error(
        "❌ Erro ao consultar pontos para contrato:",
        error
      );

      return interaction.reply({
        content:
          "❌ Não consegui consultar seus pontos agora. Tente novamente em alguns instantes.",
        flags: MessageFlags.Ephemeral
      });
    }

    const schoolPoints =
      Number(
        requesterPoints?.points
      ) || 0;

    const delinquentPoints =
      Number(
        requesterPoints?.delinquent_points
      ) || 0;

    if (
      schoolPoints < PLAYER_CONTRACT_MIN_POINTS &&
      delinquentPoints < PLAYER_CONTRACT_MIN_POINTS
    ) {
      return interaction.reply({
        content: [
          "🔒 **CONTRATOS BLOQUEADOS**",
          "",
          "Para mandar uma missão para outro jogador, você precisa ter **mais de 50** em pelo menos uma reputação:",
          "",
          `🎓 **Pontos Escolares:** ${schoolPoints}`,
          `💀 **Delinquência:** ${delinquentPoints}`,
          "",
          "✅ Requisito: **51+ Pontos Escolares OU 51+ Delinquência**."
        ].join("\n"),
        flags: MessageFlags.Ephemeral
      });
    }

    if (target.bot) {
      return interaction.reply({
        content:
          "❌ Você não pode enviar contrato para um bot.",
        flags: MessageFlags.Ephemeral
      });
    }

    if (
      target.id ===
      interaction.user.id
    ) {
      return interaction.reply({
        content:
          "❌ Você não pode criar um contrato para si mesmo.",
        flags: MessageFlags.Ephemeral
      });
    }

    const dueAt =
      parseDeadline(
        deadlineInput
      );

    if (dueAt === false) {
      return interaction.reply({
        content:
          "❌ Prazo inválido. Use `30m`, `12h`, `3d`, `1sem` ou `DD/MM/AAAA HH:MM`.",
        flags: MessageFlags.Ephemeral
      });
    }

    if (
      dueAt &&
      dueAt <= Date.now()
    ) {
      return interaction.reply({
        content:
          "❌ O prazo precisa estar no futuro.",
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    const reviewChannel =
      await interaction.client.channels
        .fetch(
          playerContractReviewChannelId(interaction.guildId)
        )
        .catch(() => null);

    if (
      !reviewChannel ||
      !reviewChannel.isTextBased() ||
      reviewChannel.guild?.id !== interaction.guildId
    ) {
      return interaction.editReply({
        content:
          `❌ Não encontrei o canal de aprovação <#${playerContractReviewChannelId(interaction.guildId)}> neste servidor.`
      });
    }

    let contract;

    try {
      contract =
        missionContracts.createContract({
          guildId: interaction.guildId,
          requesterId: interaction.user.id,
          targetUserId: target.id,
          title,
          description,
          paymentText: payment,
          anonymous,
          dueAt
        });
    } catch (error) {
      console.error(
        "❌ Erro ao criar contrato:",
        error
      );

      return interaction.editReply({
        content:
          "❌ Não consegui registrar seu contrato."
      });
    }

    let reviewMessage;

    try {
      reviewMessage =
        await reviewChannel.send({
          content: [
            "🚨 **NOVA PROPOSTA DE CONTRATO**",
            "",
            "A Staff precisa aprovar antes que essa missão seja enviada ao jogador."
          ].join("\n"),
          embeds: [
            buildContractReviewEmbed(
              contract
            )
          ],
          components: [
            contractReviewRow(
              contract
            )
          ]
        });
    } catch (error) {
      console.error(
        "❌ Erro ao enviar contrato para o canal da Staff:",
        error
      );

      return interaction.editReply({
        content:
          "❌ O contrato foi registrado, mas não consegui publicar no canal da Staff. Avise a administração."
      });
    }

    missionContracts.attachReviewMessage(
      interaction.guildId,
      contract.id,
      reviewChannel.id,
      reviewMessage.id
    );

    return interaction.editReply({
      content: [
        "🤝 **CONTRATO ENVIADO PARA A STAFF**",
        "",
        `📜 **Contrato #${contract.id}:** ${contract.title}`,
        `🎯 **Jogador:** ${target}`,
        `💰 **Pagamento RP:** ${payment || "Não informado"}`,
        `🎭 **Identidade:** ${anonymous ? "Anônima para o alvo" : "Visível para o alvo"}`,
        `⏰ **Prazo:** ${contractDueText(contract)}`,
        "",
        `🕵️ A proposta foi enviada para <#${playerContractReviewChannelId(interaction.guildId)}>.`,
        "O jogador **ainda não recebeu a missão**.",
        "",
        "✅ Se a Staff aprovar, o contrato será enviado por DM para ele aceitar ou recusar.",
        "❌ Se a Staff reprovar, você receberá o motivo por DM.",
        "",
        "-# O pagamento é apenas um acordo de RP. O bot não transfere dinheiro, itens ou pontos automaticamente."
      ].join("\n")
    });
  }

  /* ========================= PASSAR ======================= */

  if (
    sub ===
    "passar"
  ) {
    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Você não tem permissão para passar missões.",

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

    const title =
      interaction.options
        .getString(
          "titulo",
          true
        )
        .trim();

    const description =
      interaction.options
        .getString(
          "descricao",
          true
        )
        .trim();

    const rewardType =
      interaction.options
        .getString(
          "recompensa"
        ) ||
      "none";

    const rewardAmount =
      interaction.options
        .getInteger(
          "quantidade"
        ) ||
      0;

    const deadlineInput =
      interaction.options
        .getString(
          "prazo"
        );

    if (
      target.bot
    ) {
      return interaction.reply({
        content:
          "❌ Não é possível passar missão para um bot.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      rewardType !== "none" &&
      rewardAmount <= 0
    ) {
      return interaction.reply({
        content:
          "❌ Você escolheu uma recompensa. Informe também a `quantidade`.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const dueAt =
      parseDeadline(
        deadlineInput
      );

    if (
      dueAt === false
    ) {
      return interaction.reply({
        content:
          "❌ Prazo inválido. Use `3d`, `12h`, `30m` ou `DD/MM/AAAA HH:MM`.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      dueAt &&
      dueAt <=
      Date.now()
    ) {
      return interaction.reply({
        content:
          "❌ O prazo precisa estar no futuro.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply();

    const mission =
      missionDecisions
        .createPendingMission({
          guildId:
            interaction.guildId,

          userId:
            target.id,

          title,

          description,

          rewardType,

          rewardAmount,

          assignedBy:
            interaction.user.id,

          dueAt
        });

    const dmSent =
      await sendPendingMissionDm(
        target,
        mission
      );

    if (!dmSent) {
      missionDecisions
        .cancelPendingMission(
          interaction.guildId,
          mission.id,
          interaction.user.id
        );

      const cancelled =
        missionDb.getMission(
          interaction.guildId,
          mission.id
        );

      return interaction.editReply({
        content:
          `⚠️ Não consegui enviar a missão para ${target}. A DM pode estar fechada.`,

        embeds: [
          buildMissionEmbed(
            cancelled
          )
        ]
      });
    }

    const refusalCount =
      missionDecisions
        .getWeeklyRefusalCount(
          interaction.guildId,
          target.id
        );

    const remaining =
      Math.max(
        0,
        3 - refusalCount
      );

    return interaction.editReply({
      content: [
        `📩 ${target} recebeu a missão **#${mission.id} — ${mission.title}** no privado.`,
        "",
        "⏳ **Status:** aguardando o jogador aceitar ou recusar.",
        `❌ **Recusas disponíveis nesta semana:** ${remaining}/3`,
        "",
        "A missão só ficará **Ativa** depois que for aceita."
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          mission
        )
      ]
    });
  }

  /* ======================= ANÁLISES ======================= */

  if (
    sub ===
    "analises"
  ) {
    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Você não tem permissão para analisar missões.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      ...buildReviewPanelPayload(
        interaction.guildId
      ),

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* =========================== VER ======================== */

  if (
    sub ===
    "ver"
  ) {
    const target =
      interaction.options
        .getUser(
          "usuario"
        ) ||
      interaction.user;

    const status =
      interaction.options
        .getString(
          "status"
        ) ||
      "active";

    let missions;

    if (
      status ===
      "review"
    ) {
      const requests =
        missionReview
          .listUserRequests(
            interaction.guildId,
            target.id,
            50
          )
          .filter(
            request =>
              request.status ===
              "pending"
          );

      missions =
        requests
          .map(
            request =>
              missionDb.getMission(
                interaction.guildId,
                request.mission_id
              )
          )
          .filter(
            mission =>
              mission &&
              mission.status ===
              "review"
          )
          .slice(
            0,
            20
          );
    } else {
      missions =
        missionDb
          .listUserMissions(
            interaction.guildId,
            target.id,
            status,
            20
          );
    }

    if (!missions.length) {
      return interaction.reply({
        content:
          target.id ===
          interaction.user.id
            ? "🎯 Você não possui missões nessa categoria."
            : `🎯 ${target} não possui missões nessa categoria.`,

        flags:
          MessageFlags.Ephemeral
      });
    }

    const text =
      missions
        .map(
          missionLine
        )
        .join(
          "\n\n"
        )
        .slice(
          0,
          4000
        );

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(
            COLOR
          )
          .setTitle(
            `🎯・MISSÕES — ${target.username}`
          )
          .setThumbnail(
            target.displayAvatarURL({
              size:
                256
            })
          )
          .setDescription(
            text
          )
          .setFooter({
            text:
              `${missions.length} missão(ões) • GAKURAN RP`
          })
          .setTimestamp()
      ]
    });
  }

  /* ========================== TODAS ======================= */

  if (
    sub ===
    "todas"
  ) {
    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Você não tem permissão para acessar o painel de missões.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const missions =
      missionDb
        .listAllActiveMissions(
          interaction.guildId,
          30
        );

    if (!missions.length) {
      return interaction.reply({
        content:
          "✅ Não existem missões ativas.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const text =
      missions
        .map(
          mission => [
            `### 🎯 #${mission.id} — ${mission.title}`,
            `👤 <@${mission.user_id}>`,
            `📜 ${missionOrigin(mission)}`,
            `🎁 ${rewardText(mission)}`,
            `⏰ ${deadlineText(mission)}`
          ].join("\n")
        )
        .join("\n\n")
        .slice(
          0,
          4000
        );

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(
            COLOR
          )
          .setTitle(
            "🎯・MISSÕES ATIVAS DO SERVIDOR"
          )
          .setDescription(
            text
          )
          .setFooter({
            text:
              `${missions.length} missão(ões) ativa(s)`
          })
          .setTimestamp()
      ],

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* ======================== CONCLUIR ====================== */

  if (
    sub ===
    "concluir"
  ) {
    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode concluir missões.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const missionId =
      interaction.options
        .getInteger(
          "id",
          true
        );

    const mission =
      missionDb.getMission(
        interaction.guildId,
        missionId
      );

    if (!mission) {
      return interaction.reply({
        content:
          "❌ Missão não encontrada.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    /*
    Compatibilidade com pedidos antigos que já estavam
    em análise antes da remoção do /missoes finalizar.
    */
    if (
      mission.status ===
      "review"
    ) {
      await interaction.deferReply({
        flags:
          MessageFlags.Ephemeral
      });

      return approveReview(
        interaction,
        interaction.guildId,
        missionId,
        mission.user_id
      );
    }

    if (
      mission.status !==
      "active"
    ) {
      return interaction.reply({
        content: [
          "❌ Essa missão não pode ser concluída agora.",
          `Status atual: **${statusLabel(mission.status)}**`,
          "",
          "📌 Somente missões **Ativas** podem ser finalizadas pela Staff."
        ].join("\n"),

        flags:
          MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags:
        MessageFlags.Ephemeral
    });

    let completed;

    try {
      completed =
        missionDb.completeMission(
          interaction.guildId,
          missionId,
          interaction.user.id
        );
    } catch (error) {
      console.error(
        "❌ Erro ao concluir missão pela Staff:",
        error
      );

      return interaction.editReply({
        content:
          "❌ Não consegui concluir essa missão."
      });
    }

    if (!completed) {
      const current =
        missionDb.getMission(
          interaction.guildId,
          missionId
        );

      return interaction.editReply({
        content:
          current
            ? `❌ A missão não está mais ativa. Status: **${statusLabel(current.status)}**`
            : "❌ A missão não existe mais."
      });
    }

    const reward =
      await deliverMissionReward(
        interaction,
        completed
      );

    if (!reward.ok) {
      if (
        typeof missionDb.reopenMission ===
        "function"
      ) {
        missionDb.reopenMission(
          interaction.guildId,
          missionId
        );
      }

      return interaction.editReply({
        content: [
          "❌ **A recompensa falhou.**",
          "",
          "A missão foi reaberta como **🎯 Ativa** para evitar perder a recompensa.",
          "Nenhum ponto foi removido."
        ].join("\n")
      });
    }

    const completedContract =
      getContractForMission(
        completed
      );

    if (completedContract) {
      missionContracts.markCompletedByMission(
        interaction.guildId,
        missionId
      );

      await notifyContractRequester(
        interaction.client,
        completedContract,
        [
          "🏁 **CONTRATO CONCLUÍDO**",
          "",
          `<@${completed.user_id}> teve o contrato **#${completedContract.id} — ${completedContract.title}** concluído pela Staff.`,
          "",
          `💰 **Pagamento RP combinado:** ${completedContract.payment_text || "Não informado"}`,
          "",
          "-# O pagamento é combinado em RP entre vocês; o bot não transfere dinheiro automaticamente."
        ].join("\n")
      );
    }

    const user =
      await interaction.client.users
        .fetch(
          completed.user_id
        )
        .catch(
          () =>
            null
        );

    if (user) {
      await user.send({
        content: [
          "✅ **MISSÃO CONCLUÍDA PELA STAFF**",
          "",
          `A Staff marcou sua missão **#${completed.id} — ${completed.title}** como concluída.`,
          "",
          reward.rewarded
            ? `🎁 ${rewardText(completed)} entregue.`
            : "🎁 Esta missão não possuía recompensa."
        ].join("\n"),

        embeds: [
          buildMissionEmbed(
            completed
          )
        ]
      })
        .catch(
          () =>
            null
        );
    }

    return interaction.editReply({
      content: [
        "✅ **MISSÃO CONCLUÍDA**",
        "",
        `🎯 **#${completed.id} — ${completed.title}**`,
        `👤 Jogador: <@${completed.user_id}>`,
        reward.rewarded
          ? `🎁 ${rewardText(completed)} entregue.`
          : "🎁 Sem recompensa.",
        "",
        `👮 Finalizada por: ${interaction.user}`
      ].join("\n"),

      embeds: [
        buildMissionEmbed(
          completed
        )
      ]
    });
  }

  /* ======================== CANCELAR ====================== */

  if (
    sub ===
    "cancelar"
  ) {
    if (
      !canManageMissions(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Você não tem permissão para cancelar missões.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const missionId =
      interaction.options
        .getInteger(
          "id",
          true
        );

    const current =
      missionDb.getMission(
        interaction.guildId,
        missionId
      );

    if (!current) {
      return interaction.reply({
        content:
          "❌ Missão não encontrada.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      current.status ===
      "review"
    ) {
      return interaction.reply({
        content: [
          "🕵️ Essa missão está **Em análise**.",
          "",
          "Primeiro reprove o pedido em `/missoes analises`; depois, se necessário, cancele a missão."
        ].join("\n"),

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      ![
        "active",
        "pending"
      ].includes(
        current.status
      )
    ) {
      return interaction.reply({
        content:
          `❌ Essa missão não pode ser cancelada. Status: **${statusLabel(
            current.status
          )}**`,

        flags:
          MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply();

    const cancelled =
      missionDb.cancelMission(
        interaction.guildId,
        missionId,
        interaction.user.id
      );

    if (!cancelled) {
      return interaction.editReply({
        content:
          "❌ Não foi possível cancelar a missão."
      });
    }

    if (
      missionContracts.isContractMission(
        cancelled
      )
    ) {
      missionContracts.markCancelledByMission(
        interaction.guildId,
        cancelled.id
      );
    }

    const user =
      await interaction.client.users
        .fetch(
          cancelled.user_id
        )
        .catch(
          () =>
            null
        );

    if (user) {
      await user.send({
        content:
          "❌ **Uma missão sua foi cancelada pela Staff.**",

        embeds: [
          buildMissionEmbed(
            cancelled
          )
        ]
      })
        .catch(
          () =>
            null
        );
    }

    return interaction.editReply({
      content:
        `❌ Missão **#${cancelled.id} — ${cancelled.title}** cancelada.`,

      embeds: [
        buildMissionEmbed(
          cancelled
        )
      ]
    });
  }
}

/* ==========================================================
                       BUTTONS / MODALS
========================================================== */

async function handleButton(
  interaction
) {
  if (
    interaction.guildId
  ) {
    expireMissionsSafely(
      interaction.guildId
    );
  }

  /*
  Os botões do quadro são tratados PRIMEIRO.
  Isso evita que handlers antigos de contrato/revisão
  interfiram no botão "Pegar missão".
  */
  if (
    String(
      interaction.customId ||
      ""
    ).startsWith(
      "mission:board:"
    )
  ) {
    const boardHandled =
      await handleMissionBoardButton(
        interaction
      );

    return (
      boardHandled !==
      false
    );
  }

  const contractHandled =
    await handlePlayerContractButton(
      interaction
    );

  if (
    contractHandled !==
    false
  ) {
    return true;
  }

  const reviewHandled =
    await handleMissionReviewButton(
      interaction
    );

  if (
    reviewHandled !==
    false
  ) {
    return true;
  }

  const decisionHandled =
    await handleMissionDecisionButton(
      interaction
    );

  if (
    decisionHandled !==
    false
  ) {
    return true;
  }

  return false;
}

async function handleModal(
  interaction
) {
  const contractHandled =
    await handlePlayerContractModal(
      interaction
    );

  if (
    contractHandled !==
    false
  ) {
    return true;
  }

  const reviewHandled =
    await handleMissionReviewModal(
      interaction
    );

  if (
    reviewHandled !==
    false
  ) {
    return true;
  }

  return false;
}

module.exports = {
  data,
  execute,
  handleButton,
  handleModal
};