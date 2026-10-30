const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { resolveDatabasePath } = require('../../utils/database-path');

const db = new Database(resolveDatabasePath());
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS commerce_settings (
  guild_id TEXT PRIMARY KEY,
  store_name TEXT NOT NULL DEFAULT 'Loja',
  currency TEXT NOT NULL DEFAULT 'BRL',
  payment_instructions TEXT NOT NULL DEFAULT '',
  order_channel_id TEXT,
  log_channel_id TEXT,
  auto_delivery INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS commerce_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT -1,
  active INTEGER NOT NULL DEFAULT 1,
  role_id TEXT,
  image_url TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_commerce_products_guild ON commerce_products(guild_id, active, id DESC);

CREATE TABLE IF NOT EXISTS commerce_coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'percent',
  value INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 0,
  uses INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  expires_at INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(guild_id, code)
);

CREATE TABLE IF NOT EXISTS commerce_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  coupon_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  staff_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(product_id) REFERENCES commerce_products(id)
);
CREATE INDEX IF NOT EXISTS idx_commerce_orders_guild ON commerce_orders(guild_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_commerce_orders_user ON commerce_orders(guild_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS commerce_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  order_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  rating INTEGER NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE(guild_id, order_id, user_id),
  FOREIGN KEY(order_id) REFERENCES commerce_orders(id) ON DELETE CASCADE
);
`);

function cleanText(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}
function normalizeCode(value) {
  return cleanText(value, 40).toUpperCase().replace(/\s+/g, '');
}
function orderCode() {
  return `NX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}
function getSettings(guildId) {
  const row = db.prepare('SELECT * FROM commerce_settings WHERE guild_id = ?').get(String(guildId));
  return row ? {
    guildId: row.guild_id,
    storeName: row.store_name,
    currency: row.currency,
    paymentInstructions: row.payment_instructions || '',
    orderChannelId: row.order_channel_id || '',
    logChannelId: row.log_channel_id || '',
    autoDelivery: Boolean(row.auto_delivery),
    updatedAt: Number(row.updated_at || 0)
  } : {
    guildId: String(guildId), storeName: 'Loja', currency: 'BRL', paymentInstructions: '', orderChannelId: '', logChannelId: '', autoDelivery: true, updatedAt: 0
  };
}
function updateSettings(guildId, patch = {}) {
  const current = getSettings(guildId);
  const next = {
    storeName: cleanText(patch.storeName ?? current.storeName, 80) || 'Loja',
    currency: cleanText(patch.currency ?? current.currency, 8).toUpperCase() || 'BRL',
    paymentInstructions: cleanText(patch.paymentInstructions ?? current.paymentInstructions, 1800),
    orderChannelId: cleanText(patch.orderChannelId ?? current.orderChannelId, 32),
    logChannelId: cleanText(patch.logChannelId ?? current.logChannelId, 32),
    autoDelivery: patch.autoDelivery === undefined ? current.autoDelivery : Boolean(patch.autoDelivery)
  };
  db.prepare(`INSERT INTO commerce_settings (guild_id,store_name,currency,payment_instructions,order_channel_id,log_channel_id,auto_delivery,updated_at)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET store_name=excluded.store_name,currency=excluded.currency,payment_instructions=excluded.payment_instructions,order_channel_id=excluded.order_channel_id,log_channel_id=excluded.log_channel_id,auto_delivery=excluded.auto_delivery,updated_at=excluded.updated_at`)
    .run(String(guildId), next.storeName, next.currency, next.paymentInstructions, next.orderChannelId || null, next.logChannelId || null, next.autoDelivery ? 1 : 0, Date.now());
  return getSettings(guildId);
}
function createProduct({ guildId, name, description = '', priceCents = 0, stock = -1, roleId = '', imageUrl = '', createdBy = '' }) {
  const now = Date.now();
  const info = db.prepare(`INSERT INTO commerce_products (guild_id,name,description,price_cents,stock,active,role_id,image_url,created_by,created_at,updated_at) VALUES (?,?,?,?,?,1,?,?,?,?,?)`)
    .run(String(guildId), cleanText(name, 100), cleanText(description, 900), Math.max(0, Number(priceCents) || 0), Math.max(-1, Number(stock) || 0), cleanText(roleId, 32) || null, cleanText(imageUrl, 2000) || null, cleanText(createdBy, 32) || null, now, now);
  return getProduct(guildId, info.lastInsertRowid);
}
function updateProduct(guildId, productId, patch = {}) {
  const current = getProduct(guildId, productId);
  if (!current) return null;
  const next = {
    name: cleanText(patch.name ?? current.name, 100) || current.name,
    description: cleanText(patch.description ?? current.description, 900),
    priceCents: patch.priceCents === undefined ? current.priceCents : Math.max(0, Number(patch.priceCents) || 0),
    stock: patch.stock === undefined ? current.stock : Math.max(-1, Number(patch.stock) || 0),
    active: patch.active === undefined ? current.active : Boolean(patch.active),
    roleId: cleanText(patch.roleId ?? current.roleId, 32),
    imageUrl: cleanText(patch.imageUrl ?? current.imageUrl, 2000)
  };
  db.prepare(`UPDATE commerce_products SET name=?,description=?,price_cents=?,stock=?,active=?,role_id=?,image_url=?,updated_at=? WHERE guild_id=? AND id=?`)
    .run(next.name,next.description,next.priceCents,next.stock,next.active?1:0,next.roleId||null,next.imageUrl||null,Date.now(),String(guildId),Number(productId));
  return getProduct(guildId, productId);
}
function getProduct(guildId, productId) {
  const r = db.prepare('SELECT * FROM commerce_products WHERE guild_id=? AND id=?').get(String(guildId), Number(productId));
  return r ? mapProduct(r) : null;
}
function mapProduct(r) {
  return { id:Number(r.id), guildId:r.guild_id, name:r.name, description:r.description||'', priceCents:Number(r.price_cents||0), stock:Number(r.stock), active:Boolean(r.active), roleId:r.role_id||'', imageUrl:r.image_url||'', createdAt:Number(r.created_at||0), updatedAt:Number(r.updated_at||0) };
}
function listProducts(guildId, { activeOnly = false, limit = 100 } = {}) {
  const rows = activeOnly
    ? db.prepare('SELECT * FROM commerce_products WHERE guild_id=? AND active=1 ORDER BY id DESC LIMIT ?').all(String(guildId), Math.min(200, Number(limit)||100))
    : db.prepare('SELECT * FROM commerce_products WHERE guild_id=? ORDER BY id DESC LIMIT ?').all(String(guildId), Math.min(200, Number(limit)||100));
  return rows.map(mapProduct);
}
function createCoupon({ guildId, code, kind = 'percent', value = 0, maxUses = 0, expiresAt = null, createdBy = '' }) {
  const safeCode = normalizeCode(code);
  if (!safeCode) throw new Error('Código do cupom é obrigatório.');
  const safeKind = kind === 'fixed' ? 'fixed' : 'percent';
  const safeValue = safeKind === 'percent' ? Math.max(0, Math.min(100, Number(value)||0)) : Math.max(0, Number(value)||0);
  db.prepare(`INSERT INTO commerce_coupons (guild_id,code,kind,value,max_uses,uses,active,expires_at,created_by,created_at) VALUES (?,?,?,?,?,0,1,?,?,?)`)
    .run(String(guildId), safeCode, safeKind, safeValue, Math.max(0, Number(maxUses)||0), expiresAt ? Number(expiresAt) : null, cleanText(createdBy,32)||null, Date.now());
  return getCoupon(guildId, safeCode);
}
function getCoupon(guildId, code) {
  const r = db.prepare('SELECT * FROM commerce_coupons WHERE guild_id=? AND code=?').get(String(guildId), normalizeCode(code));
  if (!r) return null;
  return { id:Number(r.id), code:r.code, kind:r.kind, value:Number(r.value||0), maxUses:Number(r.max_uses||0), uses:Number(r.uses||0), active:Boolean(r.active), expiresAt:r.expires_at?Number(r.expires_at):null };
}
function listCoupons(guildId, limit=100) {
  return db.prepare('SELECT * FROM commerce_coupons WHERE guild_id=? ORDER BY id DESC LIMIT ?').all(String(guildId), Math.min(200,Number(limit)||100)).map(r=>({ id:Number(r.id), code:r.code, kind:r.kind, value:Number(r.value||0), maxUses:Number(r.max_uses||0), uses:Number(r.uses||0), active:Boolean(r.active), expiresAt:r.expires_at?Number(r.expires_at):null }));
}
function couponDiscount(coupon, subtotalCents) {
  if (!coupon || !coupon.active) return 0;
  if (coupon.expiresAt && coupon.expiresAt < Date.now()) return 0;
  if (coupon.maxUses > 0 && coupon.uses >= coupon.maxUses) return 0;
  if (coupon.kind === 'fixed') return Math.min(subtotalCents, coupon.value);
  return Math.min(subtotalCents, Math.round(subtotalCents * (coupon.value / 100)));
}
const createOrderTx = db.transaction(({guildId,userId,productId,quantity=1,couponCode=''}) => {
  const product = getProduct(guildId, productId);
  if (!product || !product.active) throw new Error('Produto não encontrado ou indisponível.');
  const qty = Math.max(1, Math.min(50, Number(quantity)||1));
  if (product.stock >= 0 && product.stock < qty) throw new Error('Estoque insuficiente.');
  const subtotal = product.priceCents * qty;
  const coupon = couponCode ? getCoupon(guildId, couponCode) : null;
  if (couponCode && !coupon) throw new Error('Cupom inválido.');
  const discount = couponDiscount(coupon, subtotal);
  if (couponCode && discount <= 0 && subtotal > 0) throw new Error('Cupom expirado, esgotado ou sem desconto válido.');
  const total = Math.max(0, subtotal - discount);
  const code = orderCode();
  const now = Date.now();
  const info = db.prepare(`INSERT INTO commerce_orders (code,guild_id,user_id,product_id,quantity,subtotal_cents,discount_cents,total_cents,coupon_code,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,'pending',?,?)`)
    .run(code,String(guildId),String(userId),Number(productId),qty,subtotal,discount,total,coupon?.code||null,now,now);
  if (product.stock >= 0) db.prepare('UPDATE commerce_products SET stock=stock-?,updated_at=? WHERE guild_id=? AND id=?').run(qty,now,String(guildId),Number(productId));
  if (coupon && discount > 0) db.prepare('UPDATE commerce_coupons SET uses=uses+1 WHERE id=?').run(coupon.id);
  return getOrder(guildId, info.lastInsertRowid);
});
function createOrder(args) { return createOrderTx(args); }
function getOrder(guildId, idOrCode) {
  const numeric = /^\d+$/.test(String(idOrCode));
  const r = numeric
    ? db.prepare(`SELECT o.*,p.name product_name,p.role_id product_role_id FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.guild_id=? AND o.id=?`).get(String(guildId), Number(idOrCode))
    : db.prepare(`SELECT o.*,p.name product_name,p.role_id product_role_id FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.guild_id=? AND o.code=?`).get(String(guildId), String(idOrCode));
  return r ? mapOrder(r) : null;
}
function mapOrder(r) { return { id:Number(r.id), code:r.code, guildId:r.guild_id, userId:r.user_id, productId:Number(r.product_id), productName:r.product_name||'', productRoleId:r.product_role_id||'', quantity:Number(r.quantity||1), subtotalCents:Number(r.subtotal_cents||0), discountCents:Number(r.discount_cents||0), totalCents:Number(r.total_cents||0), couponCode:r.coupon_code||'', status:r.status, staffId:r.staff_id||'', createdAt:Number(r.created_at||0), updatedAt:Number(r.updated_at||0) }; }
function listOrders(guildId, { userId = null, status = null, limit = 50 } = {}) {
  const clauses=['o.guild_id=?']; const args=[String(guildId)];
  if(userId){clauses.push('o.user_id=?');args.push(String(userId));}
  if(status){clauses.push('o.status=?');args.push(String(status));}
  args.push(Math.min(200,Number(limit)||50));
  return db.prepare(`SELECT o.*,p.name product_name,p.role_id product_role_id FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE ${clauses.join(' AND ')} ORDER BY o.created_at DESC LIMIT ?`).all(...args).map(mapOrder);
}
function setOrderStatus(guildId, idOrCode, status, staffId='') {
  const allowed=new Set(['pending','paid','preparing','delivered','cancelled','refunded']);
  if(!allowed.has(String(status))) throw new Error('Status inválido.');
  const current=getOrder(guildId,idOrCode); if(!current) return null;
  db.prepare('UPDATE commerce_orders SET status=?,staff_id=?,updated_at=? WHERE guild_id=? AND id=?').run(String(status),cleanText(staffId,32)||null,Date.now(),String(guildId),current.id);
  return getOrder(guildId,current.id);
}
function addReview({ guildId, orderId, userId, rating, comment='' }) {
  const order=getOrder(guildId,orderId); if(!order || order.userId!==String(userId)) throw new Error('Pedido não encontrado.');
  if(order.status!=='delivered') throw new Error('Só é possível avaliar pedidos entregues.');
  const stars=Math.max(1,Math.min(5,Number(rating)||0));
  db.prepare(`INSERT INTO commerce_reviews (guild_id,order_id,user_id,rating,comment,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(guild_id,order_id,user_id) DO UPDATE SET rating=excluded.rating,comment=excluded.comment,created_at=excluded.created_at`)
    .run(String(guildId),order.id,String(userId),stars,cleanText(comment,500),Date.now());
  return true;
}
function stats(guildId) {
  const p=db.prepare(`SELECT COUNT(*) total,SUM(CASE WHEN active=1 THEN 1 ELSE 0 END) active,SUM(CASE WHEN stock=0 THEN 1 ELSE 0 END) out_of_stock FROM commerce_products WHERE guild_id=?`).get(String(guildId));
  const o=db.prepare(`SELECT COUNT(*) total,SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) pending,SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) delivered,COALESCE(SUM(CASE WHEN status IN ('paid','preparing','delivered') THEN total_cents ELSE 0 END),0) revenue FROM commerce_orders WHERE guild_id=?`).get(String(guildId));
  const r=db.prepare(`SELECT COUNT(*) total,COALESCE(AVG(rating),0) average FROM commerce_reviews WHERE guild_id=?`).get(String(guildId));
  return {products:Number(p?.total||0),activeProducts:Number(p?.active||0),outOfStock:Number(p?.out_of_stock||0),orders:Number(o?.total||0),pendingOrders:Number(o?.pending||0),deliveredOrders:Number(o?.delivered||0),revenueCents:Number(o?.revenue||0),reviews:Number(r?.total||0),rating:Number(r?.average||0)};
}

module.exports={getSettings,updateSettings,createProduct,updateProduct,getProduct,listProducts,createCoupon,getCoupon,listCoupons,createOrder,getOrder,listOrders,setOrderStatus,addReview,stats};
