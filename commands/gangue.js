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

const gangsDb =
  require("../systems/gangs/database");

const territoriesDb =
  require("../systems/territories/catalog");

const {
  canManageWorld
} = require("../utils/world-permissions");

const {
  getRoleId
} = require("../utils/guild-customization");

/* ==========================================================
                        CONFIGURAÇÃO
========================================================== */

const GANG_LEADER_ROLE_ID = null;

const COLOR =
  0x5865F2;

const PAGE_SIZE =
  5;

/* ==========================================================
                          HELPERS
========================================================== */

function isWorldManager(
  interaction
) {
  return canManageWorld(
    interaction.member
  );
}

function gangLeaderRoleId(guildId) {
  return getRoleId(
    guildId,
    "leader",
    GANG_LEADER_ROLE_ID
  );
}

function hasGangLeaderRole(
  member
) {
  const roleId = gangLeaderRoleId(
    member?.guild?.id
  );

  return Boolean(
    roleId &&
    member?.roles?.cache?.has(
      roleId
    )
  );
}

function canManageGang(
  interaction,
  gang
) {
  if (
    isWorldManager(
      interaction
    )
  ) {
    return true;
  }

  // O registro no banco é a fonte principal de verdade.
  // O cargo de líder continua sendo sincronizado pela Staff,
  // mas a ausência dele não bloqueia o painel do líder.
  return Boolean(
    gang &&
    gang.leader_id ===
      interaction.user.id
  );
}

function isValidUrl(
  value
) {
  const text =
    String(
      value ||
      ""
    ).trim();

  if (
    !text
  ) {
    return true;
  }

  try {
    new URL(
      text
    );

    return true;
  } catch {
    return false;
  }
}

function extractUserId(
  value
) {
  const match =
    String(
      value ||
      ""
    ).match(
      /\d{17,20}/
    );

  return (
    match?.[0] ||
    null
  );
}

function formatCapacity(
  gang,
  count
) {
  if (
    !gang.capacity
  ) {
    return `♾️ Sem limite • ${count} membro(s)`;
  }

  const available =
    Math.max(
      0,
      gang.capacity -
      count
    );

  return `${available}/${gang.capacity} vaga(s) livres`;
}

function shortText(
  value,
  max = 170
) {
  const text =
    String(
      value ||
      ""
    )
      .replace(
        /\s+/g,
        " "
      )
      .trim();

  if (
    !text
  ) {
    return "Sem descrição.";
  }

  if (
    text.length <=
    max
  ) {
    return text;
  }

  return (
    text.slice(
      0,
      max - 3
    ) +
    "..."
  );
}

function clampPage(
  page,
  totalPages
) {
  return Math.max(
    0,
    Math.min(
      Math.max(
        0,
        totalPages - 1
      ),
      Number(
        page
      ) ||
      0
    )
  );
}

function publicTerritoryText(
  guildId,
  gangId
) {
  const territories =
    gangsDb.listTerritories(
      guildId,
      gangId
    );

  if (
    !territories.length
  ) {
    return "Nenhum território.";
  }

  return territories
    .slice(
      0,
      8
    )
    .map(
      territory =>
        `🗺️ ${territory.name}`
    )
    .join(
      "\n"
    );
}

function activityText(
  guildId,
  gangId
) {
  const activities =
    gangsDb.listActivities(
      guildId,
      gangId,
      10
    );

  if (
    !activities.length
  ) {
    return "Nenhuma atividade cadastrada.";
  }

  return activities
    .map(
      activity => {
        const description =
          activity.description
            ? `\n> ${shortText(
                activity.description,
                180
              )}`
            : "";

        return (
          `**#${activity.id} • ${activity.title}**` +
          `${description}`
        );
      }
    )
    .join(
      "\n\n"
    )
    .slice(
      0,
      3800
    );
}


/* ==========================================================
             PAINÉIS AVANÇADOS • STAFF / LÍDER
========================================================== */

function colorToHex(color) {
  const value = Math.max(0, Math.min(0xFFFFFF, Number(color) || COLOR));
  return `#${value.toString(16).padStart(6, "0").toUpperCase()}`;
}

function parseHexColor(value) {
  const text = String(value || "").trim().replace(/^#/, "");

  if (!/^[0-9A-Fa-f]{6}$/.test(text)) {
    return null;
  }

  return Number.parseInt(text, 16);
}

function allTerritoriesForGuild(guildId) {
  try {
    return territoriesDb.listTerritories(guildId) || [];
  } catch {
    return [];
  }
}

function gangTerritories(guildId, gangId) {
  return allTerritoriesForGuild(guildId)
    .filter(territory => Number(territory.gang_id) === Number(gangId));
}

function territoryIncomeSummary(guildId, gangId) {
  const territories = gangTerritories(guildId, gangId);
  const total = territories.reduce(
    (sum, territory) => sum + Math.max(0, Number(territory.weekly_income) || 0),
    0
  );

  return {
    territories,
    total
  };
}

function taskStatusLabel(status) {
  const labels = {
    active: "🟡 Ativa",
    pending_review: "🟠 Aguardando Staff",
    completed: "🟢 Concluída",
    cancelled: "🔴 Cancelada"
  };

  return labels[String(status)] || String(status || "Desconhecida");
}

function taskListText(guildId, gangId, limit = 12) {
  const tasks = gangsDb.listTasks(
    guildId,
    gangId,
    { limit }
  );

  if (!tasks.length) {
    return "Nenhuma task cadastrada.";
  }

  return tasks
    .map(task => {
      const meta = [
        `**#${task.id} • ${task.title}**`,
        taskStatusLabel(task.status)
      ];

      if (task.reward) {
        meta.push(`🎁 ${shortText(task.reward, 120)}`);
      }

      if (task.deadline) {
        meta.push(`⏳ ${shortText(task.deadline, 100)}`);
      }

      const description = task.description
        ? `\n> ${shortText(task.description, 220)}`
        : "";

      const submission = task.status === "pending_review" && task.submission_note
        ? `\n📨 **Envio:** ${shortText(task.submission_note, 180)}`
        : "";

      return `${meta.join(" • ")}${description}${submission}`;
    })
    .join("\n\n")
    .slice(0, 3900);
}

function buildStaffGangHome(interaction) {
  const gangs = gangsDb.listGangs(interaction.guildId);

  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle("🛠️・CENTRAL STAFF • GANGUES")
    .setDescription(
      [
        `Gangues cadastradas: **${gangs.length}**`,
        "",
        "Escolha uma gangue abaixo para abrir a central administrativa.",
        "Você poderá editar identidade/HEX, liderança, membros, territórios, base, limites e tasks."
      ].join("\n")
    )
    .setTimestamp();

  const components = [];

  if (gangs.length) {
    const select = new StringSelectMenuBuilder()
      .setCustomId("gangstaff:choose:0")
      .setPlaceholder("Selecione uma gangue...")
      .addOptions(
        gangs
          .slice(0, 25)
          .map(gang => ({
            label: gang.name.slice(0, 100),
            value: String(gang.id),
            description: `[${gang.tag}] • ${gang.status || "Ativa"}`.slice(0, 100),
            emoji: "🏴"
          }))
      );

    components.push(
      new ActionRowBuilder()
        .addComponents(select)
    );
  }

  components.push(
    new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId("gangpanel:create:0")
          .setLabel("Criar gangue")
          .setEmoji("➕")
          .setStyle(ButtonStyle.Success)
      )
  );

  return {
    embeds: [embed],
    components
  };
}

function buildStaffGangPanel(interaction, gang) {
  const members = gangsDb.countMembers(interaction.guildId, gang.id);
  const taskStats = gangsDb.getTaskStats(interaction.guildId, gang.id);
  const income = territoryIncomeSummary(interaction.guildId, gang.id);

  const territoryText = income.territories.length
    ? income.territories
        .slice(0, 8)
        .map(t => `• ${t.name}${t.owner_user_id ? ` — <@${t.owner_user_id}>` : ""}`)
        .join("\n")
    : "Nenhum território atribuído.";

  const embed = new EmbedBuilder()
    .setColor(gang.color || COLOR)
    .setTitle(`🛠️・STAFF • ${gang.name} [${gang.tag}]`)
    .setDescription(
      gang.description ||
      "Nenhuma descrição pública definida."
    )
    .addFields(
      {
        name: "👑 Liderança",
        value: gang.leader_id ? `<@${gang.leader_id}>` : "Sem líder",
        inline: true
      },
      {
        name: "👥 Membros",
        value: gang.capacity
          ? `**${members}/${gang.capacity}**`
          : `**${members}** • sem limite`,
        inline: true
      },
      {
        name: "🎨 HEX",
        value: `\`${colorToHex(gang.color)}\``,
        inline: true
      },
      {
        name: "📌 Status",
        value: `**${gang.status || "Ativa"}**`,
        inline: true
      },
      {
        name: "💰 Renda territorial",
        value: `**${income.total.toLocaleString("pt-BR")}** / semana`,
        inline: true
      },
      {
        name: "📋 Tasks",
        value:
          `🟡 ${taskStats.active} ativas • ` +
          `🟠 ${taskStats.pending_review} revisão • ` +
          `🟢 ${taskStats.completed} concluídas`,
        inline: false
      },
      {
        name: "📍 Base / local",
        value: gang.location || "Não definida.",
        inline: false
      },
      {
        name: "🗺️ Territórios",
        value: territoryText,
        inline: false
      },
      {
        name: "📝 Notas internas",
        value: gang.staff_notes
          ? shortText(gang.staff_notes, 900)
          : "Nenhuma nota interna.",
        inline: false
      }
    )
    .setFooter({
      text: `ID da gangue: ${gang.id} • Painel Staff`
    })
    .setTimestamp();

  if (gang.image_url) {
    embed.setThumbnail(gang.image_url);
  }

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`gangstaff:identity:${gang.id}`)
          .setLabel("Identidade / HEX")
          .setEmoji("🎨")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`gangstaff:leader:${gang.id}`)
          .setLabel("Liderança")
          .setEmoji("👑")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`gangstaff:members:${gang.id}`)
          .setLabel("Membros")
          .setEmoji("👥")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`gangstaff:territories:${gang.id}`)
          .setLabel("Territórios")
          .setEmoji("🗺️")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`gangstaff:tasks:${gang.id}`)
          .setLabel("Tasks")
          .setEmoji("📋")
          .setStyle(ButtonStyle.Success)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`gangstaff:settings:${gang.id}`)
          .setLabel("Base / Status / Limite")
          .setEmoji("⚙️")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`gangstaff:refresh:${gang.id}`)
          .setLabel("Atualizar")
          .setEmoji("🔄")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("gangstaff:home:0")
          .setLabel("Todas as gangues")
          .setEmoji("🏴")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`gangpanel:delete:${gang.id}`)
          .setLabel("Excluir")
          .setEmoji("🗑️")
          .setStyle(ButtonStyle.Danger)
      )
    ]
  };
}

function buildGangMembersManager(gang, guildId, prefix) {
  const members = gangsDb.listMembers(guildId, gang.id);
  const lines = members.length
    ? members
        .slice(0, 40)
        .map((member, index) =>
          `**${index + 1}.** <@${member.user_id}>${
            member.user_id === gang.leader_id ? " 👑" : ""
          }`
        )
        .join("\n")
    : "Nenhum membro cadastrado.";

  return {
    embeds: [
      new EmbedBuilder()
        .setColor(gang.color || COLOR)
        .setTitle(`👥・MEMBROS • ${gang.name}`)
        .setDescription(
          [
            `🎟️ ${formatCapacity(gang, members.length)}`,
            "",
            lines
          ].join("\n")
        )
        .setTimestamp()
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${prefix}:add:${gang.id}`)
          .setLabel("Adicionar")
          .setEmoji("➕")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`${prefix}:remove:${gang.id}`)
          .setLabel("Remover")
          .setEmoji("➖")
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`${prefix}:back:${gang.id}`)
          .setLabel("Voltar")
          .setEmoji("⬅️")
          .setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function buildStaffTerritoryManager(interaction, gang) {
  const all = allTerritoriesForGuild(interaction.guildId);
  const owned = all.filter(t => Number(t.gang_id) === Number(gang.id));

  const embed = new EmbedBuilder()
    .setColor(gang.color || COLOR)
    .setTitle(`🗺️・TERRITÓRIOS • ${gang.name}`)
    .setDescription(
      owned.length
        ? owned
            .map(t =>
              `**#${t.id} • ${t.name}**${
                t.owner_user_id ? ` • Proprietário: <@${t.owner_user_id}>` : ""
              }${
                Number(t.weekly_income) > 0
                  ? ` • 💰 ${Number(t.weekly_income).toLocaleString("pt-BR")}/sem`
                  : ""
              }`
            )
            .join("\n")
            .slice(0, 3900)
        : "Nenhum território está atribuído a esta gangue."
    )
    .setFooter({
      text: "Ao atribuir um território que já pertence a outra gangue, ele será transferido."
    });

  const components = [];

  if (all.length) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`gangstaff:territoryassign:${gang.id}`)
          .setPlaceholder("➕ Atribuir / transferir território")
          .addOptions(
            all.slice(0, 25).map(t => ({
              label: t.name.slice(0, 100),
              value: String(t.id),
              description: t.gang_name
                ? `Atual: ${t.gang_name}`.slice(0, 100)
                : "Sem gangue",
              emoji: "🗺️"
            }))
          )
      )
    );
  }

  if (owned.length) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`gangstaff:territoryremove:${gang.id}`)
          .setPlaceholder("➖ Remover território da gangue")
          .addOptions(
            owned.slice(0, 25).map(t => ({
              label: t.name.slice(0, 100),
              value: String(t.id),
              description: "Deixar território sem gangue",
              emoji: "🚫"
            }))
          )
      )
    );
  }

  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`gangstaff:back:${gang.id}`)
        .setLabel("Voltar")
        .setEmoji("⬅️")
        .setStyle(ButtonStyle.Secondary)
    )
  );

  return {
    embeds: [embed],
    components
  };
}

function buildStaffTasksManager(interaction, gang) {
  const stats = gangsDb.getTaskStats(interaction.guildId, gang.id);

  return {
    embeds: [
      new EmbedBuilder()
        .setColor(gang.color || COLOR)
        .setTitle(`📋・TASKS • ${gang.name}`)
        .setDescription(taskListText(interaction.guildId, gang.id, 15))
        .addFields({
          name: "📊 Resumo",
          value:
            `🟡 **${stats.active}** ativas\n` +
            `🟠 **${stats.pending_review}** aguardando revisão\n` +
            `🟢 **${stats.completed}** concluídas\n` +
            `🔴 **${stats.cancelled}** canceladas`
        })
        .setFooter({
          text: "A Staff cria tasks. O líder envia conclusão para revisão."
        })
        .setTimestamp()
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`gangstaff:newtask:${gang.id}`)
          .setLabel("Nova task")
          .setEmoji("➕")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`gangstaff:approve:${gang.id}`)
          .setLabel("Aprovar conclusão")
          .setEmoji("✅")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`gangstaff:reopen:${gang.id}`)
          .setLabel("Reabrir")
          .setEmoji("🔁")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`gangstaff:canceltask:${gang.id}`)
          .setLabel("Cancelar task")
          .setEmoji("🗑️")
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`gangstaff:back:${gang.id}`)
          .setLabel("Voltar")
          .setEmoji("⬅️")
          .setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function buildLeaderGangPanel(interaction, gang) {
  const members = gangsDb.countMembers(interaction.guildId, gang.id);
  const stats = gangsDb.getTaskStats(interaction.guildId, gang.id);
  const income = territoryIncomeSummary(interaction.guildId, gang.id);

  const embed = new EmbedBuilder()
    .setColor(gang.color || COLOR)
    .setTitle(`👑・PAINEL DO LÍDER • ${gang.name} [${gang.tag}]`)
    .setDescription(
      gang.description ||
      "Sua gangue ainda não possui descrição."
    )
    .addFields(
      {
        name: "👥 Formação",
        value: gang.capacity
          ? `**${members}/${gang.capacity}** membros`
          : `**${members}** membros • sem limite`,
        inline: true
      },
      {
        name: "🗺️ Territórios",
        value: `**${income.territories.length}**`,
        inline: true
      },
      {
        name: "💰 Renda territorial",
        value: `**${income.total.toLocaleString("pt-BR")}** / semana`,
        inline: true
      },
      {
        name: "📋 Tasks",
        value:
          `🟡 ${stats.active} ativas • ` +
          `🟠 ${stats.pending_review} revisão • ` +
          `🟢 ${stats.completed} concluídas`,
        inline: false
      },
      {
        name: "📍 Base",
        value: gang.location || "Não definida.",
        inline: false
      },
      {
        name: "📌 Status",
        value: gang.status || "Ativa",
        inline: true
      },
      {
        name: "🎨 Cor",
        value: `\`${colorToHex(gang.color)}\``,
        inline: true
      }
    )
    .setFooter({
      text: "Painel exclusivo do líder registrado da gangue."
    })
    .setTimestamp();

  if (gang.image_url) {
    embed.setThumbnail(gang.image_url);
  }

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`gangleader:members:${gang.id}`)
          .setLabel("Membros")
          .setEmoji("👥")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`gangleader:profile:${gang.id}`)
          .setLabel("Perfil / Base")
          .setEmoji("✏️")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`gangleader:territories:${gang.id}`)
          .setLabel("Territórios")
          .setEmoji("🗺️")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`gangleader:tasks:${gang.id}`)
          .setLabel("Tasks")
          .setEmoji("📋")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`gangleader:refresh:${gang.id}`)
          .setLabel("Atualizar")
          .setEmoji("🔄")
          .setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function buildLeaderTerritories(interaction, gang) {
  const territories = gangTerritories(interaction.guildId, gang.id);

  const description = territories.length
    ? territories
        .map(t => {
          const parts = [
            `**#${t.id} • ${t.name}**`
          ];

          if (t.owner_user_id) {
            parts.push(`👤 <@${t.owner_user_id}>`);
          }

          if (Number(t.weekly_income) > 0) {
            parts.push(`💰 ${Number(t.weekly_income).toLocaleString("pt-BR")}/sem`);
          }

          if (t.demand) {
            parts.push(`📈 ${shortText(t.demand, 80)}`);
          }

          if (t.task) {
            parts.push(`🎯 ${shortText(t.task, 120)}`);
          }

          return parts.join("\n");
        })
        .join("\n\n")
        .slice(0, 3900)
    : "Sua gangue ainda não controla nenhum território.";

  return {
    embeds: [
      new EmbedBuilder()
        .setColor(gang.color || COLOR)
        .setTitle(`🗺️・TERRITÓRIOS • ${gang.name}`)
        .setDescription(description)
        .setTimestamp()
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`gangleader:back:${gang.id}`)
          .setLabel("Voltar")
          .setEmoji("⬅️")
          .setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function buildLeaderTasks(interaction, gang) {
  const stats = gangsDb.getTaskStats(interaction.guildId, gang.id);

  return {
    embeds: [
      new EmbedBuilder()
        .setColor(gang.color || COLOR)
        .setTitle(`📋・TASKS DA GANGUE • ${gang.name}`)
        .setDescription(taskListText(interaction.guildId, gang.id, 15))
        .addFields({
          name: "📊 Progresso",
          value:
            `🟡 **${stats.active}** ativas • ` +
            `🟠 **${stats.pending_review}** em revisão • ` +
            `🟢 **${stats.completed}** concluídas`
        })
        .setFooter({
          text: "Ao concluir uma task, envie o ID e um resumo/prova para a Staff revisar."
        })
        .setTimestamp()
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`gangleader:submittask:${gang.id}`)
          .setLabel("Enviar conclusão")
          .setEmoji("📨")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`gangleader:back:${gang.id}`)
          .setLabel("Voltar")
          .setEmoji("⬅️")
          .setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

/* ==========================================================
                     CATÁLOGO PÚBLICO
========================================================== */

function buildGangListPayload(
  guildId,
  requestedPage = 0
) {
  const gangs =
    gangsDb.listGangs(
      guildId
    );

  if (
    !gangs.length
  ) {
    return {
      content:
        "🏴 Ainda não existem gangues cadastradas.",

      embeds:
        [],

      components:
        []
    };
  }

  const totalPages =
    Math.max(
      1,
      Math.ceil(
        gangs.length /
        PAGE_SIZE
      )
    );

  const page =
    clampPage(
      requestedPage,
      totalPages
    );

  const start =
    page *
    PAGE_SIZE;

  const visible =
    gangs.slice(
      start,
      start +
      PAGE_SIZE
    );

  const header =
    new EmbedBuilder()
      .setColor(
        COLOR
      )
      .setTitle(
        "🏴・GANGUES • KUROGANE"
      )
      .setDescription(
        [
          "Conheça as gangues e clãs registrados no RP.",
          "",
          "Clique em uma gangue para ver **líder, membros, territórios e informações públicas**.",
          "",
          `📚 **${gangs.length} gangue(s)** • Página **${page + 1}/${totalPages}**`
        ].join(
          "\n"
        )
      );

  const cards =
    visible.map(
      (
        gang,
        index
      ) => {
        const members =
          gangsDb.countMembers(
            guildId,
            gang.id
          );

        const territories =
          gangsDb.listTerritories(
            guildId,
            gang.id
          );

        const embed =
          new EmbedBuilder()
            .setColor(
              gang.color ||
              COLOR
            )
            .setTitle(
              `${start + index + 1}. 🏴 ${gang.name} [${gang.tag}]`
            )
            .setDescription(
              shortText(
                gang.description,
                180
              )
            )
            .addFields(
              {
                name:
                  "👑 Líder",

                value:
                  gang.leader_id
                    ? `<@${gang.leader_id}>`
                    : "Não definido",

                inline:
                  true
              },

              {
                name:
                  "👥 Membros",

                value:
                  `**${members}**`,

                inline:
                  true
              },

              {
                name:
                  "🗺️ Territórios",

                value:
                  `**${territories.length}**`,

                inline:
                  true
              }
            );

        if (
          gang.image_url
        ) {
          embed.setThumbnail(
            gang.image_url
          );
        }

        return embed;
      }
    );

  const gangButtons =
    new ActionRowBuilder();

  for (
    const gang
    of visible
  ) {
    gangButtons.addComponents(
      new ButtonBuilder()
        .setCustomId(
          `ganglist:view:${guildId}:${gang.id}:${page}`
        )
        .setLabel(
          gang.name.slice(
            0,
            80
          )
        )
        .setEmoji(
          "🏴"
        )
        .setStyle(
          ButtonStyle.Secondary
        )
    );
  }

  const components =
    [
      gangButtons
    ];

  if (
    totalPages >
    1
  ) {
    components.push(
      new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(
              `ganglist:page:${guildId}:${page - 1}`
            )
            .setLabel(
              "Anterior"
            )
            .setEmoji(
              "⬅️"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
            .setDisabled(
              page <=
              0
            ),

          new ButtonBuilder()
            .setCustomId(
              `ganglist:page:${guildId}:${page + 1}`
            )
            .setLabel(
              "Próxima"
            )
            .setEmoji(
              "➡️"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
            .setDisabled(
              page >=
              totalPages - 1
            )
        )
    );
  }

  return {
    content:
      null,

    embeds:
      [
        header,
        ...cards
      ],

    components
  };
}

function buildPublicGangPayload(
  guildId,
  gangId,
  page
) {
  const gang =
    gangsDb.getGangById(
      guildId,
      gangId
    );

  if (
    !gang
  ) {
    return {
      content:
        "❌ Essa gangue não existe mais.",

      embeds:
        [],

      components:
        [
          new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(
                  `ganglist:page:${guildId}:${page}`
                )
                .setLabel(
                  "Voltar"
                )
                .setEmoji(
                  "⬅️"
                )
                .setStyle(
                  ButtonStyle.Secondary
                )
            )
        ]
    };
  }

  const members =
    gangsDb.countMembers(
      guildId,
      gang.id
    );

  const embed =
    new EmbedBuilder()
      .setColor(
        gang.color ||
        COLOR
      )
      .setTitle(
        `🏴・${gang.name} [${gang.tag}]`
      )
      .setDescription(
        gang.description ||
        "Nenhuma descrição pública definida."
      )
      .addFields(
        {
          name:
            "👑 Líder",

          value:
            gang.leader_id
              ? `<@${gang.leader_id}>`
              : "Não definido",

          inline:
            true
        },

        {
          name:
            "👥 Membros",

          value:
            `**${members}**`,

          inline:
            true
        },

        {
          name:
            "🎟️ Capacidade",

          value:
            gang.capacity
              ? `**${gang.capacity}**`
              : "Sem limite",

          inline:
            true
        },

        {
          name:
            "🗺️ Territórios controlados",

          value:
            publicTerritoryText(
              guildId,
              gang.id
            ),

          inline:
            false
        }
      )
      .setFooter({
        text:
          "GAKURAN RP IMPACT BR • Sistema de Gangues"
      })
      .setTimestamp();

  if (
    gang.image_url
  ) {
    embed.setImage(
      gang.image_url
    );
  }

  return {
    content:
      null,

    embeds:
      [
        embed
      ],

    components:
      [
        new ActionRowBuilder()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(
                `ganglist:page:${guildId}:${page}`
              )
              .setLabel(
                "Voltar às gangues"
              )
              .setEmoji(
                "⬅️"
              )
              .setStyle(
                ButtonStyle.Secondary
              )
          )
      ]
  };
}

/* ==========================================================
                     PAINEL DA GANGUE
========================================================== */

function buildGangPanelEmbed(
  guildId,
  gang
) {
  const memberCount =
    gangsDb.countMembers(
      guildId,
      gang.id
    );

  const territories =
    gangsDb.listTerritories(
      guildId,
      gang.id
    );

  const embed =
    new EmbedBuilder()
      .setColor(
        gang.color ||
        COLOR
      )
      .setTitle(
        `🏴・PAINEL DA GANGUE • ${gang.name} [${gang.tag}]`
      )
      .setDescription(
        gang.description ||
        "Nenhuma descrição definida."
      )
      .addFields(
        {
          name:
            "👑 Líder",

          value:
            gang.leader_id
              ? `<@${gang.leader_id}>`
              : "Não definido",

          inline:
            true
        },

        {
          name:
            "👥 Membros",

          value:
            `**${memberCount}**`,

          inline:
            true
        },

        {
          name:
            "🎟️ Vagas",

          value:
            formatCapacity(
              gang,
              memberCount
            ),

          inline:
            true
        },

        {
          name:
            "📍 Local privado",

          value:
            gang.location ||
            "Não definido",

          inline:
            false
        },

        {
          name:
            "🗺️ Territórios",

          value:
            territories.length
              ? territories
                  .slice(
                    0,
                    8
                  )
                  .map(
                    territory =>
                      `• ${territory.name}`
                  )
                  .join(
                    "\n"
                  )
              : "Nenhum território controlado.",

          inline:
            false
        }
      )
      .setFooter({
        text:
          "Membros veem informações privadas. Líderes administram pelos botões."
      })
      .setTimestamp();

  if (
    gang.image_url
  ) {
    embed.setThumbnail(
      gang.image_url
    );
  }

  return embed;
}

function buildGangPanelComponents(
  interaction,
  gang
) {
  const manager =
    canManageGang(
      interaction,
      gang
    );

  if (
    !manager
  ) {
    return [
      new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(
              `gangpanel:members:${gang.id}`
            )
            .setLabel(
              "Membros"
            )
            .setEmoji(
              "👥"
            )
            .setStyle(
              ButtonStyle.Secondary
            ),

          new ButtonBuilder()
            .setCustomId(
              `gangpanel:activities:${gang.id}`
            )
            .setLabel(
              "Atividades"
            )
            .setEmoji(
              "🎯"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
        )
    ];
  }

  const rows =
    [
      new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(
              `gangpanel:add:${gang.id}`
            )
            .setLabel(
              "Adicionar membro"
            )
            .setEmoji(
              "➕"
            )
            .setStyle(
              ButtonStyle.Success
            ),

          new ButtonBuilder()
            .setCustomId(
              `gangpanel:remove:${gang.id}`
            )
            .setLabel(
              "Remover membro"
            )
            .setEmoji(
              "➖"
            )
            .setStyle(
              ButtonStyle.Danger
            ),

          new ButtonBuilder()
            .setCustomId(
              `gangpanel:members:${gang.id}`
            )
            .setLabel(
              "Membros"
            )
            .setEmoji(
              "👥"
            )
            .setStyle(
              ButtonStyle.Secondary
            ),

          new ButtonBuilder()
            .setCustomId(
              `gangpanel:edit:${gang.id}`
            )
            .setLabel(
              "Editar"
            )
            .setEmoji(
              "✏️"
            )
            .setStyle(
              ButtonStyle.Primary
            ),

          new ButtonBuilder()
            .setCustomId(
              `gangpanel:location:${gang.id}`
            )
            .setLabel(
              "Local"
            )
            .setEmoji(
              "📍"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
        ),

      new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(
              `gangpanel:activities:${gang.id}`
            )
            .setLabel(
              "Atividades"
            )
            .setEmoji(
              "🎯"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
        )
    ];

  if (
    isWorldManager(
      interaction
    )
  ) {
    rows[1].addComponents(
      new ButtonBuilder()
        .setCustomId(
          `gangpanel:leader:${gang.id}`
        )
        .setLabel(
          "Trocar líder"
        )
        .setEmoji(
          "👑"
        )
        .setStyle(
          ButtonStyle.Primary
        ),

      new ButtonBuilder()
        .setCustomId(
          "gangpanel:create:0"
        )
        .setLabel(
          "Criar gangue"
        )
        .setEmoji(
          "🆕"
        )
        .setStyle(
          ButtonStyle.Success
        ),

      new ButtonBuilder()
        .setCustomId(
          `gangpanel:delete:${gang.id}`
        )
        .setLabel(
          "Excluir gangue"
        )
        .setEmoji(
          "🗑️"
        )
        .setStyle(
          ButtonStyle.Danger
        )
    );
  }

  return rows;
}

function buildGangPanelPayload(
  interaction,
  gang
) {
  return {
    content:
      null,

    embeds:
      [
        buildGangPanelEmbed(
          interaction.guildId,
          gang
        )
      ],

    components:
      buildGangPanelComponents(
        interaction,
        gang
      )
  };
}

function buildWorldManagerHome(
  interaction
) {
  const gangs =
    gangsDb.listGangs(
      interaction.guildId
    );

  return {
    embeds:
      [
        new EmbedBuilder()
          .setColor(
            COLOR
          )
          .setTitle(
            "🛠️・CENTRAL DE GANGUES"
          )
          .setDescription(
            [
              `Existem **${gangs.length} gangue(s)** cadastradas.`,
              "",
              "Para administrar uma existente:",
              "`/gangue painel gangue:NOME`",
              "",
              "Ou crie uma nova pelo botão abaixo."
            ].join(
              "\n"
            )
          )
          .setTimestamp()
      ],

    components:
      [
        new ActionRowBuilder()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(
                "gangpanel:create:0"
              )
              .setLabel(
                "Criar gangue"
              )
              .setEmoji(
                "🆕"
              )
              .setStyle(
                ButtonStyle.Success
              )
          )
      ]
  };
}

function resolveGangForPanel(
  interaction,
  requestedName = null
) {
  if (
    requestedName
  ) {
    const requested =
      gangsDb.getGangByName(
        interaction.guildId,
        requestedName
      );

    if (
      !requested
    ) {
      return {
        ok:
          false,

        reason:
          "not_found"
      };
    }

    if (
      isWorldManager(
        interaction
      )
    ) {
      return {
        ok:
          true,

        gang:
          requested
      };
    }

    const ownGang =
      gangsDb.getGangForUser(
        interaction.guildId,
        interaction.user.id
      );

    if (
      ownGang?.id ===
      requested.id
    ) {
      return {
        ok:
          true,

        gang:
          requested
      };
    }

    return {
      ok:
        false,

      reason:
        "not_member"
    };
  }

  const byLeader =
    gangsDb.getGangByLeader(
      interaction.guildId,
      interaction.user.id
    );

  if (
    byLeader
  ) {
    return {
      ok:
        true,

      gang:
        byLeader
    };
  }

  const byMember =
    gangsDb.getGangForUser(
      interaction.guildId,
      interaction.user.id
    );

  if (
    byMember
  ) {
    return {
      ok:
        true,

      gang:
        byMember
    };
  }

  if (
    isWorldManager(
      interaction
    )
  ) {
    return {
      ok:
        false,

      reason:
        "manager_home"
    };
  }

  return {
    ok:
      false,

    reason:
      "none"
  };
}

async function addLeaderRole(
  guild,
  userId
) {
  const member =
    guild.members.cache.get(
      userId
    ) ||
    await guild.members
      .fetch(
        userId
      )
      .catch(
        () =>
          null
      );

  if (
    !member
  ) {
    return false;
  }

  const role =
    guild.roles.cache.get(
      gangLeaderRoleId(guild.id)
    );

  if (
    !role
  ) {
    return false;
  }

  await member.roles
    .add(
      role,
      "Definido como líder de gangue"
    )
    .catch(
      () =>
        null
    );

  return true;
}

async function removeLeaderRoleIfUnused(
  guild,
  userId
) {
  if (
    !userId
  ) {
    return;
  }

  const stillLeader =
    gangsDb.getGangByLeader(
      guild.id,
      userId
    );

  if (
    stillLeader
  ) {
    return;
  }

  const member =
    guild.members.cache.get(
      userId
    ) ||
    await guild.members
      .fetch(
        userId
      )
      .catch(
        () =>
          null
      );

  const role =
    guild.roles.cache.get(
      gangLeaderRoleId(guild.id)
    );

  if (
    member &&
    role &&
    member.roles.cache.has(
      role.id
    )
  ) {
    await member.roles
      .remove(
        role,
        "Não é mais líder de gangue"
      )
      .catch(
        () =>
          null
      );
  }
}

/* ==========================================================
                         COMANDO
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName(
      "gangue"
    )
    .setDescription(
      "Sistema central de gangues do servidor."
    )
    .setDMPermission(
      false
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "painel"
          )
          .setDescription(
            "Abre o painel da sua gangue."
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "gangue"
                )
                .setDescription(
                  "Staff: nome ou tag da gangue que deseja administrar."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  80
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "staff"
          )
          .setDescription(
            "Abre o painel administrativo de gangues. Somente Staff."
          )
          .addStringOption(
            option =>
              option
                .setName(
                  "gangue"
                )
                .setDescription(
                  "Nome ou tag da gangue. Se vazio, abre a central."
                )
                .setRequired(
                  false
                )
                .setMaxLength(
                  80
                )
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "lider"
          )
          .setDescription(
            "Abre o painel exclusivo do líder da gangue."
          )
    )

    .addSubcommand(
      sub =>
        sub
          .setName(
            "lista"
          )
          .setDescription(
            "Mostra todas as gangues do RP."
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
    sub ===
    "lista"
  ) {
    return interaction.reply(
      buildGangListPayload(
        interaction.guildId,
        0
      )
    );
  }

  if (
    sub ===
    "staff"
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      return interaction.reply({
        content:
          "❌ Apenas a Staff pode abrir a central administrativa de gangues.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    const requestedName =
      interaction.options
        .getString(
          "gangue"
        );

    if (
      !requestedName
    ) {
      return interaction.reply({
        ...buildStaffGangHome(
          interaction
        ),

        flags:
          MessageFlags.Ephemeral
      });
    }

    const gang =
      gangsDb.getGangByName(
        interaction.guildId,
        requestedName
      );

    if (
      !gang
    ) {
      return interaction.reply({
        content:
          "❌ Gangue não encontrada.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      ...buildStaffGangPanel(
        interaction,
        gang
      ),

      flags:
        MessageFlags.Ephemeral
    });
  }

  if (
    sub ===
    "lider"
  ) {
    const gang =
      gangsDb.getGangByLeader(
        interaction.guildId,
        interaction.user.id
      );

    if (
      !gang
    ) {
      return interaction.reply({
        content:
          "❌ Você não está registrado como líder de nenhuma gangue.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      ...buildLeaderGangPanel(
        interaction,
        gang
      ),

      flags:
        MessageFlags.Ephemeral
    });
  }

  if (
    sub ===
    "painel"
  ) {
    const requestedName =
      interaction.options
        .getString(
          "gangue"
        );

    const result =
      resolveGangForPanel(
        interaction,
        requestedName
      );

    if (
      !result.ok
    ) {
      if (
        result.reason ===
        "manager_home"
      ) {
        return interaction.reply({
          ...buildWorldManagerHome(
            interaction
          ),

          flags:
            MessageFlags.Ephemeral
        });
      }

      const messages =
        {
          not_found:
            "❌ Gangue não encontrada.",

          not_member:
            "❌ Você não faz parte dessa gangue.",

          none:
            "❌ Você ainda não está registrado em nenhuma gangue."
        };

      return interaction.reply({
        content:
          messages[
            result.reason
          ] ||
          "❌ Não foi possível localizar sua gangue.",

        flags:
          MessageFlags.Ephemeral
      });
    }

    return interaction.reply({
      ...buildGangPanelPayload(
        interaction,
        result.gang
      ),

      flags:
        MessageFlags.Ephemeral
    });
  }
}

/* ==========================================================
                           BOTÕES
========================================================== */

async function handleButton(
  interaction
) {
  const customId =
    interaction.customId ||
    "";


  if (
    customId.startsWith(
      "gangstaff:"
    )
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      await interaction.reply({
        content:
          "❌ Apenas a Staff pode usar este painel.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const [
      ,
      action,
      rawGangId
    ] =
      customId.split(
        ":"
      );

    const gangId =
      Number(
        rawGangId
      );

    if (
      action ===
      "home"
    ) {
      await interaction.update(
        buildStaffGangHome(
          interaction
        )
      );

      return true;
    }

    const gang =
      gangsDb.getGangById(
        interaction.guildId,
        gangId
      );

    if (
      !gang
    ) {
      await interaction.reply({
        content:
          "❌ Gangue não encontrada.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      action ===
      "refresh" ||
      action ===
      "back"
    ) {
      await interaction.update(
        buildStaffGangPanel(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    if (
      action ===
      "members"
    ) {
      await interaction.update(
        buildGangMembersManager(
          gang,
          interaction.guildId,
          "gangstaff"
        )
      );

      return true;
    }

    if (
      action ===
      "territories"
    ) {
      await interaction.update(
        buildStaffTerritoryManager(
          interaction,
          gang
        )
      );

      return true;
    }

    if (
      action ===
      "tasks"
    ) {
      await interaction.update(
        buildStaffTasksManager(
          interaction,
          gang
        )
      );

      return true;
    }

    if (
      action ===
      "identity"
    ) {
      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangstaff:identitymodal:${gang.id}`
          )
          .setTitle(
            `Identidade • ${gang.name}`
              .slice(
                0,
                45
              )
          );

      const name =
        new TextInputBuilder()
          .setCustomId(
            "name"
          )
          .setLabel(
            "Nome da gangue"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            50
          )
          .setValue(
            gang.name
          );

      const tag =
        new TextInputBuilder()
          .setCustomId(
            "tag"
          )
          .setLabel(
            "Tag"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            6
          )
          .setValue(
            gang.tag
          );

      const hex =
        new TextInputBuilder()
          .setCustomId(
            "hex"
          )
          .setLabel(
            "Cor HEX"
          )
          .setPlaceholder(
            "#FF5B8A"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            7
          )
          .setValue(
            colorToHex(
              gang.color
            )
          );

      const description =
        new TextInputBuilder()
          .setCustomId(
            "description"
          )
          .setLabel(
            "Descrição pública"
          )
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(
            false
          )
          .setMaxLength(
            1000
          );

      if (
        gang.description
      ) {
        description.setValue(
          gang.description.slice(
            0,
            1000
          )
        );
      }

      const image =
        new TextInputBuilder()
          .setCustomId(
            "image"
          )
          .setLabel(
            "URL da logo/imagem"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            false
          )
          .setMaxLength(
            1000
          );

      if (
        gang.image_url
      ) {
        image.setValue(
          gang.image_url.slice(
            0,
            1000
          )
        );
      }

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            name
          ),
        new ActionRowBuilder()
          .addComponents(
            tag
          ),
        new ActionRowBuilder()
          .addComponents(
            hex
          ),
        new ActionRowBuilder()
          .addComponents(
            description
          ),
        new ActionRowBuilder()
          .addComponents(
            image
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    if (
      action ===
      "leader"
    ) {
      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangstaff:leadermodal:${gang.id}`
          )
          .setTitle(
            "Alterar liderança"
          );

      const leader =
        new TextInputBuilder()
          .setCustomId(
            "leader"
          )
          .setLabel(
            "ID ou menção do novo líder"
          )
          .setPlaceholder(
            "123456789012345678"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            50
          );

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            leader
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    if (
      action ===
      "settings"
    ) {
      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangstaff:settingsmodal:${gang.id}`
          )
          .setTitle(
            "Configurações da gangue"
          );

      const location =
        new TextInputBuilder()
          .setCustomId(
            "location"
          )
          .setLabel(
            "Base / local privado"
          )
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(
            false
          )
          .setMaxLength(
            500
          );

      if (
        gang.location
      ) {
        location.setValue(
          gang.location.slice(
            0,
            500
          )
        );
      }

      const capacity =
        new TextInputBuilder()
          .setCustomId(
            "capacity"
          )
          .setLabel(
            "Limite de membros (0 = sem limite)"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            3
          )
          .setValue(
            String(
              gang.capacity ||
              0
            )
          );

      const status =
        new TextInputBuilder()
          .setCustomId(
            "status"
          )
          .setLabel(
            "Status"
          )
          .setPlaceholder(
            "Ativa, Suspensa, Em formação..."
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            40
          )
          .setValue(
            gang.status ||
            "Ativa"
          );

      const notes =
        new TextInputBuilder()
          .setCustomId(
            "staff_notes"
          )
          .setLabel(
            "Notas internas da Staff"
          )
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(
            false
          )
          .setMaxLength(
            1000
          );

      if (
        gang.staff_notes
      ) {
        notes.setValue(
          gang.staff_notes.slice(
            0,
            1000
          )
        );
      }

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            location
          ),
        new ActionRowBuilder()
          .addComponents(
            capacity
          ),
        new ActionRowBuilder()
          .addComponents(
            status
          ),
        new ActionRowBuilder()
          .addComponents(
            notes
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    if (
      action ===
      "add" ||
      action ===
      "remove"
    ) {
      const adding =
        action ===
        "add";

      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangstaff:${adding ? "addmodal" : "removemodal"}:${gang.id}`
          )
          .setTitle(
            adding
              ? "Adicionar membro"
              : "Remover membro"
          );

      const user =
        new TextInputBuilder()
          .setCustomId(
            "user"
          )
          .setLabel(
            "ID ou menção do usuário"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            50
          );

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            user
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    if (
      action ===
      "newtask"
    ) {
      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangstaff:newtaskmodal:${gang.id}`
          )
          .setTitle(
            "Nova task da gangue"
          );

      const title =
        new TextInputBuilder()
          .setCustomId(
            "title"
          )
          .setLabel(
            "Título da task"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            100
          );

      const description =
        new TextInputBuilder()
          .setCustomId(
            "description"
          )
          .setLabel(
            "Objetivo / descrição"
          )
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(
            true
          )
          .setMaxLength(
            1000
          );

      const reward =
        new TextInputBuilder()
          .setCustomId(
            "reward"
          )
          .setLabel(
            "Recompensa"
          )
          .setPlaceholder(
            "Ex.: 20 reputação / ¥5.000 / território..."
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            false
          )
          .setMaxLength(
            300
          );

      const deadline =
        new TextInputBuilder()
          .setCustomId(
            "deadline"
          )
          .setLabel(
            "Prazo"
          )
          .setPlaceholder(
            "Ex.: 30/09 às 23:59 ou Sem prazo"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            false
          )
          .setMaxLength(
            100
          );

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            title
          ),
        new ActionRowBuilder()
          .addComponents(
            description
          ),
        new ActionRowBuilder()
          .addComponents(
            reward
          ),
        new ActionRowBuilder()
          .addComponents(
            deadline
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    if (
      action ===
      "approve" ||
      action ===
      "reopen" ||
      action ===
      "canceltask"
    ) {
      const label =
        action === "approve"
          ? "Aprovar conclusão"
          : action === "reopen"
            ? "Reabrir task"
            : "Cancelar task";

      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangstaff:${action}modal:${gang.id}`
          )
          .setTitle(
            label
          );

      const taskId =
        new TextInputBuilder()
          .setCustomId(
            "task_id"
          )
          .setLabel(
            "ID da task"
          )
          .setPlaceholder(
            "Ex.: 12"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            10
          );

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            taskId
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    return false;
  }

  if (
    customId.startsWith(
      "gangleader:"
    )
  ) {
    const [
      ,
      action,
      rawGangId
    ] =
      customId.split(
        ":"
      );

    const gang =
      gangsDb.getGangById(
        interaction.guildId,
        Number(
          rawGangId
        )
      );

    if (
      !gang ||
      gang.leader_id !==
        interaction.user.id
    ) {
      await interaction.reply({
        content:
          "❌ Este painel pertence ao líder registrado da gangue.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      action ===
      "refresh" ||
      action ===
      "back"
    ) {
      await interaction.update(
        buildLeaderGangPanel(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    if (
      action ===
      "members"
    ) {
      await interaction.update(
        buildGangMembersManager(
          gang,
          interaction.guildId,
          "gangleader"
        )
      );

      return true;
    }

    if (
      action ===
      "territories"
    ) {
      await interaction.update(
        buildLeaderTerritories(
          interaction,
          gang
        )
      );

      return true;
    }

    if (
      action ===
      "tasks"
    ) {
      await interaction.update(
        buildLeaderTasks(
          interaction,
          gang
        )
      );

      return true;
    }

    if (
      action ===
      "profile"
    ) {
      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangleader:profilemodal:${gang.id}`
          )
          .setTitle(
            "Perfil da gangue"
          );

      const description =
        new TextInputBuilder()
          .setCustomId(
            "description"
          )
          .setLabel(
            "Descrição pública"
          )
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(
            false
          )
          .setMaxLength(
            1000
          );

      if (
        gang.description
      ) {
        description.setValue(
          gang.description.slice(
            0,
            1000
          )
        );
      }

      const image =
        new TextInputBuilder()
          .setCustomId(
            "image"
          )
          .setLabel(
            "URL da logo/imagem"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            false
          )
          .setMaxLength(
            1000
          );

      if (
        gang.image_url
      ) {
        image.setValue(
          gang.image_url.slice(
            0,
            1000
          )
        );
      }

      const location =
        new TextInputBuilder()
          .setCustomId(
            "location"
          )
          .setLabel(
            "Base / local privado"
          )
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(
            false
          )
          .setMaxLength(
            500
          );

      if (
        gang.location
      ) {
        location.setValue(
          gang.location.slice(
            0,
            500
          )
        );
      }

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            description
          ),
        new ActionRowBuilder()
          .addComponents(
            image
          ),
        new ActionRowBuilder()
          .addComponents(
            location
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    if (
      action ===
      "add" ||
      action ===
      "remove"
    ) {
      const adding =
        action ===
        "add";

      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangleader:${adding ? "addmodal" : "removemodal"}:${gang.id}`
          )
          .setTitle(
            adding
              ? "Adicionar membro"
              : "Remover membro"
          );

      const user =
        new TextInputBuilder()
          .setCustomId(
            "user"
          )
          .setLabel(
            "ID ou menção do usuário"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            50
          );

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            user
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    if (
      action ===
      "submittask"
    ) {
      const modal =
        new ModalBuilder()
          .setCustomId(
            `gangleader:submittaskmodal:${gang.id}`
          )
          .setTitle(
            "Enviar conclusão da task"
          );

      const taskId =
        new TextInputBuilder()
          .setCustomId(
            "task_id"
          )
          .setLabel(
            "ID da task"
          )
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(
            true
          )
          .setMaxLength(
            10
          );

      const note =
        new TextInputBuilder()
          .setCustomId(
            "note"
          )
          .setLabel(
            "Resumo / prova / observação"
          )
          .setPlaceholder(
            "Explique como a gangue concluiu a task."
          )
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(
            true
          )
          .setMaxLength(
            1000
          );

      modal.addComponents(
        new ActionRowBuilder()
          .addComponents(
            taskId
          ),
        new ActionRowBuilder()
          .addComponents(
            note
          )
      );

      await interaction.showModal(
        modal
      );

      return true;
    }

    return false;
  }

  if (
    customId.startsWith(
      "ganglist:"
    )
  ) {
    const parts =
      customId.split(
        ":"
      );

    const action =
      parts[1];

    const guildId =
      parts[2];

    if (
      guildId !==
      interaction.guildId
    ) {
      return false;
    }

    if (
      action ===
      "page"
    ) {
      await interaction.update(
        buildGangListPayload(
          guildId,
          Number(
            parts[3]
          ) ||
          0
        )
      );

      return true;
    }

    if (
      action ===
      "view"
    ) {
      await interaction.update(
        buildPublicGangPayload(
          guildId,
          Number(
            parts[3]
          ),
          Number(
            parts[4]
          ) ||
          0
        )
      );

      return true;
    }

    return false;
  }


  if (
    customId.startsWith(
      "gangstaff:"
    )
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      await interaction.reply({
        content:
          "❌ Apenas a Staff pode usar este painel.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const [
      ,
      action,
      rawGangId
    ] =
      customId.split(
        ":"
      );

    const gangId =
      Number(
        rawGangId
      );

    const gang =
      gangsDb.getGangById(
        interaction.guildId,
        gangId
      );

    if (
      !gang
    ) {
      await interaction.reply({
        content:
          "❌ Gangue não encontrada.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      action ===
      "identitymodal"
    ) {
      const name =
        interaction.fields
          .getTextInputValue(
            "name"
          )
          .trim();

      const tag =
        interaction.fields
          .getTextInputValue(
            "tag"
          )
          .trim();

      const hex =
        interaction.fields
          .getTextInputValue(
            "hex"
          )
          .trim();

      const description =
        interaction.fields
          .getTextInputValue(
            "description"
          )
          .trim();

      const imageUrl =
        interaction.fields
          .getTextInputValue(
            "image"
          )
          .trim();

      const color =
        parseHexColor(
          hex
        );

      if (
        color ===
        null
      ) {
        await interaction.reply({
          content:
            "❌ HEX inválido. Use algo como `#FF5B8A`.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        !isValidUrl(
          imageUrl
        )
      ) {
        await interaction.reply({
          content:
            "❌ A URL da imagem é inválida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      try {
        const updated =
          gangsDb.updateGang({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            name,

            tag,

            description,

            imageUrl,

            color
          });

        await interaction.update(
          buildStaffGangPanel(
            interaction,
            updated
          )
        );
      } catch (
        error
      ) {
        await interaction.reply({
          content:
            `❌ Não consegui atualizar a identidade: ${error.message}`,

          flags:
            MessageFlags.Ephemeral
        });
      }

      return true;
    }

    if (
      action ===
      "leadermodal"
    ) {
      const newLeaderId =
        extractUserId(
          interaction.fields
            .getTextInputValue(
              "leader"
            )
        );

      if (
        !newLeaderId
      ) {
        await interaction.reply({
          content:
            "❌ Informe um ID ou menção válida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const newLeader =
        interaction.guild.members.cache.get(
          newLeaderId
        ) ||
        await interaction.guild.members
          .fetch(
            newLeaderId
          )
          .catch(
            () =>
              null
          );

      if (
        !newLeader ||
        newLeader.user.bot
      ) {
        await interaction.reply({
          content:
            "❌ Não encontrei um membro válido com esse ID.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const oldLeaderId =
        gang.leader_id;

      try {
        const updated =
          gangsDb.updateGang({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            leaderId:
              newLeaderId
          });

        await addLeaderRole(
          interaction.guild,
          newLeaderId
        );

        await removeLeaderRoleIfUnused(
          interaction.guild,
          oldLeaderId
        );

        await interaction.update(
          buildStaffGangPanel(
            interaction,
            updated
          )
        );
      } catch (
        error
      ) {
        await interaction.reply({
          content:
            `❌ Não consegui trocar o líder: ${error.message}`,

          flags:
            MessageFlags.Ephemeral
        });
      }

      return true;
    }

    if (
      action ===
      "settingsmodal"
    ) {
      const location =
        interaction.fields
          .getTextInputValue(
            "location"
          )
          .trim();

      const capacity =
        Number(
          interaction.fields
            .getTextInputValue(
              "capacity"
            )
            .trim()
        );

      const status =
        interaction.fields
          .getTextInputValue(
            "status"
          )
          .trim();

      const staffNotes =
        interaction.fields
          .getTextInputValue(
            "staff_notes"
          )
          .trim();

      if (
        !Number.isInteger(
          capacity
        ) ||
        capacity <
          0 ||
        capacity >
          500
      ) {
        await interaction.reply({
          content:
            "❌ O limite precisa ser um número entre 0 e 500.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const updated =
        gangsDb.updateGang({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          location,

          capacity,

          status,

          staffNotes
        });

      await interaction.update(
        buildStaffGangPanel(
          interaction,
          updated
        )
      );

      return true;
    }

    if (
      action ===
      "addmodal" ||
      action ===
      "removemodal"
    ) {
      const userId =
        extractUserId(
          interaction.fields
            .getTextInputValue(
              "user"
            )
        );

      if (
        !userId
      ) {
        await interaction.reply({
          content:
            "❌ Informe um ID ou menção válida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        action ===
        "addmodal"
      ) {
        const member =
          interaction.guild.members.cache.get(
            userId
          ) ||
          await interaction.guild.members
            .fetch(
              userId
            )
            .catch(
              () =>
                null
            );

        if (
          !member ||
          member.user.bot
        ) {
          await interaction.reply({
            content:
              "❌ Não encontrei um membro válido no servidor.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }

        const result =
          gangsDb.addMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId,

            addedBy:
              interaction.user.id
          });

        if (
          !result.ok
        ) {
          const messages =
            {
              already_member:
                "⚠️ Essa pessoa já está na gangue.",

              other_gang:
                `❌ Essa pessoa já pertence à gangue **${result.gang?.name || "outra gangue"}**.`,

              full:
                "❌ A gangue atingiu o limite de membros."
            };

          await interaction.reply({
            content:
              messages[
                result.reason
              ] ||
              "❌ Não foi possível adicionar o membro.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      } else {
        const result =
          gangsDb.removeMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId
          });

        if (
          !result.ok
        ) {
          await interaction.reply({
            content:
              result.reason ===
                "leader"
                ? "❌ Troque o líder antes de removê-lo."
                : "❌ Esse usuário não faz parte da gangue.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      }

      await interaction.update(
        buildGangMembersManager(
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          ),
          interaction.guildId,
          "gangstaff"
        )
      );

      return true;
    }

    if (
      action ===
      "newtaskmodal"
    ) {
      const task =
        gangsDb.createTask({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          title:
            interaction.fields
              .getTextInputValue(
                "title"
              ),

          description:
            interaction.fields
              .getTextInputValue(
                "description"
              ),

          reward:
            interaction.fields
              .getTextInputValue(
                "reward"
              ),

          deadline:
            interaction.fields
              .getTextInputValue(
                "deadline"
              ),

          createdBy:
            interaction.user.id
        });

      if (
        !task
      ) {
        await interaction.reply({
          content:
            "❌ Não foi possível criar a task.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      await interaction.update(
        buildStaffTasksManager(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    if (
      action ===
      "approvemodal" ||
      action ===
      "reopenmodal" ||
      action ===
      "canceltaskmodal"
    ) {
      const taskId =
        Number(
          interaction.fields
            .getTextInputValue(
              "task_id"
            )
            .trim()
        );

      if (
        !Number.isInteger(
          taskId
        ) ||
        taskId <
          1
      ) {
        await interaction.reply({
          content:
            "❌ ID de task inválido.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const current =
        gangsDb.getTask(
          interaction.guildId,
          gang.id,
          taskId
        );

      if (
        !current
      ) {
        await interaction.reply({
          content:
            "❌ Não encontrei essa task nesta gangue.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        action ===
        "approvemodal" &&
        current.status !==
          "pending_review"
      ) {
        await interaction.reply({
          content:
            "⚠️ Essa task não está aguardando revisão.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const nextStatus =
        action ===
          "approvemodal"
          ? "completed"
          : action ===
              "reopenmodal"
            ? "active"
            : "cancelled";

      gangsDb.setTaskStatus({
        guildId:
          interaction.guildId,

        gangId:
          gang.id,

        taskId,

        status:
          nextStatus
      });

      await interaction.update(
        buildStaffTasksManager(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    return false;
  }

  if (
    customId.startsWith(
      "gangleader:"
    )
  ) {
    const [
      ,
      action,
      rawGangId
    ] =
      customId.split(
        ":"
      );

    const gang =
      gangsDb.getGangById(
        interaction.guildId,
        Number(
          rawGangId
        )
      );

    if (
      !gang ||
      gang.leader_id !==
        interaction.user.id
    ) {
      await interaction.reply({
        content:
          "❌ Este painel pertence ao líder registrado da gangue.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      action ===
      "profilemodal"
    ) {
      const description =
        interaction.fields
          .getTextInputValue(
            "description"
          )
          .trim();

      const imageUrl =
        interaction.fields
          .getTextInputValue(
            "image"
          )
          .trim();

      const location =
        interaction.fields
          .getTextInputValue(
            "location"
          )
          .trim();

      if (
        !isValidUrl(
          imageUrl
        )
      ) {
        await interaction.reply({
          content:
            "❌ A URL da imagem é inválida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const updated =
        gangsDb.updateGang({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          description,

          imageUrl,

          location
        });

      await interaction.update(
        buildLeaderGangPanel(
          interaction,
          updated
        )
      );

      return true;
    }

    if (
      action ===
      "addmodal" ||
      action ===
      "removemodal"
    ) {
      const userId =
        extractUserId(
          interaction.fields
            .getTextInputValue(
              "user"
            )
        );

      if (
        !userId
      ) {
        await interaction.reply({
          content:
            "❌ Informe um ID ou menção válida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        action ===
        "addmodal"
      ) {
        const member =
          interaction.guild.members.cache.get(
            userId
          ) ||
          await interaction.guild.members
            .fetch(
              userId
            )
            .catch(
              () =>
                null
            );

        if (
          !member ||
          member.user.bot
        ) {
          await interaction.reply({
            content:
              "❌ Não encontrei esse membro no servidor.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }

        const result =
          gangsDb.addMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId,

            addedBy:
              interaction.user.id
          });

        if (
          !result.ok
        ) {
          const messages =
            {
              already_member:
                "⚠️ Essa pessoa já está na sua gangue.",

              other_gang:
                `❌ Essa pessoa já pertence à gangue **${result.gang?.name || "outra gangue"}**.`,

              full:
                "❌ A gangue atingiu o limite de membros."
            };

          await interaction.reply({
            content:
              messages[
                result.reason
              ] ||
              "❌ Não foi possível adicionar o membro.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      } else {
        const result =
          gangsDb.removeMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId
          });

        if (
          !result.ok
        ) {
          await interaction.reply({
            content:
              result.reason ===
                "leader"
                ? "❌ Você não pode remover a si mesmo como líder."
                : "❌ Esse usuário não faz parte da gangue.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      }

      await interaction.update(
        buildGangMembersManager(
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          ),
          interaction.guildId,
          "gangleader"
        )
      );

      return true;
    }

    if (
      action ===
      "submittaskmodal"
    ) {
      const taskId =
        Number(
          interaction.fields
            .getTextInputValue(
              "task_id"
            )
            .trim()
        );

      const note =
        interaction.fields
          .getTextInputValue(
            "note"
          )
          .trim();

      if (
        !Number.isInteger(
          taskId
        ) ||
        taskId <
          1
      ) {
        await interaction.reply({
          content:
            "❌ ID de task inválido.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const result =
        gangsDb.submitTask({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          taskId,

          userId:
            interaction.user.id,

          note
        });

      if (
        !result.ok
      ) {
        await interaction.reply({
          content:
            result.reason ===
              "not_found"
              ? "❌ Não encontrei essa task."
              : "⚠️ Essa task não está ativa para envio.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      await interaction.update(
        buildLeaderTasks(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    return false;
  }

  if (
    !customId.startsWith(
      "gangpanel:"
    )
  ) {
    return false;
  }

  const [
    ,
    action,
    rawGangId
  ] =
    customId.split(
      ":"
    );

  const gangId =
    Number(
      rawGangId
    );

  if (
    action ===
    "create"
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      await interaction.reply({
        content:
          "❌ Apenas Staff ou Gerência de Sistemas RP pode criar gangues.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const modal =
      new ModalBuilder()
        .setCustomId(
          "gangpanel:createmodal:0"
        )
        .setTitle(
          "Criar gangue"
        );

    const name =
      new TextInputBuilder()
        .setCustomId(
          "name"
        )
        .setLabel(
          "Nome da gangue"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        );

    const tag =
      new TextInputBuilder()
        .setCustomId(
          "tag"
        )
        .setLabel(
          "Tag da gangue"
        )
        .setPlaceholder(
          "Ex.: SLA"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          6
        );

    const leader =
      new TextInputBuilder()
        .setCustomId(
          "leader"
        )
        .setLabel(
          "ID ou menção do líder"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        );

    const description =
      new TextInputBuilder()
        .setCustomId(
          "description"
        )
        .setLabel(
          "Descrição pública"
        )
        .setStyle(
          TextInputStyle.Paragraph
        )
        .setRequired(
          false
        )
        .setMaxLength(
          1000
        );

    const image =
      new TextInputBuilder()
        .setCustomId(
          "image"
        )
        .setLabel(
          "URL da imagem"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          false
        )
        .setMaxLength(
          1000
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          name
        ),
      new ActionRowBuilder()
        .addComponents(
          tag
        ),
      new ActionRowBuilder()
        .addComponents(
          leader
        ),
      new ActionRowBuilder()
        .addComponents(
          description
        ),
      new ActionRowBuilder()
        .addComponents(
          image
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  const gang =
    gangsDb.getGangById(
      interaction.guildId,
      gangId
    );

  if (
    !gang
  ) {
    await interaction.reply({
      content:
        "❌ Gangue não encontrada.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const memberGang =
    gangsDb.getGangForUser(
      interaction.guildId,
      interaction.user.id
    );

  const canView =
    isWorldManager(
      interaction
    ) ||
    memberGang?.id ===
      gang.id;

  if (
    !canView
  ) {
    await interaction.reply({
      content:
        "❌ Você não faz parte dessa gangue.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const manager =
    canManageGang(
      interaction,
      gang
    );

  if (
    action ===
    "back"
  ) {
    const refreshed =
      gangsDb.getGangById(
        interaction.guildId,
        gang.id
      );

    await interaction.update(
      buildGangPanelPayload(
        interaction,
        refreshed
      )
    );

    return true;
  }

  if (
    action ===
    "members"
  ) {
    const members =
      gangsDb.listMembers(
        interaction.guildId,
        gang.id
      );

    const text =
      members.length
        ? members
            .slice(
              0,
              40
            )
            .map(
              (
                member,
                index
              ) =>
                `**${index + 1}.** <@${member.user_id}>${
                  member.user_id ===
                    gang.leader_id
                    ? " 👑"
                    : ""
                }`
            )
            .join(
              "\n"
            )
        : "Nenhum membro cadastrado.";

    await interaction.update({
      embeds:
        [
          new EmbedBuilder()
            .setColor(
              gang.color ||
              COLOR
            )
            .setTitle(
              `👥・MEMBROS • ${gang.name}`
            )
            .setDescription(
              [
                `🎟️ **${formatCapacity(gang, members.length)}**`,
                "",
                text
              ].join(
                "\n"
              )
            )
            .setTimestamp()
        ],

      components:
        [
          new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(
                  `gangpanel:back:${gang.id}`
                )
                .setLabel(
                  "Voltar ao painel"
                )
                .setEmoji(
                  "⬅️"
                )
                .setStyle(
                  ButtonStyle.Secondary
                )
            )
        ]
    });

    return true;
  }

  if (
    action ===
    "activities"
  ) {
    const row =
      new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(
              `gangpanel:back:${gang.id}`
            )
            .setLabel(
              "Voltar"
            )
            .setEmoji(
              "⬅️"
            )
            .setStyle(
              ButtonStyle.Secondary
            )
        );

    if (
      manager
    ) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(
            `gangpanel:newactivity:${gang.id}`
          )
          .setLabel(
            "Nova atividade"
          )
          .setEmoji(
            "➕"
          )
          .setStyle(
            ButtonStyle.Success
          ),

        new ButtonBuilder()
          .setCustomId(
            `gangpanel:removeactivity:${gang.id}`
          )
          .setLabel(
            "Remover atividade"
          )
          .setEmoji(
            "🗑️"
          )
          .setStyle(
            ButtonStyle.Danger
          )
      );
    }

    await interaction.update({
      embeds:
        [
          new EmbedBuilder()
            .setColor(
              gang.color ||
              COLOR
            )
            .setTitle(
              `🎯・ATIVIDADES • ${gang.name}`
            )
            .setDescription(
              activityText(
                interaction.guildId,
                gang.id
              )
            )
            .setTimestamp()
        ],

      components:
        [
          row
        ]
    });

    return true;
  }

  if (
    !manager
  ) {
    await interaction.reply({
      content:
        "❌ Apenas o líder registrado ou a Staff pode administrar a gangue.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "add"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `gangpanel:addmodal:${gang.id}`
        )
        .setTitle(
          "Adicionar membro"
        );

    const user =
      new TextInputBuilder()
        .setCustomId(
          "user"
        )
        .setLabel(
          "ID ou menção do usuário"
        )
        .setPlaceholder(
          "123456789012345678"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          user
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  if (
    action ===
    "remove"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `gangpanel:removemodal:${gang.id}`
        )
        .setTitle(
          "Remover membro"
        );

    const user =
      new TextInputBuilder()
        .setCustomId(
          "user"
        )
        .setLabel(
          "ID ou menção do usuário"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          user
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  if (
    action ===
    "edit"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `gangpanel:editmodal:${gang.id}`
        )
        .setTitle(
          `Editar • ${gang.name}`
            .slice(
              0,
              45
            )
        );

    const name =
      new TextInputBuilder()
        .setCustomId(
          "name"
        )
        .setLabel(
          "Nome"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        )
        .setValue(
          gang.name
        );

    const tag =
      new TextInputBuilder()
        .setCustomId(
          "tag"
        )
        .setLabel(
          "Tag"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          6
        )
        .setValue(
          gang.tag
        );

    const description =
      new TextInputBuilder()
        .setCustomId(
          "description"
        )
        .setLabel(
          "Descrição pública"
        )
        .setStyle(
          TextInputStyle.Paragraph
        )
        .setRequired(
          false
        )
        .setMaxLength(
          1000
        );

    if (
      gang.description
    ) {
      description.setValue(
        gang.description.slice(
          0,
          1000
        )
      );
    }

    const image =
      new TextInputBuilder()
        .setCustomId(
          "image"
        )
        .setLabel(
          "URL da imagem"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          false
        )
        .setMaxLength(
          1000
        );

    if (
      gang.image_url
    ) {
      image.setValue(
        gang.image_url.slice(
          0,
          1000
        )
      );
    }

    const capacity =
      new TextInputBuilder()
        .setCustomId(
          "capacity"
        )
        .setLabel(
          "Capacidade (0 = sem limite)"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          3
        )
        .setValue(
          String(
            gang.capacity ||
            0
          )
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          name
        ),
      new ActionRowBuilder()
        .addComponents(
          tag
        ),
      new ActionRowBuilder()
        .addComponents(
          description
        ),
      new ActionRowBuilder()
        .addComponents(
          image
        ),
      new ActionRowBuilder()
        .addComponents(
          capacity
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  if (
    action ===
    "location"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `gangpanel:locationmodal:${gang.id}`
        )
        .setTitle(
          "Local privado"
        );

    const location =
      new TextInputBuilder()
        .setCustomId(
          "location"
        )
        .setLabel(
          "Local/base da gangue"
        )
        .setStyle(
          TextInputStyle.Paragraph
        )
        .setRequired(
          false
        )
        .setMaxLength(
          500
        );

    if (
      gang.location
    ) {
      location.setValue(
        gang.location.slice(
          0,
          500
        )
      );
    }

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          location
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  if (
    action ===
    "newactivity"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `gangpanel:newactivitymodal:${gang.id}`
        )
        .setTitle(
          "Nova atividade"
        );

    const title =
      new TextInputBuilder()
        .setCustomId(
          "title"
        )
        .setLabel(
          "Título"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          100
        );

    const description =
      new TextInputBuilder()
        .setCustomId(
          "description"
        )
        .setLabel(
          "Descrição"
        )
        .setStyle(
          TextInputStyle.Paragraph
        )
        .setRequired(
          false
        )
        .setMaxLength(
          1000
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          title
        ),
      new ActionRowBuilder()
        .addComponents(
          description
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  if (
    action ===
    "removeactivity"
  ) {
    const modal =
      new ModalBuilder()
        .setCustomId(
          `gangpanel:removeactivitymodal:${gang.id}`
        )
        .setTitle(
          "Remover atividade"
        );

    const id =
      new TextInputBuilder()
        .setCustomId(
          "activity_id"
        )
        .setLabel(
          "ID da atividade"
        )
        .setPlaceholder(
          "Ex.: 12"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          10
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          id
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  if (
    action ===
    "leader"
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      return true;
    }

    const modal =
      new ModalBuilder()
        .setCustomId(
          `gangpanel:leadermodal:${gang.id}`
        )
        .setTitle(
          "Trocar líder"
        );

    const leader =
      new TextInputBuilder()
        .setCustomId(
          "leader"
        )
        .setLabel(
          "ID ou menção do novo líder"
        )
        .setStyle(
          TextInputStyle.Short
        )
        .setRequired(
          true
        )
        .setMaxLength(
          50
        );

    modal.addComponents(
      new ActionRowBuilder()
        .addComponents(
          leader
        )
    );

    await interaction.showModal(
      modal
    );

    return true;
  }

  if (
    action ===
    "delete"
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      return true;
    }

    await interaction.update({
      embeds:
        [
          new EmbedBuilder()
            .setColor(
              0xED4245
            )
            .setTitle(
              "⚠️・EXCLUIR GANGUE"
            )
            .setDescription(
              [
                `Tem certeza que deseja excluir **${gang.name} [${gang.tag}]**?`,
                "",
                "Isso remove membros e atividades do sistema.",
                "Os territórios controlados voltarão a ficar livres."
              ].join(
                "\n"
              )
            )
        ],

      components:
        [
          new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(
                  `gangpanel:deleteconfirm:${gang.id}`
                )
                .setLabel(
                  "Excluir definitivamente"
                )
                .setEmoji(
                  "🗑️"
                )
                .setStyle(
                  ButtonStyle.Danger
                ),

              new ButtonBuilder()
                .setCustomId(
                  `gangpanel:back:${gang.id}`
                )
                .setLabel(
                  "Cancelar"
                )
                .setStyle(
                  ButtonStyle.Secondary
                )
            )
        ]
    });

    return true;
  }

  if (
    action ===
    "deleteconfirm"
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      return true;
    }

    const oldLeader =
      gang.leader_id;

    gangsDb.removeGang(
      interaction.guildId,
      gang.id
    );

    await removeLeaderRoleIfUnused(
      interaction.guild,
      oldLeader
    );

    await interaction.update({
      content:
        `🗑️ A gangue **${gang.name} [${gang.tag}]** foi excluída.`,

      embeds:
        [],

      components:
        []
    });

    return true;
  }

  return false;
}

/* ==========================================================
                           MODAIS
========================================================== */


async function handleSelectMenu(
  interaction
) {
  const customId =
    interaction.customId ||
    "";

  if (
    !customId.startsWith(
      "gangstaff:"
    )
  ) {
    return false;
  }

  if (
    !isWorldManager(
      interaction
    )
  ) {
    await interaction.reply({
      content:
        "❌ Apenas a Staff pode usar este menu.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  const [
    ,
    action,
    rawGangId
  ] =
    customId.split(
      ":"
    );

  if (
    action ===
    "choose"
  ) {
    const gangId =
      Number(
        interaction.values?.[0]
      );

    const gang =
      gangsDb.getGangById(
        interaction.guildId,
        gangId
      );

    if (
      !gang
    ) {
      await interaction.reply({
        content:
          "❌ Gangue não encontrada.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await interaction.update(
      buildStaffGangPanel(
        interaction,
        gang
      )
    );

    return true;
  }

  const gangId =
    Number(
      rawGangId
    );

  const gang =
    gangsDb.getGangById(
      interaction.guildId,
      gangId
    );

  if (
    !gang
  ) {
    await interaction.reply({
      content:
        "❌ Gangue não encontrada.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "territoryassign"
  ) {
    const territoryId =
      Number(
        interaction.values?.[0]
      );

    const updated =
      territoriesDb.setGang(
        interaction.guildId,
        territoryId,
        gang.id
      );

    if (
      !updated
    ) {
      await interaction.reply({
        content:
          "❌ Não consegui atribuir esse território.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await interaction.update(
      buildStaffTerritoryManager(
        interaction,
        gangsDb.getGangById(
          interaction.guildId,
          gang.id
        )
      )
    );

    return true;
  }

  if (
    action ===
    "territoryremove"
  ) {
    const territoryId =
      Number(
        interaction.values?.[0]
      );

    const territory =
      territoriesDb.getTerritoryById(
        interaction.guildId,
        territoryId
      );

    if (
      !territory ||
      Number(
        territory.gang_id
      ) !==
        Number(
          gang.id
        )
    ) {
      await interaction.reply({
        content:
          "❌ Esse território não pertence mais a esta gangue.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    territoriesDb.setGang(
      interaction.guildId,
      territoryId,
      null
    );

    await interaction.update(
      buildStaffTerritoryManager(
        interaction,
        gangsDb.getGangById(
          interaction.guildId,
          gang.id
        )
      )
    );

    return true;
  }

  return false;
}

async function handleModal(
  interaction
) {
  const customId =
    interaction.customId ||
    "";


  if (
    customId.startsWith(
      "gangstaff:"
    )
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      await interaction.reply({
        content:
          "❌ Apenas a Staff pode usar este painel.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const [
      ,
      action,
      rawGangId
    ] =
      customId.split(
        ":"
      );

    const gangId =
      Number(
        rawGangId
      );

    const gang =
      gangsDb.getGangById(
        interaction.guildId,
        gangId
      );

    if (
      !gang
    ) {
      await interaction.reply({
        content:
          "❌ Gangue não encontrada.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      action ===
      "identitymodal"
    ) {
      const name =
        interaction.fields
          .getTextInputValue(
            "name"
          )
          .trim();

      const tag =
        interaction.fields
          .getTextInputValue(
            "tag"
          )
          .trim();

      const hex =
        interaction.fields
          .getTextInputValue(
            "hex"
          )
          .trim();

      const description =
        interaction.fields
          .getTextInputValue(
            "description"
          )
          .trim();

      const imageUrl =
        interaction.fields
          .getTextInputValue(
            "image"
          )
          .trim();

      const color =
        parseHexColor(
          hex
        );

      if (
        color ===
        null
      ) {
        await interaction.reply({
          content:
            "❌ HEX inválido. Use algo como `#FF5B8A`.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        !isValidUrl(
          imageUrl
        )
      ) {
        await interaction.reply({
          content:
            "❌ A URL da imagem é inválida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      try {
        const updated =
          gangsDb.updateGang({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            name,

            tag,

            description,

            imageUrl,

            color
          });

        await interaction.update(
          buildStaffGangPanel(
            interaction,
            updated
          )
        );
      } catch (
        error
      ) {
        await interaction.reply({
          content:
            `❌ Não consegui atualizar a identidade: ${error.message}`,

          flags:
            MessageFlags.Ephemeral
        });
      }

      return true;
    }

    if (
      action ===
      "leadermodal"
    ) {
      const newLeaderId =
        extractUserId(
          interaction.fields
            .getTextInputValue(
              "leader"
            )
        );

      if (
        !newLeaderId
      ) {
        await interaction.reply({
          content:
            "❌ Informe um ID ou menção válida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const newLeader =
        interaction.guild.members.cache.get(
          newLeaderId
        ) ||
        await interaction.guild.members
          .fetch(
            newLeaderId
          )
          .catch(
            () =>
              null
          );

      if (
        !newLeader ||
        newLeader.user.bot
      ) {
        await interaction.reply({
          content:
            "❌ Não encontrei um membro válido com esse ID.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const oldLeaderId =
        gang.leader_id;

      try {
        const updated =
          gangsDb.updateGang({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            leaderId:
              newLeaderId
          });

        await addLeaderRole(
          interaction.guild,
          newLeaderId
        );

        await removeLeaderRoleIfUnused(
          interaction.guild,
          oldLeaderId
        );

        await interaction.update(
          buildStaffGangPanel(
            interaction,
            updated
          )
        );
      } catch (
        error
      ) {
        await interaction.reply({
          content:
            `❌ Não consegui trocar o líder: ${error.message}`,

          flags:
            MessageFlags.Ephemeral
        });
      }

      return true;
    }

    if (
      action ===
      "settingsmodal"
    ) {
      const location =
        interaction.fields
          .getTextInputValue(
            "location"
          )
          .trim();

      const capacity =
        Number(
          interaction.fields
            .getTextInputValue(
              "capacity"
            )
            .trim()
        );

      const status =
        interaction.fields
          .getTextInputValue(
            "status"
          )
          .trim();

      const staffNotes =
        interaction.fields
          .getTextInputValue(
            "staff_notes"
          )
          .trim();

      if (
        !Number.isInteger(
          capacity
        ) ||
        capacity <
          0 ||
        capacity >
          500
      ) {
        await interaction.reply({
          content:
            "❌ O limite precisa ser um número entre 0 e 500.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const updated =
        gangsDb.updateGang({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          location,

          capacity,

          status,

          staffNotes
        });

      await interaction.update(
        buildStaffGangPanel(
          interaction,
          updated
        )
      );

      return true;
    }

    if (
      action ===
      "addmodal" ||
      action ===
      "removemodal"
    ) {
      const userId =
        extractUserId(
          interaction.fields
            .getTextInputValue(
              "user"
            )
        );

      if (
        !userId
      ) {
        await interaction.reply({
          content:
            "❌ Informe um ID ou menção válida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        action ===
        "addmodal"
      ) {
        const member =
          interaction.guild.members.cache.get(
            userId
          ) ||
          await interaction.guild.members
            .fetch(
              userId
            )
            .catch(
              () =>
                null
            );

        if (
          !member ||
          member.user.bot
        ) {
          await interaction.reply({
            content:
              "❌ Não encontrei um membro válido no servidor.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }

        const result =
          gangsDb.addMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId,

            addedBy:
              interaction.user.id
          });

        if (
          !result.ok
        ) {
          const messages =
            {
              already_member:
                "⚠️ Essa pessoa já está na gangue.",

              other_gang:
                `❌ Essa pessoa já pertence à gangue **${result.gang?.name || "outra gangue"}**.`,

              full:
                "❌ A gangue atingiu o limite de membros."
            };

          await interaction.reply({
            content:
              messages[
                result.reason
              ] ||
              "❌ Não foi possível adicionar o membro.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      } else {
        const result =
          gangsDb.removeMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId
          });

        if (
          !result.ok
        ) {
          await interaction.reply({
            content:
              result.reason ===
                "leader"
                ? "❌ Troque o líder antes de removê-lo."
                : "❌ Esse usuário não faz parte da gangue.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      }

      await interaction.update(
        buildGangMembersManager(
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          ),
          interaction.guildId,
          "gangstaff"
        )
      );

      return true;
    }

    if (
      action ===
      "newtaskmodal"
    ) {
      const task =
        gangsDb.createTask({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          title:
            interaction.fields
              .getTextInputValue(
                "title"
              ),

          description:
            interaction.fields
              .getTextInputValue(
                "description"
              ),

          reward:
            interaction.fields
              .getTextInputValue(
                "reward"
              ),

          deadline:
            interaction.fields
              .getTextInputValue(
                "deadline"
              ),

          createdBy:
            interaction.user.id
        });

      if (
        !task
      ) {
        await interaction.reply({
          content:
            "❌ Não foi possível criar a task.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      await interaction.update(
        buildStaffTasksManager(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    if (
      action ===
      "approvemodal" ||
      action ===
      "reopenmodal" ||
      action ===
      "canceltaskmodal"
    ) {
      const taskId =
        Number(
          interaction.fields
            .getTextInputValue(
              "task_id"
            )
            .trim()
        );

      if (
        !Number.isInteger(
          taskId
        ) ||
        taskId <
          1
      ) {
        await interaction.reply({
          content:
            "❌ ID de task inválido.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const current =
        gangsDb.getTask(
          interaction.guildId,
          gang.id,
          taskId
        );

      if (
        !current
      ) {
        await interaction.reply({
          content:
            "❌ Não encontrei essa task nesta gangue.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        action ===
        "approvemodal" &&
        current.status !==
          "pending_review"
      ) {
        await interaction.reply({
          content:
            "⚠️ Essa task não está aguardando revisão.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const nextStatus =
        action ===
          "approvemodal"
          ? "completed"
          : action ===
              "reopenmodal"
            ? "active"
            : "cancelled";

      gangsDb.setTaskStatus({
        guildId:
          interaction.guildId,

        gangId:
          gang.id,

        taskId,

        status:
          nextStatus
      });

      await interaction.update(
        buildStaffTasksManager(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    return false;
  }

  if (
    customId.startsWith(
      "gangleader:"
    )
  ) {
    const [
      ,
      action,
      rawGangId
    ] =
      customId.split(
        ":"
      );

    const gang =
      gangsDb.getGangById(
        interaction.guildId,
        Number(
          rawGangId
        )
      );

    if (
      !gang ||
      gang.leader_id !==
        interaction.user.id
    ) {
      await interaction.reply({
        content:
          "❌ Este painel pertence ao líder registrado da gangue.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      action ===
      "profilemodal"
    ) {
      const description =
        interaction.fields
          .getTextInputValue(
            "description"
          )
          .trim();

      const imageUrl =
        interaction.fields
          .getTextInputValue(
            "image"
          )
          .trim();

      const location =
        interaction.fields
          .getTextInputValue(
            "location"
          )
          .trim();

      if (
        !isValidUrl(
          imageUrl
        )
      ) {
        await interaction.reply({
          content:
            "❌ A URL da imagem é inválida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const updated =
        gangsDb.updateGang({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          description,

          imageUrl,

          location
        });

      await interaction.update(
        buildLeaderGangPanel(
          interaction,
          updated
        )
      );

      return true;
    }

    if (
      action ===
      "addmodal" ||
      action ===
      "removemodal"
    ) {
      const userId =
        extractUserId(
          interaction.fields
            .getTextInputValue(
              "user"
            )
        );

      if (
        !userId
      ) {
        await interaction.reply({
          content:
            "❌ Informe um ID ou menção válida.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      if (
        action ===
        "addmodal"
      ) {
        const member =
          interaction.guild.members.cache.get(
            userId
          ) ||
          await interaction.guild.members
            .fetch(
              userId
            )
            .catch(
              () =>
                null
            );

        if (
          !member ||
          member.user.bot
        ) {
          await interaction.reply({
            content:
              "❌ Não encontrei esse membro no servidor.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }

        const result =
          gangsDb.addMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId,

            addedBy:
              interaction.user.id
          });

        if (
          !result.ok
        ) {
          const messages =
            {
              already_member:
                "⚠️ Essa pessoa já está na sua gangue.",

              other_gang:
                `❌ Essa pessoa já pertence à gangue **${result.gang?.name || "outra gangue"}**.`,

              full:
                "❌ A gangue atingiu o limite de membros."
            };

          await interaction.reply({
            content:
              messages[
                result.reason
              ] ||
              "❌ Não foi possível adicionar o membro.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      } else {
        const result =
          gangsDb.removeMember({
            guildId:
              interaction.guildId,

            gangId:
              gang.id,

            userId
          });

        if (
          !result.ok
        ) {
          await interaction.reply({
            content:
              result.reason ===
                "leader"
                ? "❌ Você não pode remover a si mesmo como líder."
                : "❌ Esse usuário não faz parte da gangue.",

            flags:
              MessageFlags.Ephemeral
          });

          return true;
        }
      }

      await interaction.update(
        buildGangMembersManager(
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          ),
          interaction.guildId,
          "gangleader"
        )
      );

      return true;
    }

    if (
      action ===
      "submittaskmodal"
    ) {
      const taskId =
        Number(
          interaction.fields
            .getTextInputValue(
              "task_id"
            )
            .trim()
        );

      const note =
        interaction.fields
          .getTextInputValue(
            "note"
          )
          .trim();

      if (
        !Number.isInteger(
          taskId
        ) ||
        taskId <
          1
      ) {
        await interaction.reply({
          content:
            "❌ ID de task inválido.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      const result =
        gangsDb.submitTask({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          taskId,

          userId:
            interaction.user.id,

          note
        });

      if (
        !result.ok
      ) {
        await interaction.reply({
          content:
            result.reason ===
              "not_found"
              ? "❌ Não encontrei essa task."
              : "⚠️ Essa task não está ativa para envio.",

          flags:
            MessageFlags.Ephemeral
        });

        return true;
      }

      await interaction.update(
        buildLeaderTasks(
          interaction,
          gangsDb.getGangById(
            interaction.guildId,
            gang.id
          )
        )
      );

      return true;
    }

    return false;
  }

  if (
    !customId.startsWith(
      "gangpanel:"
    )
  ) {
    return false;
  }

  const [
    ,
    action,
    rawGangId
  ] =
    customId.split(
      ":"
    );

  if (
    action ===
    "createmodal"
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      await interaction.reply({
        content:
          "❌ Você não tem permissão para criar gangues.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const name =
      interaction.fields
        .getTextInputValue(
          "name"
        )
        .trim();

    const tag =
      interaction.fields
        .getTextInputValue(
          "tag"
        )
        .trim();

    const leaderId =
      extractUserId(
        interaction.fields
          .getTextInputValue(
            "leader"
          )
      );

    const description =
      interaction.fields
        .getTextInputValue(
          "description"
        )
        .trim();

    const imageUrl =
      interaction.fields
        .getTextInputValue(
          "image"
        )
        .trim();

    if (
      !leaderId
    ) {
      await interaction.reply({
        content:
          "❌ ID ou menção do líder inválido.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      !isValidUrl(
        imageUrl
      )
    ) {
      await interaction.reply({
        content:
          "❌ A URL da imagem é inválida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const leaderMember =
      interaction.guild.members.cache.get(
        leaderId
      ) ||
      await interaction.guild.members
        .fetch(
          leaderId
        )
        .catch(
          () =>
            null
        );

    if (
      !leaderMember
    ) {
      await interaction.reply({
        content:
          "❌ Não encontrei o líder no servidor.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    try {
      const gang =
        gangsDb.createGang({
          guildId:
            interaction.guildId,

          name,

          tag,

          leaderId,

          description,

          imageUrl,

          createdBy:
            interaction.user.id
        });

      await addLeaderRole(
        interaction.guild,
        leaderId
      );

      await interaction.reply({
        content: [
          "✅ **GANGUE CRIADA**",
          "",
          `🏴 **${gang.name} [${gang.tag}]**`,
          `👑 Líder: <@${gang.leader_id}>`,
          "",
          "Use `/gangue painel` para configurar localização, capacidade, membros e atividades."
        ].join(
          "\n"
        ),

        flags:
          MessageFlags.Ephemeral
      });
    } catch (
      error
    ) {
      console.error(
        "❌ Erro ao criar gangue:",
        error
      );

      await interaction.reply({
        content:
          `❌ Não consegui criar a gangue: ${error.message}`,

        flags:
          MessageFlags.Ephemeral
      });
    }

    return true;
  }

  const gangId =
    Number(
      rawGangId
    );

  const gang =
    gangsDb.getGangById(
      interaction.guildId,
      gangId
    );

  if (
    !gang
  ) {
    await interaction.reply({
      content:
        "❌ Gangue não encontrada.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    !canManageGang(
      interaction,
      gang
    )
  ) {
    await interaction.reply({
      content:
        "❌ Apenas o líder registrado ou a Staff pode administrar essa gangue.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "addmodal"
  ) {
    const userId =
      extractUserId(
        interaction.fields
          .getTextInputValue(
            "user"
          )
      );

    if (
      !userId
    ) {
      await interaction.reply({
        content:
          "❌ Informe um ID ou menção válida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const member =
      interaction.guild.members.cache.get(
        userId
      ) ||
      await interaction.guild.members
        .fetch(
          userId
        )
        .catch(
          () =>
            null
        );

    if (
      !member
    ) {
      await interaction.reply({
        content:
          "❌ Não encontrei esse usuário no servidor.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      member.user.bot
    ) {
      await interaction.reply({
        content:
          "❌ Bots não podem ser adicionados à gangue.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const result =
      gangsDb.addMember({
        guildId:
          interaction.guildId,

        gangId:
          gang.id,

        userId,

        addedBy:
          interaction.user.id
      });

    if (
      !result.ok
    ) {
      const messages =
        {
          already_member:
            "⚠️ Essa pessoa já faz parte da gangue.",

          other_gang:
            `❌ Essa pessoa já pertence à gangue **${result.gang?.name || "outra gangue"}**.`,

          full:
            "❌ A gangue atingiu a capacidade máxima.",

          gang_not_found:
            "❌ Gangue não encontrada."
        };

      await interaction.reply({
        content:
          messages[
            result.reason
          ] ||
          "❌ Não foi possível adicionar o membro.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await interaction.reply({
      content:
        `✅ ${member} foi adicionado à **${gang.name}**.`,

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "removemodal"
  ) {
    const userId =
      extractUserId(
        interaction.fields
          .getTextInputValue(
            "user"
          )
      );

    if (
      !userId
    ) {
      await interaction.reply({
        content:
          "❌ Informe um ID ou menção válida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const result =
      gangsDb.removeMember({
        guildId:
          interaction.guildId,

        gangId:
          gang.id,

        userId
      });

    if (
      !result.ok
    ) {
      const messages =
        {
          leader:
            "❌ O líder não pode ser removido. A Staff precisa trocar o líder primeiro.",

          not_member:
            "⚠️ Essa pessoa não faz parte da gangue.",

          gang_not_found:
            "❌ Gangue não encontrada."
        };

      await interaction.reply({
        content:
          messages[
            result.reason
          ] ||
          "❌ Não foi possível remover o membro.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    await interaction.reply({
      content:
        `✅ <@${userId}> foi removido de **${gang.name}**.`,

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "editmodal"
  ) {
    const name =
      interaction.fields
        .getTextInputValue(
          "name"
        )
        .trim();

    const tag =
      interaction.fields
        .getTextInputValue(
          "tag"
        )
        .trim();

    const description =
      interaction.fields
        .getTextInputValue(
          "description"
        )
        .trim();

    const imageUrl =
      interaction.fields
        .getTextInputValue(
          "image"
        )
        .trim();

    const capacityRaw =
      interaction.fields
        .getTextInputValue(
          "capacity"
        )
        .trim();

    const capacity =
      Number(
        capacityRaw
      );

    if (
      !Number.isInteger(
        capacity
      ) ||
      capacity <
        0 ||
      capacity >
        500
    ) {
      await interaction.reply({
        content:
          "❌ A capacidade precisa ser um número entre 0 e 500.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    if (
      !isValidUrl(
        imageUrl
      )
    ) {
      await interaction.reply({
        content:
          "❌ A URL da imagem é inválida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    try {
      const updated =
        gangsDb.updateGang({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          name,

          tag,

          description,

          imageUrl,

          capacity
        });

      await interaction.reply({
        content:
          `✅ **${updated.name} [${updated.tag}]** foi atualizada.`,

        flags:
          MessageFlags.Ephemeral
      });
    } catch (
      error
    ) {
      await interaction.reply({
        content:
          `❌ Não consegui editar a gangue: ${error.message}`,

        flags:
          MessageFlags.Ephemeral
      });
    }

    return true;
  }

  if (
    action ===
    "locationmodal"
  ) {
    const location =
      interaction.fields
        .getTextInputValue(
          "location"
        )
        .trim();

    gangsDb.updateGang({
      guildId:
        interaction.guildId,

      gangId:
        gang.id,

      location
    });

    await interaction.reply({
      content:
        location
          ? `✅ Local privado definido como:\n**${location}**`
          : "✅ O local privado foi removido.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "newactivitymodal"
  ) {
    const title =
      interaction.fields
        .getTextInputValue(
          "title"
        )
        .trim();

    const description =
      interaction.fields
        .getTextInputValue(
          "description"
        )
        .trim();

    const activity =
      gangsDb.addActivity({
        guildId:
          interaction.guildId,

        gangId:
          gang.id,

        title,

        description,

        createdBy:
          interaction.user.id
      });

    await interaction.reply({
      content:
        `✅ Atividade **#${activity.id} • ${activity.title}** adicionada.`,

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "removeactivitymodal"
  ) {
    const activityId =
      Number(
        interaction.fields
          .getTextInputValue(
            "activity_id"
          )
          .trim()
      );

    if (
      !Number.isInteger(
        activityId
      ) ||
      activityId <
        1
    ) {
      await interaction.reply({
        content:
          "❌ ID de atividade inválido.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const removed =
      gangsDb.removeActivity(
        interaction.guildId,
        gang.id,
        activityId
      );

    await interaction.reply({
      content:
        removed
          ? `🗑️ Atividade **#${activityId}** removida.`
          : "❌ Não encontrei essa atividade nesta gangue.",

      flags:
        MessageFlags.Ephemeral
    });

    return true;
  }

  if (
    action ===
    "leadermodal"
  ) {
    if (
      !isWorldManager(
        interaction
      )
    ) {
      return true;
    }

    const newLeaderId =
      extractUserId(
        interaction.fields
          .getTextInputValue(
            "leader"
          )
      );

    if (
      !newLeaderId
    ) {
      await interaction.reply({
        content:
          "❌ ID ou menção inválida.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const newLeader =
      interaction.guild.members.cache.get(
        newLeaderId
      ) ||
      await interaction.guild.members
        .fetch(
          newLeaderId
        )
        .catch(
          () =>
            null
        );

    if (
      !newLeader
    ) {
      await interaction.reply({
        content:
          "❌ Não encontrei esse usuário no servidor.",

        flags:
          MessageFlags.Ephemeral
      });

      return true;
    }

    const oldLeaderId =
      gang.leader_id;

    try {
      const updated =
        gangsDb.updateGang({
          guildId:
            interaction.guildId,

          gangId:
            gang.id,

          leaderId:
            newLeaderId
        });

      await addLeaderRole(
        interaction.guild,
        newLeaderId
      );

      await removeLeaderRoleIfUnused(
        interaction.guild,
        oldLeaderId
      );

      await interaction.reply({
        content:
          `👑 ${newLeader} agora é o líder de **${updated.name}**.`,

        flags:
          MessageFlags.Ephemeral
      });
    } catch (
      error
    ) {
      await interaction.reply({
        content:
          `❌ Não consegui trocar o líder: ${error.message}`,

        flags:
          MessageFlags.Ephemeral
      });
    }

    return true;
  }

  return false;
}

/* ==========================================================
                           EXPORT
========================================================== */

module.exports = {
  data,
  execute,
  handleButton,
  handleSelectMenu,
  handleModal
};
