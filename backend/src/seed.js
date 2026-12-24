import bcrypt from 'bcryptjs';

import { db, tx } from './db.js';

const PASSWORD = 'demo1234';

const USERS = [
  ['kicksvaultla', 'seller@demo.com', 'seller'],
  ['pokepullslive', 'pokepulls@demo.com', 'seller'],
  ['pixellabtech', 'pixellab@demo.com', 'seller'],
  ['archivethreads', 'archive@demo.com', 'seller'],
  ['timepiecesin', 'timepieces@demo.com', 'seller'],
  ['collector_pro', 'buyer1@demo.com', 'seller'],
  ['sneakerhead_99', 'buyer2@demo.com', 'seller'],
];

// [sellerEmail, title, subtitle, emoji, category, condition, size, start, buyNow, increment, minutes]  (prices in rupees)
const LOTS = [
  ['seller@demo.com', 'Air Jordan 1 Retro High OG "Chicago"', 'GRAIL SNEAKER VAULT \u{1F525} ₹1 STARTS!', '\u{1F45F}', 'Sneakers', 'Deadstock', 'UK 9', 15000, 28000, 500, 45],
  ['pokepulls@demo.com', 'PSA 9 Holo Charizard Base Set', '1st Edition Holographic Slab Pulls ✨', '\u{1F409}', 'Collectibles', 'PSA 9', null, 34000, 55000, 1000, 60],
  ['pixellab@demo.com', 'Modded Game Boy Advance SP IPS V5', 'Retro Handhelds & Rare Tech Drops \u{1F3AE}', '\u{1F47E}', 'Tech', 'Refurbished', null, 9500, 16000, 500, 90],
  ['archive@demo.com', '1994 Carhartt Detroit Jacket Moss Green', '90s Vintage Streetwear Archive', '\u{1F9E5}', 'Fashion', 'Vintage', 'L', 7900, 13500, 500, 120],
  ['timepieces@demo.com', 'Seiko 5 Sports SRPD Automatic', 'Pre-owned Watch Vault \u231A Box and papers', '\u231A', 'Watches', 'Pre-owned', '40mm', 8500, 14500, 250, 75],
];

// Past sales with delivered orders and reviews, so shop pages have a track record in the demo.
// [sellerEmail, title, emoji, category, condition, size, price, buyerEmail, stars, review, daysAgo]
const SOLD = [
  ['seller@demo.com', 'Nike Dunk Low "Panda"', '\u{1F45F}', 'Sneakers', 'Deadstock', 'UK 8', 9200, 'buyer1@demo.com', 5, 'Arrived in two days, box perfect, exactly as described. Would buy again.', 6],
  ['seller@demo.com', 'Yeezy Slide Bone', '\u{1F45F}', 'Sneakers', 'New', 'UK 9', 6400, 'buyer2@demo.com', 4, 'Great pair and well packed. Shipping took a day longer than I hoped.', 11],
  ['pokepulls@demo.com', 'Pikachu VMAX PSA 10', '\u{1F409}', 'Collectibles', 'PSA 10', null, 21500, 'buyer1@demo.com', 5, 'Slab is flawless and the seller was great to talk to during the live.', 9],
  ['timepieces@demo.com', 'Casio Vintage A168', '\u231A', 'Watches', 'Pre-owned', '36mm', 2900, 'buyer2@demo.com', 5, 'Keeps perfect time, looks even better in person.', 4],
  ['pixellab@demo.com', 'Retro Pocket Console V2', '\u{1F47E}', 'Tech', 'Refurbished', null, 7800, 'buyer1@demo.com', 4, 'Screen is gorgeous. Battery is okay, not amazing.', 15],
];

// Fixed-price products (normal shop listings): [sellerEmail, title, subtitle, emoji, category, condition, size, price, stock]
const FIXED = [
  ['seller@demo.com', 'Nike Air Force 1 Low White', 'Always in stock, ships in 24h', '\u{1F45F}', 'Sneakers', 'New', 'UK 8', 7495, 12],
  ['archive@demo.com', 'Oversized Heavyweight Hoodie Black', '420 GSM cotton, unisex fit', '\u{1F9E5}', 'Fashion', 'New', 'L', 1899, 40],
  ['timepieces@demo.com', 'Casio F-91W Classic Digital', 'The all-time classic', '\u231A', 'Watches', 'New', null, 1295, 25],
  ['pixellab@demo.com', 'Mechanical Keyboard 75% Hot-swap', 'Gasket mount, pre-lubed switches', '\u{1F3AE}', 'Tech', 'New', null, 5999, 8],
  ['pokepulls@demo.com', 'Pokemon Booster Box (Sealed)', 'Factory sealed, English', '\u{1F409}', 'Collectibles', 'Sealed', null, 8999, 5],
  ['seller@demo.com', 'Sneaker Cleaning Kit Pro', 'Brush, foam cleaner, microfibre cloth', '\u{1F45F}', 'Sneakers', 'New', null, 599, 60],
];

const POSTS = [
  [0, 'Chicago Lost & Found just landed \u{1F45F} Going live now, bidding starts at ₹15,000.'],
  [1, 'Slab pull night. PSA 9 Charizard is up next ✨'],
  [2, 'IPS V5 mod finished. Handheld heaven \u{1F3AE}'],
  [3, '90s Carhartt drop, moss green, size L \u{1F9E5}'],
  [4, 'Seiko 5 automatic, full set. Sweeping second hand smooth as ever \u231A'],
];

export async function seed({ reset = false } = {}) {
  if (reset) {
    await db.run('TRUNCATE password_resets, notifications, review_helpful, reviews, saves, chat_messages, orders, bids, post_comments, post_likes, posts, follows, auctions, users RESTART IDENTITY CASCADE');
  }
  const have = (await db.get('SELECT COUNT(*) AS n FROM users')).n;
  if (have > 0) return false;

  const hash = bcrypt.hashSync(PASSWORD, 10);
  const now = Date.now();
  await tx(async (t) => {
    const ids = {};
    for (const [username, email, role] of USERS) {
      ids[email] = await t.insert('INSERT INTO users (username, email, password_hash, role, created_at) VALUES (?,?,?,?,?)', username, email, hash, role, now);
    }
    for (const [username, email] of USERS) {
      await t.run('INSERT INTO addresses (user_id, name, phone, line1, line2, city, state, pincode, is_default, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        ids[email], username, '9876543210', '12 Demo Street, Anna Nagar', 'Near the park', 'Chennai', 'Tamil Nadu', '600040', true, now);
    }
    const auctionIds = [];
    for (const [i, [email, title, subtitle, emoji, category, cond, size, start, buyNow, inc, minutes]] of LOTS.entries()) {
      auctionIds.push(
        await t.insert(
          `INSERT INTO auctions (seller_id, title, subtitle, emoji, category, item_condition, size,
             start_price, buy_now_price, min_increment, current_bid, ends_at, status, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?)`,
          ids[email], title, subtitle, emoji, category, cond, size, start, buyNow, inc, start, now + minutes * 60_000, now - 20_000 - i * 1000
        )
      );
    }
    const DAY = 86_400_000;
    for (const [email, title, emoji, category, cond, size, price, buyerEmail, stars, review, daysAgo] of SOLD) {
      const sold = now - daysAgo * DAY;
      const aid = await t.insert(
        `INSERT INTO auctions (seller_id, title, emoji, category, item_condition, size, start_price, min_increment, current_bid,
           highest_bidder_id, ends_at, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?, 'ended', ?)`,
        ids[email], title, emoji, category, cond, size, Math.round(price * 0.6), 100, price, ids[buyerEmail], sold, sold - 3_600_000
      );
      await t.run('INSERT INTO bids (auction_id, user_id, amount, created_at) VALUES (?,?,?,?)', aid, ids[buyerEmail], price, sold - 60_000);
      const seller = USERS.find((u) => u[1] === email)[0];
      const oid = await t.insert(
        `INSERT INTO orders (user_id, auction_id, title, emoji, seller_name, price, status, paid_at, shipped_at, delivered_at, created_at)
         VALUES (?,?,?,?,?,?, 'delivered', ?,?,?,?)`,
        ids[buyerEmail], aid, title, emoji, seller, price, sold + 3_600_000, sold + DAY, sold + 3 * DAY, sold
      );
      await t.run('INSERT INTO reviews (order_id, auction_id, seller_id, buyer_id, rating, text, created_at) VALUES (?,?,?,?,?,?,?)', oid, aid, ids[email], ids[buyerEmail], stars, review, sold + 3 * DAY + 3_600_000);
    }
    const fixedIds = [];
    for (const [i, [email, title, subtitle, emoji, category, cond, size, price, stock]] of FIXED.entries()) {
      fixedIds.push(await t.insert(
        `INSERT INTO auctions (seller_id, title, subtitle, emoji, category, item_condition, size, start_price, buy_now_price,
           min_increment, current_bid, ends_at, status, created_at, kind, stock)
         VALUES (?,?,?,?,?,?,?,?,?,1,?,?, 'active', ?, 'fixed', ?)`,
        ids[email], title, subtitle, emoji, category, cond, size, price, price, price, 4_102_444_800_000, now - i * 1000, stock
      ));
    }
    await t.run('INSERT INTO posts (user_id, caption, auction_id, created_at) VALUES (?,?,?,?)', ids['seller@demo.com'], 'Restocked the AF1s, size run UK 6 to 11. Tap the product to grab a pair \u{1F45F}', fixedIds[0], now - 6 * 60_000);
    for (const [i, [lotIdx, caption]] of POSTS.entries()) {
      await t.run('INSERT INTO posts (user_id, caption, auction_id, created_at) VALUES (?,?,?,?)', ids[LOTS[lotIdx][0]], caption, auctionIds[lotIdx], now - (i + 1) * 60_000);
    }
    for (const f of ['seller@demo.com', 'pokepulls@demo.com']) {
      await t.run('INSERT INTO follows (follower_id, following_id) VALUES (?,?)', ids['buyer1@demo.com'], ids[f]);
    }
  });
  return true;
}

// The buyer-only demo logins (Buyer 1 and Buyer 2): real buyer accounts with no selling tools. Idempotent, so they also appear on a database seeded long ago.
const DEMO_BUYERS = [['shopper_demo', 'shopper@demo.com', 'Demo Buyer 1'], ['shopper_demo2', 'shopper2@demo.com', 'Demo Buyer 2']];
export async function ensureDemoBuyer() {
  if ((await db.get('SELECT COUNT(*) AS n FROM users')).n === 0) return false;
  let made = false;
  for (const [username, email, name] of DEMO_BUYERS) {
    if (await db.get('SELECT 1 AS x FROM users WHERE email = ?', email)) continue;
    const now = Date.now();
    const id = await db.insert('INSERT INTO users (username, email, password_hash, role, created_at) VALUES (?,?,?,?,?)', username, email, bcrypt.hashSync(PASSWORD, 10), 'buyer', now);
    await db.run('INSERT INTO addresses (user_id, name, phone, line1, line2, city, state, pincode, is_default, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id, name, '9876543210', '12 Demo Street, Anna Nagar', 'Near the park', 'Chennai', 'Tamil Nadu', '600040', true, now);
    for (const f of ['seller@demo.com', 'pokepulls@demo.com']) {
      const u = await db.get('SELECT id FROM users WHERE email = ?', f);
      if (u) await db.run('INSERT INTO follows (follower_id, following_id) VALUES (?,?) ON CONFLICT DO NOTHING', id, u.id);
    }
    made = true;
  }
  return made;
}
