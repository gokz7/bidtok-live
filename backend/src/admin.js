// Admin panel: platform-wide numbers, people, shows, listings, orders, and moderation (suspend / take down).
import { db, tx } from './db.js';
import { HttpError } from './auctions.js';

const ADMINS = new Set(String(process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
export const isAdminEmail = (email) => ADMINS.has(String(email || '').toLowerCase());
export const adminOnly = (req) => { if (!isAdminEmail(req.user?.email)) throw new HttpError(403, 'Admins only'); };

const n = (v) => Number(v || 0);
const like = (q) => `%${String(q || '').trim().toLowerCase().replace(/[%_\\]/g, '')}%`;
const PAID = "status <> 'pending_payment'";

async function log(adminId, action, target) {
  await db.run('INSERT INTO admin_log (admin_id, action, target, at) VALUES (?,?,?,?)', adminId, action, target, Date.now());
}

export async function stats() {
  const now = Date.now(), day = 86_400_000;
  const c = async (sql, ...a) => n((await db.get(sql, ...a))?.c);
  const users = await c('SELECT COUNT(*) AS c FROM users');
  const sellers = await c('SELECT COUNT(DISTINCT seller_id) AS c FROM auctions WHERE removed = 0');
  const orders = await db.all('SELECT price, qty, status, created_at, refunded_at FROM orders');
  const amt = (o) => n(o.price) * n(o.qty || 1);
  const paid = orders.filter((o) => o.status !== 'pending_payment' && !o.refunded_at);
  const sum = (l) => l.reduce((s, o) => s + amt(o), 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const start = new Date(now - (6 - i) * day); start.setHours(0, 0, 0, 0);
    const from = start.getTime(), to = from + day;
    const l = paid.filter((o) => n(o.created_at) >= from && n(o.created_at) < to);
    return { label: start.toLocaleDateString('en-IN', { weekday: 'short' }), orders: l.length, sales: sum(l) };
  });
  const top = await db.all(
    `SELECT u.id, u.username, COUNT(o.id) AS orders, SUM(o.price * o.qty) AS sales
     FROM orders o JOIN auctions a ON a.id = o.auction_id JOIN users u ON u.id = a.seller_id
     WHERE o.status <> 'pending_payment' AND o.refunded_at IS NULL GROUP BY u.id, u.username ORDER BY sales DESC LIMIT 5`
  );
  const recent = await db.all('SELECT l.action, l.target, l.at, u.username AS admin FROM admin_log l LEFT JOIN users u ON u.id = l.admin_id ORDER BY l.id DESC LIMIT 8');
  return {
    users: { total: users, sellers, buyers: await c('SELECT COUNT(DISTINCT user_id) AS c FROM orders'), suspended: await c('SELECT COUNT(*) AS c FROM users WHERE suspended = 1'), newWeek: await c('SELECT COUNT(*) AS c FROM users WHERE created_at > ?', now - 7 * day) },
    shows: { live: await c("SELECT COUNT(*) AS c FROM shows WHERE status = 'live'"), scheduled: await c("SELECT COUNT(*) AS c FROM shows WHERE status = 'scheduled'"), total: await c("SELECT COUNT(*) AS c FROM shows WHERE status <> 'draft'") },
    listings: { auctions: await c("SELECT COUNT(*) AS c FROM auctions WHERE status = 'active' AND kind = 'auction' AND removed = 0"), products: await c("SELECT COUNT(*) AS c FROM auctions WHERE status = 'active' AND kind = 'fixed' AND removed = 0"), streaming: 0, total: await c('SELECT COUNT(*) AS c FROM auctions') },
    bids: await c('SELECT COUNT(*) AS c FROM bids'),
    orders: { total: orders.length, paid: paid.length, refunded: orders.filter((o) => o.refunded_at).length, sales: sum(paid), salesToday: sum(paid.filter((o) => n(o.created_at) > now - day)), pending: orders.filter((o) => o.status === 'pending_payment').length },
    days, top: top.map((t) => ({ id: t.id, username: t.username, orders: n(t.orders), sales: n(t.sales) })), recent: recent.map((r) => ({ ...r, at: n(r.at) })),
  };
}

export async function users(q) {
  const rows = await db.all(
    `SELECT u.id, u.username, u.email, u.role, u.created_at AS "at", u.suspended,
            (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS bought,
            (SELECT COUNT(*) FROM auctions a WHERE a.seller_id = u.id) AS listings,
            (SELECT COALESCE(SUM(o.price * o.qty), 0) FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE a.seller_id = u.id AND o.status <> 'pending_payment') AS sales
     FROM users u WHERE (lower(u.username) LIKE ? OR lower(u.email) LIKE ?) ORDER BY u.id DESC LIMIT 200`,
    like(q), like(q)
  );
  return rows.map((r) => ({ id: r.id, username: r.username, email: r.email, role: r.role, at: n(r.at), suspended: !!n(r.suspended), admin: isAdminEmail(r.email), bought: n(r.bought), listings: n(r.listings), sales: n(r.sales) }));
}

export async function adminShows(q) {
  const rows = await db.all(
    `SELECT s.id, s.title, s.status, s.category, s.starts_at AS "startsAt", u.username AS seller,
            (SELECT COUNT(*) FROM show_items i WHERE i.show_id = s.id) AS items
     FROM shows s JOIN users u ON u.id = s.user_id WHERE s.status <> 'draft' AND (lower(s.title) LIKE ? OR lower(u.username) LIKE ?) ORDER BY s.id DESC LIMIT 200`,
    like(q), like(q)
  );
  return rows.map((r) => ({ ...r, startsAt: r.startsAt ? n(r.startsAt) : null, items: n(r.items) }));
}

export async function adminListings(q) {
  const rows = await db.all(
    `SELECT a.id, a.title, a.kind, a.status, a.removed, a.current_bid AS price, a.stock, u.username AS seller,
            (SELECT COUNT(*) FROM bids b WHERE b.auction_id = a.id) AS bids
     FROM auctions a JOIN users u ON u.id = a.seller_id WHERE a.removed = 0 AND a.status = 'active' AND (lower(a.title) LIKE ? OR lower(u.username) LIKE ?) ORDER BY a.id DESC LIMIT 200`,
    like(q), like(q)
  );
  return rows.map((r) => ({ ...r, removed: !!n(r.removed), bids: n(r.bids), price: n(r.price) }));
}

export async function adminOrders(status) {
  const where = status === 'pending' ? "o.status = 'pending_payment'" : status === 'paid' ? "o.status <> 'pending_payment'" : '1=1';
  const rows = await db.all(
    `SELECT o.id, o.title, o.status, o.price, o.qty, o.created_at AS "at", b.username AS buyer, s.username AS seller
     FROM orders o JOIN users b ON b.id = o.user_id JOIN auctions a ON a.id = o.auction_id JOIN users s ON s.id = a.seller_id
     WHERE ${where} ORDER BY o.id DESC LIMIT 200`
  );
  return rows.map((r) => ({ ...r, amount: n(r.price) * n(r.qty || 1), at: n(r.at) }));
}

// Takes a lot off the platform: hidden from the feed, bidding stops, no winner and no order is created.
export async function removeAuction(adminId, id) {
  const a = await db.get('SELECT id, title, status, removed FROM auctions WHERE id = ?', id);
  if (!a) throw new HttpError(404, 'Listing not found');
  if (a.removed) throw new HttpError(409, 'Already taken down');
  await db.run("UPDATE auctions SET removed = 1, status = 'ended', ends_at = ?, stock = CASE WHEN kind = 'fixed' THEN 0 ELSE stock END, highest_bidder_id = CASE WHEN status = 'active' THEN NULL ELSE highest_bidder_id END WHERE id = ?", Date.now(), id);
  await log(adminId, 'Took down listing', `#${id} ${a.title}`);
  return { ok: true };
}

export async function clearAll(adminId) {
  const lots = await db.all("SELECT id FROM auctions WHERE removed = 0 AND status = 'active'");
  const shows = await db.all("SELECT id FROM shows WHERE status IN ('live','scheduled')");
  await db.run("UPDATE auctions SET removed = 1, status = 'ended', ends_at = ?, stock = CASE WHEN kind = 'fixed' THEN 0 ELSE stock END, highest_bidder_id = NULL WHERE removed = 0 AND status = 'active'", Date.now());
  await db.run("UPDATE shows SET status = 'cancelled', updated_at = ? WHERE status IN ('live','scheduled')", Date.now());
  await log(adminId, 'Removed everything', `${lots.length} listings, ${shows.length} shows`);
  return { ok: true, lots: lots.map((l) => l.id), shows: shows.map((x) => x.id) };
}

export async function takedownShow(adminId, id) {
  const s = await db.get('SELECT id, title, status FROM shows WHERE id = ?', id);
  if (!s) throw new HttpError(404, 'Show not found');
  if (['ended', 'cancelled'].includes(s.status)) throw new HttpError(409, 'This show is already over');
  const lots = await db.all("SELECT id FROM auctions WHERE show_id = ? AND status = 'active'", id);
  await db.run("UPDATE shows SET status = 'cancelled', updated_at = ? WHERE id = ?", Date.now(), id);
  for (const l of lots) await removeAuction(adminId, l.id);
  await log(adminId, 'Took down show', `#${id} ${s.title}`);
  return { ok: true, closed: lots.map((l) => l.id), wasLive: s.status === 'live' };
}

export async function setSuspended(adminId, id, on) {
  const u = await db.get('SELECT id, username, email FROM users WHERE id = ?', id);
  if (!u) throw new HttpError(404, 'User not found');
  if (u.id === adminId) throw new HttpError(400, 'You can’t suspend yourself');
  if (isAdminEmail(u.email)) throw new HttpError(400, 'Admins can’t be suspended');
  await db.run('UPDATE users SET suspended = ? WHERE id = ?', on ? 1 : 0, id);
  const closed = [];
  if (on) {
    // a suspended seller's running lots and shows come down with them
    for (const a of await db.all("SELECT id FROM auctions WHERE seller_id = ? AND status = 'active' AND removed = 0", id)) { await removeAuction(adminId, a.id); closed.push(a.id); }
    await db.run("UPDATE shows SET status = 'cancelled', updated_at = ? WHERE user_id = ? AND status IN ('live','scheduled')", Date.now(), id);
  }
  await log(adminId, on ? 'Suspended user' : 'Reinstated user', `@${u.username}`);
  return { ok: true, closed };
}
