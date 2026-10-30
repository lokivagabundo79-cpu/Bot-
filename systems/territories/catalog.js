require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, "pontos.db");

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

function tableColumns(tableName) {
  return db.prepare(`PRAGMA table_info(${tableName})`).all().map(row => row.name);
}

function ensureColumn(tableName, columnName, definition) {
  if (!tableColumns(tableName).includes(columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

// Migração automática. Não apaga nenhum território antigo.
ensureColumn("territories", "price", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("territories", "points_price", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("territories", "owner_user_id", "TEXT");
ensureColumn("territories", "weekly_income", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("territories", "demand", "TEXT NOT NULL DEFAULT ''");
ensureColumn("territories", "task", "TEXT NOT NULL DEFAULT ''");

// Funcionários pertencem ao território, e não a uma gangue.
db.exec(`
  CREATE TABLE IF NOT EXISTS territory_employees (
    guild_id TEXT NOT NULL,
    territory_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    added_by TEXT,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, territory_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_territory_employees
  ON territory_employees (guild_id, territory_id);

  CREATE TABLE IF NOT EXISTS territory_purchase_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    territory_id INTEGER NOT NULL,
    buyer_id TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    quoted_price INTEGER NOT NULL DEFAULT 0,
    channel_id TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    resolved_by TEXT,
    created_at INTEGER NOT NULL,
    closed_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_territory_purchase_open
  ON territory_purchase_tickets (guild_id, territory_id, buyer_id, status);

  CREATE TABLE IF NOT EXISTS territory_partners (
    guild_id TEXT NOT NULL,
    territory_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    share_percent REAL NOT NULL DEFAULT 0,
    invested_amount INTEGER NOT NULL DEFAULT 0,
    role TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    added_by TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, territory_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_territory_partners
  ON territory_partners (guild_id, territory_id);

  CREATE TABLE IF NOT EXISTS territory_contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    territory_id INTEGER NOT NULL,
    counterparty_user_id TEXT,
    title TEXT NOT NULL,
    contract_type TEXT NOT NULL DEFAULT 'Outro',
    amount INTEGER NOT NULL DEFAULT 0,
    payment_terms TEXT NOT NULL DEFAULT '',
    terms TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_by TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    closed_at INTEGER,
    closed_by TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_territory_contracts
  ON territory_contracts (guild_id, territory_id, status, created_at);
`);

ensureColumn("territory_purchase_tickets", "quoted_price", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("territory_purchase_tickets", "resolved_by", "TEXT");

function hydrate(row) {
  if (!row) return null;
  return {
    ...row,
    price: Math.max(0, Number(row.price) || 0),
    points_price: Math.max(0, Number(row.points_price) || 0),
    weekly_income: Math.max(0, Number(row.weekly_income) || 0),
    demand: String(row.demand || ""),
    task: String(row.task || "")
  };
}

const TERRITORY_SELECT = `
  SELECT
    t.*,
    g.name AS gang_name,
    g.tag AS gang_tag,
    g.leader_id AS gang_leader_id,
    g.color AS gang_color
  FROM territories t
  LEFT JOIN gangs g
    ON g.id = t.gang_id
    AND g.guild_id = t.guild_id
`;

function getTerritoryById(guildId, territoryId) {
  return hydrate(db.prepare(`${TERRITORY_SELECT}
    WHERE t.guild_id = ? AND t.id = ?
    LIMIT 1
  `).get(String(guildId), Number(territoryId)));
}

function getTerritoryByName(guildId, name) {
  return hydrate(db.prepare(`${TERRITORY_SELECT}
    WHERE t.guild_id = ? AND LOWER(t.name) = LOWER(?)
    LIMIT 1
  `).get(String(guildId), String(name)));
}

function listTerritories(guildId) {
  return db.prepare(`${TERRITORY_SELECT}
    WHERE t.guild_id = ?
    ORDER BY t.name COLLATE NOCASE ASC
  `).all(String(guildId)).map(hydrate);
}

function setPrice(guildId, territoryId, price) {
  const finalPrice = Math.max(0, Math.floor(Number(price) || 0));
  const result = db.prepare(`
    UPDATE territories SET price = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(finalPrice, Date.now(), String(guildId), Number(territoryId));
  return result.changes ? getTerritoryById(guildId, territoryId) : null;
}

function setPointsPrice(guildId, territoryId, pointsPrice) {
  const finalPrice = Math.max(0, Math.floor(Number(pointsPrice) || 0));
  const result = db.prepare(`
    UPDATE territories SET points_price = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(finalPrice, Date.now(), String(guildId), Number(territoryId));
  return result.changes ? getTerritoryById(guildId, territoryId) : null;
}


function setGang(guildId, territoryId, gangId) {
  const gang = gangId == null ? null : Number(gangId);

  if (gang !== null) {
    const exists = db.prepare(`
      SELECT 1
      FROM gangs
      WHERE guild_id = ?
        AND id = ?
      LIMIT 1
    `).get(String(guildId), gang);

    if (!exists) return null;
  }

  const result = db.prepare(`
    UPDATE territories
    SET gang_id = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    gang,
    Date.now(),
    String(guildId),
    Number(territoryId)
  );

  return result.changes ? getTerritoryById(guildId, territoryId) : null;
}

function setOwner(guildId, territoryId, ownerUserId) {
  const owner = ownerUserId ? String(ownerUserId) : null;
  const result = db.prepare(`
    UPDATE territories
    SET owner_user_id = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(owner, Date.now(), String(guildId), Number(territoryId));
  return result.changes ? getTerritoryById(guildId, territoryId) : null;
}

function updateManagementInfo(guildId, territoryId, data = {}) {
  const current = getTerritoryById(guildId, territoryId);
  if (!current) return null;

  const name = data.name == null ? current.name : String(data.name).trim().slice(0, 50);
  const description = data.description == null ? current.description : String(data.description).trim().slice(0, 1000);
  const weeklyIncome = data.weeklyIncome == null
    ? current.weekly_income
    : Math.max(0, Math.floor(Number(data.weeklyIncome) || 0));
  const demand = data.demand == null ? current.demand : String(data.demand).trim().slice(0, 100);
  const task = data.task == null ? current.task : String(data.task).trim().slice(0, 500);

  db.prepare(`
    UPDATE territories
    SET name = ?, description = ?, weekly_income = ?, demand = ?, task = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(name || current.name, description, weeklyIncome, demand, task, Date.now(), String(guildId), Number(territoryId));

  return getTerritoryById(guildId, territoryId);
}

function listEmployees(guildId, territoryId) {
  return db.prepare(`
    SELECT user_id, added_by, created_at
    FROM territory_employees
    WHERE guild_id = ? AND territory_id = ?
    ORDER BY created_at ASC
  `).all(String(guildId), Number(territoryId));
}

function isEmployee(guildId, territoryId, userId) {
  return Boolean(db.prepare(`
    SELECT 1 FROM territory_employees
    WHERE guild_id = ? AND territory_id = ? AND user_id = ?
    LIMIT 1
  `).get(String(guildId), Number(territoryId), String(userId)));
}

const replaceEmployeesTx = db.transaction((guildId, territoryId, userIds, addedBy) => {
  db.prepare(`DELETE FROM territory_employees WHERE guild_id = ? AND territory_id = ?`)
    .run(String(guildId), Number(territoryId));

  const insert = db.prepare(`
    INSERT OR IGNORE INTO territory_employees
      (guild_id, territory_id, user_id, added_by, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const unique = [...new Set((userIds || []).map(String))].slice(0, 25);
  for (const userId of unique) {
    insert.run(String(guildId), Number(territoryId), userId, addedBy ? String(addedBy) : null, Date.now());
  }
});

function setEmployees(guildId, territoryId, userIds, addedBy) {
  replaceEmployeesTx(guildId, territoryId, userIds, addedBy);
  return listEmployees(guildId, territoryId);
}

function clearEmployees(guildId, territoryId) {
  db.prepare(`DELETE FROM territory_employees WHERE guild_id = ? AND territory_id = ?`)
    .run(String(guildId), Number(territoryId));
  return [];
}


function listPartners(guildId, territoryId) {
  return db.prepare(`
    SELECT *
    FROM territory_partners
    WHERE guild_id = ? AND territory_id = ?
    ORDER BY share_percent DESC, created_at ASC
  `).all(String(guildId), Number(territoryId)).map(row => ({
    ...row,
    share_percent: Math.max(0, Number(row.share_percent) || 0),
    invested_amount: Math.max(0, Number(row.invested_amount) || 0)
  }));
}

function getPartner(guildId, territoryId, userId) {
  const row = db.prepare(`
    SELECT *
    FROM territory_partners
    WHERE guild_id = ? AND territory_id = ? AND user_id = ?
    LIMIT 1
  `).get(String(guildId), Number(territoryId), String(userId));
  if (!row) return null;
  return {
    ...row,
    share_percent: Math.max(0, Number(row.share_percent) || 0),
    invested_amount: Math.max(0, Number(row.invested_amount) || 0)
  };
}

function isPartner(guildId, territoryId, userId) {
  return Boolean(getPartner(guildId, territoryId, userId));
}

function getPartnerSummary(guildId, territoryId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS total_partners,
           COALESCE(SUM(share_percent), 0) AS total_share,
           COALESCE(SUM(invested_amount), 0) AS total_invested
    FROM territory_partners
    WHERE guild_id = ? AND territory_id = ?
  `).get(String(guildId), Number(territoryId));
  return {
    totalPartners: Math.max(0, Number(row?.total_partners) || 0),
    totalShare: Math.max(0, Number(row?.total_share) || 0),
    totalInvested: Math.max(0, Number(row?.total_invested) || 0)
  };
}

function upsertPartner(guildId, territoryId, data = {}) {
  const userId = String(data.userId || '');
  if (!userId) return null;

  const share = Math.min(100, Math.max(0, Number(data.sharePercent) || 0));
  const invested = Math.max(0, Math.floor(Number(data.investedAmount) || 0));
  const role = String(data.role || '').trim().slice(0, 80);
  const note = String(data.note || '').trim().slice(0, 500);
  const now = Date.now();

  db.prepare(`
    INSERT INTO territory_partners
      (guild_id, territory_id, user_id, share_percent, invested_amount, role, note, added_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, territory_id, user_id) DO UPDATE SET
      share_percent = excluded.share_percent,
      invested_amount = excluded.invested_amount,
      role = excluded.role,
      note = excluded.note,
      added_by = excluded.added_by,
      updated_at = excluded.updated_at
  `).run(
    String(guildId), Number(territoryId), userId, share, invested, role, note,
    data.addedBy ? String(data.addedBy) : null, now, now
  );

  return getPartner(guildId, territoryId, userId);
}

function removePartner(guildId, territoryId, userId) {
  return db.prepare(`
    DELETE FROM territory_partners
    WHERE guild_id = ? AND territory_id = ? AND user_id = ?
  `).run(String(guildId), Number(territoryId), String(userId)).changes > 0;
}

function clearPartners(guildId, territoryId) {
  db.prepare(`DELETE FROM territory_partners WHERE guild_id = ? AND territory_id = ?`)
    .run(String(guildId), Number(territoryId));
}

function createContract(guildId, territoryId, data = {}) {
  const title = String(data.title || '').trim().slice(0, 80);
  if (!title) return null;
  const type = String(data.contractType || 'Outro').trim().slice(0, 50) || 'Outro';
  const amount = Math.max(0, Math.floor(Number(data.amount) || 0));
  const paymentTerms = String(data.paymentTerms || '').trim().slice(0, 250);
  const terms = String(data.terms || '').trim().slice(0, 1000);
  const now = Date.now();

  const result = db.prepare(`
    INSERT INTO territory_contracts
      (guild_id, territory_id, counterparty_user_id, title, contract_type, amount, payment_terms, terms, status, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
  `).run(
    String(guildId),
    Number(territoryId),
    data.counterpartyUserId ? String(data.counterpartyUserId) : null,
    title,
    type,
    amount,
    paymentTerms,
    terms,
    data.createdBy ? String(data.createdBy) : null,
    now,
    now
  );
  return getContractById(guildId, result.lastInsertRowid);
}

function getContractById(guildId, contractId) {
  const row = db.prepare(`
    SELECT * FROM territory_contracts
    WHERE guild_id = ? AND id = ?
    LIMIT 1
  `).get(String(guildId), Number(contractId));
  if (!row) return null;
  return { ...row, amount: Math.max(0, Number(row.amount) || 0) };
}

function listContracts(guildId, territoryId, status = null, limit = 25) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
  if (status) {
    return db.prepare(`
      SELECT * FROM territory_contracts
      WHERE guild_id = ? AND territory_id = ? AND status = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(String(guildId), Number(territoryId), String(status), safeLimit)
      .map(row => ({ ...row, amount: Math.max(0, Number(row.amount) || 0) }));
  }
  return db.prepare(`
    SELECT * FROM territory_contracts
    WHERE guild_id = ? AND territory_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(String(guildId), Number(territoryId), safeLimit)
    .map(row => ({ ...row, amount: Math.max(0, Number(row.amount) || 0) }));
}

function getContractSummary(guildId, territoryId) {
  const rows = db.prepare(`
    SELECT status, COUNT(*) AS total
    FROM territory_contracts
    WHERE guild_id = ? AND territory_id = ?
    GROUP BY status
  `).all(String(guildId), Number(territoryId));
  const summary = { active: 0, finished: 0, cancelled: 0, total: 0 };
  for (const row of rows) {
    const total = Math.max(0, Number(row.total) || 0);
    summary.total += total;
    if (Object.prototype.hasOwnProperty.call(summary, row.status)) summary[row.status] = total;
  }
  return summary;
}

function setContractStatus(guildId, contractId, status, closedBy = null) {
  const allowed = new Set(['active', 'finished', 'cancelled']);
  const finalStatus = allowed.has(String(status)) ? String(status) : 'finished';
  const now = Date.now();
  const result = db.prepare(`
    UPDATE territory_contracts
    SET status = ?, updated_at = ?, closed_at = ?, closed_by = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    finalStatus,
    now,
    finalStatus === 'active' ? null : now,
    finalStatus === 'active' ? null : (closedBy ? String(closedBy) : null),
    String(guildId),
    Number(contractId)
  );
  return result.changes ? getContractById(guildId, contractId) : null;
}

function clearContracts(guildId, territoryId) {
  db.prepare(`DELETE FROM territory_contracts WHERE guild_id = ? AND territory_id = ?`)
    .run(String(guildId), Number(territoryId));
}

function clearBusinessData(guildId, territoryId) {
  clearEmployees(guildId, territoryId);
  clearPartners(guildId, territoryId);
  clearContracts(guildId, territoryId);
}

function getOpenPurchaseTicket(guildId, territoryId, buyerId) {
  return db.prepare(`
    SELECT * FROM territory_purchase_tickets
    WHERE guild_id = ? AND territory_id = ? AND buyer_id = ? AND status = 'open'
    ORDER BY id DESC LIMIT 1
  `).get(String(guildId), Number(territoryId), String(buyerId)) || null;
}

function getPurchaseTicketById(ticketId) {
  return db.prepare(`SELECT * FROM territory_purchase_tickets WHERE id = ? LIMIT 1`)
    .get(Number(ticketId)) || null;
}

function createPurchaseTicket({ guildId, territoryId, buyerId, paymentMethod, quotedPrice = 0, channelId }) {
  const result = db.prepare(`
    INSERT INTO territory_purchase_tickets
      (guild_id, territory_id, buyer_id, payment_method, quoted_price, channel_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
  `).run(
    String(guildId), Number(territoryId), String(buyerId), String(paymentMethod),
    Math.max(0, Math.floor(Number(quotedPrice) || 0)),
    channelId ? String(channelId) : null,
    Date.now()
  );
  return getPurchaseTicketById(result.lastInsertRowid);
}

function setPurchaseTicketStatus(ticketId, status, resolvedBy = null) {
  const allowed = new Set(["open", "approved", "cancelled", "closed"]);
  const finalStatus = allowed.has(String(status)) ? String(status) : "closed";
  const result = db.prepare(`
    UPDATE territory_purchase_tickets
    SET status = ?, resolved_by = ?, closed_at = ?
    WHERE id = ? AND status = 'open'
  `).run(finalStatus, resolvedBy ? String(resolvedBy) : null, Date.now(), Number(ticketId));
  return result.changes > 0;
}

function closePurchaseTicket(ticketId) {
  return setPurchaseTicketStatus(ticketId, "closed");
}

module.exports = {
  getTerritoryById,
  getTerritoryByName,
  listTerritories,
  setPrice,
  setPointsPrice,
  setGang,
  setOwner,
  updateManagementInfo,
  listEmployees,
  isEmployee,
  setEmployees,
  clearEmployees,
  listPartners,
  getPartner,
  isPartner,
  getPartnerSummary,
  upsertPartner,
  removePartner,
  clearPartners,
  createContract,
  getContractById,
  listContracts,
  getContractSummary,
  setContractStatus,
  clearContracts,
  clearBusinessData,
  getOpenPurchaseTicket,
  getPurchaseTicketById,
  createPurchaseTicket,
  setPurchaseTicketStatus,
  closePurchaseTicket
};
