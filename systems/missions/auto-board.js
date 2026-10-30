require("dotenv").config({ quiet: true });

const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");
const { EmbedBuilder } = require("discord.js");
require("./manual-board");
const { getChannelId, getGuildConfig, hexToInt, isModuleEnabled } = require("../../utils/guild-customization");

const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(dataDir, "pontos.db");
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

function columns(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name);
}
function ensureColumn(table, name, definition) {
  if (!columns(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
}

ensureColumn("mission_board_manual_templates", "auto_generated", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("mission_board_manual_templates", "auto_batch_key", "TEXT");

db.exec(`
  CREATE TABLE IF NOT EXISTS mission_auto_settings (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    refresh_hour INTEGER NOT NULL DEFAULT 12,
    timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    last_rotation_key TEXT,
    last_rotation_at INTEGER,
    updated_by TEXT,
    updated_at INTEGER NOT NULL
  );
`);

const QUOTA = { easy: 4, medium: 3, hard: 2 };

/*
 * V5 — recompensas deixam de ser apenas "um número".
 * Cada missão automática recebe um pacote com Yen, pontos e,
 * dependendo da dificuldade, itens/roupas colecionáveis.
 */
const POINT_TYPE_BY_CATEGORY = {
  estudante: "escolar",
  crime: "criminal",
  popularidade: "popularidade",
  independente: null
};

const BASE_REWARD = {
  easy:   { points: 3,  yen: 700 },
  medium: { points: 7,  yen: 1800 },
  hard:   { points: 12, yen: 4200 }
};

const COLLECTIBLES = {
  estudante: {
    easy: [
      { type: "item", key: "caderno_merito", name: "Caderno de Mérito", rarity: "incomum" },
      { type: "item", key: "pin_gakuran", name: "Pin Gakuran", rarity: "incomum" }
    ],
    medium: [
      { type: "roupa", key: "cardigan_academico", name: "Cardigan Acadêmico", rarity: "raro" },
      { type: "item", key: "broche_honra", name: "Broche de Honra", rarity: "raro" }
    ],
    hard: [
      { type: "roupa", key: "uniforme_prestigio", name: "Uniforme de Prestígio", rarity: "epico" },
      { type: "roupa", key: "blazer_edicao_especial", name: "Blazer Edição Especial", rarity: "epico" }
    ]
  },
  crime: {
    easy: [
      { type: "item", key: "luvas_pretas", name: "Luvas Pretas", rarity: "incomum" },
      { type: "item", key: "isqueiro_cromado", name: "Isqueiro Cromado", rarity: "incomum" }
    ],
    medium: [
      { type: "roupa", key: "jaqueta_rua", name: "Jaqueta da Rua", rarity: "raro" },
      { type: "item", key: "anel_submundo", name: "Anel do Submundo", rarity: "raro" }
    ],
    hard: [
      { type: "roupa", key: "sobretudo_impact", name: "Sobretudo IMPACT", rarity: "epico" },
      { type: "roupa", key: "jaqueta_lideranca", name: "Jaqueta de Liderança", rarity: "epico" }
    ]
  },
  popularidade: {
    easy: [
      { type: "item", key: "pulseira_neon", name: "Pulseira Neon", rarity: "incomum" },
      { type: "item", key: "oculos_social", name: "Óculos Social", rarity: "incomum" }
    ],
    medium: [
      { type: "roupa", key: "look_tendencia", name: "Look Tendência", rarity: "raro" },
      { type: "item", key: "acessorio_sakura", name: "Acessório Sakura", rarity: "raro" }
    ],
    hard: [
      { type: "roupa", key: "conjunto_estrela", name: "Conjunto Estrela", rarity: "epico" },
      { type: "roupa", key: "edicao_capa_kurogram", name: "Edição Capa do Kurogram", rarity: "epico" }
    ]
  },
  independente: {
    easy: [
      { type: "item", key: "chaveiro_sakura", name: "Chaveiro Sakura", rarity: "incomum" },
      { type: "item", key: "fone_retro", name: "Fone Retrô", rarity: "incomum" }
    ],
    medium: [
      { type: "roupa", key: "moletom_gakuran", name: "Moletom Gakuran", rarity: "raro" },
      { type: "item", key: "relogio_vintage", name: "Relógio Vintage", rarity: "raro" }
    ],
    hard: [
      { type: "roupa", key: "streetwear_impact", name: "Streetwear IMPACT", rarity: "epico" },
      { type: "roupa", key: "casaco_noturno", name: "Casaco Noturno", rarity: "epico" }
    ]
  }
};

const DEADLINE = {
  easy: 24 * 60 * 60 * 1000,
  medium: 48 * 60 * 60 * 1000,
  hard: 72 * 60 * 60 * 1000
};

function hashText(text) {
  let h = 2166136261;
  for (const ch of String(text)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function rewardBundleFor(category, difficulty, title) {
  const base = BASE_REWARD[difficulty] || BASE_REWARD.easy;
  const bundle = [];
  const pointType = POINT_TYPE_BY_CATEGORY[category];

  if (pointType) bundle.push({ type: pointType, amount: base.points });

  // Independente paga um pouco mais por não ter um tipo próprio de pontos.
  bundle.push({
    type: "yen",
    amount: category === "independente" ? Math.round(base.yen * 1.25) : base.yen
  });

  const candidates = COLLECTIBLES[category]?.[difficulty] || [];
  if (candidates.length) {
    const reward = candidates[hashText(`${category}:${difficulty}:${title}`) % candidates.length];
    // Fácil: item bônus em metade das missões. Média/Difícil: garantido.
    const getsCollectible = difficulty !== "easy" || (hashText(title) % 2 === 0);
    if (getsCollectible) bundle.push({ ...reward, quantity: 1 });
  }

  return bundle;
}


const POOL = {
  estudante: [
    ["easy", "Guia de Calouro", "Encontre um aluno recém-chegado, apresente pelo menos dois locais úteis e termine a cena apresentando essa pessoa a outro estudante."],
    ["easy", "Favor de Corredor", "Descubra alguém precisando de ajuda com uma tarefa simples da escola e resolva isso em RP sem pedir recompensa."],
    ["easy", "Mesa Compartilhada", "Convide alguém com quem você quase nunca conversa para dividir o intervalo e descubra três coisas sobre o personagem."],
    ["easy", "Recado em Mãos", "Entregue um recado entre dois personagens pessoalmente e faça a conversa gerar uma pequena consequência ou novo assunto."],
    ["easy", "Ajuda de Última Hora", "Ajude outro aluno a se preparar para uma aula, atividade, clube ou compromisso escolar e envolva uma terceira pessoa na cena."],
    ["easy", "Conheça um Clube", "Visite um clube ou grupo escolar diferente do seu, converse com pelo menos dois membros e descubra o que eles estão fazendo atualmente."],
    ["medium", "Ponte Entre Grupos", "Faça duas pessoas de círculos diferentes cooperarem numa mesma atividade escolar. A cena precisa ter começo, conflito leve e conclusão."],
    ["medium", "Problema no Intervalo", "Presencie um desentendimento entre estudantes e tente resolver sem partir diretamente para violência. Envolva pelo menos três personagens."],
    ["medium", "Projeto Improvisado", "Organize uma pequena atividade coletiva com pelo menos quatro participantes e distribua funções dentro do RP."],
    ["medium", "Aluno Desaparecido", "Receba ou crie um motivo para procurar um estudante pela escola, obtenha pistas de pelo menos três pessoas e encontre-o em RP."],
    ["hard", "Evento Relâmpago", "Crie uma situação escolar aberta que envolva pelo menos seis outros personagens e gere repercussão depois da cena."],
    ["hard", "Conflito de Interesses", "Intermedie uma disputa séria entre dois grupos estudantis. Ouça os dois lados, proponha um acordo e deixe uma consequência clara no RP."],
    ["hard", "Rede de Favores", "Consiga ajuda de pelo menos cinco personagens diferentes para completar um objetivo escolar sem usar dinheiro como solução principal."],
    ["hard", "Nome em Jogo", "Assuma publicamente a responsabilidade por organizar ou resolver um problema coletivo e lide com as reações de pelo menos cinco personagens."]
  ],
  crime: [
    ["easy", "Olhos da Rua", "Consiga uma informação útil sobre uma movimentação, rivalidade ou pessoa por meio de conversa com pelo menos dois personagens."],
    ["easy", "Entrega Discreta", "Faça uma entrega legal dentro das regras do servidor sem explicar o conteúdo a curiosos e interaja com remetente e destinatário."],
    ["easy", "Contato Novo", "Construa uma nova conexão no submundo através de conversa. A pessoa precisa aceitar manter contato por um motivo de RP."],
    ["easy", "Dívida Pequena", "Cobre ou negocie um favor pendente sem iniciar combate. A cena precisa terminar com acordo, prazo ou consequência."],
    ["easy", "Território Observado", "Visite dois pontos diferentes e converse com pessoas presentes para descobrir quem costuma circular por ali."],
    ["easy", "Mensagem Codificada", "Passe uma mensagem importante por intermédio de outro personagem e confirme em RP se ela chegou ao destino."],
    ["medium", "Negociação Tensa", "Negocie um acordo entre personagens com interesses conflitantes. Pelo menos quatro pessoas devem participar da situação."],
    ["medium", "Informante Relutante", "Convença alguém que não confia em você a entregar uma informação sem usar ameaça direta como primeira opção."],
    ["medium", "Proteção de Encontro", "Garanta a segurança de uma reunião entre grupos. Faça reconhecimento, defina saída e reaja a pelo menos um imprevisto narrativo."],
    ["medium", "Rastro de Rumores", "Investigue um rumor passando por três fontes diferentes e identifique onde as versões da história entram em conflito."],
    ["hard", "Acordo Entre Rivais", "Tente construir uma trégua ou acordo temporário entre grupos rivais. A cena deve envolver líderes ou representantes e gerar termos claros."],
    ["hard", "Operação de Influência", "Organize uma ação social ou estratégica envolvendo pelo menos seis personagens para aumentar a influência do seu grupo sem depender só de combate."],
    ["hard", "Traidor ou Boato?", "Investigue uma suspeita de traição sem metagame. Reúna depoimentos, confronte contradições e apresente uma conclusão dentro do RP."],
    ["hard", "No Limite do Território", "Resolva uma disputa territorial com negociação, pressão social ou desafio organizado, envolvendo pelo menos cinco personagens e uma consequência duradoura."]
  ],
  popularidade: [
    ["easy", "Foto com História", "Crie uma postagem que registre uma cena real com outro personagem e faça pelo menos duas pessoas comentarem o assunto em RP."],
    ["easy", "Entrevista Improvisada", "Faça três perguntas interessantes a outro personagem e transforme as respostas em assunto para uma nova conversa."],
    ["easy", "Apresentação Inesperada", "Apresente duas pessoas que ainda não têm intimidade e permaneça na cena até surgir um assunto em comum."],
    ["easy", "Elogio Público", "Reconheça publicamente algo que outro personagem fez e observe como pelo menos três pessoas reagem."],
    ["easy", "Trend Local", "Crie uma brincadeira, desafio ou assunto leve e faça pelo menos três personagens aderirem durante o RP."],
    ["easy", "Dupla Improvável", "Passe uma cena inteira com alguém de um círculo social bem diferente do seu e descubra um ponto em comum."],
    ["medium", "Fofoca com Fonte", "Descubra uma história relevante ouvindo três personagens diferentes e publique ou conte apenas o que seu personagem realmente confirmou."],
    ["medium", "Mini Evento Social", "Organize um encontro aberto com pelo menos cinco participantes e faça cada pessoa ter um motivo para permanecer na cena."],
    ["medium", "Reputação em Risco", "Resolva publicamente um mal-entendido ou crítica sobre seu personagem conversando com pelo menos quatro envolvidos."],
    ["medium", "Conexões Cruzadas", "Interaja com pessoas de pelo menos três grupos sociais diferentes e crie uma situação que faça esses grupos se cruzarem."],
    ["hard", "Assunto da Noite", "Crie ou participe de uma cena com pelo menos sete outros personagens que continue sendo comentada depois do fim da situação."],
    ["hard", "Evento de Imagem", "Organize uma ação pública para fortalecer ou mudar a imagem de alguém. Envolva pelo menos seis personagens e lide com uma reação negativa."],
    ["hard", "Rede de Influência", "Consiga apoio explícito de cinco personagens diferentes para uma ideia, evento ou pessoa e registre as motivações de cada apoio."],
    ["hard", "Crise Pública", "Ajude a controlar uma situação social que saiu do controle sem simplesmente encerrar a cena. A crise precisa envolver pelo menos seis personagens."]
  ],
  independente: [
    ["easy", "Favor Inesperado", "Faça um favor para alguém sem relação direta com seus objetivos e deixe a pessoa decidir como retribuir — ou não."],
    ["easy", "Lugar Novo", "Visite um local onde seu personagem quase nunca vai e converse com pelo menos duas pessoas que encontrar lá."],
    ["easy", "Pergunta Incômoda", "Faça uma pergunta que revele algo sobre outro personagem e responda uma pergunta igualmente pessoal em troca."],
    ["easy", "Objeto Perdido", "Crie ou participe da busca por um objeto perdido e envolva pelo menos três personagens na procura."],
    ["easy", "Conversa de Verdade", "Tenha uma conversa de pelo menos uma cena com alguém sem envolver briga, missão ou negócio; o objetivo é aprofundar a relação."],
    ["easy", "Troca de Habilidades", "Ensine algo simples a outro personagem e aprenda algo com ele em troca."],
    ["medium", "Promessa Difícil", "Faça uma promessa a outro personagem que tenha custo real para você e cumpra uma primeira etapa ainda hoje."],
    ["medium", "Segredo Compartilhado", "Descubra ou revele um segredo em uma cena de confiança e deixe uma consequência para a relação entre os personagens."],
    ["medium", "Problema de Terceiro", "Ajude duas pessoas a resolver um problema que não é seu. Não tome a decisão por elas; conduza a cena até um desfecho."],
    ["medium", "Dia Fora do Plano", "Aceite participar de algo que seu personagem normalmente recusaria e interaja com pelo menos quatro personagens durante a situação."],
    ["hard", "Escolha com Consequência", "Coloque seu personagem diante de duas opções ruins e interprete a escolha até ela afetar pelo menos três relações diferentes."],
    ["hard", "Reunião Improvável", "Junte pelo menos seis personagens que normalmente não estariam no mesmo grupo e mantenha a situação coerente dentro do RP."],
    ["hard", "Dívida Moral", "Crie uma situação em que seu personagem fique devendo um favor importante a alguém e torne os termos claros dentro da cena."],
    ["hard", "Efeito Dominó", "Inicie uma ação pequena que provoque pelo menos três consequências encadeadas envolvendo personagens diferentes, sem combinar o resultado OOC."]
  ]
};

function getSettings(guildId) {
  const id = String(guildId);
  const row = db.prepare(`SELECT * FROM mission_auto_settings WHERE guild_id = ?`).get(id);
  if (row) return { ...row, enabled: Boolean(row.enabled) };
  const now = Date.now();
  db.prepare(`INSERT INTO mission_auto_settings (guild_id, enabled, refresh_hour, timezone, updated_at) VALUES (?, 0, 12, 'America/Sao_Paulo', ?)`)
    .run(id, now);
  return db.prepare(`SELECT * FROM mission_auto_settings WHERE guild_id = ?`).get(id);
}

function updateSettings(guildId, patch = {}, updatedBy = null) {
  const current = getSettings(guildId);
  const enabled = patch.enabled === undefined ? Number(current.enabled) : (patch.enabled ? 1 : 0);
  const hour = patch.refreshHour === undefined ? Number(current.refresh_hour) : Math.max(0, Math.min(23, Number(patch.refreshHour) || 0));
  const timezone = String(patch.timezone || current.timezone || "America/Sao_Paulo").slice(0, 80);
  db.prepare(`
    UPDATE mission_auto_settings
    SET enabled = ?, refresh_hour = ?, timezone = ?, updated_by = ?, updated_at = ?
    WHERE guild_id = ?
  `).run(enabled, hour, timezone, updatedBy ? String(updatedBy) : null, Date.now(), String(guildId));
  return getSettings(guildId);
}

function zonedParts(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return { key: `${map.year}-${map.month}-${map.day}`, hour: Number(map.hour) };
}

function seededShuffle(items, seedText) {
  let seed = 2166136261;
  for (const ch of String(seedText)) {
    seed ^= ch.charCodeAt(0);
    seed = Math.imul(seed, 16777619) >>> 0;
  }
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function selectedFor(category, batchKey) {
  const source = POOL[category] || [];
  const output = [];
  for (const [difficulty, count] of Object.entries(QUOTA)) {
    const candidates = source.filter(item => item[0] === difficulty);
    output.push(...seededShuffle(candidates, `${batchKey}:${category}:${difficulty}`).slice(0, count));
  }
  return output;
}

const rotateTx = db.transaction((guildId, batchKey, actorId) => {
  const gid = String(guildId);
  const now = Date.now();
  db.prepare(`
    UPDATE mission_board_manual_templates
    SET status = 'removed', removed_by = ?, removed_at = ?, updated_by = ?, updated_at = ?
    WHERE guild_id = ? AND status = 'active' AND auto_generated = 1
  `).run(String(actorId || "AUTO_SYSTEM"), now, String(actorId || "AUTO_SYSTEM"), now, gid);

  const insert = db.prepare(`
    INSERT INTO mission_board_manual_templates
      (guild_id, category, title, description, difficulty, reward_type, reward_amount, reward_json, deadline_ms,
       status, created_by, created_at, updated_by, updated_at, auto_generated, auto_batch_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 1, ?)
  `);

  let created = 0;
  const byCategory = {};
  for (const category of Object.keys(POOL)) {
    byCategory[category] = 0;
    for (const item of selectedFor(category, batchKey)) {
      const [difficulty, title, description] = item;
      const rewardType = POINT_TYPE_BY_CATEGORY[category] || "none";
      const rewardAmount = POINT_TYPE_BY_CATEGORY[category] ? BASE_REWARD[difficulty].points : 0;
      const rewardJson = JSON.stringify(rewardBundleFor(category, difficulty, title));
      insert.run(
        gid, category, title, description, difficulty, rewardType, rewardAmount, rewardJson,
        DEADLINE[difficulty], String(actorId || "AUTO_SYSTEM"), now,
        String(actorId || "AUTO_SYSTEM"), now, batchKey
      );
      created++;
      byCategory[category]++;
    }
  }

  db.prepare(`
    UPDATE mission_auto_settings
    SET last_rotation_key = ?, last_rotation_at = ?, updated_at = ?
    WHERE guild_id = ?
  `).run(batchKey, now, now, gid);

  return { ok: true, batchKey, created, byCategory, rotatedAt: now };
});

function rotateGuild(guildId, actorId = "AUTO_SYSTEM", forcedKey = null) {
  const settings = getSettings(guildId);
  const key = forcedKey || zonedParts(settings.timezone || "America/Sao_Paulo").key;
  return rotateTx(guildId, key, actorId);
}

function backfillRewardBundles(guildId = null) {
  const rows = guildId
    ? db.prepare(`SELECT id,guild_id,category,title,difficulty FROM mission_board_manual_templates WHERE guild_id=? AND status='active' AND auto_generated=1 AND (reward_json IS NULL OR reward_json='')`).all(String(guildId))
    : db.prepare(`SELECT id,guild_id,category,title,difficulty FROM mission_board_manual_templates WHERE status='active' AND auto_generated=1 AND (reward_json IS NULL OR reward_json='')`).all();

  const update = db.prepare(`UPDATE mission_board_manual_templates SET reward_type=?,reward_amount=?,reward_json=?,updated_at=? WHERE id=?`);
  let changed = 0;
  for (const row of rows) {
    const difficulty = ["easy","medium","hard"].includes(String(row.difficulty)) ? String(row.difficulty) : "medium";
    const category = String(row.category);
    const rewardType = POINT_TYPE_BY_CATEGORY[category] || "none";
    const rewardAmount = POINT_TYPE_BY_CATEGORY[category] ? BASE_REWARD[difficulty].points : 0;
    const rewardJson = JSON.stringify(rewardBundleFor(category, difficulty, row.title));
    update.run(rewardType, rewardAmount, rewardJson, Date.now(), Number(row.id));
    changed++;
  }
  return changed;
}

function activeAutoCount(guildId) {
  return Number(db.prepare(`
    SELECT COUNT(*) AS total FROM mission_board_manual_templates
    WHERE guild_id = ? AND status = 'active' AND auto_generated = 1
  `).get(String(guildId))?.total || 0);
}

function shouldRotate(guildId, now = new Date()) {
  const settings = getSettings(guildId);
  if (!settings.enabled) return { due: false, settings };
  const parts = zonedParts(settings.timezone || "America/Sao_Paulo", now);
  const due = parts.hour >= Number(settings.refresh_hour || 0) && String(settings.last_rotation_key || "") !== parts.key;
  return { due, key: parts.key, hour: parts.hour, settings };
}

async function announceRotation(guild, result) {
  const channelId = getChannelId(guild.id, "missions_board", null);
  if (!channelId) return false;
  const channel = guild.channels.cache.get(String(channelId)) || await guild.channels.fetch(String(channelId)).catch(() => null);
  if (!channel?.isTextBased?.()) return false;
  const cfg = getGuildConfig(guild.id);
  const embed = new EmbedBuilder()
    .setColor(hexToInt(cfg.theme?.primary, 0xD946EF))
    .setTitle("🎯・NOVO QUADRO DE MISSÕES")
    .setDescription([
      `A rotação automática publicou **${result.created} missões novas**.`,
      "",
      "🎓 9 Estudante • 💀 9 Crime • 🔥 9 Popularidade • 🕶️ 9 Independente",
      "🟢 4 fáceis • 🟡 3 médias • 🔴 2 difíceis por categoria",
      "",
      "💴 Yen • 🎓/💀/🔥 Pontos • 🎁 Itens • 👕 Roupas especiais",
      "Use **/missoes quadro** para escolher uma missão."
    ].join("\n"))
    .setFooter({ text: `${cfg.identity?.brandName || "RP"} • Rotação automática` })
    .setTimestamp();
  await channel.send({ embeds: [embed] }).catch(() => null);
  return true;
}

async function runDueRotations(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      if (!isModuleEnabled(guild.id, "missions")) continue;
      const check = shouldRotate(guild.id);
      if (!check.due) continue;
      const result = rotateGuild(guild.id, "AUTO_SYSTEM", check.key);
      await announceRotation(guild, result);
      console.log(`🎯 Missões automáticas rotacionadas em ${guild.name}: ${result.created}`);
    } catch (error) {
      console.error(`❌ Erro na rotação automática de missões em ${guild.name}:`, error);
    }
  }
}

const TIMER_KEY = Symbol.for("botrp.v4.autoMissionsTimer");
function registerAutoMissionSystem(client) {
  client.once("ready", () => {
    try { backfillRewardBundles(); } catch (error) { console.error("❌ Backfill das recompensas de missões:", error); }
    runDueRotations(client).catch(() => null);
    if (!globalThis[TIMER_KEY]) {
      globalThis[TIMER_KEY] = setInterval(() => runDueRotations(client).catch(() => null), 15 * 60 * 1000);
      globalThis[TIMER_KEY].unref?.();
    }
  });
}

module.exports = {
  QUOTA,
  getSettings,
  updateSettings,
  rotateGuild,
  activeAutoCount,
  backfillRewardBundles,
  shouldRotate,
  announceRotation,
  runDueRotations,
  registerAutoMissionSystem
};
