// Seller side: shipping profiles, listings (inventory with drafts) and scheduled shows.
import { db, tx } from './db.js';
import { HttpError, createAuction, MAX_STOCK } from './auctions.js';
import { CATEGORIES, CONDITIONS, cleanGoodFor, goodForList } from './categories.js';
import { vetTags } from './tags.js';

const MAX_LISTINGS = 1000, MAX_SHOWS = 100, MAX_ITEMS = 50, MAX_MEDIA = 10, MAX_PROFILES = 20;
const TIME_LIMITS = [10, 15, 20, 30, 45, 60, 90, 120];
const REPEAT = { none: 1, daily: 7, weekly: 4 }; // how many separate shows each choice creates
const HAZMAT = ['none', 'battery', 'liquid', 'aerosol', 'other'];
const DAY = 86_400_000;
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const intOrNull = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const json = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };

// ---------- shipping profiles ----------
const DEFAULT_PROFILES = [['Standard box', 1000, 99], ['Polymailer', 250, 49], ['Free shipping, padded envelope', 200, 0]];
const profileView = (r) => ({ id: r.id, name: r.name, weightG: r.weight_g, price: r.price, label: `${r.name} · ${r.weight_g >= 1000 ? r.weight_g / 1000 + ' kg' : r.weight_g + ' g'}${r.price ? '' : ' · free'}` });

export async function listProfiles(userId) {
  const n = Number((await db.get('SELECT COUNT(*) AS n FROM shipping_profiles WHERE user_id = ?', userId)).n);
  if (n === 0) for (const [name, w, p] of DEFAULT_PROFILES) await db.run('INSERT INTO shipping_profiles (user_id, name, weight_g, price, created_at) VALUES (?,?,?,?,?)', userId, name, w, p, Date.now());
  return (await db.all('SELECT * FROM shipping_profiles WHERE user_id = ? ORDER BY id', userId)).map(profileView);
}
export async function addProfile(userId, b) {
  const name = str(b.name, 40), weightG = intOrNull(b.weightG), price = intOrNull(b.price);
  if (name.length < 2) throw new HttpError(400, 'Give the profile a name');
  if (!Number.isInteger(weightG) || weightG < 1 || weightG > 30000) throw new HttpError(400, 'Weight must be 1 g to 30 kg');
  if (!Number.isInteger(price) || price < 0 || price > 5000) throw new HttpError(400, 'Shipping price must be ₹0 to ₹5,000');
  await listProfiles(userId);
  if (Number((await db.get('SELECT COUNT(*) AS n FROM shipping_profiles WHERE user_id = ?', userId)).n) >= MAX_PROFILES) throw new HttpError(409, `Up to ${MAX_PROFILES} shipping profiles`);
  const id = await db.insert('INSERT INTO shipping_profiles (user_id, name, weight_g, price, created_at) VALUES (?,?,?,?,?)', userId, name, weightG, price, Date.now());
  return profileView(await db.get('SELECT * FROM shipping_profiles WHERE id = ?', id));
}
const ownProfile = async (userId, id) => {
  if (id === null) return null;
  const p = await db.get('SELECT id FROM shipping_profiles WHERE id = ? AND user_id = ?', id, userId);
  if (!p) throw new HttpError(400, 'Unknown shipping profile');
  return p.id;
};

// ---------- listings ----------
const listingView = (r, shows = 0) => ({
  id: r.id, status: r.status, title: r.title, description: r.description, category: r.category, subcategory: r.subcategory,
  condition: r.item_condition, brand: r.brand, model: r.model, sku: r.sku, size: r.size, color: r.color, goodFor: goodForList(r.good_for),
  quantity: r.quantity, cost: r.cost, format: r.format, price: r.price, buyNowPrice: r.buy_now_price, timeLimit: r.time_limit,
  suddenDeath: !!r.sudden_death, prebids: !!r.prebids, sequential: !!r.sequential, shippingId: r.shipping_id, hazmat: r.hazmat,
  media: json(r.media, []), auctionId: r.auction_id, shows, updatedAt: Number(r.updated_at),
});

function cleanListing(b, cleanMedia) {
  const f = {
    title: str(b.title, 80), description: str(b.description, 1000), category: str(b.category, 40), subcategory: str(b.subcategory, 40),
    condition: str(b.condition, 20), brand: str(b.brand, 40), model: str(b.model, 60), sku: str(b.sku, 40), size: str(b.size, 20), color: str(b.color, 30),
    quantity: intOrNull(b.quantity) ?? 1, cost: intOrNull(b.cost), format: str(b.format, 10) || 'auction', price: intOrNull(b.price),
    buyNowPrice: intOrNull(b.buyNowPrice), timeLimit: intOrNull(b.timeLimit) ?? 30, suddenDeath: !!b.suddenDeath, prebids: !!b.prebids,
    sequential: b.sequential !== false, shippingId: intOrNull(b.shippingId), hazmat: str(b.hazmat, 10) || 'none',
    media: (Array.isArray(b.media) ? b.media : []).slice(0, MAX_MEDIA).map(cleanMedia),
  };
  if (!['auction', 'buy_now', 'giveaway'].includes(f.format)) throw new HttpError(400, 'Pick Auction, Buy It Now or Giveaway');
  if (f.category && !CATEGORIES.includes(f.category)) throw new HttpError(400, 'Unknown category');
  if (f.condition && !CONDITIONS.includes(f.condition)) throw new HttpError(400, 'Unknown condition');
  if (!HAZMAT.includes(f.hazmat)) throw new HttpError(400, 'Unknown hazardous materials option');
  for (const [k, v] of [['quantity', f.quantity], ['cost', f.cost], ['price', f.price], ['buyNowPrice', f.buyNowPrice]]) {
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > 1_000_000)) throw new HttpError(400, `${k} must be a whole number up to 10,00,000`);
  }
  if (f.quantity > MAX_STOCK) throw new HttpError(400, `Quantity can be at most ${MAX_STOCK}`);
  if (!TIME_LIMITS.includes(f.timeLimit)) throw new HttpError(400, 'Pick a time limit from the list');
  return f;
}

// What is still missing before a listing can be published (also shown in the Review step).
export function listingProblems(f) {
  const p = [];
  if (!f.media.length) p.push({ step: 0, text: 'Add at least one photo or video.' });
  if (!f.category) p.push({ step: 1, text: 'Choose a category.' });
  if (f.title.length < 3) p.push({ step: 1, text: 'Add a title (3 to 80 characters).' });
  if (f.description.length < 10) p.push({ step: 1, text: 'Add a description (at least 10 characters).' });
  if (!f.condition) p.push({ step: 1, text: 'Choose the condition.' });
  if (!(f.quantity >= 1)) p.push({ step: 2, text: 'Quantity must be at least 1.' });
  if (f.format === 'auction' && !(f.price >= 1)) p.push({ step: 2, text: 'Set a starting bid of ₹1 or more.' });
  if (f.format === 'buy_now' && !(f.price >= 1)) p.push({ step: 2, text: 'Set a price of ₹1 or more.' });
  if (f.format === 'auction' && f.buyNowPrice !== null && f.buyNowPrice <= f.price) p.push({ step: 2, text: 'Buy Now price must be above the starting bid.' });
  if (f.shippingId === null) p.push({ step: 3, text: 'Choose a shipping profile.' });
  return p;
}

export async function saveListing(userId, id, b, cleanMedia) {
  const f = cleanListing(b, cleanMedia);
  if (id && !(await db.get('SELECT id FROM listings WHERE id = ? AND user_id = ?', id, userId))) throw new HttpError(404, 'Listing not found');
  f.shippingId = await ownProfile(userId, f.shippingId);
  const vals = [f.title, f.description, f.category || null, f.subcategory || null, f.condition || null, f.brand || null, f.model || null, f.sku || null, f.size || null, f.color || null,
    f.quantity, f.cost, f.format, f.price, f.format === 'auction' ? f.buyNowPrice : null, f.timeLimit, f.suddenDeath, f.prebids, f.sequential, f.shippingId, f.hazmat, JSON.stringify(f.media), Date.now()];
  if (id) {
    const cur = await db.get('SELECT * FROM listings WHERE id = ? AND user_id = ?', id, userId);
    if (!cur) throw new HttpError(404, 'Listing not found');
    if (cur.status === 'published') throw new HttpError(409, 'Published listings can’t be edited here yet. Delete it and list it again.');
    await db.run(`UPDATE listings SET title=?, description=?, category=?, subcategory=?, item_condition=?, brand=?, model=?, sku=?, size=?, color=?, quantity=?, cost=?, format=?, price=?,
      buy_now_price=?, time_limit=?, sudden_death=?, prebids=?, sequential=?, shipping_id=?, hazmat=?, media=?, updated_at=? WHERE id=?`, ...vals, id);
    await db.run('UPDATE listings SET good_for=? WHERE id=?', (await vetTags(b.goodFor)) || null, id);
    return getListing(userId, id);
  }
  if (Number((await db.get('SELECT COUNT(*) AS n FROM listings WHERE user_id = ?', userId)).n) >= MAX_LISTINGS) throw new HttpError(409, `You can keep up to ${MAX_LISTINGS} listings`);
  const nid = await db.insert(`INSERT INTO listings (user_id, status, title, description, category, subcategory, item_condition, brand, model, sku, size, color, quantity, cost, format, price,
    buy_now_price, time_limit, sudden_death, prebids, sequential, shipping_id, hazmat, media, updated_at, created_at) VALUES (?, 'draft', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, userId, ...vals, Date.now());
  await db.run('UPDATE listings SET good_for=? WHERE id=?', (await vetTags(b.goodFor)) || null, nid);
  return getListing(userId, nid);
}

export async function getListing(userId, id) {
  const r = await db.get('SELECT * FROM listings WHERE id = ? AND user_id = ?', id, userId);
  if (!r) throw new HttpError(404, 'Listing not found');
  const n = Number((await db.get('SELECT COUNT(*) AS n FROM show_items WHERE listing_id = ?', id)).n);
  return listingView(r, n);
}

export async function listListings(userId, status) {
  const rows = await db.all(`SELECT l.*, (SELECT COUNT(*) FROM show_items si WHERE si.listing_id = l.id) AS shows FROM listings l
    WHERE l.user_id = ? ${status ? 'AND l.status = ?' : ''} ORDER BY l.updated_at DESC`, ...(status ? [userId, status] : [userId]));
  return rows.map((r) => listingView(r, Number(r.shows)));
}

const EMOJI = { Sneakers: '\u{1F45F}', Fashion: '\u{1F9E5}', Watches: '⌚', Collectibles: '\u{1F409}', Tech: '\u{1F3AE}' };

// Publishing: Buy It Now goes on sale straight away (a fixed-price product). Auctions and giveaways wait in the inventory to be used in a show.
export async function publishListing(userId, id, imageOf) {
  const cur = await getListing(userId, id);
  if (cur.status === 'published') throw new HttpError(409, 'Already published');
  const problems = listingProblems({ ...cur, media: cur.media });
  if (problems.length) throw new HttpError(400, problems[0].text);
  let auctionId = null;
  if (cur.format === 'buy_now') {
    const img = cur.media.find((u) => !/\.(mp4|webm|mov)$/i.test(u));
    const vid = cur.media.find((u) => /\.(mp4|webm|mov)$/i.test(u));
    auctionId = await createAuction(userId, {
      kind: 'fixed', title: cur.title, subtitle: String(cur.description || '').replace(/\s+/g, ' ').trim().slice(0, 80), emoji: EMOJI[cur.category] || '\u{1F4E6}', category: CATEGORIES.includes(cur.category) ? cur.category : 'Collectibles',
      condition: cur.condition, size: cur.size || '', price: cur.price, stock: cur.quantity, imageUrl: img ?? null, videoUrl: vid ?? null,
      goodFor: cleanGoodFor(cur.goodFor) || null, color: cur.color || null, keywords: [cur.brand, cur.model, cur.description].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 300),
    });
  }
  await db.run("UPDATE listings SET status = 'published', auction_id = ?, updated_at = ? WHERE id = ?", auctionId, Date.now(), id);
  return { listing: await getListing(userId, id), auctionId };
}

// A seller deletes their own product or auction. It leaves the app straight away; past orders keep their own copy of the item.
// Blocked while buyers have live bids (they would lose a chance to win) and for a lot that is running inside a live show.
export async function removeOwnAuction(userId, id) {
  const a = await db.get('SELECT id, seller_id, kind, status, removed, show_id FROM auctions WHERE id = ?', id);
  if (!a || a.seller_id !== userId) throw new HttpError(404, 'Listing not found');
  if (a.removed) throw new HttpError(409, 'Already deleted');
  if (a.status === 'active' && a.kind === 'auction') {
    const bids = Number((await db.get('SELECT COUNT(*) AS n FROM bids WHERE auction_id = ?', id)).n);
    if (bids > 0) throw new HttpError(409, 'Buyers have already bid on this. Let it finish, then you can delete it.');
    if (a.show_id) {
      const s = await db.get('SELECT status FROM shows WHERE id = ?', a.show_id);
      if (s?.status === 'live') throw new HttpError(409, 'This lot is in your live show. Use End lot in the host console.');
    }
  }
  await db.run("UPDATE auctions SET removed = 1, status = 'ended', ends_at = ?, stock = CASE WHEN kind = 'fixed' THEN 0 ELSE stock END WHERE id = ?", Date.now(), id);
  return { ok: true, auctionId: id };
}

export async function deleteListing(userId, id) {
  const cur = await getListing(userId, id);
  let auctionId = null;
  if (cur.status === 'published' && cur.auctionId) { await removeOwnAuction(userId, cur.auctionId); auctionId = cur.auctionId; }
  await tx(async (t) => { await t.run('DELETE FROM show_items WHERE listing_id = ?', id); await t.run('UPDATE listings SET auction_id = NULL WHERE id = ?', id); await t.run('DELETE FROM listings WHERE id = ? AND user_id = ?', id, userId); });
  return { ok: true, auctionId };
}

// ---------- shows ----------
const showView = (r, items = [], counts = null) => ({
  id: r.id, status: r.status, title: r.title, description: r.description, category: r.category, thumbnail: r.thumbnail, tags: json(r.tags, []),
  startsAt: r.starts_at ? Number(r.starts_at) : null, repeat: r.repeat_mode, durationMin: r.duration_min, shippingId: r.shipping_id,
  combined: !!r.combined, notes: r.notes, visibility: r.visibility, items, lineup: counts, seriesId: r.series_id,
});

const lineupOf = (items) => ({ total: items.length, auction: items.filter((i) => i.format === 'auction').length, buy_now: items.filter((i) => i.format === 'buy_now').length, giveaway: items.filter((i) => i.format === 'giveaway').length });

async function itemsOf(showId) {
  const rows = await db.all(`SELECT l.*, si.position FROM show_items si JOIN listings l ON l.id = si.listing_id WHERE si.show_id = ? ORDER BY si.position`, showId);
  return rows.map((r) => ({ ...listingView(r), position: r.position }));
}

function cleanShow(b, cleanMedia) {
  const f = {
    title: str(b.title, 80), description: str(b.description, 1000), category: str(b.category, 40), thumbnail: b.thumbnail ? cleanMedia(b.thumbnail) : null,
    tags: [...new Set((Array.isArray(b.tags) ? b.tags : []).map((t) => str(t, 24).replace(/^#/, '')).filter(Boolean))].slice(0, 3),
    startsAt: intOrNull(b.startsAt), repeat: str(b.repeat, 8) || 'none', durationMin: intOrNull(b.durationMin) ?? 60, shippingId: intOrNull(b.shippingId),
    combined: !!b.combined, notes: str(b.notes, 1000), visibility: str(b.visibility, 10) || 'public',
    itemIds: (Array.isArray(b.itemIds) ? b.itemIds : []).map(Number),
  };
  if (f.category && !CATEGORIES.includes(f.category)) throw new HttpError(400, 'Unknown category');
  if (!(f.repeat in REPEAT)) throw new HttpError(400, 'Unknown repeat option');
  if (![15, 30, 45, 60, 90, 120, 180, 240, 360].includes(f.durationMin)) throw new HttpError(400, 'Pick a duration from the list');
  if (!['public', 'unlisted'].includes(f.visibility)) throw new HttpError(400, 'Unknown visibility');
  if (f.startsAt !== null && (!Number.isInteger(f.startsAt) || f.startsAt < 0 || f.startsAt > Date.now() + 365 * DAY)) throw new HttpError(400, 'Pick a date within the next year');
  if (f.itemIds.length > MAX_ITEMS || f.itemIds.some((n) => !Number.isInteger(n))) throw new HttpError(400, `A show can hold up to ${MAX_ITEMS} products`);
  if (new Set(f.itemIds).size !== f.itemIds.length) throw new HttpError(400, 'A product is listed twice');
  return f;
}

export function showProblems(f, itemCount) {
  const p = [];
  if (f.title.length < 3) p.push({ step: 0, text: 'Add a show title (3 to 80 characters).' });
  if (!f.category) p.push({ step: 0, text: 'Choose a category.' });
  if (!f.thumbnail) p.push({ step: 0, text: 'Add a thumbnail photo or video.' });
  if (!f.startsAt) p.push({ step: 1, text: 'Pick a date and start time.' });
  else if (f.startsAt < Date.now() + 5 * 60_000) p.push({ step: 1, text: 'The start time must be at least 5 minutes from now.' });
  if (itemCount < 1) p.push({ step: 2, text: 'Add at least one product.' });
  if (f.shippingId === null) p.push({ step: 3, text: 'Choose a default shipping profile.' });
  return p;
}

async function writeShow(t, userId, id, f) {
  const vals = [f.title, f.description, f.category || null, f.thumbnail, JSON.stringify(f.tags), f.startsAt, f.repeat, f.durationMin, f.shippingId, f.combined, f.notes, f.visibility, Date.now()];
  let sid = id;
  if (sid) {
    await t.run(`UPDATE shows SET title=?, description=?, category=?, thumbnail=?, tags=?, starts_at=?, repeat_mode=?, duration_min=?, shipping_id=?, combined=?, notes=?, visibility=?, updated_at=? WHERE id=?`, ...vals, sid);
    await t.run('DELETE FROM show_items WHERE show_id = ?', sid);
  } else {
    sid = await t.insert(`INSERT INTO shows (user_id, status, title, description, category, thumbnail, tags, starts_at, repeat_mode, duration_min, shipping_id, combined, notes, visibility, updated_at, created_at)
      VALUES (?, 'draft', ?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, userId, ...vals, Date.now());
  }
  let pos = 1;
  for (const lid of f.itemIds) await t.run('INSERT INTO show_items (show_id, listing_id, position) VALUES (?,?,?)', sid, lid, pos++);
  return sid;
}

async function ownedListings(userId, ids) {
  for (const lid of ids) {
    const l = await db.get('SELECT status FROM listings WHERE id = ? AND user_id = ?', lid, userId);
    if (!l) throw new HttpError(400, 'One of the products isn’t yours or was deleted');
    if (l.status !== 'published') throw new HttpError(400, 'Publish a draft product before adding it to a show');
  }
}

export async function saveShow(userId, id, b, cleanMedia) {
  const f = cleanShow(b, cleanMedia);
  if (id && !(await db.get('SELECT id FROM shows WHERE id = ? AND user_id = ?', id, userId))) throw new HttpError(404, 'Show not found');
  f.shippingId = await ownProfile(userId, f.shippingId);
  await ownedListings(userId, f.itemIds);
  if (id) {
    const cur = await db.get('SELECT status FROM shows WHERE id = ? AND user_id = ?', id, userId);
    if (!cur) throw new HttpError(404, 'Show not found');
    if (!['draft', 'scheduled'].includes(cur.status)) throw new HttpError(409, 'This show can no longer be edited');
  } else if (Number((await db.get('SELECT COUNT(*) AS n FROM shows WHERE user_id = ?', userId)).n) >= MAX_SHOWS) throw new HttpError(409, `You can keep up to ${MAX_SHOWS} shows`);
  const sid = await tx((t) => writeShow(t, userId, id, f));
  return getShow(userId, sid);
}

export async function getShow(userId, id) {
  const r = await db.get('SELECT * FROM shows WHERE id = ? AND user_id = ?', id, userId);
  if (!r) throw new HttpError(404, 'Show not found');
  const items = await itemsOf(id);
  return showView(r, items, lineupOf(items));
}

// Scheduling checks everything. A repeat creates separate shows (7 daily or 4 weekly) that can be edited or cancelled one at a time.
export async function scheduleShow(userId, id) {
  const cur = await getShow(userId, id);
  if (cur.status === 'scheduled') throw new HttpError(409, 'Already scheduled');
  if (cur.status !== 'draft') throw new HttpError(409, 'This show can’t be scheduled');
  const problems = showProblems(cur, cur.items.length);
  if (problems.length) throw new HttpError(400, problems[0].text);
  const n = REPEAT[cur.repeat], step = cur.repeat === 'weekly' ? 7 * DAY : DAY;
  const ids = await tx(async (t) => {
    const series = n > 1 ? `s${id}-${Date.now()}` : null;
    await t.run("UPDATE shows SET status = 'scheduled', series_id = ?, updated_at = ? WHERE id = ?", series, Date.now(), id);
    const out = [id];
    for (let i = 1; i < n; i++) {
      const sid = await t.insert(`INSERT INTO shows (user_id, status, title, description, category, thumbnail, tags, starts_at, repeat_mode, duration_min, shipping_id, combined, notes, visibility, series_id, updated_at, created_at)
        VALUES (?, 'scheduled', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, userId, cur.title, cur.description, cur.category, cur.thumbnail, JSON.stringify(cur.tags), cur.startsAt + i * step, cur.repeat, cur.durationMin, cur.shippingId, cur.combined, cur.notes, cur.visibility, series, Date.now(), Date.now());
      let pos = 1;
      for (const it of cur.items) await t.run('INSERT INTO show_items (show_id, listing_id, position) VALUES (?,?,?)', sid, it.id, pos++);
      out.push(sid);
    }
    return out;
  });
  return { show: await getShow(userId, id), created: ids.length };
}

export async function cancelShow(userId, id) {
  const cur = await getShow(userId, id);
  if (!['draft', 'scheduled'].includes(cur.status)) throw new HttpError(409, 'Only upcoming shows and drafts can be cancelled');
  if (cur.status === 'draft') await tx(async (t) => { await t.run('DELETE FROM show_items WHERE show_id = ?', id); await t.run('DELETE FROM shows WHERE id = ?', id); });
  else await db.run("UPDATE shows SET status = 'cancelled', updated_at = ? WHERE id = ?", Date.now(), id);
  return { ok: true };
}

const TABS = { upcoming: ['scheduled'], drafts: ['draft'], live: ['live'], past: ['ended', 'cancelled'] };
export async function listShows(userId, tab, q) {
  const rows = await db.all(`SELECT s.*, (SELECT COUNT(*) FROM show_items si WHERE si.show_id = s.id) AS n FROM shows s WHERE s.user_id = ? ORDER BY s.starts_at ASC NULLS LAST, s.id DESC`, userId);
  const term = String(q || '').trim().toLowerCase();
  const match = (r) => !term || `${r.title} ${r.category || ''}`.toLowerCase().includes(term);
  const counts = {};
  for (const k of Object.keys(TABS)) counts[k] = rows.filter((r) => TABS[k].includes(r.status) && match(r)).length;
  const shows = rows.filter((r) => (TABS[tab] || TABS.upcoming).includes(r.status) && match(r)).map((r) => ({ ...showView(r), items: undefined, itemCount: Number(r.n) }));
  if (tab === 'past') shows.reverse();
  return { counts, shows };
}

// ---------- running a show live ----------
const incFor = (p) => (p >= 20000 ? 500 : p >= 5000 ? 200 : p >= 2000 ? 100 : p >= 500 ? 50 : p >= 100 ? 10 : 5);
const isVid = (u) => /\.(mp4|webm|mov)$/i.test(u);

async function liveShow(userId, id) {
  const r = await db.get('SELECT * FROM shows WHERE id = ? AND user_id = ?', id, userId);
  if (!r) throw new HttpError(404, 'Show not found');
  return r;
}

// everything the host console needs: each product with where it stands
export async function showConsole(userId, id) {
  const r = await liveShow(userId, id);
  const items = await itemsOf(id);
  const lots = [];
  let activeAuctionId = null;
  for (const l of items) {
    let state = 'queued', auctionId = null, price = null, winner = null, endsAt = null, bids = 0;
    if (l.format === 'giveaway') state = 'giveaway';
    if (l.auctionId) {
      const a = await db.get('SELECT a.*, u.username AS wn, (SELECT COUNT(*) FROM bids b WHERE b.auction_id = a.id) AS nb FROM auctions a LEFT JOIN users u ON u.id = a.highest_bidder_id WHERE a.id = ?', l.auctionId);
      if (a && (l.format === 'buy_now' || a.show_id === id)) {
        auctionId = a.id; price = a.current_bid; bids = Number(a.nb);
        if (l.format === 'buy_now') state = a.status === 'active' ? 'onsale' : 'soldout';
        else if (a.status === 'active') { state = 'live'; endsAt = Number(a.ends_at); activeAuctionId = a.id; }
        else if (a.highest_bidder_id) { state = 'sold'; winner = a.wn; }
        else state = 'unsold';
      }
    }
    lots.push({ listingId: l.id, title: l.title, format: l.format, startPrice: l.price, timeLimit: l.timeLimit, suddenDeath: l.suddenDeath, media: l.media[0] || null, state, auctionId, price, winner, endsAt, bids });
  }
  return { show: { id: r.id, status: r.status, title: r.title, startedAt: r.started_at ? Number(r.started_at) : null }, lots, activeAuctionId };
}

export async function startShow(userId, id) {
  const r = await liveShow(userId, id);
  if (r.status === 'live') return { console: await showConsole(userId, id), first: null };
  if (r.status !== 'scheduled') throw new HttpError(409, r.status === 'draft' ? 'Schedule the show first' : 'This show can’t be started');
  if (await db.get("SELECT id FROM shows WHERE user_id = ? AND status = 'live'", userId)) throw new HttpError(409, 'You already have a show running. End it first.');
  const items = await itemsOf(id);
  await tx(async (t) => {
    await t.run("UPDATE shows SET status = 'live', started_at = ?, updated_at = ? WHERE id = ?", Date.now(), Date.now(), id);
    for (const l of items) if (l.format === 'buy_now' && l.auctionId) await t.run("UPDATE auctions SET show_id = ? WHERE id = ? AND status = 'active'", id, l.auctionId);
  });
  // the first auction lot goes live straight away so viewers have something to join
  const firstLot = items.find((l) => l.format === 'auction');
  const first = firstLot ? (await startLot(userId, id, firstLot.id)).auctionId : null;
  return { console: await showConsole(userId, id), first };
}

export async function startLot(userId, id, listingId) {
  const r = await liveShow(userId, id);
  if (r.status !== 'live') throw new HttpError(409, 'Start the show first');
  const items = await itemsOf(id);
  const l = items.find((x) => x.id === listingId);
  if (!l) throw new HttpError(404, 'That product isn’t in this show');
  if (l.format !== 'auction') throw new HttpError(400, l.format === 'giveaway' ? 'Giveaways are not available yet' : 'Buy It Now products are always on sale');
  if (await db.get("SELECT id FROM auctions WHERE show_id = ? AND status = 'active' AND kind = 'auction'", id)) throw new HttpError(409, 'Finish the current lot first');
  if (l.auctionId) {
    const prev = await db.get('SELECT status, highest_bidder_id FROM auctions WHERE id = ?', l.auctionId);
    if (prev && (prev.status === 'active' || prev.highest_bidder_id)) throw new HttpError(409, 'This product was already sold or is being auctioned');
  }
  const img = l.media.find((u) => !isVid(u)), vid = l.media.find(isVid);
  const auctionId = await createAuction(userId, {
    title: l.title, subtitle: '', emoji: EMOJI[l.category] || '\u{1F4E6}', category: CATEGORIES.includes(l.category) ? l.category : 'Collectibles',
    condition: l.condition, size: l.size || '', startPrice: l.price, buyNowPrice: l.buyNowPrice || null, minIncrement: incFor(l.price),
    durationSec: l.timeLimit, imageUrl: img ?? null, videoUrl: vid ?? null, showId: id, suddenDeath: l.suddenDeath,
  });
  await db.run('UPDATE listings SET auction_id = ?, updated_at = ? WHERE id = ?', auctionId, Date.now(), l.id);
  return { auctionId };
}

// ends the running lot right now; the server clock then closes it like any other
export async function endLotNow(userId, id) {
  await liveShow(userId, id);
  const a = await db.get("SELECT id FROM auctions WHERE show_id = ? AND status = 'active' AND kind = 'auction'", id);
  if (!a) throw new HttpError(409, 'No lot is running');
  await db.run('UPDATE auctions SET ends_at = ? WHERE id = ?', Date.now(), a.id);
  return { auctionId: a.id };
}

export async function endShow(userId, id) {
  const r = await liveShow(userId, id);
  if (r.status !== 'live') throw new HttpError(409, 'This show isn’t live');
  const active = await db.all("SELECT id FROM auctions WHERE show_id = ? AND status = 'active' AND kind = 'auction'", id);
  await tx(async (t) => {
    await t.run('UPDATE auctions SET ends_at = ? WHERE show_id = ? AND status = ? AND kind = ?', Date.now(), id, 'active', 'auction');
    await t.run('UPDATE auctions SET show_id = NULL WHERE show_id = ? AND kind = ?', id, 'fixed');
    await t.run("UPDATE shows SET status = 'ended', ended_at = ?, updated_at = ? WHERE id = ?", Date.now(), Date.now(), id);
  });
  return { ended: true, closing: active.map((a) => a.id) };
}

// for viewers: which lot of this show is running now?
export async function showLiveInfo(id) {
  const s = await db.get('SELECT id, status, title FROM shows WHERE id = ?', id);
  if (!s) throw new HttpError(404, 'Show not found');
  const a = await db.get("SELECT id FROM auctions WHERE show_id = ? AND status = 'active' AND kind = 'auction' ORDER BY id DESC LIMIT 1", id);
  return { status: s.status, title: s.title, activeAuctionId: a?.id ?? null };
}
