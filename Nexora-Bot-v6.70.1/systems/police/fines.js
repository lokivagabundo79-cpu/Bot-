require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");
require("../economy/database");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, "pontos.db");
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
  CREATE TABLE IF NOT EXISTS police_fines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    officer_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    paid_at INTEGER,
    cancelled_at INTEGER,
    cancelled_by TEXT,
    cancel_reason TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_police_fines_user
  ON police_fines (guild_id, user_id, status, id DESC);
`);

function getFine(guildId, fineId) {
  return db.prepare(`SELECT * FROM police_fines WHERE guild_id = ? AND id = ? LIMIT 1`).get(String(guildId), Number(fineId)) || null;
}

function issueFine(guildId, userId, officerId, amount, reason) {
  const value = Math.floor(Number(amount) || 0);
  if (!Number.isSafeInteger(value) || value <= 0 || value > 1_000_000_000) throw new Error("Valor de multa inválido.");
  const cleanReason = String(reason || "").trim().slice(0, 500);
  if (!cleanReason) throw new Error("Motivo obrigatório.");
  const result = db.prepare(`
    INSERT INTO police_fines (guild_id, user_id, officer_id, amount, reason, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).run(String(guildId), String(userId), String(officerId), value, cleanReason, Date.now());
  return getFine(guildId, result.lastInsertRowid);
}

function listFines(guildId, userId = null, limit = 20) {
  const safe = Math.max(1, Math.min(100, Number(limit) || 20));
  return userId
    ? db.prepare(`SELECT * FROM police_fines WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?`).all(String(guildId), String(userId), safe)
    : db.prepare(`SELECT * FROM police_fines WHERE guild_id = ? ORDER BY id DESC LIMIT ?`).all(String(guildId), safe);
}

const payTx = db.transaction((guildId, fineId, userId) => {
  const fine = getFine(guildId, fineId);
  if (!fine) return { ok: false, reason: "not_found" };
  if (String(fine.user_id) !== String(userId)) return { ok: false, reason: "not_owner" };
  if (fine.status !== "pending") return { ok: false, reason: "not_pending", fine };

  const now = Date.now();
  db.prepare(`
    INSERT OR IGNORE INTO economy_accounts (guild_id, user_id, balance, created_at, updated_at)
    VALUES (?, ?, 0, ?, ?)
  `).run(String(guildId), String(userId), now, now);
  const before = Number(db.prepare(`SELECT balance FROM economy_accounts WHERE guild_id = ? AND user_id = ?`).get(String(guildId), String(userId))?.balance || 0);
  if (before < Number(fine.amount)) return { ok: false, reason: "insufficient_funds", balance: before, fine };
  const after = before - Number(fine.amount);

  db.prepare(`UPDATE economy_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?`)
    .run(after, now, String(guildId), String(userId));
  db.prepare(`UPDATE police_fines SET status = 'paid', paid_at = ? WHERE guild_id = ? AND id = ? AND status = 'pending'`)
    .run(now, String(guildId), Number(fineId));
  db.prepare(`
    INSERT INTO economy_transactions
      (guild_id, from_user_id, to_user_id, type, amount, reason, actor_id, metadata_json, created_at)
    VALUES (?, ?, NULL, 'police_fine', ?, ?, ?, ?, ?)
  `).run(
    String(guildId), String(userId), Number(fine.amount), `Pagamento de multa policial #${fine.id}: ${fine.reason}`.slice(0, 500),
    String(userId), JSON.stringify({ fineId: fine.id, officerId: fine.officer_id }), now
  );

  return { ok: true, fine: getFine(guildId, fineId), before, after };
});

function payFine(guildId, fineId, userId) {
  return payTx(String(guildId), Number(fineId), String(userId));
}

function cancelFine(guildId, fineId, cancelledBy, reason = "Cancelada pela autoridade") {
  const now = Date.now();
  const result = db.prepare(`
    UPDATE police_fines
    SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?, cancel_reason = ?
    WHERE guild_id = ? AND id = ? AND status = 'pending'
  `).run(now, String(cancelledBy), String(reason || "").slice(0, 500), String(guildId), Number(fineId));
  return result.changes ? getFine(guildId, fineId) : null;
}

function getStats(guildId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid,
      COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS collected
    FROM police_fines WHERE guild_id = ?
  `).get(String(guildId));
  return {
    total: Number(row?.total || 0),
    pending: Number(row?.pending || 0),
    paid: Number(row?.paid || 0),
    collected: Number(row?.collected || 0)
  };
}

module.exports = { getFine, issueFine, listFines, payFine, cancelFine, getStats };
