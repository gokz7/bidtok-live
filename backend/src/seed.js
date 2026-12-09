import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';

const PASSWORD = 'demo1234';

const USERS = [
  ['kicksvaultla', 'seller@demo.com', 'seller'],
  ['pokepullslive', 'pokepulls@demo.com', 'seller'],
  ['pixellabtech', 'pixellab@demo.com', 'seller'],
  ['archivethreads', 'archive@demo.com', 'seller'],
  ['collector_pro', 'buyer1@demo.com', 'buyer'],
  ['sneakerhead_99', 'buyer2@demo.com', 'buyer'],
];

// [sellerEmail, title, subtitle, emoji, category, condition, size, start, buyNow, increment, minutes]  (prices in rupees)
const LOTS = [
  ['seller@demo.com', 'Air Jordan 1 Retro High OG "Chicago"', 'GRAIL SNEAKER VAULT \u{1F525} \u20b91 STARTS!', '\u{1F45F}', 'Sneakers', 'Deadstock', 'UK 9', 15000, 28000, 500, 45],
  ['pokepulls@demo.com', 'PSA 9 Holo Charizard Base Set', '1st Edition Holographic Slab Pulls \u2728', '\u{1F409}', 'Collectibles', 'PSA 9', null, 34000, 55000, 1000, 60],
  ['pixellab@demo.com', 'Modded Game Boy Advance SP IPS V5', 'Retro Handhelds & Rare Tech Drops \u{1F3AE}', '\u{1F47E}', 'Tech', 'Refurbished', null, 9500, 16000, 500, 90],
  ['archive@demo.com', '1994 Carhartt Detroit Jacket Moss Green', '90s Vintage Streetwear Archive', '\u{1F9E5}', 'Fashion', 'Vintage', 'L', 7900, 13500, 500, 120],
];

const POSTS = [
  [0, 'Chicago Lost & Found just landed \u{1F45F} Going live now, bidding starts at \u20b915,000.'],
  [1, 'Slab pull night. PSA 9 Charizard is up next \u2728'],
  [2, 'IPS V5 mod finished. Handheld heaven \u{1F3AE}'],
  [3, '90s Carhartt drop, moss green, size L \u{1F9E5}'],
];

export function seed({ reset = false } = {}) {
  if (reset) {
    db.exec(`DELETE FROM chat_messages; DELETE FROM orders; DELETE FROM bids; DELETE FROM post_comments; DELETE FROM post_likes; DELETE FROM posts; DELETE FROM follows; DELETE FROM auctions; DELETE FROM users;
             DELETE FROM sqlite_sequence;`);
  }
  const have = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (have > 0) return false;

  const hash = bcrypt.hashSync(PASSWORD, 10);
  const now = Date.now();
  const ids = {};
  for (const [username, email, role] of USERS) {
    const r = db
      .prepare('INSERT INTO users (username, email, password_hash, role, created_at) VALUES (?,?,?,?,?)')
      .run(username, email, hash, role, now);
    ids[email] = Number(r.lastInsertRowid);
  }
  const auctionIds = [];
  LOTS.forEach(([email, title, subtitle, emoji, category, cond, size, start, buyNow, inc, minutes], i) => {
    db.prepare(
      `INSERT INTO auctions (seller_id, title, subtitle, emoji, category, item_condition, size,
         start_price, buy_now_price, min_increment, current_bid, ends_at, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?)`
    ).run(ids[email], title, subtitle, emoji, category, cond, size, start, buyNow, inc, start, now + minutes * 60_000, now - i * 1000);
    auctionIds.push(Number(db.prepare('SELECT last_insert_rowid() AS id').get().id));
  });
  POSTS.forEach(([lotIdx, caption], i) => {
    const sellerId = ids[LOTS[lotIdx][0]];
    db.prepare('INSERT INTO posts (user_id, caption, auction_id, created_at) VALUES (?,?,?,?)').run(
      sellerId, caption, auctionIds[lotIdx], now - (i + 1) * 60_000
    );
  });
  for (const f of ['seller@demo.com', 'pokepulls@demo.com']) {
    db.prepare('INSERT INTO follows (follower_id, following_id) VALUES (?,?)').run(ids['buyer1@demo.com'], ids[f]);
  }
  return true;
}

// `npm run seed` => wipe and re-seed.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seed({ reset: process.argv.includes('--reset') });
  console.log('Seeded. Demo logins (password: demo1234): seller@demo.com, buyer1@demo.com, buyer2@demo.com');
}
