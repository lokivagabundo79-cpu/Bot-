const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  MentionableSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  ApplicationCommandOptionType
} = require("discord.js");

const { canManage } = require("../utils/permissions");
const { getGuildConfig, hexToInt } = require("../utils/guild-customization");
const { STAFF_TOOLS, getStaffTool } = require("../config/command-surface");

const PREFIX = "staffhub";
const SESSION_TTL = 10 * 60 * 1000;
const sessions = new Map();
let sessionCounter = 0;

function ephemeral(payload = {}) {
  return { ...payload, flags: MessageFlags.Ephemeral };
}

function color(guildId) {
  const cfg = getGuildConfig(guildId);
  return hexToInt(cfg.theme?.primary || "#5865F2", 0x5865F2);
}

function toolHome(interaction) {
  const cfg = getGuildConfig(interaction.guildId);
  const options = STAFF_TOOLS.map(tool => ({
    label: tool.label.slice(0, 100),
    value: tool.command,
    description: tool.description.slice(0, 100),
    emoji: tool.emoji
  }));

  const embed = new EmbedBuilder()
    .setColor(color(interaction.guildId))
    .setTitle("🧰・FERRAMENTAS DA STAFF")
    .setDescription([
      "As ferramentas administrativas ficam aqui para o menu `/` não virar uma lista gigante.",
      "",
      "**Como usar:** escolha uma ferramenta abaixo. Se ela tiver ações antigas, o Nexora abre um assistente e pergunta só o necessário.",
      "",
      "💡 Comandos usados por cidadãos, como `/perfil`, `/ficha`, `/diario`, `/economia` e redes sociais, continuam diretos."
    ].join("\n"))
    .setFooter({ text: `${cfg.identity?.brandName || "Nexora"} • Administração simplificada` })
    .setTimestamp();

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:tool`)
    .setPlaceholder("Escolha a ferramenta que deseja abrir")
    .addOptions(options.slice(0, 25));

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)]
  };
}

function cleanSessions() {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.updatedAt > SESSION_TTL) sessions.delete(id);
  }
}

function createSession(interaction, commandName) {
  cleanSessions();
  sessionCounter = (sessionCounter + 1) % 46656;
  const id = `${Date.now().toString(36).slice(-5)}${sessionCounter.toString(36).padStart(3, "0")}`;
  const session = {
    id,
    guildId: interaction.guildId,
    userId: interaction.user.id,
    commandName,
    groupName: null,
    subcommandName: null,
    optionDefs: [],
    index: 0,
    values: {},
    updatedAt: Date.now()
  };
  sessions.set(id, session);
  return session;
}

function getSession(interaction, id) {
  cleanSessions();
  const session = sessions.get(String(id || ""));
  if (!session) return null;
  if (session.guildId !== interaction.guildId || session.userId !== interaction.user.id) return null;
  session.updatedAt = Date.now();
  return session;
}


function hasOriginalCommandPermission(interaction, command) {
  const required = command?.data?.toJSON?.()?.default_member_permissions;
  if (!required) return true;
  try {
    return Boolean(interaction.memberPermissions?.has?.(BigInt(required)));
  } catch {
    return false;
  }
}

function subcommandChoices(command) {
  const json = command?.data?.toJSON?.();
  const choices = [];
  for (const option of json?.options || []) {
    if (option.type === ApplicationCommandOptionType.Subcommand) {
      choices.push({
        label: option.name,
        description: String(option.description || "Abrir esta ação").slice(0, 100),
        value: `s|${option.name}`,
        group: null,
        sub: option.name,
        options: option.options || []
      });
    }
    if (option.type === ApplicationCommandOptionType.SubcommandGroup) {
      for (const sub of option.options || []) {
        if (sub.type !== ApplicationCommandOptionType.Subcommand) continue;
        choices.push({
          label: `${option.name} • ${sub.name}`.slice(0, 100),
          description: String(sub.description || option.description || "Abrir esta ação").slice(0, 100),
          value: `g|${option.name}|${sub.name}`,
          group: option.name,
          sub: sub.name,
          options: sub.options || []
        });
      }
    }
  }
  return choices;
}

function backRow(sessionId = null) {
  const row = new ActionRowBuilder();
  if (sessionId) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:cancel:${sessionId}`)
        .setLabel("Cancelar")
        .setEmoji("✖️")
        .setStyle(ButtonStyle.Secondary)
    );
  }
  row.addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:home`)
      .setLabel("Voltar às ferramentas")
      .setEmoji("↩️")
      .setStyle(ButtonStyle.Secondary)
  );
  return row;
}

function subcommandPayload(interaction, session, command) {
  const tool = getStaffTool(session.commandName);
  const choices = subcommandChoices(command);
  const embed = new EmbedBuilder()
    .setColor(color(interaction.guildId))
    .setTitle(`${tool?.emoji || "🧰"}・${tool?.label || session.commandName}`)
    .setDescription("Escolha o que deseja fazer. O Nexora vai pedir apenas os campos necessários para essa ação.");

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:sub:${session.id}`)
    .setPlaceholder("Escolha uma ação")
    .addOptions(choices.slice(0, 25).map(choice => ({
      label: choice.label,
      value: choice.value,
      description: choice.description
    })));

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu), backRow(session.id)]
  };
}

function optionTypeLabel(type) {
  return ({
    [ApplicationCommandOptionType.String]: "texto",
    [ApplicationCommandOptionType.Integer]: "número inteiro",
    [ApplicationCommandOptionType.Number]: "número",
    [ApplicationCommandOptionType.Boolean]: "sim/não",
    [ApplicationCommandOptionType.User]: "usuário",
    [ApplicationCommandOptionType.Channel]: "canal",
    [ApplicationCommandOptionType.Role]: "cargo",
    [ApplicationCommandOptionType.Mentionable]: "usuário/cargo"
  })[type] || "valor";
}

function progressEmbed(interaction, session, option) {
  const tool = getStaffTool(session.commandName);
  const current = Math.min(session.index + 1, session.optionDefs.length);
  return new EmbedBuilder()
    .setColor(color(interaction.guildId))
    .setTitle(`${tool?.emoji || "🧰"}・${tool?.label || session.commandName}`)
    .setDescription([
      `**Passo ${current}/${Math.max(1, session.optionDefs.length)}**`,
      `Informe **${option.name}** (${optionTypeLabel(option.type)}).`,
      option.description ? `> ${option.description}` : null,
      option.required ? "🔴 Campo obrigatório" : "⚪ Campo opcional"
    ].filter(Boolean).join("\n"));
}

function optionalSkipRow(session) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:skip:${session.id}`)
      .setLabel("Pular campo opcional")
      .setEmoji("⏭️")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:cancel:${session.id}`)
      .setLabel("Cancelar")
      .setStyle(ButtonStyle.Danger)
  );
}

function selectPayload(interaction, session, option) {
  const common = `${PREFIX}:value:${session.id}`;
  let component;

  if (option.type === ApplicationCommandOptionType.User) {
    component = new UserSelectMenuBuilder()
      .setCustomId(common)
      .setPlaceholder(option.description?.slice(0, 100) || "Selecione um usuário")
      .setMinValues(1)
      .setMaxValues(1);
  } else if (option.type === ApplicationCommandOptionType.Role) {
    component = new RoleSelectMenuBuilder()
      .setCustomId(common)
      .setPlaceholder(option.description?.slice(0, 100) || "Selecione um cargo")
      .setMinValues(1)
      .setMaxValues(1);
  } else if (option.type === ApplicationCommandOptionType.Channel) {
    component = new ChannelSelectMenuBuilder()
      .setCustomId(common)
      .setPlaceholder(option.description?.slice(0, 100) || "Selecione um canal")
      .setMinValues(1)
      .setMaxValues(1);
    if (Array.isArray(option.channel_types) && option.channel_types.length) {
      component.setChannelTypes(...option.channel_types);
    }
  } else if (option.type === ApplicationCommandOptionType.Mentionable) {
    component = new MentionableSelectMenuBuilder()
      .setCustomId(common)
      .setPlaceholder(option.description?.slice(0, 100) || "Selecione um usuário ou cargo")
      .setMinValues(1)
      .setMaxValues(1);
  } else {
    const choices = option.type === ApplicationCommandOptionType.Boolean
      ? [
          { label: "Sim", value: "true", emoji: "✅" },
          { label: "Não", value: "false", emoji: "❌" }
        ]
      : (option.choices || []).map(choice => ({
          label: String(choice.name).slice(0, 100),
          value: String(choice.value).slice(0, 100)
        }));

    component = new StringSelectMenuBuilder()
      .setCustomId(common)
      .setPlaceholder(option.description?.slice(0, 100) || "Escolha uma opção")
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(choices.slice(0, 25));
  }

  const rows = [new ActionRowBuilder().addComponents(component)];
  if (!option.required) rows.push(optionalSkipRow(session));
  else rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:cancel:${session.id}`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
  ));

  return { embeds: [progressEmbed(interaction, session, option)], components: rows };
}

function shouldUseSelect(option) {
  if ([
    ApplicationCommandOptionType.User,
    ApplicationCommandOptionType.Role,
    ApplicationCommandOptionType.Channel,
    ApplicationCommandOptionType.Mentionable,
    ApplicationCommandOptionType.Boolean
  ].includes(option.type)) return true;
  return Array.isArray(option.choices) && option.choices.length > 0;
}

function textModal(session) {
  const batch = [];
  for (let idx = session.index; idx < session.optionDefs.length && batch.length < 5; idx += 1) {
    const candidate = session.optionDefs[idx];
    if (candidate.type === ApplicationCommandOptionType.Attachment || shouldUseSelect(candidate)) break;
    batch.push({ index: idx, option: candidate });
  }

  if (!batch.length) return null;
  session.modalBatch = batch.map(item => item.index);

  const first = batch[0].option;
  const modal = new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:${session.id}`)
    .setTitle(batch.length > 1 ? "Preencha os dados" : `Informe ${first.name}`.slice(0, 45));

  for (let pos = 0; pos < batch.length; pos += 1) {
    const option = batch[pos].option;
    const isLongText = option.type === ApplicationCommandOptionType.String && Number(option.max_length || 0) > 180;
    const input = new TextInputBuilder()
      .setCustomId(`value_${pos}`)
      .setLabel(String(option.description || option.name).slice(0, 45))
      .setStyle(isLongText ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(Boolean(option.required));

    if (option.type === ApplicationCommandOptionType.String) {
      if (Number.isInteger(option.min_length)) input.setMinLength(option.min_length);
      if (Number.isInteger(option.max_length)) input.setMaxLength(Math.min(4000, option.max_length));
    } else {
      input.setPlaceholder("Digite um número");
      input.setMaxLength(30);
    }

    modal.addComponents(new ActionRowBuilder().addComponents(input));
  }

  return modal;
}

function normalizePrimitive(option, raw) {
  const text = String(raw ?? "").trim();
  if (!text && !option.required) return null;
  if (!text && option.required) throw new Error("Este campo é obrigatório.");

  if (option.type === ApplicationCommandOptionType.String) return text;

  if (option.type === ApplicationCommandOptionType.Integer) {
    if (!/^-?\d+$/.test(text)) throw new Error("Digite um número inteiro válido.");
    const value = Number(text);
    if (!Number.isSafeInteger(value)) throw new Error("O número informado é inválido.");
    if (option.min_value !== undefined && value < option.min_value) throw new Error(`O valor mínimo é ${option.min_value}.`);
    if (option.max_value !== undefined && value > option.max_value) throw new Error(`O valor máximo é ${option.max_value}.`);
    return value;
  }

  if (option.type === ApplicationCommandOptionType.Number) {
    const value = Number(text.replace(",", "."));
    if (!Number.isFinite(value)) throw new Error("Digite um número válido.");
    if (option.min_value !== undefined && value < option.min_value) throw new Error(`O valor mínimo é ${option.min_value}.`);
    if (option.max_value !== undefined && value > option.max_value) throw new Error(`O valor máximo é ${option.max_value}.`);
    return value;
  }

  return text;
}

function optionRecordFromSelect(interaction, option) {
  const id = interaction.values?.[0];
  if (!id) return null;

  if (option.type === ApplicationCommandOptionType.User) {
    return {
      type: option.type,
      value: id,
      user: interaction.users?.get?.(id) || interaction.client.users.cache.get(id) || null,
      member: interaction.members?.get?.(id) || interaction.guild?.members?.cache?.get(id) || null
    };
  }
  if (option.type === ApplicationCommandOptionType.Role) {
    return { type: option.type, value: id, role: interaction.roles?.get?.(id) || interaction.guild?.roles?.cache?.get(id) || null };
  }
  if (option.type === ApplicationCommandOptionType.Channel) {
    return { type: option.type, value: id, channel: interaction.channels?.get?.(id) || interaction.guild?.channels?.cache?.get(id) || null };
  }
  if (option.type === ApplicationCommandOptionType.Mentionable) {
    const user = interaction.users?.get?.(id) || null;
    const role = interaction.roles?.get?.(id) || null;
    const member = interaction.members?.get?.(id) || null;
    return { type: option.type, value: id, mentionable: user || role || member || null, user, role, member };
  }
  if (option.type === ApplicationCommandOptionType.Boolean) {
    return { type: option.type, value: id === "true" };
  }
  if (option.type === ApplicationCommandOptionType.Integer) {
    return { type: option.type, value: Number(id) };
  }
  if (option.type === ApplicationCommandOptionType.Number) {
    return { type: option.type, value: Number(id) };
  }
  return { type: option.type, value: id };
}

function optionApi(session) {
  const read = name => session.values[String(name)] || null;
  const value = name => read(name)?.value ?? null;
  const required = (name, result, must) => {
    if (must && (result === null || result === undefined)) throw new Error(`Opção obrigatória ausente: ${name}`);
    return result;
  };

  return {
    getSubcommand(must = true) {
      return required("subcommand", session.subcommandName, must);
    },
    getSubcommandGroup(must = true) {
      return required("subcommandGroup", session.groupName, must);
    },
    getString(name, must = false) {
      const v = value(name);
      return required(name, v === null ? null : String(v), must);
    },
    getInteger(name, must = false) {
      const v = value(name);
      return required(name, v === null ? null : Number(v), must);
    },
    getNumber(name, must = false) {
      const v = value(name);
      return required(name, v === null ? null : Number(v), must);
    },
    getBoolean(name, must = false) {
      const v = value(name);
      return required(name, v === null ? null : Boolean(v), must);
    },
    getUser(name, must = false) {
      return required(name, read(name)?.user || null, must);
    },
    getMember(name) {
      return read(name)?.member || null;
    },
    getRole(name, must = false) {
      return required(name, read(name)?.role || null, must);
    },
    getChannel(name, must = false) {
      return required(name, read(name)?.channel || null, must);
    },
    getMentionable(name, must = false) {
      return required(name, read(name)?.mentionable || null, must);
    },
    getAttachment(name, must = false) {
      return required(name, read(name)?.attachment || null, must);
    },
    get(name, must = false) {
      const row = read(name);
      if (!row) return required(name, null, must);
      return { name, type: row.type, value: row.value };
    }
  };
}

function commandInteractionProxy(interaction, session) {
  const options = optionApi(session);
  return new Proxy(interaction, {
    get(target, property) {
      if (property === "commandName") return session.commandName;
      if (property === "options") return options;
      if (property === "isChatInputCommand") return () => true;
      const current = Reflect.get(target, property, target);
      return typeof current === "function" ? current.bind(target) : current;
    }
  });
}

async function runSession(interaction, session) {
  const command = interaction.client.commands.get(session.commandName);
  sessions.delete(session.id);
  if (!command?.execute) {
    return interaction.reply(ephemeral({ content: "❌ Essa ferramenta não está disponível nesta versão do bot." }));
  }
  const proxy = commandInteractionProxy(interaction, session);
  return command.execute(proxy);
}

async function promptNext(interaction, session) {
  while (session.index < session.optionDefs.length) {
    const option = session.optionDefs[session.index];
    if (option.type === ApplicationCommandOptionType.Attachment) {
      sessions.delete(session.id);
      return interaction.reply(ephemeral({
        content: "⚠️ Essa ação exige um anexo e ainda precisa ser usada pelo comando direto. Ela não foi removida do menu público quando anexos são necessários."
      }));
    }

    if (shouldUseSelect(option)) {
      const payload = selectPayload(interaction, session, option);
      if (interaction.isModalSubmit?.()) return interaction.reply(ephemeral(payload));
      return interaction.update(payload);
    }

    const modal = textModal(session);
    if (!modal) {
      sessions.delete(session.id);
      return interaction.reply(ephemeral({ content: "❌ Não foi possível abrir essa etapa do assistente." }));
    }
    return interaction.showModal(modal);
  }

  return runSession(interaction, session);
}

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply(ephemeral({ content: "❌ Use este comando dentro de um servidor." }));
  }
  if (!canManage(interaction.member)) {
    return interaction.reply(ephemeral({ content: "❌ Esta central é exclusiva da Staff administrativa." }));
  }
  if (interaction.isButton?.()) {
    return interaction.update(toolHome(interaction));
  }
  return interaction.reply(ephemeral(toolHome(interaction)));
}

async function handleSelectMenu(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;
  if (!interaction.guild || !canManage(interaction.member)) {
    await interaction.reply(ephemeral({ content: "❌ Esta central é exclusiva da Staff administrativa." })).catch(() => null);
    return true;
  }

  if (id === `${PREFIX}:tool`) {
    const commandName = interaction.values?.[0];
    const tool = getStaffTool(commandName);
    const command = interaction.client.commands.get(commandName);
    if (!tool || !command?.execute || !command?.data?.toJSON) {
      await interaction.reply(ephemeral({ content: "❌ Essa ferramenta não está disponível." })).catch(() => null);
      return true;
    }
    if (!hasOriginalCommandPermission(interaction, command)) {
      await interaction.reply(ephemeral({ content: "⛔ Você faz parte da Staff, mas não possui a permissão do Discord exigida por essa ferramenta." })).catch(() => null);
      return true;
    }

    const session = createSession(interaction, commandName);
    const choices = subcommandChoices(command);
    if (choices.length) {
      await interaction.update(subcommandPayload(interaction, session, command));
      return true;
    }

    const json = command.data.toJSON();
    session.optionDefs = (json.options || []).filter(option => ![
      ApplicationCommandOptionType.Subcommand,
      ApplicationCommandOptionType.SubcommandGroup
    ].includes(option.type));
    session.index = 0;

    if (!session.optionDefs.length) {
      await runSession(interaction, session);
      return true;
    }

    await promptNext(interaction, session);
    return true;
  }

  if (id.startsWith(`${PREFIX}:sub:`)) {
    const session = getSession(interaction, id.split(":")[2]);
    if (!session) {
      await interaction.reply(ephemeral({ content: "⌛ Esse assistente expirou. Use `/staff` novamente." })).catch(() => null);
      return true;
    }
    const command = interaction.client.commands.get(session.commandName);
    const selected = interaction.values?.[0] || "";
    const choice = subcommandChoices(command).find(item => item.value === selected);
    if (!choice) {
      await interaction.reply(ephemeral({ content: "❌ Ação inválida." })).catch(() => null);
      return true;
    }
    session.groupName = choice.group;
    session.subcommandName = choice.sub;
    session.optionDefs = choice.options || [];
    session.index = 0;
    await promptNext(interaction, session);
    return true;
  }

  if (id.startsWith(`${PREFIX}:value:`)) {
    const session = getSession(interaction, id.split(":")[2]);
    if (!session) {
      await interaction.reply(ephemeral({ content: "⌛ Esse assistente expirou. Use `/staff` novamente." })).catch(() => null);
      return true;
    }
    const option = session.optionDefs[session.index];
    if (!option) {
      await runSession(interaction, session);
      return true;
    }
    session.values[option.name] = optionRecordFromSelect(interaction, option);
    session.index += 1;
    await promptNext(interaction, session);
    return true;
  }

  return false;
}

async function handleButton(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:`)) return false;
  if (!interaction.guild || !canManage(interaction.member)) {
    await interaction.reply(ephemeral({ content: "❌ Esta central é exclusiva da Staff administrativa." })).catch(() => null);
    return true;
  }

  if (id === `${PREFIX}:home`) {
    await interaction.update(toolHome(interaction));
    return true;
  }

  if (id.startsWith(`${PREFIX}:cancel:`)) {
    const sessionId = id.split(":")[2];
    sessions.delete(sessionId);
    await interaction.update(toolHome(interaction));
    return true;
  }

  if (id.startsWith(`${PREFIX}:skip:`)) {
    const session = getSession(interaction, id.split(":")[2]);
    if (!session) {
      await interaction.reply(ephemeral({ content: "⌛ Esse assistente expirou. Use `/staff` novamente." })).catch(() => null);
      return true;
    }
    const option = session.optionDefs[session.index];
    if (!option || option.required) {
      await interaction.reply(ephemeral({ content: "❌ Esse campo não pode ser pulado." })).catch(() => null);
      return true;
    }
    session.values[option.name] = { type: option.type, value: null };
    session.index += 1;
    await promptNext(interaction, session);
    return true;
  }

  return false;
}

async function handleModal(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith(`${PREFIX}:modal:`)) return false;
  if (!interaction.guild || !canManage(interaction.member)) {
    await interaction.reply(ephemeral({ content: "❌ Esta central é exclusiva da Staff administrativa." })).catch(() => null);
    return true;
  }

  const session = getSession(interaction, id.split(":")[2]);
  if (!session) {
    await interaction.reply(ephemeral({ content: "⌛ Esse assistente expirou. Use `/staff` novamente." })).catch(() => null);
    return true;
  }

  const batchIndexes = Array.isArray(session.modalBatch) && session.modalBatch.length
    ? [...session.modalBatch]
    : [session.index];

  try {
    for (let pos = 0; pos < batchIndexes.length; pos += 1) {
      const optionIndex = batchIndexes[pos];
      const option = session.optionDefs[optionIndex];
      if (!option) continue;
      const raw = interaction.fields.getTextInputValue(`value_${pos}`);
      const normalized = normalizePrimitive(option, raw);
      session.values[option.name] = { type: option.type, value: normalized };
    }
    session.index = Math.max(...batchIndexes) + 1;
    session.modalBatch = null;
    await promptNext(interaction, session);
  } catch (error) {
    await interaction.reply(ephemeral({
      content: `❌ ${error.message}\nUse **/staff** novamente para refazer essa ação.`
    })).catch(() => null);
    sessions.delete(session.id);
  }

  return true;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("staff")
    .setDescription("Abre as ferramentas administrativas em um único painel.")
    .setDMPermission(false),
  execute,
  handleSelectMenu,
  handleButton,
  handleModal,
  skipGlobalLog: true
};
