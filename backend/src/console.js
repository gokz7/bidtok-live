// Admin console (the desktop /admin site): paged lists with filters, detail views, refunds, disputes,
// reports, chat flags, categories and platform settings. Everything reads and writes the real tables.
import { db, tx } from './db.js';
import { HttpError } from './auctions.js';
import { notify, rupees } from './notify.js';
import { CATEGORIES, DEFAULT_CATEGORIES } from './categories.js';

export const n = (v) => Number(v || 0);
export const like = (q) => `%${String(q || '').trim().toLowerCase().replace(/[%_\\]/g, '')}%`;
export const clean = (s, max) => String(s ?? '').trim().slice(0, max);
export const pg = (q) => { const per = Math.min(100, Math.max(5, n(q.per) || 20)); const page = Math.max(1, n(q.page) || 1); return { per, page, off: (page - 1) * per }; };
export const paged = (rows, total, p) => ({ rows, total, page: p.page, per: p.per, pages: Math.max(1, Math.ceil(total / p.per)) });
const day = (s, end) => { const t = Date.parse(String(s || '')); return Number.isFinite(t) ? t + (end ? 86_400_000 - 1 : 0) : null; };

export async function log(adminId, action, target) {
  await db.run('INSERT INTO admin_log (admin_id, action, target, at) VALUES (?,?,?,?)', adminId, action, target, Date.now());
}

// ---------- settings ----------
const DEFAULTS = { fee_pct: '5', chat_hide: '1', chat_threshold: '50', chat_domains: '', seller_approval: '0' };
let approval = false; // cached so sign-up and the sell guards don't hit the database on every call
export const sellerApprovalOn = () => approval;
export async function initSettings() { approval = (await getSettings()).seller_approval === '1'; }
export async function getSettings() {
  const out = { ...DEFAULTS };
  for (const r of await db.all('SELECT key, value FROM settings')) out[r.key] = r.value;
  return out;
}
export const feePct = async () => Math.min(50, Math.max(0, Number((await getSettings()).fee_pct) || 0));
export async function saveSettings(adminId, body) {
  const next = {};
  if (body.fee_pct !== undefined) { const v = Number(body.fee_pct); if (!Number.isFinite(v) || v < 0 || v > 50) throw new HttpError(400, 'Platform fee must be between 0 and 50 %'); next.fee_pct = String(v); }
  if (body.chat_hide !== undefined) next.chat_hide = body.chat_hide ? '1' : '0';
  if (body.chat_threshold !== undefined) { const v = Math.round(Number(body.chat_threshold)); if (!(v >= 10 && v <= 100)) throw new HttpError(400, 'Flag score must be between 10 and 100'); next.chat_threshold = String(v); }
  if (body.chat_domains !== undefined) next.chat_domains = clean(body.chat_domains, 300).toLowerCase();
  if (body.seller_approval !== undefined) next.seller_approval = body.seller_approval ? '1' : '0';
  for (const [k, v] of Object.entries(next)) {
    await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', k, v);
  }
  await log(adminId, 'Changed settings', Object.keys(next).join(', ') || '-');
  await initSettings();
  return getSettings();
}

// ---------- categories (database is the source of truth; CATEGORIES in categories.js mirrors the active ones) ----------
export async function refreshCategories() {
  const rows = await db.all('SELECT name FROM categories WHERE active = 1 ORDER BY sort, id');
  CATEGORIES.splice(0, CATEGORIES.length, ...rows.map((r) => r.name));
}
export async function initCategories() {
  if (!n((await db.get('SELECT COUNT(*) AS c FROM categories'))?.c)) {
    let i = 0;
    for (const name of DEFAULT_CATEGORIES) await db.run('INSERT INTO categories (name, active, sort, created_at) VALUES (?,1,?,?)', name, i++, Date.now());
  }
  await refreshCategories();
}
export async function adminCategories(q) {
  const rows = await db.all(
    `SELECT c.id, c.name, c.active, c.sort,
            (SELECT COUNT(*) FROM auctions a WHERE a.category = c.name AND a.removed = 0 AND a.status = 'active') AS live,
            (SELECT COUNT(*) FROM auctions a WHERE a.category = c.name) AS total
     FROM categories c WHERE lower(c.name) LIKE ? ORDER BY c.sort, c.id`, like(q));
  return rows.map((r) => ({ id: r.id, name: r.name, active: !!n(r.active), live: n(r.live), total: n(r.total) }));
}
const catName = (v) => { const s = clean(v, 40); if (s.length < 2) throw new HttpError(400, 'Category name needs at least 2 characters'); return s; };
export async function addCategory(adminId, name) {
  name = catName(name);
  if (await db.get('SELECT id FROM categories WHERE lower(name) = lower(?)', name)) throw new HttpError(409, 'That category already exists');
  const top = n((await db.get('SELECT MAX(sort) AS m FROM categories'))?.m);
  const id = await db.insert('INSERT INTO categories (name, active, sort, created_at) VALUES (?,1,?,?)', name, top + 1, Date.now());
  await refreshCategories(); await log(adminId, 'Added category', name);
  return { id };
}
export async function editCategory(adminId, id, body) {
  const c = await db.get('SELECT * FROM categories WHERE id = ?', id);
  if (!c) throw new HttpError(404, 'Category not found');
  let name = c.name;
  if (body.name !== undefined && clean(body.name, 40) !== c.name) {
    name = catName(body.name);
    const dup = await db.get('SELECT id FROM categories WHERE lower(name) = lower(?) AND id <> ?', name, id);
    if (dup) throw new HttpError(409, 'That category already exists');
  }
  const active = body.active === undefined ? n(c.active) : body.active ? 1 : 0;
  if (!active && n(c.active) && CATEGORIES.length <= 1) throw new HttpError(400, 'Keep at least one active category');
  await tx(async (t) => {
    await t.run('UPDATE categories SET name = ?, active = ? WHERE id = ?', name, active, id);
    if (name !== c.name) { await t.run('UPDATE auctions SET category = ? WHERE category = ?', name, c.name); await t.run('UPDATE listings SET category = ? WHERE category = ?', name, c.name); await t.run('UPDATE shows SET category = ? WHERE category = ?', name, c.name); }
  });
  await refreshCategories();
  await log(adminId, name !== c.name ? 'Renamed category' : active ? 'Enabled category' : 'Disabled category', name !== c.name ? `${c.name} -> ${name}` : name);
  return { ok: true };
}
export async function deleteCategory(adminId, id) {
  const c = await db.get('SELECT * FROM categories WHERE id = ?', id);
  if (!c) throw new HttpError(404, 'Category not found');
  const used = n((await db.get('SELECT COUNT(*) AS c FROM auctions WHERE category = ?', c.name))?.c);
  if (used) throw new HttpError(409, `${used} listing(s) use this category. Disable it instead.`);
  if (n(c.active) && CATEGORIES.length <= 1) throw new HttpError(400, 'Keep at least one active category');
  await db.run('DELETE FROM categories WHERE id = ?', id);
  await refreshCategories(); await log(adminId, 'Deleted category', c.name);
  return { ok: true };
}

// ---------- order state ----------
const STATE = `(CASE WHEN o.refunded_at IS NOT NULL THEN 'refunded' WHEN o.status = 'pending_payment' THEN 'pending' WHEN o.status = 'delivered' THEN 'delivered' WHEN o.status = 'shipped' THEN 'shipped' ELSE 'paid' END)`;
const ORDER_FROM = `FROM orders o JOIN users b ON b.id = o.user_id JOIN auctions a ON a.id = o.auction_id JOIN users s ON s.id = a.seller_id`;
const orderRow = (r, pct) => {
  const amount = n(r.price) * n(r.qty || 1);
  const fee = r.state === 'pending' ? 0 : Math.round((amount * pct) / 100);
  return { id: r.id, auctionId: r.auction_id, title: r.title, kind: r.kind, qty: n(r.qty || 1), amount, fee, payout: amount - fee, state: r.state, at: n(r.at), paidAt: r.paid_at ? n(r.paid_at) : null, buyer: r.buyer, buyerId: r.buyer_id, seller: r.seller, sellerId: r.seller_id, imageUrl: r.image_url };
};
const ORDER_COLS = `o.id, o.auction_id, o.title, o.kind, o.qty, o.price, o.image_url, o.created_at AS "at", o.paid_at, ${STATE} AS state, b.username AS buyer, b.id AS buyer_id, s.username AS seller, s.id AS seller_id`;

export async function adminOrderList(q) {
  const p = pg(q), pct = await feePct();
  const w = ['(lower(o.title) LIKE ? OR lower(b.username) LIKE ? OR lower(s.username) LIKE ? OR CAST(o.id AS TEXT) LIKE ?)'], a = [like(q.q), like(q.q), like(q.q), like(q.q)];
  if (['pending', 'paid', 'shipped', 'delivered', 'refunded'].includes(q.status)) w.push(`${STATE} = '${q.status}'`);
  const from = day(q.from), to = day(q.to, true);
  if (from) { w.push('o.created_at >= ?'); a.push(from); }
  if (to) { w.push('o.created_at <= ?'); a.push(to); }
  const total = n((await db.get(`SELECT COUNT(*) AS c ${ORDER_FROM} WHERE ${w.join(' AND ')}`, ...a))?.c);
  const rows = await db.all(`SELECT ${ORDER_COLS} ${ORDER_FROM} WHERE ${w.join(' AND ')} ORDER BY o.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const counts = {};
  for (const r of await db.all(`SELECT ${STATE} AS state, COUNT(*) AS c ${ORDER_FROM} GROUP BY ${STATE}`)) counts[r.state] = n(r.c);
  return { ...paged(rows.map((r) => orderRow(r, pct)), total, p), counts };
}
export async function adminOrderDetail(id) {
  const pct = await feePct();
  const r = await db.get(`SELECT ${ORDER_COLS}, o.status AS raw_status, o.ship_to, o.shipped_at, o.delivered_at, o.refunded_at, o.razorpay_payment_id FROM orders o JOIN users b ON b.id = o.user_id JOIN auctions a ON a.id = o.auction_id JOIN users s ON s.id = a.seller_id WHERE o.id = ?`, id);
  if (!r) throw new HttpError(404, 'Order not found');
  let shipTo = null; try { shipTo = r.ship_to ? JSON.parse(r.ship_to) : null; } catch { /* ignore */ }
  const disputes = await db.all('SELECT id, reason, status, created_at AS "at" FROM disputes WHERE order_id = ? ORDER BY id DESC', id);
  return { ...orderRow(r, pct), shipTo, shippedAt: r.shipped_at ? n(r.shipped_at) : null, deliveredAt: r.delivered_at ? n(r.delivered_at) : null, refundedAt: r.refunded_at ? n(r.refunded_at) : null, paymentRef: r.razorpay_payment_id || null, simulated: r.raw_status === 'paid_simulated', disputes: disputes.map((d) => ({ ...d, at: n(d.at) })) };
}
export async function adminSetShipping(adminId, id, step) {
  return tx(async (t) => {
    const o = await t.get('SELECT * FROM orders WHERE id = ? FOR UPDATE', id);
    if (!o) throw new HttpError(404, 'Order not found');
    if (o.refunded_at) throw new HttpError(409, 'This order was refunded');
    const now = Date.now();
    if (step === 'ship') {
      if (!['paid', 'paid_simulated'].includes(o.status)) throw new HttpError(409, o.status === 'pending_payment' ? 'The buyer has not paid yet' : 'Already shipped');
      await t.run("UPDATE orders SET status = 'shipped', shipped_at = ? WHERE id = ?", now, id);
      await notify(t, o.user_id, 'shipped', `Your order ${o.title} has been shipped.`, { auctionId: o.auction_id, orderId: id });
    } else {
      if (o.status !== 'shipped') throw new HttpError(409, 'Mark the order as shipped first');
      await t.run("UPDATE orders SET status = 'delivered', delivered_at = ? WHERE id = ?", now, id);
      await notify(t, o.user_id, 'delivered', `Your order ${o.title} was delivered.`, { auctionId: o.auction_id, orderId: id });
    }
    await t.run('INSERT INTO admin_log (admin_id, action, target, at) VALUES (?,?,?,?)', adminId, step === 'ship' ? 'Marked order shipped' : 'Marked order delivered', `#${id} ${o.title}`, now);
    return { ok: true };
  });
}
// Refund: money back to the buyer. Only paid orders; fixed-price stock goes back on the shelf.
async function refundOrder(t, adminId, id, why) {
  const o = await t.get('SELECT o.*, a.seller_id AS seller_id FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE o.id = ? FOR UPDATE OF o', id);
  if (!o) throw new HttpError(404, 'Order not found');
  if (o.refunded_at) throw new HttpError(409, 'Already refunded');
  if (o.status === 'pending_payment') throw new HttpError(409, 'Nothing was paid on this order');
  const now = Date.now(), amount = n(o.price) * n(o.qty || 1);
  await t.run('UPDATE orders SET refunded_at = ? WHERE id = ?', now, id);
  if (o.kind === 'fixed') await t.run('UPDATE auctions SET stock = COALESCE(stock, 0) + ? WHERE id = ?', n(o.qty || 1), o.auction_id);
  await notify(t, o.user_id, 'refund', `${rupees(amount)} was refunded for ${o.title}.${why ? ' ' + why : ''}`, { auctionId: o.auction_id, orderId: id });
  await notify(t, o.seller_id, 'refund', `Order #${id} (${o.title}) was refunded to the buyer.`, { auctionId: o.auction_id, orderId: id });
  await t.run('INSERT INTO admin_log (admin_id, action, target, at) VALUES (?,?,?,?)', adminId, 'Refunded order', `#${id} ${rupees(amount)}`, now);
  return { amount };
}
export const adminRefund = (adminId, id) => tx((t) => refundOrder(t, adminId, id, ''));

// ---------- transactions & revenue (derived from orders; a refund is its own row) ----------
export async function adminTransactions(q) {
  const p = pg(q), pct = await feePct();
  const type = ['sale', 'refund'].includes(q.type) ? q.type : 'all';
  const w = ["o.status <> 'pending_payment'", '(lower(o.title) LIKE ? OR lower(b.username) LIKE ? OR lower(s.username) LIKE ?)'], a = [like(q.q), like(q.q), like(q.q)];
  const from = day(q.from), to = day(q.to, true);
  const ts = type === 'refund' ? 'o.refunded_at' : 'COALESCE(o.paid_at, o.created_at)';
  if (type === 'refund') w.push('o.refunded_at IS NOT NULL');
  if (from) { w.push(`${ts} >= ?`); a.push(from); }
  if (to) { w.push(`${ts} <= ?`); a.push(to); }
  const W = w.join(' AND ');
  const sales = await db.all(`SELECT o.id, o.title, o.qty, o.price, o.refunded_at, COALESCE(o.paid_at, o.created_at) AS ts, b.username AS buyer, s.username AS seller ${ORDER_FROM} WHERE ${W}`, ...a);
  const all = [];
  for (const r of sales) {
    const amt = n(r.price) * n(r.qty || 1), fee = Math.round((amt * pct) / 100);
    if (type !== 'refund') all.push({ key: `s${r.id}`, id: r.id, type: 'sale', title: r.title, buyer: r.buyer, seller: r.seller, amount: amt, fee, at: n(r.ts), refunded: !!r.refunded_at });
    if (r.refunded_at && type !== 'sale') all.push({ key: `r${r.id}`, id: r.id, type: 'refund', title: r.title, buyer: r.buyer, seller: r.seller, amount: -amt, fee: -fee, at: n(r.refunded_at), refunded: true });
  }
  all.sort((x, y) => y.at - x.at);
  return paged(all.slice(p.off, p.off + p.per), all.length, p);
}
export async function adminRevenue() {
  const pct = await feePct(), now = Date.now(), d = 86_400_000;
  const rows = await db.all("SELECT o.price, o.qty, o.status, o.refunded_at, COALESCE(o.paid_at, o.created_at) AS ts FROM orders o");
  const amt = (r) => n(r.price) * n(r.qty || 1);
  const paid = rows.filter((r) => r.status !== 'pending_payment');
  const kept = paid.filter((r) => !r.refunded_at), refunded = paid.filter((r) => r.refunded_at);
  const sum = (l) => l.reduce((s, r) => s + amt(r), 0);
  const fee = (l) => l.reduce((s, r) => s + Math.round((amt(r) * pct) / 100), 0);
  const days = Array.from({ length: 14 }, (_, i) => {
    const st = new Date(now - (13 - i) * d); st.setHours(0, 0, 0, 0);
    const f = st.getTime(), l = kept.filter((r) => n(r.ts) >= f && n(r.ts) < f + d);
    return { label: st.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), gross: sum(l), fee: fee(l), orders: l.length };
  });
  const bycat = await db.all(`SELECT a.category AS name, COUNT(*) AS orders, SUM(o.price * o.qty) AS gross FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE o.status <> 'pending_payment' AND o.refunded_at IS NULL GROUP BY a.category ORDER BY gross DESC LIMIT 8`);
  return {
    feePct: pct, gross: sum(kept), fees: fee(kept), payouts: sum(kept) - fee(kept), refunds: sum(refunded), refundCount: refunded.length,
    pending: sum(rows.filter((r) => r.status === 'pending_payment')), pendingCount: rows.filter((r) => r.status === 'pending_payment').length,
    orders: kept.length, days, categories: bycat.map((c) => ({ name: c.name, orders: n(c.orders), gross: n(c.gross) })),
  };
}

// ---------- shipments ----------
const SHIP = `(CASE WHEN o.status = 'shipped' THEN 'shipped' WHEN o.status = 'delivered' THEN 'delivered' WHEN o.ship_to IS NULL THEN 'needs_address' ELSE 'processing' END)`;
export async function adminShipments(q) {
  const p = pg(q);
  const w = ["o.status <> 'pending_payment'", 'o.refunded_at IS NULL', '(lower(o.title) LIKE ? OR lower(b.username) LIKE ? OR lower(s.username) LIKE ?)'], a = [like(q.q), like(q.q), like(q.q)];
  const base = w.join(' AND ');
  if (['needs_address', 'processing', 'shipped', 'delivered'].includes(q.status)) { w.push(`${SHIP} = '${q.status}'`); }
  const W = w.join(' AND ');
  const total = n((await db.get(`SELECT COUNT(*) AS c ${ORDER_FROM} WHERE ${W}`, ...a))?.c);
  const rows = await db.all(`SELECT o.id, o.title, o.qty, o.price, o.ship_to, o.created_at AS "at", o.shipped_at, o.delivered_at, ${SHIP} AS ship, b.username AS buyer, s.username AS seller ${ORDER_FROM} WHERE ${W} ORDER BY o.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const counts = {};
  for (const r of await db.all(`SELECT ${SHIP} AS ship, COUNT(*) AS c ${ORDER_FROM} WHERE ${base} GROUP BY ${SHIP}`, ...a)) counts[r.ship] = n(r.c);
  return {
    ...paged(rows.map((r) => { let to = null; try { to = r.ship_to ? JSON.parse(r.ship_to) : null; } catch { /* ignore */ } return { id: r.id, title: r.title, qty: n(r.qty || 1), amount: n(r.price) * n(r.qty || 1), ship: r.ship, at: n(r.at), shippedAt: r.shipped_at ? n(r.shipped_at) : null, deliveredAt: r.delivered_at ? n(r.delivered_at) : null, buyer: r.buyer, seller: r.seller, city: to ? `${to.city}, ${to.state} ${to.pincode}` : null, to }; }), total, p), counts,
  };
}

// ---------- users ----------
export async function adminUserList(q, isAdminEmail) {
  const p = pg(q);
  const w = ['(lower(u.username) LIKE ? OR lower(u.email) LIKE ?)'], a = [like(q.q), like(q.q)];
  if (q.status === 'suspended') w.push('u.suspended = 1'); else if (q.status === 'active') w.push('u.suspended = 0');
  const from = day(q.from), to = day(q.to, true);
  if (from) { w.push('u.created_at >= ?'); a.push(from); }
  if (to) { w.push('u.created_at <= ?'); a.push(to); }
  const sort = { new: 'u.id DESC', old: 'u.id ASC', name: 'lower(u.username) ASC' }[q.sort] || 'u.id DESC';
  const total = n((await db.get(`SELECT COUNT(*) AS c FROM users u WHERE ${w.join(' AND ')}`, ...a))?.c);
  const rows = await db.all(
    `SELECT u.id, u.username, u.email, u.created_at AS "at", u.suspended,
       (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status <> 'pending_payment') AS bought,
       (SELECT COUNT(*) FROM auctions x WHERE x.seller_id = u.id) AS listings,
       (SELECT COALESCE(SUM(o.price * o.qty), 0) FROM orders o JOIN auctions x ON x.id = o.auction_id WHERE x.seller_id = u.id AND o.status <> 'pending_payment' AND o.refunded_at IS NULL) AS sales
     FROM users u WHERE ${w.join(' AND ')} ORDER BY ${sort} LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const c = async (sql) => n((await db.get(sql))?.c);
  return { ...paged(rows.map((r) => ({ id: r.id, username: r.username, email: r.email, at: n(r.at), suspended: !!n(r.suspended), admin: isAdminEmail(r.email), bought: n(r.bought), listings: n(r.listings), sales: n(r.sales) })), total, p), counts: { all: await c('SELECT COUNT(*) AS c FROM users'), suspended: await c('SELECT COUNT(*) AS c FROM users WHERE suspended = 1') } };
}
export async function adminUserDetail(id, isAdminEmail) {
  const u = await db.get('SELECT id, username, email, created_at AS "at", suspended FROM users WHERE id = ?', id);
  if (!u) throw new HttpError(404, 'User not found');
  const c = async (sql, ...x) => n((await db.get(sql, ...x))?.c);
  const orders = await db.all(`SELECT ${ORDER_COLS} ${ORDER_FROM} WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 10`, id);
  const listings = await db.all(`SELECT a.id, a.title, a.kind, a.status, a.removed, a.current_bid AS price FROM auctions a WHERE a.seller_id = ? ORDER BY a.id DESC LIMIT 10`, id);
  const addr = await db.get('SELECT name, phone, line1, line2, city, state, pincode FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id LIMIT 1', id);
  const pct = await feePct();
  return {
    id: u.id, username: u.username, email: u.email, at: n(u.at), suspended: !!n(u.suspended), admin: isAdminEmail(u.email), address: addr || null,
    stats: {
      bought: await c("SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND status <> 'pending_payment'", id),
      spent: await c("SELECT COALESCE(SUM(price * qty), 0) AS c FROM orders WHERE user_id = ? AND status <> 'pending_payment' AND refunded_at IS NULL", id),
      listings: await c('SELECT COUNT(*) AS c FROM auctions WHERE seller_id = ?', id),
      shows: await c("SELECT COUNT(*) AS c FROM shows WHERE user_id = ? AND status <> 'draft'", id),
      sold: await c("SELECT COUNT(*) AS c FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE a.seller_id = ? AND o.status <> 'pending_payment' AND o.refunded_at IS NULL", id),
      earned: await c("SELECT COALESCE(SUM(o.price * o.qty), 0) AS c FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE a.seller_id = ? AND o.status <> 'pending_payment' AND o.refunded_at IS NULL", id),
      bids: await c('SELECT COUNT(*) AS c FROM bids WHERE user_id = ?', id),
      reportsAgainst: await c("SELECT COUNT(*) AS c FROM reports WHERE kind = 'user' AND target_id = ?", id),
    },
    feePct: pct, orders: orders.map((r) => orderRow(r, pct)), listings: listings.map((l) => ({ ...l, removed: !!n(l.removed), price: n(l.price) })),
  };
}

// ---------- inventory ----------
export async function adminInventory(q) {
  const p = pg(q);
  const w = ['(lower(a.title) LIKE ? OR lower(u.username) LIKE ?)'], a = [like(q.q), like(q.q)];
  if (q.type === 'auction' || q.type === 'fixed') { w.push('a.kind = ?'); a.push(q.type); }
  if (q.status === 'active') w.push("a.removed = 0 AND a.status = 'active'");
  else if (q.status === 'ended') w.push("a.removed = 0 AND a.status = 'ended'");
  else if (q.status === 'removed') w.push('a.removed = 1');
  if (q.category) { w.push('a.category = ?'); a.push(String(q.category)); }
  const W = w.join(' AND ');
  const total = n((await db.get(`SELECT COUNT(*) AS c FROM auctions a JOIN users u ON u.id = a.seller_id WHERE ${W}`, ...a))?.c);
  const rows = await db.all(
    `SELECT a.id, a.title, a.kind, a.status, a.removed, a.category, a.current_bid AS price, a.stock, a.image_url, a.emoji, a.show_id AS "showId", a.created_at AS "at", u.username AS seller, u.id AS "sellerId",
       (SELECT COUNT(*) FROM bids b WHERE b.auction_id = a.id) AS bids
     FROM auctions a JOIN users u ON u.id = a.seller_id WHERE ${W} ORDER BY a.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const c = async (sql) => n((await db.get(sql))?.c);
  return {
    ...paged(rows.map((r) => ({ ...r, removed: !!n(r.removed), price: n(r.price), stock: r.stock == null ? null : n(r.stock), bids: n(r.bids), at: n(r.at) })), total, p),
    counts: { all: await c('SELECT COUNT(*) AS c FROM auctions'), active: await c("SELECT COUNT(*) AS c FROM auctions WHERE removed = 0 AND status = 'active'"), removed: await c('SELECT COUNT(*) AS c FROM auctions WHERE removed = 1'), categories: await c('SELECT COUNT(DISTINCT category) AS c FROM auctions') },
  };
}

// ---------- shows ----------
export async function adminShowList(q) {
  const p = pg(q);
  const w = ["s.status <> 'draft'", '(lower(s.title) LIKE ? OR lower(u.username) LIKE ?)'], a = [like(q.q), like(q.q)];
  if (['live', 'scheduled', 'ended', 'cancelled'].includes(q.status)) { w.push('s.status = ?'); a.push(q.status); }
  const W = w.join(' AND ');
  const total = n((await db.get(`SELECT COUNT(*) AS c FROM shows s JOIN users u ON u.id = s.user_id WHERE ${W}`, ...a))?.c);
  const rows = await db.all(
    `SELECT s.id, s.title, s.status, s.category, s.thumbnail, s.starts_at AS "startsAt", s.started_at AS "startedAt", s.ended_at AS "endedAt", u.username AS host, u.id AS "hostId",
       (SELECT COUNT(*) FROM show_items i WHERE i.show_id = s.id) AS items,
       (SELECT COUNT(*) FROM orders o JOIN auctions x ON x.id = o.auction_id WHERE x.show_id = s.id AND o.status <> 'pending_payment' AND o.refunded_at IS NULL) AS sales,
       (SELECT COALESCE(SUM(o.price * o.qty), 0) FROM orders o JOIN auctions x ON x.id = o.auction_id WHERE x.show_id = s.id AND o.status <> 'pending_payment' AND o.refunded_at IS NULL) AS revenue
     FROM shows s JOIN users u ON u.id = s.user_id WHERE ${W} ORDER BY COALESCE(s.starts_at, s.created_at) DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const counts = { all: 0 };
  for (const r of await db.all("SELECT status, COUNT(*) AS c FROM shows WHERE status <> 'draft' GROUP BY status")) { counts[r.status] = n(r.c); counts.all += n(r.c); }
  return { ...paged(rows.map((r) => ({ ...r, startsAt: r.startsAt ? n(r.startsAt) : null, startedAt: r.startedAt ? n(r.startedAt) : null, endedAt: r.endedAt ? n(r.endedAt) : null, items: n(r.items), sales: n(r.sales), revenue: n(r.revenue) })), total, p), counts };
}
export async function adminShowDetail(id) {
  const s = await db.get(`SELECT s.id, s.title, s.description, s.status, s.category, s.starts_at AS "startsAt", s.started_at AS "startedAt", s.ended_at AS "endedAt", u.username AS host, u.id AS "hostId" FROM shows s JOIN users u ON u.id = s.user_id WHERE s.id = ?`, id);
  if (!s) throw new HttpError(404, 'Show not found');
  const lots = await db.all(`SELECT a.id, a.title, a.kind, a.status, a.removed, a.current_bid AS price, (SELECT COUNT(*) FROM bids b WHERE b.auction_id = a.id) AS bids FROM auctions a WHERE a.show_id = ? ORDER BY a.id`, id);
  const orders = await db.all(`SELECT ${ORDER_COLS} ${ORDER_FROM} WHERE a.show_id = ? ORDER BY o.id DESC LIMIT 20`, id);
  const pct = await feePct();
  return { ...s, startsAt: s.startsAt ? n(s.startsAt) : null, startedAt: s.startedAt ? n(s.startedAt) : null, endedAt: s.endedAt ? n(s.endedAt) : null, lots: lots.map((l) => ({ ...l, removed: !!n(l.removed), price: n(l.price), bids: n(l.bids) })), orders: orders.map((r) => orderRow(r, pct)) };
}

// ---------- disputes (buyer opens one from their order; admin refunds or rejects) ----------
const DISPUTE_REASONS = ['Item not received', 'Not as described', 'Damaged item', 'Wrong item', 'Other'];
export const disputeReasons = DISPUTE_REASONS;
export async function openDispute(userId, orderId, reason, details) {
  if (!DISPUTE_REASONS.includes(reason)) throw new HttpError(400, 'Pick a reason');
  const o = await db.get('SELECT id, user_id, title, status, refunded_at, auction_id FROM orders WHERE id = ?', orderId);
  if (!o || o.user_id !== userId) throw new HttpError(404, 'Order not found');
  if (o.status === 'pending_payment') throw new HttpError(409, 'You can only report a problem on a paid order');
  if (o.refunded_at) throw new HttpError(409, 'This order was already refunded');
  if (await db.get("SELECT id FROM disputes WHERE order_id = ? AND status = 'open'", orderId)) throw new HttpError(409, 'A dispute is already open for this order');
  const id = await db.insert('INSERT INTO disputes (order_id, buyer_id, reason, details, status, created_at) VALUES (?,?,?,?,?,?)', orderId, userId, reason, clean(details, 600), 'open', Date.now());
  const seller = await db.get('SELECT seller_id FROM auctions WHERE id = ?', o.auction_id);
  if (seller) await notify(db, seller.seller_id, 'dispute', `The buyer reported a problem with order #${orderId} (${o.title}): ${reason}.`, { auctionId: o.auction_id, orderId });
  return { id };
}
export async function adminDisputes(q) {
  const p = pg(q);
  const w = ['(lower(b.username) LIKE ? OR lower(o.title) LIKE ? OR lower(s.username) LIKE ?)'], a = [like(q.q), like(q.q), like(q.q)];
  if (['open', 'refunded', 'rejected'].includes(q.status)) { w.push('d.status = ?'); a.push(q.status); }
  const F = 'FROM disputes d JOIN orders o ON o.id = d.order_id JOIN users b ON b.id = d.buyer_id JOIN auctions x ON x.id = o.auction_id JOIN users s ON s.id = x.seller_id';
  const total = n((await db.get(`SELECT COUNT(*) AS c ${F} WHERE ${w.join(' AND ')}`, ...a))?.c);
  const rows = await db.all(`SELECT d.id, d.order_id AS "orderId", d.reason, d.details, d.status, d.note, d.created_at AS "at", d.resolved_at AS "resolvedAt", o.title, o.price * o.qty AS amount, b.username AS buyer, s.username AS seller ${F} WHERE ${w.join(' AND ')} ORDER BY (d.status = 'open') DESC, d.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const counts = { all: 0 };
  for (const r of await db.all('SELECT status, COUNT(*) AS c FROM disputes GROUP BY status')) { counts[r.status] = n(r.c); counts.all += n(r.c); }
  return { ...paged(rows.map((r) => ({ ...r, amount: n(r.amount), at: n(r.at), resolvedAt: r.resolvedAt ? n(r.resolvedAt) : null })), total, p), counts };
}
export async function resolveDispute(adminId, id, action, note) {
  if (!['refund', 'reject'].includes(action)) throw new HttpError(400, 'Choose refund or reject');
  note = clean(note, 400);
  return tx(async (t) => {
    const d = await t.get('SELECT * FROM disputes WHERE id = ? FOR UPDATE', id);
    if (!d) throw new HttpError(404, 'Dispute not found');
    if (d.status !== 'open') throw new HttpError(409, 'This dispute is already resolved');
    const now = Date.now();
    if (action === 'refund') await refundOrder(t, adminId, d.order_id, note);
    else await notify(t, d.buyer_id, 'dispute', `Your dispute on order #${d.order_id} was reviewed and closed without a refund.${note ? ' ' + note : ''}`, { orderId: d.order_id });
    await t.run('UPDATE disputes SET status = ?, resolution = ?, note = ?, resolved_at = ? WHERE id = ?', action === 'refund' ? 'refunded' : 'rejected', action, note, now, id);
    await t.run('INSERT INTO admin_log (admin_id, action, target, at) VALUES (?,?,?,?)', adminId, action === 'refund' ? 'Dispute: refunded' : 'Dispute: rejected', `#${id} order #${d.order_id}`, now);
    return { ok: true };
  });
}

// ---------- reports (any user can report a listing, show or person) ----------
export const REPORT_REASONS = ['Counterfeit or fake', 'Scam or fraud', 'Prohibited item', 'Harassment or abuse', 'Inappropriate content', 'Other'];
const KINDS = ['listing', 'show', 'user', 'post', 'comment', 'message'];
export async function fileReport(userId, kind, targetId, reason, details) {
  if (!KINDS.includes(kind)) throw new HttpError(400, 'Unknown report type');
  if (!REPORT_REASONS.includes(reason)) throw new HttpError(400, 'Pick a reason');
  let evidence = null, owner = null;
  if (kind === 'post') {
    const x = await db.get('SELECT user_id, caption, media_type FROM posts WHERE id = ? AND removed = 0', targetId);
    if (!x) throw new HttpError(404, 'That post no longer exists');
    owner = x.user_id; evidence = x.caption || `(${x.media_type || 'media'} post)`;
  } else if (kind === 'comment') {
    const x = await db.get('SELECT user_id, text FROM post_comments WHERE id = ? AND removed = 0', targetId);
    if (!x) throw new HttpError(404, 'That comment no longer exists');
    owner = x.user_id; evidence = x.text;
  } else if (kind === 'message') {
    const x = await db.get('SELECT from_id, to_id, text FROM messages WHERE id = ?', targetId);
    if (!x || x.to_id !== userId) throw new HttpError(404, 'You can only report messages sent to you');
    owner = x.from_id; evidence = x.text;
  } else {
    const table = { listing: 'auctions', show: 'shows', user: 'users' }[kind];
    if (!(await db.get(`SELECT id FROM ${table} WHERE id = ?`, targetId))) throw new HttpError(404, 'That item no longer exists');
  }
  if (kind === 'user' && targetId === userId) throw new HttpError(400, 'You can’t report yourself');
  if (owner === userId) throw new HttpError(400, 'You can’t report your own ' + kind);
  if (await db.get("SELECT id FROM reports WHERE reporter_id = ? AND kind = ? AND target_id = ? AND status = 'open'", userId, kind, targetId)) throw new HttpError(409, 'You already reported this. We’re reviewing it.');
  return { id: await db.insert('INSERT INTO reports (reporter_id, kind, target_id, reason, details, status, created_at, evidence, owner_id) VALUES (?,?,?,?,?,?,?,?,?)', userId, kind, targetId, reason, clean(details, 600), 'open', Date.now(), evidence && evidence.slice(0, 600), owner) };
}
async function targetLabel(kind, id, evidence) {
  if (kind === 'post' || kind === 'comment' || kind === 'message') {
    const live = kind === 'post' ? await db.get('SELECT removed FROM posts WHERE id = ?', id)
      : kind === 'comment' ? await db.get('SELECT removed FROM post_comments WHERE id = ?', id) : await db.get('SELECT 0 AS removed FROM messages WHERE id = ?', id);
    const t = (evidence || '').replace(/\s+/g, ' ');
    return { label: t.length > 80 ? t.slice(0, 80) + '…' : t || '(no text)', gone: !live || !!n(live.removed) };
  }
  const r = kind === 'listing' ? await db.get('SELECT title AS label, removed FROM auctions WHERE id = ?', id)
    : kind === 'show' ? await db.get('SELECT title AS label FROM shows WHERE id = ?', id)
      : await db.get('SELECT username AS label FROM users WHERE id = ?', id);
  return r ? { label: kind === 'user' ? '@' + r.label : r.label, gone: !!n(r.removed) } : { label: '(deleted)', gone: true };
}
export const REPORT_OWNER = "(CASE r.kind WHEN 'user' THEN r.target_id WHEN 'listing' THEN (SELECT x.seller_id FROM auctions x WHERE x.id = r.target_id) WHEN 'show' THEN (SELECT x.user_id FROM shows x WHERE x.id = r.target_id) ELSE r.owner_id END)";
export async function adminReports(q) {
  const p = pg(q);
  const w = ['(lower(r.reason) LIKE ? OR lower(u.username) LIKE ?)'], a = [like(q.q), like(q.q)];
  if (['open', 'actioned', 'dismissed'].includes(q.status)) { w.push('r.status = ?'); a.push(q.status); }
  if (KINDS.includes(q.kind)) { w.push('r.kind = ?'); a.push(q.kind); }
  if (n(q.uid)) { w.push(`${REPORT_OWNER} = ?`); a.push(n(q.uid)); } // only reports about this account (the account itself, its listings, its shows)
  const F = 'FROM reports r JOIN users u ON u.id = r.reporter_id';
  const total = n((await db.get(`SELECT COUNT(*) AS c ${F} WHERE ${w.join(' AND ')}`, ...a))?.c);
  const rows = await db.all(`SELECT r.id, r.kind, r.target_id AS "targetId", r.reason, r.details, r.evidence, r.status, r.note, r.created_at AS "at", u.username AS reporter ${F} WHERE ${w.join(' AND ')} ORDER BY (r.status = 'open') DESC, r.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const out = [];
  for (const r of rows) out.push({ ...r, at: n(r.at), target: await targetLabel(r.kind, r.targetId, r.evidence) });
  const counts = { all: 0 };
  for (const r of await db.all('SELECT status, COUNT(*) AS c FROM reports GROUP BY status')) { counts[r.status] = n(r.c); counts.all += n(r.c); }
  return { ...paged(out, total, p), counts };
}
// returns what the caller must broadcast (closed lots) so the sockets can be told
export async function resolveReport(adminId, id, action, note, helpers) {
  if (!['dismiss', 'takedown', 'suspend'].includes(action)) throw new HttpError(400, 'Unknown action');
  const r = await db.get('SELECT * FROM reports WHERE id = ?', id);
  if (!r) throw new HttpError(404, 'Report not found');
  if (r.status !== 'open') throw new HttpError(409, 'This report is already closed');
  let result = { ok: true, closed: [] };
  if (action === 'takedown') {
    if (r.kind === 'listing') { await helpers.removeAuction(adminId, r.target_id); result.closed = [r.target_id]; }
    else if (r.kind === 'show') { const x = await helpers.takedownShow(adminId, r.target_id); result.closed = x.closed; result.showId = r.target_id; }
    else if (r.kind === 'post' || r.kind === 'comment') {
      const table = r.kind === 'post' ? 'posts' : 'post_comments';
      const x = await db.get(`SELECT user_id FROM ${table} WHERE id = ? AND removed = 0`, r.target_id);
      if (!x) throw new HttpError(409, 'Already removed');
      await db.run(`UPDATE ${table} SET removed = 1 WHERE id = ?`, r.target_id);
      await notify(db, x.user_id, 'moderation', `Your ${r.kind} was removed because it broke our community rules.`);
    } else throw new HttpError(400, 'Messages can’t be taken down. Suspend the sender instead.');
  } else if (action === 'suspend') {
    let uid = r.target_id;
    if (r.kind === 'listing') uid = (await db.get('SELECT seller_id AS u FROM auctions WHERE id = ?', r.target_id))?.u;
    if (r.kind === 'show') uid = (await db.get('SELECT user_id AS u FROM shows WHERE id = ?', r.target_id))?.u;
    if (['post', 'comment', 'message'].includes(r.kind)) uid = r.owner_id;
    if (!uid) throw new HttpError(404, 'The account no longer exists');
    const x = await helpers.setSuspended(adminId, uid, true);
    result = { ok: true, closed: x.closed, suspended: uid };
  }
  const status = action === 'dismiss' ? 'dismissed' : 'actioned';
  await db.run('UPDATE reports SET status = ?, note = ?, resolved_at = ? WHERE id = ?', status, clean(note, 400), Date.now(), id);
  await log(adminId, action === 'dismiss' ? 'Dismissed report' : action === 'takedown' ? 'Report: took down' : 'Report: suspended', `#${id} ${r.kind} #${r.target_id}`);
  return result;
}

// ---------- chat flags (live-chat messages that push buyers off the platform) ----------
const STRONG = /\b(whats\s?app|telegram|g\s?pay|google\s?pay|phone\s?pe|paytm|upi|bhim|bank\s?transfer|pay\s?outside|outside the app)\b/i;
const WEAK = /\b(insta(gram)?|snap\s?chat|call me|text me|dm me|contact me)\b/i;
export async function scanChat(text) {
  const reasons = []; let score = 0;
  if (/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/.test(text) || /\b[6-9]\d{4}[\s-]\d{5}\b/.test(text)) { score += 60; reasons.push('Phone number'); }
  if (/[a-z0-9._%+-]+\s?(@|\(at\))\s?[a-z0-9-]+\.[a-z]{2,}/i.test(text)) { score += 60; reasons.push('Email address'); }
  const allowed = ((await getSettings()).chat_domains || '').split(',').map((s) => s.trim()).filter(Boolean);
  const links = text.match(/(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+\.(?:com|in|me|io|app|net|org|link|co)\b[^\s]*/gi) || [];
  if (links.some((l) => !allowed.some((d) => l.toLowerCase().includes(d)))) { score += 50; reasons.push('External link'); }
  if (STRONG.test(text)) { score += 50; reasons.push('Other app or payment'); } else if (WEAK.test(text)) { score += 30; reasons.push('Other app or payment'); }
  return { score: Math.min(100, score), reasons };
}
export async function checkChat(userId, auctionId, text) {
  const { score, reasons } = await scanChat(text);
  const s = await getSettings();
  if (score < Number(s.chat_threshold) || !reasons.length) return { flagged: false };
  const hidden = s.chat_hide === '1';
  await db.insert('INSERT INTO chat_flags (auction_id, user_id, text, reasons, score, status, hidden, created_at) VALUES (?,?,?,?,?,?,?,?)', auctionId, userId, text, reasons.join(', '), score, 'new', hidden ? 1 : 0, Date.now());
  return { flagged: true, hidden };
}
export async function adminFlags(q) {
  const p = pg(q);
  const w = ['(lower(f.text) LIKE ? OR lower(u.username) LIKE ?)'], a = [like(q.q), like(q.q)];
  if (['new', 'reviewed', 'dismissed'].includes(q.status)) { w.push('f.status = ?'); a.push(q.status); }
  if (q.reason) { w.push('f.reasons LIKE ?'); a.push(`%${String(q.reason).replace(/[%_]/g, '')}%`); }
  const F = 'FROM chat_flags f JOIN users u ON u.id = f.user_id LEFT JOIN auctions x ON x.id = f.auction_id';
  const total = n((await db.get(`SELECT COUNT(*) AS c ${F} WHERE ${w.join(' AND ')}`, ...a))?.c);
  const rows = await db.all(`SELECT f.id, f.text, f.reasons, f.score, f.status, f.hidden, f.created_at AS "at", f.auction_id AS "auctionId", f.user_id AS "userId", u.username, x.title AS lot ${F} WHERE ${w.join(' AND ')} ORDER BY (f.status = 'new') DESC, f.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const counts = { new: 0, reviewed: 0, dismissed: 0 };
  for (const r of await db.all('SELECT status, COUNT(*) AS c FROM chat_flags GROUP BY status')) counts[r.status] = n(r.c);
  return { ...paged(rows.map((r) => ({ ...r, hidden: !!n(r.hidden), at: n(r.at), score: n(r.score) })), total, p), counts, settings: await getSettings() };
}
export async function reviewFlag(adminId, id, status) {
  if (!['reviewed', 'dismissed', 'new'].includes(status)) throw new HttpError(400, 'Unknown status');
  const r = await db.run('UPDATE chat_flags SET status = ? WHERE id = ?', status, id);
  if (!r.changes) throw new HttpError(404, 'Flag not found');
  await log(adminId, `Chat flag ${status}`, `#${id}`);
  return { ok: true };
}

// ---------- dashboard extras ----------
export async function dashboardExtras() {
  const pct = await feePct();
  const recentUsers = await db.all('SELECT id, username, email, created_at AS "at", suspended FROM users ORDER BY id DESC LIMIT 6');
  const recentShows = await db.all("SELECT s.id, s.title, s.status, s.starts_at AS \"startsAt\", u.username AS host FROM shows s JOIN users u ON u.id = s.user_id WHERE s.status <> 'draft' ORDER BY s.id DESC LIMIT 6");
  const recentOrders = await db.all(`SELECT ${ORDER_COLS} ${ORDER_FROM} ORDER BY o.id DESC LIMIT 6`);
  const c = async (sql) => n((await db.get(sql))?.c);
  return {
    recentUsers: recentUsers.map((u) => ({ ...u, at: n(u.at), suspended: !!n(u.suspended) })),
    recentShows: recentShows.map((s) => ({ ...s, startsAt: s.startsAt ? n(s.startsAt) : null })),
    recentOrders: recentOrders.map((r) => orderRow(r, pct)),
    open: { risk: await c("SELECT COUNT(*) AS c FROM listing_risk WHERE status = 'open' AND level = 'high'"), disputes: await c("SELECT COUNT(*) AS c FROM disputes WHERE status = 'open'"), reports: await c("SELECT COUNT(*) AS c FROM reports WHERE status = 'open'"), flags: await c("SELECT COUNT(*) AS c FROM chat_flags WHERE status = 'new'"), approvals: await c("SELECT COUNT(*) AS c FROM users WHERE seller_status = 'pending'"), messages: await c("SELECT COUNT(*) AS c FROM contact_messages WHERE status = 'new'"), needsShipping: await c("SELECT COUNT(*) AS c FROM orders o WHERE o.status IN ('paid','paid_simulated') AND o.refunded_at IS NULL") },
  };
}
