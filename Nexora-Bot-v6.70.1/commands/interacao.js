const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");

const { getGuildConfig, hexToInt } = require("../utils/guild-customization");

const PREFIX = "funhub";
const ACTIONS = Object.freeze({
  amaldicoar: {
    label: "Amaldiçoar",
    emoji: "☠️",
    description: "Lança uma maldição aleatória em alguém."
  },
  "bença": {
    label: "Dar bênção",
    emoji: "✨",
    description: "Entrega uma bênção aleatória para alguém."
  },
  "rato-frito": {
    label: "Rato frito",
    emoji: "🐀",
    description: "Manda a iguaria mais questionável do servidor."
  },
  "jogar-tomate": {
    label: "Jogar tomate",
    emoji: "🍅",
    description: "Brincadeira administrativa — exige permissão de Admin."
  }
});

function ephemeral(payload = {}) {
  return { ...payload, flags: MessageFlags.Ephemeral };
}

function home(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:action`)
    .setPlaceholder("Escolha uma interação")
    .addOptions(Object.entries(ACTIONS).map(([value, item]) => ({
      value,
      label: item.label,
      description: item.description.slice(0, 100),
      emoji: item.emoji
    })));

  return {
    embeds: [new EmbedBuilder()
      .setColor(hexToInt(cfg.theme?.primary || "#5865F2", 0x5865F2))
      .setTitle("🎉・INTERAÇÕES")
      .setDescription("As brincadeiras ficam todas aqui para não encher o menu `/`. Escolha uma ação e depois a pessoa.")
      .setFooter({ text: `${cfg.identity?.brandName || "Nexora"} • Comunidade` })],
    components: [new ActionRowBuilder().addComponents(menu)]
  };
}

function targetPicker(action) {
  const item = ACTIONS[action];
  const picker = new UserSelectMenuBuilder()
    .setCustomId(`${PREFIX}:target:${action}`)
    .setPlaceholder("Selecione a pessoa")
    .setMinValues(1)
    .setMaxValues(1);

  return {
    content: `${item?.emoji || "🎉"} **${item?.label || "Interação"}** — escolha quem será o alvo.`,
    components: [
      new ActionRowBuilder().addComponents(picker),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}:home`)
          .setLabel("Voltar")
          .setEmoji("↩️")
          .setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function proxyFor(interaction, commandName, user) {
  const options = {
    getUser(name, required = false) {
      if (name === "usuario") return user;
      if (required) throw new Error(`Opção obrigatória ausente: ${name}`);
      return null;
    },
    get(name, required = false) {
      if (name === "usuario") return { name, value: user.id, user };
      if (required) throw new Error(`Opção obrigatória ausente: ${name}`);
      return null;
    }
  };

  return new Proxy(interaction, {
    get(target, property) {
      if (property === "commandName") return commandName;
      if (property === "options") return options;
      if (property === "isChatInputCommand") return () => true;
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply(ephemeral({ content: "❌ Use este comando dentro de um servidor." }));
  }
  return interaction.reply(ephemeral(home(interaction)));
}

async function handleSelectMenu(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;

  if (id === `${PREFIX}:action`) {
    const action = interaction.values?.[0];
    if (!ACTIONS[action]) {
      await interaction.reply(ephemeral({ content: "❌ Interação inválida." })).catch(() => null);
      return true;
    }
    await interaction.update(targetPicker(action));
    return true;
  }

  if (id.startsWith(`${PREFIX}:target:`)) {
    const action = id.split(":")[2];
    const command = interaction.client.commands.get(action);
    const requiredPermissions = command?.data?.toJSON?.()?.default_member_permissions;
    if (requiredPermissions) {
      let allowed = false;
      try {
        allowed = Boolean(interaction.memberPermissions?.has?.(BigInt(requiredPermissions)));
      } catch {
        allowed = false;
      }
      if (!allowed) {
        await interaction.reply(ephemeral({ content: "⛔ Você não possui a permissão necessária para essa interação." })).catch(() => null);
        return true;
      }
    }
    const userId = interaction.values?.[0];
    const user = interaction.users?.get?.(userId) || await interaction.client.users.fetch(userId).catch(() => null);
    if (!ACTIONS[action] || !command?.execute || !user) {
      await interaction.reply(ephemeral({ content: "❌ Não consegui executar essa interação." })).catch(() => null);
      return true;
    }
    await command.execute(proxyFor(interaction, action, user));
    return true;
  }

  return false;
}

async function handleButton(interaction) {
  if (String(interaction.customId || "") !== `${PREFIX}:home`) return false;
  await interaction.update(home(interaction));
  return true;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("interacao")
    .setDescription("Abre as brincadeiras e interações da comunidade em um painel.")
    .setDMPermission(false),
  execute,
  handleSelectMenu,
  handleButton
};
