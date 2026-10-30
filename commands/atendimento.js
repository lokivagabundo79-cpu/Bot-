require('dotenv').config();

const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType,
} = require('discord.js');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require("../utils/database-path");
const fs = require('node:fs');
const path = require('node:path');

const clubsDb = require('../systems/clubs/database');
const characterDb = require('../systems/characters/database');

// ======================================================
// CONFIGURAÇÃO
// ======================================================

// Railway normalmente usa /data quando existe volume persistente.
// Se DATABASE_PATH estiver definido no .env, ele terá prioridade.
const DB_PATH = resolveDatabasePath();

// Cargo e fórum do sistema hospitalar são resolvidos por servidor.
// O fallback legado só é aceito quando LEGACY_GUILD_ID corresponde à guild.
const { getChannelId, getRoleId } = require('../utils/guild-customization');

const MEDICAL_ROLE_ID = null;

function medicalRoleId(guildId) {
  return getRoleId(guildId, 'medical', MEDICAL_ROLE_ID);
}

// Hex padrão do servidor Kurogane / GAKURAN RP.
const EMBED_COLOR = 0xFCD1D7;

// Garante que a pasta do banco exista antes de abrir o SQLite.
// Isso evita o erro do Railway:
// "Cannot open database because the directory does not exist"
const DB_DIR = path.dirname(DB_PATH);

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ======================================================
// BANCO DE DADOS
// ======================================================

db.exec(`
CREATE TABLE IF NOT EXISTS hospital_patients (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  current_status TEXT NOT NULL DEFAULT 'Saudável',
  permanent_conditions TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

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

CREATE INDEX IF NOT EXISTS idx_hospital_attendances_patient
ON hospital_attendances(guild_id, patient_user_id);

CREATE INDEX IF NOT EXISTS idx_hospital_attendances_status
ON hospital_attendances(guild_id, status);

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

CREATE INDEX IF NOT EXISTS idx_hospital_restrictions_patient
ON hospital_restrictions(guild_id, patient_user_id, active);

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
`);

// ======================================================
// INTEGRAÇÃO COM PERSONAGENS + PRONTUÁRIOS ANTIGOS
// ======================================================

db.exec(`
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

CREATE TABLE IF NOT EXISTS nursing_simple_records (
  guild_id TEXT NOT NULL,
  patient_user_id TEXT NOT NULL,
  forum_channel_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, patient_user_id)
);

CREATE TABLE IF NOT EXISTS nursing_character_records (
  guild_id TEXT NOT NULL,
  patient_user_id TEXT NOT NULL,
  character_id INTEGER NOT NULL,
  character_name TEXT NOT NULL,
  forum_channel_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, character_id)
);
`);

function ensureColumn(tableName, columnName, sqlType) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();

  if (!columns.some((column) => column.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${sqlType}`);
  }
}

// Migração para quem chegou a usar a primeira versão do sistema novo.
ensureColumn('hospital_attendances', 'character_id', 'INTEGER');
ensureColumn('hospital_restrictions', 'character_id', 'INTEGER');
ensureColumn('hospital_logs', 'character_id', 'INTEGER');

// V5 white-label: tabelas filhas também carregam guild_id explicitamente.
for (const tableName of [
  'hospital_injuries',
  'hospital_procedures',
  'hospital_medications',
  'hospital_evolutions',
  'hospital_exams'
]) {
  ensureColumn(tableName, 'guild_id', 'TEXT');
  db.exec(`
    UPDATE ${tableName}
    SET guild_id = (
      SELECT guild_id FROM hospital_attendances
      WHERE hospital_attendances.id = ${tableName}.attendance_id
    )
    WHERE guild_id IS NULL OR guild_id = ''
  `);
}

db.exec(`
CREATE INDEX IF NOT EXISTS idx_hospital_profiles_user
ON hospital_character_profiles(guild_id, patient_user_id);

CREATE INDEX IF NOT EXISTS idx_hospital_attendances_character
ON hospital_attendances(guild_id, character_id);

CREATE INDEX IF NOT EXISTS idx_hospital_restrictions_character
ON hospital_restrictions(guild_id, character_id, active);

CREATE INDEX IF NOT EXISTS idx_hospital_injuries_guild_attendance
ON hospital_injuries(guild_id, attendance_id);
CREATE INDEX IF NOT EXISTS idx_hospital_procedures_guild_attendance
ON hospital_procedures(guild_id, attendance_id);
CREATE INDEX IF NOT EXISTS idx_hospital_medications_guild_attendance
ON hospital_medications(guild_id, attendance_id);
CREATE INDEX IF NOT EXISTS idx_hospital_evolutions_guild_attendance
ON hospital_evolutions(guild_id, attendance_id);
CREATE INDEX IF NOT EXISTS idx_hospital_exams_guild_attendance
ON hospital_exams(guild_id, attendance_id);

CREATE INDEX IF NOT EXISTS idx_nursing_character_records_user
ON nursing_character_records(guild_id, patient_user_id, updated_at);
`);

// ======================================================
// HELPERS
// ======================================================

const now = () => Date.now();

function discordTimestamp(ms, style = 'f') {
  if (!ms) return 'Não informado';
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function severityEmoji(severity) {
  const map = {
    LEVE: '🟢',
    MODERADO: '🟡',
    GRAVE: '🟠',
    CRITICO: '🔴',
    EMERGENCIA: '⚫',
  };
  return map[severity] || '⚪';
}

function statusEmoji(status) {
  const map = {
    EM_TRATAMENTO: '🩺',
    OBSERVACAO: '🟡',
    INTERNADO: '🟠',
    FINALIZADO: '✅',
    CANCELADO: '❌',
  };
  return map[status] || '📋';
}

function humanSeverity(severity) {
  const map = {
    LEVE: 'Leve',
    MODERADO: 'Moderado',
    GRAVE: 'Grave',
    CRITICO: 'Crítico',
    EMERGENCIA: 'Emergência',
  };
  return map[severity] || severity;
}

function humanStatus(status) {
  const map = {
    EM_TRATAMENTO: 'Em tratamento',
    OBSERVACAO: 'Em observação',
    INTERNADO: 'Internado',
    FINALIZADO: 'Finalizado',
    CANCELADO: 'Cancelado',
  };
  return map[status] || status;
}

function hasRole(member, roleId) {
  return !!roleId && member.roles?.cache?.has(roleId);
}

function hasAnyRoleName(member, names) {
  if (!member?.roles?.cache) return false;
  const normalized = names.map((x) => x.toLowerCase());
  return member.roles.cache.some((role) =>
    normalized.includes(role.name.toLowerCase())
  );
}

function isMedical(member) {
  if (!member) return false;

  // Administradores sempre têm acesso.
  if (member.permissions?.has(PermissionFlagsBits.Administrator)) return true;

  // Prioriza o cargo vinculado pela Central de Vínculos.
  const configured = medicalRoleId(member.guild?.id);
  if (configured && hasRole(member, configured)) return true;

  // Fallback de recuperação para servidores antigos/desconfigurados.
  // Assim a Enfermaria não para de funcionar só porque o ID salvo sumiu.
  return hasAnyRoleName(member, [
    '🏥 Equipe Médica',
    'Equipe Médica',
    'Equipe Medica',
    'Enfermaria',
    'Enfermeiro',
    'Enfermeira',
    'Médico',
    'Medico'
  ]);
}

function isDoctorOrStaff(member) {
  return isMedical(member);
}

function medicalRoleRequirementText(guildId) {
  const id = medicalRoleId(guildId);
  return id ? `<@&${id}>` : '**Equipe Médica / Enfermaria**';
}

function characterChoiceText(characters) {
  return (
    characters
      .slice(0, 15)
      .map(
        (character) =>
          `• **#${character.character_id}** — ${character.character_name}`
      )
      .join('\n') || 'Nenhum personagem.'
  );
}

function resolvePatientCharacter(guildId, patientUserId, requestedCharacter) {
  const characters = characterDb.listSyncedByUser(guildId, patientUserId);

  if (!characters.length) {
    return {
      ok: false,
      reason: 'none',
      characters,
    };
  }

  const resolved = characterDb.resolveCharacter(
    guildId,
    patientUserId,
    requestedCharacter
  );

  return {
    ...resolved,
    characters: resolved.characters || characters,
    allCharacters: characters,
  };
}

function characterErrorText(patient, result) {
  if (result.reason === 'none') {
    return [
      `❌ ${patient} não possui ficha de personagem sincronizada.`,
      '',
      'O atendimento agora usa o **personagem registrado no sistema de fichas**.',
      '',
      'A Staff pode conferir em `/staff → Administração de fichas` ou sincronizar a ficha.',
    ].join('\n');
  }

  if (
    result.reason === 'selection_required' ||
    result.reason === 'ambiguous'
  ) {
    return [
      '🎭 **ESCOLHA O PERSONAGEM**',
      '',
      `${patient} possui mais de um personagem:`,
      '',
      characterChoiceText(result.characters || []),
      '',
      'Preencha o campo `personagem`.',
      'Pode usar o nome ou o ID, por exemplo: `Loki` ou `#4`.',
    ].join('\n');
  }

  return [
    '❌ Não encontrei esse personagem para o jogador.',
    '',
    '**Personagens disponíveis:**',
    characterChoiceText(result.characters || []),
  ].join('\n');
}

function ensureCharacterProfile(guildId, userId, character) {
  const current = db
    .prepare(
      `SELECT * FROM hospital_character_profiles
       WHERE guild_id = ? AND character_id = ?`
    )
    .get(guildId, character.character_id);

  const ts = now();

  if (!current) {
    db.prepare(
      `INSERT INTO hospital_character_profiles
       (guild_id, character_id, patient_user_id, character_name, current_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Saudável', ?, ?)`
    ).run(
      guildId,
      character.character_id,
      userId,
      character.character_name,
      ts,
      ts
    );
  } else {
    db.prepare(
      `UPDATE hospital_character_profiles
       SET patient_user_id = ?, character_name = ?, updated_at = ?
       WHERE guild_id = ? AND character_id = ?`
    ).run(
      userId,
      character.character_name,
      ts,
      guildId,
      character.character_id
    );
  }
}

function getCharacterProfile(guildId, characterId) {
  return db
    .prepare(
      `SELECT * FROM hospital_character_profiles
       WHERE guild_id = ? AND character_id = ?`
    )
    .get(guildId, characterId);
}

function setCharacterStatus(guildId, characterId, status) {
  db.prepare(
    `UPDATE hospital_character_profiles
     SET current_status = ?, updated_at = ?
     WHERE guild_id = ? AND character_id = ?`
  ).run(status, now(), guildId, characterId);
}

function getAttendance(guildId, id) {
  return db
    .prepare(
      `SELECT * FROM hospital_attendances
       WHERE guild_id = ? AND id = ?`
    )
    .get(guildId, id);
}

function getOpenAttendanceForCharacter(guildId, characterId) {
  return db
    .prepare(
      `SELECT * FROM hospital_attendances
       WHERE guild_id = ?
         AND character_id = ?
         AND status IN ('EM_TRATAMENTO', 'OBSERVACAO', 'INTERNADO')
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(guildId, characterId);
}

function refreshCharacterStatus(guildId, characterId) {
  cleanExpiredRestrictions(guildId, characterId);

  const activeAttendance = getOpenAttendanceForCharacter(
    guildId,
    characterId
  );

  let status = 'Saudável';

  if (activeAttendance) {
    if (activeAttendance.status === 'INTERNADO') {
      status = 'Internado';
    } else if (activeAttendance.status === 'OBSERVACAO') {
      status = 'Em observação';
    } else {
      status = 'Em atendimento';
    }
  } else {
    const activeRestriction = db
      .prepare(
        `SELECT id FROM hospital_restrictions
         WHERE guild_id = ?
           AND character_id = ?
           AND active = 1
         LIMIT 1`
      )
      .get(guildId, characterId);

    if (activeRestriction) {
      status = 'Em recuperação';
    }
  }

  setCharacterStatus(guildId, characterId, status);

  return status;
}

function logAction({
  guildId,
  action,
  attendanceId = null,
  patientUserId = null,
  characterId = null,
  staffUserId,
  details = null,
}) {
  db.prepare(
    `INSERT INTO hospital_logs
     (guild_id, action, attendance_id, patient_user_id, character_id, staff_user_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    guildId,
    action,
    attendanceId,
    patientUserId,
    characterId,
    staffUserId,
    details,
    now()
  );
}

function cleanExpiredRestrictions(guildId, characterId) {
  const ts = now();
  db.prepare(
    `UPDATE hospital_restrictions
     SET active = 0
     WHERE guild_id = ?
       AND character_id = ?
       AND active = 1
       AND expires_at IS NOT NULL
       AND expires_at <= ?`
  ).run(guildId, characterId, ts);
}

async function fetchGuildMember(guild, userId) {
  return (
    guild.members.cache.get(userId) ||
    (await guild.members.fetch(userId).catch(() => null))
  );
}

// ======================================================
// FÓRUM / PRONTUÁRIO ANTIGO
// ======================================================

function getLegacyRecord(guildId, patientUserId) {
  return (
    db.prepare(
      `SELECT * FROM nursing_simple_records
       WHERE guild_id = ? AND patient_user_id = ?
       LIMIT 1`
    ).get(guildId, patientUserId) || null
  );
}

function getCharacterRecord(guildId, characterId) {
  return (
    db.prepare(
      `SELECT * FROM nursing_character_records
       WHERE guild_id = ? AND character_id = ?
       LIMIT 1`
    ).get(guildId, characterId) || null
  );
}

function saveCharacterRecord({
  guildId,
  patientUserId,
  characterId,
  characterName,
  forumChannelId,
  threadId,
}) {
  const ts = now();

  db.prepare(
    `INSERT INTO nursing_character_records (
      guild_id,
      patient_user_id,
      character_id,
      character_name,
      forum_channel_id,
      thread_id,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, character_id)
    DO UPDATE SET
      patient_user_id = excluded.patient_user_id,
      character_name = excluded.character_name,
      forum_channel_id = excluded.forum_channel_id,
      thread_id = excluded.thread_id,
      updated_at = excluded.updated_at`
  ).run(
    guildId,
    patientUserId,
    characterId,
    characterName,
    forumChannelId,
    threadId,
    ts,
    ts
  );
}

function looksLikeNursingForum(channel) {
  if (channel?.type !== ChannelType.GuildForum) return false;

  const name = String(channel.name || '').toLowerCase();

  // O canal padrão do Nexora é "🏥・prontuarios", portanto não podemos
  // exigir que o nome contenha também "enfermaria". Isso era um dos motivos
  // do sistema deixar de localizar o fórum após perder o vínculo salvo.
  return (
    name.includes('pront') ||
    name.includes('enferm') ||
    name.includes('ubs') ||
    name.includes('hospital') ||
    name.includes('atend-med')
  );
}

async function resolveNursingForum(interaction) {
  const configuredForumId = getChannelId(
    interaction.guildId,
    "nursing_forum",
    String(process.env.NURSING_FORUM_ID || "").trim() || null
  );

  if (configuredForumId) {
    const channel =
      interaction.guild.channels.cache.get(configuredForumId) ||
      (await interaction.guild.channels.fetch(configuredForumId).catch(() => null));

    if (channel?.type === ChannelType.GuildForum) {
      return channel;
    }
  }

  const nursingClub = clubsDb.getNursingClub(interaction.guildId);

  if (nursingClub?.forum_channel_id) {
    const channel =
      interaction.guild.channels.cache.get(nursingClub.forum_channel_id) ||
      (await interaction.guild.channels
        .fetch(nursingClub.forum_channel_id)
        .catch(() => null));

    if (channel?.type === ChannelType.GuildForum) {
      return channel;
    }
  }

  const cached = interaction.guild.channels.cache
    .filter(looksLikeNursingForum)
    .first();

  if (cached) return cached;

  await interaction.guild.channels.fetch().catch(() => null);

  return (
    interaction.guild.channels.cache.filter(looksLikeNursingForum).first() ||
    null
  );
}

function safeThreadName(character) {
  const name = String(character.character_name || 'Personagem')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80);

  return `🩺 ${name} • #${character.character_id}`.slice(0, 100);
}

function findAttendanceTag(forum) {
  return (
    forum.availableTags?.find(
      (tag) => String(tag.name || '').toLowerCase() === 'em atendimento'
    ) || null
  );
}

async function fetchThread(guild, threadId) {
  if (!threadId) return null;

  const cached = guild.channels.cache.get(threadId);
  if (cached?.isThread?.()) return cached;

  const fetched = await guild.channels.fetch(threadId).catch(() => null);
  return fetched?.isThread?.() ? fetched : null;
}

async function ensureCharacterForumThread(interaction, patient, character) {
  const forum = await resolveNursingForum(interaction);

  if (!forum) {
    return { forum: null, thread: null };
  }

  let saved = getCharacterRecord(
    interaction.guildId,
    character.character_id
  );

  // Migração do prontuário antigo baseado apenas no usuário.
  if (!saved) {
    const allCharacters = characterDb.listSyncedByUser(
      interaction.guildId,
      patient.id
    );

    if (allCharacters.length === 1) {
      const legacy = getLegacyRecord(interaction.guildId, patient.id);

      if (legacy) {
        saveCharacterRecord({
          guildId: interaction.guildId,
          patientUserId: patient.id,
          characterId: character.character_id,
          characterName: character.character_name,
          forumChannelId: legacy.forum_channel_id,
          threadId: legacy.thread_id,
        });

        saved = getCharacterRecord(
          interaction.guildId,
          character.character_id
        );
      }
    }
  }

  let thread = saved
    ? await fetchThread(interaction.guild, saved.thread_id)
    : null;

  if (thread && String(thread.parentId || '') === String(forum.id)) {
    if (thread.archived) {
      await thread
        .setArchived(false, `Novo atendimento de ${character.character_name}`)
        .catch(() => null);
    }

    const expectedName = safeThreadName(character);
    if (thread.name !== expectedName) {
      await thread
        .setName(
          expectedName,
          'Atualizando prontuário para o nome atual do personagem'
        )
        .catch(() => null);
    }

    return { forum, thread };
  }

  const tag = findAttendanceTag(forum);

  thread = await forum.threads.create({
    name: safeThreadName(character),
    message: {
      content: [
        '# 🩺 PRONTUÁRIO MÉDICO',
        '',
        `🎭 **Personagem:** **${character.character_name}**`,
        `👤 **Jogador:** <@${patient.id}>`,
        `🆔 **Personagem:** #${character.character_id}`,
        '',
        'Este tópico concentra os atendimentos deste personagem.',
        '',
        '-# Registro fictício para fins de RP.',
      ].join('\n'),
      allowedMentions: { parse: [] },
    },
    appliedTags: tag ? [tag.id] : [],
    reason: `Prontuário RP de ${character.character_name} criado por ${interaction.user.tag}`,
  });

  saveCharacterRecord({
    guildId: interaction.guildId,
    patientUserId: patient.id,
    characterId: character.character_id,
    characterName: character.character_name,
    forumChannelId: forum.id,
    threadId: thread.id,
  });

  return { forum, thread };
}

async function postAttendanceToForum(interaction, patient, character, embed) {
  try {
    const result = await ensureCharacterForumThread(
      interaction,
      patient,
      character
    );

    if (!result.thread) return null;

    await result.thread.send({
      embeds: [embed],
      allowedMentions: { parse: [] },
    });

    return result;
  } catch (error) {
    console.error('❌ Erro ao enviar atendimento ao fórum:', error);
    return null;
  }
}

async function postForumUpdate(guild, guildId, attendance, content) {
  try {
    if (!attendance?.character_id) return false;

    const saved = getCharacterRecord(guildId, attendance.character_id);
    if (!saved) return false;

    const thread = await fetchThread(guild, saved.thread_id);
    if (!thread) return false;

    if (thread.archived) {
      await thread
        .setArchived(false, `Atualização médica de ${attendance.character_name}`)
        .catch(() => null);
    }

    await thread.send({
      content: String(content).slice(0, 1900),
      allowedMentions: { parse: [] },
    });

    return true;
  } catch (error) {
    console.error('❌ Erro ao atualizar prontuário no fórum:', error);
    return false;
  }
}

function parseDurationToTimestamp(input) {
  if (!input) return null;

  const text = input.trim().toLowerCase();

  // Aceita:
  // 30m
  // 2h
  // 1d
  // 7d
  const match = text.match(/^(\d+)\s*(m|min|h|d|dia|dias|hora|horas)$/i);
  if (!match) return null;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();

  let ms = 0;

  if (['m', 'min'].includes(unit)) ms = amount * 60 * 1000;
  else if (['h', 'hora', 'horas'].includes(unit)) ms = amount * 60 * 60 * 1000;
  else if (['d', 'dia', 'dias'].includes(unit)) ms = amount * 24 * 60 * 60 * 1000;

  return now() + ms;
}

function cut(text, max = 1000) {
  if (!text) return 'Não informado';
  if (text.length <= max) return text;
  return `${text.slice(0, max - 3)}...`;
}

function buildAttendanceEmbed(guild, attendance) {
  const injuries = db
    .prepare(
      `SELECT * FROM hospital_injuries
       WHERE guild_id = ? AND attendance_id = ?
       ORDER BY id ASC`
    )
    .all(attendance.guild_id, attendance.id);

  const procedures = db
    .prepare(
      `SELECT * FROM hospital_procedures
       WHERE guild_id = ? AND attendance_id = ?
       ORDER BY id ASC`
    )
    .all(attendance.guild_id, attendance.id);

  const medications = db
    .prepare(
      `SELECT * FROM hospital_medications
       WHERE guild_id = ? AND attendance_id = ?
       ORDER BY id ASC`
    )
    .all(attendance.guild_id, attendance.id);

  const evolutions = db
    .prepare(
      `SELECT * FROM hospital_evolutions
       WHERE guild_id = ? AND attendance_id = ?
       ORDER BY id ASC`
    )
    .all(attendance.guild_id, attendance.id);

  const exams = db
    .prepare(
      `SELECT * FROM hospital_exams
       WHERE guild_id = ? AND attendance_id = ?
       ORDER BY id ASC`
    )
    .all(attendance.guild_id, attendance.id);

  const injuriesText = injuries.length
    ? injuries
        .map(
          (x) =>
            `• **${x.body_part}** — ${x.injury_type} (${humanSeverity(
              x.severity
            )})${x.notes ? `\n  ↳ ${x.notes}` : ''}`
        )
        .join('\n')
    : 'Nenhuma lesão registrada.';

  const proceduresText = procedures.length
    ? procedures
        .map(
          (x) =>
            `• ${x.procedure_name}${x.notes ? ` — ${x.notes}` : ''}`
        )
        .join('\n')
    : 'Nenhum procedimento registrado.';

  const medsText = medications.length
    ? medications
        .map(
          (x) =>
            `• ${x.medication_name}${x.notes ? ` — ${x.notes}` : ''}`
        )
        .join('\n')
    : 'Nenhuma medicação registrada.';

  const examsText = exams.length
    ? exams
        .map(
          (x) => `• ${x.exam_name}${x.result ? ` — ${x.result}` : ''}`
        )
        .join('\n')
    : 'Nenhum exame registrado.';

  const evolutionsText = evolutions.length
    ? evolutions
        .slice(-8)
        .map(
          (x) =>
            `${discordTimestamp(x.created_at, 't')} • ${x.text}`
        )
        .join('\n')
    : 'Nenhuma evolução registrada.';

  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`🩺 FICHA DE ATENDIMENTO • #ATD-${String(attendance.id).padStart(4, '0')}`)
    .setDescription(
      [
        `🎭 **Personagem:** ${attendance.character_name}`,
        attendance.character_id
          ? `🆔 **Personagem:** #${attendance.character_id}`
          : null,
        `👤 **Jogador:** <@${attendance.patient_user_id}>`,
        `👨‍⚕️ **Atendente:** <@${attendance.attendant_user_id}>`,
        `📅 **Entrada:** ${discordTimestamp(attendance.started_at)}`,
        attendance.incident_location
          ? `📍 **Local:** ${attendance.incident_location}`
          : null,
      ]
        .filter(Boolean)
        .join('\n')
    )
    .addFields(
      {
        name: '🚨 TRIAGEM',
        value: cut(
          [
            `${severityEmoji(attendance.severity)} **Gravidade:** ${humanSeverity(
              attendance.severity
            )}`,
            attendance.patient_state
              ? `❤️ **Estado:** ${attendance.patient_state}`
              : null,
            attendance.consciousness
              ? `🧠 **Consciência:** ${attendance.consciousness}`
              : null,
            attendance.pain_level !== null &&
            attendance.pain_level !== undefined
              ? `🤕 **Dor:** ${attendance.pain_level}/10`
              : null,
          ]
            .filter(Boolean)
            .join('\n')
        ),
      },
      {
        name: '⚠️ O QUE ROLOU',
        value: cut(attendance.incident_description),
      },
      {
        name: '🩸 LESÕES',
        value: cut(injuriesText),
      },
      {
        name: '🩹 PROCEDIMENTOS',
        value: cut(proceduresText),
      },
      {
        name: '💊 MEDICAÇÃO',
        value: cut(medsText),
      },
      {
        name: '🩻 EXAMES',
        value: cut(examsText),
      },
      {
        name: '📋 DIAGNÓSTICO RP',
        value: cut(attendance.diagnosis || 'Ainda não informado.'),
      },
      {
        name: '📖 EVOLUÇÃO',
        value: cut(evolutionsText),
      },
      {
        name: '📋 SITUAÇÃO ATUAL',
        value: `${statusEmoji(attendance.status)} **${humanStatus(
          attendance.status
        )}**`,
      }
    )
    .setFooter({
      text: `Personagem #${attendance.character_id || '?'} • Registro fictício de RP • Atendimento #${attendance.id}`,
    })
    .setTimestamp(new Date(attendance.started_at));

  if (attendance.recovery_until) {
    embed.addFields({
      name: '⏳ RECUPERAÇÃO',
      value: `Previsão até ${discordTimestamp(
        attendance.recovery_until
      )} (${discordTimestamp(attendance.recovery_until, 'R')})`,
    });
  }

  if (attendance.status === 'INTERNADO') {
    embed.addFields({
      name: '🏥 INTERNAÇÃO',
      value: [
        attendance.room ? `Quarto: **${attendance.room}**` : null,
        attendance.bed ? `Leito: **${attendance.bed}**` : null,
      ]
        .filter(Boolean)
        .join('\n') || 'Internado.',
    });
  }

  if (attendance.status === 'FINALIZADO') {
    embed.addFields({
      name: '✅ ALTA MÉDICA',
      value: [
        attendance.discharged_at
          ? `Alta: ${discordTimestamp(attendance.discharged_at)}`
          : null,
        attendance.discharged_by
          ? `Responsável: <@${attendance.discharged_by}>`
          : null,
        attendance.discharge_notes
          ? `Observações: ${attendance.discharge_notes}`
          : null,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  if (attendance.status === 'CANCELADO') {
    embed.addFields({
      name: '❌ CANCELADO',
      value: [
        attendance.cancelled_at
          ? `Em: ${discordTimestamp(attendance.cancelled_at)}`
          : null,
        attendance.cancelled_by
          ? `Por: <@${attendance.cancelled_by}>`
          : null,
        attendance.cancel_reason
          ? `Motivo: ${attendance.cancel_reason}`
          : null,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  return embed;
}

// ======================================================
// SLASH COMMAND
// ======================================================

module.exports = {
  data: new SlashCommandBuilder()
    .setName('atendimento')
    .setDescription('Sistema completo de atendimento e prontuário médico RP do servidor')

    // --------------------------------------------------
    // ATENDER
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('atender')
        .setDescription('Cria um novo atendimento')
        .addUserOption((o) =>
          o
            .setName('jogador')
            .setDescription('Jogador do personagem')
            .setRequired(true)
        )
        .addUserOption((o) =>
          o
            .setName('atendente')
            .setDescription('Profissional responsável pelo atendimento')
            .setRequired(true)
        )
        .addStringOption((o) =>
          o
            .setName('gravidade')
            .setDescription('Gravidade da ocorrência')
            .setRequired(true)
            .addChoices(
              { name: '🟢 Leve', value: 'LEVE' },
              { name: '🟡 Moderado', value: 'MODERADO' },
              { name: '🟠 Grave', value: 'GRAVE' },
              { name: '🔴 Crítico', value: 'CRITICO' },
              { name: '⚫ Emergência', value: 'EMERGENCIA' }
            )
        )
        .addStringOption((o) =>
          o
            .setName('ocorrido')
            .setDescription('O que aconteceu')
            .setRequired(true)
            .setMaxLength(1000)
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Nome ou ID do personagem; só precisa se o jogador tiver mais de um')
            .setRequired(false)
            .setMaxLength(100)
        )
        .addStringOption((o) =>
          o
            .setName('categoria')
            .setDescription('Categoria do atendimento')
            .addChoices(
              { name: 'Acidente', value: 'Acidente' },
              { name: 'Briga', value: 'Briga' },
              { name: 'Queda', value: 'Queda' },
              { name: 'Esporte', value: 'Esporte' },
              { name: 'Doença', value: 'Doença' },
              { name: 'Emergência', value: 'Emergência' },
              { name: 'Crime', value: 'Crime' },
              { name: 'Trânsito', value: 'Trânsito' },
              { name: 'Outro', value: 'Outro' }
            )
        )
        .addStringOption((o) =>
          o
            .setName('estado')
            .setDescription('Estado atual do paciente')
            .setMaxLength(100)
        )
        .addStringOption((o) =>
          o
            .setName('consciencia')
            .setDescription('Estado de consciência')
            .addChoices(
              { name: 'Consciente', value: 'Consciente' },
              { name: 'Confuso', value: 'Confuso' },
              { name: 'Desacordado', value: 'Desacordado' },
              { name: 'Sedado', value: 'Sedado' }
            )
        )
        .addIntegerOption((o) =>
          o
            .setName('dor')
            .setDescription('Nível de dor de 0 a 10')
            .setMinValue(0)
            .setMaxValue(10)
        )
        .addStringOption((o) =>
          o
            .setName('local')
            .setDescription('Local do ocorrido')
            .setMaxLength(150)
        )
        .addStringOption((o) =>
          o
            .setName('chegada')
            .setDescription('Como o paciente chegou')
            .addChoices(
              { name: 'Sozinho', value: 'Sozinho' },
              { name: 'Levado por alunos', value: 'Levado por alunos' },
              { name: 'Professor', value: 'Professor' },
              { name: 'Ambulância', value: 'Ambulância' },
              { name: 'Polícia', value: 'Polícia' },
              { name: 'Transferência', value: 'Transferência' }
            )
        )
    )

    // --------------------------------------------------
    // LESÃO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('lesao')
        .setDescription('Adiciona uma lesão ao atendimento')
        .addIntegerOption((o) =>
          o
            .setName('id')
            .setDescription('ID do atendimento')
            .setRequired(true)
            .setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('local')
            .setDescription('Parte do corpo')
            .setRequired(true)
            .setMaxLength(100)
        )
        .addStringOption((o) =>
          o
            .setName('tipo')
            .setDescription('Tipo da lesão')
            .setRequired(true)
            .setMaxLength(100)
        )
        .addStringOption((o) =>
          o
            .setName('gravidade')
            .setDescription('Gravidade da lesão')
            .setRequired(true)
            .addChoices(
              { name: 'Leve', value: 'LEVE' },
              { name: 'Moderado', value: 'MODERADO' },
              { name: 'Grave', value: 'GRAVE' },
              { name: 'Crítico', value: 'CRITICO' }
            )
        )
        .addStringOption((o) =>
          o
            .setName('observacao')
            .setDescription('Observação opcional')
            .setMaxLength(500)
        )
    )

    // --------------------------------------------------
    // PROCEDIMENTO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('procedimento')
        .setDescription('Registra um procedimento')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('procedimento')
            .setDescription('Procedimento realizado')
            .setRequired(true)
            .setMaxLength(150)
        )
        .addStringOption((o) =>
          o
            .setName('observacao')
            .setDescription('Observação')
            .setMaxLength(500)
        )
    )

    // --------------------------------------------------
    // MEDICAÇÃO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('medicacao')
        .setDescription('Registra uma medicação RP')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('medicacao')
            .setDescription('Nome da medicação RP')
            .setRequired(true)
            .setMaxLength(150)
        )
        .addStringOption((o) =>
          o
            .setName('observacao')
            .setDescription('Observação RP')
            .setMaxLength(500)
        )
    )

    // --------------------------------------------------
    // EXAME
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('exame')
        .setDescription('Registra um exame RP')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('exame')
            .setDescription('Nome do exame')
            .setRequired(true)
            .setMaxLength(150)
        )
        .addStringOption((o) =>
          o
            .setName('resultado')
            .setDescription('Resultado do exame')
            .setMaxLength(700)
        )
    )

    // --------------------------------------------------
    // DIAGNÓSTICO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('diagnostico')
        .setDescription('Define o diagnóstico RP')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('texto')
            .setDescription('Diagnóstico RP')
            .setRequired(true)
            .setMaxLength(1000)
        )
    )

    // --------------------------------------------------
    // EVOLUÇÃO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('evolucao')
        .setDescription('Adiciona uma evolução ao atendimento')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('texto')
            .setDescription('Atualização do quadro do paciente')
            .setRequired(true)
            .setMaxLength(1000)
        )
    )

    // --------------------------------------------------
    // OBSERVAÇÃO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('observacao')
        .setDescription('Coloca o atendimento em observação')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('recuperacao')
            .setDescription('Tempo estimado: 30m, 2h, 1d, 3d...')
            .setMaxLength(30)
        )
    )

    // --------------------------------------------------
    // INTERNAR
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('internar')
        .setDescription('Interna um paciente')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o.setName('quarto').setDescription('Quarto').setMaxLength(50)
        )
        .addStringOption((o) =>
          o.setName('leito').setDescription('Leito').setMaxLength(50)
        )
        .addStringOption((o) =>
          o
            .setName('recuperacao')
            .setDescription('Tempo estimado: 2h, 1d, 3d...')
            .setMaxLength(30)
        )
    )

    // --------------------------------------------------
    // RESTRIÇÃO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('restricao')
        .setDescription('Adiciona uma restrição médica')
        .addUserOption((o) =>
          o
            .setName('jogador')
            .setDescription('Jogador')
            .setRequired(true)
        )
        .addStringOption((o) =>
          o
            .setName('restricao')
            .setDescription('Ex: Não participar de lutas')
            .setRequired(true)
            .setMaxLength(500)
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Nome ou ID do personagem; só precisa se o jogador tiver mais de um')
            .setRequired(false)
            .setMaxLength(100)
        )
        .addStringOption((o) =>
          o
            .setName('duracao')
            .setDescription('Ex: 2h, 1d, 3d. Vazio = sem prazo')
            .setMaxLength(30)
        )
        .addIntegerOption((o) =>
          o
            .setName('atendimento')
            .setDescription('ID do atendimento relacionado')
            .setMinValue(1)
        )
    )

    // --------------------------------------------------
    // ALTA
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('alta')
        .setDescription('Finaliza o atendimento e dá alta')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('observacao')
            .setDescription('Observações da alta')
            .setMaxLength(1000)
        )
    )

    // --------------------------------------------------
    // VER ATENDIMENTO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('ver')
        .setDescription('Visualiza uma ficha de atendimento')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
    )

    // --------------------------------------------------
    // PRONTUÁRIO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('prontuario')
        .setDescription('Visualiza o prontuário de um personagem')
        .addUserOption((o) =>
          o
            .setName('jogador')
            .setDescription('Jogador')
            .setRequired(true)
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Nome ou ID do personagem; só precisa se o jogador tiver mais de um')
            .setRequired(false)
            .setMaxLength(100)
        )
    )

    // --------------------------------------------------
    // HISTÓRICO
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('historico')
        .setDescription('Mostra o histórico médico')
        .addUserOption((o) =>
          o
            .setName('jogador')
            .setDescription('Jogador')
            .setRequired(true)
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Nome ou ID do personagem; só precisa se o jogador tiver mais de um')
            .setRequired(false)
            .setMaxLength(100)
        )
    )

    // --------------------------------------------------
    // STATUS
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('status')
        .setDescription('Mostra o estado médico atual')
        .addUserOption((o) =>
          o
            .setName('jogador')
            .setDescription('Jogador')
            .setRequired(true)
        )
        .addStringOption((o) =>
          o
            .setName('personagem')
            .setDescription('Nome ou ID do personagem; só precisa se o jogador tiver mais de um')
            .setRequired(false)
            .setMaxLength(100)
        )
    )

    // --------------------------------------------------
    // REABRIR
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('reabrir')
        .setDescription('Reabre um atendimento finalizado')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('motivo')
            .setDescription('Motivo da reabertura')
            .setRequired(true)
            .setMaxLength(500)
        )
    )

    // --------------------------------------------------
    // CANCELAR
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('cancelar')
        .setDescription('Cancela um atendimento criado incorretamente')
        .addIntegerOption((o) =>
          o.setName('id').setDescription('ID').setRequired(true).setMinValue(1)
        )
        .addStringOption((o) =>
          o
            .setName('motivo')
            .setDescription('Motivo do cancelamento')
            .setRequired(true)
            .setMaxLength(500)
        )
    )

    // --------------------------------------------------
    // ESTATÍSTICAS
    // --------------------------------------------------
    .addSubcommand((sub) =>
      sub
        .setName('estatisticas')
        .setDescription('Estatísticas médicas do servidor')
    ),

  async execute(interaction) {
    if (!interaction.guild) {
      return interaction.reply({
        content: '❌ Este comando só pode ser usado em servidor.',
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const staffId = interaction.user.id;

    // Consultas pessoais podem ser vistas sem cargo médico.
    const publicReadSubs = ['status'];

    if (!publicReadSubs.includes(sub) && !isMedical(interaction.member)) {
      return interaction.reply({
        content:
          `❌ Você precisa ter o cargo autorizado ${medicalRoleRequirementText(interaction.guildId)} para usar esta função.`,
        ephemeral: true,
      });
    }

    try {
      // ==================================================
      // ATENDER
      // ==================================================
      if (sub === 'atender') {
        const user = interaction.options.getUser('jogador', true);
        const attendant = interaction.options.getUser('atendente', true);
        const requestedCharacter = interaction.options.getString('personagem');
        const severity = interaction.options.getString('gravidade', true);
        const incidentDescription = interaction.options.getString('ocorrido', true);
        const category = interaction.options.getString('categoria');
        const patientState =
          interaction.options.getString('estado') || 'Estável';
        const consciousness =
          interaction.options.getString('consciencia') || 'Consciente';
        const painLevel = interaction.options.getInteger('dor');
        const incidentLocation = interaction.options.getString('local');
        const arrivalMethod = interaction.options.getString('chegada');

        if (user.bot || attendant.bot) {
          return interaction.reply({
            content: '❌ Jogador e atendente precisam ser usuários reais.',
            ephemeral: true,
          });
        }

        const attendantMember = await fetchGuildMember(
          interaction.guild,
          attendant.id
        );

        if (!attendantMember || !isMedical(attendantMember)) {
          return interaction.reply({
            content:
              `❌ A pessoa marcada como atendente precisa ter o cargo ${medicalRoleRequirementText(interaction.guildId)}.`,
            ephemeral: true,
          });
        }

        const resolved = resolvePatientCharacter(
          guildId,
          user.id,
          requestedCharacter
        );

        if (!resolved.ok) {
          return interaction.reply({
            content: characterErrorText(user, resolved),
            ephemeral: true,
          });
        }

        const character = resolved.character;

        ensureCharacterProfile(guildId, user.id, character);

        const existing = getOpenAttendanceForCharacter(
          guildId,
          character.character_id
        );

        if (existing) {
          return interaction.reply({
            content:
              `⚠️ **${character.character_name}** já possui um atendimento aberto: **#ATD-${String(
                existing.id
              ).padStart(4, '0')}**.
` +
              `Finalize, cancele ou continue esse atendimento antes de abrir outro.`,
            ephemeral: true,
          });
        }

        const info = db
          .prepare(
            `INSERT INTO hospital_attendances (
              guild_id,
              patient_user_id,
              character_id,
              character_name,
              attendant_user_id,
              category,
              severity,
              patient_state,
              consciousness,
              pain_level,
              incident_location,
              arrival_method,
              incident_description,
              status,
              started_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EM_TRATAMENTO', ?)`
          )
          .run(
            guildId,
            user.id,
            character.character_id,
            character.character_name,
            attendant.id,
            category,
            severity,
            patientState,
            consciousness,
            painLevel,
            incidentLocation,
            arrivalMethod,
            incidentDescription,
            now()
          );

        const attendanceId = Number(info.lastInsertRowid);

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          attendanceId,
          'Paciente admitido e atendimento iniciado.',
          now(),
          staffId
        );

        setCharacterStatus(
          guildId,
          character.character_id,
          'Em atendimento'
        );

        logAction({
          guildId,
          action: 'ATENDIMENTO_CRIADO',
          attendanceId,
          patientUserId: user.id,
          characterId: character.character_id,
          staffUserId: staffId,
          details: incidentDescription,
        });

        const attendance = getAttendance(guildId, attendanceId);
        const embed = buildAttendanceEmbed(interaction.guild, attendance);

        // Operações de fórum podem demorar; respondemos ao Discord primeiro.
        await interaction.deferReply({
          ephemeral: true,
        });

        const forumResult = await postAttendanceToForum(
          interaction,
          user,
          character,
          embed
        );

        return interaction.editReply({
          content: forumResult
            ? `✅ Atendimento **#ATD-${String(attendanceId).padStart(4, '0')}** registrado no prontuário de **${character.character_name}**.\n📋 ${forumResult.thread}`
            : `✅ Atendimento **#ATD-${String(attendanceId).padStart(4, '0')}** salvo no banco.\n⚠️ Não consegui publicar no fórum da Enfermagem.`,
          embeds: forumResult ? [] : [embed],
          allowedMentions: { parse: [] },
        });
      }

      // ==================================================
      // LESÃO
      // ==================================================
      if (sub === 'lesao') {
        const id = interaction.options.getInteger('id', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        if (['FINALIZADO', 'CANCELADO'].includes(attendance.status)) {
          return interaction.reply({
            content:
              '❌ Esse atendimento já foi encerrado. Reabra antes de editar.',
            ephemeral: true,
          });
        }

        const bodyPart = interaction.options.getString('local', true);
        const type = interaction.options.getString('tipo', true);
        const severity = interaction.options.getString('gravidade', true);
        const notes = interaction.options.getString('observacao');

        db.prepare(
          `INSERT INTO hospital_injuries
           (guild_id, attendance_id, body_part, injury_type, severity, notes, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(guildId, id, bodyPart, type, severity, notes, now(), staffId);

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          id,
          `Lesão registrada: ${type} em ${bodyPart} (${humanSeverity(severity)}).`,
          now(),
          staffId
        );

        logAction({
          guildId,
          action: 'LESAO_ADICIONADA',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: `${bodyPart} — ${type}`,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 🩸 LESÃO REGISTRADA',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            `**Local:** ${bodyPart}`,
            `**Tipo:** ${type}`,
            `**Gravidade:** ${humanSeverity(severity)}`,
            notes ? `**Observação:** ${notes}` : null,
            `-# Registrado por <@${staffId}>`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        return interaction.reply({
          content: `✅ Lesão adicionada ao atendimento **#ATD-${String(id).padStart(
            4,
            '0'
          )}**.`,
          ephemeral: true,
        });
      }

      // ==================================================
      // PROCEDIMENTO
      // ==================================================
      if (sub === 'procedimento') {
        const id = interaction.options.getInteger('id', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        const procedure = interaction.options.getString('procedimento', true);
        const notes = interaction.options.getString('observacao');

        db.prepare(
          `INSERT INTO hospital_procedures
           (guild_id, attendance_id, procedure_name, notes, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(guildId, id, procedure, notes, now(), staffId);

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          id,
          `Procedimento realizado: ${procedure}.`,
          now(),
          staffId
        );

        logAction({
          guildId,
          action: 'PROCEDIMENTO_ADICIONADO',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: procedure,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 🩹 PROCEDIMENTO',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            `**Procedimento:** ${procedure}`,
            notes ? `**Observação:** ${notes}` : null,
            `-# Registrado por <@${staffId}>`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        return interaction.reply({
          content: `✅ Procedimento registrado no **#ATD-${String(id).padStart(
            4,
            '0'
          )}**.`,
          ephemeral: true,
        });
      }

      // ==================================================
      // MEDICAÇÃO
      // ==================================================
      if (sub === 'medicacao') {
        const id = interaction.options.getInteger('id', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        const medication = interaction.options.getString('medicacao', true);
        const notes = interaction.options.getString('observacao');

        db.prepare(
          `INSERT INTO hospital_medications
           (guild_id, attendance_id, medication_name, notes, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(guildId, id, medication, notes, now(), staffId);

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          id,
          `Medicação RP registrada: ${medication}.`,
          now(),
          staffId
        );

        logAction({
          guildId,
          action: 'MEDICACAO_ADICIONADA',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: medication,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 💊 MEDICAÇÃO RP',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            `**Medicação:** ${medication}`,
            notes ? `**Observação:** ${notes}` : null,
            `-# Registrado por <@${staffId}>`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        return interaction.reply({
          content: `✅ Medicação RP registrada no atendimento **#ATD-${String(
            id
          ).padStart(4, '0')}**.`,
          ephemeral: true,
        });
      }

      // ==================================================
      // EXAME
      // ==================================================
      if (sub === 'exame') {
        const id = interaction.options.getInteger('id', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        const exam = interaction.options.getString('exame', true);
        const result = interaction.options.getString('resultado');

        db.prepare(
          `INSERT INTO hospital_exams
           (guild_id, attendance_id, exam_name, result, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(guildId, id, exam, result, now(), staffId);

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          id,
          `Exame realizado: ${exam}${result ? `. Resultado: ${result}` : ''}`,
          now(),
          staffId
        );

        logAction({
          guildId,
          action: 'EXAME_ADICIONADO',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: `${exam}${result ? ` — ${result}` : ''}`,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 🩻 EXAME',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            `**Exame:** ${exam}`,
            result ? `**Resultado:** ${result}` : null,
            `-# Registrado por <@${staffId}>`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        return interaction.reply({
          content: `✅ Exame registrado no atendimento **#ATD-${String(id).padStart(
            4,
            '0'
          )}**.`,
          ephemeral: true,
        });
      }

      // ==================================================
      // DIAGNÓSTICO
      // ==================================================
      if (sub === 'diagnostico') {
        const id = interaction.options.getInteger('id', true);
        const text = interaction.options.getString('texto', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        db.prepare(
          `UPDATE hospital_attendances
           SET diagnosis = ?
           WHERE guild_id = ? AND id = ?`
        ).run(text, guildId, id);

        logAction({
          guildId,
          action: 'DIAGNOSTICO_ATUALIZADO',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: text,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 📋 DIAGNÓSTICO RP',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            text,
            `-# Registrado por <@${staffId}>`,
          ].join('\n')
        );

        return interaction.reply({
          content: `✅ Diagnóstico atualizado no **#ATD-${String(id).padStart(
            4,
            '0'
          )}**.`,
          ephemeral: true,
        });
      }

      // ==================================================
      // EVOLUÇÃO
      // ==================================================
      if (sub === 'evolucao') {
        const id = interaction.options.getInteger('id', true);
        const text = interaction.options.getString('texto', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        if (attendance.status === 'CANCELADO') {
          return interaction.reply({
            content: '❌ Atendimento cancelado não pode receber evolução.',
            ephemeral: true,
          });
        }

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(guildId, id, text, now(), staffId);

        logAction({
          guildId,
          action: 'EVOLUCAO_ADICIONADA',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: text,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 📖 EVOLUÇÃO MÉDICA',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            text,
            `-# Registrado por <@${staffId}>`,
          ].join('\n')
        );

        return interaction.reply({
          content: `✅ Evolução adicionada ao **#ATD-${String(id).padStart(
            4,
            '0'
          )}**.`,
          ephemeral: true,
        });
      }

      // ==================================================
      // OBSERVAÇÃO
      // ==================================================
      if (sub === 'observacao') {
        const id = interaction.options.getInteger('id', true);
        const duration = interaction.options.getString('recuperacao');
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        let recoveryUntil = attendance.recovery_until;

        if (duration) {
          recoveryUntil = parseDurationToTimestamp(duration);

          if (!recoveryUntil) {
            return interaction.reply({
              content:
                '❌ Duração inválida. Use formatos como `30m`, `2h`, `1d` ou `3d`.',
              ephemeral: true,
            });
          }
        }

        db.prepare(
          `UPDATE hospital_attendances
           SET status = 'OBSERVACAO', recovery_until = ?
           WHERE guild_id = ? AND id = ?`
        ).run(recoveryUntil, guildId, id);

        if (attendance.character_id) {
          setCharacterStatus(
            guildId,
            attendance.character_id,
            'Em observação'
          );
        }

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          id,
          'Paciente colocado em observação.',
          now(),
          staffId
        );

        logAction({
          guildId,
          action: 'OBSERVACAO_INICIADA',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 🟡 EM OBSERVAÇÃO',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            recoveryUntil
              ? `**Previsão:** ${discordTimestamp(recoveryUntil)} (${discordTimestamp(recoveryUntil, 'R')})`
              : null,
            `-# Atualizado por <@${staffId}>`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        return interaction.reply({
          content: `🟡 Atendimento **#ATD-${String(id).padStart(
            4,
            '0'
          )}** colocado em observação.`,
          ephemeral: true,
        });
      }

      // ==================================================
      // INTERNAR
      // ==================================================
      if (sub === 'internar') {
        if (!isDoctorOrStaff(interaction.member)) {
          return interaction.reply({
            content:
              `❌ Apenas usuários com o cargo ${medicalRoleRequirementText(interaction.guildId)} ou Administrador podem registrar internações.`,
            ephemeral: true,
          });
        }

        const id = interaction.options.getInteger('id', true);
        const room = interaction.options.getString('quarto');
        const bed = interaction.options.getString('leito');
        const duration = interaction.options.getString('recuperacao');
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        let recoveryUntil = attendance.recovery_until;

        if (duration) {
          recoveryUntil = parseDurationToTimestamp(duration);

          if (!recoveryUntil) {
            return interaction.reply({
              content:
                '❌ Duração inválida. Use `2h`, `1d`, `3d` etc.',
              ephemeral: true,
            });
          }
        }

        db.prepare(
          `UPDATE hospital_attendances
           SET status = 'INTERNADO',
               room = ?,
               bed = ?,
               recovery_until = ?
           WHERE guild_id = ? AND id = ?`
        ).run(room, bed, recoveryUntil, guildId, id);

        if (attendance.character_id) {
          setCharacterStatus(
            guildId,
            attendance.character_id,
            'Internado'
          );
        }

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(guildId, id, 'Paciente internado.', now(), staffId);

        logAction({
          guildId,
          action: 'PACIENTE_INTERNADO',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: [room ? `Quarto ${room}` : null, bed ? `Leito ${bed}` : null]
            .filter(Boolean)
            .join(' • '),
        });

        const updated = getAttendance(guildId, id);

        void postForumUpdate(
          interaction.guild,
          guildId,
          updated,
          [
            '### 🏥 INTERNAÇÃO',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            room ? `**Quarto:** ${room}` : null,
            bed ? `**Leito:** ${bed}` : null,
            recoveryUntil
              ? `**Previsão:** ${discordTimestamp(recoveryUntil)} (${discordTimestamp(recoveryUntil, 'R')})`
              : null,
            `-# Registrado por <@${staffId}>`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        return interaction.reply({
          embeds: [buildAttendanceEmbed(interaction.guild, updated)],
          ephemeral: true,
        });
      }

      // ==================================================
      // RESTRIÇÃO
      // ==================================================
      if (sub === 'restricao') {
        const user = interaction.options.getUser('jogador', true);
        const requestedCharacter = interaction.options.getString('personagem');
        const restriction = interaction.options.getString('restricao', true);
        const duration = interaction.options.getString('duracao');
        const attendanceId = interaction.options.getInteger('atendimento');

        const resolved = resolvePatientCharacter(
          guildId,
          user.id,
          requestedCharacter
        );

        if (!resolved.ok) {
          return interaction.reply({
            content: characterErrorText(user, resolved),
            ephemeral: true,
          });
        }

        const character = resolved.character;
        ensureCharacterProfile(guildId, user.id, character);

        let expiresAt = null;

        if (duration) {
          expiresAt = parseDurationToTimestamp(duration);

          if (!expiresAt) {
            return interaction.reply({
              content:
                '❌ Duração inválida. Use `30m`, `2h`, `1d`, `3d` etc.',
              ephemeral: true,
            });
          }
        }

        let linkedAttendance = null;

        if (attendanceId) {
          linkedAttendance = getAttendance(guildId, attendanceId);

          if (!linkedAttendance) {
            return interaction.reply({
              content: '❌ Atendimento relacionado não encontrado.',
              ephemeral: true,
            });
          }

          if (
            Number(linkedAttendance.character_id) !==
            Number(character.character_id)
          ) {
            return interaction.reply({
              content: '❌ Esse atendimento pertence a outro personagem.',
              ephemeral: true,
            });
          }
        }

        db.prepare(
          `INSERT INTO hospital_restrictions
           (guild_id, patient_user_id, character_id, attendance_id, restriction_text, expires_at, active, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          guildId,
          user.id,
          character.character_id,
          attendanceId,
          restriction,
          expiresAt,
          now(),
          staffId
        );

        setCharacterStatus(
          guildId,
          character.character_id,
          'Em recuperação'
        );

        logAction({
          guildId,
          action: 'RESTRICAO_ADICIONADA',
          attendanceId,
          patientUserId: user.id,
          characterId: character.character_id,
          staffUserId: staffId,
          details: restriction,
        });

        if (linkedAttendance) {
          void postForumUpdate(
            interaction.guild,
            guildId,
            linkedAttendance,
            [
              '### 🚫 RESTRIÇÃO MÉDICA',
              `**Restrição:** ${restriction}`,
              expiresAt
                ? `**Até:** ${discordTimestamp(expiresAt)} (${discordTimestamp(expiresAt, 'R')})`
                : '**Prazo:** Sem prazo automático',
              `-# Registrado por <@${staffId}>`,
            ].join('\n')
          );
        }

        return interaction.reply({
          content: [
            '🚫 **RESTRIÇÃO MÉDICA REGISTRADA**',
            '',
            `🎭 **Personagem:** ${character.character_name}`,
            `🆔 **Personagem:** #${character.character_id}`,
            `**Restrição:** ${restriction}`,
            expiresAt
              ? `**Expira:** ${discordTimestamp(expiresAt, 'R')}`
              : '**Prazo:** Sem prazo automático',
          ].join('\n'),
          ephemeral: true,
        });
      }

      // ==================================================
      // ALTA
      // ==================================================
      if (sub === 'alta') {
        const id = interaction.options.getInteger('id', true);
        const notes = interaction.options.getString('observacao');
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        if (attendance.status === 'FINALIZADO') {
          return interaction.reply({
            content: '⚠️ Esse atendimento já foi finalizado.',
            ephemeral: true,
          });
        }

        if (attendance.status === 'CANCELADO') {
          return interaction.reply({
            content: '❌ Um atendimento cancelado não pode receber alta.',
            ephemeral: true,
          });
        }

        const ts = now();

        db.prepare(
          `UPDATE hospital_attendances
           SET status = 'FINALIZADO',
               discharged_at = ?,
               discharged_by = ?,
               discharge_notes = ?
           WHERE guild_id = ? AND id = ?`
        ).run(ts, staffId, notes, guildId, id);

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          id,
          notes
            ? `Paciente recebeu alta. ${notes}`
            : 'Paciente recebeu alta médica.',
          ts,
          staffId
        );

        if (attendance.character_id) {
          const anotherOpen = db
            .prepare(
              `SELECT id FROM hospital_attendances
               WHERE guild_id = ?
                 AND character_id = ?
                 AND id != ?
                 AND status IN ('EM_TRATAMENTO', 'OBSERVACAO', 'INTERNADO')
               LIMIT 1`
            )
            .get(guildId, attendance.character_id, id);

          if (!anotherOpen) {
            cleanExpiredRestrictions(guildId, attendance.character_id);

            const activeRestriction = db
              .prepare(
                `SELECT id FROM hospital_restrictions
                 WHERE guild_id = ?
                   AND character_id = ?
                   AND active = 1
                 LIMIT 1`
              )
              .get(guildId, attendance.character_id);

            setCharacterStatus(
              guildId,
              attendance.character_id,
              activeRestriction ? 'Em recuperação' : 'Saudável'
            );
          }
        }

        logAction({
          guildId,
          action: 'ALTA_MEDICA',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: notes,
        });

        const updated = getAttendance(guildId, id);

        void postForumUpdate(
          interaction.guild,
          guildId,
          updated,
          [
            '### ✅ ALTA MÉDICA',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            `**Responsável:** <@${staffId}>`,
            notes ? `**Observações:** ${notes}` : null,
            `**Horário:** ${discordTimestamp(ts)}`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        return interaction.reply({
          embeds: [buildAttendanceEmbed(interaction.guild, updated)],
          ephemeral: true,
        });
      }

      // ==================================================
      // ATENDIMENTO
      // ==================================================
      if (sub === 'ver') {
        const id = interaction.options.getInteger('id', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        return interaction.reply({
          embeds: [buildAttendanceEmbed(interaction.guild, attendance)],
        });
      }

      // ==================================================
      // PRONTUÁRIO
      // ==================================================
      if (sub === 'prontuario') {
        const user = interaction.options.getUser('jogador', true);
        const requestedCharacter = interaction.options.getString('personagem');

        const resolved = resolvePatientCharacter(
          guildId,
          user.id,
          requestedCharacter
        );

        if (!resolved.ok) {
          return interaction.reply({
            content: characterErrorText(user, resolved),
            ephemeral: true,
          });
        }

        const character = resolved.character;

        ensureCharacterProfile(
          guildId,
          user.id,
          character
        );

        refreshCharacterStatus(
          guildId,
          character.character_id
        );

        const profile = getCharacterProfile(
          guildId,
          character.character_id
        );

        const total = db
          .prepare(
            `SELECT COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ? AND character_id = ?`
          )
          .get(guildId, character.character_id).count;

        const internments = db
          .prepare(
            `SELECT COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ?
               AND character_id = ?
               AND (status = 'INTERNADO' OR room IS NOT NULL OR bed IS NOT NULL)`
          )
          .get(guildId, character.character_id).count;

        const lastAttendance = db
          .prepare(
            `SELECT * FROM hospital_attendances
             WHERE guild_id = ? AND character_id = ?
             ORDER BY id DESC
             LIMIT 1`
          )
          .get(guildId, character.character_id);

        const restrictions = db
          .prepare(
            `SELECT * FROM hospital_restrictions
             WHERE guild_id = ?
               AND character_id = ?
               AND active = 1
             ORDER BY id DESC`
          )
          .all(guildId, character.character_id);

        const restrictionsText = restrictions.length
          ? restrictions
              .map(
                (x) =>
                  `• ${x.restriction_text}${
                    x.expires_at
                      ? ` — até ${discordTimestamp(x.expires_at, 'R')}`
                      : ''
                  }`
              )
              .join('\n')
          : 'Nenhuma.';

        const forumRecord = getCharacterRecord(
          guildId,
          character.character_id
        );

        const embed = new EmbedBuilder()
          .setColor(EMBED_COLOR)
          .setTitle(`🏥 PRONTUÁRIO MÉDICO — ${character.character_name}`)
          .setDescription(
            [
              `👤 ${user}`,
              `🆔 **Personagem:** #${character.character_id}`,
              forumRecord
                ? `📂 **Tópico:** <#${forumRecord.thread_id}>`
                : null,
            ]
              .filter(Boolean)
              .join('\n')
          )
          .addFields(
            {
              name: '❤️ Estado atual',
              value: profile?.current_status || 'Saudável',
              inline: true,
            },
            {
              name: '📋 Atendimentos',
              value: String(total),
              inline: true,
            },
            {
              name: '🏥 Internações',
              value: String(internments),
              inline: true,
            },
            {
              name: '🆔 Último atendimento',
              value: lastAttendance
                ? `#ATD-${String(lastAttendance.id).padStart(4, '0')}`
                : 'Nenhum',
              inline: true,
            },
            {
              name: '🚫 Restrições atuais',
              value: cut(restrictionsText),
            },
            {
              name: '🧬 Condições permanentes',
              value:
                profile?.permanent_conditions || 'Nenhuma registrada.',
            }
          )
          .setFooter({
            text: `Personagem #${character.character_id} • Registro fictício de RP`,
          })
          .setTimestamp();

        return interaction.reply({
          embeds: [embed],
          ephemeral: true,
        });
      }

      // ==================================================
      // HISTÓRICO
      // ==================================================
      if (sub === 'historico') {
        const user = interaction.options.getUser('jogador', true);
        const requestedCharacter = interaction.options.getString('personagem');

        const resolved = resolvePatientCharacter(
          guildId,
          user.id,
          requestedCharacter
        );

        if (!resolved.ok) {
          return interaction.reply({
            content: characterErrorText(user, resolved),
            ephemeral: true,
          });
        }

        const character = resolved.character;

        const rows = db
          .prepare(
            `SELECT * FROM hospital_attendances
             WHERE guild_id = ? AND character_id = ?
             ORDER BY id DESC
             LIMIT 15`
          )
          .all(guildId, character.character_id);

        if (!rows.length) {
          return interaction.reply({
            content:
              `📚 **${character.character_name}** ainda não possui atendimentos registrados no novo sistema.`,
            ephemeral: true,
          });
        }

        const description = rows
          .map((x) => {
            const title = `#ATD-${String(x.id).padStart(4, '0')}`;
            return [
              `**${title}** • ${discordTimestamp(x.started_at, 'd')}`,
              `${severityEmoji(x.severity)} ${humanSeverity(
                x.severity
              )} • ${statusEmoji(x.status)} ${humanStatus(x.status)}`,
              `> ${cut(x.incident_description, 160)}`,
            ].join('\n');
          })
          .join('\n\n');

        const embed = new EmbedBuilder()
          .setColor(EMBED_COLOR)
          .setTitle(`📚 HISTÓRICO MÉDICO — ${character.character_name}`)
          .setDescription(description)
          .setFooter({
            text: `Personagem #${character.character_id} • Mostrando até 15 registros`,
          })
          .setTimestamp();

        return interaction.reply({
          embeds: [embed],
          ephemeral: true,
        });
      }

      // ==================================================
      // STATUS
      // ==================================================
      if (sub === 'status') {
        const user = interaction.options.getUser('jogador', true);
        const requestedCharacter = interaction.options.getString('personagem');

        if (user.id !== interaction.user.id && !isMedical(interaction.member)) {
          return interaction.reply({
            content:
              '❌ Você só pode consultar seu próprio estado médico.',
            ephemeral: true,
          });
        }

        const resolved = resolvePatientCharacter(
          guildId,
          user.id,
          requestedCharacter
        );

        if (!resolved.ok) {
          return interaction.reply({
            content: characterErrorText(user, resolved),
            ephemeral: true,
          });
        }

        const character = resolved.character;

        ensureCharacterProfile(
          guildId,
          user.id,
          character
        );

        refreshCharacterStatus(
          guildId,
          character.character_id
        );

        const profile = getCharacterProfile(
          guildId,
          character.character_id
        );

        const activeAttendance = getOpenAttendanceForCharacter(
          guildId,
          character.character_id
        );

        const restrictions = db
          .prepare(
            `SELECT * FROM hospital_restrictions
             WHERE guild_id = ?
               AND character_id = ?
               AND active = 1
             ORDER BY id DESC`
          )
          .all(guildId, character.character_id);

        const injuries = activeAttendance
          ? db
              .prepare(
                `SELECT * FROM hospital_injuries
                 WHERE guild_id = ? AND attendance_id = ?
                 ORDER BY id ASC`
              )
              .all(guildId, activeAttendance.id)
          : [];

        const embed = new EmbedBuilder()
          .setColor(EMBED_COLOR)
          .setTitle(`❤️ ESTADO MÉDICO — ${character.character_name}`)
          .setDescription(
            [
              `👤 ${user}`,
              `🆔 **Personagem:** #${character.character_id}`,
            ].join('\n')
          )
          .addFields(
            {
              name: 'Condição',
              value: profile?.current_status || 'Saudável',
              inline: true,
            },
            {
              name: 'Atendimento ativo',
              value: activeAttendance
                ? `#ATD-${String(activeAttendance.id).padStart(
                    4,
                    '0'
                  )} • ${humanStatus(activeAttendance.status)}`
                : 'Nenhum',
              inline: true,
            },
            {
              name: '🩸 Ferimentos ativos',
              value: injuries.length
                ? cut(
                    injuries
                      .map(
                        (x) =>
                          `• ${x.injury_type} — ${x.body_part} (${humanSeverity(
                            x.severity
                          )})`
                      )
                      .join('\n')
                  )
                : 'Nenhum registrado.',
            },
            {
              name: '🚫 Restrições',
              value: restrictions.length
                ? cut(
                    restrictions
                      .map(
                        (x) =>
                          `• ${x.restriction_text}${
                            x.expires_at
                              ? ` — ${discordTimestamp(x.expires_at, 'R')}`
                              : ''
                          }`
                      )
                      .join('\n')
                  )
                : 'Nenhuma.',
            }
          )
          .setFooter({
            text: `Personagem #${character.character_id} • Registro fictício de RP`,
          })
          .setTimestamp();

        return interaction.reply({
          embeds: [embed],
          ephemeral: true,
        });
      }

      // ==================================================
      // REABRIR
      // ==================================================
      if (sub === 'reabrir') {
        const id = interaction.options.getInteger('id', true);
        const reason = interaction.options.getString('motivo', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        if (attendance.status !== 'FINALIZADO') {
          return interaction.reply({
            content:
              '❌ Apenas atendimentos finalizados podem ser reabertos.',
            ephemeral: true,
          });
        }

        if (attendance.character_id) {
          const anotherOpen = getOpenAttendanceForCharacter(
            guildId,
            attendance.character_id
          );

          if (anotherOpen && Number(anotherOpen.id) !== Number(id)) {
            return interaction.reply({
              content:
                `❌ Esse personagem já possui outro atendimento aberto: **#ATD-${String(
                  anotherOpen.id
                ).padStart(4, '0')}**.`,
              ephemeral: true,
            });
          }
        }

        db.prepare(
          `UPDATE hospital_attendances
           SET status = 'EM_TRATAMENTO',
               discharged_at = NULL,
               discharged_by = NULL,
               discharge_notes = NULL
           WHERE guild_id = ? AND id = ?`
        ).run(guildId, id);

        db.prepare(
          `INSERT INTO hospital_evolutions
           (guild_id, attendance_id, text, created_at, created_by)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          guildId,
          id,
          `Atendimento reaberto. Motivo: ${reason}`,
          now(),
          staffId
        );

        if (attendance.character_id) {
          setCharacterStatus(
            guildId,
            attendance.character_id,
            'Em atendimento'
          );
        }

        logAction({
          guildId,
          action: 'ATENDIMENTO_REABERTO',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: reason,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### 🔄 ATENDIMENTO REABERTO',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            `**Motivo:** ${reason}`,
            `-# Reaberto por <@${staffId}>`,
          ].join('\n')
        );

        return interaction.reply({
          content: `🔄 Atendimento **#ATD-${String(id).padStart(
            4,
            '0'
          )}** reaberto.\n**Motivo:** ${reason}`,
          ephemeral: true,
        });
      }

      // ==================================================
      // CANCELAR
      // ==================================================
      if (sub === 'cancelar') {
        if (!isDoctorOrStaff(interaction.member)) {
          return interaction.reply({
            content:
              `❌ Apenas usuários com o cargo ${medicalRoleRequirementText(interaction.guildId)} ou Administrador podem cancelar atendimentos.`,
            ephemeral: true,
          });
        }

        const id = interaction.options.getInteger('id', true);
        const reason = interaction.options.getString('motivo', true);
        const attendance = getAttendance(guildId, id);

        if (!attendance) {
          return interaction.reply({
            content: '❌ Atendimento não encontrado.',
            ephemeral: true,
          });
        }

        if (attendance.status === 'CANCELADO') {
          return interaction.reply({
            content: '⚠️ Esse atendimento já foi cancelado.',
            ephemeral: true,
          });
        }

        const ts = now();

        db.prepare(
          `UPDATE hospital_attendances
           SET status = 'CANCELADO',
               cancelled_at = ?,
               cancelled_by = ?,
               cancel_reason = ?
           WHERE guild_id = ? AND id = ?`
        ).run(ts, staffId, reason, guildId, id);

        if (attendance.character_id) {
          const anotherOpen = db
            .prepare(
              `SELECT id FROM hospital_attendances
               WHERE guild_id = ?
                 AND character_id = ?
                 AND id != ?
                 AND status IN ('EM_TRATAMENTO', 'OBSERVACAO', 'INTERNADO')
               LIMIT 1`
            )
            .get(guildId, attendance.character_id, id);

          if (!anotherOpen) {
            cleanExpiredRestrictions(
              guildId,
              attendance.character_id
            );

            const activeRestriction = db
              .prepare(
                `SELECT id FROM hospital_restrictions
                 WHERE guild_id = ?
                   AND character_id = ?
                   AND active = 1
                 LIMIT 1`
              )
              .get(guildId, attendance.character_id);

            setCharacterStatus(
              guildId,
              attendance.character_id,
              activeRestriction ? 'Em recuperação' : 'Saudável'
            );
          }
        }

        logAction({
          guildId,
          action: 'ATENDIMENTO_CANCELADO',
          attendanceId: id,
          patientUserId: attendance.patient_user_id,
          characterId: attendance.character_id,
          staffUserId: staffId,
          details: reason,
        });

        void postForumUpdate(
          interaction.guild,
          guildId,
          attendance,
          [
            '### ❌ ATENDIMENTO CANCELADO',
            `**Atendimento:** #ATD-${String(id).padStart(4, '0')}`,
            `**Motivo:** ${reason}`,
            `-# Cancelado por <@${staffId}>`,
          ].join('\n')
        );

        return interaction.reply({
          content:
            `❌ Atendimento **#ATD-${String(id).padStart(
              4,
              '0'
            )}** cancelado.\n` + `**Motivo:** ${reason}`,
          ephemeral: true,
        });
      }

      // ==================================================
      // ESTATÍSTICAS
      // ==================================================
      if (sub === 'estatisticas') {
        const total = db
          .prepare(
            `SELECT COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ?`
          )
          .get(guildId).count;

        const open = db
          .prepare(
            `SELECT COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ?
               AND status IN ('EM_TRATAMENTO', 'OBSERVACAO', 'INTERNADO')`
          )
          .get(guildId).count;

        const finished = db
          .prepare(
            `SELECT COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ? AND status = 'FINALIZADO'`
          )
          .get(guildId).count;

        const interned = db
          .prepare(
            `SELECT COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ? AND status = 'INTERNADO'`
          )
          .get(guildId).count;

        const severityRows = db
          .prepare(
            `SELECT severity, COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ?
             GROUP BY severity`
          )
          .all(guildId);

        const counts = {
          LEVE: 0,
          MODERADO: 0,
          GRAVE: 0,
          CRITICO: 0,
          EMERGENCIA: 0,
        };

        for (const row of severityRows) {
          counts[row.severity] = row.count;
        }

        const topStaff = db
          .prepare(
            `SELECT attendant_user_id, COUNT(*) AS count
             FROM hospital_attendances
             WHERE guild_id = ?
             GROUP BY attendant_user_id
             ORDER BY count DESC
             LIMIT 5`
          )
          .all(guildId);

        const staffText = topStaff.length
          ? topStaff
              .map(
                (x, i) =>
                  `${i + 1}. <@${x.attendant_user_id}> — **${x.count}** atendimento(s)`
              )
              .join('\n')
          : 'Nenhum atendimento registrado.';

        const embed = new EmbedBuilder()
          .setColor(EMBED_COLOR)
          .setTitle('📊 ESTATÍSTICAS MÉDICAS — KUROGANE')
          .addFields(
            {
              name: '📋 Geral',
              value:
                `Atendimentos: **${total}**\n` +
                `Ativos: **${open}**\n` +
                `Finalizados: **${finished}**\n` +
                `Internados agora: **${interned}**`,
              inline: true,
            },
            {
              name: '🚨 Gravidade',
              value:
                `🟢 Leves: **${counts.LEVE}**\n` +
                `🟡 Moderados: **${counts.MODERADO}**\n` +
                `🟠 Graves: **${counts.GRAVE}**\n` +
                `🔴 Críticos: **${counts.CRITICO}**\n` +
                `⚫ Emergências: **${counts.EMERGENCIA}**`,
              inline: true,
            },
            {
              name: '👨‍⚕️ Profissionais com mais atendimentos',
              value: staffText,
            }
          )
          .setFooter({ text: 'Sistema médico Kurogane RP' })
          .setTimestamp();

        return interaction.reply({ embeds: [embed] });
      }
    } catch (error) {
      console.error('[ATENDIMENTO ERROR]', error);

      const payload = {
        content:
          '❌ Ocorreu um erro no sistema hospitalar. Veja o console do bot para mais detalhes.',
        ephemeral: true,
      };

      if (interaction.replied || interaction.deferred) {
        return interaction.followUp(payload);
      }

      return interaction.reply(payload);
    }
  },
};
