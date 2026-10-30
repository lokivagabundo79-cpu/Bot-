const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  delinquent_points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_class_settings (
  guild_id TEXT PRIMARY KEY,
  student_role_id TEXT,
  default_points INTEGER NOT NULL DEFAULT 3,
  default_subject TEXT NOT NULL DEFAULT 'Aula',
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nexora_teachers (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  added_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_nexora_teachers_user
ON nexora_teachers(user_id, active);

CREATE TABLE IF NOT EXISTS nexora_class_sessions (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  base_points INTEGER NOT NULL DEFAULT 0,
  participant_count INTEGER NOT NULL DEFAULT 0,
  awarded_total INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_class_sessions_guild
ON nexora_class_sessions(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_class_attendance (
  session_id TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  base_points INTEGER NOT NULL,
  awarded_points INTEGER NOT NULL,
  vip_bonus INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, student_id),
  FOREIGN KEY (session_id) REFERENCES nexora_class_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_nexora_class_attendance_student
ON nexora_class_attendance(guild_id, student_id, created_at DESC);
`);

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function settings(guildId) {
  const id = String(guildId || '');
  const row = db.prepare(`SELECT * FROM nexora_class_settings WHERE guild_id = ? LIMIT 1`).get(id);
  return {
    guildId: id,
    studentRoleId: row?.student_role_id || '',
    defaultPoints: clampInt(row?.default_points, 0, 100, 3),
    defaultSubject: String(row?.default_subject || 'Aula'),
    updatedBy: row?.updated_by || null,
    updatedAt: Number(row?.updated_at || 0)
  };
}

function setSettings(guildId, patch = {}, updatedBy = null) {
  const current = settings(guildId);
  const next = {
    studentRoleId: Object.prototype.hasOwnProperty.call(patch, 'studentRoleId') ? String(patch.studentRoleId || '') : current.studentRoleId,
    defaultPoints: Object.prototype.hasOwnProperty.call(patch, 'defaultPoints') ? clampInt(patch.defaultPoints, 0, 100, current.defaultPoints) : current.defaultPoints,
    defaultSubject: Object.prototype.hasOwnProperty.call(patch, 'defaultSubject') ? String(patch.defaultSubject || 'Aula').trim().slice(0, 100) || 'Aula' : current.defaultSubject
  };
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_class_settings (guild_id, student_role_id, default_points, default_subject, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      student_role_id = excluded.student_role_id,
      default_points = excluded.default_points,
      default_subject = excluded.default_subject,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `).run(String(guildId), next.studentRoleId || null, next.defaultPoints, next.defaultSubject, updatedBy ? String(updatedBy) : null, now);
  return settings(guildId);
}

function normalizeTeacher(row) {
  if (!row) return null;
  return {
    guildId: String(row.guild_id),
    userId: String(row.user_id),
    active: Number(row.active) === 1,
    addedBy: row.added_by || null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0)
  };
}

function getTeacher(guildId, userId) {
  return normalizeTeacher(db.prepare(`
    SELECT * FROM nexora_teachers WHERE guild_id = ? AND user_id = ? LIMIT 1
  `).get(String(guildId || ''), String(userId || '')));
}

function isTeacher(guildId, userId) {
  return Boolean(db.prepare(`
    SELECT 1 FROM nexora_teachers WHERE guild_id = ? AND user_id = ? AND active = 1 LIMIT 1
  `).get(String(guildId || ''), String(userId || '')));
}

function listTeachers(guildId) {
  return db.prepare(`
    SELECT * FROM nexora_teachers WHERE guild_id = ? AND active = 1 ORDER BY created_at ASC
  `).all(String(guildId || '')).map(normalizeTeacher);
}

function addTeacher(guildId, userId, addedBy = null) {
  const now = Date.now();
  db.prepare(`
    INSERT INTO nexora_teachers (guild_id, user_id, active, added_by, created_at, updated_at)
    VALUES (?, ?, 1, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      active = 1,
      added_by = COALESCE(excluded.added_by, nexora_teachers.added_by),
      updated_at = excluded.updated_at
  `).run(String(guildId), String(userId), addedBy ? String(addedBy) : null, now, now);
  return getTeacher(guildId, userId);
}

function removeTeacher(guildId, userId) {
  return db.prepare(`DELETE FROM nexora_teachers WHERE guild_id = ? AND user_id = ?`)
    .run(String(guildId || ''), String(userId || '')).changes > 0;
}

function pointsForUsers(guildId, userIds = []) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map(String).filter(Boolean))];
  if (!ids.length) return new Map();
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT user_id, points FROM users WHERE guild_id = ? AND user_id IN (${placeholders})
  `).all(String(guildId || ''), ...ids);
  return new Map(rows.map(row => [String(row.user_id), Number(row.points || 0)]));
}

const createSessionTransaction = db.transaction(({ guildId, teacherId, subject, notes, basePoints, participants, createdAt }) => {
  const sessionId = crypto.randomUUID();
  const awardedTotal = participants.reduce((sum, item) => sum + Number(item.awardedPoints || 0), 0);
  db.prepare(`
    INSERT INTO nexora_class_sessions
      (id, guild_id, teacher_id, subject, notes, base_points, participant_count, awarded_total, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, guildId, teacherId, subject, notes, basePoints, participants.length, awardedTotal, createdAt);

  const ensureUser = db.prepare(`
    INSERT INTO users (guild_id, user_id) VALUES (?, ?)
    ON CONFLICT(guild_id, user_id) DO NOTHING
  `);
  const addPoints = db.prepare(`UPDATE users SET points = points + ? WHERE guild_id = ? AND user_id = ?`);
  const addHistory = db.prepare(`
    INSERT INTO history (guild_id, user_id, type, amount, reason, staff_id, created_at)
    VALUES (?, ?, 'normal', ?, ?, ?, ?)
  `);
  const addAttendance = db.prepare(`
    INSERT INTO nexora_class_attendance
      (session_id, guild_id, student_id, base_points, awarded_points, vip_bonus, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of participants) {
    ensureUser.run(guildId, item.studentId);
    addPoints.run(item.awardedPoints, guildId, item.studentId);
    addHistory.run(guildId, item.studentId, item.awardedPoints, item.reason, teacherId, createdAt);
    addAttendance.run(sessionId, guildId, item.studentId, item.basePoints, item.awardedPoints, item.vipBonus || 0, createdAt);
  }

  return sessionId;
});

function createClassSession({ guildId, teacherId, subject, notes = '', basePoints = 0, participants = [] }) {
  const cleanParticipants = [];
  const seen = new Set();
  for (const raw of Array.isArray(participants) ? participants : []) {
    const studentId = String(raw?.studentId || '');
    if (!studentId || seen.has(studentId)) continue;
    seen.add(studentId);
    const base = clampInt(raw?.basePoints, 0, 100, clampInt(basePoints, 0, 100, 0));
    const awarded = clampInt(raw?.awardedPoints, 0, 200, base);
    cleanParticipants.push({
      studentId,
      basePoints: base,
      awardedPoints: awarded,
      vipBonus: Math.max(0, awarded - base),
      reason: String(raw?.reason || `Aula: ${subject}`).slice(0, 500)
    });
  }
  if (!cleanParticipants.length) throw new Error('Nenhum aluno selecionado para a aula.');
  const safeSubject = String(subject || 'Aula').trim().slice(0, 100) || 'Aula';
  const safeNotes = String(notes || '').trim().slice(0, 500);
  const createdAt = Date.now();
  const sessionId = createSessionTransaction({
    guildId: String(guildId),
    teacherId: String(teacherId),
    subject: safeSubject,
    notes: safeNotes,
    basePoints: clampInt(basePoints, 0, 100, 0),
    participants: cleanParticipants,
    createdAt
  });
  return getSession(String(guildId), sessionId);
}

function getSession(guildId, sessionId) {
  const row = db.prepare(`
    SELECT * FROM nexora_class_sessions WHERE guild_id = ? AND id = ? LIMIT 1
  `).get(String(guildId || ''), String(sessionId || ''));
  if (!row) return null;
  const attendance = db.prepare(`
    SELECT student_id, base_points, awarded_points, vip_bonus, created_at
    FROM nexora_class_attendance WHERE session_id = ? ORDER BY created_at ASC, student_id ASC
  `).all(String(sessionId)).map(item => ({
    studentId: String(item.student_id),
    basePoints: Number(item.base_points || 0),
    awardedPoints: Number(item.awarded_points || 0),
    vipBonus: Number(item.vip_bonus || 0),
    createdAt: Number(item.created_at || 0)
  }));
  return {
    id: String(row.id),
    guildId: String(row.guild_id),
    teacherId: String(row.teacher_id),
    subject: String(row.subject),
    notes: String(row.notes || ''),
    basePoints: Number(row.base_points || 0),
    participantCount: Number(row.participant_count || 0),
    awardedTotal: Number(row.awarded_total || 0),
    createdAt: Number(row.created_at || 0),
    attendance
  };
}

function listSessions(guildId, limit = 25) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
  const rows = db.prepare(`
    SELECT * FROM nexora_class_sessions WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
  `).all(String(guildId || ''), safeLimit);
  return rows.map(row => getSession(guildId, row.id));
}

module.exports = {
  settings,
  setSettings,
  getTeacher,
  isTeacher,
  listTeachers,
  addTeacher,
  removeTeacher,
  pointsForUsers,
  createClassSession,
  getSession,
  listSessions
};
