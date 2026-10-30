const {
  canManage,
  professorRoleId,
  hasNexoraPermission,
  configuredPermissionRoleIds
} = require("./permissions");

function normalizeRoleName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isProfessorRole(role) {
  const normalized = normalizeRoleName(role?.name);
  if (!normalized) return false;
  const accepted = new Set([
    "professor", "professora", "professores", "docente", "docentes", "teacher", "teachers"
  ]);
  if (accepted.has(normalized)) return true;
  const words = normalized.split(/\s+/g);
  return words.includes("professor") || words.includes("professora") || words.includes("docente") || words.includes("teacher");
}

function hasProfessorRoleByName(member, { onlyUnconfigured = false } = {}) {
  const roles = member?.roles?.cache;
  if (!roles || typeof roles.values !== "function") return false;
  const configured = onlyUnconfigured ? configuredPermissionRoleIds(member) : new Set();
  for (const role of roles.values()) {
    if (!isProfessorRole(role)) continue;
    if (onlyUnconfigured && configured.has(String(role.id))) continue;
    return true;
  }
  return false;
}

function canGivePoints(member, permissionKey = "points.add") {
  if (!member) return false;
  if (canManage(member)) return true;
  if (hasNexoraPermission(member, permissionKey)) return true;

  // Compatibilidade: professor configurado pela Central continua funcionando
  // até que esse cargo receba uma configuração explícita na nova aba Permissões.
  const configured = configuredPermissionRoleIds(member);
  const roleId = professorRoleId(member);
  if (roleId && member.roles?.cache?.has(String(roleId)) && !configured.has(String(roleId))) {
    return ["points.add", "points.mass"].includes(permissionKey);
  }

  // Fallback para servidores antigos. Assim que o cargo é salvo na Central de
  // Permissões, a lista da dashboard passa a ser a fonte de verdade.
  if (["points.add", "points.mass"].includes(permissionKey)) {
    return hasProfessorRoleByName(member, { onlyUnconfigured: true });
  }
  return false;
}

module.exports = {
  canGivePoints,
  hasProfessorRoleByName,
  isProfessorRole
};
