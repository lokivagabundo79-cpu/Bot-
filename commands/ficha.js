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
  ChannelType,
  ForumLayoutType,
  SortOrderType,
  MessageFlags,
  PermissionFlagsBits
} = require("discord.js");

const coreDb = require("../database");
const forumDb = require("../systems/ficha-forum/database");
const characterDb = require("../systems/characters/database");
const { canManage, hasNexoraPermission } = require("../utils/permissions");
const { sendDecisionDM } = require("../utils/dm");
const { sendLog } = require("../utils/logs");
const {
  getGuildConfig,
  getChannelId,
  getRoleId,
  updateGuildConfig,
  hexToInt
} = require("../utils/guild-customization");
const { findEquivalentChannel } = require("../utils/resource-resolver");

const PREFIX = "ficha";
const APPROVED_ROLE_ID = null;
const PENDING_ROLE_ID = null;
const CLASS_ROLE_IDS = [
  null,
  null,
  null
];

const STATUS_TAGS = Object.freeze({
  approved: "✅ Aprovado",
  rejected: "❌ Negado",
  waiting: "🕐 Esperando",
  review: "🔎 Precisa de revisão"
});

const creationDrafts = new Map();
const DRAFT_TTL = 2 * 60 * 60 * 1000; // 2 horas entre as etapas, para dar tempo de escrever
const PERSONALITY_PART_MAX = 2000;
const LORE_PART_MAX = 3900;
const DEFAULT_WHITELIST_FORUM_ID = null;
const DEFAULT_PERSONAGENS_RP_FORUM_ID = null;

function canReviewWhitelist(member) {
  return canManage(member) || hasNexoraPermission(member, "approvals.manage");
}

function draftKey(interaction) {
  return `${interaction.guildId}:${interaction.user.id}`;
}

function putDraft(interaction, value) {
  creationDrafts.set(draftKey(interaction), {
    ...value,
    createdAt: Date.now()
  });
}

function getDraft(interaction) {
  const key = draftKey(interaction);
  const draft = creationDrafts.get(key);
  if (!draft) return null;
  if (Date.now() - Number(draft.createdAt || 0) > DRAFT_TTL) {
    creationDrafts.delete(key);
    return null;
  }
  return draft;
}

function dropDraft(interaction) {
  creationDrafts.delete(draftKey(interaction));
}

function takeDraft(interaction) {
  const draft = getDraft(interaction);
  if (draft) dropDraft(interaction);
  return draft;
}

function statusMeta(status) {
  const map = {
    waiting: { label: "🕐 Esperando", color: 0xFEE75C },
    review: { label: "🔎 Precisa de revisão", color: 0x5865F2 },
    approved: { label: "✅ Aprovado", color: 0x57F287 },
    rejected: { label: "❌ Negado", color: 0xED4245 },
    deleted: { label: "🗑️ Excluída", color: 0x747F8D }
  };
  return map[status] || map.waiting;
}

function clean(value, max = null) {
  const text = String(value ?? "").trim();
  return max == null ? text : text.slice(0, max);
}

function safeThreadName(value) {
  return clean(value, 100)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ") || "Ficha sem nome";
}

function normalizeImageUrl(value) {
  const text = clean(value, 1000);
  if (!text) return "";
  try {
    const url = new URL(text);
    if (!/^https?:$/.test(url.protocol)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function joinParts(part1, part2) {
  return [clean(part1), clean(part2)].filter(Boolean).join("\n\n");
}

function splitForForm(value, partMax) {
  const text = clean(value);
  if (!text) return ["", ""];
  if (text.length <= partMax) return [text, ""];
  const first = text.slice(0, partMax);
  const second = text.slice(partMax).trimStart().slice(0, partMax);
  return [first, second];
}

function splitForEmbeds(value, maxLength = 4090) {
  const text = clean(value);
  if (!text) return ["Não informado."];
  const chunks = [];
  let remaining = text;
  while (remaining.length > maxLength) {
    let cut = remaining.lastIndexOf("\n", maxLength);
    if (cut < Math.floor(maxLength * 0.6)) cut = remaining.lastIndexOf(" ", maxLength);
    if (cut < Math.floor(maxLength * 0.6)) cut = maxLength;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function approvedRoleId(guildId) {
  return getRoleId(guildId, "approved", APPROVED_ROLE_ID);
}

function pendingRoleId(guildId) {
  return getRoleId(guildId, "pending", PENDING_ROLE_ID);
}

function firstYearRoleId(guildId) {
  return getRoleId(guildId, "year_1", APPROVED_ROLE_ID);
}

function classRoleIds(guildId) {
  return [
    getRoleId(guildId, "class_1a", CLASS_ROLE_IDS[0]),
    getRoleId(guildId, "class_1b", CLASS_ROLE_IDS[1]),
    getRoleId(guildId, "class_1c", CLASS_ROLE_IDS[2])
  ].filter(Boolean);
}

async function getMember(guild, userId) {
  return guild.members.cache.get(userId) ||
    await guild.members.fetch(userId).catch(() => null);
}

function chooseSmallestClass(guild) {
  const roles = classRoleIds(guild.id)
    .map(id => guild.roles.cache.get(id))
    .filter(Boolean);
  if (!roles.length) return null;
  const min = Math.min(...roles.map(role => role.members.size));
  const candidates = roles.filter(role => role.members.size === min);
  return candidates[Math.floor(Math.random() * candidates.length)] || null;
}

async function setPendingRoles(guild, userId) {
  const member = await getMember(guild, userId);
  if (!member) return false;

  const pending = guild.roles.cache.get(pendingRoleId(guild.id));
  const approved = guild.roles.cache.get(approvedRoleId(guild.id));
  const firstYear = guild.roles.cache.get(firstYearRoleId(guild.id));

  if (pending) await member.roles.add(pending, "Ficha aguardando análise").catch(() => null);
  if (approved && member.roles.cache.has(approved.id)) {
    await member.roles.remove(approved, "Ficha voltou para análise").catch(() => null);
  }
  if (firstYear && firstYear.id !== approved?.id && member.roles.cache.has(firstYear.id)) {
    await member.roles.remove(firstYear, "Ficha voltou para análise").catch(() => null);
  }
  for (const roleId of classRoleIds(guild.id)) {
    if (member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, "Ficha voltou para análise").catch(() => null);
    }
  }
  return true;
}

async function setApprovedRoles(guild, userId) {
  const member = await getMember(guild, userId);
  if (!member) return { ok: false, classRoleId: null };

  const pending = guild.roles.cache.get(pendingRoleId(guild.id));
  const approved = guild.roles.cache.get(approvedRoleId(guild.id));
  const firstYear = guild.roles.cache.get(firstYearRoleId(guild.id));

  if (approved) await member.roles.add(approved, "Ficha aprovada").catch(() => null);
  if (firstYear && firstYear.id !== approved?.id) {
    await member.roles.add(firstYear, "Entrada no 1º ano após aprovação").catch(() => null);
  }
  if (pending && member.roles.cache.has(pending.id)) {
    await member.roles.remove(pending, "Ficha aprovada").catch(() => null);
  }

  let classRoleId = classRoleIds(guild.id).find(id => member.roles.cache.has(id)) || null;
  if (!classRoleId) {
    const selected = chooseSmallestClass(guild);
    if (selected) {
      await member.roles.add(selected, "Distribuição automática de turma").catch(() => null);
      classRoleId = selected.id;
    }
  }
  return { ok: true, classRoleId };
}

async function setRejectedRoles(guild, userId) {
  const member = await getMember(guild, userId);
  if (!member) return false;
  const pending = guild.roles.cache.get(pendingRoleId(guild.id));
  const approved = guild.roles.cache.get(approvedRoleId(guild.id));
  const firstYear = guild.roles.cache.get(firstYearRoleId(guild.id));

  if (pending && member.roles.cache.has(pending.id)) {
    await member.roles.remove(pending, "Ficha negada").catch(() => null);
  }
  if (approved && member.roles.cache.has(approved.id)) {
    await member.roles.remove(approved, "Ficha negada").catch(() => null);
  }
  if (firstYear && firstYear.id !== approved?.id && member.roles.cache.has(firstYear.id)) {
    await member.roles.remove(firstYear, "Ficha negada").catch(() => null);
  }
  for (const roleId of classRoleIds(guild.id)) {
    if (member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, "Ficha negada").catch(() => null);
    }
  }
  return true;
}

function buildRawText(record) {
  return [
    "FICHA DE PERSONAGEM",
    `Nome: ${record.character_name}`,
    `Idade / nascimento do personagem: ${record.age_text || "Não informado"}`,
    `Idade / faixa etária no Roblox: ${record.roblox_age_text || "Não informado"}`,
    `Categoria / turma: ${record.category_text || "Não informado"}`,
    "",
    "Personalidade:",
    record.personality || "Não informado",
    "",
    "História:",
    record.lore || "Não informado",
    record.image_url ? `\nAnexo da ficha: ${record.image_url}` : ""
  ].join("\n").trim();
}

function characterParsed(record) {
  return {
    character_name: record.character_name,
    age: record.age_text || "",
    personality: record.personality || "",
    history: record.lore || "",
    current_context: "",
    skills: "",
    weaknesses: "",
    relationships: "",
    affiliations: record.category_text || "",
    goals: "",
    extra: [
      record.category_text ? `Categoria/Turma: ${record.category_text}` : "",
      record.roblox_age_text ? `Idade/Faixa etária no Roblox: ${record.roblox_age_text}` : "",
      record.image_url ? `Imagem: ${record.image_url}` : ""
    ].filter(Boolean).join("\n")
  };
}

function syncCharacterDb(record, starterMessage = null) {
  characterDb.upsertSource({
    guildId: record.guild_id,
    userId: record.user_id,
    sourceChannelId: starterMessage?.channel?.parentId || getChannelId(record.guild_id, "characters", starterMessage?.channel?.parentId || ""),
    sourceThreadId: record.thread_id,
    sourceMessageId: record.starter_message_id,
    threadName: record.character_name,
    rawText: buildRawText(record),
    parsed: characterParsed(record),
    status: "synced",
    sourceCreatedAt: starterMessage?.createdTimestamp || Date.now(),
    sourceEditedAt: starterMessage?.editedTimestamp || null
  });
}

function buildPostEmbeds(guildId, record, owner, { imageReference = null } = {}) {
  const cfg = getGuildConfig(guildId);
  const meta = statusMeta(record.status);
  const color = record.status === "waiting" ? hexToInt(cfg.theme.primary, meta.color) : meta.color;
  const personalityLength = clean(record.personality).length;
  const loreLength = clean(record.lore).length;

  const main = new EmbedBuilder()
    .setColor(color)
    .setTitle(`📜・${clean(record.character_name, 240)}`)
    .setDescription(`Ficha de personagem enviada para **${cfg.identity.schoolName || cfg.identity.brandName}**.`)
    .addFields(
      { name: "👤 Autor", value: owner ? `${owner}` : `<@${record.user_id}>`, inline: true },
      { name: "📌 Status", value: meta.label, inline: true },
      { name: "🎂 Idade / nascimento do personagem", value: clean(record.age_text || "Não informado", 1024), inline: true },
      { name: "🎮 Idade / faixa etária no Roblox", value: clean(record.roblox_age_text || "Não informado", 1024), inline: true },
      { name: "🎭 Categoria / turma", value: clean(record.category_text || "Não informado", 1024), inline: false },
      { name: "🧠 Personalidade", value: `${personalityLength.toLocaleString("pt-BR")} caracteres • conteúdo completo logo abaixo.`, inline: true },
      { name: "📖 História / Lore", value: `${loreLength.toLocaleString("pt-BR")} caracteres • conteúdo completo logo abaixo.`, inline: true }
    )
    .setFooter({ text: cfg.identity.footer || `${cfg.identity.brandName} • Fichas` })
    .setTimestamp(Number(record.updated_at || Date.now()));

  if (record.review_reason && record.status === "review") {
    main.addFields({ name: "🔎 Alteração solicitada", value: clean(record.review_reason, 1024) });
  }

  if (owner?.displayAvatarURL) {
    main.setAuthor({
      name: owner.globalName || owner.username || "Jogador",
      iconURL: owner.displayAvatarURL({ size: 128 })
    });
  }

  const image = imageReference || record.image_url;
  if (image) main.setImage(image);
  return [main];
}

function detailPayloads(guildId, record) {
  const cfg = getGuildConfig(guildId);
  const meta = statusMeta(record.status);
  const color = record.status === "waiting" ? hexToInt(cfg.theme.primary, meta.color) : meta.color;

  const personality = new EmbedBuilder()
    .setColor(color)
    .setTitle("🧠・PERSONALIDADE")
    .setDescription(clean(record.personality || "Não informado.", 4096))
    .setFooter({ text: `Limite: até ${(PERSONALITY_PART_MAX * 2).toLocaleString("pt-BR")} caracteres` });

  const loreChunks = splitForEmbeds(record.lore || "Nenhuma lore informada.", 4090).slice(0, 2);
  const lore = loreChunks.map((chunk, index) => new EmbedBuilder()
    .setColor(color)
    .setTitle(loreChunks.length > 1 ? `📖・HISTÓRIA / LORE • PARTE ${index + 1}/${loreChunks.length}` : "📖・HISTÓRIA / LORE")
    .setDescription(chunk)
    .setFooter({ text: `Limite: até ${(LORE_PART_MAX * 2).toLocaleString("pt-BR")} caracteres` }));

  return { personality, lore };
}

function actionRows(threadId) {
  const id = String(threadId);
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:edit:${id}`).setLabel("Editar minha ficha").setEmoji("✏️").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`${PREFIX}:approve:${id}`).setLabel("Aprovar").setEmoji("✅").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`${PREFIX}:review:${id}`).setLabel("Pedir alteração").setEmoji("🔎").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`${PREFIX}:reject:${id}`).setLabel("Negar").setEmoji("❌").setStyle(ButtonStyle.Danger)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:delete_ask:${id}`).setLabel("Excluir ficha").setEmoji("🗑️").setStyle(ButtonStyle.Secondary)
    )
  ];
}

function staffRows(guildId, threadId, record = null) {
  const id = String(threadId);
  const claimedBy=record?.claimed_by ? String(record.claimed_by) : '';
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX}:claim:${id}`).setLabel(claimedBy ? "Assumida" : "Assumir").setEmoji("🙋").setStyle(ButtonStyle.Secondary).setDisabled(Boolean(claimedBy)),
      new ButtonBuilder().setCustomId(`${PREFIX}:approve:${id}`).setLabel("Aprovar").setEmoji("✅").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`${PREFIX}:review:${id}`).setLabel("Revisão").setEmoji("🔎").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`${PREFIX}:reject:${id}`).setLabel("Negar").setEmoji("❌").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Abrir ficha").setEmoji("📜").setURL(`https://discord.com/channels/${guildId}/${id}`)
    )
  ];
}

function editPanelRows(threadId) {
  const id = String(threadId);
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:edit_basic:${id}`).setLabel("Dados básicos").setEmoji("🪪").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX}:edit_personality:${id}`).setLabel("Personalidade").setEmoji("🧠").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${PREFIX}:edit_lore:${id}`).setLabel("Lore").setEmoji("📖").setStyle(ButtonStyle.Primary)
  )];
}

function formInput(customId, label, value = "", { paragraph = false, maxLength = 100, placeholder = "", required = true } = {}) {
  const component = new TextInputBuilder()
    .setCustomId(customId)
    .setLabel(clean(label, 45))
    .setStyle(paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(required)
    .setMaxLength(maxLength);
  if (value) component.setValue(clean(value, maxLength));
  if (placeholder) component.setPlaceholder(clean(placeholder, 100));
  return new ActionRowBuilder().addComponents(component);
}

function createFormModal() {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:create_step1`)
    .setTitle("Ficha 1/3 • Quem é seu personagem?")
    .addComponents(
      formInput("character_name", "Nome do personagem", "", { maxLength: 100, placeholder: "Ex.: Loki Yeager" }),
      formInput("age_text", "Quantos anos ele tem?", "", { maxLength: 120, placeholder: "Ex.: 17 anos" }),
      formInput("roblox_age_text", "Sua faixa etária no Roblox", "", { maxLength: 50, placeholder: "Ex.: 13+, 17+ ou 18+ (igual ao Roblox)" }),
      formInput("category_text", "Turma ou categoria do personagem", "", { maxLength: 160, placeholder: "Ex.: Estudante, 1º ano / Delinquente, 2º ano" })
    );
}

function createPersonalityModal() {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:create_step2`)
    .setTitle("Ficha 2/3 • Como ele é?")
    .addComponents(
      formInput("personality_part1", "Descreva o jeito dele (obrigatório)", "", {
        paragraph: true, maxLength: PERSONALITY_PART_MAX,
        placeholder: "Ex.: É tímido, gosta de música e protege os amigos."
      }),
      formInput("personality_part2", "Se faltar espaço, continue aqui", "", {
        paragraph: true, maxLength: PERSONALITY_PART_MAX,
        placeholder: "Opcional! Deixe vazio se já terminou acima.", required: false
      })
    );
}

function createLoreModal() {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:create_step3`)
    .setTitle("Ficha 3/3 • História do personagem")
    .addComponents(
      formInput("lore_part1", "Conte a história dele (obrigatório)", "", {
        paragraph: true, maxLength: LORE_PART_MAX,
        placeholder: "Ex.: Cresceu em outra cidade e veio estudar aqui."
      }),
      formInput("lore_part2", "Se faltar espaço, continue aqui", "", {
        paragraph: true, maxLength: LORE_PART_MAX,
        placeholder: "Opcional! Deixe vazio se já terminou acima.", required: false
      })
    );
}

function publicWhitelistUrl(guildId) {
  const explicit = String(process.env.NEXORA_PUBLIC_URL || '').trim().replace(/\/$/, '');
  const railway = String(process.env.RAILWAY_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  const base = explicit || (railway ? `https://${railway}` : '');
  const site = String(process.env.NEXORA_SITE_URL || '').trim().replace(/\/$/, '');
  if (site && /^https:\/\//i.test(site)) return `${site}/whitelist.html?guildId=${guildId}`;
  if (!base || !/^https:\/\//i.test(base)) return null;
  return `${base}/whitelist/${guildId}`;
}

function whitelistPanelPayload(guildId) {
  const cfg = getGuildConfig(guildId);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary))
    .setTitle("📜 WHITELIST • CRIE SEU PERSONAGEM")
    .setDescription([
      "**Quer participar do RP?** É só criar uma ficha sobre seu personagem!",
      "Você vai preencher **3 formulários**, um de cada vez:",
      "",
      "**1️⃣ Quem é ele?**",
      "Nome, idade, faixa etária da sua conta Roblox e turma.",
      "",
      "**2️⃣ Como ele é?**",
      "Conte a personalidade: o que ele gosta, como age e quais são seus defeitos.",
      "",
      "**3️⃣ Qual é a história dele?**",
      "Conte de onde veio, o que viveu e por que está na escola.",
      "",
      "✅ **Clique em Enviar a cada etapa para continuar.**",
      "A ficha só vai para a Staff depois da **etapa 3**.",
      "🌐 **Prefere pelo navegador?** Use o botão Fazer pelo site.",
      "Depois é só aguardar a resposta!",
      "",
      "❓ Não sabe o que escrever? Clique em **Como preencher?** para ver exemplos."
    ].join("\n"))
    .setFooter({ text: cfg.identity.footer || "Nexora • Whitelist passo a passo" });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:start`)
      .setLabel("Começar minha ficha")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:guide`)
      .setLabel("Como preencher?")
      .setEmoji("❓")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:my_card`)
      .setLabel("Minha ficha")
      .setEmoji("📜")
      .setStyle(ButtonStyle.Secondary)
  );
  const webUrl = publicWhitelistUrl(guildId);
  if (webUrl) row.addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Fazer pelo site').setEmoji('🌐').setURL(webUrl)
  );

  return { embeds: [embed], components: [row] };
}

function whitelistGuidePayload() {
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle("❓ Como fazer minha whitelist?")
    .setDescription([
      "**É simples:** responda sobre um personagem inventado por você, não sobre sua vida real.",
      "",
      "**🪪 1/3 • Dados**",
      "• **Nome:** o nome que seu personagem terá no RP. Ex.: Hana Suzuki.",
      "• **Idade:** quantos anos o personagem tem. Ex.: 16 anos.",
      "• **Roblox:** a faixa etária que aparece na sua conta (13+, 17+ ou 18+). **Não invente.**",
      "• **Turma:** sua série/categoria no RP. Ex.: Estudante, 1º ano.",
      "",
      "**🧠 2/3 • Personalidade (jeito de ser)**",
      "Responda: ele é tímido ou extrovertido? O que gosta de fazer? Do que tem medo?",
      "*Exemplo: Hana é quieta no começo, mas faz amizade fácil. Gosta de desenhar e tem medo de ficar sozinha.*",
      "",
      "**📖 3/3 • História (lore)**",
      "Conte o passado: onde nasceu, o que aconteceu e como veio parar nesta escola.",
      "*Exemplo: Hana cresceu em Osaka. Mudou-se para outra cidade com a família e entrou na escola para conhecer pessoas novas.*",
      "",
      "**⚠️ Coisas importantes**",
      "• O campo **Continuação** é opcional. Se couber tudo no primeiro, deixe o segundo vazio.",
      "• Clique em **Enviar** no fim de cada formulário. Isso libera a próxima etapa.",
      "• **Só no final da etapa 3** sua ficha vai para a Staff analisar.",
      "• Se a Staff pedir uma correção, abra **Minha ficha** e use **Editar minha ficha**.",
      "• Se precisar escrever muito, pode preparar o texto antes e colar no formulário."
    ].join("\n"));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:start`)
      .setLabel("Entendi! Começar ficha")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:my_card`)
      .setLabel("Ver minha ficha")
      .setEmoji("📜")
      .setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row], flags: MessageFlags.Ephemeral };
}

async function beginCreation(interaction, { attachment = null, imageUrl = "" } = {}) {
  const forum = await resolveForum(interaction.guild);
  if (!forum) {
    return interaction.reply({
      content: "❌ O fórum de fichas ainda não está configurado. Peça para a Staff usar `/ficha configurar`.",
      flags: MessageFlags.Ephemeral
    });
  }

  let latest = forumDb.getLatestByUser(interaction.guildId, interaction.user.id);

  // Se o jogador apagou a postagem do fórum manualmente, o registro antigo pode
  // continuar como "waiting/review" no SQLite (por exemplo, se o bot estava
  // offline quando o post foi excluído). Antes de bloquear uma nova ficha,
  // confirme que a thread ainda existe no Discord e limpe registros órfãos.
  if (latest && ["waiting", "review"].includes(latest.status)) {
    let threadExists = Boolean(interaction.guild.channels.cache.get(latest.thread_id));

    if (!threadExists) {
      try {
        const channel = await interaction.guild.channels.fetch(latest.thread_id);
        threadExists = Boolean(channel?.isThread?.());
      } catch (error) {
        const code = Number(error?.code ?? error?.rawError?.code ?? 0);

        // 10003 = Unknown Channel. É o retorno normal para uma postagem/thread
        // que já foi apagada. Outros erros (ex.: falta de permissão) não devem
        // liberar uma nova ficha por engano.
        if (code === 10003) {
          threadExists = false;
        } else {
          console.warn(
            `⚠️ Não foi possível validar a ficha ${latest.thread_id} de ${interaction.user.id}:`,
            error?.message || error
          );
          threadExists = true;
        }
      }
    }

    if (!threadExists) {
      forumDb.markDeleted(interaction.guildId, latest.thread_id);
      characterDb.markDeleted(interaction.guildId, latest.starter_message_id);
      latest = forumDb.getLatestByUser(interaction.guildId, interaction.user.id);
    }
  }

  if (latest && ["waiting", "review"].includes(latest.status)) {
    return interaction.reply({
      content: [
        `⚠️ Você já possui uma ficha **${statusMeta(latest.status).label}**.`,
        `📜 **${latest.character_name}**`,
        `🔗 https://discord.com/channels/${interaction.guildId}/${latest.thread_id}`,
        "",
        latest.status === "review"
          ? "Abra sua ficha e clique em **Editar minha ficha** para corrigir o que a Staff pediu."
          : "Você já terminou as 3 etapas. Agora é só esperar a Staff analisar."
      ].join("\n"),
      flags: MessageFlags.Ephemeral
    });
  }

  putDraft(interaction, {
    attachment: attachment ? {
      url: attachment.url,
      name: attachment.name,
      size: attachment.size,
      contentType: attachment.contentType
    } : null,
    imageUrl: normalizeImageUrl(imageUrl)
  });

  return interaction.showModal(createFormModal());
}

function editBasicModal(record) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:edit_basic:${record.thread_id}`)
    .setTitle("Editar • Dados básicos")
    .addComponents(
      formInput("character_name", "Nome do personagem", record.character_name, { maxLength: 100 }),
      formInput("age_text", "Idade / nascimento do personagem", record.age_text, { maxLength: 120 }),
      formInput("roblox_age_text", "Idade / faixa etária no Roblox", record.roblox_age_text || "", { maxLength: 50, placeholder: "Ex.: 13+, 17+ ou 18+" }),
      formInput("category_text", "Categoria / turma", record.category_text, { maxLength: 160 })
    );
}

function editPersonalityModal(record) {
  const [part1, part2] = splitForForm(record.personality, PERSONALITY_PART_MAX);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:edit_personality:${record.thread_id}`)
    .setTitle("Editar • Personalidade")
    .addComponents(
      formInput("personality_part1", "Personalidade 1/2 • máx. 2000", part1, { paragraph: true, maxLength: PERSONALITY_PART_MAX }),
      formInput("personality_part2", "Personalidade 2/2 • máx. 2000", part2, { paragraph: true, maxLength: PERSONALITY_PART_MAX, required: false })
    );
}

function editLoreModal(record) {
  const [part1, part2] = splitForForm(record.lore, LORE_PART_MAX);
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:edit_lore:${record.thread_id}`)
    .setTitle("Editar • História / Lore")
    .addComponents(
      formInput("lore_part1", "Lore 1/2 • máx. 3900", part1, { paragraph: true, maxLength: LORE_PART_MAX }),
      formInput("lore_part2", "Lore 2/2 • máx. 3900", part2, { paragraph: true, maxLength: LORE_PART_MAX, required: false })
    );
}

function reasonModal(kind, threadId) {
  const isReview = kind === "review";
  return new ModalBuilder()
    .setCustomId(`${PREFIX}:modal:${kind}:${threadId}`)
    .setTitle(isReview ? "Solicitar alteração" : "Negar ficha")
    .addComponents(
      formInput("reason", isReview ? "O que precisa ser alterado?" : "Motivo da negativa", "", {
        paragraph: true,
        maxLength: 1500,
        placeholder: isReview ? "Ex.: corrija a data e desenvolva a lore..." : "Explique o motivo..."
      })
    );
}

async function ensureForumTags(forum) {
  const current = [...(forum.availableTags || [])];
  const names = new Set(current.map(tag => String(tag.name).toLowerCase()));
  const missing = Object.values(STATUS_TAGS).filter(name => !names.has(name.toLowerCase()));

  if (missing.length) {
    if (current.length + missing.length > 20) {
      throw new Error("O fórum já possui tags demais para adicionar as 4 tags de status.");
    }

    const tags = current.map(tag => ({
      id: tag.id,
      name: tag.name,
      moderated: Boolean(tag.moderated),
      emoji: tag.emoji || null
    }));

    for (const name of missing) tags.push({ name, moderated: true });
    await forum.setAvailableTags(tags, "Configuração automática do sistema de fichas");
  }

  if (typeof forum.setDefaultForumLayout === "function") {
    await forum.setDefaultForumLayout(ForumLayoutType.ListView, "Lista de fichas para análise").catch(() => null);
  }
  if (typeof forum.setDefaultSortOrder === "function") {
    await forum.setDefaultSortOrder(SortOrderType.CreationDate, "Fichas mais novas primeiro").catch(() => null);
  }

  return forum;
}

function statusTagIds(forum) {
  const result = {};
  for (const tag of forum.availableTags || []) {
    for (const [key, expected] of Object.entries(STATUS_TAGS)) {
      if (String(tag.name).toLowerCase() === expected.toLowerCase()) result[key] = tag.id;
    }
  }
  return result;
}

async function applyStatusTag(thread, status) {
  const forum = thread.parent;
  if (!forum || forum.type !== ChannelType.GuildForum) return;
  await ensureForumTags(forum);
  const ids = statusTagIds(forum);
  const statusIds = new Set(Object.values(ids));
  const preserved = [...(thread.appliedTags || [])].filter(id => !statusIds.has(id));
  if (ids[status]) preserved.push(ids[status]);
  await thread.setAppliedTags(preserved, `Status da ficha: ${status}`).catch(() => null);
}

async function resolveForum(guild) {
  // A Whitelist é independente do fórum de Personagens RP. O ID salvo em
  // /customizarobot ou pelo /start bot sempre tem prioridade.
  let id = getChannelId(guild.id, "whitelist_forum", DEFAULT_WHITELIST_FORUM_ID);

  if (id) {
    const configured = guild.channels.cache.get(String(id)) ||
      await guild.channels.fetch(String(id)).catch(() => null);
    if (configured?.type === ChannelType.GuildForum) return configured;
  }

  // Migração: se já existirem fichas antigas no banco, tenta descobrir o
  // fórum pai da última ficha sem sobrescrever uma configuração válida.
  if (typeof forumDb.getLatestAny === "function") {
    const record = forumDb.getLatestAny(guild.id);
    if (record?.thread_id) {
      const thread = guild.channels.cache.get(record.thread_id) ||
        await guild.channels.fetch(record.thread_id).catch(() => null);
      const parent = thread?.parent || (thread?.parentId
        ? (guild.channels.cache.get(thread.parentId) || await guild.channels.fetch(thread.parentId).catch(() => null))
        : null);

      if (parent?.type === ChannelType.GuildForum) {
        id = parent.id;
        updateGuildConfig(guild.id, { channels: { whitelist_forum: id } });
        return parent;
      }
    }
  }

  const discovered = findEquivalentChannel(guild, {
    name: "📋・fichas-whitelist",
    aliases: ["fichas-whitelist", "fichas whitelist", "fichas-roleplay", "whitelist", "fichas de whitelist"],
    type: ChannelType.GuildForum
  });
  if (discovered) {
    const charactersForumId = getChannelId(guild.id, "characters", DEFAULT_PERSONAGENS_RP_FORUM_ID);
    if (!charactersForumId || String(discovered.id) !== String(charactersForumId)) {
      updateGuildConfig(guild.id, { channels: { whitelist_forum: discovered.id } });
      return discovered;
    }
  }

  return null;
}

async function setupForum(interaction) {
  const forceNew = interaction.options.getBoolean("novo") || false;
  const requestedForum = interaction.options.getChannel("forum");

  const charactersForumId = getChannelId(interaction.guildId, "characters", DEFAULT_PERSONAGENS_RP_FORUM_ID);
  if (requestedForum?.id && charactersForumId && requestedForum.id === charactersForumId) {
    const currentWhitelist = getChannelId(interaction.guildId, "whitelist_forum", DEFAULT_WHITELIST_FORUM_ID);
    throw new Error(`Esse é o fórum de **Personagens RP**. A Whitelist deve usar outro fórum${currentWhitelist ? `, atualmente <#${currentWhitelist}>` : ""}.`);
  }
  const requestedName = interaction.options.getString("nome") || "fichas-roleplay";
  let forum = requestedForum || (forceNew ? null : await resolveForum(interaction.guild));

  if (!forum && !forceNew) {
    forum = findEquivalentChannel(interaction.guild, {
      name: requestedName,
      aliases: ["fichas-whitelist", "fichas whitelist", "fichas-roleplay", "whitelist"],
      type: ChannelType.GuildForum
    });
  }

  if (!forum) {
    const me = interaction.guild.members.me || await interaction.guild.members.fetchMe().catch(() => null);
    const needed = [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageThreads];
    if (!me?.permissions?.has?.(needed)) {
      throw new Error("Preciso das permissões **Gerenciar Canais** e **Gerenciar Tópicos** para montar o fórum.");
    }

    forum = await interaction.guild.channels.create({
      name: requestedName,
      type: ChannelType.GuildForum,
      topic: "📜 Fichas de personagem • use /ficha criar para enviar uma ficha para análise.",
      defaultForumLayout: ForumLayoutType.ListView,
      defaultSortOrder: SortOrderType.CreationDate,
      reason: `Sistema de fichas configurado por ${interaction.user.tag}`
    });
  }

  await ensureForumTags(forum);
  updateGuildConfig(interaction.guildId, { channels: { whitelist_forum: forum.id } });
  return forum;
}

async function prepareAttachment(attachment) {
  if (!attachment?.url) return null;
  if (Number(attachment.size || 0) > 9_500_000) return null;
  try {
    const response = await fetch(attachment.url);
    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    const rawName = attachment.name || "ficha.png";
    const name = rawName.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-100) || "ficha.png";
    return { buffer, name };
  } catch {
    return null;
  }
}

async function fetchRecordContext(guild, record) {
  const thread = guild.channels.cache.get(record.thread_id) || await guild.channels.fetch(record.thread_id).catch(() => null);
  if (!thread?.isThread?.()) return { thread: null, starter: null, owner: null };
  const starter = await thread.fetchStarterMessage().catch(() => null);
  const owner = await guild.client.users.fetch(record.user_id).catch(() => null);
  return { thread, starter, owner };
}

async function upsertThreadMessage(thread, messageId, payload) {
  let message = null;
  if (messageId) message = await thread.messages.fetch(messageId).catch(() => null);
  if (message) {
    const edited = await message.edit(payload).catch(() => null);
    if (edited) return edited;
  }
  return thread.send(payload).catch(() => null);
}

async function refreshDetailMessages(guild, record) {
  const thread = guild.channels.cache.get(record.thread_id) || await guild.channels.fetch(record.thread_id).catch(() => null);
  if (!thread?.isThread?.()) return false;
  if (thread.archived) await thread.setArchived(false, "Atualização da ficha").catch(() => null);

  const payloads = detailPayloads(guild.id, record);
  const personalityMessage = await upsertThreadMessage(thread, record.personality_message_id, { embeds: [payloads.personality] });
  const loreMessage1 = await upsertThreadMessage(thread, record.lore_message_1_id, { embeds: [payloads.lore[0]] });

  let loreMessage2 = null;
  if (payloads.lore[1]) {
    loreMessage2 = await upsertThreadMessage(thread, record.lore_message_2_id, { embeds: [payloads.lore[1]] });
  } else if (record.lore_message_2_id) {
    const oldMessage = await thread.messages.fetch(record.lore_message_2_id).catch(() => null);
    if (oldMessage) await oldMessage.delete().catch(() => null);
  }

  forumDb.setDetailMessageIds(guild.id, record.thread_id, {
    personalityMessageId: personalityMessage?.id || record.personality_message_id || "",
    loreMessage1Id: loreMessage1?.id || record.lore_message_1_id || "",
    loreMessage2Id: loreMessage2?.id || ""
  });
  return true;
}

async function refreshStarter(guild, record, { replacementFile = null } = {}) {
  const { thread, starter, owner } = await fetchRecordContext(guild, record);
  if (!thread || !starter) return false;

  const payload = {
    content: `📜 Ficha enviada por <@${record.user_id}> • ${statusMeta(record.status).label}`,
    embeds: buildPostEmbeds(guild.id, record, owner),
    components: actionRows(record.thread_id)
  };

  if (replacementFile) {
    payload.attachments = [];
    payload.files = [{ attachment: replacementFile.buffer, name: replacementFile.name }];
    payload.embeds = buildPostEmbeds(guild.id, record, owner, { imageReference: `attachment://${replacementFile.name}` });
  }

  const edited = await starter.edit(payload).catch(() => null);
  if (!edited) return false;

  let updated = record;
  if (replacementFile) {
    const imageUrl = edited.attachments.first()?.url || record.image_url;
    updated = forumDb.updateContent(guild.id, record.thread_id, { imageUrl }) || record;
  }

  syncCharacterDb(updated, edited);
  await refreshDetailMessages(guild, forumDb.getByThread(guild.id, record.thread_id) || updated).catch(error => {
    console.error("❌ Erro ao atualizar textos completos da ficha:", error);
  });
  return true;
}

async function logDecision(guild, record, staffUser, status, reason = "", extra = "") {
  const meta = statusMeta(status);
  const embed = new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(`${meta.label} • ${record.character_name}`)
    .addFields(
      { name: "👤 Jogador", value: `<@${record.user_id}>`, inline: true },
      { name: "👮 Staff", value: `${staffUser}`, inline: true },
      { name: "📜 Ficha", value: `https://discord.com/channels/${guild.id}/${record.thread_id}` },
      ...(reason ? [{ name: "📝 Motivo / observação", value: clean(reason, 1024) }] : []),
      ...(extra ? [{ name: "ℹ️ Resultado", value: clean(extra, 1024) }] : [])
    )
    .setTimestamp();

  await sendLog(
    guild,
    getChannelId(guild.id, "approval_logs", process.env.APPROVAL_LOG_CHANNEL_ID || null),
    embed
  ).catch(() => null);
}

async function approveRecord(interaction, record) {
  const updated = forumDb.updateStatus(interaction.guildId, record.thread_id, "approved", {
    reason: "Ficha aprovada pela Staff.",
    staffId: interaction.user.id
  });
  if (!updated) throw new Error("Ficha não encontrada no banco.");

  coreDb.setApproval(interaction.guildId, updated.user_id, "approved", "Ficha aprovada pela Staff.", interaction.user.id);
  const roleResult = await setApprovedRoles(interaction.guild, updated.user_id);
  const target = await interaction.client.users.fetch(updated.user_id).catch(() => null);
  if (target) await sendDecisionDM(target, true, "Ficha aprovada pela Staff.", interaction.guildId).catch(() => false);

  const { thread } = await fetchRecordContext(interaction.guild, updated);
  if (thread) {
    await applyStatusTag(thread, "approved");
    await thread.send(`✅ <@${updated.user_id}>, sua ficha **${updated.character_name}** foi aprovada por ${interaction.user}.`).catch(() => null);
  }
  await refreshStarter(interaction.guild, updated);
  await logDecision(
    interaction.guild,
    updated,
    interaction.user,
    "approved",
    "Ficha aprovada pela Staff.",
    roleResult.classRoleId ? `Turma atribuída: <@&${roleResult.classRoleId}>` : "Sem turma automática."
  );
  return updated;
}

async function rejectRecord(interaction, record, reason) {
  const updated = forumDb.updateStatus(interaction.guildId, record.thread_id, "rejected", {
    reason,
    staffId: interaction.user.id
  });
  if (!updated) throw new Error("Ficha não encontrada no banco.");

  coreDb.setApproval(interaction.guildId, updated.user_id, "rejected", reason, interaction.user.id);
  await setRejectedRoles(interaction.guild, updated.user_id);
  const target = await interaction.client.users.fetch(updated.user_id).catch(() => null);
  if (target) await sendDecisionDM(target, false, reason, interaction.guildId).catch(() => false);

  const { thread } = await fetchRecordContext(interaction.guild, updated);
  if (thread) {
    await applyStatusTag(thread, "rejected");
    await thread.send([`❌ <@${updated.user_id}>, sua ficha foi **negada** por ${interaction.user}.`, `📝 **Motivo:** ${reason}`].join("\n")).catch(() => null);
  }
  await refreshStarter(interaction.guild, updated);
  await logDecision(interaction.guild, updated, interaction.user, "rejected", reason);
  return updated;
}

async function reviewRecord(interaction, record, reason) {
  const updated = forumDb.updateStatus(interaction.guildId, record.thread_id, "review", {
    reason,
    staffId: interaction.user.id
  });
  if (!updated) throw new Error("Ficha não encontrada no banco.");

  coreDb.setApproval(interaction.guildId, updated.user_id, "pending", reason, interaction.user.id);
  await setPendingRoles(interaction.guild, updated.user_id);
  const target = await interaction.client.users.fetch(updated.user_id).catch(() => null);
  if (target) {
    await target.send([
      "🔎 **SUA FICHA PRECISA DE ALTERAÇÃO**",
      "",
      `📜 **Personagem:** ${updated.character_name}`,
      `📝 **O que alterar:** ${reason}`,
      "",
      `Abra a ficha no servidor e use o botão **Editar minha ficha**.`
    ].join("\n")).catch(() => null);
  }

  const { thread } = await fetchRecordContext(interaction.guild, updated);
  if (thread) {
    await applyStatusTag(thread, "review");
    await thread.send([
      `🔎 <@${updated.user_id}> **alteração solicitada por ${interaction.user}**`,
      "",
      reason
    ].join("\n")).catch(() => null);
  }
  await refreshStarter(interaction.guild, updated);
  await logDecision(interaction.guild, updated, interaction.user, "review", reason);
  return updated;
}

function staffPanelPayload(guildId) {
  const counts = forumDb.counts(guildId);
  const rows = forumDb.listForStaff(guildId, ["waiting", "review"], 25);
  const cfg = getGuildConfig(guildId);

  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme.primary))
    .setTitle("🛡️・PAINEL DA STAFF • FICHAS")
    .setDescription([
      "Selecione uma ficha abaixo para abrir as ações de análise.",
      "",
      `🕐 **Esperando:** ${counts.waiting}`,
      `🔎 **Revisão:** ${counts.review}`,
      `✅ **Aprovadas:** ${counts.approved}`,
      `❌ **Negadas:** ${counts.rejected}`,
      `📚 **Total:** ${counts.total}`
    ].join("\n"))
    .setFooter({ text: cfg.identity.footer || "Sistema de fichas" })
    .setTimestamp();

  if (!rows.length) {
    embed.addFields({ name: "✅ Fila limpa", value: "Não existem fichas aguardando análise ou revisão." });
    return { embeds: [embed], components: [] };
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:staff_select`)
    .setPlaceholder("Escolha uma ficha...")
    .addOptions(rows.map(row => ({
      label: clean(row.character_name, 100),
      description: clean(`${statusMeta(row.status).label} • ${row.claimed_by ? `assumida por ${row.claimed_by}` : 'livre'} • ${row.user_id}`, 100),
      value: String(row.thread_id),
      emoji: row.status === "review" ? "🔎" : "🕐"
    })));

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)]
  };
}

const data = new SlashCommandBuilder()
  .setName("ficha")
  .setDescription("Cria e gerencia fichas de personagem em um fórum visual.")
  .addSubcommand(sub => sub
    .setName("configurar")
    .setDescription("Configura o fórum de whitelist/análise sem mexer no fórum de personagens.")
    .addChannelOption(option => option
      .setName("forum")
      .setDescription("Fórum existente que receberá as fichas enviadas por /ficha criar.")
      .addChannelTypes(ChannelType.GuildForum)
      .setRequired(false))
    .addStringOption(option => option
      .setName("nome")
      .setDescription("Nome do fórum caso ele precise ser criado.")
      .setRequired(false)
      .setMaxLength(90))
    .addBooleanOption(option => option
      .setName("novo")
      .setDescription("Cria um novo fórum de whitelist mesmo que já exista um configurado.")
      .setRequired(false)))
  .addSubcommand(sub => sub
    .setName("painel")
    .setDescription("Publica o botão de criar whitelist/ficha. Somente Staff.")
    .addChannelOption(option => option
      .setName("canal")
      .setDescription("Canal onde o painel será publicado.")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)))
  .addSubcommand(sub => sub
    .setName("criar")
    .setDescription("Abre o formulário para criar sua ficha.")
    .addAttachmentOption(option => option
      .setName("imagem")
      .setDescription("Foto/GIF de aparência para a capa da ficha.")
      .setRequired(false))
    .addStringOption(option => option
      .setName("imagem_url")
      .setDescription("URL de uma imagem/GIF, se preferir.")
      .setRequired(false)
      .setMaxLength(1000)))
  .addSubcommand(sub => sub
    .setName("imagem")
    .setDescription("Troca a capa da sua ficha mais recente.")
    .addAttachmentOption(option => option
      .setName("arquivo")
      .setDescription("Nova imagem/GIF da ficha.")
      .setRequired(true)))
  .addSubcommand(sub => sub
    .setName("minha")
    .setDescription("Mostra o link da sua ficha mais recente."))
  .addSubcommand(sub => sub
    .setName("staff")
    .setDescription("Abre o painel de análise das fichas. Somente Staff."));

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: "❌ Use este comando dentro do servidor.", flags: MessageFlags.Ephemeral });
  }

  const sub = interaction.options.getSubcommand();

  if (sub === "configurar") {
    if (!canManage(interaction.member)) {
      return interaction.reply({ content: "❌ Apenas a Staff pode configurar o fórum de fichas.", flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const forum = await setupForum(interaction);
      return interaction.editReply({
        embeds: [new EmbedBuilder()
          .setColor(hexToInt(getGuildConfig(interaction.guildId).theme.primary))
          .setTitle("✅ Fórum de fichas configurado")
          .setDescription([
            `📜 **Fórum de Whitelist:** ${forum}`,
            `🆔 **Whitelist:** \`${forum.id}\``,
            `🎭 **Personagens RP / sincronizar:** ${getChannelId(interaction.guildId, "characters", null) ? `<#${getChannelId(interaction.guildId, "characters", null)}>` : "não configurado"}`,
            "🖼️ **Visualização:** Galeria",
            "",
            ...Object.values(STATUS_TAGS).map(tag => `• ${tag}`),
            "",
            "Os jogadores já podem usar `/ficha criar`."
          ].join("\n"))]
      });
    } catch (error) {
      return interaction.editReply({ content: `❌ ${error.message || error}` });
    }
  }

  if (sub === "painel") {
    if (!canManage(interaction.member)) {
      return interaction.reply({ content: "❌ Apenas a Staff pode publicar o painel de whitelist.", flags: MessageFlags.Ephemeral });
    }

    const selected = interaction.options.getChannel("canal");
    const configuredPanelId = getChannelId(interaction.guildId, "whitelist_panel", null);
    const configuredPanel = configuredPanelId
      ? (
          interaction.guild.channels.cache.get(configuredPanelId) ||
          await interaction.guild.channels.fetch(configuredPanelId).catch(() => null)
        )
      : null;

    const currentChannel =
      interaction.channel?.isTextBased?.() && !interaction.channel?.isThread?.()
        ? interaction.channel
        : null;

    const target = selected || configuredPanel || currentChannel;

    if (!target?.isTextBased?.() || target.isThread?.()) {
      return interaction.reply({
        content: "❌ Não encontrei um canal de texto válido. Selecione um canal em `/ficha painel canal:` ou configure **Painel da whitelist** em `/staff → Personalizar Nexora`.",
        flags: MessageFlags.Ephemeral
      });
    }

    // Quando o administrador escolhe um canal manualmente, ele passa a ser o
    // destino oficial do painel para as próximas execuções.
    if (selected?.id && selected.id !== configuredPanelId) {
      updateGuildConfig(interaction.guildId, {
        channels: { whitelist_panel: selected.id }
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const sent = await target.send(whitelistPanelPayload(interaction.guildId)).catch(() => null);
    if (!sent) return interaction.editReply("❌ Não consegui publicar o painel. Confira se o bot pode **Ver canal** e **Enviar mensagens**.");

    return interaction.editReply([
      "✅ **Painel de whitelist publicado!**",
      `📍 Canal: ${target}`,
      `🔗 https://discord.com/channels/${interaction.guildId}/${target.id}/${sent.id}`,
      "",
      "Os jogadores podem clicar em **Começar minha ficha** ou **Como preencher?** para ver o guia com exemplos."
    ].join("\n"));
  }

  if (sub === "criar") {
    const attachment = interaction.options.getAttachment("imagem");
    const imageUrl = interaction.options.getString("imagem_url") || "";
    if (attachment?.contentType && !String(attachment.contentType).startsWith("image/")) {
      return interaction.reply({ content: "❌ O arquivo precisa ser uma imagem ou GIF.", flags: MessageFlags.Ephemeral });
    }
    return beginCreation(interaction, { attachment, imageUrl });
  }

  if (sub === "imagem") {
    const record = forumDb.getLatestByUser(interaction.guildId, interaction.user.id);
    if (!record) {
      return interaction.reply({ content: "❌ Você ainda não possui uma ficha criada pelo sistema.", flags: MessageFlags.Ephemeral });
    }
    if (record.status === "approved" && !canManage(interaction.member)) {
      return interaction.reply({ content: "❌ Sua ficha já está aprovada. Peça à Staff para liberar uma alteração.", flags: MessageFlags.Ephemeral });
    }

    const attachment = interaction.options.getAttachment("arquivo", true);
    if (attachment.contentType && !String(attachment.contentType).startsWith("image/")) {
      return interaction.reply({ content: "❌ O arquivo precisa ser uma imagem ou GIF.", flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const prepared = await prepareAttachment(attachment);
    if (!prepared) {
      return interaction.editReply("❌ Não consegui preparar essa imagem. Tente uma imagem menor que ~9 MB.");
    }

    let updated = record;
    if (!canManage(interaction.member)) {
      updated = forumDb.updateStatus(interaction.guildId, record.thread_id, "waiting", {
        reason: "Ficha alterada pelo jogador e reenviada para análise.",
        staffId: null
      }) || record;
      coreDb.setApproval(interaction.guildId, record.user_id, "pending", "Ficha alterada pelo jogador.", interaction.user.id);
      await setPendingRoles(interaction.guild, record.user_id);
    }

    const ok = await refreshStarter(interaction.guild, updated, { replacementFile: prepared });
    const latest = forumDb.getByThread(interaction.guildId, record.thread_id) || updated;
    const { thread } = await fetchRecordContext(interaction.guild, latest);
    if (thread && latest.status === "waiting") await applyStatusTag(thread, "waiting");

    return interaction.editReply(ok ? "✅ Capa da ficha atualizada." : "❌ Não consegui editar a postagem da ficha.");
  }

  if (sub === "minha") {
    const record = forumDb.getLatestByUser(interaction.guildId, interaction.user.id);
    if (!record) {
      return interaction.reply({ content: "📭 Você ainda não possui uma ficha criada com `/ficha criar`.", flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({
      content: [
        `📜 **${record.character_name}**`,
        `📌 ${statusMeta(record.status).label}`,
        `🔗 https://discord.com/channels/${interaction.guildId}/${record.thread_id}`
      ].join("\n"),
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === "staff") {
    if (!canReviewWhitelist(interaction.member)) {
      return interaction.reply({ content: "❌ Você não tem permissão para analisar whitelist.", flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({
      ...staffPanelPayload(interaction.guildId),
      flags: MessageFlags.Ephemeral
    });
  }
}

async function applyEditPatch(interaction, record, patch, sectionLabel) {
  const staff = canManage(interaction.member);
  if (!staff && interaction.user.id !== record.user_id) {
    return interaction.reply({ content: "❌ Você não pode editar a ficha de outra pessoa.", flags: MessageFlags.Ephemeral });
  }
  if (!staff && record.status === "approved") {
    return interaction.reply({ content: "❌ Essa ficha já foi aprovada. Peça à Staff antes de alterá-la.", flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!staff) {
    patch.status = "waiting";
    patch.reviewReason = "";
    patch.staffId = null;
    coreDb.setApproval(interaction.guildId, record.user_id, "pending", "Ficha editada e reenviada.", interaction.user.id);
    await setPendingRoles(interaction.guild, record.user_id);
  }

  const updated = forumDb.updateContent(interaction.guildId, record.thread_id, patch);
  if (!updated) return interaction.editReply("❌ Não consegui salvar a alteração.");

  const { thread } = await fetchRecordContext(interaction.guild, updated);
  if (thread) {
    if (patch.characterName) await thread.setName(safeThreadName(updated.character_name), "Nome da ficha atualizado").catch(() => null);
    if (!staff) await applyStatusTag(thread, "waiting");
    await thread.send(`✏️ **${sectionLabel}** atualizado por ${interaction.user}.${!staff ? " A ficha voltou para **Esperando**." : ""}`).catch(() => null);
  }

  await refreshStarter(interaction.guild, updated);
  return interaction.editReply(`✅ **${sectionLabel}** atualizado com sucesso.`);
}

async function handleModal(interaction) {
  if (!interaction.customId?.startsWith(`${PREFIX}:modal:`)) return false;

  const parts = interaction.customId.split(":");
  const kind = parts[2];
  const threadId = parts[3] || null;

  if (kind === "create_step1") {
    const draft = getDraft(interaction);
    if (!draft) return interaction.reply({ content: "⌛ O formulário expirou. Use `/ficha criar` novamente.", flags: MessageFlags.Ephemeral });

    const robloxAgeText = clean(interaction.fields.getTextInputValue("roblox_age_text"), 50);
    if (!robloxAgeText) {
      return interaction.reply({ content: "❌ A **idade/faixa etária do Roblox** é obrigatória.", flags: MessageFlags.Ephemeral });
    }

    putDraft(interaction, {
      ...draft,
      characterName: clean(interaction.fields.getTextInputValue("character_name"), 100),
      ageText: clean(interaction.fields.getTextInputValue("age_text"), 120),
      robloxAgeText,
      categoryText: clean(interaction.fields.getTextInputValue("category_text"), 160)
    });

    return interaction.reply({
      content: [
        "✅ **1 de 3: dados salvos!**",
        "",
        "**Próximo: como é o jeito do seu personagem?**",
        "Pense em como ele trata as pessoas, do que gosta e do que tem medo.",
        "",
        "📝 **Exemplo:** É tímido com desconhecidos, mas brincalhão com amigos. Gosta de música e tem medo de perder quem ama.",
        "",
        "✍️ Escreva no **primeiro campo**. O segundo é só se faltar espaço.",
        "Ao clicar em **Enviar**, você poderá continuar para a última etapa.",
        "🔒 Sua ficha ainda **não** foi enviada para a Staff."
      ].join("\n"),
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:create_personality`).setLabel("Continuar • Como ele é? (2/3)").setEmoji("🧠").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`${PREFIX}:create_cancel`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
      )],
      flags: MessageFlags.Ephemeral
    });
  }

  if (kind === "create_step2") {
    const draft = getDraft(interaction);
    if (!draft?.characterName) return interaction.reply({ content: "⌛ A primeira etapa da ficha expirou. Use `/ficha criar` novamente.", flags: MessageFlags.Ephemeral });

    const personality = joinParts(
      interaction.fields.getTextInputValue("personality_part1"),
      interaction.fields.getTextInputValue("personality_part2")
    );

    putDraft(interaction, {
      ...draft,
      personality: clean(personality, 4100)
    });

    return interaction.reply({
      content: [
        "✅ **2 de 3: personalidade salva!**",
        "",
        "**Último passo: conte a história do seu personagem.**",
        "Diga onde ele cresceu, o que aconteceu na vida dele e por que entrou na escola.",
        "",
        "📖 **Exemplo:** Cresceu em Osaka e se mudou com a família. Entrou na escola para fazer novos amigos e começar do zero.",
        "",
        "✍️ Escreva no **primeiro campo**. O segundo só precisa ser usado se faltar espaço.",
        "✅ Ao clicar em **Enviar** na próxima tela, a ficha irá para a Staff analisar."
      ].join("\n"),
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:create_lore`).setLabel("Continuar • História (3/3)").setEmoji("📖").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`${PREFIX}:create_cancel`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
      )],
      flags: MessageFlags.Ephemeral
    });
  }

  if (kind === "create_step3") {
    const forum = await resolveForum(interaction.guild);
    if (!forum) return interaction.reply({ content: "❌ O fórum de fichas não está mais configurado.", flags: MessageFlags.Ephemeral });

    const draft = getDraft(interaction);
    if (!draft?.characterName) return interaction.reply({ content: "⌛ A primeira etapa da ficha expirou. Use `/ficha criar` novamente.", flags: MessageFlags.Ephemeral });

    const lore = joinParts(
      interaction.fields.getTextInputValue("lore_part1"),
      interaction.fields.getTextInputValue("lore_part2")
    );
    const characterName = clean(draft.characterName, 100);
    const ageText = clean(draft.ageText, 120);
    const robloxAgeText = clean(draft.robloxAgeText, 50);
    const categoryText = clean(draft.categoryText, 160);
    const personality = clean(draft.personality, 4100);
    if (!robloxAgeText) return interaction.reply({ content: "❌ A **idade/faixa etária do Roblox** é obrigatória. Comece a ficha novamente.", flags: MessageFlags.Ephemeral });

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await ensureForumTags(forum);
    const tags = statusTagIds(forum);

    let prepared = null;
    if (draft.attachment) prepared = await prepareAttachment(draft.attachment);
    const initialImage = prepared ? `attachment://${prepared.name}` : (draft.imageUrl || "");

    const tempRecord = {
      guild_id: interaction.guildId,
      user_id: interaction.user.id,
      character_name: characterName,
      age_text: ageText,
      roblox_age_text: robloxAgeText,
      category_text: categoryText,
      personality,
      lore: clean(lore, 7900),
      image_url: draft.imageUrl || "",
      status: "waiting",
      updated_at: Date.now()
    };

    const message = {
      content: `📜 Ficha enviada por ${interaction.user} • 🕐 Esperando`,
      embeds: buildPostEmbeds(interaction.guildId, tempRecord, interaction.user, { imageReference: initialImage })
    };
    if (prepared) message.files = [{ attachment: prepared.buffer, name: prepared.name }];

    let thread;
    try {
      thread = await forum.threads.create({
        name: safeThreadName(characterName),
        message,
        appliedTags: tags.waiting ? [tags.waiting] : [],
        reason: `Ficha criada por ${interaction.user.tag}`
      });
    } catch (error) {
      console.error("❌ Erro ao criar postagem de ficha:", error);
      return interaction.editReply(`❌ Não consegui criar a postagem no fórum.\n\n**Erro:** ${clean(error.message || error, 1000)}`);
    }

    const starter = await thread.fetchStarterMessage().catch(() => null);
    if (!starter) {
      await thread.delete("Falha ao obter a mensagem inicial da ficha").catch(() => null);
      return interaction.editReply("❌ A postagem foi criada, mas não consegui carregar a mensagem inicial. Tente novamente.");
    }

    const imageUrl = starter.attachments.first()?.url || draft.imageUrl || "";
    const record = forumDb.upsertPost({
      guildId: interaction.guildId,
      userId: interaction.user.id,
      threadId: thread.id,
      starterMessageId: starter.id,
      characterName,
      ageText,
      robloxAgeText,
      categoryText,
      personality,
      lore: clean(lore, 7900),
      imageUrl,
      status: "waiting"
    });

    coreDb.setApproval(interaction.guildId, interaction.user.id, "pending", "Aguardando análise da Staff.", interaction.user.id);
    await setPendingRoles(interaction.guild, interaction.user.id);
    await refreshStarter(interaction.guild, record);
    dropDraft(interaction);

    return interaction.editReply({
      content: [
        "🎉 **Pronto! Você terminou as 3 etapas!**",
        "✅ Sua ficha foi **enviada para a Staff analisar**.",
        "",
        `📜 **Personagem:** ${characterName}`,
        `🎮 **Idade/faixa etária no Roblox:** ${robloxAgeText}`,
        `🧠 **Personalidade:** ${personality.length.toLocaleString("pt-BR")} caracteres`,
        `📖 **Lore:** ${lore.length.toLocaleString("pt-BR")} caracteres`,
        "🕐 **Status:** Esperando análise",
        "📩 A Staff poderá aprovar, pedir alteração ou negar.",
        "✏️ Se pedirem para corrigir, abra sua ficha e clique em **Editar minha ficha**.",
        `🔗 https://discord.com/channels/${interaction.guildId}/${thread.id}`
      ].join("\n")
    });
  }

  if (!threadId) return false;
  const record = forumDb.getByThread(interaction.guildId, threadId);
  if (!record) return interaction.reply({ content: "❌ Não encontrei essa ficha no banco.", flags: MessageFlags.Ephemeral });

  if (kind === "edit_basic") {
    return applyEditPatch(interaction, record, {
      characterName: clean(interaction.fields.getTextInputValue("character_name"), 100),
      ageText: clean(interaction.fields.getTextInputValue("age_text"), 120),
      robloxAgeText: clean(interaction.fields.getTextInputValue("roblox_age_text"), 50),
      categoryText: clean(interaction.fields.getTextInputValue("category_text"), 160)
    }, "Dados básicos");
  }

  if (kind === "edit_personality") {
    const personality = joinParts(interaction.fields.getTextInputValue("personality_part1"), interaction.fields.getTextInputValue("personality_part2"));
    return applyEditPatch(interaction, record, { personality: clean(personality, 4100) }, "Personalidade");
  }

  if (kind === "edit_lore") {
    const lore = joinParts(interaction.fields.getTextInputValue("lore_part1"), interaction.fields.getTextInputValue("lore_part2"));
    return applyEditPatch(interaction, record, { lore: clean(lore, 7900) }, "História / Lore");
  }

  if (!["review", "reject"].includes(kind)) return false;
  if (!canReviewWhitelist(interaction.member)) return interaction.reply({ content: "❌ Você não tem permissão para analisar whitelist.", flags: MessageFlags.Ephemeral });

  const reason = clean(interaction.fields.getTextInputValue("reason"), 1500);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (kind === "review") {
    await reviewRecord(interaction, record, reason);
    await interaction.editReply("🔎 Ficha marcada como **Precisa de revisão** e o jogador foi avisado.");
  } else {
    await rejectRecord(interaction, record, reason);
    await interaction.editReply("❌ Ficha marcada como **Negada** e o jogador foi avisado.");
  }
  return true;
}

async function handleButton(interaction) {
  if (!interaction.customId?.startsWith(`${PREFIX}:`)) return false;
  const parts = interaction.customId.split(":");
  const action = parts[1];
  const threadId = parts[2] || null;

  if (action === "start") {
    return beginCreation(interaction);
  }

  if (action === "guide") {
    return interaction.reply(whitelistGuidePayload());
  }

  if (action === "my_card") {
    const record = forumDb.getLatestByUser(interaction.guildId, interaction.user.id);
    if (!record) {
      return interaction.reply({ content: "📭 Sua ficha ainda não foi enviada. Termine as **3 etapas** para ela aparecer aqui. Clique em **Começar minha ficha** no painel.", flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({
      content: [
        `📜 **${record.character_name}**`,
        `📌 ${statusMeta(record.status).label}`,
        `🔗 https://discord.com/channels/${interaction.guildId}/${record.thread_id}`
      ].join("\n"),
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === "create_personality") {
    const draft = getDraft(interaction);
    if (!draft?.characterName) return interaction.reply({ content: "⌛ A primeira etapa expirou. Use `/ficha criar` novamente.", flags: MessageFlags.Ephemeral });
    return interaction.showModal(createPersonalityModal());
  }

  if (action === "create_lore") {
    const draft = getDraft(interaction);
    if (!draft?.personality) return interaction.reply({ content: "⌛ A etapa de personalidade expirou. Use `/ficha criar` novamente.", flags: MessageFlags.Ephemeral });
    return interaction.showModal(createLoreModal());
  }

  if (action === "create_cancel") {
    dropDraft(interaction);
    return interaction.update({ content: "❌ Criação da ficha cancelada.", components: [] });
  }

  if (!threadId) return false;
  const record = forumDb.getByThread(interaction.guildId, threadId);
  if (!record) return interaction.reply({ content: "❌ Essa ficha não está mais registrada.", flags: MessageFlags.Ephemeral });

  const staff = canManage(interaction.member);
  const canEdit = staff || interaction.user.id === record.user_id;

  if (["edit", "edit_basic", "edit_personality", "edit_lore"].includes(action)) {
    if (!canEdit) return interaction.reply({ content: "❌ Apenas o autor da ficha ou a Staff pode editar.", flags: MessageFlags.Ephemeral });
    if (!staff && record.status === "approved") return interaction.reply({ content: "❌ Essa ficha já está aprovada. Peça uma revisão à Staff antes de editar.", flags: MessageFlags.Ephemeral });

    if (action === "edit") {
      return interaction.reply({
        content: [
          `✏️ **Editar • ${record.character_name}**`,
          "",
          "Escolha qual parte deseja alterar:",
          `🧠 Personalidade: até **${(PERSONALITY_PART_MAX * 2).toLocaleString("pt-BR")} caracteres**`,
          `📖 Lore: até **${(LORE_PART_MAX * 2).toLocaleString("pt-BR")} caracteres**`
        ].join("\n"),
        components: editPanelRows(threadId),
        flags: MessageFlags.Ephemeral
      });
    }
    if (action === "edit_basic") return interaction.showModal(editBasicModal(record));
    if (action === "edit_personality") return interaction.showModal(editPersonalityModal(record));
    if (action === "edit_lore") return interaction.showModal(editLoreModal(record));
  }

  if (action === "delete_ask") {
    if (!canEdit) return interaction.reply({ content: "❌ Você não pode excluir essa ficha.", flags: MessageFlags.Ephemeral });
    if (!staff && record.status === "approved") return interaction.reply({ content: "❌ Fichas aprovadas só podem ser excluídas pela Staff.", flags: MessageFlags.Ephemeral });
    return interaction.reply({
      content: `⚠️ Excluir **${record.character_name}**? A postagem do fórum será apagada.`,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}:delete_confirm:${threadId}`).setLabel("Sim, excluir").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`${PREFIX}:delete_cancel:${threadId}`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
      )],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === "delete_cancel") return interaction.update({ content: "✅ Exclusão cancelada.", components: [] });

  if (action === "delete_confirm") {
    if (!canEdit) return interaction.reply({ content: "❌ Você não pode excluir essa ficha.", flags: MessageFlags.Ephemeral });
    if (!staff && record.status === "approved") return interaction.reply({ content: "❌ Fichas aprovadas só podem ser excluídas pela Staff.", flags: MessageFlags.Ephemeral });

    await interaction.update({ content: "🗑️ Excluindo ficha...", components: [] });
    forumDb.markDeleted(interaction.guildId, threadId);
    characterDb.markDeleted(interaction.guildId, record.starter_message_id);
    const thread = interaction.guild.channels.cache.get(threadId) || await interaction.guild.channels.fetch(threadId).catch(() => null);
    if (thread?.isThread?.()) await thread.delete(`Ficha excluída por ${interaction.user.tag}`).catch(() => null);
    return true;
  }

  if (action === "claim") {
    if (!canReviewWhitelist(interaction.member)) return interaction.reply({ content: "❌ Você não tem permissão para analisar whitelist.", flags: MessageFlags.Ephemeral });
    const claimed=forumDb.claimForReview(interaction.guildId,threadId,interaction.user.id);
    if(!claimed.ok) return interaction.reply({content:`⚠️ ${claimed.error}`,flags:MessageFlags.Ephemeral});
    return interaction.update({content:`🙋 Ficha assumida por ${interaction.user}.`,components:staffRows(interaction.guildId,threadId,claimed.record)});
  }

  if (!["approve", "review", "reject"].includes(action)) return false;
  if (!canReviewWhitelist(interaction.member)) return interaction.reply({ content: "❌ Você não tem permissão para analisar whitelist.", flags: MessageFlags.Ephemeral });
  if (record.claimed_by && String(record.claimed_by) !== String(interaction.user.id) && !canManage(interaction.member)) return interaction.reply({content:`⚠️ Essa ficha está sendo analisada por <@${record.claimed_by}>.`,flags:MessageFlags.Ephemeral});
  if (action === "review") return interaction.showModal(reasonModal("review", threadId));
  if (action === "reject") return interaction.showModal(reasonModal("reject", threadId));

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await approveRecord(interaction, record);
  await interaction.editReply(`✅ **${record.character_name}** foi aprovada.`);
  return true;
}

async function handleSelectMenu(interaction) {
  if (interaction.customId !== `${PREFIX}:staff_select`) return false;
  if (!canReviewWhitelist(interaction.member)) {
    return interaction.reply({ content: "❌ Você não tem permissão para analisar whitelist.", flags: MessageFlags.Ephemeral });
  }

  const threadId = interaction.values[0];
  const record = forumDb.getByThread(interaction.guildId, threadId);
  if (!record) {
    return interaction.update({ content: "❌ Essa ficha não existe mais.", embeds: [], components: [] });
  }

  const owner = await interaction.client.users.fetch(record.user_id).catch(() => null);
  const embed = buildPostEmbeds(interaction.guildId, record, owner)[0]
    .setTitle(`🛡️ STAFF • ${record.character_name}`)
    .addFields(
      { name: "🔗 Postagem", value: `https://discord.com/channels/${interaction.guildId}/${record.thread_id}` },
      { name: "🙋 Responsável", value: record.claimed_by ? `<@${record.claimed_by}>` : "Ainda não assumida", inline:true }
    );

  return interaction.update({ embeds: [embed], components: staffRows(interaction.guildId, record.thread_id, record) });
}

async function decideFromWhitelistWeb({ client, guild, threadId, reviewerId, status, reason = '', expectedUpdatedAt }) {
  const record = forumDb.getByThread(guild.id, threadId);
  if (!record) throw Object.assign(new Error('Ficha do Discord não encontrada.'), {status:404,expose:true});
  if (record.status !== 'waiting' || Number(expectedUpdatedAt) !== Number(record.updated_at)) {
    throw Object.assign(new Error('Esta ficha já mudou de status. Atualize a lista.'), {status:409,expose:true});
  }
  if (!['approved','review','rejected'].includes(status)) throw Object.assign(new Error('Decisão inválida.'), {status:400,expose:true});
  if (status !== 'approved' && String(reason).trim().length < 5) throw Object.assign(new Error('Explique ao jogador o motivo ou correção necessária.'), {status:400,expose:true});
  const reviewer = await client.users.fetch(reviewerId).catch(() => null);
  const user = reviewer || {id:reviewerId,toString:()=>`<@${reviewerId}>`};
  const ctx = {guildId:guild.id,guild,client,user};
  if (status === 'approved') {
    const roleId = approvedRoleId(guild.id);
    const role = guild.roles.cache.get(roleId);
    if (!role) throw Object.assign(new Error('Configure o cargo Aprovado antes de aprovar.'), {status:409,expose:true});
    const member = await guild.members.fetch(record.user_id).catch(() => null);
    if (!member) throw Object.assign(new Error('O jogador precisa estar no servidor para ser aprovado.'), {status:409,expose:true});
    // Confirm role assignment before persisting approval. /ficha's other role assignments remain best effort.
    try { await member.roles.add(role, 'Whitelist aprovada pelo painel web Nexora'); }
    catch { throw Object.assign(new Error('Não consegui adicionar o cargo Aprovado. Verifique a hierarquia e as permissões do bot.'), {status:409,expose:true}); }
    return approveRecord(ctx, record);
  }
  if (status === 'review') return reviewRecord(ctx, record, String(reason).trim());
  return rejectRecord(ctx, record, String(reason).trim());
}

module.exports = {
  data,
  decideFromWhitelistWeb,
  execute,
  handleButton,
  handleSelectMenu,
  handleModal
};
