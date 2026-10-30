require("dotenv").config({ quiet: true });
const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, "pontos.db");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function exists(table) {
  return Boolean(db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1`).get(table));
}
function columns(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name);
}
function addColumn(table, column, definition) {
  if (!exists(table) || columns(table).includes(column)) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  return true;
}

const transaction = db.transaction(() => {
  const childTables = [
    "hospital_injuries",
    "hospital_procedures",
    "hospital_medications",
    "hospital_evolutions",
    "hospital_exams"
  ];

  for (const table of childTables) {
    if (!exists(table)) continue;
    addColumn(table, "guild_id", "TEXT");
    if (exists("hospital_attendances")) {
      db.exec(`
        UPDATE ${table}
        SET guild_id = (
          SELECT guild_id FROM hospital_attendances
          WHERE hospital_attendances.id = ${table}.attendance_id
        )
        WHERE guild_id IS NULL OR guild_id = ''
      `);
    }
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_guild_attendance ON ${table}(guild_id, attendance_id)`);
  }

  if (exists("giveaway_entries")) {
    addColumn("giveaway_entries", "guild_id", "TEXT");
    if (exists("giveaways")) {
      db.exec(`
        UPDATE giveaway_entries
        SET guild_id = (
          SELECT guild_id FROM giveaways
          WHERE giveaways.id = giveaway_entries.giveaway_id
        )
        WHERE guild_id IS NULL OR guild_id = ''
      `);
    }
    db.exec(`CREATE INDEX IF NOT EXISTS idx_giveaway_entries_guild ON giveaway_entries(guild_id, giveaway_id, user_id)`);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS guild_config_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      action_name TEXT NOT NULL,
      before_json TEXT NOT NULL DEFAULT '{}',
      after_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_guild_config_audit ON guild_config_audit(guild_id, id DESC);
  `);
});

transaction();
console.log(`✅ Migration V5 concluída com segurança em: ${dbPath}`);
db.close();
