const {
  PermissionFlagsBits
} = require("discord.js");

const {
  getRoleId
} = require("./guild-customization");

const rolePermissions = require("../systems/permissions/database");
const { PERMISSION_KEYS } = require("../systems/permissions/catalog");

/*
==========================================================
             PERMISSÕES UNIVERSAIS POR SERVIDOR
==========================================================

Nenhum ID de cargo é fixo no código. Cada servidor define seus
recursos pela /central, por /staff e pela aba Permissões do Dashboard.
==========================================================
*/

function guildIdOf(member) {
  return member?.guild?.id || null;
}

function hasRole(member, roleId) {
  if (!member || !roleId) {
    return false;
  }

  return Boolean(
    member.roles?.cache?.has(String(roleId))
  );
}

function isAdministrator(member) {
  if (!member) {
    return false;
  }

  return Boolean(
    member.permissions?.has?.(
      PermissionFlagsBits.Administrator
    )
  );
}


function roleIdsOf(member) {
  const roles = member?.roles?.cache;
  if (!roles || typeof roles.keys !== "function") return [];
  return [...roles.keys()].map(String);
}

function permissionSet(member) {
  const guildId = guildIdOf(member);
  if (!guildId) return new Set();
  return rolePermissions.permissionsForRoleIds(guildId, roleIdsOf(member));
}

function hasNexoraPermission(member, permissionKey) {
  if (!member || !permissionKey || !PERMISSION_KEYS.includes(String(permissionKey))) {
    return false;
  }

  if (String(member.guild?.ownerId || "") === String(member.id || member.user?.id || "")) {
    return true;
  }

  if (isAdministrator(member)) return true;
  return permissionSet(member).has(String(permissionKey));
}

function configuredPermissionRoleIds(member) {
  const guildId = guildIdOf(member);
  if (!guildId) return new Set();
  return rolePermissions.configuredRoleIds(guildId, roleIdsOf(member));
}

function isStaff(member) {
  const guildId = guildIdOf(member);
  const staffRoleId = getRoleId(
    guildId,
    "staff",
    process.env.STAFF_ROLE_ID || null
  );

  return Boolean(
    staffRoleId &&
    hasRole(member, staffRoleId)
  );
}

function professorRoleId(member) {
  return getRoleId(
    guildIdOf(member),
    "professor",
    process.env.PROFESSOR_ROLE_ID || null
  );
}

function adminRoleId(member) {
  return getRoleId(guildIdOf(member), "admin", null);
}

function allCommandsRoleId(member) {
  return getRoleId(guildIdOf(member), "all_commands", null);
}

function canManage(member) {
  return (
    isAdministrator(member) ||
    isStaff(member) ||
    hasRole(member, adminRoleId(member)) ||
    hasRole(
      member,
      allCommandsRoleId(member)
    )
  );
}

function canManageSchool(member) {
  return (
    canManage(member) ||
    hasNexoraPermission(member, "school.manage") ||
    hasRole(
      member,
      professorRoleId(member)
    )
  );
}


function canManagePolice(member) {
  const guildId = guildIdOf(member);
  const policeRoleId = getRoleId(
    guildId,
    "police",
    process.env.POLICE_ROLE_ID || null
  );

  return (
    canManage(member) ||
    hasNexoraPermission(member, "police.manage") ||
    hasRole(member, policeRoleId)
  );
}

function canUseAllBotCommands(member) {
  return (
    isAdministrator(member) ||
    isStaff(member) ||
    hasRole(
      member,
      allCommandsRoleId(member)
    )
  );
}

function canUseKurogramAdmin(member) {
  return (
    isAdministrator(member) ||
    isStaff(member) ||
    hasNexoraPermission(member, "kurogram.manage")
  );
}

module.exports = {
  canManage,
  canManageSchool,
  canUseAllBotCommands,
  canUseKurogramAdmin,
  canManagePolice,
  isAdministrator,
  isStaff,
  professorRoleId,
  adminRoleId,
  allCommandsRoleId,
  hasNexoraPermission,
  configuredPermissionRoleIds,
  permissionSet
};
