const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require("discord.js");

const teamsDb = require("../systems/teams/database");
const {
  teamProfileEmbed,
  statusLabel,
  PUBLIC_PAGE_SIZE
} = require("./time");
const { getGuildConfig, hexToInt } = require("../utils/guild-customization");

const PREFIX = "teams";

const data = new SlashCommandBuilder()
  .setName("times")
  .setDescription("Mostra o catálogo de times registrados no servidor.");

function themeColor(guildId) {
  const cfg = getGuildConfig(guildId);
  return hexToInt(cfg?.theme?.primary || "#5865F2", 0x5865F2);
}

function safeText(value, max = 100) {
  const text = String(value ?? "").trim();
  if (!text) return "—";
  return text.length > max ? `${text.slice(0, Math.max(0, max - 3))}...` : text;
}

function catalogPayload(guildId, page = 0) {
  const teams = teamsDb.listTeams(guildId, { statuses: [teamsDb.STATUS.ACTIVE] });
  const totalPages = Math.max(1, Math.ceil(teams.length / PUBLIC_PAGE_SIZE));
  const safePage = Math.max(0, Math.min(totalPages - 1, Number(page) || 0));
  const chunk = teams.slice(safePage * PUBLIC_PAGE_SIZE, safePage * PUBLIC_PAGE_SIZE + PUBLIC_PAGE_SIZE);

  const embed = new EmbedBuilder()
    .setColor(themeColor(guildId))
    .setTitle("🏆 Catálogo de Times")
    .setDescription(
      chunk.length
        ? chunk.map(team => {
            const members = teamsDb.countMembers(guildId, team.id);
            return [
              `### ${safeText(team.name, 80)} • ${safeText(team.tag, 12)}`,
              `> 👑 <@${team.captain_id}> • 👥 **${members}/${team.max_members}** • 🏟️ ${safeText(team.category, 40)} • ${statusLabel(team.status)}`
            ].join("\n");
          }).join("\n\n").slice(0, 3900)
        : "Nenhum time ativo foi registrado ainda."
    )
    .setFooter({ text: `Página ${safePage + 1}/${totalPages} • ${teams.length} time(s) ativo(s)` })
    .setTimestamp();

  const firstLogo = chunk[0]?.logo_url;
  if (firstLogo) {
    try { embed.setThumbnail(new URL(firstLogo).toString()); } catch {}
  }

  const components = [];
  if (chunk.length) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`${PREFIX}:select:${safePage}`)
          .setPlaceholder("Selecione um time para ver a ficha completa")
          .addOptions(chunk.map(team => ({
            label: safeText(team.name, 100),
            description: `${team.tag} • ${safeText(team.category, 45)} • #${team.id}`.slice(0, 100),
            value: String(team.id)
          })))
      )
    );
  }

  const navigationButtons = [];

  // Quando existe apenas uma página, "Anterior" e "Próxima" apontariam
  // para o mesmo custom_id (teams:page:0). O Discord rejeita componentes
  // duplicados na mesma mensagem e o /times acabava caindo no handler
  // genérico de erro. Só renderizamos paginação quando ela é necessária.
  if (totalPages > 1) {
    navigationButtons.push(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:page:${Math.max(0, safePage - 1)}`)
        .setLabel("Anterior")
        .setEmoji("⬅️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage <= 0),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:page:${Math.min(totalPages - 1, safePage + 1)}`)
        .setLabel("Próxima")
        .setEmoji("➡️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage >= totalPages - 1)
    );
  }

  navigationButtons.push(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:lookup`)
      .setLabel("Ver Time")
      .setEmoji("🔎")
      .setStyle(ButtonStyle.Primary)
  );

  components.push(
    new ActionRowBuilder().addComponents(...navigationButtons)
  );

  return { embeds: [embed], components };
}

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: "❌ Use este comando dentro de um servidor.", flags: MessageFlags.Ephemeral });
  }
  const settings = teamsDb.getSettings(interaction.guildId);
  if (!settings.enabled) {
    return interaction.reply({ content: "❌ O sistema de times está desativado neste servidor.", flags: MessageFlags.Ephemeral });
  }
  return interaction.reply(catalogPayload(interaction.guildId, 0));
}

async function handleButton(interaction) {
  const customId = String(interaction.customId || "");
  if (!customId.startsWith(`${PREFIX}:`)) return false;
  const [, action, value] = customId.split(":");

  if (action === "page") {
    const payload = catalogPayload(interaction.guildId, value);
    await interaction.update(payload);
    return true;
  }

  if (action === "lookup") {
    const modal = new ModalBuilder()
      .setCustomId(`${PREFIX}:lookup_modal`)
      .setTitle("Ver time")
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("query")
            .setLabel("Nome, sigla ou ID do time")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(100)
        )
      );
    await interaction.showModal(modal);
    return true;
  }

  return false;
}

async function handleSelectMenu(interaction) {
  const customId = String(interaction.customId || "");
  if (!customId.startsWith(`${PREFIX}:select:`)) return false;

  const team = teamsDb.getTeamById(interaction.guildId, interaction.values[0]);
  if (!team || team.status !== teamsDb.STATUS.ACTIVE) {
    await interaction.reply({ content: "❌ Esse time não está mais disponível no catálogo.", flags: MessageFlags.Ephemeral });
    return true;
  }

  await interaction.reply({
    embeds: [teamProfileEmbed(interaction.guildId, team)],
    flags: MessageFlags.Ephemeral
  });
  return true;
}

async function handleModal(interaction) {
  if (String(interaction.customId || "") !== `${PREFIX}:lookup_modal`) return false;
  const query = interaction.fields.getTextInputValue("query").trim();
  const team = teamsDb.findTeam(interaction.guildId, query);
  if (!team || team.status !== teamsDb.STATUS.ACTIVE) {
    await interaction.reply({ content: "❌ Nenhum time ativo encontrado com esse nome, sigla ou ID.", flags: MessageFlags.Ephemeral });
    return true;
  }
  await interaction.reply({ embeds: [teamProfileEmbed(interaction.guildId, team)], flags: MessageFlags.Ephemeral });
  return true;
}

module.exports = {
  data,
  execute,
  handleButton,
  handleSelectMenu,
  handleModal,
  catalogPayload
};
