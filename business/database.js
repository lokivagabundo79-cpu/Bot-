require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");
require("../economy/database"); // garante as tabelas da economia

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, "pontos.db");
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

const MAX_VALUE = 9_000_000_000_000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

db.exec(`
  CREATE TABLE IF NOT EXISTS business_accounts (
    guild_id TEXT NOT NULL,
    territory_id INTEGER NOT NULL,
    balance INTEGER NOT NULL DEFAULT 0,
    last_income_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, territory_id)
  );

  CREATE TABLE IF NOT EXISTS business_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    territory_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    user_id TEXT,
    counterparty_user_id TEXT,
    reason TEXT NOT NULL DEFAULT '',
    actor_id TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_business_transactions
  ON business_transactions (guild_id, territory_id, id DESC);
`);

function amountOf(value, allowZero = false) {
  const amount = Math.floor(Number(value) || 0);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_VALUE || (!allowZero && amount === 0)) {
    throw new Error("Valor financeiro inválido.");
  }
  return amount;
}

function ensureBusinessAccount(guildId, territoryId) {
  const now = Date.now();
  db.prepare(`
    INSERT OR IGNORE INTO business_accounts
      (guild_id, territory_id, balance, created_at, updated_at)
    VALUES (?, ?, 0, ?, ?)
  `).run(String(guildId), Number(territoryId), now, now);
  return getAccount(guildId, territoryId);
}

function getAccount(guildId, territoryId) {
  return db.prepare(`
    SELECT * FROM business_accounts
    WHERE guild_id = ? AND territory_id = ?
    LIMIT 1
  `).get(String(guildId), Number(territoryId)) || null;
}

function ensureWallet(guildId, userId) {
  const now = Date.now();
  db.prepare(`
    INSERT OR IGNORE INTO economy_accounts
      (guild_id, user_id, balance, created_at, updated_at)
    VALUES (?, ?, 0, ?, ?)
  `).run(String(guildId), String(userId), now, now);
}

function walletBalance(guildId, userId) {
  ensureWallet(guildId, userId);
  return Number(db.prepare(`
    SELECT balance FROM economy_accounts WHERE guild_id = ? AND user_id = ?
  `).get(String(guildId), String(userId))?.balance || 0);
}

function insertBusinessTx({ guildId, territoryId, type, amount, userId = null, counterpartyUserId = null, reason = "", actorId = null }) {
  const result = db.prepare(`
    INSERT INTO business_transactions
      (guild_id, territory_id, type, amount, user_id, counterparty_user_id, reason, actor_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(guildId), Number(territoryId), String(type).slice(0, 40), amountOf(amount),
    userId ? String(userId) : null,
    counterpartyUserId ? String(counterpartyUserId) : null,
    String(reason || "").trim().slice(0, 500),
    actorId ? String(actorId) : null,
    Date.now()
  );
  return Number(result.lastInsertRowid);
}

function insertEconomyTx({ guildId, fromUserId = null, toUserId = null, type, amount, reason, actorId, metadata = null }) {
  const result = db.prepare(`
    INSERT INTO economy_transactions
      (guild_id, from_user_id, to_user_id, type, amount, reason, actor_id, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(guildId), fromUserId ? String(fromUserId) : null, toUserId ? String(toUserId) : null,
    String(type), amountOf(amount), String(reason || "").slice(0, 500), actorId ? String(actorId) : null,
    metadata ? JSON.stringify(metadata).slice(0, 4000) : null, Date.now()
  );
  return Number(result.lastInsertRowid);
}

const depositTx = db.transaction(({ guildId, territoryId, userId, amount, actorId, reason }) => {
  const value = amountOf(amount);
  ensureBusinessAccount(guildId, territoryId);
  ensureWallet(guildId, userId);
  const userBefore = walletBalance(guildId, userId);
  if (userBefore < value) return { ok: false, reason: "insufficient_funds", balance: userBefore };
  const account = getAccount(guildId, territoryId);
  const businessBefore = Number(account.balance || 0);
  const now = Date.now();

  db.prepare(`UPDATE economy_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?`)
    .run(userBefore - value, now, String(guildId), String(userId));
  db.prepare(`UPDATE business_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND territory_id = ?`)
    .run(businessBefore + value, now, String(guildId), Number(territoryId));

  insertEconomyTx({
    guildId, fromUserId: userId, type: "business_deposit", amount: value,
    reason, actorId, metadata: { territoryId: Number(territoryId) }
  });
  const txId = insertBusinessTx({ guildId, territoryId, type: "deposit", amount: value, userId, reason, actorId });
  return { ok: true, transactionId: txId, businessBefore, businessAfter: businessBefore + value, walletAfter: userBefore - value };
});

function deposit(guildId, territoryId, userId, amount, { actorId = null, reason = "Aporte no caixa" } = {}) {
  return depositTx({ guildId, territoryId, userId, amount, actorId: actorId || userId, reason });
}

const withdrawTx = db.transaction(({ guildId, territoryId, userId, amount, actorId, reason, type = "withdrawal" }) => {
  const value = amountOf(amount);
  ensureBusinessAccount(guildId, territoryId);
  ensureWallet(guildId, userId);
  const account = getAccount(guildId, territoryId);
  const businessBefore = Number(account.balance || 0);
  if (businessBefore < value) return { ok: false, reason: "insufficient_business_funds", balance: businessBefore };
  const userBefore = walletBalance(guildId, userId);
  const userAfter = userBefore + value;
  if (!Number.isSafeInteger(userAfter) || userAfter > MAX_VALUE) return { ok: false, reason: "wallet_limit" };
  const now = Date.now();

  db.prepare(`UPDATE business_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND territory_id = ?`)
    .run(businessBefore - value, now, String(guildId), Number(territoryId));
  db.prepare(`UPDATE economy_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?`)
    .run(userAfter, now, String(guildId), String(userId));

  insertEconomyTx({
    guildId, toUserId: userId, type: type === "payment" ? "business_payment" : "business_withdrawal", amount: value,
    reason, actorId, metadata: { territoryId: Number(territoryId) }
  });
  const txId = insertBusinessTx({
    guildId, territoryId, type, amount: value,
    userId: type === "payment" ? null : userId,
    counterpartyUserId: type === "payment" ? userId : null,
    reason, actorId
  });
  return { ok: true, transactionId: txId, businessBefore, businessAfter: businessBefore - value, walletAfter: userAfter };
});

function withdraw(guildId, territoryId, userId, amount, options = {}) {
  return withdrawTx({ guildId, territoryId, userId, amount, actorId: options.actorId || userId, reason: options.reason || "Retirada do caixa", type: "withdrawal" });
}

function payUser(guildId, territoryId, userId, amount, options = {}) {
  return withdrawTx({ guildId, territoryId, userId, amount, actorId: options.actorId, reason: options.reason || "Pagamento da empresa", type: "payment" });
}

const collectIncomeTx = db.transaction(({ guildId, territoryId, amount, actorId }) => {
  const value = amountOf(amount, true);
  if (!value) return { ok: false, reason: "no_income" };
  const account = ensureBusinessAccount(guildId, territoryId);
  const last = Number(account.last_income_at || 0);
  const now = Date.now();
  if (last && now - last < WEEK_MS) {
    return { ok: false, reason: "cooldown", nextAt: last + WEEK_MS, balance: Number(account.balance || 0) };
  }

  const before = Number(account.balance || 0);
  db.prepare(`
    UPDATE business_accounts
    SET balance = ?, last_income_at = ?, updated_at = ?
    WHERE guild_id = ? AND territory_id = ?
  `).run(before + value, now, now, String(guildId), Number(territoryId));

  const txId = insertBusinessTx({
    guildId, territoryId, type: "weekly_income", amount: value,
    reason: "Renda semanal do estabelecimento", actorId
  });
  return { ok: true, transactionId: txId, before, after: before + value, nextAt: now + WEEK_MS };
});

function collectWeeklyIncome(guildId, territoryId, amount, actorId) {
  return collectIncomeTx({ guildId, territoryId, amount, actorId });
}

const distributeTx = db.transaction(({ guildId, territoryId, ownerId, partners, amount, actorId }) => {
  const value = amountOf(amount);
  const account = ensureBusinessAccount(guildId, territoryId);
  const balance = Number(account.balance || 0);
  if (balance < value) return { ok: false, reason: "insufficient_business_funds", balance };
  if (!ownerId) return { ok: false, reason: "no_owner" };

  const safePartners = (partners || [])
    .map(p => ({ userId: String(p.user_id), share: Math.max(0, Math.min(100, Number(p.share_percent) || 0)) }))
    .filter(p => p.userId && p.share > 0);
  const totalShare = safePartners.reduce((sum, p) => sum + p.share, 0);
  if (totalShare > 100.0001) return { ok: false, reason: "invalid_shares", totalShare };

  const payouts = [];
  let distributedPartners = 0;
  for (const partner of safePartners) {
    const partnerAmount = Math.floor(value * partner.share / 100);
    if (partnerAmount <= 0) continue;
    distributedPartners += partnerAmount;
    payouts.push({ userId: partner.userId, amount: partnerAmount, role: "partner" });
  }
  const ownerAmount = value - distributedPartners;
  if (ownerAmount > 0) payouts.push({ userId: String(ownerId), amount: ownerAmount, role: "owner" });

  const now = Date.now();
  db.prepare(`UPDATE business_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND territory_id = ?`)
    .run(balance - value, now, String(guildId), Number(territoryId));

  for (const payout of payouts) {
    ensureWallet(guildId, payout.userId);
    const before = walletBalance(guildId, payout.userId);
    const after = before + payout.amount;
    if (!Number.isSafeInteger(after) || after > MAX_VALUE) throw new Error("Limite de carteira excedido na distribuição.");
    db.prepare(`UPDATE economy_accounts SET balance = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?`)
      .run(after, now, String(guildId), payout.userId);
    insertEconomyTx({
      guildId, toUserId: payout.userId, type: "business_profit", amount: payout.amount,
      reason: payout.role === "owner" ? "Lucro do proprietário" : "Distribuição de lucros ao sócio",
      actorId, metadata: { territoryId: Number(territoryId), role: payout.role }
    });
  }

  const txId = insertBusinessTx({
    guildId, territoryId, type: "profit_distribution", amount: value,
    reason: `Distribuição para ${payouts.length} participante(s)`, actorId
  });

  return { ok: true, transactionId: txId, before: balance, after: balance - value, payouts, totalShare };
});

function distributeProfits(guildId, territoryId, { ownerId, partners, amount, actorId }) {
  return distributeTx({ guildId, territoryId, ownerId, partners, amount, actorId });
}

function listTransactions(guildId, territoryId, limit = 20) {
  return db.prepare(`
    SELECT * FROM business_transactions
    WHERE guild_id = ? AND territory_id = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(String(guildId), Number(territoryId), Math.max(1, Math.min(100, Number(limit) || 20)));
}

function getGuildStats(guildId) {
  const account = db.prepare(`
    SELECT COUNT(*) AS accounts, COALESCE(SUM(balance), 0) AS balance
    FROM business_accounts WHERE guild_id = ?
  `).get(String(guildId));
  const tx = db.prepare(`SELECT COUNT(*) AS total FROM business_transactions WHERE guild_id = ?`).get(String(guildId));
  return {
    accounts: Number(account?.accounts || 0),
    balance: Number(account?.balance || 0),
    transactions: Number(tx?.total || 0)
  };
}

module.exports = {
  WEEK_MS,
  ensureBusinessAccount,
  getAccount,
  deposit,
  withdraw,
  payUser,
  collectWeeklyIncome,
  distributeProfits,
  listTransactions,
  getGuildStats
};
