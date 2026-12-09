require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");
const pointsDb = require("../../database");
const reputation = require("../reputation/database");
const economy = require("../economy/database");
const { getGuildConfig } = require("../../utils/guild-customization");
const schoolProgression = require("../school-progression");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, "pontos.db");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

function cols(table) { return db.prepare(`PRAGMA table_info(${table})`).all().map(r => r.name); }
function ensureColumn(table, name, definition) {
  if (!cols(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
}

ensureColumn("manual_missions", "reward_json", "TEXT");
ensureColumn("manual_missions", "reward_delivered_at", "INTEGER");
ensureColumn("mission_board_manual_templates", "reward_json", "TEXT");

db.exec(`
  CREATE TABLE IF NOT EXISTS mission_reward_inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    item_key TEXT NOT NULL,
    item_name TEXT NOT NULL,
    item_type TEXT NOT NULL DEFAULT 'item',
    rarity TEXT NOT NULL DEFAULT 'comum',
    quantity INTEGER NOT NULL DEFAULT 1,
    source_mission_id INTEGER,
    metadata_json TEXT,
    first_obtained_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (guild_id, user_id, item_key)
  );
  CREATE INDEX IF NOT EXISTS idx_mission_inventory_user
  ON mission_reward_inventory (guild_id, user_id, item_type, rarity, updated_at DESC);
`);

const RARITY = {
  comum: "⚪ Comum",
  incomum: "🟢 Incomum",
  raro: "🔵 Raro",
  epico: "🟣 Épico",
  lendario: "🟡 Lendário"
};

function parseRewardJson(value) {
  if (!value) return [];
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch { return []; }
}

function legacyBundle(mission) {
  const type = String(mission?.reward_type || mission?.rewardType || "none").toLowerCase();
  const amount = Math.max(0, Math.trunc(Number(mission?.reward_amount ?? mission?.rewardAmount ?? 0) || 0));
  if (type === "none" || !amount) return [];
  return [{ type, amount }];
}

function bundleFor(mission) {
  const json = mission?.reward_json ?? mission?.rewardJson;
  const parsed = parseRewardJson(json);
  return parsed.length ? parsed : legacyBundle(mission);
}

function currencySymbol(guildId) {
  try { return getGuildConfig(guildId)?.labels?.currency || "¥"; }
  catch { return "¥"; }
}

function rewardLine(reward, guildId = null) {
  const type = String(reward?.type || "").toLowerCase();
  const amount = Math.max(0, Math.trunc(Number(reward?.amount) || 0));
  if (type === "yen") return `💴 **${currencySymbol(guildId)}${amount.toLocaleString("pt-BR")}**`;
  if (type === "escolar") return `🎓 **+${amount} Pontos de Aluno**`;
  if (type === "criminal") return `💀 **+${amount} Pontos de Delinquente**`;
  if (type === "popularidade") return `🔥 **+${amount} Popularidade**`;
  if (type === "roupa") return `👕 **${reward.name || "Roupa especial"}** · ${RARITY[reward.rarity] || RARITY.comum}`;
  if (type === "item") return `🎁 **${reward.name || "Item especial"}** · ${RARITY[reward.rarity] || RARITY.comum}`;
  return null;
}

function summarize(missionOrBundle, guildId = null, separator = "\n") {
  const bundle = Array.isArray(missionOrBundle) ? missionOrBundle : bundleFor(missionOrBundle);
  const lines = bundle.map(r => rewardLine(r, guildId)).filter(Boolean);
  return lines.length ? lines.join(separator) : "Sem recompensa";
}

function collectibleKey(reward) {
  const base = String(reward.key || reward.name || "premio")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `${reward.type || "item"}:${base || "premio"}`.slice(0, 120);
}

function addCollectible(guildId, userId, reward, missionId = null) {
  const key = collectibleKey(reward);
  const qty = Math.max(1, Math.trunc(Number(reward.quantity || 1)));
  const now = Date.now();
  db.prepare(`
    INSERT INTO mission_reward_inventory
      (guild_id,user_id,item_key,item_name,item_type,rarity,quantity,source_mission_id,metadata_json,first_obtained_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(guild_id,user_id,item_key) DO UPDATE SET
      quantity = quantity + excluded.quantity,
      updated_at = excluded.updated_at,
      source_mission_id = excluded.source_mission_id
  `).run(
    String(guildId), String(userId), key,
    String(reward.name || "Recompensa especial").slice(0, 120),
    reward.type === "roupa" ? "roupa" : "item",
    String(reward.rarity || "comum").slice(0, 30), qty,
    missionId ? Number(missionId) : null,
    reward.metadata ? JSON.stringify(reward.metadata).slice(0, 2000) : null,
    now, now
  );
  return { key, qty };
}

function removeCollectible(guildId, userId, key, qty) {
  const row = db.prepare(`SELECT quantity FROM mission_reward_inventory WHERE guild_id=? AND user_id=? AND item_key=?`).get(String(guildId),String(userId),String(key));
  if (!row) return;
  const next = Number(row.quantity || 0) - Number(qty || 0);
  if (next <= 0) db.prepare(`DELETE FROM mission_reward_inventory WHERE guild_id=? AND user_id=? AND item_key=?`).run(String(guildId),String(userId),String(key));
  else db.prepare(`UPDATE mission_reward_inventory SET quantity=?,updated_at=? WHERE guild_id=? AND user_id=? AND item_key=?`).run(next,Date.now(),String(guildId),String(userId),String(key));
}

function listInventory(guildId, userId, limit = 30) {
  return db.prepare(`
    SELECT * FROM mission_reward_inventory
    WHERE guild_id=? AND user_id=?
    ORDER BY CASE rarity WHEN 'lendario' THEN 5 WHEN 'epico' THEN 4 WHEN 'raro' THEN 3 WHEN 'incomum' THEN 2 ELSE 1 END DESC,
             updated_at DESC
    LIMIT ?
  `).all(String(guildId), String(userId), Math.max(1, Math.min(50, Number(limit)||30)));
}

function inventoryText(guildId, userId) {
  const rows = listInventory(guildId, userId, 30);
  if (!rows.length) return "Você ainda não possui roupas ou itens obtidos por missões.";
  return rows.map(row => {
    const emoji = row.item_type === "roupa" ? "👕" : "🎁";
    const qty = Number(row.quantity) > 1 ? ` ×${row.quantity}` : "";
    return `${emoji} **${row.item_name}**${qty}\n└ ${RARITY[row.rarity] || RARITY.comum}`;
  }).join("\n\n");
}

function markDelivered(guildId, missionId) {
  db.prepare(`UPDATE manual_missions SET reward_delivered_at=? WHERE guild_id=? AND id=?`).run(Date.now(), String(guildId), Number(missionId));
}
function wasDelivered(guildId, missionId) {
  return Boolean(db.prepare(`SELECT reward_delivered_at FROM manual_missions WHERE guild_id=? AND id=?`).get(String(guildId),Number(missionId))?.reward_delivered_at);
}

async function grantMissionReward(interaction, mission) {
  const bundle = bundleFor(mission);
  if (!bundle.length) return { ok: true, rewarded: false, lines: [] };
  const guildId = interaction.guildId;
  const userId = mission.user_id;
  const actorId = interaction.user.id;
  const reason = `Missão concluída: ${mission.title}`;

  if (wasDelivered(guildId, mission.id)) {
    return { ok: true, rewarded: false, alreadyDelivered: true, lines: ["🎁 Recompensa já entregue anteriormente."] };
  }

  const rollbacks = [];
  const lines = [];
  let shouldCheckSchoolProgression = false;
  try {
    for (const reward of bundle) {
      const type = String(reward?.type || "").toLowerCase();
      const amount = Math.max(0, Math.trunc(Number(reward?.amount) || 0));

      if (type === "yen" && amount > 0) {
        const result = economy.adjustBalance(guildId, userId, amount, { reason, actorId, type: "mission_reward", metadata: { missionId: mission.id } });
        if (!result?.ok) throw new Error("Falha ao creditar Yen.");
        rollbacks.push(() => economy.adjustBalance(guildId, userId, -amount, { reason: `Rollback: ${reason}`, actorId, type: "mission_reward_rollback" }));
        lines.push(rewardLine(reward, guildId));
        continue;
      }

      if ((type === "escolar" || type === "criminal") && amount > 0) {
        const pointType = type === "criminal" ? "delinquent" : "normal";
        const before = pointsDb.getUser(guildId, userId);
        const oldValue = Number(type === "criminal" ? before?.delinquent_points : before?.points) || 0;
        const updated = pointsDb.changePoints(guildId, userId, pointType, amount, reason, actorId);
        const total = Number(type === "criminal" ? updated?.delinquent_points : updated?.points) || 0;
        reputation.setReputation(guildId, userId, type === "criminal" ? "criminal" : "escolar", total, reason, actorId);
        rollbacks.push(() => {
          pointsDb.setPoints(guildId, userId, pointType, oldValue, `Rollback: ${reason}`, actorId);
          reputation.setReputation(guildId, userId, type === "criminal" ? "criminal" : "escolar", oldValue, `Rollback: ${reason}`, actorId);
        });
        if (type === "escolar") shouldCheckSchoolProgression = true;
        lines.push(rewardLine(reward, guildId));
        continue;
      }

      if (type === "popularidade" && amount > 0) {
        const before = reputation.getReputation(guildId, userId);
        const oldValue = Number(before?.popularity || 0);
        reputation.changeReputation(guildId, userId, "popularidade", amount, reason, actorId);
        rollbacks.push(() => reputation.setReputation(guildId, userId, "popularidade", oldValue, `Rollback: ${reason}`, actorId));
        lines.push(rewardLine(reward, guildId));
        continue;
      }

      if (type === "roupa" || type === "item") {
        const added = addCollectible(guildId, userId, reward, mission.id);
        rollbacks.push(() => removeCollectible(guildId, userId, added.key, added.qty));
        lines.push(rewardLine(reward, guildId));
      }
    }

    markDelivered(guildId, mission.id);
    if (shouldCheckSchoolProgression && interaction.guild) {
      const member = interaction.guild.members.cache.get(String(userId))
        || await interaction.guild.members.fetch(String(userId)).catch(() => null);
      if (member) await schoolProgression.checkMember(interaction.client, member).catch(() => false);
    }
    return { ok: true, rewarded: lines.length > 0, lines };
  } catch (error) {
    for (const rollback of rollbacks.reverse()) {
      try { rollback(); } catch (rollbackError) { console.error("❌ Rollback de recompensa falhou:", rollbackError); }
    }
    console.error("❌ Erro ao entregar pacote de recompensa:", error);
    return { ok: false, rewarded: false, error };
  }
}

module.exports = {
  RARITY,
  parseRewardJson,
  bundleFor,
  summarize,
  rewardLine,
  addCollectible,
  listInventory,
  inventoryText,
  grantMissionReward
};
