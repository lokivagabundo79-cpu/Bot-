const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
  ChannelType
} = require("discord.js");

const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { getChannelId } = require("../utils/guild-customization");
const sheets = require("../systems/characters/service");
const characterDb = require("../systems/characters/database");

const COLOR = 0xD946EF;
const PERSONAGENS_RP_FORUM_ID = null;
const WHITELIST_FORUM_ID = null;

const FAILURE_REASON_LABELS = {
  wrong_thread: "postagem fora do fórum configurado",
  wrong_channel: "canal incorreto",
  starter_not_found: "mensagem inicial não encontrada",
  empty: "ficha sem texto suficiente",
  parse_error: "erro ao interpretar/salvar a ficha",
  message_not_found: "mensagem não encontrada",
  ignored: "ignorada",
  unknown: "erro desconhecido"
};

function formatFailureReasons(summary) {
  const entries = Object.entries(summary?.failureReasons || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]));

  if (!entries.length) return [];

  return [
    "",
    "**🔎 Motivos das falhas:**",
    ...entries.slice(0, 6).map(([reason, count]) =>
      `• ${FAILURE_REASON_LABELS[reason] || reason}: **${count}**`
    )
  ];
}

async function ensureKnownSheetChannels(guild) {
  const resolve = async key => {
    const id = getChannelId(guild.id, key, null);
    if (!id) return null;
    return guild.channels.cache.get(String(id)) ||
      await guild.channels.fetch(String(id)).catch(() => null);
  };

  return {
    personagens: await resolve("characters"),
    whitelist: await resolve("whitelist_forum")
  };
}

const data = new SlashCommandBuilder()
  .setName("fichas")
  .setDescription("Gerencia a sincronização automática das fichas de personagem.")
  .addSubcommand(sub =>
    sub
      .setName("sincronizar")
      .setDescription("Importa todas as fichas antigas e atualiza as já registradas.")
  )
  .addSubcommand(sub =>
    sub
      .setName("status")
      .setDescription("Mostra o estado do banco automático de fichas.")
  )
  .addSubcommand(sub =>
    sub
      .setName("canal")
      .setDescription("Define qual canal/fórum é o oficial das fichas.")
      .addChannelOption(option =>
        option
          .setName("canal")
          .setDescription("Canal/fórum oficial das fichas de personagem.")
          .addChannelTypes(ChannelType.GuildForum, ChannelType.GuildText)
          .setRequired(true)
      )
  )
  .addSubcommand(sub =>
    sub
      .setName("atualizar")
      .setDescription("Reprocessa a ficha registrada de um jogador.")
      .addUserOption(option =>
        option
          .setName("usuario")
          .setDescription("Jogador cuja ficha será reprocessada.")
          .setRequired(true)
      )
  )
  .addSubcommand(sub =>
    sub
      .setName("historico")
      .setDescription("Mostra versões anteriores salvas automaticamente das fichas.")
      .addUserOption(option =>
        option
          .setName("usuario")
          .setDescription("Jogador cujo histórico será consultado.")
          .setRequired(true)
      )
  );

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: "❌ Use este comando dentro do servidor.",
      flags: MessageFlags.Ephemeral
    });
  }

  if (!(canManage(interaction.member) || hasNexoraPermission(interaction.member, "characters.manage"))) {
    return interaction.reply({
      content: "❌ Apenas a Staff pode usar os comandos de sincronização de fichas.",
      flags: MessageFlags.Ephemeral
    });
  }

  const sub = interaction.options.getSubcommand();
  await ensureKnownSheetChannels(interaction.guild);

  if (sub === "canal") {
    const channel = interaction.options.getChannel("canal", true);

    const whitelistForumId = getChannelId(interaction.guildId, "whitelist_forum", WHITELIST_FORUM_ID);
    const charactersForumId = getChannelId(interaction.guildId, "characters", PERSONAGENS_RP_FORUM_ID);

    if (whitelistForumId && channel.id === whitelistForumId) {
      return interaction.reply({
        content: `❌ Esse é o fórum de **Whitelist** (<#${whitelistForumId}>). A sincronização de fichas deve usar o fórum de **Personagens RP**${charactersForumId ? `: <#${charactersForumId}>` : "."}`,
        flags: MessageFlags.Ephemeral
      });
    }

    updateGuildConfig(interaction.guildId, {
      channels: {
        characters: channel.id
      }
    });

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x57F287)
          .setTitle("✅ Canal oficial de fichas atualizado")
          .setDescription(
            [
              `📍 **Canal oficial:** ${channel}`,
              `🆔 **ID:** \`${channel.id}\``,
              "",
              "A partir de agora, a **sincronização de fichas** e a sincronização automática vão ler somente esse canal/fórum.",
              "O fórum de **whitelist/análise** usado por `/ficha criar` continua separado e não será alterado.",
              "",
              "Agora use **/staff → Administração de fichas → Sincronizar** novamente."
            ].join("\n")
          )
          .setFooter({ text: "GAKURAN RP • Fichas Automáticas" })
          .setTimestamp()
      ],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "status") {
    const stats = sheets.getStats(interaction.guildId);

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle("📋 Banco de Fichas • Status")
          .setDescription(
            [
              `🎭 **Personagens / sincronização:** <#${sheets.characterChannelId(interaction.guildId, interaction.guild)}>`,
              `🆔 **ID personagens:** \`${sheets.characterChannelId(interaction.guildId, interaction.guild)}\``,
              `📜 **Whitelist / análise:** ${getChannelId(interaction.guildId, "whitelist_forum", null) ? `<#${getChannelId(interaction.guildId, "whitelist_forum", null)}>` : "Não configurado"}`,
              "⚙️ **Parser:** Local • Sem IA",
              "",
              `👥 **Jogadores sincronizados:** ${stats.users || 0}`,
              `✅ **Fichas sincronizadas:** ${stats.synced || 0}`,
              `⚠️ **Com erro:** ${stats.error || 0}`,
              `⏳ **Pendentes:** ${stats.pending || 0}`,
              `🗑️ **Fonte removida:** ${stats.deleted || 0}`,
              `📚 **Total de registros:** ${stats.total || 0}`,
              `🕘 **Versões anteriores salvas:** ${characterDb.getRevisionCount(interaction.guildId)}`
            ].join("\n")
          )
          .setFooter({
            text: "GAKURAN RP IMPACT BR • Fichas Automáticas"
          })
          .setTimestamp()
      ],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "historico") {
    const target = interaction.options.getUser("usuario", true);
    const current = characterDb.listSyncedByUser(interaction.guildId, target.id);
    const revisions = characterDb.listRevisionsByUser(interaction.guildId, target.id, 20);

    const currentText = current.length
      ? current.slice(0, 8).map(character => `🎭 **#${character.character_id} — ${character.character_name}** • atualizado <t:${Math.floor(Number(character.updated_at || Date.now()) / 1000)}:R>`).join("\n")
      : "Nenhuma ficha sincronizada atualmente.";

    const revisionText = revisions.length
      ? revisions.map((revision, index) => {
          const reason = revision.revision_reason === "source_error_edit" ? "⚠️ edição com erro" : "✏️ edição sincronizada";
          return `${index + 1}. **${revision.character_name || `Ficha #${revision.source_id}`}** • ${reason} • <t:${Math.floor(Number(revision.created_at) / 1000)}:R>`;
        }).join("\n")
      : "Ainda não existem versões anteriores. Elas passam a ser criadas quando uma ficha já sincronizada é editada.";

    return interaction.reply({
      embeds: [new EmbedBuilder()
        .setColor(COLOR)
        .setTitle(`🕘 Histórico de Fichas • ${target.username}`)
        .setThumbnail(target.displayAvatarURL({ size: 128 }))
        .setDescription("A V4 guarda automaticamente até **20 versões anteriores por ficha** quando o conteúdo original é alterado.")
        .addFields(
          { name: "📋 Fichas atuais", value: currentText.slice(0, 1024) },
          { name: `🗂️ Revisões salvas • ${characterDb.getRevisionCount(interaction.guildId, target.id)}`, value: revisionText.slice(0, 1024) }
        )
        .setFooter({ text: "Fichas 2.0 • Histórico automático sem apagar a versão atual" })
        .setTimestamp()],
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "atualizar") {
    const target = interaction.options.getUser("usuario", true);

    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    const result = await sheets.resyncUser(interaction.guild, target.id);

    if (!result.ok) {
      const messages = {
        source_not_found: "❌ Não encontrei uma ficha registrada desse jogador.",
        thread_not_found: "❌ A postagem original da ficha não existe mais.",
        channel_not_found: "❌ O canal original da ficha não está disponível.",
        message_not_found: "❌ A mensagem original da ficha não foi encontrada.",
        parse_error: "❌ Não consegui interpretar a ficha. Veja o CMD para o erro."
      };

      return interaction.editReply({
        content: messages[result.reason] || "❌ Não consegui atualizar essa ficha."
      });
    }

    return interaction.editReply({
      content: [
        "✅ **FICHA ATUALIZADA**",
        "",
        `👤 **Jogador:** ${target}`,
        `🎭 **Personagem:** ${result.parsed.character_name}`,
        "",
        "📋 A ficha foi atualizada no banco de personagens."
      ].join("\n")
    });
  }

  if (sub === "sincronizar") {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    await interaction.editReply({
      content: [
        "📋 **SINCRONIZAÇÃO INICIADA**",
        "",
        `📍 Lendo todas as fichas de <#${sheets.characterChannelId(interaction.guildId, interaction.guild)}>...`,
        "⏳ Isso pode levar alguns minutos dependendo da quantidade de personagens.",
        "",
        "-# Não feche ou reinicie o bot enquanto a sincronização estiver acontecendo."
      ].join("\n")
    });

    let lastUpdate = 0;

    try {
      const summary = await sheets.syncAllCharacterSheets(interaction.guild, {
        onProgress: async ({ current, total, summary: currentSummary }) => {
          const now = Date.now();

          if (now - lastUpdate < 4000 && current !== total) {
            return;
          }

          lastUpdate = now;

          await interaction.editReply({
            content: [
              "📋 **SINCRONIZANDO FICHAS...**",
              "",
              `📚 **Progresso:** ${current}/${total}`,
              `✅ **Novas:** ${currentSummary.registered}`,
              `🔄 **Atualizadas:** ${currentSummary.updated}`,
              `⚠️ **Falhas:** ${currentSummary.failed}`,
              `⏭️ **Ignoradas:** ${currentSummary.skipped}`
            ].join("\n")
          }).catch(() => null);
        }
      });

      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(summary.failed ? 0xF59E0B : 0x57F287)
            .setTitle("✅ Sincronização de Fichas Concluída")
            .setDescription(
              [
                `📍 **Canal:** <#${sheets.characterChannelId(interaction.guildId, interaction.guild)}>`,
                "",
                `📚 **Fichas encontradas:** ${summary.found}`,
                `✅ **Registradas agora:** ${summary.registered}`,
                `🔄 **Atualizadas:** ${summary.updated}`,
                `⚠️ **Falhas:** ${summary.failed}`,
                `⏭️ **Ignoradas:** ${summary.skipped}`,
                ...formatFailureReasons(summary),
                "",
                "📋 As fichas válidas foram salvas no banco de personagens.",
                "",
                "📡 A partir de agora, fichas novas e edições no canal também são sincronizadas automaticamente."
              ].join("\n")
            )
            .setFooter({
              text: "GAKURAN RP IMPACT BR • Fichas Automáticas"
            })
            .setTimestamp()
        ]
      });
    } catch (error) {
      console.error("❌ Erro na sincronização geral de fichas:", error);

      return interaction.editReply({
        content:
          "❌ A sincronização parou por causa de um erro.\n\n" +
          `**Erro:** ${String(error?.message || error).slice(0, 1500)}`
      });
    }
  }
}

module.exports = {
  data,
  execute
};
