require("dotenv").config({ quiet: true });

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("../utils/database-path");
const pointsDb = require("../database");
const { giveawayVipAdvantage } = require("../utils/vip-service");

/* ==========================================================
                       CONFIGURAÇÃO
========================================================== */

const SAKURA_COLOR = 0xFCD1D7;
const { getChannelId } = require("../utils/guild-customization");

const GIVEAWAY_CHANNEL_ID = null;

function giveawayChannelId(guildId) {
  return getChannelId(guildId, "giveaways", GIVEAWAY_CHANNEL_ID);
}

// Intervalo usado para recuperar/finalizar sorteios depois de reinícios.
const CHECK_INTERVAL_MS = 30 * 1000;

/* ==========================================================
                           BANCO
========================================================== */

const DB_PATH = resolveDatabasePath();

const DB_DIR = path.dirname(DB_PATH);

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_PATH);

db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS giveaways (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,

    created_by TEXT NOT NULL,

    prize TEXT NOT NULL,
    description TEXT NOT NULL,

    image_url TEXT,

    required_role_id TEXT,
    min_points INTEGER NOT NULL DEFAULT 0,
    vip_advantage_enabled INTEGER NOT NULL DEFAULT 1,

    winner_count INTEGER NOT NULL DEFAULT 1,

    status TEXT NOT NULL DEFAULT 'ATIVO',

    created_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    ended_at INTEGER,

    winner_ids TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_giveaways_active
  ON giveaways (
    status,
    ends_at
  );

  CREATE INDEX IF NOT EXISTS idx_giveaways_guild
  ON giveaways (
    guild_id,
    status,
    created_at
  );

  CREATE TABLE IF NOT EXISTS giveaway_entries (
    guild_id TEXT NOT NULL,
    giveaway_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    weight INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY (
      guild_id,
      giveaway_id,
      user_id
    ),

    FOREIGN KEY (
      giveaway_id
    )
    REFERENCES giveaways(id)
    ON DELETE CASCADE
  );
`);

// V5 white-label: isola explicitamente as inscrições por servidor.
{
  const entryColumns = db.prepare(`PRAGMA table_info(giveaway_entries)`).all();
  if (!entryColumns.some(column => column.name === "guild_id")) {
    db.exec(`ALTER TABLE giveaway_entries ADD COLUMN guild_id TEXT`);
  }
  db.exec(`
    UPDATE giveaway_entries
    SET guild_id = (
      SELECT guild_id FROM giveaways
      WHERE giveaways.id = giveaway_entries.giveaway_id
    )
    WHERE guild_id IS NULL OR guild_id = ''
  `);
  if (!entryColumns.some(column => column.name === "weight")) {
    db.exec(`ALTER TABLE giveaway_entries ADD COLUMN weight INTEGER NOT NULL DEFAULT 1`);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_giveaway_entries_guild ON giveaway_entries(guild_id, giveaway_id, user_id)`);
}
{
  const giveawayColumns = db.prepare(`PRAGMA table_info(giveaways)`).all();
  if (!giveawayColumns.some(column => column.name === "required_role_id")) db.exec(`ALTER TABLE giveaways ADD COLUMN required_role_id TEXT`);
  if (!giveawayColumns.some(column => column.name === "min_points")) db.exec(`ALTER TABLE giveaways ADD COLUMN min_points INTEGER NOT NULL DEFAULT 0`);
  if (!giveawayColumns.some(column => column.name === "vip_advantage_enabled")) db.exec(`ALTER TABLE giveaways ADD COLUMN vip_advantage_enabled INTEGER NOT NULL DEFAULT 1`);
}

/* ==========================================================
                          HELPERS
========================================================== */

function now() {
  return Date.now();
}

function giveawayCode(id) {
  return `SRT-${String(id).padStart(4, "0")}`;
}

function discordTime(ms, style = "f") {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

function isStaff(member) {
  if (!member) {
    return false;
  }

  return (
    member.permissions?.has(
      PermissionFlagsBits.Administrator
    ) ||
    member.permissions?.has(
      PermissionFlagsBits.ManageGuild
    )
  );
}

function parseDuration(input) {
  const value =
    String(input || "")
      .trim()
      .toLowerCase();

  const match =
    value.match(
      /^(\d+)\s*(m|min|h|d|dia|dias|hora|horas)$/
    );

  if (!match) {
    return null;
  }

  const amount =
    Number(match[1]);

  const unit =
    match[2];

  if (
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return null;
  }

  let ms = 0;

  if (
    unit === "m" ||
    unit === "min"
  ) {
    ms =
      amount *
      60 *
      1000;
  }

  if (
    unit === "h" ||
    unit === "hora" ||
    unit === "horas"
  ) {
    ms =
      amount *
      60 *
      60 *
      1000;
  }

  if (
    unit === "d" ||
    unit === "dia" ||
    unit === "dias"
  ) {
    ms =
      amount *
      24 *
      60 *
      60 *
      1000;
  }

  // Máximo de 30 dias por sorteio.
  if (
    ms <= 0 ||
    ms > 30 * 24 * 60 * 60 * 1000
  ) {
    return null;
  }

  return ms;
}

async function getGiveawayChannel(guild) {
  const channelId = giveawayChannelId(guild?.id);
  return (
    guild.channels.cache.get(channelId) ||
    await guild.channels
      .fetch(channelId)
      .catch(() => null)
  );
}

function getGiveaway(guildId, id) {
  return (
    db.prepare(`
      SELECT *

      FROM giveaways

      WHERE guild_id = ?
        AND id = ?

      LIMIT 1
    `).get(
      String(guildId),
      Number(id)
    ) ||
    null
  );
}

function getGiveawayById(id) {
  return (
    db.prepare(`
      SELECT *

      FROM giveaways

      WHERE id = ?

      LIMIT 1
    `).get(
      Number(id)
    ) ||
    null
  );
}

function getEntryCount(guildId, giveawayId) {
  return (
    db.prepare(`
      SELECT COUNT(*) AS total

      FROM giveaway_entries

      WHERE guild_id = ? AND giveaway_id = ?
    `).get(
      guildId,
      Number(giveawayId)
    )?.total ||
    0
  );
}

function getEntries(guildId, giveawayId) {
  return db.prepare(`
    SELECT user_id, COALESCE(weight, 1) AS weight

    FROM giveaway_entries

    WHERE guild_id = ? AND giveaway_id = ?

    ORDER BY joined_at ASC
  `).all(
    guildId,
    Number(giveawayId)
  );
}

function randomWinners(userIds, count) {
  const pool =
    [...new Set(userIds)];

  const winners = [];

  const max =
    Math.min(
      Number(count),
      pool.length
    );

  while (
    winners.length < max &&
    pool.length > 0
  ) {
    const index =
      crypto.randomInt(
        0,
        pool.length
      );

    winners.push(
      pool.splice(index, 1)[0]
    );
  }

  return winners;
}

function weightedRandomWinners(entries, count) {
  const candidates = (entries || []).map(row => ({ userId:String(row.user_id || row.userId || ''), weight:Math.max(1, Number(row.weight) || 1) })).filter(row => row.userId);
  const winners = [];
  const max = Math.min(Math.max(0, Number(count) || 0), candidates.length);
  while (winners.length < max && candidates.length) {
    const total = candidates.reduce((sum,row)=>sum+row.weight,0);
    let roll = crypto.randomInt(0, Math.max(1,total));
    let picked = 0;
    for (let i=0;i<candidates.length;i++) {
      roll -= candidates[i].weight;
      if (roll < 0) { picked=i; break; }
    }
    winners.push(candidates[picked].userId);
    candidates.splice(picked,1);
  }
  return winners;
}

function participantVipAdvantage(guildId, userId, giveaway) {
  if (!giveaway || Number(giveaway.vip_advantage_enabled) !== 1) return { enabled:false, entries:1, bypassRequirements:false };
  try { return giveawayVipAdvantage(guildId,userId); } catch { return { enabled:false, entries:1, bypassRequirements:false }; }
}

function buildGiveawayButtons(giveaway) {
  const ended =
    giveaway.status !== "ATIVO";

  return new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(
          `sorteio_participar_${giveaway.id}`
        )
        .setLabel(
          ended
            ? "Sorteio encerrado"
            : "Participar"
        )
        .setEmoji(
          ended
            ? "🏁"
            : "🎉"
        )
        .setStyle(
          ended
            ? ButtonStyle.Secondary
            : ButtonStyle.Primary
        )
        .setDisabled(ended)
    );
}

function buildGiveawayEmbed(giveaway) {
  const participants =
    getEntryCount(
      giveaway.guild_id,
      giveaway.id
    );

  const winners =
    giveaway.winner_ids
      ? String(
          giveaway.winner_ids
        )
          .split(",")
          .filter(Boolean)
      : [];

  const embed =
    new EmbedBuilder()
      .setColor(
        SAKURA_COLOR
      )
      .setTitle(
        `🎉・SORTEIO • ${giveawayCode(giveaway.id)}`
      )
      .setDescription(
        [
          `## 🎁 ${giveaway.prize}`,
          "",
          giveaway.description,
          "",
          "### 🏆 PRÊMIO",
          `**${giveaway.prize}**`,
          "",
          "### 👑 GANHADORES",
          `**${giveaway.winner_count}** ${
            giveaway.winner_count === 1
              ? "pessoa"
              : "pessoas"
          }`,
          "",
          "### ⏰ ENCERRAMENTO",
          giveaway.status === "ATIVO"
            ? `${discordTime(giveaway.ends_at)} • ${discordTime(giveaway.ends_at, "R")}`
            : `Encerrado ${giveaway.ended_at ? discordTime(giveaway.ended_at, "R") : ""}`,
          "",
          "### 📋 REQUISITOS",
          giveaway.required_role_id || Number(giveaway.min_points||0) > 0
            ? `${giveaway.required_role_id ? `• Cargo: <@&${giveaway.required_role_id}>\n` : ""}${Number(giveaway.min_points||0)>0 ? `• Mínimo de **${Number(giveaway.min_points)} pontos**` : ""}`.trim()
            : "Sem requisitos adicionais.",
          Number(giveaway.vip_advantage_enabled) === 1 ? "💎 VIP elegível: **2x ou mais entradas conforme o plano** e dispensa de requisitos secundários, quando configurado." : "",
          "",
          "### 🎟️ PARTICIPANTES",
          `**${participants}** ${
            participants === 1
              ? "participante"
              : "participantes"
          }`
        ].join("\n")
      )
      .setFooter({
        text:
          `GAKURAN RP: IMPACT BR • ${giveawayCode(giveaway.id)}`
      })
      .setTimestamp(
        new Date(
          giveaway.created_at
        )
      );

  if (
    giveaway.image_url
  ) {
    embed.setImage(
      giveaway.image_url
    );
  }

  if (
    giveaway.status === "ENCERRADO"
  ) {
    embed.addFields({
      name:
        "🎊 RESULTADO",
      value:
        winners.length
          ? winners
              .map(
                id =>
                  `<@${id}>`
              )
              .join("\n")
          : "Nenhum participante válido."
    });
  }

  return embed;
}

async function fetchGiveawayMessage(
  client,
  giveaway
) {
  const guild =
    client.guilds.cache.get(
      giveaway.guild_id
    ) ||
    await client.guilds
      .fetch(
        giveaway.guild_id
      )
      .catch(
        () => null
      );

  if (!guild) {
    return null;
  }

  const channel =
    guild.channels.cache.get(
      giveaway.channel_id
    ) ||
    await guild.channels
      .fetch(
        giveaway.channel_id
      )
      .catch(
        () => null
      );

  if (
    !channel ||
    !channel.isTextBased?.()
  ) {
    return null;
  }

  if (
    !giveaway.message_id
  ) {
    return {
      guild,
      channel,
      message: null
    };
  }

  const message =
    await channel.messages
      .fetch(
        giveaway.message_id
      )
      .catch(
        () => null
      );

  return {
    guild,
    channel,
    message
  };
}

async function updateGiveawayMessage(
  client,
  giveaway
) {
  const resolved =
    await fetchGiveawayMessage(
      client,
      giveaway
    );

  if (
    !resolved?.message
  ) {
    return;
  }

  await resolved.message
    .edit({
      embeds: [
        buildGiveawayEmbed(
          giveaway
        )
      ],
      components: [
        buildGiveawayButtons(
          giveaway
        )
      ]
    })
    .catch(
      () => null
    );
}

async function finishGiveaway(
  client,
  giveawayId,
  forcedBy = null
) {
  let giveaway =
    getGiveawayById(
      giveawayId
    );

  if (
    !giveaway ||
    giveaway.status !== "ATIVO"
  ) {
    return giveaway;
  }

  const entryRows =
    getEntries(
      giveaway.guild_id,
      giveaway.id
    );

  const winnerIds =
    weightedRandomWinners(
      entryRows,
      giveaway.winner_count
    );

  const endedAt =
    now();

  db.prepare(`
    UPDATE giveaways

    SET
      status = 'ENCERRADO',
      ended_at = ?,
      winner_ids = ?

    WHERE id = ?
  `).run(
    endedAt,
    winnerIds.join(","),
    giveaway.id
  );

  giveaway =
    getGiveawayById(
      giveaway.id
    );

  const resolved =
    await fetchGiveawayMessage(
      client,
      giveaway
    );

  if (
    resolved?.message
  ) {
    await resolved.message
      .edit({
        embeds: [
          buildGiveawayEmbed(
            giveaway
          )
        ],
        components: [
          buildGiveawayButtons(
            giveaway
          )
        ]
      })
      .catch(
        () => null
      );
  }

  if (
    resolved?.channel
  ) {
    if (
      winnerIds.length
    ) {
      await resolved.channel
        .send({
          content:
            [
              `🎊 **SORTEIO ENCERRADO • ${giveawayCode(giveaway.id)}**`,
              "",
              `🎁 **Prêmio:** ${giveaway.prize}`,
              `🏆 **${
                winnerIds.length === 1
                  ? "Ganhador"
                  : "Ganhadores"
              }:** ${winnerIds
                .map(
                  id =>
                    `<@${id}>`
                )
                .join(", ")}`,
              "",
              forcedBy
                ? `👮 Finalizado manualmente por <@${forcedBy}>.`
                : "🍀 Parabéns aos vencedores!"
            ].join("\n"),

          allowedMentions: {
            users:
              winnerIds
          }
        })
        .catch(
          () => null
        );
    } else {
      await resolved.channel
        .send({
          content:
            `🏁 O sorteio **${giveawayCode(giveaway.id)}** foi encerrado sem participantes.`
        })
        .catch(
          () => null
        );
    }
  }

  return giveaway;
}

/* ==========================================================
                    RECUPERAÇÃO / SCHEDULER
========================================================== */

let schedulerStarted =
  false;

async function checkExpiredGiveaways(
  client
) {
  const expired =
    db.prepare(`
      SELECT id

      FROM giveaways

      WHERE status = 'ATIVO'
        AND ends_at <= ?

      ORDER BY ends_at ASC

      LIMIT 50
    `).all(
      now()
    );

  for (
    const row
    of expired
  ) {
    try {
      await finishGiveaway(
        client,
        row.id
      );
    } catch (
      error
    ) {
      console.error(
        `❌ Erro ao finalizar sorteio #${row.id}:`,
        error
      );
    }
  }
}

function startScheduler(
  client
) {
  if (
    schedulerStarted
  ) {
    return;
  }

  schedulerStarted =
    true;

  checkExpiredGiveaways(
    client
  ).catch(
    error =>
      console.error(
        "❌ Erro ao recuperar sorteios:",
        error
      )
  );

  const timer =
    setInterval(
      () => {
        checkExpiredGiveaways(
          client
        ).catch(
          error =>
            console.error(
              "❌ Erro no scheduler de sorteios:",
              error
            )
        );
      },
      CHECK_INTERVAL_MS
    );

  timer.unref?.();

  console.log(
    "🎉 Sistema de sorteios iniciado."
  );
}

// Seu index corrigido pode chamar command.onReady(client)
// para recuperar os sorteios automaticamente após restart.
async function onReady(
  client
) {
  startScheduler(
    client
  );
}

/* ==========================================================
                          COMANDO
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "sorteio"
    )
    .setDescription(
      "Sistema de sorteios do servidor."
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "criar"
          )
          .setDescription(
            "Cria um novo sorteio."
          )

          .addStringOption(
            option =>
              option
                .setName(
                  "premio"
                )
                .setDescription(
                  "Prêmio do sorteio."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  150
                )
          )

          .addStringOption(
            option =>
              option
                .setName(
                  "descricao"
                )
                .setDescription(
                  "Descrição do sorteio."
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
                  "tempo"
                )
                .setDescription(
                  "Duração: 30m, 2h, 1d, 3d..."
                )
                .setRequired(
                  true
                )
                .setMaxLength(
                  20
                )
          )

          .addIntegerOption(
            option =>
              option
                .setName(
                  "ganhadores"
                )
                .setDescription(
                  "Quantidade de ganhadores."
                )
                .setRequired(
                  true
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  20
                )
          )

          .addAttachmentOption(
            option =>
              option
                .setName(
                  "imagem"
                )
                .setDescription(
                  "Imagem/banner grande que aparecerá no sorteio."
                )
                .setRequired(
                  false
                )
          )

          .addRoleOption(
            option => option
              .setName("cargo_requisito")
              .setDescription("Cargo necessário para participar. VIP pode ignorar se a vantagem estiver permitida.")
              .setRequired(false)
          )

          .addIntegerOption(
            option => option
              .setName("pontos_minimos")
              .setDescription("Pontos mínimos para participar. VIP pode ignorar se permitido.")
              .setRequired(false)
              .setMinValue(0)
              .setMaxValue(1000000)
          )

          .addBooleanOption(
            option => option
              .setName("beneficio_vip")
              .setDescription("Permite vantagem VIP neste sorteio (entradas extras e bypass de requisitos).")
              .setRequired(false)
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "finalizar"
          )
          .setDescription(
            "Finaliza um sorteio antes do horário."
          )

          .addIntegerOption(
            option =>
              option
                .setName(
                  "id"
                )
                .setDescription(
                  "ID numérico do sorteio."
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
            "reroll"
          )
          .setDescription(
            "Sorteia novos ganhadores em um sorteio encerrado."
          )

          .addIntegerOption(
            option =>
              option
                .setName(
                  "id"
                )
                .setDescription(
                  "ID numérico do sorteio."
                )
                .setRequired(
                  true
                )
                .setMinValue(
                  1
                )
          )

          .addIntegerOption(
            option =>
              option
                .setName(
                  "ganhadores"
                )
                .setDescription(
                  "Quantidade para o novo sorteio. Vazio = quantidade original."
                )
                .setRequired(
                  false
                )
                .setMinValue(
                  1
                )
                .setMaxValue(
                  20
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "listar"
          )
          .setDescription(
            "Lista os sorteios ativos."
          )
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

  // Também garante o scheduler caso o index ainda não use onReady.
  startScheduler(
    interaction.client
  );

  const sub =
    interaction.options
      .getSubcommand();

  /* ----------------------------------------------------------
                             CRIAR
  ---------------------------------------------------------- */

  if (
    sub === "criar"
  ) {
    if (
      !isStaff(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode criar sorteios.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const prize =
      interaction.options
        .getString(
          "premio",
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

    const durationText =
      interaction.options
        .getString(
          "tempo",
          true
        );

    const winnerCount =
      interaction.options
        .getInteger(
          "ganhadores",
          true
        );

    const image =
      interaction.options
        .getAttachment(
          "imagem"
        );


    const requiredRole = interaction.options.getRole("cargo_requisito");
    const minPoints = Math.max(0, interaction.options.getInteger("pontos_minimos") || 0);
    const vipAdvantageEnabled = interaction.options.getBoolean("beneficio_vip") !== false;

    const durationMs =
      parseDuration(
        durationText
      );

    if (
      !durationMs
    ) {
      return interaction.reply({
        content:
          "❌ Tempo inválido. Use `30m`, `2h`, `1d`, `3d` etc. O máximo é **30 dias**.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      image &&
      image.contentType &&
      !image.contentType.startsWith(
        "image/"
      )
    ) {
      return interaction.reply({
        content:
          "❌ O arquivo enviado em `imagem` precisa ser uma imagem.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const giveawayChannel =
      await getGiveawayChannel(
        interaction.guild
      );

    if (
      !giveawayChannel ||
      !giveawayChannel.isTextBased?.()
    ) {
      return interaction.reply({
        content:
          `❌ Não encontrei o canal de sorteios <#${giveawayChannelId(interaction.guildId)}>.`,
        flags:
          MessageFlags.Ephemeral
      });
    }

    const createdAt =
      now();

    const endsAt =
      createdAt +
      durationMs;

    const inserted =
      db.prepare(`
        INSERT INTO giveaways (
          guild_id,
          channel_id,
          created_by,
          prize,
          description,
          image_url,
          required_role_id,
          min_points,
          vip_advantage_enabled,
          winner_count,
          status,
          created_at,
          ends_at
        )

        VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ATIVO', ?, ?
        )
      `).run(
        interaction.guildId,
        giveawayChannel.id,
        interaction.user.id,
        prize,
        description,
        image?.url || null,
        requiredRole?.id || null,
        minPoints,
        vipAdvantageEnabled ? 1 : 0,
        winnerCount,
        createdAt,
        endsAt
      );

    const id =
      Number(
        inserted.lastInsertRowid
      );

    let giveaway =
      getGiveaway(
        interaction.guildId,
        id
      );

    try {
      const payload = {
        embeds: [],
        components: [
          buildGiveawayButtons(
            giveaway
          )
        ]
      };

      if (image) {
        const extensionMatch =
          String(image.name || "").match(/\.[a-zA-Z0-9]+$/);

        const extension =
          extensionMatch
            ? extensionMatch[0]
            : ".png";

        const fileName =
          `sorteio-${id}${extension}`;

        payload.files = [
          {
            attachment: image.url,
            name: fileName
          }
        ];

        giveaway.image_url =
          `attachment://${fileName}`;
      }

      payload.embeds = [
        buildGiveawayEmbed(
          giveaway
        )
      ];

      const message =
        await giveawayChannel
          .send(payload);

      const uploadedImage =
        image
          ? message.attachments.first()?.url || null
          : null;

      db.prepare(`
        UPDATE giveaways

        SET
          message_id = ?,
          image_url = COALESCE(?, image_url)

        WHERE id = ?
      `).run(
        message.id,
        uploadedImage,
        id
      );

      giveaway =
        getGiveaway(
          interaction.guildId,
          id
        );

      return interaction.reply({
        content:
          [
            "✅ **SORTEIO CRIADO**",
            "",
            `🆔 **ID:** \`${giveawayCode(id)}\``,
            `🎁 **Prêmio:** ${prize}`,
            `👑 **Ganhadores:** ${winnerCount}`,
            `⏰ **Finaliza:** ${discordTime(endsAt, "R")}`,
            `📋 **Requisitos:** ${requiredRole ? `<@&${requiredRole.id}>` : "nenhum cargo"}${minPoints ? ` • ${minPoints} pontos` : ""}`,
            `💎 **Vantagem VIP:** ${vipAdvantageEnabled ? "ativada" : "desativada"}`,
            `📍 **Canal:** <#${giveawayChannelId(interaction.guildId)}>`
          ].join("\n"),

        flags:
          MessageFlags.Ephemeral
      });

    } catch (
      error
    ) {
      db.prepare(`
        DELETE FROM giveaways
        WHERE id = ?
      `).run(
        id
      );

      console.error(
        "❌ Erro ao criar sorteio:",
        error
      );

      return interaction.reply({
        content:
          `❌ Não consegui publicar o sorteio.\n\`${String(error?.message || error).slice(0, 800)}\``,

        flags:
          MessageFlags.Ephemeral
      });
    }
  }

  /* ----------------------------------------------------------
                           FINALIZAR
  ---------------------------------------------------------- */

  if (
    sub === "finalizar"
  ) {
    if (
      !isStaff(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode finalizar sorteios.",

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

    const giveaway =
      getGiveaway(
        interaction.guildId,
        id
      );

    if (
      !giveaway
    ) {
      return interaction.reply({
        content:
          "❌ Sorteio não encontrado.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      giveaway.status !==
      "ATIVO"
    ) {
      return interaction.reply({
        content:
          "⚠️ Esse sorteio já foi encerrado.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags:
        MessageFlags.Ephemeral
    });

    await finishGiveaway(
      interaction.client,
      giveaway.id,
      interaction.user.id
    );

    return interaction.editReply({
      content:
        `🏁 Sorteio **${giveawayCode(giveaway.id)}** finalizado.`
    });
  }

  /* ----------------------------------------------------------
                            REROLL
  ---------------------------------------------------------- */

  if (
    sub === "reroll"
  ) {
    if (
      !isStaff(
        interaction.member
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode refazer o sorteio.",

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

    const requestedCount =
      interaction.options
        .getInteger(
          "ganhadores"
        );

    const giveaway =
      getGiveaway(
        interaction.guildId,
        id
      );

    if (
      !giveaway
    ) {
      return interaction.reply({
        content:
          "❌ Sorteio não encontrado.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    if (
      giveaway.status !==
      "ENCERRADO"
    ) {
      return interaction.reply({
        content:
          "❌ O `reroll` só pode ser usado em um sorteio encerrado.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const entries =
      getEntries(
        giveaway.guild_id,
        giveaway.id
      );

    if (
      !entries.length
    ) {
      return interaction.reply({
        content:
          "❌ Esse sorteio não possui participantes.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const amount =
      requestedCount ||
      giveaway.winner_count;

    const winnerIds =
      weightedRandomWinners(
        entries,
        amount
      );

    const resolved =
      await fetchGiveawayMessage(
        interaction.client,
        giveaway
      );

    if (
      resolved?.channel
    ) {
      await resolved.channel
        .send({
          content:
            [
              `🔄 **NOVO RESULTADO • ${giveawayCode(giveaway.id)}**`,
              "",
              `🎁 **Prêmio:** ${giveaway.prize}`,
              `🏆 **Novo${
                winnerIds.length === 1
                  ? " ganhador"
                  : "s ganhadores"
              }:** ${winnerIds
                .map(
                  userId =>
                    `<@${userId}>`
                )
                .join(", ")}`,
              "",
              `👮 Reroll realizado por ${interaction.user}.`
            ].join("\n"),

          allowedMentions: {
            users:
              winnerIds
          }
        });
    }

    return interaction.reply({
      content:
        `✅ Reroll do **${giveawayCode(giveaway.id)}** realizado.`,

      flags:
        MessageFlags.Ephemeral
    });
  }

  /* ----------------------------------------------------------
                             LISTAR
  ---------------------------------------------------------- */

  if (
    sub === "listar"
  ) {
    const rows =
      db.prepare(`
        SELECT *

        FROM giveaways

        WHERE guild_id = ?
          AND status = 'ATIVO'

        ORDER BY ends_at ASC

        LIMIT 15
      `).all(
        interaction.guildId
      );

    if (
      !rows.length
    ) {
      return interaction.reply({
        content:
          "🎉 Não há nenhum sorteio ativo no momento.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const description =
      rows
        .map(
          item =>
            [
              `**${giveawayCode(item.id)} • ${item.prize}**`,
              `👑 ${item.winner_count} ganhador(es) • 🎟️ ${getEntryCount(item.guild_id, item.id)} participante(s)`,
              `⏰ ${discordTime(item.ends_at, "R")}`
            ].join("\n")
        )
        .join("\n\n");

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(
            SAKURA_COLOR
          )
          .setTitle(
            "🎉・SORTEIOS ATIVOS"
          )
          .setDescription(
            description
          )
          .setFooter({
            text:
              "GAKURAN RP: IMPACT BR • Sorteios"
          })
          .setTimestamp()
      ],

      flags:
        MessageFlags.Ephemeral
    });
  }
}

/* ==========================================================
                          BOTÃO
========================================================== */

async function handleButton(
  interaction
) {
  const match =
    interaction.customId
      ?.match(
        /^sorteio_participar_(\d+)$/
      );

  if (
    !match
  ) {
    return false;
  }

  if (
    !interaction.guild
  ) {
    return false;
  }

  startScheduler(
    interaction.client
  );

  const id =
    Number(
      match[1]
    );

  let giveaway =
    getGiveaway(
      interaction.guildId,
      id
    );

  if (
    !giveaway
  ) {
    await interaction.reply({
      content:
        "❌ Esse sorteio não existe mais.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    giveaway.status !==
      "ATIVO" ||
    giveaway.ends_at <=
      now()
  ) {
    if (
      giveaway.status ===
      "ATIVO"
    ) {
      await finishGiveaway(
        interaction.client,
        giveaway.id
      );

      giveaway =
        getGiveaway(
          interaction.guildId,
          giveaway.id
        );
    }

    await interaction.reply({
      content:
        "🏁 Esse sorteio já foi encerrado.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const vipAdvantage = participantVipAdvantage(interaction.guildId, interaction.user.id, giveaway);
  const bypass = Boolean(vipAdvantage.enabled && vipAdvantage.bypassRequirements);
  if (!bypass && giveaway.required_role_id && !interaction.member?.roles?.cache?.has(String(giveaway.required_role_id))) {
    await interaction.reply({content:`❌ Para participar você precisa do cargo <@&${giveaway.required_role_id}>.`,flags:MessageFlags.Ephemeral});
    return true;
  }
  const userPoints = Number(pointsDb.getUser(interaction.guildId, interaction.user.id)?.points || 0);
  if (!bypass && Number(giveaway.min_points||0) > userPoints) {
    await interaction.reply({content:`❌ Este sorteio exige **${Number(giveaway.min_points)} pontos**. Você possui **${userPoints}**.`,flags:MessageFlags.Ephemeral});
    return true;
  }

  const existing =
    db.prepare(`
      SELECT 1

      FROM giveaway_entries

      WHERE guild_id = ?
        AND giveaway_id = ?
        AND user_id = ?

      LIMIT 1
    `).get(
      interaction.guildId,
      giveaway.id,
      interaction.user.id
    );

  if (
    existing
  ) {
    db.prepare(`
      DELETE FROM giveaway_entries

      WHERE guild_id = ?
        AND giveaway_id = ?
        AND user_id = ?
    `).run(
      interaction.guildId,
      giveaway.id,
      interaction.user.id
    );

    await updateGiveawayMessage(
      interaction.client,
      giveaway
    );

    await interaction.reply({
      content:
        `🚪 Você saiu do sorteio **${giveawayCode(giveaway.id)}**.`,

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  db.prepare(`
    INSERT INTO giveaway_entries (
      guild_id,
      giveaway_id,
      user_id,
      joined_at,
      weight
    )

    VALUES (?, ?, ?, ?, ?)
  `).run(
    interaction.guildId,
    giveaway.id,
    interaction.user.id,
    now(),
    Math.max(1, Number(vipAdvantage.entries) || 1)
  );

  await updateGiveawayMessage(
    interaction.client,
    giveaway
  );

  await interaction.reply({
    content:
      [
        "🎉 **PARTICIPAÇÃO CONFIRMADA!**",
        "",
        `🎁 **Prêmio:** ${giveaway.prize}`,
        `🆔 **Sorteio:** ${giveawayCode(giveaway.id)}`,
        `⏰ **Resultado:** ${discordTime(giveaway.ends_at, "R")}`,
        vipAdvantage.enabled ? `💎 **Benefício VIP:** ${Math.max(1,Number(vipAdvantage.entries)||1)} entradas${bypass ? " • requisitos secundários dispensados" : ""}` : "🎟️ **Entradas:** 1",
        "",
        "🍀 Boa sorte!"
      ].join("\n"),

    flags:
      MessageFlags.Ephemeral
  });

  return true;
}

/* ==========================================================
                          EXPORT
========================================================== */

module.exports = {
  data,
  execute,
  handleButton,
  onReady
};
