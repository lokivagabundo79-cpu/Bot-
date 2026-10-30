const { PermissionFlagsBits } = require('discord.js');
const schoolDb = require('./school-database');
const pointsDb = require('../../database');
const { getRoleId } = require('../../utils/guild-customization');

function fallbackYearRoles(guildId) {
  return {
    1: getRoleId(guildId, 'year_1', null) || '',
    2: getRoleId(guildId, 'year_2', null) || '',
    3: getRoleId(guildId, 'year_3', null) || ''
  };
}

function settings(guildId) {
  return schoolDb.settings(guildId, fallbackYearRoles(guildId));
}

const YEAR_ROLE_ALIASES = {
  1: ['1o ano', '1 ano', 'primeiro ano', 'ano 1'],
  2: ['2o ano', '2 ano', 'segundo ano', 'ano 2'],
  3: ['3o ano', '3 ano', 'terceiro ano', 'ano 3']
};

function normalizeRoleName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[º°]/g, 'o')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function discoverYearRole(guild, year) {
  const y = Number(year);
  if (!guild?.roles?.cache || !YEAR_ROLE_ALIASES[y]) return null;
  const aliases = YEAR_ROLE_ALIASES[y];
  const roles = [...guild.roles.cache.values()]
    .filter(role => role && !role.managed && role.id !== guild.roles.everyone?.id)
    .sort((a, b) => Number(b.position || 0) - Number(a.position || 0));

  return roles.find(role => {
    const normalized = normalizeRoleName(role.name);
    const compact = normalized.replace(/\s+/g, '');
    return aliases.some(alias => {
      const aliasCompact = alias.replace(/\s+/g, '');
      return normalized === alias ||
        compact === aliasCompact ||
        normalized === `aluno ${alias}` ||
        normalized === `estudante ${alias}`;
    });
  }) || null;
}

function resolveYearRole(guild, year, schoolSettings = settings(guild?.id)) {
  const configuredId = String(schoolSettings?.yearRoles?.[Number(year)] || '');
  const configured = configuredId ? guild?.roles?.cache?.get(configuredId) : null;
  return configured || discoverYearRole(guild, year);
}

function resolvedYearRoleIds(guild, schoolSettings = settings(guild?.id)) {
  const ids = new Set();
  for (const year of [1, 2, 3]) {
    const configuredId = String(schoolSettings?.yearRoles?.[year] || '');
    if (configuredId && guild?.roles?.cache?.has(configuredId)) ids.add(configuredId);
    const discovered = discoverYearRole(guild, year);
    if (discovered?.id) ids.add(String(discovered.id));
  }
  return [...ids];
}

function ensureDefaults(guild) {
  const guildId = String(guild?.id || guild || '');
  schoolDb.ensureLegacyClasses(guildId, [
    { name: 'Turma 1-A', year: 1, roomName: 'Sala A', roleId: getRoleId(guildId, 'class_1a', null) || '', capacity: 0, sortOrder: 0 },
    { name: 'Turma 1-B', year: 1, roomName: 'Sala B', roleId: getRoleId(guildId, 'class_1b', null) || '', capacity: 0, sortOrder: 1 },
    { name: 'Turma 1-C', year: 1, roomName: 'Sala C', roleId: getRoleId(guildId, 'class_1c', null) || '', capacity: 0, sortOrder: 2 }
  ]);

  // Migração v6.26.2: servidores que ainda possuem somente o conjunto legado
  // 1-A/1-B/1-C ganham as turmas equivalentes do 2º e 3º ano. Servidores que
  // já criaram turmas personalizadas não são alterados automaticamente.
  const existing = schoolDb.listClasses(guildId, { activeOnly: false });
  const normalizedNames = existing.map(item => String(item.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
  const legacyOnly = existing.length === 3 && ['turma1a', 'turma1b', 'turma1c'].every(name => normalizedNames.includes(name));
  if (legacyOnly) {
    for (const year of [2, 3]) {
      for (const [index, letter] of ['A', 'B', 'C'].entries()) {
        schoolDb.createClass(guildId, {
          name: `Turma ${year}-${letter}`,
          year,
          roomName: `Sala ${letter}`,
          roleId: '',
          capacity: 0,
          sortOrder: index
        });
      }
    }
  }
  return schoolDb.listClasses(guildId);
}

function hashSeed(seed) {
  const text = String(seed || 'nexora');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let state = hashSeed(seed) || 1;
  return () => {
    state += 0x6D2B79F5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(items, seed) {
  const list = [...items];
  const rand = seededRandom(seed);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function activeClasses(guildId, year = null) {
  return schoolDb.listClasses(guildId, { activeOnly: true, year });
}

function classRoleIds(guildId, year = null) {
  return activeClasses(guildId, year).map(item => String(item.roleId || '')).filter(Boolean);
}

function currentYear(member, schoolSettings = settings(member?.guild?.id)) {
  if (!member?.roles?.cache || !member?.guild) return null;
  const classes = activeClasses(member.guild.id);

  // Considera cargo genérico E cargo de turma ao mesmo tempo. Isso evita que
  // um cargo antigo de 1º Ano faça um aluno da Turma 2-A continuar sendo lido
  // como primeiro ano. Em caso de conflito, o maior ano reconhecido vence.
  for (const year of [3, 2, 1]) {
    const yearRole = resolveYearRole(member.guild, year, schoolSettings);
    const hasYearRole = Boolean(yearRole?.id && member.roles.cache.has(String(yearRole.id)));
    const hasClassRole = classes.some(item =>
      Number(item.year) === year &&
      item.roleId &&
      member.roles.cache.has(String(item.roleId))
    );
    if (hasYearRole || hasClassRole) return year;
  }
  return null;
}

function currentClasses(member, classes = activeClasses(member?.guild?.id)) {
  if (!member?.roles?.cache) return [];
  return classes.filter(item => item.roleId && member.roles.cache.has(String(item.roleId)));
}

function studentsForYear(guild, year, schoolSettings = settings(guild.id)) {
  const y = Number(year);
  return [...guild.members.cache.values()]
    .filter(member => !member.user?.bot)
    .filter(member => currentYear(member, schoolSettings) === y)
    .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'pt-BR'));
}

async function repairMemberSchoolRoles(member, actorId = 'SYSTEM') {
  if (!member?.guild || !member?.roles?.cache || member.user?.bot) {
    return { changed: false, year: null, removedRoleIds: [] };
  }

  const schoolSettings = settings(member.guild.id);
  const year = currentYear(member, schoolSettings);
  if (!year || year <= 1) return { changed: false, year, removedRoleIds: [] };

  const staleIds = new Set();

  // Remove cargos genéricos de anos anteriores, inclusive IDs antigos que
  // foram recuperados pelo nome após migrações de configuração.
  for (const candidateYear of [1, 2, 3]) {
    if (candidateYear >= year) continue;
    const role = resolveYearRole(member.guild, candidateYear, schoolSettings);
    if (role?.id && member.roles.cache.has(String(role.id))) staleIds.add(String(role.id));
  }

  // Remove também turmas de anos anteriores (ex.: ainda estar na 1-A mesmo
  // já tendo cargo da 2-A). Isso corrige acesso e identificação legados.
  for (const schoolClass of activeClasses(member.guild.id)) {
    if (Number(schoolClass.year) >= year) continue;
    const roleId = String(schoolClass.roleId || '');
    if (roleId && member.roles.cache.has(roleId)) staleIds.add(roleId);
  }

  const removable = [...staleIds]
    .map(id => member.guild.roles.cache.get(id))
    .filter(role => role?.editable);

  if (!removable.length) {
    return { changed: false, year, removedRoleIds: [] };
  }

  await member.roles.remove(removable, `Nexora • reparo de progressão escolar • ${actorId}`);
  return {
    changed: true,
    year,
    removedRoleIds: removable.map(role => String(role.id))
  };
}

function classCounts(guild, classes) {
  return Object.fromEntries(classes.map(item => {
    const role = item.roleId ? guild.roles.cache.get(String(item.roleId)) : null;
    const count = role ? role.members.filter(member => !member.user?.bot).size : 0;
    return [item.id, count];
  }));
}

function requireManageableClasses(guild, year) {
  const classes = activeClasses(guild.id, year);
  if (!classes.length) throw new Error(`Nenhuma turma ativa foi cadastrada para o ${year}º ano.`);
  const resolved = classes.map(item => ({ ...item, role: item.roleId ? guild.roles.cache.get(String(item.roleId)) : null }));
  const missing = resolved.filter(item => !item.role);
  if (missing.length) throw new Error(`Configure um cargo válido para: ${missing.map(item => item.name).join(', ')}.`);
  const blocked = resolved.filter(item => !item.role.editable);
  if (blocked.length) throw new Error(`O cargo do Nexora precisa ficar acima destas turmas: ${blocked.map(item => item.name).join(', ')}.`);
  return resolved;
}

function planCounts(plan, classes) {
  const before = Object.fromEntries(classes.map(item => [item.id, 0]));
  const after = Object.fromEntries(classes.map(item => [item.id, 0]));
  for (const entry of plan) {
    const seen = new Set(entry.fromClassIds || []);
    for (const id of seen) if (Object.prototype.hasOwnProperty.call(before, id)) before[id] += 1;
    if (entry.toClassId && Object.prototype.hasOwnProperty.call(after, entry.toClassId)) after[entry.toClassId] += 1;
  }
  return { before, after };
}

function buildRandomizePlan(guild, year, seed) {
  const classes = requireManageableClasses(guild, year);
  const students = studentsForYear(guild, year);
  const allClasses = activeClasses(guild.id);
  const shuffled = seededShuffle(students, seed || `${guild.id}:${year}:randomize`);
  const plan = shuffled.map((member, index) => ({
    userId: member.id,
    fromClassIds: currentClasses(member, allClasses).map(item => item.id),
    toClassId: classes[index % classes.length].id
  }));
  return { action: 'randomize', year: Number(year), seed, classes, students, plan, ...planCounts(plan, classes) };
}

function buildBalancePlan(guild, year, seed) {
  const classes = requireManageableClasses(guild, year);
  const students = studentsForYear(guild, year);
  const allClasses = activeClasses(guild.id);
  const yearClassIds = new Set(classes.map(item => item.id));
  const assignments = new Map(classes.map(item => [item.id, []]));
  const unassigned = [];

  for (const member of students) {
    const assigned = currentClasses(member, allClasses).filter(item => yearClassIds.has(item.id));
    if (assigned.length === 1) assignments.get(assigned[0].id).push(member);
    else unassigned.push(member);
  }

  const total = students.length;
  const base = Math.floor(total / classes.length);
  const remainder = total % classes.length;
  const targets = Object.fromEntries(classes.map((item, index) => [item.id, base + (index < remainder ? 1 : 0)]));
  const keep = new Map();
  let movers = [...unassigned];
  for (const item of classes) {
    const members = seededShuffle(assignments.get(item.id) || [], `${seed}:${item.id}`);
    keep.set(item.id, members.slice(0, targets[item.id]));
    movers.push(...members.slice(targets[item.id]));
  }
  movers = seededShuffle(movers, `${seed}:movers`);

  const destination = new Map();
  for (const item of classes) {
    const deficit = Math.max(0, targets[item.id] - (keep.get(item.id)?.length || 0));
    for (let i = 0; i < deficit; i++) {
      const member = movers.shift();
      if (member) destination.set(member.id, item.id);
    }
  }

  const plan = students.map(member => {
    const assigned = currentClasses(member, allClasses).filter(item => yearClassIds.has(item.id));
    let toClassId = destination.get(member.id) || null;
    if (!toClassId && assigned.length === 1 && (keep.get(assigned[0].id) || []).some(x => x.id === member.id)) toClassId = assigned[0].id;
    if (!toClassId) toClassId = classes[0].id;
    return { userId: member.id, fromClassIds: currentClasses(member, allClasses).map(item => item.id), toClassId };
  });
  return { action: 'balance', year: Number(year), seed, classes, students, plan, targets, ...planCounts(plan, classes) };
}

function buildWipePlan(guild, year) {
  const y = Number(year);
  const classes = requireManageableClasses(guild, y);
  const roleIds = new Set(classes.map(item => String(item.roleId || '')).filter(Boolean));
  const students = [...guild.members.cache.values()].filter(member => !member.user?.bot && [...roleIds].some(id => member.roles.cache.has(id)));
  const plan = students.map(member => ({
    userId: member.id,
    fromClassIds: classes.filter(item => item.roleId && member.roles.cache.has(String(item.roleId))).map(item => item.id),
    toClassId: null
  }));
  return { action: 'wipe', year: y, seed: null, classes, students, plan, ...planCounts(plan, classes) };
}

function buildPlan(guild, action, year, seed = '') {
  if (![1, 2, 3].includes(Number(year))) throw new Error('Selecione 1º, 2º ou 3º ano.');
  if (action === 'randomize') return buildRandomizePlan(guild, Number(year), seed);
  if (action === 'balance') return buildBalancePlan(guild, Number(year), seed);
  if (action === 'wipe') return buildWipePlan(guild, Number(year));
  throw new Error('Ação de turma inválida.');
}

function planSummary(result) {
  return {
    action: result.action,
    year: result.year,
    seed: result.seed || null,
    totalStudents: result.students.length,
    affected: result.plan.filter(entry => {
      if (result.action === 'wipe') return (entry.fromClassIds || []).length > 0;
      return entry.fromClassIds.length !== 1 || entry.fromClassIds[0] !== entry.toClassId;
    }).length,
    classes: result.classes.map(item => ({
      id: item.id,
      name: item.name,
      roomName: item.roomName,
      roleId: item.roleId,
      before: Number(result.before[item.id] || 0),
      after: Number(result.after[item.id] || 0),
      target: result.targets ? Number(result.targets[item.id] || 0) : null
    }))
  };
}

async function executePlan(guild, result, actorId = 'SYSTEM') {
  const allClasses = activeClasses(guild.id);
  const classById = new Map(allClasses.map(item => [item.id, item]));
  const targetYearRoleIds = result.classes.map(item => String(item.roleId || '')).filter(Boolean);
  const failed = [];
  let changed = 0;

  for (const entry of result.plan) {
    const member = guild.members.cache.get(String(entry.userId)) || await guild.members.fetch(String(entry.userId)).catch(() => null);
    if (!member) { failed.push({ userId: entry.userId, error: 'Membro não encontrado' }); continue; }
    try {
      if (result.action === 'wipe') {
        const remove = targetYearRoleIds.filter(roleId => member.roles.cache.has(roleId));
        if (remove.length) {
          await member.roles.remove(remove, `Nexora • wipe de turmas • ${actorId}`);
          changed += 1;
        }
        continue;
      }
      const destination = classById.get(entry.toClassId);
      if (!destination?.roleId) throw new Error('Turma de destino sem cargo.');
      const toRemove = targetYearRoleIds.filter(roleId => roleId !== String(destination.roleId) && member.roles.cache.has(roleId));
      if (toRemove.length) await member.roles.remove(toRemove, `Nexora • reorganização de turmas • ${actorId}`);
      if (!member.roles.cache.has(String(destination.roleId))) await member.roles.add(String(destination.roleId), `Nexora • reorganização de turmas • ${actorId}`);
      const wasSame = entry.fromClassIds.length === 1 && entry.fromClassIds[0] === entry.toClassId;
      if (!wasSame || toRemove.length) changed += 1;
    } catch (error) {
      failed.push({ userId: entry.userId, error: String(error?.message || error) });
    }
  }

  schoolDb.addAction({
    guildId: guild.id,
    actorId,
    action: result.action,
    year: result.year,
    affectedCount: changed,
    details: { failed: failed.length, seed: result.seed || null, classes: planSummary(result).classes }
  });
  return { changed, failed, total: result.plan.length };
}

async function moveStudent(guild, userId, classId, actorId = 'SYSTEM') {
  const destination = schoolDb.getClass(guild.id, classId);
  if (!destination?.active) throw new Error('Turma de destino não encontrada.');
  const role = destination.roleId ? guild.roles.cache.get(String(destination.roleId)) : null;
  if (!role) throw new Error('A turma de destino não possui um cargo válido.');
  if (!role.editable) throw new Error('O cargo do Nexora precisa ficar acima do cargo da turma de destino.');
  const member = guild.members.cache.get(String(userId)) || await guild.members.fetch(String(userId)).catch(() => null);
  if (!member || member.user?.bot) throw new Error('Aluno não encontrado no servidor.');
  const memberYear = currentYear(member, settings(guild.id));
  if (memberYear && Number(destination.year) !== Number(memberYear)) {
    throw new Error(`Para mudar somente de turma, selecione uma turma do ${memberYear}º ano. Use “Passar para o próximo ano” para trocar de ano.`);
  }
  const sameYearRoleIds = classRoleIds(guild.id, destination.year);
  const remove = sameYearRoleIds.filter(id => id !== String(role.id) && member.roles.cache.has(id));
  const blockedRemove = remove.map(id => guild.roles.cache.get(id)).filter(oldRole => oldRole && !oldRole.editable);
  if (blockedRemove.length) throw new Error(`O Nexora não consegue remover o cargo atual: ${blockedRemove.map(oldRole => oldRole.name).join(', ')}. Coloque o cargo do bot acima dele.`);
  if (remove.length) await member.roles.remove(remove, `Nexora • mudança de turma • ${actorId}`);
  if (!member.roles.cache.has(role.id)) await member.roles.add(role.id, `Nexora • mudança de turma • ${actorId}`);
  schoolDb.addAction({ guildId: guild.id, actorId, action: 'move', year: destination.year, affectedCount: 1, details: { userId: member.id, classId: destination.id, className: destination.name } });
  return { member, destination };
}

function leastPopulatedClass(guild, year) {
  const classes = activeClasses(guild.id, year).filter(item => item.roleId && guild.roles.cache.has(String(item.roleId)));
  if (!classes.length) return null;
  return classes.map(item => {
    const role = guild.roles.cache.get(String(item.roleId));
    return { ...item, count: role?.members?.filter(member => !member.user?.bot).size || 0 };
  }).sort((a, b) => a.count - b.count || a.sortOrder - b.sortOrder)[0] || null;
}

async function promoteStudent(guild, userId, actorId = 'SYSTEM', options = {}) {
  const schoolSettings = settings(guild.id);
  const member = guild.members.cache.get(String(userId)) || await guild.members.fetch(String(userId)).catch(() => null);
  if (!member || member.user?.bot) throw new Error('Aluno não encontrado no servidor.');
  const oldYear = currentYear(member, schoolSettings);
  if (!oldYear) throw new Error('O aluno não possui um ano escolar reconhecido.');
  if (oldYear >= 3) throw new Error('O aluno já está no 3º ano.');
  const newYear = Number(options.targetYear || oldYear + 1);
  if (newYear <= oldYear || newYear > 3) throw new Error('Ano de destino inválido.');

  // Resolve primeiro a turma de destino. Em muitos servidores o ano é
  // representado apenas pelos cargos das turmas (ex.: 2-A / 2-B), então um
  // cargo genérico "2º Ano" não pode ser obrigatório para a progressão.
  let destination = null;
  if (options.classId) {
    destination = schoolDb.getClass(guild.id, options.classId);
    if (!destination?.active) throw new Error('Turma de destino não encontrada.');
    if (Number(destination.year) !== newYear) throw new Error(`A turma escolhida precisa ser do ${newYear}º ano.`);
  }
  if (!destination && schoolSettings.autoAssignClass) destination = leastPopulatedClass(guild, newYear);

  let destinationRole = null;
  if (destination) {
    if (!destination.roleId) throw new Error(`A turma ${destination.name} não possui cargo configurado.`);
    destinationRole = guild.roles.cache.get(String(destination.roleId));
    if (!destinationRole) throw new Error(`O cargo da turma ${destination.name} não foi encontrado no Discord.`);
    if (!destinationRole.editable) throw new Error(`O cargo do Nexora precisa ficar acima do cargo da turma ${destination.name}.`);
  }

  // Cargo genérico do novo ano é opcional quando uma turma válida já define
  // o ano. Se não existe turma de destino nem cargo configurado, o Nexora
  // cria automaticamente um cargo de ano para que a promoção não fique
  // travada nos 80/120 pontos.
  let newRoleId = String(schoolSettings.yearRoles[newYear] || '');
  let newRole = newRoleId ? guild.roles.cache.get(newRoleId) : null;

  // Compatibilidade com servidores antigos: se o ID deixou de estar salvo,
  // reaproveita um cargo existente como "2º Ano"/"Segundo Ano" em vez de
  // criar outro cargo ou travar a progressão.
  if (!newRole) {
    const discovered = discoverYearRole(guild, newYear);
    if (discovered) {
      newRole = discovered;
      newRoleId = String(discovered.id);
      schoolDb.setSettings(guild.id, { yearRoles: { [newYear]: newRoleId } }, actorId, schoolSettings.yearRoles);
    }
  }

  if (newRole && !newRole.editable) {
    throw new Error(`O cargo do Nexora precisa ficar acima do cargo do ${newYear}º ano.`);
  }
  if (!newRole && !destinationRole) {
    const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
    if (!me?.permissions?.has?.(PermissionFlagsBits.ManageRoles)) {
      throw new Error(`Não existe turma/cargo configurado para o ${newYear}º ano e o Nexora não possui permissão para criar o cargo automaticamente.`);
    }
    newRole = await guild.roles.create({
      name: `🎓 ${newYear}º Ano`,
      reason: `Nexora • cargo criado automaticamente para progressão escolar • ${actorId}`
    });
    newRoleId = String(newRole.id);
    schoolDb.setSettings(guild.id, { yearRoles: { [newYear]: newRoleId } }, actorId, schoolSettings.yearRoles);
  }

  const refreshedSettings = settings(guild.id);
  const yearRoleIds = resolvedYearRoleIds(guild, refreshedSettings);
  const removeYears = yearRoleIds.filter(id => id !== newRoleId && member.roles.cache.has(id));
  const allClassRoleIds = classRoleIds(guild.id);
  const removeClasses = allClassRoleIds.filter(id => !destinationRole || id !== String(destinationRole.id)).filter(id => member.roles.cache.has(id));
  const blockedRoles = [...new Set([...removeYears, ...removeClasses])]
    .map(id => guild.roles.cache.get(id))
    .filter(role => role && !role.editable);
  if (blockedRoles.length) {
    throw new Error(`O Nexora não consegue remover: ${blockedRoles.map(role => role.name).join(', ')}. Coloque o cargo do bot acima desses cargos.`);
  }

  const oldPoints = Number(pointsDb.getUser(guild.id, member.id)?.points || 0);

  if (newRole && !member.roles.cache.has(newRole.id)) await member.roles.add(newRole, `Nexora • promoção escolar • ${actorId}`);
  if (removeYears.length) await member.roles.remove(removeYears, `Nexora • limpeza de ano anterior • ${actorId}`);
  if (removeClasses.length) await member.roles.remove(removeClasses, `Nexora • limpeza de turma anterior • ${actorId}`);
  if (destinationRole && !member.roles.cache.has(destinationRole.id)) {
    await member.roles.add(destinationRole, `Nexora • turma do novo ano • ${actorId}`);
  }

  if (refreshedSettings.resetPointsOnPromotion) {
    pointsDb.setPoints(guild.id, member.id, 'normal', 0, `Progressão escolar: ${oldYear}º -> ${newYear}º ano`, actorId || 'SYSTEM');
  }

  schoolDb.addAction({
    guildId: guild.id, actorId, action: 'promote', year: oldYear, affectedCount: 1,
    details: { userId: member.id, oldYear, newYear, pointsBefore: oldPoints, resetPoints: refreshedSettings.resetPointsOnPromotion, classId: destination?.id || null, yearRoleId: newRoleId || null }
  });
  return { member, oldYear, newYear, pointsBefore: oldPoints, pointsReset: refreshedSettings.resetPointsOnPromotion, destination, yearRoleId: newRoleId || null };
}

module.exports = {
  settings,
  ensureDefaults,
  activeClasses,
  classRoleIds,
  currentYear,
  currentClasses,
  studentsForYear,
  classCounts,
  buildPlan,
  planSummary,
  executePlan,
  moveStudent,
  promoteStudent,
  leastPopulatedClass,
  discoverYearRole,
  resolveYearRole,
  resolvedYearRoleIds,
  repairMemberSchoolRoles
};
