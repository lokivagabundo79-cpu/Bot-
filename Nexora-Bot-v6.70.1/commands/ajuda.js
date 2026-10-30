const { SlashCommandBuilder, MessageFlags, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require("discord.js");
const PRODUCT = require("../config/product");
const { getGuildConfig, hexToInt, shouldPublishGuildCommand, getConfiguredCommandName } = require("../utils/guild-customization");

const CATEGORIES = {
  admin: {
    label: "Administração",
    description: "Central e ferramentas internas da equipe.",
    names: ["start", "central", "staff"]
  },
  perfil: {
    label: "Perfil & personagem",
    description: "Perfil, ficha, diário, conquistas e títulos.",
    names: ["perfil", "ficha", "diario", "status", "conquistas", "titulo"]
  },
  social: {
    label: "Social",
    description: "Rede social, microblog, matches e reputação.",
    names: ["kurogram", "kurogramplus", "kurox", "kuromatch", "reputacao"]
  },
  economy: {
    label: "Economia",
    description: "Saldo, empresas e movimentações financeiras.",
    names: ["economia", "empresa", "vip"]
  },
  commerce: {
    label: "Loja & Vendas",
    description: "Catálogo, pedidos, estoque, cupons e avaliações.",
    names: ["loja"]
  },
  community: {
    label: "Comunidade",
    description: "Níveis, XP, ranking e recompensa diária.",
    names: ["comunidade"]
  },
  rp: {
    label: "Roleplay",
    description: "Missões, eventos, escola, organizações e atendimento.",
    names: ["missoes", "eventos", "pontos", "ranking", "delinquente", "boletim", "turmas", "atendimento", "gangue", "clubes", "territorio", "territorios", "time", "times"]
  },
  moderation: {
    label: "Moderação",
    description: "Advertências, polícia, denúncias e banimentos.",
    names: ["advertencia", "policia", "multa", "banimento"]
  },
  utility: {
    label: "Utilidades",
    description: "Tickets, agendamentos, sorteios e sugestões.",
    names: ["ticket", "agendar", "sorteio", "sugestoes"]
  },
  fun: {
    label: "Interações",
    description: "Comandos leves e brincadeiras da comunidade.",
    names: ["interacao"]
  }
};

function home(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary || "#5865F2"))
    .setTitle(`Central de ajuda • ${PRODUCT.name}`)
    .setDescription("Escolha uma categoria. O Nexora mostra só os comandos realmente disponíveis neste servidor. A configuração universal fica no Dashboard; `/start bot` continua como atalho para quem quer ligar o pacote RP completo, e as ferramentas técnicas ficam em `/staff`.")
    .setFooter({ text: cfg.identity?.footer || PRODUCT.defaultFooter });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("nhelp:category")
    .setPlaceholder("Selecione uma categoria")
    .addOptions(Object.entries(CATEGORIES).map(([value, c]) => ({ value, label: c.label, description: c.description })));

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}

module.exports = {
  data: new SlashCommandBuilder().setName("ajuda").setDescription("Abra a central de ajuda do bot.").setDMPermission(false),
  async execute(interaction) {
    return interaction.reply({ ...home(interaction), flags: MessageFlags.Ephemeral });
  },
  async handleSelectMenu(interaction) {
    if (interaction.customId !== "nhelp:category") return false;
    const category = CATEGORIES[interaction.values?.[0]];
    if (!category) return false;

    const cfg = getGuildConfig(interaction.guildId);
    const rows = category.names
      .filter(name => shouldPublishGuildCommand(interaction.guildId, name))
      .map(name => interaction.client.commands.get(name))
      .filter(Boolean)
      .map(command => {
        const baseName = command.data.name;
        const publicName = getConfiguredCommandName(interaction.guildId, baseName);
        return `**/${publicName}** — ${command.data.description || "Comando do servidor."}`;
      });

    const embed = new EmbedBuilder()
      .setColor(hexToInt(cfg.theme?.primary || "#5865F2"))
      .setTitle(category.label)
      .setDescription(rows.length ? rows.join("\n") : "Nenhum comando ativo nesta categoria.")
      .setFooter({ text: cfg.identity?.footer || PRODUCT.defaultFooter });

    await interaction.update({ embeds: [embed], components: home(interaction).components });
    return true;
  }
};
