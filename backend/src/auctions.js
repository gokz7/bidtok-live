import { db, tx } from './db.js';

export const SNIPE_MS = 10_000; // a valid bid with <= 10s left resets the clock to 10s

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const paddle = (id) => '#' + String(id).padStart(3, '0');

const SELECT = `
  SELECT a.*, s.username AS seller_name, h.username AS top_bidder,
         (SELECT COUNT(*) FROM bids b WHERE b.auction_id = a.id) AS bid_count
  FROM auctions a
  JOIN users s ON s.id = a.seller_id
  LEFT JOIN users h ON h.id = a.highest_bidder_id`;

export const getAuction = (id) => db.prepare(SELECT + ' WHERE a.id = ?').get(id);

export const listAuctions = () =>
  db.prepare(SELECT + " ORDER BY (a.status = 'active') DESC, a.created_at DESC, a.id ASC LIMIT 40").all();

export function recentBids(auctionId, limit = 20) {
  return db
    .prepare(
      `SELECT b.id, b.amount, b.created_at AS at, b.user_id AS userId, u.username
       FROM bids b JOIN users u ON u.id = b.user_id
       WHERE b.auction_id = ? ORDER BY b.id DESC LIMIT ?`
    )
    .all(auctionId, limit)
    .map((b) => ({ ...b, paddle: paddle(b.userId) }));
}

export function recentChat(auctionId, limit = 50) {
  return db
    .prepare(
      `SELECT c.id, c.text, c.created_at AS at, c.user_id AS userId, u.username
       FROM chat_messages c JOIN users u ON u.id = c.user_id
       WHERE c.auction_id = ? ORDER BY c.id DESC LIMIT ?`
    )
    .all(auctionId, limit)
    .reverse()
    .map((m) => ({ ...m, paddle: paddle(m.userId) }));
}

export function addChat(auctionId, userId, text) {
  const at = Date.now();
  const info = db
    .prepare('INSERT INTO chat_messages (auction_id, user_id, text, created_at) VALUES (?,?,?,?)')
    .run(auctionId, userId, text, at);
  const u = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
  return { id: Number(info.lastInsertRowid), text, at, userId, username: u.username, paddle: paddle(userId) };
}

function createOrder(a, userId, price) {
  const seller = db.prepare('SELECT username FROM users WHERE id = ?').get(a.seller_id);
  // INSERT OR IGNORE + UNIQUE(auction_id) => never two orders for one auction.
  db.prepare(
    `INSERT OR IGNORE INTO orders (user_id, auction_id, title, emoji, image_url, seller_name, price, status, created_at)
     VALUES (?,?,?,?,?,?,?, 'pending_payment', ?)`
  ).run(userId, a.id, a.title, a.emoji, a.image_url ?? null, seller.username, price, Date.now());
}

export function createAuction(sellerId, f) {
  const now = Date.now();
  const info = db
    .prepare(
      `INSERT INTO auctions (seller_id, title, subtitle, emoji, category, item_condition, size,
         start_price, buy_now_price, min_increment, current_bid, ends_at, status, created_at, image_url, video_url)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?, ?, ?)`
    )
    .run(
      sellerId, f.title, f.subtitle ?? null, f.emoji, f.category, f.condition ?? null, f.size ?? null,
      f.startPrice, f.buyNowPrice ?? null, f.minIncrement, f.startPrice, now + f.durationSec * 1000, now,
      f.imageUrl ?? null, f.videoUrl ?? null
    );
  return Number(info.lastInsertRowid);
}

// ---- THE important function -------------------------------------------------------------
// Everything (read current state, validate, write bid, update auction) happens inside ONE
// write transaction using SERVER time. Two simultaneous bids are serialised: the second one
// sees the first one's result and is rejected if it is no longer high enough.
export function placeBid(auctionId, userId, amount) {
  return tx(() => {
    const a = db.prepare('SELECT * FROM auctions WHERE id = ?').get(auctionId);
    if (!a) throw new HttpError(404, 'Auction not found');
    const now = Date.now();
    if (a.status !== 'active' || now >= a.ends_at) throw new HttpError(409, 'This auction has ended');
    if (a.seller_id === userId) throw new HttpError(403, "You can't bid on your own lot");
    if (a.highest_bidder_id === userId) throw new HttpError(409, "You're already the highest bidder");
    if (!Number.isInteger(amount)) throw new HttpError(400, 'Bid must be a whole number');
    const min = a.current_bid + a.min_increment;
    if (amount < min) throw new HttpError(409, `Bid too low. Minimum is ₹${min.toLocaleString('en-IN')}`);
    if (a.buy_now_price && amount >= a.buy_now_price) {
      throw new HttpError(409, `At ₹${a.buy_now_price.toLocaleString('en-IN')} or more, use Buy Now instead`);
    }
    const extended = a.ends_at - now <= SNIPE_MS;
    const endsAt = extended ? now + SNIPE_MS : a.ends_at;
    db.prepare('INSERT INTO bids (auction_id, user_id, amount, created_at) VALUES (?,?,?,?)').run(
      auctionId, userId, amount, now
    );
    db.prepare('UPDATE auctions SET current_bid = ?, highest_bidder_id = ?, ends_at = ? WHERE id = ?').run(
      amount, userId, endsAt, auctionId
    );
    return { extended, bidAt: now };
  });
}

export function buyNow(auctionId, userId) {
  return tx(() => {
    const a = db.prepare('SELECT * FROM auctions WHERE id = ?').get(auctionId);
    if (!a) throw new HttpError(404, 'Auction not found');
    const now = Date.now();
    if (a.status !== 'active' || now >= a.ends_at) throw new HttpError(409, 'This auction has ended');
    if (a.seller_id === userId) throw new HttpError(403, "You can't buy your own lot");
    if (!a.buy_now_price) throw new HttpError(409, 'Buy Now is not available for this lot');
    db.prepare('INSERT INTO bids (auction_id, user_id, amount, created_at) VALUES (?,?,?,?)').run(
      auctionId, userId, a.buy_now_price, now
    );
    db.prepare(
      "UPDATE auctions SET status = 'ended', current_bid = ?, highest_bidder_id = ?, ends_at = ? WHERE id = ?"
    ).run(a.buy_now_price, userId, now, auctionId);
    createOrder(a, userId, a.buy_now_price);
    return { price: a.buy_now_price };
  });
}

// Called every second by the server. Ends expired auctions and creates the winner's order.
// Safe against double processing: status is re-checked inside the write transaction,
// and orders.auction_id is UNIQUE.
export function closeExpired() {
  const due = db.prepare("SELECT id FROM auctions WHERE status = 'active' AND ends_at <= ? LIMIT 1").get(Date.now());
  if (!due) return [];
  return tx(() => {
    const rows = db.prepare("SELECT * FROM auctions WHERE status = 'active' AND ends_at <= ?").all(Date.now());
    for (const a of rows) {
      db.prepare("UPDATE auctions SET status = 'ended' WHERE id = ? AND status = 'active'").run(a.id);
      if (a.highest_bidder_id) createOrder(a, a.highest_bidder_id, a.current_bid);
    }
    return rows.map((a) => a.id);
  });
}

export const ordersFor = (userId) =>
  db
    .prepare(
      `SELECT id, auction_id AS auctionId, title, emoji, image_url AS imageUrl, seller_name AS sellerName,
              price, status, created_at AS at
       FROM orders WHERE user_id = ? ORDER BY id DESC`
    )
    .all(userId);
