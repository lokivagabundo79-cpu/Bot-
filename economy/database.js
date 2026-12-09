require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, "pontos.db");

const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

const MAX_BALANCE = 9_000_000_000_000;

db.exec(`
  CREATE TABLE IF NOT EXISTS economy_accounts (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    balance INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS economy_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    from_user_id TEXT,
    to_user_id TEXT,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    actor_id TEXT,
    metadata_json TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_economy_transactions_guild
  ON economy_transactions (guild_id, id DESC);

  CREATE INDEX IF NOT EXISTS idx_economy_transactions_from
  ON economy_transactions (guild_id, from_user_id, id DESC);

  CREATE INDEX IF NOT EXISTS idx_economy_transactions_to
  ON economy_transactions (guild_id, to_user_id, id DESC);
`);

function cleanAmount(value) {
  const amount = Math.floor(Number(value) || 0);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_BALANCE) {
    throw new Error("Valor monetário inválido.");
  }
  return amount;
}

function ensureAccount(guildId, userId, initialBalance = 0) {
  const gid = String(guildId);
  const uid = String(userId);
  const initial = cleanAmount(initialBalance);
  const now = Date.now();

  db.prepare(`
    INSERT OR IGNORE INTO economy_accounts
      (guild_id, user_id, balance, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(gid, uid, initial, now, now);

  return getAccount(gid, uid);
}

function getAccount(guildId, userId) {
  return db.prepare(`
    SELECT *
    FROM economy_accounts
    WHERE guild_id = ? AND user_id = ?
    LIMIT 1
  `).get(String(guildId), String(userId)) || null;
}

function getBalance(guildId, userId) {
  return Number(ensureAccount(guildId, userId)?.balance || 0);
}

function insertTransaction({ guildId, fromUserId = null, toUserId = null, type, amount, reason = "", actorId = null, metadata = null }) {
  const result = db.prepare(`
    INSERT INTO economy_transactions
      (guild_id, from_user_id, to_user_id, type, amount, reason, actor_id, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(guildId),
    fromUserId ? String(fromUserId) : null,
    toUserId ? String(toUserId) : null,
    String(type || "adjustment").slice(0, 40),
    cleanAmount(amount),
    String(reason || "").trim().slice(0, 500),
    actorId ? String(actorId) : null,
    metadata ? JSON.stringify(metadata).slice(0, 4000) : null,
    Date.now()
  );

  return Number(result.lastInsertRowid);
}

const adjustTx = db.transaction(({ guildId, userId, delta, reason, actorId, type = "adjustment", metadata = null }) => {
  const gid = String(guildId);
  const uid = String(userId);
  ensureAccount(gid, uid);
  const before = getBalance(gid, uid);
  const numericDelta = Math.trunc(Number(delta) || 0);
  const after = before + numericDelta;

  if (!Number.isSafeInteger(after) || after < 0 || after > MAX_BALANCE) {
    return { ok: false, reason: after < 0 ? "insufficient_funds" : "invalid_balance", before };
  }

  db.prepare(`
    UPDATE economy_accounts
    SET balance = ?, updated_at = ?
    WHERE guild_id = ? AND user_id = ?
  `).run(after, Date.now(), gid, uid);

  const txId = insertTransaction({
    guildId: gid,
    fromUserId: numericDelta < 0 ? uid : null,
    toUserId: numericDelta > 0 ? uid : null,
    type,
    amount: Math.abs(numericDelta),
    reason,
    actorId,
    metadata: { ...(metadata || {}), before, after }
  });

  return { ok: true, before, after, delta: numericDelta, transactionId: txId };
});

function adjustBalance(guildId, userId, delta, { reason = "Ajuste administrativo", actorId = null, type = "adjustment", metadata = null } = {}) {
  return adjustTx({ guildId, userId, delta, reason, actorId, type, metadata });
}

const setBalanceTx = db.transaction((guildId, userId, balance, reason, actorId) => {
  const gid = String(guildId);
  const uid = String(userId);
  const finalBalance = cleanAmount(balance);
  ensureAccount(gid, uid);
  const before = getBalance(gid, uid);

  db.prepare(`
    UPDATE economy_accounts
    SET balance = ?, updated_at = ?
    WHERE guild_id = ? AND user_id = ?
  `).run(finalBalance, Date.now(), gid, uid);

  const txId = insertTransaction({
    guildId: gid,
    fromUserId: finalBalance < before ? uid : null,
    toUserId: finalBalance > before ? uid : null,
    type: "set_balance",
    amount: Math.abs(finalBalance - before),
    reason: reason || "Saldo definido pela Staff",
    actorId,
    metadata: { before, after: finalBalance }
  });

  return { ok: true, before, after: finalBalance, transactionId: txId };
});

function setBalance(guildId, userId, balance, { reason = "Saldo definido pela Staff", actorId = null } = {}) {
  return setBalanceTx(guildId, userId, balance, reason, actorId);
}

const transferTx = db.transaction(({ guildId, fromUserId, toUserId, amount, reason = "Transferência", actorId = null, type = "transfer", metadata = null }) => {
  const gid = String(guildId);
  const from = String(fromUserId);
  const to = String(toUserId);
  const value = cleanAmount(amount);

  if (!value) return { ok: false, reason: "invalid_amount" };
  if (from === to) return { ok: false, reason: "same_account" };

  ensureAccount(gid, from);
  ensureAccount(gid, to);

  const fromBefore = getBalance(gid, from);
  const toBefore = getBalance(gid, to);

  if (fromBefore < value) {
    return { ok: false, reason: "insufficient_funds", balance: fromBefore };
  }

  const fromAfter = fromBefore - value;
  const toAfter = toBefore + value;

  if (!Number.isSafeInteger(toAfter) || toAfter > MAX_BALANCE) {
    return { ok: false, reason: "recipient_limit" };
  }

  const now = Date.now();
  db.prepare(`UPDATE economy_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?`)
    .run(fromAfter, now, gid, from);
  db.prepare(`UPDATE economy_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?`)
    .run(toAfter, now, gid, to);

  const txId = insertTransaction({
    guildId: gid,
    fromUserId: from,
    toUserId: to,
    type,
    amount: value,
    reason,
    actorId: actorId || from,
    metadata: { ...(metadata || {}), fromBefore, fromAfter, toBefore, toAfter }
  });

  return { ok: true, amount: value, fromBefore, fromAfter, toBefore, toAfter, transactionId: txId };
});

function transfer(guildId, fromUserId, toUserId, amount, options = {}) {
  return transferTx({ guildId, fromUserId, toUserId, amount, ...options });
}

function listTransactions(guildId, userId = null, limit = 15) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 15));
  if (!userId) {
    return db.prepare(`
      SELECT * FROM economy_transactions
      WHERE guild_id = ?
      ORDER BY id DESC
      LIMIT ?
    `).all(String(guildId), safeLimit);
  }

  return db.prepare(`
    SELECT * FROM economy_transactions
    WHERE guild_id = ? AND (from_user_id = ? OR to_user_id = ?)
    ORDER BY id DESC
    LIMIT ?
  `).all(String(guildId), String(userId), String(userId), safeLimit);
}

function leaderboard(guildId, limit = 10) {
  return db.prepare(`
    SELECT user_id, balance
    FROM economy_accounts
    WHERE guild_id = ?
    ORDER BY balance DESC, updated_at ASC
    LIMIT ?
  `).all(String(guildId), Math.max(1, Math.min(25, Number(limit) || 10)));
}

function getGuildStats(guildId) {
  const account = db.prepare(`
    SELECT COUNT(*) AS accounts, COALESCE(SUM(balance), 0) AS circulating
    FROM economy_accounts WHERE guild_id = ?
  `).get(String(guildId));
  const transactions = db.prepare(`
    SELECT COUNT(*) AS total FROM economy_transactions WHERE guild_id = ?
  `).get(String(guildId));

  return {
    accounts: Number(account?.accounts || 0),
    circulating: Number(account?.circulating || 0),
    transactions: Number(transactions?.total || 0)
  };
}

module.exports = {
  MAX_BALANCE,
  ensureAccount,
  getAccount,
  getBalance,
  adjustBalance,
  setBalance,
  transfer,
  listTransactions,
  leaderboard,
  getGuildStats,
  insertTransaction
};
