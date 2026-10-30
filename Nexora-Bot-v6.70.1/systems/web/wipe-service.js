const crypto = require('node:crypto');
const zlib = require('node:zlib');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

const CATEGORY_DEFINITIONS = {
  activity: {
    label: 'Atividade & inatividade',
    description: 'Histórico de última atividade e ausências justificadas. As regras do monitor são preservadas.',
    tables: ['nexora_member_activity','nexora_activity_absences']
  },
  commerce: {
    label: 'Loja & vendas',
    description: 'Produtos, cupons, pedidos e avaliações da loja. A configuração da loja é preservada.',
    tables: ['commerce_products','commerce_coupons','commerce_orders','commerce_reviews']
  },
  vip: {
    label: 'VIP & assinaturas',
    description: 'Planos, tickets de aquisição, assinaturas, bônus e histórico VIP. Use quando quiser zerar completamente o sistema VIP.',
    tables: ['vip_plans','vip_purchase_requests','vip_memberships','vip_history','vip_bonus_history']
  },
  community: {
    label: 'Comunidade & XP',
    description: 'XP, níveis, mensagens contabilizadas e sequência diária dos membros. A configuração de XP é preservada.',
    tables: ['community_profiles']
  },
  points: {
    label: 'Pontos & histórico',
    description: 'Pontos de aluno/delinquente, histórico, notas e progressão escolar.',
    tables: ['users', 'history', 'grades', 'school_progression_events', 'nexora_class_sessions', 'nexora_class_attendance']
  },
  missions: {
    label: 'Progresso de missões',
    description: 'Conclusões, contratos, recusas, recompensas e cooldown diário. As missões cadastradas são preservadas.',
    tables: ['mission_completion_requests', 'mission_refusals', 'mission_reward_inventory', 'player_mission_contracts', 'mission_board_daily_claims']
  },
  economy: {
    label: 'Economia',
    description: 'Saldo e histórico de transações dos jogadores.',
    tables: ['economy_accounts', 'economy_transactions']
  },
  social: {
    label: 'Redes sociais',
    description: 'Kurogram, KuroX e KuroMatch: perfis, posts, likes, comentários, seguidores e interações.',
    tables: [
      'kurogram_profiles','kurogram_posts','kurogram_likes','kurogram_dislikes','kurogram_like_boosts',
      'kurogram_profile_like_overrides','kurogram_profile_follower_overrides','kurogram_comments','kurogram_follows',
      'kurogram_tags','kurogram_notifications','kurogram_saved_posts','kurogram_verified','kurogram_stories',
      'kurox_profiles','kurox_posts','kurox_likes','kurox_dislikes','kurox_like_boosts','kurox_follows',
      'kurox_notifications','kurox_hashtags','kurox_bans',
      'kuromatch_profiles','kuromatch_likes','kuromatch_matches','kuromatch_swipes','kuromatch_blocks','kuromatch_limits'
    ]
  },
  discipline: {
    label: 'Advertências & disciplina',
    description: 'Advertências e registros disciplinares/denúncias do RP.',
    tables: ['warnings', 'pv_ban_reports', 'pv_ban_logs']
  },
  progression: {
    label: 'Progresso do personagem',
    description: 'Reputação, conquistas, títulos, perfil escolar e rastreio de atividade.',
    tables: ['reputation','reputation_history','achievement_unlocks','selected_titles','custom_titles','student_profiles','inactivity_tracking']
  },
  characters: {
    label: 'Fichas & diário',
    description: 'Diários e dados das fichas/personagens. Use apenas quando quiser realmente reiniciar personagens.',
    tables: ['character_diary_entries','character_sheet_sources','character_sheet_revisions','forum_character_posts']
  },
  organizations: {
    label: 'Organizações & mundo RP',
    description: 'Gangues, clubes, times, empresas e territórios do servidor.',
    tables: [
      'gangs','gang_tasks','gang_members','gang_activities','territories','territory_employees','territory_purchase_tickets',
      'territory_partners','territory_contracts','rp_clubs','clubs','club_members','organization_roles',
      'organization_locations','organization_activities','teams','team_members','team_invites','team_bans','team_drafts',
      'business_accounts','business_transactions'
    ]
  },
  services: {
    label: 'Polícia & saúde',
    description: 'Boletins, prisões, apreensões, procurados, multas e registros médicos/enfermaria.',
    tables: [
      'police_reports','police_arrests','police_seizures','police_wanted','police_fines',
      'hospital_patients','hospital_attendances','hospital_injuries','hospital_procedures','hospital_medications',
      'hospital_evolutions','hospital_restrictions','hospital_exams','hospital_logs','hospital_character_profiles',
      'nursing_simple_records','nursing_character_records','nursing_records','nursing_record_entries'
    ]
  },
  events: {
    label: 'Eventos RP',
    description: 'Eventos RP, participantes e recompensas registrados pelo sistema de eventos.',
    tables: ['rp_events','rp_event_participants','rp_event_rewards']
  }
};

const PROTECTED_TABLES = new Set([
  'nexora_web_sessions','nexora_purchase_requests','nexora_licenses','nexora_admin_users','nexora_admin_audit',
  'nexora_guild_team','nexora_guild_audit','nexora_guild_config','nexora_idea_votes','nexora_setup_logs',
  'nexora_managed_resources','nexora_undo_actions','guild_customization','guild_config_audit','staff_audit_log',
  'security_settings','security_whitelist','security_incidents','security_action_counters','security_domains',
  'security_raid_events','security_backups','security_lockdown_state','security_monitoring','security_metrics','security_risk',
  'mission_auto_settings','manual_missions','mission_board_manual_templates','team_settings','commerce_settings','community_settings','nexora_automations','nexora_activity_settings','nexora_class_settings','nexora_teachers',
  'approvals','subjects','appointments','suggestions','giveaways','giveaway_entries',
  'nexora_wipe_backups','nexora_wipe_history'
]);

db.exec(`
CREATE TABLE IF NOT EXISTS nexora_wipe_backups (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  categories_json TEXT NOT NULL,
  tables_json TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  payload_gzip BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  restored_at INTEGER,
  restored_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_nexora_wipe_backups_guild_created
ON nexora_wipe_backups(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nexora_wipe_history (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  backup_id TEXT,
  categories_json TEXT NOT NULL DEFAULT '[]',
  row_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_wipe_history_guild_created
ON nexora_wipe_history(guild_id, created_at DESC);
`);

function quoteIdentifier(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function tableExists(table) {
  return Boolean(db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1`).get(String(table)));
}

function tableHasGuildId(table) {
  if (!tableExists(table)) return false;
  return db.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`).all().some(column => String(column.name).toLowerCase() === 'guild_id');
}

function safeTable(table) {
  return tableExists(table) && tableHasGuildId(table) && !PROTECTED_TABLES.has(table);
}

function normalizeCategories(input) {
  const raw = Array.isArray(input) ? input.map(String) : [];
  if (raw.includes('all')) return Object.keys(CATEGORY_DEFINITIONS);
  return [...new Set(raw.filter(key => Object.prototype.hasOwnProperty.call(CATEGORY_DEFINITIONS, key)))];
}

function tablesForCategories(categories) {
  const keys = normalizeCategories(categories);
  return [...new Set(keys.flatMap(key => CATEGORY_DEFINITIONS[key].tables))].filter(safeTable);
}

function listCategories() {
  return Object.entries(CATEGORY_DEFINITIONS).map(([key, def]) => ({
    key,
    label: def.label,
    description: def.description,
    tables: def.tables.filter(safeTable)
  }));
}

function countTable(table, guildId) {
  if (!safeTable(table)) return 0;
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)} WHERE guild_id = ?`).get(String(guildId));
  return Number(row?.count || 0);
}

function preview(guildId, categories) {
  const keys = normalizeCategories(categories);
  const perCategory = keys.map(key => {
    const tables = CATEGORY_DEFINITIONS[key].tables.filter(safeTable);
    const tableCounts = tables.map(table => ({ table, count: countTable(table, guildId) }));
    return {
      key,
      label: CATEGORY_DEFINITIONS[key].label,
      count: tableCounts.reduce((sum, item) => sum + item.count, 0),
      tables: tableCounts
    };
  });
  const tables = tablesForCategories(keys);
  const tableCounts = tables.map(table => ({ table, count: countTable(table, guildId) }));
  return {
    guildId: String(guildId),
    categories: keys,
    perCategory,
    tables: tableCounts,
    totalRows: tableCounts.reduce((sum, item) => sum + item.count, 0)
  };
}

function serializeRows(rows) {
  const plain = rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key,
    Buffer.isBuffer(value) ? { __nexoraBuffer: value.toString('base64') } : value
  ])));
  return plain;
}

function deserializeRows(rows) {
  return (rows || []).map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key,
    value && typeof value === 'object' && value.__nexoraBuffer ? Buffer.from(value.__nexoraBuffer, 'base64') : value
  ])));
}

function snapshot(guildId, tables) {
  const data = {};
  let rowCount = 0;
  for (const table of tables) {
    if (!safeTable(table)) continue;
    const rows = db.prepare(`SELECT * FROM ${quoteIdentifier(table)} WHERE guild_id = ?`).all(String(guildId));
    data[table] = serializeRows(rows);
    rowCount += rows.length;
  }
  return { data, rowCount };
}

function createBackup({ guildId, actorId, categories, tables }) {
  const { data, rowCount } = snapshot(guildId, tables);
  const id = crypto.randomUUID();
  const payload = zlib.gzipSync(Buffer.from(JSON.stringify({ version: 1, guildId: String(guildId), data }), 'utf8'));
  db.prepare(`
    INSERT INTO nexora_wipe_backups
      (id, guild_id, actor_id, categories_json, tables_json, row_count, payload_gzip, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, String(guildId), String(actorId), JSON.stringify(categories), JSON.stringify(tables), rowCount, payload, Date.now());
  return { id, rowCount };
}

function deleteGuildRows(guildId, tables) {
  let deleted = 0;
  for (const table of tables) {
    if (!safeTable(table)) continue;
    const result = db.prepare(`DELETE FROM ${quoteIdentifier(table)} WHERE guild_id = ?`).run(String(guildId));
    deleted += Number(result.changes || 0);
  }
  return deleted;
}

function executeWipe({ guildId, actorId, categories }) {
  const keys = normalizeCategories(categories);
  if (!keys.length) throw new Error('Selecione pelo menos uma categoria para o wipe.');
  const tables = tablesForCategories(keys);
  if (!tables.length) throw new Error('Não há dados compatíveis para apagar nestas categorias.');

  const result = db.transaction(() => {
    const backup = createBackup({ guildId, actorId, categories: keys, tables });
    const deletedRows = deleteGuildRows(guildId, tables);
    const historyId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO nexora_wipe_history
        (id, guild_id, actor_id, action, backup_id, categories_json, row_count, created_at)
      VALUES (?, ?, ?, 'wipe', ?, ?, ?, ?)
    `).run(historyId, String(guildId), String(actorId), backup.id, JSON.stringify(keys), deletedRows, Date.now());
    return { backupId: backup.id, backedUpRows: backup.rowCount, deletedRows, categories: keys, tables };
  })();

  return result;
}

function listBackups(guildId, limit = 12) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit || 12)));
  return db.prepare(`
    SELECT id, guild_id, actor_id, categories_json, tables_json, row_count, created_at, restored_at, restored_by
    FROM nexora_wipe_backups
    WHERE guild_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(String(guildId), safeLimit).map(row => ({
    id: row.id,
    guildId: row.guild_id,
    actorId: row.actor_id,
    categories: JSON.parse(row.categories_json || '[]'),
    tables: JSON.parse(row.tables_json || '[]'),
    rowCount: Number(row.row_count || 0),
    createdAt: Number(row.created_at),
    restoredAt: row.restored_at ? Number(row.restored_at) : null,
    restoredBy: row.restored_by || null
  }));
}

function getBackup(guildId, backupId) {
  return db.prepare(`SELECT * FROM nexora_wipe_backups WHERE guild_id = ? AND id = ? LIMIT 1`).get(String(guildId), String(backupId));
}

function restoreBackup({ guildId, actorId, backupId }) {
  const row = getBackup(guildId, backupId);
  if (!row) throw new Error('Backup não encontrado para este servidor.');
  let parsed;
  try {
    parsed = JSON.parse(zlib.gunzipSync(row.payload_gzip).toString('utf8'));
  } catch {
    throw new Error('O backup está corrompido ou não pôde ser lido.');
  }
  if (String(parsed?.guildId || '') !== String(guildId)) throw new Error('Este backup pertence a outro servidor.');

  const tables = Object.keys(parsed?.data || {}).filter(safeTable);
  let restoredRows = 0;
  db.transaction(() => {
    deleteGuildRows(guildId, tables);
    for (const table of tables) {
      const rows = deserializeRows(parsed.data[table]);
      if (!rows.length) continue;
      const tableColumns = new Set(db.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`).all().map(column => column.name));
      for (const sourceRow of rows) {
        const rowEntries = Object.entries(sourceRow).filter(([key]) => tableColumns.has(key));
        if (!rowEntries.length) continue;
        const columns = rowEntries.map(([key]) => key);
        const values = rowEntries.map(([, value]) => value);
        const placeholders = columns.map(() => '?').join(', ');
        const sql = `INSERT OR REPLACE INTO ${quoteIdentifier(table)} (${columns.map(quoteIdentifier).join(', ')}) VALUES (${placeholders})`;
        db.prepare(sql).run(...values);
        restoredRows += 1;
      }
    }
    const now = Date.now();
    db.prepare(`UPDATE nexora_wipe_backups SET restored_at = ?, restored_by = ? WHERE id = ?`).run(now, String(actorId), String(backupId));
    db.prepare(`
      INSERT INTO nexora_wipe_history
        (id, guild_id, actor_id, action, backup_id, categories_json, row_count, created_at)
      VALUES (?, ?, ?, 'restore', ?, ?, ?, ?)
    `).run(crypto.randomUUID(), String(guildId), String(actorId), String(backupId), row.categories_json || '[]', restoredRows, now);
  })();

  return { backupId: String(backupId), restoredRows, tables };
}

function listHistory(guildId, limit = 30) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit || 30)));
  return db.prepare(`
    SELECT * FROM nexora_wipe_history
    WHERE guild_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(String(guildId), safeLimit).map(row => ({
    id: row.id,
    guildId: row.guild_id,
    actorId: row.actor_id,
    action: row.action,
    backupId: row.backup_id || null,
    categories: JSON.parse(row.categories_json || '[]'),
    rowCount: Number(row.row_count || 0),
    createdAt: Number(row.created_at)
  }));
}

module.exports = {
  listCategories,
  preview,
  executeWipe,
  listBackups,
  restoreBackup,
  listHistory
};
