import { bus } from './events.js';
import { db, tx } from './db.js';
import { notify, rupees } from './notify.js';

export const SNIPE_MS = 10_000; // a valid bid with <= 10s left resets the clock to 10s
export const MAX_BID = 100_000_000; // keeps amounts inside a Postgres INTEGER

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const FAR = 4_102_444_800_000; // year 2100: fixed-price products never expire
export const MAX_STOCK = 999;
export const MAX_QTY = 10;

export const paddle = (id) => '#' + String(id).padStart(3, '0');

// Turn a URL/path/socket id into a safe positive integer, or answer 404 (never a database error).
export function toId(v) {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1 || n > 2_147_483_647) throw new HttpError(404, 'Not found');
  return n;
}

const SELECT = `
  SELECT a.*, s.username AS seller_name, h.username AS top_bidder,
         (SELECT COUNT(*) FROM bids b WHERE b.auction_id = a.id) AS bid_count,
         EXISTS (SELECT 1 FROM ai_hosts x WHERE x.auction_id = a.id AND x.enabled = 1) AS ai_on,
         (SELECT AVG(r.rating) FROM reviews r WHERE r.seller_id = a.seller_id) AS seller_rating,
         (SELECT COUNT(*) FROM reviews r WHERE r.seller_id = a.seller_id) AS seller_reviews
  FROM auctions a
  JOIN users s ON s.id = a.seller_id
  LEFT JOIN users h ON h.id = a.highest_bidder_id`;

export const getAuction = (id) => db.get(SELECT + ' WHERE a.id = ?', id);

export const listAuctions = (sellerId = null) =>
  sellerId
    ? db.all(SELECT + " WHERE a.seller_id = ? AND a.removed = 0 ORDER BY (a.status = 'active') DESC, a.created_at DESC, a.id ASC LIMIT 60", sellerId)
    : db.all(SELECT + " WHERE a.removed = 0 ORDER BY (a.status = 'active') DESC, a.created_at DESC, a.id ASC LIMIT 40");

export async function recentBids(auctionId, limit = 20) {
  const rows = await db.all(
    `SELECT b.id, b.amount, b.created_at AS "at", b.user_id AS "userId", u.username
     FROM bids b JOIN users u ON u.id = b.user_id
     WHERE b.auction_id = ? ORDER BY b.id DESC LIMIT ?`,
    auctionId, limit
  );
  return rows.map((b) => ({ ...b, paddle: paddle(b.userId) }));
}

export async function recentChat(auctionId, limit = 50) {
  const rows = await db.all(
    `SELECT c.id, c.text, c.created_at AS "at", c.user_id AS "userId", u.username
     FROM chat_messages c JOIN users u ON u.id = c.user_id
     WHERE c.auction_id = ? ORDER BY c.id DESC LIMIT ?`,
    auctionId, limit
  );
  return rows.reverse().map((m) => ({ ...m, paddle: paddle(m.userId) }));
}

export async function addChat(auctionId, userId, text) {
  const at = Date.now();
  const id = await db.insert('INSERT INTO chat_messages (auction_id, user_id, text, created_at) VALUES (?,?,?,?)', auctionId, userId, text, at);
  const u = await db.get('SELECT username FROM users WHERE id = ?', userId);
  return { id, text, at, userId, username: u.username, paddle: paddle(userId) };
}

// ON CONFLICT DO NOTHING + UNIQUE(auction_id) => never two orders for one auction.
async function createOrder(t, a, userId, price, how = 'won', qty = 1) {
  const fixed = a.kind === 'fixed';
  if (!fixed && (await t.get("SELECT 1 AS x FROM orders WHERE auction_id = ? AND kind = 'auction'", a.id))) return;
  const seller = await t.get('SELECT username FROM users WHERE id = ?', a.seller_id);
  await t.run(
    `INSERT INTO orders (user_id, auction_id, title, emoji, image_url, seller_name, price, status, created_at, kind, qty)
     VALUES (?,?,?,?,?,?,?, 'pending_payment', ?,?,?)
     ${fixed ? '' : 'ON CONFLICT (auction_id) WHERE kind = \'auction\' DO NOTHING'}`,
    userId, a.id, a.title, a.emoji, a.image_url ?? null, seller.username, price, Date.now(), fixed ? 'fixed' : 'auction', qty
  );
  const order = fixed
    ? await t.get('SELECT id FROM orders WHERE user_id = ? AND auction_id = ? ORDER BY id DESC LIMIT 1', userId, a.id)
    : await t.get("SELECT id FROM orders WHERE auction_id = ? AND kind = 'auction'", a.id);
  const buyer = await t.get('SELECT username FROM users WHERE id = ?', userId);
  const refs = { auctionId: a.id, orderId: order?.id };
  const what = qty > 1 ? `${qty} x ${a.title}` : a.title;
  await notify(t, userId, 'won', how === 'won'
    ? `You won ${what} for ${rupees(price)}. Pay now to complete your order.`
    : `You bought ${what} for ${rupees(price)}. Pay now to complete your order.`, refs);
  await notify(t, a.seller_id, 'sold', `@${buyer.username} ${how === 'won' ? 'won' : 'bought'} ${what} for ${rupees(price)}.`, refs);
}

export async function createAuction(sellerId, f) {
  const r = await createAuctionRow(sellerId, f);
  bus.emit('lot:new', typeof r === 'object' && r ? r.id : r); // Genie alerts listen for this
  return r;
}
async function createAuctionRow(sellerId, f) {
  const now = Date.now();
  if (f.kind === 'fixed') {
    return db.insert(
      `INSERT INTO auctions (seller_id, title, subtitle, emoji, category, item_condition, size,
         start_price, buy_now_price, min_increment, current_bid, ends_at, status, created_at, image_url, video_url, kind, stock, color, keywords, good_for)
       VALUES (?,?,?,?,?,?,?,?,?,1,?,?, 'active', ?, ?, ?, 'fixed', ?, ?, ?, ?)`,
      sellerId, f.title, f.subtitle ?? null, f.emoji, f.category, f.condition ?? null, f.size ?? null,
      f.price, f.price, f.price, FAR, now, f.imageUrl ?? null, f.videoUrl ?? null, f.stock, f.color || null, f.keywords || null, f.goodFor || null
    );
  }
  return db.insert(
    `INSERT INTO auctions (seller_id, title, subtitle, emoji, category, item_condition, size,
       start_price, buy_now_price, min_increment, current_bid, ends_at, status, created_at, image_url, video_url, show_id, sudden_death)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?, ?, ?, ?, ?)`,
    sellerId, f.title, f.subtitle ?? null, f.emoji, f.category, f.condition ?? null, f.size ?? null,
    f.startPrice, f.buyNowPrice ?? null, f.minIncrement, f.startPrice, now + f.durationSec * 1000, now,
    f.imageUrl ?? null, f.videoUrl ?? null, f.showId ?? null, f.suddenDeath ? 1 : 0
  );
}

// ---- THE important function -------------------------------------------------------------
// Everything (lock the auction row, validate, write bid, update auction) happens inside ONE
// transaction using SERVER time. "FOR UPDATE" makes a second simultaneous bid wait until the
// first commits, then it re-reads the new current_bid and is rejected if it is no longer high enough.
export function placeBid(auctionId, userId, amount) {
  return tx(async (t) => {
    const a = await t.get('SELECT * FROM auctions WHERE id = ? FOR UPDATE', auctionId);
    if (!a) throw new HttpError(404, 'Auction not found');
    if (a.kind === 'fixed') throw new HttpError(409, 'This is a fixed-price product. Use Buy now.');
    const now = Date.now(); // read AFTER the lock is acquired
    if (a.status !== 'active' || now >= a.ends_at) throw new HttpError(409, 'This auction has ended');
    if (a.seller_id === userId) throw new HttpError(403, "You can't bid on your own lot");
    if (a.highest_bidder_id === userId) throw new HttpError(409, "You're already the highest bidder");
    if (!Number.isInteger(amount)) throw new HttpError(400, 'Bid must be a whole number');
    if (amount > MAX_BID) throw new HttpError(400, 'Bid is too large');
    const min = a.current_bid + a.min_increment;
    if (amount < min) throw new HttpError(409, `Bid too low. Minimum is ₹${min.toLocaleString('en-IN')}`);
    if (a.buy_now_price && amount >= a.buy_now_price) {
      throw new HttpError(409, `At ₹${a.buy_now_price.toLocaleString('en-IN')} or more, use Buy Now instead`);
    }
    const extended = !a.sudden_death && a.ends_at - now <= SNIPE_MS; // Sudden Death: the clock never moves
    const endsAt = extended ? now + SNIPE_MS : a.ends_at;
    await t.run('INSERT INTO bids (auction_id, user_id, amount, created_at) VALUES (?,?,?,?)', auctionId, userId, amount, now);
    await t.run('UPDATE auctions SET current_bid = ?, highest_bidder_id = ?, ends_at = ? WHERE id = ?', amount, userId, endsAt, auctionId);
    if (a.highest_bidder_id && a.highest_bidder_id !== userId) {
      await notify(t, a.highest_bidder_id, 'outbid', `You were outbid on ${a.title}. The bid is now ${rupees(amount)}.`, { auctionId });
    }
    return { extended, bidAt: now };
  });
}

// Fixed-price purchase: lock the product row, check stock, take it off the shelf, create an order.
// Two buyers fighting for the last unit are serialised by FOR UPDATE: the second one sees stock 0.
export function buyFixed(auctionId, userId, qty = 1) {
  const n = Number(qty);
  return tx(async (t) => {
    if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) throw new HttpError(400, `You can buy 1 to ${MAX_QTY} at a time`);
    const a = await t.get('SELECT * FROM auctions WHERE id = ? FOR UPDATE', auctionId);
    if (!a) throw new HttpError(404, 'Product not found');
    if (a.kind !== 'fixed') throw new HttpError(409, 'This is an auction');
    if (a.seller_id === userId) throw new HttpError(403, "You can't buy your own product");
    if (a.status !== 'active' || a.stock < 1) throw new HttpError(409, 'Sold out');
    if (a.stock < n) throw new HttpError(409, `Only ${a.stock} left`);
    const left = a.stock - n;
    await t.run("UPDATE auctions SET stock = ?, status = ? WHERE id = ?", left, left === 0 ? 'ended' : 'active', auctionId);
    const price = a.buy_now_price * n;
    await createOrder(t, a, userId, price, 'bought', n);
    if (left === 0) await notify(t, a.seller_id, 'soldout', `${a.title} is sold out.`, { auctionId });
    return { price, soldOut: left === 0 };
  });
}

// Seller changes stock. 0 takes the product off sale; more stock puts a sold-out product back on sale.
export async function setStock(sellerId, auctionId, stock) {
  const n = Number(stock);
  if (!Number.isInteger(n) || n < 0 || n > MAX_STOCK) throw new HttpError(400, `Stock must be 0 to ${MAX_STOCK}`);
  return tx(async (t) => {
    const a = await t.get('SELECT * FROM auctions WHERE id = ? FOR UPDATE', auctionId);
    if (!a || a.seller_id !== sellerId) throw new HttpError(404, 'Product not found');
    if (a.kind !== 'fixed') throw new HttpError(409, 'Only fixed-price products have stock');
    await t.run('UPDATE auctions SET stock = ?, status = ? WHERE id = ?', n, n === 0 ? 'ended' : 'active', auctionId);
    return { stock: n };
  });
}

export async function buyNow(auctionId, userId, qty = 1) {
  const kind = await db.get('SELECT kind FROM auctions WHERE id = ?', auctionId);
  if (kind?.kind === 'fixed') return buyFixed(auctionId, userId, qty);
  return tx(async (t) => {
    const a = await t.get('SELECT * FROM auctions WHERE id = ? FOR UPDATE', auctionId);
    if (!a) throw new HttpError(404, 'Auction not found');
    const now = Date.now();
    if (a.status !== 'active' || now >= a.ends_at) throw new HttpError(409, 'This auction has ended');
    if (a.seller_id === userId) throw new HttpError(403, "You can't buy your own lot");
    if (!a.buy_now_price) throw new HttpError(409, 'Buy Now is not available for this lot');
    await t.run('INSERT INTO bids (auction_id, user_id, amount, created_at) VALUES (?,?,?,?)', auctionId, userId, a.buy_now_price, now);
    await t.run(
      "UPDATE auctions SET status = 'ended', current_bid = ?, highest_bidder_id = ?, ends_at = ? WHERE id = ?",
      a.buy_now_price, userId, now, auctionId
    );
    await createOrder(t, a, userId, a.buy_now_price, 'bought');
    return { price: a.buy_now_price };
  });
}

// The seller ends a single-lot auction early (End stream). The highest bidder wins at the current bid.
export async function endAuctionNow(userId, auctionId) {
  return tx(async (t) => {
    const a = await t.get('SELECT * FROM auctions WHERE id = ? FOR UPDATE', auctionId);
    if (!a || a.seller_id !== userId) throw new HttpError(404, 'Listing not found');
    if (a.kind !== 'auction') throw new HttpError(409, 'Only auctions can be ended early');
    if (a.show_id) throw new HttpError(409, 'This lot is in a live show. Use End lot in the show console.');
    if (a.status !== 'active') throw new HttpError(409, 'This auction has already ended');
    await t.run("UPDATE auctions SET status = 'ended', ends_at = ? WHERE id = ?", Date.now(), auctionId);
    if (a.highest_bidder_id) await createOrder(t, a, a.highest_bidder_id, a.current_bid);
    return { ok: true, sold: !!a.highest_bidder_id, price: a.current_bid };
  });
}

// Ends expired auctions and creates the winner's order. Safe against double processing:
// rows are locked and re-filtered inside the transaction, and orders.auction_id is UNIQUE.
export async function closeExpired() {
  const due = await db.get("SELECT id FROM auctions WHERE status = 'active' AND kind = 'auction' AND ends_at <= ? LIMIT 1", Date.now());
  if (!due) return [];
  return tx(async (t) => {
    const rows = await t.all("SELECT * FROM auctions WHERE status = 'active' AND kind = 'auction' AND ends_at <= ? FOR UPDATE", Date.now());
    for (const a of rows) {
      await t.run("UPDATE auctions SET status = 'ended' WHERE id = ?", a.id);
      if (a.highest_bidder_id) await createOrder(t, a, a.highest_bidder_id, a.current_bid);
    }
    return rows.map((a) => a.id);
  });
}

// When does the next active auction end? (the server sleeps until then instead of polling every second)
export async function nextEndsAt() {
  const r = await db.get("SELECT MIN(ends_at) AS t FROM auctions WHERE status = 'active' AND kind = 'auction'");
  return r?.t ?? null;
}

export const ordersFor = (userId) =>
  db.all(
    `SELECT id, auction_id AS "auctionId", title, emoji, image_url AS "imageUrl", seller_name AS "sellerName",
            price, qty, status, created_at AS "at", paid_at AS "paidAt", shipped_at AS "shippedAt", delivered_at AS "deliveredAt",
            (SELECT seller_id FROM auctions a WHERE a.id = orders.auction_id) AS "sellerId",
            (SELECT r.rating FROM reviews r WHERE r.order_id = orders.id) AS rating, ship_to, kind, refunded_at AS "refundedAt",
            (SELECT COUNT(*) FROM disputes d WHERE d.order_id = orders.id AND d.status = 'open') AS "openDispute"
     FROM orders WHERE user_id = ? ORDER BY id DESC`,
    userId
  );
