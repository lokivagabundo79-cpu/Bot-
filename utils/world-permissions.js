const { canManage, hasNexoraPermission } = require("./permissions");
const { getRoleId } = require("./guild-customization");

function hasWorldManagerRole(member) {
  const roleId = getRoleId(member?.guild?.id, "world_manager", null);
  return Boolean(roleId && member?.roles?.cache?.has(roleId));
}

function canManageWorld(member) {
  if (!member) return false;
  if (canManage(member) || hasNexoraPermission(member, "world.manage")) return true;
  return hasWorldManagerRole(member);
}

function canManageClubs(member) {
  if (!member) return false;

  // Permissão específica nova. world.manage continua válido para não
  // quebrar servidores que já usavam a permissão antiga.
  if (
    canManage(member) ||
    hasNexoraPermission(member, "clubs.manage") ||
    hasNexoraPermission(member, "world.manage")
  ) {
    return true;
  }

  return hasWorldManagerRole(member);
}

module.exports = {
  canManageWorld,
  canManageClubs
};
