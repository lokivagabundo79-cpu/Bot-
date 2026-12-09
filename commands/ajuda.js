const { SlashCommandBuilder, MessageFlags, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require("discord.js");
const PRODUCT = require("../config/product");
const { getGuildConfig, hexToInt, shouldPublishGuildCommand, getConfiguredCommandName } = require("../utils/guild-customization");

const CATEGORIES = {
  admin: {
    icon: "🛡️",
    label: "Administração",
    description: "Central e ferramentas internas da equipe.",
    names: ["start", "central", "staff"]
  },
  perfil: {
    icon: "👤",
    label: "Perfil & personagem",
    description: "Perfil, ficha, diário, conquistas e títulos.",
    names: ["perfil", "ficha", "diario", "status", "conquistas", "titulo"]
  },
  social: {
    icon: "📱",
    label: "Social",
    description: "Rede social, microblog, matches e reputação.",
    names: ["kurogram", "kurogramplus", "kurox", "kuromatch", "reputacao"]
  },
  economy: {
    icon: "💴",
    label: "Economia",
    description: "Saldo, empresas e movimentações financeiras.",
    names: ["economia", "empresa", "vip"]
  },
  commerce: {
    icon: "🛒",
    label: "Loja & Vendas",
    description: "Catálogo, pedidos, estoque, cupons e avaliações.",
    names: ["loja"]
  },
  community: {
    icon: "🌟",
    label: "Comunidade",
    description: "Níveis, XP, ranking e recompensa diária.",
    names: ["comunidade"]
  },
  rp: {
    icon: "🎭",
    label: "Roleplay",
    description: "Missões, eventos, escola, organizações e atendimento.",
    names: ["missoes", "eventos", "pontos", "ranking", "delinquente", "boletim", "turmas", "atendimento", "gangue", "clubes", "territorio", "territorios", "time", "times"]
  },
  moderation: {
    icon: "🔨",
    label: "Moderação",
    description: "Advertências, polícia, denúncias e banimentos.",
    names: ["advertencia", "policia", "multa", "banimento"]
  },
  utility: {
    icon: "🧰",
    label: "Utilidades",
    description: "Tickets, agendamentos, sorteios e sugestões.",
    names: ["ticket", "agendar", "sorteio", "sugestoes"]
  },
  fun: {
    icon: "🎮",
    label: "Interações",
    description: "Comandos leves e brincadeiras da comunidade.",
    names: ["interacao"]
  }
};

function home(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const brand = String(cfg.identity?.brandName || PRODUCT.name).slice(0, 80);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary || "#8068F5"))
    .setAuthor({ name: `${PRODUCT.name.toUpperCase()} OS  •  CENTRAL DE COMANDOS` })
    .setTitle("✦ Explore o Nexora")
    .setDescription([
      `**${brand}** possui um catálogo de comandos organizado para facilitar seu dia a dia.`,
      "",
      "**01 · Escolha uma área** no menu abaixo.",
      "**02 · Veja somente comandos disponíveis** neste servidor.",
      "**03 · Execute pelo Discord**, usando o nome exibido no painel.",
      "",
      "> 💡 Configurações e ajustes avançados ficam na Dashboard."
    ].join("\n"))
    .setFooter({ text: `${cfg.identity?.footer || PRODUCT.defaultFooter}  •  Ajuda interativa` });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("nhelp:category")
    .setPlaceholder("⌕  Explorar uma área do Nexora")
    .addOptions(Object.entries(CATEGORIES).map(([value, c]) => ({
      value, label: c.label, description: c.description.slice(0, 100), emoji: c.icon
    })));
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
      .setColor(hexToInt(cfg.theme?.primary || "#8068F5"))
      .setAuthor({ name: `${PRODUCT.name.toUpperCase()} OS  •  CATÁLOGO DE COMANDOS` })
      .setTitle(`${category.icon} ${category.label}`)
      .setDescription(rows.length
        ? [`${category.description}`, "", "**Disponíveis para este servidor:**", ...rows].join("\n")
        : `${category.description}\n\nNenhum comando ativo nesta categoria.`)
      .setFooter({ text: `${cfg.identity?.footer || PRODUCT.defaultFooter} • Use o seletor para mudar de categoria` });

    await interaction.update({ embeds: [embed], components: home(interaction).components });
    return true;
  }
};
