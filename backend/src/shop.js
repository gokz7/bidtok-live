// Shop features: favourites + cart, reviews, order tracking, inbox.
import { db, tx } from './db.js';
import { HttpError, getAuction, buyNow } from './auctions.js';
import { notify, rupees } from './notify.js';

// ---------------- favourites (wish) and cart ----------------
export async function toggleSave(userId, auctionId, kind) {
  if (!['wish', 'cart'].includes(kind)) throw new HttpError(404, 'Not found');
  const a = await db.get('SELECT * FROM auctions WHERE id = ?', auctionId);
  if (!a) throw new HttpError(404, 'Lot not found');
  const has = await db.get('SELECT 1 AS x FROM saves WHERE user_id = ? AND auction_id = ? AND kind = ?', userId, auctionId, kind);
  if (has) {
    await db.run('DELETE FROM saves WHERE user_id = ? AND auction_id = ? AND kind = ?', userId, auctionId, kind);
    return { on: false };
  }
  if (kind === 'cart') {
    if (a.seller_id === userId) throw new HttpError(403, "You can't buy your own lot");
    if (a.status !== 'active') throw new HttpError(409, 'This lot has ended');
    if (!a.buy_now_price) throw new HttpError(409, 'Only lots with a Buy Now price can go in the cart');
  }
  await db.run('INSERT INTO saves (user_id, auction_id, kind, created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING', userId, auctionId, kind, Date.now());
  return { on: true };
}

export async function saveIds(userId) {
  const rows = await db.all('SELECT auction_id AS id, kind FROM saves WHERE user_id = ?', userId);
  // auctions the user won but has not paid for sit in the cart at the price they won it for
  const won = await db.all("SELECT auction_id AS id FROM orders WHERE user_id = ? AND kind = 'auction' AND status = 'pending_payment'", userId);
  const cart = [...new Set([...rows.filter((r) => r.kind === 'cart').map((r) => r.id), ...won.map((r) => r.id)])];
  return { wish: rows.filter((r) => r.kind === 'wish').map((r) => r.id), cart };
}

export async function savedLots(userId, kind) {
  if (!['wish', 'cart'].includes(kind)) throw new HttpError(404, 'Not found');
  const rows = await db.all('SELECT auction_id AS id FROM saves WHERE user_id = ? AND kind = ? ORDER BY created_at DESC', userId, kind);
  return (await Promise.all(rows.map((r) => getAuction(r.id)))).filter(Boolean);
}

// Buys every cart lot with Buy Now. Each purchase is its own safe transaction, so a lot that sold
// out in the meantime fails alone and the rest still go through.
// The buyer drops an order they have not paid for (a won auction or a Buy Now they changed their mind about).
// Products go back into stock. A won auction stays ended; the seller is told and can relist it.
export async function removeUnpaidOrder(userId, orderId) {
  return tx(async (t) => {
    const o = await t.get('SELECT * FROM orders WHERE id = ? AND user_id = ? FOR UPDATE', orderId, userId);
    if (!o) throw new HttpError(404, 'Order not found');
    if (o.status !== 'pending_payment') throw new HttpError(409, 'Only unpaid orders can be removed');
    const a = await t.get('SELECT seller_id, removed, kind FROM auctions WHERE id = ?', o.auction_id);
    const buyer = await t.get('SELECT username FROM users WHERE id = ?', userId);
    await t.run('DELETE FROM orders WHERE id = ?', orderId);
    if (a && o.kind === 'fixed' && !a.removed) await t.run("UPDATE auctions SET stock = COALESCE(stock, 0) + ?, status = 'active' WHERE id = ?", o.qty || 1, o.auction_id);
    if (a) await notify(t, a.seller_id, 'cancelled', `@${buyer.username} removed their unpaid order for ${o.title} (${rupees(o.price)}).`, { auctionId: o.auction_id });
    return { ok: true, kind: o.kind, auctionId: o.auction_id };
  });
}

export async function checkoutCart(userId, onBought) {
  const items = await db.all("SELECT auction_id AS id FROM saves WHERE user_id = ? AND kind = 'cart' ORDER BY created_at", userId);
  const bought = [];
  const failed = [];
  for (const { id } of items) {
    try {
      await buyNow(id, userId);
      bought.push(id);
      await db.run("DELETE FROM saves WHERE user_id = ? AND auction_id = ? AND kind = 'cart'", userId, id);
      onBought?.(id);
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      const a = await db.get('SELECT title FROM auctions WHERE id = ?', id);
      failed.push({ auctionId: id, title: a?.title || 'Lot', reason: e.message });
      if (e.status === 404 || e.status === 409) await db.run("DELETE FROM saves WHERE user_id = ? AND auction_id = ? AND kind = 'cart'", userId, id);
    }
  }
  return { bought, failed };
}

// ---------------- reviews ----------------
const PAID = ['paid', 'paid_simulated', 'shipped', 'delivered'];

export function addReview(userId, orderId, rating, text) {
  const stars = Number(rating);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpError(400, 'Pick a rating from 1 to 5 stars');
  const body = String(text ?? '').trim().slice(0, 300);
  return tx(async (t) => {
    const o = await t.get('SELECT o.*, a.seller_id AS seller_id FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE o.id = ? AND o.user_id = ? FOR UPDATE OF o', orderId, userId);
    if (!o) throw new HttpError(404, 'Order not found');
    if (!PAID.includes(o.status)) throw new HttpError(409, 'You can review an order after you have paid for it');
    if (o.status !== 'delivered' || o.refunded_at) throw new HttpError(409, o.refunded_at ? 'Refunded orders cannot be reviewed' : 'You can review an order once it has been delivered');
    if (await t.get('SELECT 1 AS x FROM reviews WHERE order_id = ?', orderId)) throw new HttpError(409, 'You already reviewed this order');
    await t.run('INSERT INTO reviews (order_id, auction_id, seller_id, buyer_id, rating, text, created_at) VALUES (?,?,?,?,?,?,?)', orderId, o.auction_id, o.seller_id, userId, stars, body, Date.now());
    const me = await t.get('SELECT username FROM users WHERE id = ?', userId);
    await notify(t, o.seller_id, 'review', `@${me.username} left a ${stars}-star review on ${o.title}`, { auctionId: o.auction_id, orderId });
    return { ok: true };
  });
}

export async function reviewsFor(sellerId, viewerId) {
  const s = await db.get('SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE seller_id = ?', sellerId);
  const rows = await db.all(
    `SELECT r.id, r.rating, r.text, r.created_at AS "at", r.buyer_id AS "buyerId", u.username, a.title,
            (SELECT COUNT(*) FROM review_helpful h WHERE h.review_id = r.id) AS helpful,
            EXISTS (SELECT 1 FROM review_helpful h WHERE h.review_id = r.id AND h.user_id = ?) AS mine
     FROM reviews r JOIN users u ON u.id = r.buyer_id JOIN auctions a ON a.id = r.auction_id
     WHERE r.seller_id = ? ORDER BY r.id DESC LIMIT 30`,
    viewerId, sellerId
  );
  return { count: Number(s.n), average: s.n ? Math.round(Number(s.avg) * 10) / 10 : 0, reviews: rows.map((r) => ({ ...r, helpful: Number(r.helpful), mine: !!r.mine })) };
}

export async function toggleHelpful(userId, reviewId) {
  const r = await db.get('SELECT buyer_id FROM reviews WHERE id = ?', reviewId);
  if (!r) throw new HttpError(404, 'Review not found');
  if (r.buyer_id === userId) throw new HttpError(403, "You can't vote on your own review");
  const has = await db.get('SELECT 1 AS x FROM review_helpful WHERE review_id = ? AND user_id = ?', reviewId, userId);
  if (has) await db.run('DELETE FROM review_helpful WHERE review_id = ? AND user_id = ?', reviewId, userId);
  else await db.run('INSERT INTO review_helpful (review_id, user_id) VALUES (?,?) ON CONFLICT DO NOTHING', reviewId, userId);
  const n = await db.get('SELECT COUNT(*) AS n FROM review_helpful WHERE review_id = ?', reviewId);
  return { on: !has, helpful: Number(n.n) };
}

// ---------------- order tracking (seller side) ----------------
export const sellerOrders = (sellerId) =>
  db.all(
    `SELECT o.id, o.auction_id AS "auctionId", o.title, o.emoji, o.image_url AS "imageUrl", o.price, o.qty, o.status,
            o.created_at AS "at", o.paid_at AS "paidAt", o.shipped_at AS "shippedAt", o.delivered_at AS "deliveredAt",
            u.username AS "buyerName", o.ship_to
     FROM orders o JOIN auctions a ON a.id = o.auction_id JOIN users u ON u.id = o.user_id
     WHERE a.seller_id = ? ORDER BY o.id DESC`,
    sellerId
  );

export function setShipping(sellerId, orderId, step) {
  return tx(async (t) => {
    const o = await t.get('SELECT o.*, a.seller_id AS seller_id FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE o.id = ? FOR UPDATE OF o', orderId);
    if (!o || o.seller_id !== sellerId) throw new HttpError(404, 'Order not found');
    if (o.refunded_at) throw new HttpError(409, 'This order was refunded');
    const now = Date.now();
    if (step === 'ship') {
      if (!['paid', 'paid_simulated'].includes(o.status)) throw new HttpError(409, o.status === 'pending_payment' ? 'The buyer has not paid yet' : 'This order is already shipped');
      await t.run("UPDATE orders SET status = 'shipped', shipped_at = ? WHERE id = ?", now, orderId);
      await notify(t, o.user_id, 'shipped', `Your order ${o.title} has been shipped.`, { auctionId: o.auction_id, orderId });
      return { status: 'shipped' };
    }
    if (o.status !== 'shipped') throw new HttpError(409, 'Mark the order as shipped first');
    await t.run("UPDATE orders SET status = 'delivered', delivered_at = ? WHERE id = ?", now, orderId);
    await notify(t, o.user_id, 'delivered', `Your order ${o.title} was delivered. How was it? Leave a review.`, { auctionId: o.auction_id, orderId });
    return { status: 'delivered' };
  });
}

// call after an order becomes paid (any payment path)
export async function notifyPaid(orderId) {
  const o = await db.get('SELECT o.*, a.seller_id AS seller_id FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE o.id = ?', orderId);
  if (!o) return;
  if (await db.get("SELECT 1 AS x FROM notifications WHERE type = 'paid' AND order_id = ?", orderId)) return; // webhook + verify can both fire
  const b = await db.get('SELECT username FROM users WHERE id = ?', o.user_id);
  await notify(db, o.seller_id, 'paid', `Payment received from @${b.username} for ${o.title} (${rupees(o.price)}). Ship it!`, { auctionId: o.auction_id, orderId });
}

// ---------------- inbox ----------------
export async function inbox(userId) {
  const rows = await db.all(
    'SELECT id, type, text, auction_id AS "auctionId", order_id AS "orderId", created_at AS "at", read_at AS "readAt" FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60',
    userId
  );
  return { items: rows.map((r) => ({ ...r, read: !!r.readAt })), unread: await unreadCount(userId) };
}
export const unreadCount = async (userId) => Number((await db.get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', userId)).n);
export const markAllRead = (userId) => db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', Date.now(), userId);

// Activity > Bids: every lot I have bid on, with where I stand now
export async function myBids(userId) {
  const rows = await db.all('SELECT auction_id AS id, MAX(amount) AS mine, MAX(created_at) AS last FROM bids WHERE user_id = ? GROUP BY auction_id ORDER BY last DESC LIMIT 100', userId);
  const out = [];
  for (const r of rows) {
    const a = await getAuction(r.id);
    if (!a) continue;
    const active = a.status === 'active';
    const top = a.highest_bidder_id === userId;
    out.push({ a, mine: Number(r.mine), state: active ? (top ? 'winning' : 'outbid') : top ? 'won' : 'lost' });
  }
  return out;
}
