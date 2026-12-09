import bcrypt from 'bcryptjs';

import { db, tx } from './db.js';

const PASSWORD = 'demo1234';

const USERS = [
  ['kicksvaultla', 'seller@demo.com', 'seller'],
  ['pokepullslive', 'pokepulls@demo.com', 'seller'],
  ['pixellabtech', 'pixellab@demo.com', 'seller'],
  ['archivethreads', 'archive@demo.com', 'seller'],
  ['timepiecesin', 'timepieces@demo.com', 'seller'],
  ['collector_pro', 'buyer1@demo.com', 'buyer'],
  ['sneakerhead_99', 'buyer2@demo.com', 'buyer'],
];

// [sellerEmail, title, subtitle, emoji, category, condition, size, start, buyNow, increment, minutes]  (prices in rupees)
const LOTS = [
  ['seller@demo.com', 'Air Jordan 1 Retro High OG "Chicago"', 'GRAIL SNEAKER VAULT \u{1F525} ₹1 STARTS!', '\u{1F45F}', 'Sneakers', 'Deadstock', 'UK 9', 15000, 28000, 500, 45],
  ['pokepulls@demo.com', 'PSA 9 Holo Charizard Base Set', '1st Edition Holographic Slab Pulls ✨', '\u{1F409}', 'Collectibles', 'PSA 9', null, 34000, 55000, 1000, 60],
  ['pixellab@demo.com', 'Modded Game Boy Advance SP IPS V5', 'Retro Handhelds & Rare Tech Drops \u{1F3AE}', '\u{1F47E}', 'Tech', 'Refurbished', null, 9500, 16000, 500, 90],
  ['archive@demo.com', '1994 Carhartt Detroit Jacket Moss Green', '90s Vintage Streetwear Archive', '\u{1F9E5}', 'Fashion', 'Vintage', 'L', 7900, 13500, 500, 120],
  ['timepieces@demo.com', 'Seiko 5 Sports SRPD Automatic', 'Pre-owned Watch Vault \u231A Box and papers', '\u231A', 'Watches', 'Pre-owned', '40mm', 8500, 14500, 250, 75],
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
    await db.run('TRUNCATE chat_messages, orders, bids, post_comments, post_likes, posts, follows, auctions, users RESTART IDENTITY CASCADE');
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
    const auctionIds = [];
    for (const [i, [email, title, subtitle, emoji, category, cond, size, start, buyNow, inc, minutes]] of LOTS.entries()) {
      auctionIds.push(
        await t.insert(
          `INSERT INTO auctions (seller_id, title, subtitle, emoji, category, item_condition, size,
             start_price, buy_now_price, min_increment, current_bid, ends_at, status, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?)`,
          ids[email], title, subtitle, emoji, category, cond, size, start, buyNow, inc, start, now + minutes * 60_000, now - i * 1000
        )
      );
    }
    for (const [i, [lotIdx, caption]] of POSTS.entries()) {
      await t.run('INSERT INTO posts (user_id, caption, auction_id, created_at) VALUES (?,?,?,?)', ids[LOTS[lotIdx][0]], caption, auctionIds[lotIdx], now - (i + 1) * 60_000);
    }
    for (const f of ['seller@demo.com', 'pokepulls@demo.com']) {
      await t.run('INSERT INTO follows (follower_id, following_id) VALUES (?,?)', ids['buyer1@demo.com'], ids[f]);
    }
  });
  return true;
}
