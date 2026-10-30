require("dotenv").config({ quiet: true });

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const Database =
  require("better-sqlite3");

const fs =
  require("node:fs");

const path =
  require("node:path");

const {
  canManage,
  hasNexoraPermission
} =
  require("../utils/permissions");

const {
  getRoleId
} = require("../utils/guild-customization");

/* ==========================================================
                         CONFIG
========================================================== */

const COLOR =
  0xF4A7B9;

/* ==========================================================
                          BANCO
========================================================== */

const dataDir =
  path.join(
    __dirname,
    "..",
    "data"
  );

if (
  !fs.existsSync(
    dataDir
  )
) {
  fs.mkdirSync(
    dataDir,
    {
      recursive:
        true
    }
  );
}

const dbPath =
  process.env.DATABASE_PATH
    ? path.resolve(
        process.env.DATABASE_PATH
      )
    : path.join(
        dataDir,
        "pontos.db"
      );

const db =
  new Database(
    dbPath
  );

db.pragma(
  "journal_mode = WAL"
);

db.pragma(
  "busy_timeout = 5000"
);

/* ==========================================================
                         HELPERS
========================================================== */

function tableExists(
  tableName
) {
  return Boolean(
    db.prepare(`
      SELECT 1
      FROM sqlite_master
      WHERE type = 'table'
        AND name = ?
      LIMIT 1
    `).get(
      tableName
    )
  );
}


function isAdministrator(
  interaction
) {
  return Boolean(
    interaction.memberPermissions?.has(
      PermissionFlagsBits.Administrator
    )
  );
}


function hasNursingRole(
  member
) {
  const configuredRoleId = getRoleId(
    member?.guild?.id,
    "medical",
    null
  );

  if (
    configuredRoleId &&
    member?.roles?.cache?.has(
      configuredRoleId
    )
  ) {
    return true;
  }

  return false;
}


function canDeleteOne(
  interaction
) {
  return (
    isAdministrator(
      interaction
    ) ||
    (canManage(
      interaction.member
    ) || hasNexoraPermission(interaction.member, "moderation.manage")) ||
    hasNursingRole(
      interaction.member
    )
  );
}


async function fetchThread(
  guild,
  threadId
) {
  if (
    !threadId
  ) {
    return null;
  }

  const cached =
    guild.channels.cache.get(
      String(
        threadId
      )
    );

  if (
    cached?.isThread?.()
  ) {
    return cached;
  }

  const fetched =
    await guild.channels
      .fetch(
        String(
          threadId
        )
      )
      .catch(
        () =>
          null
      );

  return fetched?.isThread?.()
    ? fetched
    : null;
}


/*
Une os registros de todas as versões do sistema
para o comando funcionar inclusive com fichas antigas.
*/
function findMedicalRecordsByCharacter(
  guildId,
  characterId
) {
  const records =
    [];

  if (
    tableExists(
      "nursing_character_records"
    )
  ) {
    const rows =
      db.prepare(`
        SELECT
          guild_id,
          patient_user_id,
          character_id,
          character_name,
          forum_channel_id,
          thread_id,
          created_at,
          updated_at

        FROM nursing_character_records

        WHERE guild_id = ?
          AND character_id = ?
      `).all(
        String(
          guildId
        ),
        Number(
          characterId
        )
      );

    for (
      const row
      of rows
    ) {
      records.push({
        source:
          "nursing_character_records",

        key:
          Number(
            row.character_id
          ),

        ...row
      });
    }
  }

  if (
    tableExists(
      "nursing_records"
    )
  ) {
    const rows =
      db.prepare(`
        SELECT
          id,
          guild_id,
          patient_user_id,
          character_id,
          character_name,
          forum_channel_id,
          thread_id,
          opened_at AS created_at,
          updated_at

        FROM nursing_records

        WHERE guild_id = ?
          AND character_id = ?
      `).all(
        String(
          guildId
        ),
        Number(
          characterId
        )
      );

    for (
      const row
      of rows
    ) {
      records.push({
        source:
          "nursing_records",

        key:
          Number(
            row.id
          ),

        ...row
      });
    }
  }

  return records;
}


function listAllMedicalRecords(
  guildId
) {
  const records =
    [];

  if (
    tableExists(
      "nursing_character_records"
    )
  ) {
    const rows =
      db.prepare(`
        SELECT
          guild_id,
          patient_user_id,
          character_id,
          character_name,
          forum_channel_id,
          thread_id,
          created_at,
          updated_at

        FROM nursing_character_records

        WHERE guild_id = ?

        ORDER BY updated_at DESC
      `).all(
        String(
          guildId
        )
      );

    for (
      const row
      of rows
    ) {
      records.push({
        source:
          "nursing_character_records",

        key:
          Number(
            row.character_id
          ),

        ...row
      });
    }
  }

  if (
    tableExists(
      "nursing_records"
    )
  ) {
    const rows =
      db.prepare(`
        SELECT
          id,
          guild_id,
          patient_user_id,
          character_id,
          character_name,
          forum_channel_id,
          thread_id,
          opened_at AS created_at,
          updated_at

        FROM nursing_records

        WHERE guild_id = ?

        ORDER BY updated_at DESC
      `).all(
        String(
          guildId
        )
      );

    for (
      const row
      of rows
    ) {
      records.push({
        source:
          "nursing_records",

        key:
          Number(
            row.id
          ),

        ...row
      });
    }
  }

  /*
  Compatibilidade com a versão mais antiga:
  nursing_simple_records não tinha personagem.
  Ela entra apenas no "todas".
  */
  if (
    tableExists(
      "nursing_simple_records"
    )
  ) {
    const rows =
      db.prepare(`
        SELECT
          guild_id,
          patient_user_id,
          forum_channel_id,
          thread_id,
          created_at,
          updated_at

        FROM nursing_simple_records

        WHERE guild_id = ?

        ORDER BY updated_at DESC
      `).all(
        String(
          guildId
        )
      );

    for (
      const row
      of rows
    ) {
      records.push({
        source:
          "nursing_simple_records",

        key:
          String(
            row.patient_user_id
          ),

        character_id:
          null,

        character_name:
          "Ficha médica antiga",

        ...row
      });
    }
  }

  return records;
}


function uniqueByThread(
  records
) {
  const groups =
    new Map();

  for (
    const record
    of records
  ) {
    const key =
      String(
        record.thread_id ||
        `${record.source}:${record.key}`
      );

    if (
      !groups.has(
        key
      )
    ) {
      groups.set(
        key,
        []
      );
    }

    groups
      .get(
        key
      )
      .push(
        record
      );
  }

  return [
    ...groups.values()
  ];
}


function deleteDbRecord(
  record
) {
  const transaction =
    db.transaction(() => {

      if (
        record.source ===
        "nursing_character_records"
      ) {
        db.prepare(`
          DELETE FROM nursing_character_records

          WHERE guild_id = ?
            AND character_id = ?
        `).run(
          String(
            record.guild_id
          ),
          Number(
            record.character_id
          )
        );

        /*
        Se o mesmo tópico ainda estiver salvo na tabela
        legada, limpamos também.
        */
        if (
          tableExists(
            "nursing_simple_records"
          )
        ) {
          db.prepare(`
            DELETE FROM nursing_simple_records

            WHERE guild_id = ?
              AND thread_id = ?
          `).run(
            String(
              record.guild_id
            ),
            String(
              record.thread_id
            )
          );
        }

        return;
      }

      if (
        record.source ===
        "nursing_records"
      ) {
        if (
          tableExists(
            "nursing_record_entries"
          )
        ) {
          db.prepare(`
            DELETE FROM nursing_record_entries

            WHERE guild_id = ?
              AND record_id = ?
          `).run(
            String(
              record.guild_id
            ),
            Number(
              record.id ||
              record.key
            )
          );
        }

        db.prepare(`
          DELETE FROM nursing_records

          WHERE guild_id = ?
            AND id = ?
        `).run(
          String(
            record.guild_id
          ),
          Number(
            record.id ||
            record.key
          )
        );

        return;
      }

      if (
        record.source ===
        "nursing_simple_records"
      ) {
        db.prepare(`
          DELETE FROM nursing_simple_records

          WHERE guild_id = ?
            AND patient_user_id = ?
        `).run(
          String(
            record.guild_id
          ),
          String(
            record.patient_user_id
          )
        );
      }
    });

  transaction();
}


async function deleteRecordGroup(
  interaction,
  group
) {
  const sample =
    group[0];

  const thread =
    await fetchThread(
      interaction.guild,
      sample.thread_id
    );

  /*
  Se o tópico existe, primeiro apagamos no Discord.
  Se falhar, preservamos o banco para não criar
  um prontuário órfão impossível de localizar.
  */
  if (
    thread
  ) {
    try {
      await thread.delete(
        `Ficha médica removida por ${interaction.user.tag}`
      );
    } catch (
      error
    ) {
      return {
        ok:
          false,

        records:
          group,

        reason:
          String(
            error?.message ||
            error
          )
      };
    }
  }

  for (
    const record
    of group
  ) {
    deleteDbRecord(
      record
    );
  }

  return {
    ok:
      true,

    records:
      group,

    threadDeleted:
      Boolean(
        thread
      )
  };
}


/* ==========================================================
                          COMANDO
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "deletar"
    )
    .setDescription(
      "Apaga registros administrativos do servidor."
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "fichas-medicas"
          )
          .setDescription(
            "Apaga uma ficha médica ou todas as fichas."
          )

          .addStringOption(
            option =>
              option
                .setName(
                  "acao"
                )
                .setDescription(
                  "Escolha o que deseja apagar."
                )
                .setRequired(
                  true
                )
                .addChoices(
                  {
                    name:
                      "🩺 Uma ficha médica",
                    value:
                      "uma"
                  },
                  {
                    name:
                      "🗑️ Todas as fichas médicas",
                    value:
                      "todas"
                  }
                )
          )

          .addIntegerOption(
            option =>
              option
                .setName(
                  "id"
                )
                .setDescription(
                  "ID do personagem da ficha. Ex.: 22 para Personagem #22."
                )
                .setMinValue(
                  1
                )
          )

          .addBooleanOption(
            option =>
              option
                .setName(
                  "confirmar"
                )
                .setDescription(
                  "Obrigatório ao apagar todas as fichas."
                )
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

  const sub =
    interaction.options
      .getSubcommand();

  if (
    sub !==
    "fichas-medicas"
  ) {
    return;
  }

  if (
    !canDeleteOne(
      interaction
    )
  ) {
    return interaction.reply({
      content:
        "❌ Você não possui permissão para apagar fichas médicas.",

      flags:
        MessageFlags.Ephemeral
    });
  }

  const action =
    interaction.options
      .getString(
        "acao",
        true
      );

  /* ========================================================
                         UMA FICHA
  ======================================================== */

  if (
    action ===
    "uma"
  ) {
    const characterId =
      interaction.options
        .getInteger(
          "id"
        );

    if (
      !characterId
    ) {
      return interaction.reply({
        content: [
          "❌ Informe o `id` do personagem.",
          "",
          "Exemplo:",
          "`/deletar fichas-medicas acao:Uma ficha médica id:22`"
        ].join(
          "\n"
        ),

        flags:
          MessageFlags.Ephemeral
      });
    }

    const records =
      findMedicalRecordsByCharacter(
        interaction.guildId,
        characterId
      );

    if (
      !records.length
    ) {
      return interaction.reply({
        content:
          `📭 Não encontrei nenhuma ficha médica do **Personagem #${characterId}**.`,

        flags:
          MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags:
        MessageFlags.Ephemeral
    });

    const groups =
      uniqueByThread(
        records
      );

    let deleted =
      0;

    const failures =
      [];

    for (
      const group
      of groups
    ) {
      const result =
        await deleteRecordGroup(
          interaction,
          group
        );

      if (
        result.ok
      ) {
        deleted +=
          group.length;
      } else {
        failures.push(
          result
        );
      }
    }

    if (
      failures.length
    ) {
      return interaction.editReply({
        content: [
          "⚠️ **Não consegui apagar completamente essa ficha.**",
          "",
          "O tópico do Discord não pôde ser removido, então o registro foi preservado no banco.",
          "",
          `Personagem: **#${characterId}**`,
          `Erro: \`${failures[0].reason.slice(0, 1000)}\``,
          "",
          "Confira se o bot possui permissão para **Gerenciar Tópicos**."
        ].join(
          "\n"
        )
      });
    }

    const name =
      records.find(
        record =>
          record.character_name
      )?.character_name ||
      `Personagem #${characterId}`;

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(
            COLOR
          )
          .setTitle(
            "🗑️・FICHA MÉDICA APAGADA"
          )
          .setDescription(
            [
              `🎭 **Personagem:** #${characterId} — ${name}`,
              `👤 **Apagado por:** ${interaction.user}`,
              "",
              "✅ O tópico do prontuário foi removido do Discord.",
              "✅ O registro correspondente foi removido do banco.",
              "",
              "-# A ficha de personagem normal não foi apagada; somente o prontuário médico."
            ].join(
              "\n"
            )
          )
          .setTimestamp()
      ]
    });
  }

  /* ========================================================
                       TODAS AS FICHAS
  ======================================================== */

  if (
    action ===
    "todas"
  ) {
    /*
    Apagar tudo fica restrito a Administrator,
    mesmo que a pessoa seja da Enfermagem.
    */
    if (
      !isAdministrator(
        interaction
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas **Administradores do Discord** podem apagar todas as fichas médicas.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const confirmed =
      interaction.options
        .getBoolean(
          "confirmar"
        );

    if (
      confirmed !==
      true
    ) {
      return interaction.reply({
        content: [
          "⚠️ **AÇÃO DESTRUTIVA**",
          "",
          "Para apagar **TODAS** as fichas médicas, execute novamente com:",
          "`confirmar:Sim`",
          "",
          "Isso também tentará apagar todos os tópicos de prontuário do fórum."
        ].join(
          "\n"
        ),

        flags:
          MessageFlags.Ephemeral
      });
    }

    const records =
      listAllMedicalRecords(
        interaction.guildId
      );

    if (
      !records.length
    ) {
      return interaction.reply({
        content:
          "📭 Não existem fichas médicas registradas para apagar.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags:
        MessageFlags.Ephemeral
    });

    const groups =
      uniqueByThread(
        records
      );

    let deletedGroups =
      0;

    let deletedRows =
      0;

    const failures =
      [];

    for (
      const group
      of groups
    ) {
      const result =
        await deleteRecordGroup(
          interaction,
          group
        );

      if (
        result.ok
      ) {
        deletedGroups +=
          1;

        deletedRows +=
          group.length;
      } else {
        failures.push({
          threadId:
            group[0]?.thread_id,

          characterName:
            group[0]?.character_name,

          reason:
            result.reason
        });
      }
    }

    const lines = [
      "🗑️ **LIMPEZA DE FICHAS MÉDICAS CONCLUÍDA**",
      "",
      `✅ **Prontuários removidos:** ${deletedGroups}`,
      `🧹 **Registros de banco removidos:** ${deletedRows}`,
      `⚠️ **Falhas:** ${failures.length}`,
      "",
      `👤 **Executado por:** ${interaction.user}`
    ];

    if (
      failures.length
    ) {
      lines.push(
        "",
        "Alguns prontuários foram preservados porque o bot não conseguiu apagar o tópico correspondente.",
        "Confira a permissão **Gerenciar Tópicos** e execute novamente."
      );
    }

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(
            COLOR
          )
          .setTitle(
            "🧹・FICHAS MÉDICAS"
          )
          .setDescription(
            lines.join(
              "\n"
            )
          )
          .setTimestamp()
      ]
    });
  }
}


/* ==========================================================
                           EXPORT
========================================================== */

module.exports = {
  data,
  execute
};
