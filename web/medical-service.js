const Database = require('better-sqlite3');
const path = require('node:path');
const fs = require('node:fs');
const { resolveDatabasePath } = require('../../utils/database-path');

const DB_PATH = resolveDatabasePath();
const DB_DIR = path.dirname(DB_PATH);
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

// Mantém a dashboard compatível mesmo se o comando /atendimento ainda não tiver sido carregado.
db.exec(`
CREATE TABLE IF NOT EXISTS hospital_attendances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  patient_user_id TEXT NOT NULL,
  character_id INTEGER,
  character_name TEXT NOT NULL,
  attendant_user_id TEXT NOT NULL,
  category TEXT,
  severity TEXT NOT NULL,
  patient_state TEXT,
  consciousness TEXT,
  pain_level INTEGER,
  incident_location TEXT,
  arrival_method TEXT,
  incident_description TEXT NOT NULL,
  diagnosis TEXT,
  status TEXT NOT NULL DEFAULT 'EM_TRATAMENTO',
  room TEXT,
  bed TEXT,
  recovery_until INTEGER,
  started_at INTEGER NOT NULL,
  discharged_at INTEGER,
  discharged_by TEXT,
  discharge_notes TEXT,
  cancelled_at INTEGER,
  cancelled_by TEXT,
  cancel_reason TEXT
);
CREATE TABLE IF NOT EXISTS hospital_injuries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  attendance_id INTEGER NOT NULL,
  body_part TEXT NOT NULL,
  injury_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  notes TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  FOREIGN KEY(attendance_id) REFERENCES hospital_attendances(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hospital_procedures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  attendance_id INTEGER NOT NULL,
  procedure_name TEXT NOT NULL,
  notes TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  FOREIGN KEY(attendance_id) REFERENCES hospital_attendances(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hospital_medications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  attendance_id INTEGER NOT NULL,
  medication_name TEXT NOT NULL,
  notes TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  FOREIGN KEY(attendance_id) REFERENCES hospital_attendances(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hospital_evolutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  attendance_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  FOREIGN KEY(attendance_id) REFERENCES hospital_attendances(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hospital_restrictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  patient_user_id TEXT NOT NULL,
  character_id INTEGER,
  attendance_id INTEGER,
  restriction_text TEXT NOT NULL,
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  FOREIGN KEY(attendance_id) REFERENCES hospital_attendances(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS hospital_exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  attendance_id INTEGER NOT NULL,
  exam_name TEXT NOT NULL,
  result TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  FOREIGN KEY(attendance_id) REFERENCES hospital_attendances(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hospital_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  action TEXT NOT NULL,
  attendance_id INTEGER,
  patient_user_id TEXT,
  character_id INTEGER,
  staff_user_id TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS hospital_character_profiles (
  guild_id TEXT NOT NULL,
  character_id INTEGER NOT NULL,
  patient_user_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  current_status TEXT NOT NULL DEFAULT 'Saudável',
  permanent_conditions TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, character_id)
);
CREATE INDEX IF NOT EXISTS idx_hospital_attendances_guild_started ON hospital_attendances(guild_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_hospital_attendances_guild_status ON hospital_attendances(guild_id, status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_hospital_attendances_guild_patient ON hospital_attendances(guild_id, patient_user_id, started_at DESC);
`);

const VALID_SEVERITIES = new Set(['LEVE','MODERADO','GRAVE','CRITICO','EMERGENCIA']);
const VALID_STATUSES = new Set(['EM_TRATAMENTO','OBSERVACAO','INTERNADO','FINALIZADO','CANCELADO']);
const OPEN_STATUSES = new Set(['EM_TRATAMENTO','OBSERVACAO','INTERNADO']);

function text(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}
function nullableText(value, max = 500) {
  const v = text(value, max);
  return v || null;
}
function now() { return Date.now(); }
function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}
function normalizeSeverity(value) {
  const v = String(value || '').toUpperCase();
  return VALID_SEVERITIES.has(v) ? v : 'LEVE';
}
function normalizeStatus(value) {
  const v = String(value || '').toUpperCase();
  return VALID_STATUSES.has(v) ? v : 'EM_TRATAMENTO';
}

function logAction({ guildId, action, attendanceId = null, patientUserId = null, characterId = null, staffUserId, details = null }) {
  db.prepare(`INSERT INTO hospital_logs
    (guild_id, action, attendance_id, patient_user_id, character_id, staff_user_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(String(guildId), text(action, 80), attendanceId ? Number(attendanceId) : null,
      patientUserId ? String(patientUserId) : null,
      characterId == null ? null : Number(characterId),
      String(staffUserId), nullableText(details, 1500), now());
}

function ensureCharacterProfile(guildId, userId, characterId, characterName) {
  if (characterId == null) return;
  const current = db.prepare(`SELECT character_id FROM hospital_character_profiles WHERE guild_id = ? AND character_id = ?`).get(String(guildId), Number(characterId));
  const ts = now();
  if (current) {
    db.prepare(`UPDATE hospital_character_profiles SET patient_user_id = ?, character_name = ?, updated_at = ? WHERE guild_id = ? AND character_id = ?`)
      .run(String(userId), text(characterName, 100), ts, String(guildId), Number(characterId));
  } else {
    db.prepare(`INSERT INTO hospital_character_profiles
      (guild_id, character_id, patient_user_id, character_name, current_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'Saudável', ?, ?)`)
      .run(String(guildId), Number(characterId), String(userId), text(characterName, 100), ts, ts);
  }
}

function setCharacterStatus(guildId, characterId, status) {
  if (characterId == null) return;
  db.prepare(`UPDATE hospital_character_profiles SET current_status = ?, updated_at = ? WHERE guild_id = ? AND character_id = ?`)
    .run(text(status, 80), now(), String(guildId), Number(characterId));
}

function getAttendance(guildId, attendanceId) {
  return db.prepare(`SELECT * FROM hospital_attendances WHERE guild_id = ? AND id = ? LIMIT 1`)
    .get(String(guildId), Number(attendanceId)) || null;
}

function getOpenAttendanceForCharacter(guildId, characterId) {
  if (characterId == null) return null;
  return db.prepare(`SELECT * FROM hospital_attendances
    WHERE guild_id = ? AND character_id = ? AND status IN ('EM_TRATAMENTO','OBSERVACAO','INTERNADO')
    ORDER BY id DESC LIMIT 1`).get(String(guildId), Number(characterId)) || null;
}

function listAttendances(guildId, { q = '', status = 'all', limit = 120 } = {}) {
  const params = [String(guildId)];
  const where = ['guild_id = ?'];
  const search = text(q, 100);
  if (search) {
    where.push(`(character_name LIKE ? OR patient_user_id LIKE ? OR CAST(id AS TEXT) = ?)`);
    const like = `%${search}%`;
    params.push(like, like, search.replace(/^#?ATD-?/i, ''));
  }
  const normalizedStatus = String(status || 'all').toUpperCase();
  if (normalizedStatus !== 'ALL' && VALID_STATUSES.has(normalizedStatus)) {
    where.push('status = ?');
    params.push(normalizedStatus);
  }
  const safeLimit = Math.max(1, Math.min(300, Number(limit) || 120));
  params.push(safeLimit);
  return db.prepare(`SELECT * FROM hospital_attendances WHERE ${where.join(' AND ')} ORDER BY started_at DESC, id DESC LIMIT ?`).all(...params);
}

function metrics(guildId) {
  const row = db.prepare(`SELECT
    COUNT(*) AS total,
    SUM(CASE WHEN status IN ('EM_TRATAMENTO','OBSERVACAO','INTERNADO') THEN 1 ELSE 0 END) AS open_count,
    SUM(CASE WHEN status = 'OBSERVACAO' THEN 1 ELSE 0 END) AS observation_count,
    SUM(CASE WHEN status = 'INTERNADO' THEN 1 ELSE 0 END) AS hospitalized_count,
    SUM(CASE WHEN started_at >= ? THEN 1 ELSE 0 END) AS today_count
    FROM hospital_attendances WHERE guild_id = ?`)
    .get(new Date().setHours(0,0,0,0), String(guildId)) || {};
  return {
    total: Number(row.total || 0),
    open: Number(row.open_count || 0),
    observation: Number(row.observation_count || 0),
    hospitalized: Number(row.hospitalized_count || 0),
    today: Number(row.today_count || 0)
  };
}

function details(guildId, attendanceId) {
  const attendance = getAttendance(guildId, attendanceId);
  if (!attendance) return null;
  const args = [String(guildId), Number(attendanceId)];
  return {
    attendance,
    injuries: db.prepare(`SELECT * FROM hospital_injuries WHERE guild_id = ? AND attendance_id = ? ORDER BY created_at ASC, id ASC`).all(...args),
    procedures: db.prepare(`SELECT * FROM hospital_procedures WHERE guild_id = ? AND attendance_id = ? ORDER BY created_at ASC, id ASC`).all(...args),
    medications: db.prepare(`SELECT * FROM hospital_medications WHERE guild_id = ? AND attendance_id = ? ORDER BY created_at ASC, id ASC`).all(...args),
    evolutions: db.prepare(`SELECT * FROM hospital_evolutions WHERE guild_id = ? AND attendance_id = ? ORDER BY created_at ASC, id ASC`).all(...args),
    exams: db.prepare(`SELECT * FROM hospital_exams WHERE guild_id = ? AND attendance_id = ? ORDER BY created_at ASC, id ASC`).all(...args),
    restrictions: db.prepare(`SELECT * FROM hospital_restrictions WHERE guild_id = ? AND attendance_id = ? ORDER BY created_at ASC, id ASC`).all(...args)
  };
}

function createAttendance(guildId, actorId, body) {
  const patientUserId = text(body.patientUserId, 32);
  const characterId = body.characterId == null || body.characterId === '' ? null : Number(body.characterId);
  const characterName = text(body.characterName, 100);
  const incidentDescription = text(body.incidentDescription, 1800);
  if (!patientUserId || !characterName || !incidentDescription) throw new Error('Informe jogador, personagem e o que ocorreu.');
  if (characterId != null && !Number.isInteger(characterId)) throw new Error('Personagem inválido.');

  const existing = getOpenAttendanceForCharacter(guildId, characterId);
  if (existing) throw new Error(`Esse personagem já possui o atendimento #ATD-${String(existing.id).padStart(4, '0')} aberto.`);

  const startedAt = now();
  const severity = normalizeSeverity(body.severity);
  const status = normalizeStatus(body.status || 'EM_TRATAMENTO');
  const info = db.prepare(`INSERT INTO hospital_attendances (
      guild_id, patient_user_id, character_id, character_name, attendant_user_id,
      category, severity, patient_state, consciousness, pain_level,
      incident_location, arrival_method, incident_description, diagnosis, status,
      room, bed, recovery_until, started_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      String(guildId), patientUserId, characterId, characterName, String(actorId),
      nullableText(body.category, 80), severity, nullableText(body.patientState, 120), nullableText(body.consciousness, 120), clamp(body.painLevel, 0, 10),
      nullableText(body.incidentLocation, 180), nullableText(body.arrivalMethod, 120), incidentDescription, nullableText(body.diagnosis, 1500), status,
      nullableText(body.room, 60), nullableText(body.bed, 60), body.recoveryUntil ? Number(body.recoveryUntil) : null, startedAt
    );
  const id = Number(info.lastInsertRowid);
  db.prepare(`INSERT INTO hospital_evolutions (guild_id, attendance_id, text, created_at, created_by) VALUES (?, ?, ?, ?, ?)`)
    .run(String(guildId), id, 'Paciente admitido pela Dashboard e atendimento iniciado.', startedAt, String(actorId));
  ensureCharacterProfile(guildId, patientUserId, characterId, characterName);
  if (characterId != null) {
    setCharacterStatus(guildId, characterId, status === 'INTERNADO' ? 'Internado' : status === 'OBSERVACAO' ? 'Em observação' : 'Em atendimento');
  }
  logAction({ guildId, action: 'ATENDIMENTO_CRIADO_WEB', attendanceId: id, patientUserId, characterId, staffUserId: actorId, details: incidentDescription });
  return details(guildId, id);
}

function updateAttendance(guildId, attendanceId, actorId, patch) {
  const current = getAttendance(guildId, attendanceId);
  if (!current) return null;
  const next = {
    category: patch.category !== undefined ? nullableText(patch.category, 80) : current.category,
    severity: patch.severity !== undefined ? normalizeSeverity(patch.severity) : current.severity,
    patient_state: patch.patientState !== undefined ? nullableText(patch.patientState, 120) : current.patient_state,
    consciousness: patch.consciousness !== undefined ? nullableText(patch.consciousness, 120) : current.consciousness,
    pain_level: patch.painLevel !== undefined ? clamp(patch.painLevel, 0, 10) : current.pain_level,
    incident_location: patch.incidentLocation !== undefined ? nullableText(patch.incidentLocation, 180) : current.incident_location,
    arrival_method: patch.arrivalMethod !== undefined ? nullableText(patch.arrivalMethod, 120) : current.arrival_method,
    incident_description: patch.incidentDescription !== undefined ? text(patch.incidentDescription, 1800) : current.incident_description,
    diagnosis: patch.diagnosis !== undefined ? nullableText(patch.diagnosis, 1500) : current.diagnosis,
    status: patch.status !== undefined ? normalizeStatus(patch.status) : current.status,
    room: patch.room !== undefined ? nullableText(patch.room, 60) : current.room,
    bed: patch.bed !== undefined ? nullableText(patch.bed, 60) : current.bed,
    recovery_until: patch.recoveryUntil !== undefined ? (patch.recoveryUntil ? Number(patch.recoveryUntil) : null) : current.recovery_until
  };
  if (!next.incident_description) throw new Error('O campo “o que ocorreu” não pode ficar vazio.');
  db.prepare(`UPDATE hospital_attendances SET
    category=?, severity=?, patient_state=?, consciousness=?, pain_level=?, incident_location=?, arrival_method=?, incident_description=?, diagnosis=?, status=?, room=?, bed=?, recovery_until=?
    WHERE guild_id=? AND id=?`)
    .run(next.category, next.severity, next.patient_state, next.consciousness, next.pain_level, next.incident_location, next.arrival_method, next.incident_description, next.diagnosis, next.status, next.room, next.bed, next.recovery_until, String(guildId), Number(attendanceId));
  if (current.character_id != null) {
    const label = next.status === 'INTERNADO' ? 'Internado' : next.status === 'OBSERVACAO' ? 'Em observação' : OPEN_STATUSES.has(next.status) ? 'Em atendimento' : next.status === 'FINALIZADO' ? 'Saudável' : 'Saudável';
    setCharacterStatus(guildId, current.character_id, label);
  }
  logAction({ guildId, action: 'ATENDIMENTO_EDITADO_WEB', attendanceId, patientUserId: current.patient_user_id, characterId: current.character_id, staffUserId: actorId, details: JSON.stringify(next).slice(0,1500) });
  return details(guildId, attendanceId);
}

function closeAttendance(guildId, attendanceId, actorId, { status = 'FINALIZADO', notes = '' } = {}) {
  const current = getAttendance(guildId, attendanceId);
  if (!current) return null;
  const normalized = status === 'CANCELADO' ? 'CANCELADO' : 'FINALIZADO';
  const ts = now();
  if (normalized === 'FINALIZADO') {
    db.prepare(`UPDATE hospital_attendances SET status='FINALIZADO', discharged_at=?, discharged_by=?, discharge_notes=? WHERE guild_id=? AND id=?`)
      .run(ts, String(actorId), nullableText(notes, 1500), String(guildId), Number(attendanceId));
  } else {
    db.prepare(`UPDATE hospital_attendances SET status='CANCELADO', cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE guild_id=? AND id=?`)
      .run(ts, String(actorId), nullableText(notes, 1500), String(guildId), Number(attendanceId));
  }
  if (current.character_id != null) setCharacterStatus(guildId, current.character_id, 'Saudável');
  db.prepare(`INSERT INTO hospital_evolutions (guild_id, attendance_id, text, created_at, created_by) VALUES (?, ?, ?, ?, ?)`)
    .run(String(guildId), Number(attendanceId), normalized === 'FINALIZADO' ? `Atendimento finalizado.${notes ? ` ${text(notes,900)}` : ''}` : `Atendimento cancelado.${notes ? ` ${text(notes,900)}` : ''}`, ts, String(actorId));
  logAction({ guildId, action: normalized === 'FINALIZADO' ? 'ATENDIMENTO_FINALIZADO_WEB' : 'ATENDIMENTO_CANCELADO_WEB', attendanceId, patientUserId: current.patient_user_id, characterId: current.character_id, staffUserId: actorId, details: notes });
  return details(guildId, attendanceId);
}

function addItem(guildId, attendanceId, actorId, body) {
  const attendance = getAttendance(guildId, attendanceId);
  if (!attendance) return null;
  if (['FINALIZADO','CANCELADO'].includes(attendance.status)) throw new Error('Esse atendimento já foi encerrado.');
  const type = String(body.type || '').toLowerCase();
  const ts = now();
  if (type === 'evolution') {
    const value = text(body.text, 1800); if (!value) throw new Error('Escreva a evolução.');
    db.prepare(`INSERT INTO hospital_evolutions (guild_id,attendance_id,text,created_at,created_by) VALUES (?,?,?,?,?)`).run(String(guildId), Number(attendanceId), value, ts, String(actorId));
  } else if (type === 'medication') {
    const name = text(body.name, 180); if (!name) throw new Error('Informe a medicação.');
    db.prepare(`INSERT INTO hospital_medications (guild_id,attendance_id,medication_name,notes,created_at,created_by) VALUES (?,?,?,?,?,?)`).run(String(guildId), Number(attendanceId), name, nullableText(body.notes,1000), ts, String(actorId));
  } else if (type === 'procedure') {
    const name = text(body.name, 180); if (!name) throw new Error('Informe o procedimento.');
    db.prepare(`INSERT INTO hospital_procedures (guild_id,attendance_id,procedure_name,notes,created_at,created_by) VALUES (?,?,?,?,?,?)`).run(String(guildId), Number(attendanceId), name, nullableText(body.notes,1000), ts, String(actorId));
  } else if (type === 'exam') {
    const name = text(body.name, 180); if (!name) throw new Error('Informe o exame.');
    db.prepare(`INSERT INTO hospital_exams (guild_id,attendance_id,exam_name,result,created_at,created_by) VALUES (?,?,?,?,?,?)`).run(String(guildId), Number(attendanceId), name, nullableText(body.result,1200), ts, String(actorId));
  } else if (type === 'injury') {
    const bodyPart = text(body.bodyPart,120); const injuryType = text(body.injuryType,180);
    if (!bodyPart || !injuryType) throw new Error('Informe local e tipo da lesão.');
    db.prepare(`INSERT INTO hospital_injuries (guild_id,attendance_id,body_part,injury_type,severity,notes,created_at,created_by) VALUES (?,?,?,?,?,?,?,?)`).run(String(guildId), Number(attendanceId), bodyPart, injuryType, normalizeSeverity(body.severity), nullableText(body.notes,1000), ts, String(actorId));
  } else if (type === 'restriction') {
    const value = text(body.text, 600); if (!value) throw new Error('Informe a restrição.');
    const expiresAt = body.expiresAt ? Number(body.expiresAt) : null;
    db.prepare(`INSERT INTO hospital_restrictions (guild_id,patient_user_id,character_id,attendance_id,restriction_text,expires_at,active,created_at,created_by) VALUES (?,?,?,?,?,?,1,?,?)`)
      .run(String(guildId), attendance.patient_user_id, attendance.character_id, Number(attendanceId), value, expiresAt, ts, String(actorId));
  } else {
    throw new Error('Tipo de registro médico inválido.');
  }
  logAction({ guildId, action: `ATENDIMENTO_ITEM_${type.toUpperCase()}_WEB`, attendanceId, patientUserId: attendance.patient_user_id, characterId: attendance.character_id, staffUserId: actorId, details: JSON.stringify(body).slice(0,1500) });
  return details(guildId, attendanceId);
}

module.exports = {
  VALID_SEVERITIES,
  VALID_STATUSES,
  OPEN_STATUSES,
  metrics,
  listAttendances,
  getAttendance,
  details,
  createAttendance,
  updateAttendance,
  closeAttendance,
  addItem
};
