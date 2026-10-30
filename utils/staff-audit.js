const auditDb = require("../systems/audit/database");
const { canManage, canManagePolice } = require("./permissions");
const { canManageWorld } = require("./world-permissions");
const { getRoleId } = require("./guild-customization");

const EXTRA_PRIVILEGED_ROLES = [
  "mission_manager",
  "medical",
  "social_admin",
  "economy_manager",
  "business_manager",
  "territory_ticket_view",
  "blessing_manager"
];

function privileged(member) {
  if (!member) return false;
  if (canManage(member) || canManageWorld(member) || canManagePolice(member)) return true;
  const guildId = member.guild?.id;
  return EXTRA_PRIVILEGED_ROLES.some(key => {
    const roleId = getRoleId(guildId, key, null);
    return roleId && member.roles?.cache?.has(String(roleId));
  });
}

function safeValue(name, value) {
  if (/token|senha|password|secret|credential|webhook/i.test(String(name || ""))) return "[REDACTED]";
  const text = String(value ?? "");
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

function getTargetUser(interaction) {
  if (!interaction?.isChatInputCommand?.()) return null;
  for (const option of interaction.options?.data || []) {
    const stack = option.options?.length ? option.options : [option];
    for (const item of stack) {
      if (item.user?.id) return item.user.id;
    }
  }
  return null;
}

function describeCommand(interaction) {
  const parts = [];
  try {
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand(false);
    if (group) parts.push(group);
    if (sub) parts.push(sub);
  } catch {}

  const details = [];
  for (const option of interaction.options?.data || []) {
    const stack = option.options?.length ? option.options : [option];
    for (const item of stack) {
      if (item.user?.id) details.push(`${item.name}=<@${item.user.id}>`);
      else if (item.channel?.id) details.push(`${item.name}=<#${item.channel.id}>`);
      else if (item.role?.id) details.push(`${item.name}=<@&${item.role.id}>`);
      else if (item.value !== undefined) details.push(`${item.name}=${safeValue(item.name, item.value)}`);
    }
  }

  return {
    actionName: `/${interaction.commandName}${parts.length ? ` ${parts.join(" ")}` : ""}`,
    details: details.join(" • ")
  };
}

function recordInteraction(interaction, success = true) {
  try {
    if (!interaction?.guildId || !interaction?.user?.id || !privileged(interaction.member)) return null;

    let interactionType = "interaction";
    let actionName = "unknown";
    let details = "";
    let targetUserId = null;

    if (interaction.isChatInputCommand?.()) {
      interactionType = "command";
      const command = describeCommand(interaction);
      actionName = command.actionName;
      details = command.details;
      targetUserId = getTargetUser(interaction);
    } else if (interaction.isButton?.()) {
      interactionType = "button";
      actionName = `button:${String(interaction.customId || "unknown").slice(0, 160)}`;
    } else if (interaction.isAnySelectMenu?.() || interaction.isStringSelectMenu?.()) {
      interactionType = "select";
      actionName = `select:${String(interaction.customId || "unknown").slice(0, 160)}`;
      details = (interaction.values || []).map(v => safeValue("value", v)).join(", ").slice(0, 1000);
    } else if (interaction.isModalSubmit?.()) {
      interactionType = "modal";
      actionName = `modal:${String(interaction.customId || "unknown").slice(0, 160)}`;
      details = "Conteúdo do modal omitido da auditoria por segurança.";
    }

    return auditDb.add({
      guildId: interaction.guildId,
      staffId: interaction.user.id,
      interactionType,
      actionName,
      targetUserId,
      channelId: interaction.channelId,
      success,
      details
    });
  } catch (error) {
    console.error("⚠️ Falha ao gravar auditoria da Staff:", error?.message || error);
    return null;
  }
}

module.exports = { recordInteraction, privileged };
