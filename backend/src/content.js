// Site content the admin edits (landing page, About, FAQ, Privacy, Terms, Contact, business address),
// help articles, contact messages, shipping profiles, seller approvals, flagged accounts and auctions.
// Everything reads and writes real tables. Defaults are ShopOn's own text; "Reset to default" removes the saved copy.
import { db } from './db.js';
import { HttpError } from './auctions.js';
import { notify } from './notify.js';
import { n, like, clean, pg, paged, log, REPORT_OWNER, sellerApprovalOn } from './console.js';

const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];
export const INDIAN_STATES = STATES;

// ---------- default text ----------
const sec = (title, content) => ({ title, content });
const DEFAULT = {
  landing: {
    download_url: '',
    hero: { title: 'Shop live. Bid fast. Win big.', subtitle: 'ShopOn is a live shopping marketplace. Watch sellers go live, bid in real time and pay in rupees.', primary_text: 'Get started', primary_link: '/signup', secondary_text: 'Sign in', secondary_link: '/login', download_label: 'Download the app', main_image: '', second_image: '', qr_image: '' },
    join: { title: 'Join the fun', subtitle: 'Fast auctions, fixed-price drops and live chat with the seller, all in one stream.', download_label: 'Download the app', image: '', qr_image: '' },
    all: { title: 'Find what you love', subtitle: 'Browse categories or search for the exact item: sneakers, cards, watches, games and more.', download_label: 'Download the app', image: '', qr_image: '' },
    deals: { title: 'Great finds from real sellers', subtitle: 'Every seller is reachable by message, and every paid order can be reported if something is wrong.', button_text: 'Start shopping', button_link: '/signup', badge: 'SHOP WITH CONFIDENCE', download_label: 'Download the app', image: '', qr_image: '' },
    footer: { year: String(new Date().getFullYear()) },
  },
  about: { title: 'About Us', subtitle: 'Learn more about ShopOn and what we are building', sections: [
    sec('Our story', 'ShopOn is a live shopping marketplace. Sellers go live, show what they have, and buyers bid or buy in real time.'),
    sec('What we care about', 'Fair auctions, clear prices in rupees, and a team that looks at every report from buyers and sellers.'),
  ] },
  faq: { title: 'FAQ', subtitle: 'Answers to common questions', sections: [
    sec('How does bidding work?', 'Open a live lot and tap Bid. The highest bid when the timer ends wins. Bids in the last seconds extend the timer a little so nobody is sniped.'),
    sec('Where do I find the things I won?', 'Won items go to your cart. Open Cart, review your address and pay. Paid orders appear under Your orders.'),
    sec('How do I sell?', 'Every account can sell. Tap Sell, create a listing or a show, add photos and a price, then go live.'),
    sec('Is real money charged?', 'Not in this build. Checkout runs in test mode, so no real money moves.'),
    sec('Something is wrong with my order', 'Open Your orders, pick the order and tap Report a problem. Our team reviews it and can refund the order.'),
    sec('Someone asked me to pay outside the app', 'Do not. Report the message or the account. Payments outside ShopOn are not protected.'),
  ] },
  privacy: { title: 'Privacy Policy', subtitle: 'How we collect, use and protect your information', sections: [
    sec('Information we collect', 'Your username, email, password (stored hashed), delivery addresses, orders, bids, messages and the photos or videos you upload.'),
    sec('How we use it', 'To run your account, show listings and live shows, process orders and deliveries, send you notifications and keep the marketplace safe.'),
    sec('Who else handles it', 'Hosting, the database, media storage, live video and email delivery are run by service providers who process data only to provide those services.'),
    sec('Your choices', 'You can change your password in Settings. To delete your account or data, contact us using the details on the Contact page.'),
  ] },
  terms: { title: 'Terms of Service', subtitle: 'Rules and guidelines for using our platform', sections: [
    sec('Acceptance of terms', 'By using ShopOn you agree to these terms.'),
    sec('Buying', 'A winning bid or a Buy now is a commitment to pay for the item.'),
    sec('Selling', 'Sellers must describe items honestly, ship paid orders and stay on the platform for payment and communication.'),
    sec('Prohibited conduct', 'Counterfeit or illegal items, scams, harassment, and taking buyers off the platform are not allowed and can lead to removal or suspension.'),
    sec('Platform fee', 'ShopOn keeps a percentage of each paid order. The current rate is set by the platform.'),
  ] },
  contact: { title: 'Contact Us', subtitle: 'Get in touch with our team', description: 'Have a question or need help? Send us a message and we will reply as soon as we can.', email: '', phone: '', address: '', show_form: true, sections: [sec('Customer support', 'Our team replies within one working day.')] },
  business: { name: '', email: '', phone: '', street: '', line2: '', city: '', state: '', zip: '', country: 'India' },
};
const KEYS = Object.keys(DEFAULT);

// ---------- validation ----------
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const url = (v, cleanUrl) => (v ? cleanUrl(v) : '');
const link = (v) => {
  const s = txt(v, 300);
  if (['', '/signup', '/login'].includes(s)) return s;
  if (/^https:\/\/[^\s<>"']+$/i.test(s)) return s;
  throw new HttpError(400, 'A button link must be Sign up, Sign in, or a full https:// address');
};
function sections(v, max = 40) {
  if (!Array.isArray(v)) return [];
  if (v.length > max) throw new HttpError(400, `At most ${max} sections`);
  return v.map((x) => ({ title: txt(x?.title, 160), content: txt(x?.content, 6000) })).filter((x) => x.title || x.content);
}
function cleanLanding(b, cleanUrl) {
  const d = DEFAULT.landing, out = { download_url: '' };
  if (b.download_url) { const u = txt(b.download_url, 300); if (!/^https:\/\/[^\s<>"']+$/i.test(u)) throw new HttpError(400, 'The app download link must start with https://'); out.download_url = u; }
  for (const sk of Object.keys(d)) {
    if (sk === 'download_url') continue;
    out[sk] = {};
    for (const k of Object.keys(d[sk])) {
      const v = b[sk]?.[k];
      out[sk][k] = /_image$/.test(k) ? url(v, cleanUrl) : /_link$/.test(k) ? link(v) : txt(v, k === 'subtitle' ? 500 : 200);
    }
    if ('title' in d[sk] && !out[sk].title) throw new HttpError(400, 'Every section needs a title');
  }
  return out;
}
const EMAIL = /^\S+@\S+\.\S+$/;
function cleanBusiness(b) {
  const o = {}; for (const k of Object.keys(DEFAULT.business)) o[k] = txt(b?.[k], k === 'name' || k === 'street' ? 120 : 80);
  if (o.name.length < 2) throw new HttpError(400, 'Business name is required');
  if (!EMAIL.test(o.email)) throw new HttpError(400, 'Enter a valid business email');
  if (o.phone.replace(/\D/g, '').length < 7 || o.phone.replace(/\D/g, '').length > 15) throw new HttpError(400, 'Enter a valid phone number');
  if (o.street.length < 3) throw new HttpError(400, 'Street address is required');
  if (o.city.length < 2) throw new HttpError(400, 'City is required');
  if (!o.country) o.country = 'India';
  if (o.country === 'India') {
    if (!STATES.includes(o.state)) throw new HttpError(400, 'Pick a state');
    if (!/^[1-9]\d{5}$/.test(o.zip)) throw new HttpError(400, 'PIN code must be 6 digits');
  } else if (!o.state || !o.zip) throw new HttpError(400, 'State and postal code are required');
  return o;
}
function cleanText(key, b) {
  const o = { title: txt(b.title, 120), subtitle: txt(b.subtitle, 200), sections: sections(b.sections) };
  if (!o.title) throw new HttpError(400, 'The page needs a title');
  if (key === 'contact') {
    o.description = txt(b.description, 600);
    o.email = txt(b.email, 120); o.phone = txt(b.phone, 40); o.address = txt(b.address, 300);
    if (o.email && !EMAIL.test(o.email)) throw new HttpError(400, 'Enter a valid contact email');
    o.show_form = !!b.show_form;
  }
  return o;
}

// ---------- pages ----------
const merge = (key, saved) => (key === 'landing' || key === 'business' ? (key === 'business' ? { ...DEFAULT.business, ...saved } : { ...DEFAULT.landing, ...saved, ...Object.fromEntries(Object.keys(DEFAULT.landing).filter((k) => typeof DEFAULT.landing[k] === 'object').map((k) => [k, { ...DEFAULT.landing[k], ...(saved?.[k] || {}) }])) }) : { ...DEFAULT[key], ...saved });
export async function getPage(key) {
  if (!KEYS.includes(key)) throw new HttpError(404, 'No such page');
  const row = await db.get('SELECT data, updated_at FROM pages WHERE key = ?', key);
  let saved = null; try { saved = row ? JSON.parse(row.data) : null; } catch { saved = null; }
  return { ...merge(key, saved || {}), custom: !!saved, updatedAt: row ? n(row.updated_at) : null };
}
export async function savePage(adminId, key, body, cleanUrl) {
  if (!KEYS.includes(key)) throw new HttpError(404, 'No such page');
  const data = key === 'landing' ? cleanLanding(body || {}, cleanUrl) : key === 'business' ? cleanBusiness(body || {}) : cleanText(key, body || {});
  await db.run('INSERT INTO pages (key, data, updated_at) VALUES (?,?,?) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at', key, JSON.stringify(data), Date.now());
  await log(adminId, 'Edited page', key);
  return getPage(key);
}
export async function resetPage(adminId, key) {
  if (!KEYS.includes(key)) throw new HttpError(404, 'No such page');
  await db.run('DELETE FROM pages WHERE key = ?', key);
  await log(adminId, 'Reset page to default', key);
  return getPage(key);
}
// what the public app sees: the Contact page falls back to the business details when its own fields are empty
export async function publicPage(key) {
  if (!['about', 'faq', 'privacy', 'terms', 'contact'].includes(key)) throw new HttpError(404, 'No such page');
  const p = await getPage(key);
  if (key === 'contact') {
    const b = await getPage('business');
    if (b.custom) {
      p.email = p.email || b.email; p.phone = p.phone || b.phone;
      p.address = p.address || [b.name, b.street, b.line2, [b.city, b.state, b.zip].filter(Boolean).join(', '), b.country].filter(Boolean).join('\n');
    }
  }
  return p;
}
export async function businessInfo() { const b = await getPage('business'); return b.custom ? b : null; }

// public landing data: the page text plus a few live items so the page is never just stock text
export async function landingData() {
  const page = await getPage('landing');
  const items = await db.all(`SELECT id, title, emoji, image_url AS "image", current_bid AS "price", category FROM auctions WHERE status = 'active' AND removed = 0 ORDER BY id DESC LIMIT 8`);
  const c = async (sql) => n((await db.get(sql))?.c);
  return { page, items: items.map((i) => ({ ...i, price: n(i.price) })), stats: { live: await c("SELECT COUNT(*) AS c FROM auctions WHERE status = 'active' AND removed = 0"), sellers: await c('SELECT COUNT(DISTINCT seller_id) AS c FROM auctions') } };
}

// ---------- help articles ----------
const SEED_HELP = [
  ['Where is my order?', 'Open Account, then Your orders. Each order shows its stage: To pay, To ship, To receive. You get a notification when it ships.', 'Orders'],
  ['How do I pay for items I won?', 'Items you win go to your cart. Open Cart, check your delivery address and pay. Unpaid items can be removed from the cart.', 'Orders'],
  ['I have a question about a product', 'Open the product, tap the seller, then Message. Sellers can also be reached from their page.', 'Buying'],
  ['Something is wrong with my order', 'Open Your orders, pick the paid order and tap Report a problem. Our team reviews it and can refund the order.', 'Orders'],
  ['How do I sell on ShopOn?', 'Tap Sell, then create a listing or a show. Add photos, a price and shipping, and go live. Paid orders appear under Your sales.', 'Selling'],
  ['Payments and refunds', 'Checkout runs in test mode in this build, so no real money moves. A refund marks the order refunded, restores stock and notifies you.', 'Payments'],
];
export async function initContent() {
  if (!n((await db.get('SELECT COUNT(*) AS c FROM help_articles'))?.c)) {
    let i = 0; for (const [t, b, topic] of SEED_HELP) await db.run('INSERT INTO help_articles (title, body, topic, published, sort, created_at, updated_at) VALUES (?,?,?,1,?,?,?)', t, b, topic, i++, Date.now(), Date.now());
  }
}
const art = (r) => ({ id: r.id, title: r.title, body: r.body, topic: r.topic, published: !!n(r.published), updatedAt: n(r.updated_at) });
export async function helpArticles(all) {
  return (await db.all(`SELECT * FROM help_articles ${all ? '' : 'WHERE published = 1'} ORDER BY sort, id`)).map(art);
}
function cleanArticle(b) {
  const title = txt(b.title, 140), body = txt(b.body, 6000), topic = txt(b.topic, 40) || 'General';
  if (title.length < 3) throw new HttpError(400, 'Give the article a title');
  if (body.length < 10) throw new HttpError(400, 'The article needs some text');
  return { title, body, topic, published: b.published === false ? 0 : 1 };
}
export async function saveArticle(adminId, id, b) {
  const a = cleanArticle(b || {}), now = Date.now();
  if (id) {
    if (!(await db.get('SELECT id FROM help_articles WHERE id = ?', id))) throw new HttpError(404, 'Article not found');
    await db.run('UPDATE help_articles SET title = ?, body = ?, topic = ?, published = ?, updated_at = ? WHERE id = ?', a.title, a.body, a.topic, a.published, now, id);
  } else {
    const max = n((await db.get('SELECT MAX(sort) AS m FROM help_articles'))?.m);
    id = await db.insert('INSERT INTO help_articles (title, body, topic, published, sort, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', a.title, a.body, a.topic, a.published, max + 1, now, now);
  }
  await log(adminId, id ? 'Saved help article' : 'Added help article', a.title);
  return art(await db.get('SELECT * FROM help_articles WHERE id = ?', id));
}
export async function deleteArticle(adminId, id) {
  const r = await db.get('SELECT title FROM help_articles WHERE id = ?', id);
  if (!r) throw new HttpError(404, 'Article not found');
  await db.run('DELETE FROM help_articles WHERE id = ?', id);
  await log(adminId, 'Deleted help article', r.title);
  return { ok: true };
}

// ---------- contact messages ----------
export async function sendContact(userId, b) {
  const name = txt(b.name, 80), email = txt(b.email, 120), message = txt(b.message, 1500);
  if (name.length < 2) throw new HttpError(400, 'Enter your name');
  if (!EMAIL.test(email)) throw new HttpError(400, 'Enter a valid email so we can reply');
  if (message.length < 10) throw new HttpError(400, 'Write a little more so we can help');
  if (!(await getPage('contact')).show_form) throw new HttpError(403, 'The contact form is switched off');
  await db.run('INSERT INTO contact_messages (user_id, name, email, message, status, created_at) VALUES (?,?,?,?,?,?)', userId || null, name, email, message, 'new', Date.now());
  return { ok: true };
}
export async function adminMessages(q) {
  const p = pg(q), st = ['new', 'handled'].includes(q.status) ? q.status : null;
  const w = ['(lower(name) LIKE ? OR lower(email) LIKE ? OR lower(message) LIKE ?)'], a = [like(q.q), like(q.q), like(q.q)];
  if (st) { w.push('status = ?'); a.push(st); }
  const total = n((await db.get(`SELECT COUNT(*) AS c FROM contact_messages WHERE ${w.join(' AND ')}`, ...a))?.c);
  const rows = await db.all(`SELECT id, user_id AS "userId", name, email, message, status, created_at AS "at" FROM contact_messages WHERE ${w.join(' AND ')} ORDER BY (status = 'new') DESC, id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const counts = {}; for (const r of await db.all('SELECT status, COUNT(*) AS c FROM contact_messages GROUP BY status')) counts[r.status] = n(r.c);
  return { ...paged(rows.map((r) => ({ ...r, at: n(r.at) })), total, p), counts };
}
export async function setMessage(adminId, id, status) {
  if (!['new', 'handled'].includes(status)) throw new HttpError(400, 'Unknown status');
  const r = await db.get('SELECT id FROM contact_messages WHERE id = ?', id);
  if (!r) throw new HttpError(404, 'Message not found');
  await db.run('UPDATE contact_messages SET status = ? WHERE id = ?', status, id);
  await log(adminId, status === 'handled' ? 'Handled contact message' : 'Reopened contact message', '#' + id);
  return { ok: true };
}

// ---------- shipping profiles (the ones sellers create) ----------
export async function adminShippingProfiles(q) {
  const p = pg(q);
  const F = 'FROM shipping_profiles sp JOIN users u ON u.id = sp.user_id WHERE (lower(sp.name) LIKE ? OR lower(u.username) LIKE ?)';
  const a = [like(q.q), like(q.q)];
  const total = n((await db.get(`SELECT COUNT(*) AS c ${F}`, ...a))?.c);
  const rows = await db.all(`SELECT sp.id, sp.name, sp.weight_g AS "weightG", sp.price, sp.created_at AS "at", u.id AS "sellerId", u.username AS seller,
    (SELECT COUNT(*) FROM listings l WHERE l.shipping_id = sp.id) AS listings, (SELECT COUNT(*) FROM shows s WHERE s.shipping_id = sp.id) AS shows
    ${F} ORDER BY sp.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const t = await db.get('SELECT COUNT(*) AS c, COUNT(DISTINCT user_id) AS s, AVG(price) AS avg FROM shipping_profiles');
  return { ...paged(rows.map((r) => ({ ...r, weightG: n(r.weightG), price: n(r.price), at: n(r.at), listings: n(r.listings), shows: n(r.shows) })), total, p), totals: { profiles: n(t?.c), sellers: n(t?.s), avgPrice: Math.round(n(t?.avg)) } };
}
export async function editShippingProfile(adminId, id, b) {
  const r = await db.get('SELECT * FROM shipping_profiles WHERE id = ?', id);
  if (!r) throw new HttpError(404, 'Profile not found');
  const name = txt(b.name ?? r.name, 40), weight = Math.round(Number(b.weightG ?? r.weight_g)), price = Math.round(Number(b.price ?? r.price));
  if (name.length < 2) throw new HttpError(400, 'Give the profile a name');
  if (!(weight >= 1 && weight <= 30000)) throw new HttpError(400, 'Weight must be 1 g to 30 kg');
  if (!(price >= 0 && price <= 5000)) throw new HttpError(400, 'Shipping price must be ₹0 to ₹5,000');
  await db.run('UPDATE shipping_profiles SET name = ?, weight_g = ?, price = ? WHERE id = ?', name, weight, price, id);
  await log(adminId, 'Edited shipping profile', `#${id} ${name}`);
  return { ok: true };
}
export async function deleteShippingProfile(adminId, id) {
  const r = await db.get('SELECT name FROM shipping_profiles WHERE id = ?', id);
  if (!r) throw new HttpError(404, 'Profile not found');
  const used = n((await db.get('SELECT COUNT(*) AS c FROM listings WHERE shipping_id = ?', id))?.c) + n((await db.get('SELECT COUNT(*) AS c FROM shows WHERE shipping_id = ?', id))?.c);
  if (used) throw new HttpError(409, `${used} listing${used === 1 ? '' : 's'} or show${used === 1 ? '' : 's'} still use this profile`);
  await db.run('DELETE FROM shipping_profiles WHERE id = ?', id);
  await log(adminId, 'Deleted shipping profile', `#${id} ${r.name}`);
  return { ok: true };
}

// ---------- seller approvals (optional: Settings → "Require approval for new sellers") ----------
export function sellGuard(user) {
  if (!sellerApprovalOn() || user.seller_status === 'approved') return;
  const s = user.seller_status;
  throw new HttpError(403, s === 'pending' ? 'Your seller application is being reviewed.' : s === 'rejected' ? 'Your seller application was not approved.' : 'Apply to sell first: tap Sell and send an application.');
}
export async function applySeller(userId, note) {
  if (!sellerApprovalOn()) throw new HttpError(400, 'Anyone can sell right now. No application is needed.');
  const u = await db.get('SELECT seller_status FROM users WHERE id = ?', userId);
  if (u.seller_status === 'approved') throw new HttpError(409, 'You are already approved to sell.');
  if (u.seller_status === 'pending') throw new HttpError(409, 'Your application is already being reviewed.');
  const text = txt(note, 400);
  if (text.length < 10) throw new HttpError(400, 'Tell us in a sentence or two what you plan to sell');
  await db.run("UPDATE users SET seller_status = 'pending', seller_note = ?, seller_applied_at = ? WHERE id = ?", text, Date.now(), userId);
  return { ok: true, status: 'pending' };
}
export async function adminApprovals(q) {
  const p = pg(q), st = ['pending', 'rejected', 'approved'].includes(q.status) ? q.status : 'pending';
  const w = ["seller_status = ?", '(lower(username) LIKE ? OR lower(email) LIKE ?)'], a = [st, like(q.q), like(q.q)];
  if (st === 'approved') w.push('seller_applied_at IS NOT NULL'); // only people who went through an application
  const total = n((await db.get(`SELECT COUNT(*) AS c FROM users WHERE ${w.join(' AND ')}`, ...a))?.c);
  const rows = await db.all(`SELECT id, username, email, seller_note AS note, seller_applied_at AS "at", seller_status AS status FROM users WHERE ${w.join(' AND ')} ORDER BY seller_applied_at DESC, id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  const counts = {}; for (const r of await db.all("SELECT seller_status AS s, COUNT(*) AS c FROM users WHERE seller_applied_at IS NOT NULL GROUP BY seller_status")) counts[r.s] = n(r.c);
  return { ...paged(rows.map((r) => ({ ...r, at: r.at ? n(r.at) : null })), total, p), counts, enabled: sellerApprovalOn() };
}
export async function decideSeller(adminId, id, action, note) {
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'Unknown action');
  const u = await db.get('SELECT id, username, seller_status FROM users WHERE id = ?', id);
  if (!u) throw new HttpError(404, 'User not found');
  if (u.seller_status !== 'pending') throw new HttpError(409, 'This application is not waiting for a decision');
  const status = action === 'approve' ? 'approved' : 'rejected';
  await db.run('UPDATE users SET seller_status = ? WHERE id = ?', status, id);
  const why = txt(note, 300);
  await notify(db, id, 'system', status === 'approved' ? 'Your seller application was approved. You can sell now.' : `Your seller application was not approved.${why ? ' ' + why : ''}`);
  await log(adminId, status === 'approved' ? 'Approved seller' : 'Rejected seller', '@' + u.username);
  return { ok: true, status };
}

// ---------- flagged accounts and auctions ----------
export async function flaggedAccounts(q) {
  const p = pg(q);
  const rows = await db.all(`SELECT ${REPORT_OWNER} AS uid, r.status, r.reason, r.reporter_id AS reporter, r.created_at AS "at" FROM reports r`);
  const by = new Map();
  for (const r of rows) {
    if (!r.uid) continue;
    const g = by.get(r.uid) || { userId: r.uid, total: 0, open: 0, actioned: 0, reporters: new Set(), reasons: new Map(), lastAt: 0 };
    g.total++; if (r.status === 'open') g.open++; if (r.status === 'actioned') g.actioned++;
    g.reporters.add(r.reporter); g.reasons.set(r.reason, (g.reasons.get(r.reason) || 0) + 1); g.lastAt = Math.max(g.lastAt, n(r.at));
    by.set(r.uid, g);
  }
  const users = new Map((await db.all('SELECT id, username, suspended FROM users')).map((u) => [u.id, u]));
  const term = String(q.q || '').trim().toLowerCase();
  const list = [...by.values()].filter((g) => users.has(g.userId) && (!term || users.get(g.userId).username.toLowerCase().includes(term)))
    .map((g) => ({ userId: g.userId, username: users.get(g.userId).username, suspended: !!n(users.get(g.userId).suspended), total: g.total, open: g.open, actioned: g.actioned, reporters: g.reporters.size, topReason: [...g.reasons.entries()].sort((a, b) => b[1] - a[1])[0][0], lastAt: g.lastAt }))
    .sort((a, b) => b.open - a.open || b.reporters - a.reporters || b.total - a.total);
  return { ...paged(list.slice(p.off, p.off + p.per), list.length, p) };
}
// won lots with no order behind them: the buyer removed it, or the closer failed. Nobody was charged.
export async function flaggedAuctions(q) {
  const p = pg(q);
  const F = `FROM auctions a JOIN users s ON s.id = a.seller_id JOIN users b ON b.id = a.highest_bidder_id
    WHERE a.status = 'ended' AND a.removed = 0 AND a.highest_bidder_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.auction_id = a.id)
    AND (lower(a.title) LIKE ? OR lower(s.username) LIKE ? OR lower(b.username) LIKE ?)`;
  const a = [like(q.q), like(q.q), like(q.q)];
  const total = n((await db.get(`SELECT COUNT(*) AS c ${F}`, ...a))?.c);
  const rows = await db.all(`SELECT a.id, a.title, a.current_bid AS "amount", a.ends_at AS "endedAt", s.username AS seller, b.username AS winner ${F} ORDER BY a.id DESC LIMIT ? OFFSET ?`, ...a, p.per, p.off);
  return paged(rows.map((r) => ({ ...r, amount: n(r.amount), endedAt: n(r.endedAt) })), total, p);
}
