import express from 'express';
import cors from 'cors';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { AccessToken } from 'livekit-server-sdk';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

import { db, dbMode } from './db.js';
import { seed, ensureDemoBuyer } from './seed.js';
import { sendMail, mailEnabled, resetEmail } from './mail.js';
import { setPing } from './notify.js';
import { listAddresses, addAddress, setDefault, deleteAddress, deliveryFor } from './addresses.js';
import { conversations, thread, send as sendDm, dmUnread, findUsers } from './messages.js';
import {
  toggleSave, saveIds, savedLots, myBids, checkoutCart, addReview, reviewsFor, toggleHelpful,
  sellerOrders, removeUnpaidOrder, setShipping, notifyPaid, inbox, unreadCount, markAllRead,
} from './shop.js';
import {
  HttpError, paddle, getAuction, listAuctions, recentBids, recentChat, addChat,
  createAuction, placeBid, buyNow, setStock, endAuctionNow, MAX_STOCK, closeExpired, nextEndsAt, ordersFor, toId,
} from './auctions.js';
import { feed, userPosts, getPost, createPost, deletePost, toggleLike, listComments, addComment, toggleFollow, profileStats } from './posts.js';
import { rateLimit } from './limits.js';
import { razorpayEnabled, publicKeyId, createRazorpayOrder, verifySignature, verifyWebhook } from './payments.js';

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
if (!process.env.JWT_SECRET) console.warn('[warn] JWT_SECRET not set, using an insecure dev default.');
import { CATEGORIES, CONDITIONS, SUGGESTED_TAGS, cleanGoodFor, goodForList } from './categories.js';
import { listProfiles, addProfile, saveListing, getListing, listListings, publishListing, deleteListing, listingProblems, saveShow, getShow, scheduleShow, cancelShow, listShows, showProblems, showConsole, startShow, startLot, endLotNow, endShow, showLiveInfo, removeOwnAuction } from './sell.js';
import { isAdminEmail, adminOnly, stats as adminStats, users as adminUsers, adminShows, adminListings, adminOrders, removeAuction, takedownShow, setSuspended, clearAll } from './admin.js';
import * as cx from './console.js'
import { priceCoach } from './pricecoach.js'
import { startVerify, checkVerify, previewSite, startJob, jobView, latestJob, resumeJobs, listPitches, applyPitches } from './importer.js'
import { completeTheLook } from './pairs.js'
import { scoreLot, scanUnscored, riskQueue, riskSummary, riskReview } from './risk.js'
import * as askme from './askme.js'
import { suggestFromPhoto, draftPitch, suggestTags } from './suggest.js'
import { vetTags } from './tags.js'
import { readFilters, filterLots, genieParse, genieChat, genieInsights, pickLots, runAlerts, alertName, alertable, alertFilters } from './genie.js'
import { embedPending, embedQuery, vectors } from './embed.js'
import { embedOn } from './gemini.js'
import { bus } from './events.js'
import { geminiOn } from './gemini.js'
import * as ct from './content.js';
import * as ai from './ai.js';
const CLOUD = process.env.CLOUDINARY_CLOUD_NAME || '';
const CLOUD_PRESET = process.env.CLOUDINARY_UPLOAD_PRESET || '';
// Live video (LiveKit). Without these three variables the app still works, with the old simulated stage.
const LK_URL = process.env.LIVEKIT_URL || '';
const LK_KEY = process.env.LIVEKIT_API_KEY || '';
const LK_SECRET = process.env.LIVEKIT_API_SECRET || '';
const lkEnabled = !!(LK_URL && LK_KEY && LK_SECRET);
const streaming = new Map(); // stream key -> socket id of the host streaming right now. Key = auction id, or 's<showId>' for a show (one camera for every lot)
const skey = (a) => (a.show_id ? `s${a.show_id}` : a.id);

const here = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(here, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

await seed(); // only seeds when the database is empty
setTimeout(() => scanUnscored(500).catch(() => {}), 25_000).unref(); // score the listings that were there before risk scoring existed (rules only, no AI)
setTimeout(() => embedPending(), 15_000).unref(); // give every product a meaning vector (one batch request)
await ensureDemoBuyer(); // the buyer-only demo login (also added to databases seeded before it existed)
await cx.initCategories();
await cx.initSettings();
await ct.initContent();

const app = express();
app.set('trust proxy', 1); // behind Render's proxy: use the real client IP for rate limits
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
  next();
});
app.use(cors({ origin: true })); // prototype: allow any origin (browser, Capacitor APK)

// Razorpay webhook. Needs the RAW body to check the signature, so it is registered before express.json().
// A payment is marked paid even if the buyer closed the app right after paying.
app.post('/api/webhooks/razorpay', express.raw({ type: '*/*', limit: '200kb' }), async (req, res, next) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    if (!secret) return res.status(503).json({ error: 'Webhook is not configured' });
    const sig = req.headers['x-razorpay-signature'];
    if (!Buffer.isBuffer(req.body) || !verifyWebhook(req.body, sig, secret)) return res.status(400).json({ error: 'Bad signature' });
    let evt;
    try { evt = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Bad body' }); }
    if (evt.event === 'payment.captured' || evt.event === 'order.paid') {
      const pay = evt.payload?.payment?.entity;
      const rid = pay?.order_id || evt.payload?.order?.entity?.id;
      const o = rid ? await db.get('SELECT * FROM orders WHERE razorpay_order_id = ?', String(rid)) : null;
      // only trust an event whose amount and currency match what we asked Razorpay to charge
      if (o && pay && pay.currency === 'INR' && pay.amount === o.price * 100) {
        await db.run(
          "UPDATE orders SET status = 'paid', razorpay_payment_id = ?, paid_at = ? WHERE id = ? AND status = 'pending_payment'",
          String(pay.id || ''), Date.now(), o.id
        );
        await notifyPaid(o.id);
      }
    }
    res.json({ ok: true }); // always 200 for valid signatures so Razorpay doesn't retry forever
  } catch (e) {
    next(e);
  }
});

const json50 = express.json({ limit: '50kb' });
const jsonPhoto = express.json({ limit: '800kb' }); // only for the photo-suggestion route
const jsonImport = express.json({ limit: '400kb' }); // starting a website import sends up to 300 products
app.use((req, res, next) => (req.path === '/api/sell/suggest' || req.path === '/api/genie/photo' ? jsonPhoto(req, res, next) : /^\/api\/sell\/import\/\d+\/(start|pitches)$/.test(req.path) ? jsonImport(req, res, next) : json50(req, res, next)));
app.use('/api', rateLimit('api', 600, 60_000)); // generous per-IP ceiling for everything

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });

// ---------- helpers ----------
const room = (id) => `a:${id}`;
const sroom = (id) => `s:${id}`;
const viewers = (id) => io.sockets.adapter.rooms.get(room(id))?.size || 0;

function view(a) {
  return {
    id: a.id, lot: a.id, title: a.title, subtitle: a.subtitle, emoji: a.emoji, category: a.category,
    condition: a.item_condition, size: a.size, startPrice: a.start_price, buyNowPrice: a.buy_now_price,
    minIncrement: a.min_increment, currentBid: a.current_bid, endsAt: a.ends_at, status: a.status,
    sellerId: a.seller_id, sellerName: a.seller_name, topBidder: a.top_bidder || null,
    topBidderId: a.highest_bidder_id || null, topPaddle: a.highest_bidder_id ? paddle(a.highest_bidder_id) : null,
    kind: a.kind || 'auction', stock: a.stock ?? null, color: a.color || null, goodFor: goodForList(a.good_for),
    bidCount: a.bid_count, sellerRating: a.seller_rating ? Math.round(Number(a.seller_rating) * 10) / 10 : null, sellerReviews: Number(a.seller_reviews || 0), viewers: viewers(a.id), streaming: streaming.has(skey(a)), aiHost: !!a.ai_on, showId: a.show_id || null, suddenDeath: !!a.sudden_death, imageUrl: a.image_url || null, videoUrl: a.video_url || null,
  };
}
const publicUser = (u) => ({ id: u.id, username: u.username, email: u.email, role: u.role, paddle: paddle(u.id), onboarded: !!u.seller_profile, admin: isAdminEmail(u.email), sellerApproval: cx.sellerApprovalOn(), sellerStatus: cx.sellerApprovalOn() ? (u.seller_status || 'approved') : 'approved' });
const sign = (u) => jwt.sign({ uid: u.id }, JWT_SECRET, { expiresIn: '30d' });

async function userFromToken(token) {
  let uid;
  try {
    ({ uid } = jwt.verify(token, JWT_SECRET));
  } catch {
    return null;
  }
  if (!Number.isSafeInteger(uid) || uid < 1 || uid > 2_147_483_647) return null;
  const u = await db.get('SELECT * FROM users WHERE id = ?', uid);
  return u && !u.suspended ? u : null; // a suspended account is logged out everywhere
}

const auth = async (req, _res, next) => {
  try {
    const hd = req.headers.authorization || '';
    const u = hd.startsWith('Bearer ') ? await userFromToken(hd.slice(7)) : null;
    if (!u) return next(new HttpError(401, 'Please log in'));
    req.user = u;
    next();
  } catch (e) {
    next(e);
  }
};

// wrap handlers so thrown HttpErrors (and database errors) become JSON responses
const h = (fn) => async (req, res, next) => {
  try {
    const out = await fn(req, res);
    if (out !== undefined) res.json(out);
  } catch (e) {
    next(e);
  }
};
const ha = h;

const lobbyUpdate = () => io.emit('lobby_update', { serverNow: Date.now() });
setPing((userId) => io.to(`u:${userId}`).emit('notif'));

// ---------- media ----------
const MEDIA = {
  'image/jpeg': { ext: '.jpg', kind: 'image', max: 8 },
  'image/png': { ext: '.png', kind: 'image', max: 8 },
  'image/webp': { ext: '.webp', kind: 'image', max: 8 },
  'video/mp4': { ext: '.mp4', kind: 'video', max: 30 },
  'video/webm': { ext: '.webm', kind: 'video', max: 30 },
  'video/quicktime': { ext: '.mov', kind: 'video', max: 30 },
};
// Check the file's real header bytes, not just the Content-Type the client claims.
function looksLike(mime, b) {
  const at = (off, s) => b.subarray(off, off + s.length).toString('latin1') === s;
  if (mime === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === 'image/png') return b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (mime === 'image/webp') return at(0, 'RIFF') && at(8, 'WEBP');
  if (mime === 'video/webm') return b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  return at(4, 'ftyp'); // mp4 / mov
}
// Only URLs we issued (local upload or our Cloudinary account) may be stored.
function cleanUrl(u) {
  if (u === null || u === undefined || u === '') return null;
  u = String(u);
  if (/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp|mp4|webm|mov)$/.test(u)) return u;
  if (CLOUD && u.startsWith(`https://res.cloudinary.com/${CLOUD}/`) && u.length < 500) return u;
  throw new HttpError(400, 'Invalid media URL');
}

app.use('/uploads', (req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); }, express.static(UPLOAD_DIR));

app.post('/api/upload', auth, rateLimit('upload', 30, 600_000, (r) => r.user.id), express.raw({ type: Object.keys(MEDIA), limit: '31mb' }), h((req) => {
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
  const spec = MEDIA[mime];
  if (!spec) throw new HttpError(415, 'Use a JPG, PNG, WebP, MP4, WebM or MOV file');
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 12) throw new HttpError(400, 'Empty file');
  if (buf.length > spec.max * 1024 * 1024) throw new HttpError(413, `File too large (max ${spec.max} MB)`);
  if (!looksLike(mime, buf)) throw new HttpError(400, "File content doesn't match its type");
  const name = crypto.randomBytes(16).toString('hex') + spec.ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return { url: `/uploads/${name}`, type: spec.kind };
}));

// Save a photo the server itself fetched (website import): our Cloudinary account when it is set up, otherwise the local uploads folder.
async function storeImage(buf, mime) {
  const spec = MEDIA[mime];
  if (!spec || buf.length > spec.max * 1024 * 1024 || !looksLike(mime, buf)) throw new HttpError(400, 'Not a usable photo');
  if (CLOUD && CLOUD_PRESET) {
    const fd = new FormData();
    fd.append('upload_preset', CLOUD_PRESET);
    fd.append('file', new Blob([buf], { type: mime }), 'photo' + spec.ext);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, { method: 'POST', body: fd, signal: AbortSignal.timeout(20_000) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.secure_url) throw new HttpError(502, 'Photo could not be saved');
    return j.secure_url;
  }
  const name = crypto.randomBytes(16).toString('hex') + spec.ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}
const importDeps = { store: storeImage, cleanUrl, onDone: () => lobbyUpdate() };
setTimeout(() => resumeJobs(importDeps).catch(() => {}), 6_000).unref(); // a restart picks an unfinished import up where it stopped

// ---------- routes ----------
app.get('/api/health', (_req, res) => res.json({ ok: true, db: dbMode, serverNow: Date.now() }));

// Public config the app reads on start: which payment mode and where to upload media.
app.get('/api/config', (_req, res) =>
  res.json({
    currency: 'INR',
    payments: razorpayEnabled() ? 'razorpay' : 'simulated',
    cloudinary: CLOUD && CLOUD_PRESET ? { cloudName: CLOUD, preset: CLOUD_PRESET } : null,
    liveVideo: lkEnabled,
    passwordReset: mailEnabled(),
  })
);

app.get('/api/auth/username', rateLimit('uname', 60, 60_000), h(async (req) => {
  const name = String(req.query.name || '');
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) return { available: false, valid: false };
  const hit = await db.get('SELECT 1 AS x FROM users WHERE lower(username) = lower(?)', name);
  return { available: !hit, valid: true };
}));

app.post('/api/auth/register', rateLimit('register', 10, 3_600_000), h(async (req) => {
  const { username, email, password } = req.body || {};
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username || '')) throw new HttpError(400, 'Username: 3-20 letters, numbers or _');
  if (!/^\S+@\S+\.\S+$/.test(email || '')) throw new HttpError(400, 'Enter a valid email');
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) throw new HttpError(400, 'Password must be 8 to 72 characters');
  try {
    const id = await db.insert(
      'INSERT INTO users (username, email, password_hash, role, created_at, seller_status) VALUES (?,?,?,?,?,?)',
      username, email, await bcrypt.hash(password, 10), 'buyer', Date.now(), cx.sellerApprovalOn() ? 'none' : 'approved'
    );
    const u = await db.get('SELECT * FROM users WHERE id = ?', id);
    return { token: sign(u), user: publicUser(u) };
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Username or email already taken');
    throw e;
  }
}));

app.post('/api/auth/login', rateLimit('login', 10, 600_000, (r) => `${r.ip}|${String(r.body?.email || '').toLowerCase()}`), h(async (req) => {
  const { email, password } = req.body || {};
  const who = String(email || '').trim();
  const u = await db.get('SELECT * FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)', who, who);
  if (!u || !(await bcrypt.compare(String(password || ''), u.password_hash))) throw new HttpError(401, 'Wrong email/username or password');
  if (u.suspended) throw new HttpError(403, 'This account has been suspended. Please contact support.');
  return { token: sign(u), user: publicUser(u) };
}));

// ---- forgot password: 6-digit code by email (hashed in the database, 10 minutes, 5 tries) ----
const resetHash = (userId, code) => crypto.createHash('sha256').update(`${userId}:${code}:${JWT_SECRET}`).digest('hex');
const emailKey = (r) => `${r.ip}|${String(r.body?.email || '').toLowerCase()}`;

app.post('/api/auth/forgot', rateLimit('forgot', 5, 3_600_000, emailKey), h(async (req) => {
  const email = String(req.body?.email || '').trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
  if (!mailEnabled()) throw new HttpError(503, 'Password reset email is not set up on this server yet');
  const u = await db.get('SELECT * FROM users WHERE lower(email) = lower(?)', email);
  if (u) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    await db.run(
      `INSERT INTO password_resets (user_id, code_hash, expires_at, attempts) VALUES (?,?,?,0)
       ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0`,
      u.id, resetHash(u.id, code), Date.now() + 600_000
    );
    try { await sendMail({ to: u.email, ...resetEmail(u.username, code) }); }
    catch (e) { console.error('[mail] reset email failed:', e.message); throw new HttpError(502, "We couldn't send the email. Try again in a minute."); }
  }
  return { ok: true }; // same answer whether or not the account exists
}));

app.post('/api/auth/reset', rateLimit('reset', 10, 3_600_000, emailKey), h(async (req) => {
  const { email, code, password } = req.body || {};
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) throw new HttpError(400, 'Password must be 8 to 72 characters');
  const bad = () => new HttpError(400, 'That code is wrong or has expired');
  const u = await db.get('SELECT * FROM users WHERE lower(email) = lower(?)', String(email || ''));
  const r = u && (await db.get('SELECT * FROM password_resets WHERE user_id = ?', u.id));
  if (!u || !r) throw bad();
  if (r.expires_at < Date.now() || r.attempts >= 5) { await db.run('DELETE FROM password_resets WHERE user_id = ?', u.id); throw bad(); }
  const a = Buffer.from(resetHash(u.id, String(code || '').trim()));
  const b = Buffer.from(r.code_hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await db.run('UPDATE password_resets SET attempts = attempts + 1 WHERE user_id = ?', u.id);
    throw bad();
  }
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', await bcrypt.hash(password, 10), u.id);
  await db.run('DELETE FROM password_resets WHERE user_id = ?', u.id);
  return { token: sign(u), user: publicUser(u) };
}));

// Buyer hub: the sellers I follow, and what they have live or on sale right now.
// Genie: guided search. The filters are applied by plain code, so the same filters always give the same results.
app.get('/api/genie/search', auth, h(async (req) => {
  const f = readFilters(req.query);
  const lots = (await listAuctions(null)).map(view).filter((a) => a.status === 'active' && a.sellerId !== req.user.id);
  let sem = null;
  if (f.sem && embedOn()) { // rank by meaning; if the embedding service says no, the words still rank the results
    const qv = await embedQuery(f.sem);
    if (qv) sem = { qv, vecs: await vectors() };
    embedPending(); // fill in vectors for any new products (cheap: one batch, rate limited)
  }
  return filterLots(lots, f, sem);
}));
// Complete the look: items that go with the ones you are viewing or have in your cart
app.get('/api/genie/pairs', auth, rateLimit('pairs', 40, 60_000, (r) => r.user.id), h(async (req) => {
  const ids = [...new Set(String(req.query.ids || '').split(',').map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 6);
  if (!ids.length) return { items: [] };
  const lots = (await listAuctions(null)).map(view).filter((a) => a.sellerId !== req.user.id);
  return { items: await completeTheLook(ids, lots, 8) };
}));
// Genie chat: one message in, updated filters + a code-written reply + tap-to-answer chips out.
app.post('/api/genie/chat', auth, rateLimit('geniechat', 20, 60_000, (r) => r.user.id), h(async (req) => {
  const lots = (await listAuctions(null)).map(view).filter((a) => a.status === 'active' && a.sellerId !== req.user.id);
  return genieChat(req.body?.text, req.body?.filters, lots);
}));

// Picks for you: scored from what this buyer saved, bid on, bought and follows; every pick says why.
app.get('/api/genie/picks', auth, h(async (req) => {
  const lots = (await listAuctions(null)).map(view).filter((a) => a.status === 'active' && a.sellerId !== req.user.id);
  return { picks: pickLots(lots, await genieInsights(req.user.id)) };
}));
// Search by photo: the vision AI reads category, colour and a short name; the buyer checks the options before searching.
app.post('/api/genie/photo', auth, rateLimit('geniephoto', 8, 60_000, (r) => r.user.id), h(async (req) => {
  const r = await suggestFromPhoto(req.body?.image, '');
  if (!r.ok) return r;
  return { ok: true, name: r.title || '', filters: readFilters({ category: r.category || '', color: (r.color || '').split('/')[0], q: r.title || '', soft: '1' }) };
}));
// Alerts: a saved search that notifies the buyer when a new match is listed or goes live.
app.get('/api/genie/alerts', auth, h(async (req) => ({
  alerts: (await db.all('SELECT id, name, filters, created_at FROM saved_searches WHERE user_id = ? ORDER BY id DESC', req.user.id)).map((x) => ({ id: Number(x.id), name: x.name, filters: readFilters(JSON.parse(x.filters)) })),
})));
app.post('/api/genie/alerts', auth, rateLimit('genieal', 20, 600_000, (r) => r.user.id), h(async (req) => {
  const f = alertFilters(readFilters(req.body?.filters || {}));
  const name = alertName(f);
  if (!alertable(f)) throw new HttpError(400, 'Choose a category, price or another option before saving an alert');
  const json = JSON.stringify(f);
  const same = (await db.all('SELECT id, filters FROM saved_searches WHERE user_id = ?', req.user.id));
  const dup = same.find((x) => x.filters === json);
  if (dup) return { ok: true, id: Number(dup.id), name, duplicate: true };
  if (same.length >= 10) throw new HttpError(400, 'You can keep up to 10 alerts. Delete one first.');
  const id = await db.insert('INSERT INTO saved_searches (user_id, name, filters, created_at) VALUES (?,?,?,?)', req.user.id, name, json, Date.now());
  return { ok: true, id: Number(id), name };
}));
app.delete('/api/genie/alerts/:id', auth, h(async (req) => {
  const x = await db.get('SELECT id FROM saved_searches WHERE id = ? AND user_id = ?', toId(req.params.id), req.user.id);
  if (!x) throw new HttpError(404, 'Alert not found');
  await db.run('DELETE FROM saved_search_hits WHERE search_id = ?', x.id);
  await db.run('DELETE FROM saved_searches WHERE id = ?', x.id);
  return { ok: true };
}));
// New product listed / item went live -> check every saved search (best effort, never blocks the seller)
async function alertsFor(key, event) {
  try {
    const ids = String(key).startsWith('s')
      ? (await db.all("SELECT id FROM auctions WHERE show_id = ? AND status = 'active'", toId(String(key).slice(1)))).map((r) => Number(r.id))
      : [toId(key)];
    for (const id of ids) { const a = await getAuction(id); if (a && !a.removed && a.status === 'active') await runAlerts(view(a), event); }
  } catch (e) { console.error('genie alerts:', e.message); }
}
let embedTimer = null;
bus.on('lot:new', (id) => { scoreLot(id, { ai: true }).catch((e) => console.error('risk:', e.message)); alertsFor(id, 'new'); clearTimeout(embedTimer); embedTimer = setTimeout(() => embedPending(), 800); }); // new product -> its meaning vector
bus.on('lot:live', (key) => { alertsFor(key, 'live'); });

app.post('/api/genie/parse', auth, rateLimit('genie', 15, 60_000, (r) => r.user.id), h((req) => genieParse(req.body?.text)));

app.get('/api/me/following', auth, h(async (req) => {
  const sellers = await db.all('SELECT u.id, u.username FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ? ORDER BY u.username LIMIT 200', req.user.id);
  const ids = new Set(sellers.map((x) => Number(x.id)));
  const lots = ids.size ? (await listAuctions(null)).map(view).filter((a) => ids.has(Number(a.sellerId))) : [];
  const live = lots.filter((a) => a.streaming || a.aiHost);
  const liveIds = new Set(live.map((a) => a.id));
  return {
    sellers: sellers.map((x) => ({ id: Number(x.id), username: x.username, live: live.some((a) => Number(a.sellerId) === Number(x.id)) })),
    live,
    onSale: lots.filter((a) => !liveIds.has(a.id)).slice(0, 12),
  };
}));

app.get('/api/me', auth, h((req) => publicUser(req.user)));

// Becoming a seller (Whatnot-style onboarding): any account can sell once it has answered these and saved a return address.
const OB = {
  type: ['individual', 'business'],
  revenue: ['none', 'lt1k', '1k-5k', '5k-20k', '20k-50k', '50k-100k', '100k-1m', '1m+'],
  hours: ['1-2', '3-10', '11-20', '21-40', '40+'],
};
app.post('/api/seller/onboarding', auth, rateLimit('ob', 10, 600_000, (r) => r.user.id), h(async (req) => {
  const { type, revenue, hours } = req.body || {};
  if (!OB.type.includes(type) || !OB.revenue.includes(revenue) || !OB.hours.includes(hours)) throw new HttpError(400, 'Please answer every question');
  const addrs = await listAddresses(req.user.id);
  if (!addrs.length) throw new HttpError(400, 'Add a return address first');
  await db.run("UPDATE users SET role = 'seller', seller_profile = ? WHERE id = ?", JSON.stringify({ type, revenue, hours, at: Date.now() }), req.user.id);
  return publicUser(await db.get('SELECT * FROM users WHERE id = ?', req.user.id));
}));

app.post('/api/me/password', auth, rateLimit('pw', 5, 600_000, (r) => r.user.id), h(async (req) => {
  const { current, next } = req.body || {};
  if (!(await bcrypt.compare(String(current || ''), req.user.password_hash))) throw new HttpError(401, 'Current password is wrong');
  if (typeof next !== 'string' || next.length < 8 || next.length > 72) throw new HttpError(400, 'New password must be 8 to 72 characters');
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', await bcrypt.hash(next, 10), req.user.id);
  return { ok: true };
}));

app.get('/api/auctions', auth, h(async (req) => ({ serverNow: Date.now(), auctions: (await listAuctions(req.query.seller ? toId(req.query.seller) : null)).map(view) })));

app.get('/api/auctions/:id', auth, h(async (req) => {
  const a = await getAuction(toId(req.params.id));
  if (!a) throw new HttpError(404, 'Auction not found');
  return { serverNow: Date.now(), auction: view(a), bids: await recentBids(a.id), chat: await recentChat(a.id) };
}));

// Short-lived LiveKit token. Only the lot's seller may publish; everyone else can only watch.
app.post('/api/auctions/:id/stream-token', auth, rateLimit('stream', 30, 60_000, (r) => r.user.id), h(async (req) => {
  if (!lkEnabled) throw new HttpError(503, 'Live video is not configured on the server');
  const a = await getAuction(toId(req.params.id));
  if (!a) throw new HttpError(404, 'Auction not found');
  const host = a.seller_id === req.user.id;
  if (host) {
    if (a.show_id) {
      const sh = await db.get('SELECT status FROM shows WHERE id = ?', a.show_id);
      if (sh?.status !== 'live') throw new HttpError(409, 'This show has ended');
    } else if (a.status !== 'active') throw new HttpError(409, 'This auction has ended');
  }
  const at = new AccessToken(LK_KEY, LK_SECRET, { identity: `u${req.user.id}${host ? '-host' : ''}`, name: req.user.username, ttl: '2h' });
  at.addGrant({ room: a.show_id ? `show-${a.show_id}` : `auction-${a.id}`, roomJoin: true, canPublish: host, canPublishData: false, canSubscribe: true });
  return { token: await at.toJwt(), url: LK_URL, host };
}));

app.post('/api/auctions', auth, rateLimit('lot', 20, 600_000, (r) => r.user.id), h(async (req) => {
  if (req.user.role !== 'seller') throw new HttpError(403, 'Only seller accounts can go live');
  ct.sellGuard(req.user);
  const b = req.body || {};
  const int = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  if (b.kind === 'fixed') {
    const f = {
      kind: 'fixed', title: String(b.title || '').trim(), subtitle: String(b.subtitle || '').trim().slice(0, 80),
      emoji: String(b.emoji || '\u{1F4E6}').slice(0, 8), category: b.category,
      condition: String(b.condition || '').slice(0, 30), size: String(b.size || '').slice(0, 20),
      price: int(b.price), stock: int(b.stock), imageUrl: cleanUrl(b.imageUrl), videoUrl: cleanUrl(b.videoUrl),
      goodFor: (await vetTags(b.goodFor)) || null, color: String(b.color || '').slice(0, 30), keywords: String(b.keywords || '').slice(0, 300),
    };
    if (f.title.length < 3 || f.title.length > 80) throw new HttpError(400, 'Title must be 3-80 characters');
    if (!CATEGORIES.includes(f.category)) throw new HttpError(400, 'Pick a category');
    if (!Number.isInteger(f.price) || f.price < 1 || f.price > 1_000_000) throw new HttpError(400, 'Price must be ₹1 to ₹10,00,000');
    if (!Number.isInteger(f.stock) || f.stock < 1 || f.stock > MAX_STOCK) throw new HttpError(400, `Stock must be 1 to ${MAX_STOCK}`);
    const id = await createAuction(req.user.id, f);
    lobbyUpdate();
    return { serverNow: Date.now(), auction: view(await getAuction(id)) };
  }
  const f = {
    title: String(b.title || '').trim(), subtitle: String(b.subtitle || '').trim().slice(0, 80),
    emoji: String(b.emoji || '\u{1F4E6}').slice(0, 8), category: b.category,
    condition: String(b.condition || '').slice(0, 30), size: String(b.size || '').slice(0, 20),
    startPrice: int(b.startPrice), buyNowPrice: int(b.buyNowPrice),
    minIncrement: int(b.minIncrement) ?? 500, durationSec: int(b.durationSec),
    imageUrl: cleanUrl(b.imageUrl), videoUrl: cleanUrl(b.videoUrl),
  };
  if (f.title.length < 3 || f.title.length > 80) throw new HttpError(400, 'Title must be 3-80 characters');
  if (!CATEGORIES.includes(f.category)) throw new HttpError(400, 'Pick a category');
  if (!Number.isInteger(f.startPrice) || f.startPrice < 1 || f.startPrice > 1_000_000) throw new HttpError(400, 'Start price must be ₹1 to ₹10,00,000');
  if (!Number.isInteger(f.minIncrement) || f.minIncrement < 1 || f.minIncrement > 1_000_000) throw new HttpError(400, 'Bid step must be ₹1 to ₹10,00,000');
  if (f.buyNowPrice !== null && (!Number.isInteger(f.buyNowPrice) || f.buyNowPrice <= f.startPrice + f.minIncrement || f.buyNowPrice > 1_000_000)) {
    throw new HttpError(400, 'Buy Now must be higher than start price + bid step');
  }
  if (!Number.isInteger(f.durationSec) || f.durationSec < 20 || f.durationSec > 86400) throw new HttpError(400, 'Duration must be 20s to 24h');
  const id = await createAuction(req.user.id, f);
  lobbyUpdate();
  armCloser();
  return { serverNow: Date.now(), auction: view(await getAuction(id)) };
}));

app.post('/api/auctions/:id/bid', auth, rateLimit('bid', 40, 60_000, (r) => r.user.id), h(async (req) => {
  const id = toId(req.params.id);
  const { extended } = await placeBid(id, req.user.id, Number(req.body?.amount));
  const a = view(await getAuction(id));
  const bid = { id: Date.now(), amount: a.currentBid, userId: req.user.id, username: req.user.username, paddle: paddle(req.user.id), at: Date.now() };
  io.to(room(id)).emit('bid_placed', { auction: a, bid, extended, serverNow: Date.now() });
  lobbyUpdate();
  return { auction: a, extended, serverNow: Date.now() };
}));

app.post('/api/auctions/:id/buy-now', auth, rateLimit('buy', 20, 60_000, (r) => r.user.id), h(async (req) => {
  const id = toId(req.params.id);
  const r = await buyNow(id, req.user.id, req.body?.qty);
  const a = await afterEnd(id);
  return { auction: a, price: r.price, serverNow: Date.now() };
}));

// seller: change stock of a fixed-price product (0 = take it off sale)
app.post('/api/auctions/:id/stock', auth, rateLimit('stock', 60, 60_000, (r) => r.user.id), h(async (req) => {
  const id = toId(req.params.id);
  sellerOnly(req);
  await setStock(req.user.id, id, req.body?.stock);
  const a = await afterEnd(id);
  return { auction: a, serverNow: Date.now() };
}));

// a lot is over. A single auction takes its camera with it; a show keeps its camera for the next lot.
function lotClosed(raw) {
  const id = raw.id;
  if (!raw.show_id) {
    streaming.delete(id);
    io.to(room(id)).emit('stream_state', { auctionId: id, on: false });
  }
  io.to(room(id)).emit('auction_ended', { auction: view(raw), serverNow: Date.now() });
}

// everything that must happen right after a lot is bought outright
async function afterEnd(id) {
  const raw = await getAuction(id);
  if (raw.status === 'ended') {
    lotClosed(raw);
  } else {
    io.to(room(id)).emit('lot_update', { auction: view(raw), serverNow: Date.now() }); // fixed product, still in stock
  }
  lobbyUpdate();
  return view(raw);
}

// ---------- favourites, cart, reviews, order tracking, inbox ----------
const uid = (r) => r.user.id;
app.get('/api/me/bids', auth, h(async (req) => ({ bids: (await myBids(req.user.id)).map((b) => ({ auction: view(b.a), mine: b.mine, state: b.state })) })));
app.get('/api/saves', auth, h((req) => saveIds(req.user.id)));
app.get('/api/saves/:kind', auth, h(async (req) => ({ auctions: (await savedLots(req.user.id, req.params.kind)).map(view) })));
app.post('/api/saves/:kind/:id', auth, rateLimit('save', 120, 60_000, uid), h((req) => toggleSave(req.user.id, toId(req.params.id), req.params.kind)));
app.delete('/api/orders/:id', auth, rateLimit('rmorder', 30, 60_000, uid), h(async (req) => { const r = await removeUnpaidOrder(req.user.id, toId(req.params.id)); if (r.kind === 'fixed') lobbyUpdate(); return { ok: true }; }));
app.post('/api/cart/checkout', auth, rateLimit('checkout', 10, 60_000, uid), h((req) => checkoutCart(req.user.id, afterEnd)));

app.post('/api/orders/:id/review', auth, rateLimit('review', 20, 600_000, uid), h((req) => addReview(req.user.id, toId(req.params.id), req.body?.rating, req.body?.text)));
app.get('/api/users/:id/reviews', auth, h((req) => reviewsFor(toId(req.params.id), req.user.id)));
app.post('/api/reviews/:id/helpful', auth, rateLimit('helpful', 60, 60_000, uid), h((req) => toggleHelpful(req.user.id, toId(req.params.id))));

// ---------- admin panel (only emails listed in ADMIN_EMAILS) ----------
const adm = (fn) => [auth, rateLimit('admin', 120, 60_000, (r) => r.user.id), h(async (req) => { adminOnly(req); return fn(req); })];
app.get('/api/admin/stats', ...adm(() => adminStats()));
app.get('/api/admin/users', ...adm(async (req) => ({ users: await adminUsers(req.query.q) })));
app.get('/api/admin/shows', ...adm(async (req) => ({ shows: await adminShows(req.query.q) })));
app.get('/api/admin/listings', ...adm(async (req) => ({ listings: await adminListings(req.query.q) })));
app.get('/api/admin/orders', ...adm(async (req) => ({ orders: await adminOrders(req.query.status) })));
app.post('/api/admin/users/:id/suspend', ...adm(async (req) => {
  const uid = toId(req.params.id);
  const on = req.body?.on !== false;
  const r = await setSuspended(req.user.id, uid, on);
  if (on) { io.in(`u:${uid}`).disconnectSockets(true); for (const id of r.closed) lotClosed(await getAuction(id)); lobbyUpdate(); }
  return r;
}));
app.post('/api/admin/auctions/:id/takedown', ...adm(async (req) => { const id = toId(req.params.id); const r = await removeAuction(req.user.id, id); lotClosed(await getAuction(id)); lobbyUpdate(); return r; }));
app.post('/api/admin/clear', ...adm(async (req) => {
  if (req.body?.confirm !== 'REMOVE ALL') throw new HttpError(400, 'Type REMOVE ALL to confirm');
  const r = await clearAll(req.user.id);
  for (const id of r.lots) lotClosed(await getAuction(id));
  for (const id of r.shows) { streaming.delete(`s${id}`); io.to(sroom(id)).emit('stream_state', { showId: id, on: false }); io.to(sroom(id)).emit('show_ended', { showId: id }); }
  lobbyUpdate();
  return { ok: true, listings: r.lots.length, shows: r.shows.length };
}));
app.post('/api/admin/shows/:id/takedown', ...adm(async (req) => {
  const id = toId(req.params.id);
  const r = await takedownShow(req.user.id, id);
  for (const a of r.closed) lotClosed(await getAuction(a));
  streaming.delete(`s${id}`);
  io.to(sroom(id)).emit('stream_state', { showId: id, on: false });
  io.to(sroom(id)).emit('show_ended', { showId: id });
  lobbyUpdate();
  return r;
}));

// ---------- admin console (desktop /admin) ----------
const pageQ = (req) => req.query;
app.get('/api/admin/dashboard', ...adm(async () => ({ ...(await adminStats()), ...(await cx.dashboardExtras()) })));
app.get('/api/admin/c/users', ...adm(async (req) => cx.adminUserList(pageQ(req), isAdminEmail)));
app.get('/api/admin/c/users/:id', ...adm(async (req) => cx.adminUserDetail(toId(req.params.id), isAdminEmail)));
app.get('/api/admin/c/inventory', ...adm(async (req) => cx.adminInventory(pageQ(req))));
app.get('/api/admin/c/orders', ...adm(async (req) => cx.adminOrderList(pageQ(req))));
app.get('/api/admin/c/orders/:id', ...adm(async (req) => ({ ...(await cx.adminOrderDetail(toId(req.params.id))), shipFrom: await ct.businessInfo() })));
app.post('/api/admin/c/orders/:id/ship', ...adm(async (req) => cx.adminSetShipping(req.user.id, toId(req.params.id), 'ship')));
app.post('/api/admin/c/orders/:id/deliver', ...adm(async (req) => cx.adminSetShipping(req.user.id, toId(req.params.id), 'deliver')));
app.post('/api/admin/c/orders/:id/refund', ...adm(async (req) => cx.adminRefund(req.user.id, toId(req.params.id))));
app.get('/api/admin/c/shows', ...adm(async (req) => cx.adminShowList(pageQ(req))));
app.get('/api/admin/c/shows/:id', ...adm(async (req) => cx.adminShowDetail(toId(req.params.id))));
app.get('/api/admin/c/transactions', ...adm(async (req) => cx.adminTransactions(pageQ(req))));
app.post('/api/admin/ask', auth, rateLimit('askme', 20, 60_000, (r) => r.user.id), h(async (req) => { adminOnly(req); return askme.ask(req.body?.question); }));
app.get('/api/admin/ask/help', ...adm(async () => ({ reports: askme.askHelp(), aiOn: geminiOn() })));
app.get('/api/admin/c/revenue', ...adm(async () => cx.adminRevenue()));
app.get('/api/admin/c/shipments', ...adm(async (req) => cx.adminShipments(pageQ(req))));
app.get('/api/admin/c/categories', ...adm(async (req) => ({ categories: await cx.adminCategories(req.query.q) })));
app.post('/api/admin/c/categories', ...adm(async (req) => cx.addCategory(req.user.id, req.body?.name)));
app.put('/api/admin/c/categories/:id', ...adm(async (req) => cx.editCategory(req.user.id, toId(req.params.id), req.body || {})));
app.delete('/api/admin/c/categories/:id', ...adm(async (req) => cx.deleteCategory(req.user.id, toId(req.params.id))));
app.get('/api/admin/c/disputes', ...adm(async (req) => cx.adminDisputes(pageQ(req))));
app.post('/api/admin/c/disputes/:id/resolve', ...adm(async (req) => cx.resolveDispute(req.user.id, toId(req.params.id), req.body?.action, req.body?.note)));
// Risk review: listings scored by plain rules (price, photo reuse, seller age, contact text, reports) plus an AI reading of the text
app.get('/api/admin/c/risk', ...adm(async (req) => riskQueue(req.query, cx.pg(req.query))));
app.get('/api/admin/c/risk/summary', ...adm(async () => riskSummary()));
app.post('/api/admin/c/risk/scan', ...adm(async () => ({ ok: true, scanned: await scanUnscored(500) })));
app.post('/api/admin/c/risk/:id/recheck', ...adm(async (req) => { const r = await scoreLot(toId(req.params.id), { ai: true }); if (!r) throw new HttpError(404, 'Listing not found'); return { ok: true, ...r }; }));
app.post('/api/admin/c/risk/:id/review', ...adm(async (req) => {
  const id = toId(req.params.id);
  const r = await riskReview(req.user.id, id, req.body?.action, { removeAuction });
  if (req.body?.action === 'takedown') { lotClosed(await getAuction(id)); lobbyUpdate(); }
  return r;
}));
app.get('/api/admin/c/reports', ...adm(async (req) => cx.adminReports(pageQ(req))));
app.post('/api/admin/c/reports/:id/resolve', ...adm(async (req) => {
  const r = await cx.resolveReport(req.user.id, toId(req.params.id), req.body?.action, req.body?.note, { removeAuction, takedownShow, setSuspended });
  if (r.suspended) io.in(`u:${r.suspended}`).disconnectSockets(true);
  for (const a of r.closed || []) lotClosed(await getAuction(a));
  if (r.showId) { streaming.delete(`s${r.showId}`); io.to(sroom(r.showId)).emit('stream_state', { showId: r.showId, on: false }); io.to(sroom(r.showId)).emit('show_ended', { showId: r.showId }); }
  lobbyUpdate();
  return { ok: true };
}));
app.get('/api/admin/c/flags', ...adm(async (req) => cx.adminFlags(pageQ(req))));
app.post('/api/admin/c/flags/:id/review', ...adm(async (req) => cx.reviewFlag(req.user.id, toId(req.params.id), req.body?.status)));
app.get('/api/admin/c/settings', ...adm(async () => cx.getSettings()));
app.put('/api/admin/c/settings', ...adm(async (req) => cx.saveSettings(req.user.id, req.body || {})));

// ---------- reports, disputes and categories used by everyone ----------
// ---- site content, help, contact, shipping profiles, approvals, flagged (v27) ----
app.get('/api/admin/c/pages/:key', ...adm(async (req) => ({ ...(await ct.getPage(req.params.key)), states: ct.INDIAN_STATES })));
app.put('/api/admin/c/pages/:key', ...adm(async (req) => ct.savePage(req.user.id, req.params.key, req.body || {}, cleanUrl)));
app.delete('/api/admin/c/pages/:key', ...adm(async (req) => ct.resetPage(req.user.id, req.params.key)));
app.get('/api/admin/c/help', ...adm(async () => ({ articles: await ct.helpArticles(true) })));
app.post('/api/admin/c/help', ...adm(async (req) => ct.saveArticle(req.user.id, null, req.body || {})));
app.put('/api/admin/c/help/:id', ...adm(async (req) => ct.saveArticle(req.user.id, toId(req.params.id), req.body || {})));
app.delete('/api/admin/c/help/:id', ...adm(async (req) => ct.deleteArticle(req.user.id, toId(req.params.id))));
app.get('/api/admin/c/contact-messages', ...adm(async (req) => ct.adminMessages(pageQ(req))));
app.post('/api/admin/c/contact-messages/:id', ...adm(async (req) => ct.setMessage(req.user.id, toId(req.params.id), req.body?.status)));
app.get('/api/admin/c/shipping-profiles', ...adm(async (req) => ct.adminShippingProfiles(pageQ(req))));
app.put('/api/admin/c/shipping-profiles/:id', ...adm(async (req) => ct.editShippingProfile(req.user.id, toId(req.params.id), req.body || {})));
app.delete('/api/admin/c/shipping-profiles/:id', ...adm(async (req) => ct.deleteShippingProfile(req.user.id, toId(req.params.id))));
app.get('/api/admin/c/approvals', ...adm(async (req) => ct.adminApprovals(pageQ(req))));
app.post('/api/admin/c/approvals/:id', ...adm(async (req) => ct.decideSeller(req.user.id, toId(req.params.id), req.body?.action, req.body?.note)));
app.get('/api/admin/c/flagged-accounts', ...adm(async (req) => ct.flaggedAccounts(pageQ(req))));
app.get('/api/admin/c/flagged-auctions', ...adm(async (req) => ct.flaggedAuctions(pageQ(req))));
// public / signed-in
app.get('/api/landing', rateLimit('landing', 60, 60_000, (r) => r.ip), h(async () => ct.landingData()));
app.get('/api/pages/:key', rateLimit('pages', 120, 60_000, (r) => r.ip), h(async (req) => ct.publicPage(req.params.key)));
app.get('/api/help', rateLimit('help', 120, 60_000, (r) => r.ip), h(async () => ({ articles: await ct.helpArticles(false) })));
app.post('/api/contact', rateLimit('contact', 5, 600_000, (r) => r.ip), h(async (req) => ct.sendContact(null, req.body || {})));
app.post('/api/me/apply-seller', auth, rateLimit('apply', 5, 600_000, (r) => r.user.id), h(async (req) => { await ct.applySeller(req.user.id, req.body?.note); return publicUser(await db.get('SELECT * FROM users WHERE id = ?', req.user.id)); }));
app.get('/api/categories', h(async () => ({ categories: [...CATEGORIES] })));
app.get('/api/report-reasons', h(async () => ({ reasons: cx.REPORT_REASONS, disputes: cx.disputeReasons })));
app.post('/api/reports', auth, rateLimit('report', 20, 600_000, uid), h((req) => cx.fileReport(req.user.id, String(req.body?.kind || ''), toId(req.body?.id), String(req.body?.reason || ''), req.body?.details)));
app.post('/api/orders/:id/dispute', auth, rateLimit('dispute', 10, 600_000, uid), h((req) => cx.openDispute(req.user.id, toId(req.params.id), String(req.body?.reason || ''), req.body?.details)));

const sellerOnly = (req) => { if (req.user.role !== 'seller') throw new HttpError(403, 'Seller accounts only'); ct.sellGuard(req.user); };

// ---- seller: shipping profiles, listings, shows ----
const media = (u) => cleanUrl(u);
const sid = (req) => { const n = Number(req.params.id); if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'Bad id'); return n; };
app.post('/api/sell/suggest', auth, rateLimit('suggest', 12, 60_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return suggestFromPhoto(req.body?.image, req.body?.hint); }));
app.post('/api/sell/ai-tags', auth, rateLimit('aitags', 10, 60_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return suggestTags(req.body); }));
// change the "Good for" tags of one of my published products (also used to tag older products)
app.put('/api/listings/:id/tags', auth, rateLimit('lsttags', 60, 600_000, (r) => r.user.id), h(async (req) => {
  sellerOnly(req);
  const id = toId(req.params.id);
  const l = await db.get('SELECT id, auction_id FROM listings WHERE id = ? AND user_id = ?', id, req.user.id);
  if (!l) throw new HttpError(404, 'Listing not found');
  const tags = (await vetTags(req.body?.goodFor)) || null;
  await db.run('UPDATE listings SET good_for = ? WHERE id = ?', tags, id);
  if (l.auction_id) await db.run('UPDATE auctions SET good_for = ?, embedding = NULL WHERE id = ? AND seller_id = ?', tags, l.auction_id, req.user.id); // the meaning vector is rebuilt
  return { ok: true, goodFor: goodForList(tags) };
}));
app.post('/api/sell/price-coach', auth, rateLimit('pcoach', 15, 60_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return priceCoach(req.body); }));
app.post('/api/sell/import/verify', auth, rateLimit('imv', 20, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return req.body?.check ? checkVerify(req.user.id, req.body?.url) : startVerify(req.user.id, req.body?.url); }));
app.post('/api/sell/import/fetch', auth, rateLimit('imf', 12, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return previewSite(req.user.id, req.body?.url); }));
app.get('/api/sell/import/latest', auth, h(async (req) => { sellerOnly(req); return { job: await latestJob(req.user.id) }; }));
app.post('/api/sell/import/:id/start', auth, rateLimit('ims', 30, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return startJob(req.user.id, toId(req.params.id), req.body || {}, importDeps); }));
app.get('/api/sell/import/:id/pitches', auth, h(async (req) => { sellerOnly(req); return listPitches(req.user.id, toId(req.params.id)); }));
app.post('/api/sell/import/:id/pitches', auth, rateLimit('imp', 20, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return applyPitches(req.user.id, toId(req.params.id), req.body?.items); }));
app.get('/api/sell/import/:id', auth, h(async (req) => { sellerOnly(req); return jobView(req.user.id, toId(req.params.id)); }));
app.post('/api/sell/ai-script', auth, rateLimit('aiscript', 10, 60_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return draftPitch(req.body?.facts, req.body?.langs); }));
app.get('/api/sell/options', auth, h(async (req) => { sellerOnly(req); return { categories: CATEGORIES, conditions: CONDITIONS, tags: SUGGESTED_TAGS, profiles: await listProfiles(req.user.id) }; }));
app.post('/api/shipping-profiles', auth, rateLimit('sp', 20, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return addProfile(req.user.id, req.body || {}); }));
app.get('/api/listings', auth, h(async (req) => { sellerOnly(req); return { listings: await listListings(req.user.id, req.query.status === 'draft' || req.query.status === 'published' ? req.query.status : null) }; }));
app.get('/api/listings/:id', auth, h(async (req) => { sellerOnly(req); return getListing(req.user.id, sid(req)); }));
app.post('/api/listings', auth, rateLimit('lst', 60, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return saveListing(req.user.id, null, req.body || {}, media); }));
app.put('/api/listings/:id', auth, rateLimit('lst', 120, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return saveListing(req.user.id, sid(req), req.body || {}, media); }));
app.post('/api/listings/:id/publish', auth, rateLimit('pub', 30, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); const r = await publishListing(req.user.id, sid(req)); lobbyUpdate(); return r; }));
app.delete('/api/listings/:id', auth, h(async (req) => { sellerOnly(req); const r = await deleteListing(req.user.id, sid(req)); if (r.auctionId) { lotClosed(await getAuction(r.auctionId)); lobbyUpdate(); } return { ok: true }; }));
app.post('/api/auctions/:id/end', auth, rateLimit('endlot', 20, 60_000, (r) => r.user.id), h(async (req) => {
  const id = toId(req.params.id);
  const r = await endAuctionNow(req.user.id, id);
  lotClosed(await getAuction(id));
  lobbyUpdate();
  return r;
}));
app.delete('/api/auctions/:id', auth, h(async (req) => { sellerOnly(req); const id = toId(req.params.id); await removeOwnAuction(req.user.id, id); lotClosed(await getAuction(id)); lobbyUpdate(); return { ok: true }; }));
// ---- AI host: seller sets it up on a fixed-price listing, everyone in the room can read it ----
app.get('/api/auctions/:id/ai-host', auth, h(async (req) => { const r = await ai.getAiHost(toId(req.params.id), req.user.id); if (!r) throw new HttpError(404, 'No AI host here'); return r; }));
app.put('/api/sell/ai-host/:id', auth, rateLimit('aih', 60, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return ai.saveAiHost(req.user.id, sid(req), req.body || {}); }));
app.get('/api/ai-host/options', auth, h(async () => ({ langs: ai.LANGS, avatars: ai.AVATARS })));
app.get('/api/shows', auth, h(async (req) => { sellerOnly(req); return listShows(req.user.id, String(req.query.tab || 'upcoming'), req.query.q); }));
app.get('/api/shows/:id', auth, h(async (req) => { sellerOnly(req); return getShow(req.user.id, sid(req)); }));
app.post('/api/shows', auth, rateLimit('shw', 60, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return saveShow(req.user.id, null, req.body || {}, media); }));
app.put('/api/shows/:id', auth, rateLimit('shw', 120, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return saveShow(req.user.id, sid(req), req.body || {}, media); }));
app.post('/api/shows/:id/schedule', auth, rateLimit('shs', 30, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return scheduleShow(req.user.id, sid(req)); }));
const showRoute = (name, limit, fn) => app.post(`/api/shows/:id/${name}`, auth, rateLimit(`sh_${name}`, limit, 60_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); return fn(req, sid(req)); }));
showRoute('start', 20, async (req, id) => {
  const r = await startShow(req.user.id, id);
  if (r.first) io.to(sroom(id)).emit('show_lot', { showId: id, auctionId: r.first });
  await armCloser(); lobbyUpdate();
  return r;
});
showRoute('start-lot', 60, async (req, id) => {
  const r = await startLot(req.user.id, id, Number(req.body?.listingId));
  io.to(sroom(id)).emit('show_lot', { showId: id, auctionId: r.auctionId });
  await armCloser(); lobbyUpdate();
  return { ...r, console: await showConsole(req.user.id, id) };
});
showRoute('end-lot', 60, async (req, id) => { const r = await endLotNow(req.user.id, id); await runCloser(); return { ...r, console: await showConsole(req.user.id, id) }; });
showRoute('end', 20, async (req, id) => {
  const r = await endShow(req.user.id, id);
  await runCloser();
  streaming.delete(`s${id}`);
  io.to(sroom(id)).emit('stream_state', { showId: id, on: false });
  io.to(sroom(id)).emit('show_ended', { showId: id });
  lobbyUpdate();
  return r;
});
app.get('/api/shows/:id/console', auth, h(async (req) => { sellerOnly(req); return showConsole(req.user.id, sid(req)); }));
// any signed-in viewer: which lot of this show is running right now?
app.get('/api/shows/:id/live', auth, h(async (req) => showLiveInfo(toId(req.params.id))));
app.post('/api/shows/:id/cancel', auth, h(async (req) => { sellerOnly(req); return cancelShow(req.user.id, sid(req)); }));
app.get('/api/seller/orders', auth, h(async (req) => { sellerOnly(req); return { orders: (await sellerOrders(req.user.id)).map(withShip) }; }));
app.post('/api/orders/:id/ship', auth, rateLimit('ship', 60, 60_000, uid), h((req) => { sellerOnly(req); return setShipping(req.user.id, toId(req.params.id), 'ship'); }));
app.post('/api/orders/:id/deliver', auth, rateLimit('ship', 60, 60_000, uid), h((req) => { sellerOnly(req); return setShipping(req.user.id, toId(req.params.id), 'deliver'); }));

app.get('/api/notifications', auth, h((req) => inbox(req.user.id)));
app.get('/api/notifications/unread', auth, h(async (req) => ({ unread: await unreadCount(req.user.id) })));
app.post('/api/notifications/read', auth, h(async (req) => { await markAllRead(req.user.id); return { ok: true }; }));

// ---------- orders & payments ----------
const withShip = (o) => { const { ship_to: s, ...rest } = o; let shipTo = null; try { shipTo = s ? JSON.parse(s) : null; } catch { /* ignore */ } return { ...rest, shipTo }; };
app.get('/api/orders', auth, h(async (req) => ({ orders: (await ordersFor(req.user.id)).map(withShip), payments: razorpayEnabled() ? 'razorpay' : 'simulated' })));

async function myOrder(req) {
  const o = await db.get('SELECT * FROM orders WHERE id = ? AND user_id = ?', toId(req.params.id), req.user.id);
  if (!o) throw new HttpError(404, 'Order not found');
  return o;
}

// Step 1 (Razorpay): server creates a Razorpay order for the exact amount and returns what Checkout needs.
app.post('/api/orders/:id/pay-intent', auth, ha(async (req) => {
  const o = await myOrder(req);
  if (o.status !== 'pending_payment') throw new HttpError(409, 'This order is already paid');
  if (!razorpayEnabled()) throw new HttpError(409, 'Razorpay is not configured on this server');
  const ship = await deliveryFor(req.user.id, req.body?.addressId);
  const rzpId = await createRazorpayOrder(o);
  await db.run('UPDATE orders SET razorpay_order_id = ?, ship_to = ? WHERE id = ? AND status = ?', rzpId, JSON.stringify(ship), o.id, 'pending_payment');
  return { keyId: publicKeyId(), orderId: rzpId, amount: o.price * 100, currency: 'INR', name: 'ShopOn', description: o.title };
}));

// Step 2 (Razorpay): verify the signature on the server before marking the order paid.
app.post('/api/orders/:id/verify', auth, h(async (req) => {
  const o = await myOrder(req);
  const { razorpay_order_id: rid, razorpay_payment_id: pid, razorpay_signature: sig } = req.body || {};
  if (!razorpayEnabled()) throw new HttpError(409, 'Razorpay is not configured on this server');
  if (!o.razorpay_order_id || o.razorpay_order_id !== rid) throw new HttpError(400, 'Payment does not match this order');
  if (!verifySignature(rid, pid, sig)) throw new HttpError(400, 'Payment signature check failed');
  await db.run("UPDATE orders SET status = 'paid', razorpay_payment_id = ?, paid_at = ? WHERE id = ? AND status = 'pending_payment'", String(pid), Date.now(), o.id);
  await notifyPaid(o.id);
  return { ok: true, status: 'paid' };
}));

// Demo mode: when no Razorpay keys are set, "Pay" just marks the order paid (clearly labelled simulated).
app.post('/api/orders/:id/pay-simulated', auth, h(async (req) => {
  const o = await myOrder(req);
  if (razorpayEnabled()) throw new HttpError(409, 'Use the real checkout');
  if (o.status !== 'pending_payment') throw new HttpError(409, 'This order is already paid');
  const ship = await deliveryFor(req.user.id, req.body?.addressId);
  await db.run("UPDATE orders SET status = 'paid_simulated', paid_at = ?, ship_to = ? WHERE id = ? AND status = 'pending_payment'", Date.now(), JSON.stringify(ship), o.id);
  await notifyPaid(o.id);
  return { ok: true, status: 'paid_simulated' };
}));

// ---------- feed ----------
app.get('/api/users/search', auth, rateLimit('usrch', 60, 60_000, (r) => r.user.id), h(async (req) => ({ users: await findUsers(req.user.id, req.query.q) })));
app.get('/api/users/:id/posts', auth, h(async (req) => ({ posts: await userPosts(toId(req.params.id), req.user.id) })));

// ---------- delivery addresses ----------
app.get('/api/addresses', auth, h(async (req) => ({ addresses: await listAddresses(req.user.id) })));
app.post('/api/addresses', auth, rateLimit('addr', 30, 600_000, (r) => r.user.id), h(async (req) => ({ address: await addAddress(req.user.id, req.body) })));
app.post('/api/addresses/:id/default', auth, h((req) => setDefault(req.user.id, toId(req.params.id))));
app.delete('/api/addresses/:id', auth, h((req) => deleteAddress(req.user.id, toId(req.params.id))));

// ---------- direct messages ----------
app.get('/api/dm', auth, h(async (req) => ({ conversations: await conversations(req.user.id), unread: await dmUnread(req.user.id) })));
app.get('/api/dm/unread', auth, h(async (req) => ({ unread: await dmUnread(req.user.id) })));
app.get('/api/dm/:id', auth, h((req) => thread(req.user.id, toId(req.params.id))));
app.post('/api/dm/:id', auth, rateLimit('dm', 60, 60_000, (r) => r.user.id), h(async (req) => {
  const to = toId(req.params.id);
  const m = await sendDm(req.user.id, to, req.body?.text);
  io.to(`u:${to}`).emit('dm', { ...m, from: req.user.username });
  return { message: m };
}));

// ---------- seller dashboard ----------
app.get('/api/seller/dashboard', auth, h(async (req) => {
  sellerOnly(req);
  const me = req.user.id;
  const s = await db.get(
    `SELECT
       COALESCE(SUM(CASE WHEN o.status IN ('paid','paid_simulated','shipped','delivered') THEN o.price END), 0) AS revenue,
       COUNT(CASE WHEN o.status IN ('paid','paid_simulated') THEN 1 END) AS to_ship,
       COUNT(CASE WHEN o.status = 'pending_payment' THEN 1 END) AS to_pay,
       COUNT(o.id) AS orders
     FROM orders o JOIN auctions a ON a.id = o.auction_id WHERE a.seller_id = ?`, me);
  const lots = (await listAuctions(me)).map(view);
  const sold = await db.all('SELECT a.id, COALESCE(SUM(o.qty), 0) AS units FROM auctions a LEFT JOIN orders o ON o.auction_id = a.id WHERE a.seller_id = ? GROUP BY a.id', me);
  const units = Object.fromEntries(sold.map((r) => [r.id, Number(r.units)]));
  return {
    stats: { revenue: Number(s.revenue), toShip: Number(s.to_ship), toPay: Number(s.to_pay), orders: Number(s.orders), active: lots.filter((a) => a.status === 'active').length },
    products: lots.map((a) => ({ ...a, units: units[a.id] || 0 })),
  };
}));

app.get('/api/feed', auth, h(async (req) => ({ posts: await feed(req.user.id, req.query.tab === 'following') })));

app.post('/api/posts', auth, rateLimit('post', 20, 600_000, (r) => r.user.id), h(async (req) => {
  const b = req.body || {};
  const post = await createPost(req.user.id, {
    caption: b.caption, mediaUrl: cleanUrl(b.mediaUrl), mediaType: b.mediaType, auctionId: b.auctionId,
  });
  return { post };
}));

app.delete('/api/posts/:id', auth, h((req) => deletePost(req.user.id, toId(req.params.id))));
app.post('/api/posts/:id/like', auth, h((req) => toggleLike(req.user.id, toId(req.params.id))));
app.get('/api/posts/:id/comments', auth, h(async (req) => ({ comments: await listComments(toId(req.params.id), req.user.id) })));
app.post('/api/posts/:id/comments', auth, rateLimit('comment', 60, 600_000, (r) => r.user.id), h(async (req) => {
  const pid = toId(req.params.id);
  const comment = await addComment(req.user.id, pid, req.body?.text);
  ai.replyToComment(pid, req.user.id, comment.text).catch(() => {}); // the avatar answers a moment later, as its own comment
  return { comment };
}));
app.post('/api/ai-posts', auth, rateLimit('aipost', 20, 600_000, (r) => r.user.id), h(async (req) => { sellerOnly(req); const id = await ai.createAiPost(req.user.id, { ...(req.body || {}), mediaUrl: cleanUrl(req.body?.mediaUrl) }); return { post: await getPost(id, req.user.id) }; }));
app.get('/api/posts/:id/ai-audio/:lang', auth, h(async (req, res) => {
  const wav = await ai.getAiAudio(toId(req.params.id), req.params.lang);
  if (!wav) throw new HttpError(404, 'No audio');
  res.set({ 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=86400' }).send(wav);
}));
app.post('/api/posts/:id/ai-audio', auth, rateLimit('aivoice', 6, 600_000, (r) => r.user.id), h((req) => ai.regenerateAudio(req.user.id, toId(req.params.id))));
app.get('/api/posts/:id/ai-script', auth, h(async (req) => { const r = await ai.getAiScript(toId(req.params.id)); if (!r) throw new HttpError(404, 'Not an AI post'); return r; }));
app.post('/api/users/:id/follow', auth, h((req) => toggleFollow(req.user.id, toId(req.params.id))));
app.get('/api/users/:id', auth, h(async (req) => {
  const u = await db.get('SELECT * FROM users WHERE id = ?', toId(req.params.id));
  if (!u) throw new HttpError(404, 'User not found');
  const f = await db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND following_id = ?', req.user.id, u.id);
  return { user: publicUser(u), stats: await profileStats(u.id), following: !!f };
}));

// ---------- sockets ----------
io.use(async (socket, next) => {
  try {
    const u = await userFromToken(socket.handshake.auth?.token);
    if (!u) return next(new Error('unauthorized'));
    socket.data.user = u;
    socket.data.rooms = new Set();
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

const emitViewers = (id) => io.to(room(id)).emit('viewer_count', { auctionId: id, count: viewers(id) });

io.on('connection', (socket) => {
  socket.join(`u:${socket.data.user.id}`);
  socket.on('join_auction', async (id) => {
    try {
      id = toId(id);
      if (!(await getAuction(id))) return;
      const a0 = await getAuction(id);
      socket.join(room(id));
      socket.data.rooms.add(id);
      if (a0.show_id) { socket.join(sroom(a0.show_id)); socket.data.showOf = { ...(socket.data.showOf || {}), [id]: a0.show_id }; }
      emitViewers(id);
    } catch { /* bad id or database hiccup: ignore */ }
  });
  socket.on('leave_auction', (id) => {
    id = Number(id);
    socket.leave(room(id));
    const sh = socket.data.showOf?.[id];
    if (sh && ![...socket.data.rooms].some((r) => r !== id && socket.data.showOf?.[r] === sh)) socket.leave(sroom(sh));
    socket.data.rooms.delete(id);
    emitViewers(id);
  });
  socket.on('chat_message', async (p, ack) => {
    try {
      const now = Date.now();
      if (now - (socket.data.lastChat || 0) < 400) return ack?.({ ok: false }); // max ~2 messages/second per user
      socket.data.lastChat = now;
      const id = toId(p?.auctionId);
      const text = String(p?.text || '').trim().slice(0, 200);
      if (!text || !(await getAuction(id))) return ack?.({ ok: false });
      const chk = await cx.checkChat(socket.data.user.id, id, text);
      if (chk.flagged && chk.hidden) return ack?.({ ok: true, held: true }); // kept for the admin, not shown in the chat
      const msg = await addChat(id, socket.data.user.id, text);
      io.to(room(id)).emit('chat', { auctionId: id, msg });
      ack?.({ ok: true });
      const say = await ai.answerFor(id, socket.data.user.id, text); // the AI host answers from the seller's FAQ
      if (say) io.to(room(id)).emit('ai_say', { auctionId: id, ...say });
    } catch {
      ack?.({ ok: false });
    }
  });
  // The host tells everyone when the camera goes on/off. Only the lot's seller is believed.
  socket.on('stream_state', async (p, ack) => {
    try {
      const id = toId(p?.auctionId);
      const a = await getAuction(id);
      if (!a || a.seller_id !== socket.data.user.id) return ack?.({ ok: false });
      if (a.show_id) {
        const sh = await db.get('SELECT status FROM shows WHERE id = ?', a.show_id);
        if (sh?.status !== 'live') return ack?.({ ok: false });
      } else if (a.status !== 'active') return ack?.({ ok: false });
      const key = skey(a);
      if (p.on) { streaming.set(key, socket.id); bus.emit('lot:live', key); } else if (streaming.get(key) === socket.id) streaming.delete(key);
      if (a.show_id) io.to(sroom(a.show_id)).emit('stream_state', { showId: a.show_id, on: streaming.has(key) });
      io.to(room(id)).emit('stream_state', { auctionId: id, on: streaming.has(key) });
      io.emit('lobby_update');
      ack?.({ ok: true });
    } catch { ack?.({ ok: false }); }
  });
  socket.on('disconnect', () => {
    for (const [key, sid] of streaming) {
      if (sid !== socket.id) continue;
      streaming.delete(key);
      if (typeof key === 'string') io.to(sroom(key.slice(1))).emit('stream_state', { showId: Number(key.slice(1)), on: false });
      else io.to(room(key)).emit('stream_state', { auctionId: key, on: false });
      io.emit('lobby_update');
    }
    socket.data.rooms.forEach(emitViewers);
  });
});

// Server-side auction clock. Instead of polling the database every second (which would keep a free
// Neon database awake all day), the server sleeps until the next auction is due, then closes it,
// creates the winner's order and tells clients. New lots re-arm the timer.
let closerTimer = null;
let closing = false;
async function armCloser() {
  try {
    const t = await nextEndsAt();
    clearTimeout(closerTimer); // clear + set with no await in between: never two timers
    if (t === null) return;
    closerTimer = setTimeout(runCloser, Math.min(Math.max(t - Date.now(), 0) + 50, 2_000_000_000));
  } catch (e) {
    console.error('closer arm error', e.message);
    clearTimeout(closerTimer);
    closerTimer = setTimeout(runCloser, 5000);
  }
}
async function runCloser() {
  if (closing) return;
  closing = true;
  try {
    const closed = await closeExpired();
    for (const id of closed) lotClosed(await getAuction(id));
    if (closed.length) lobbyUpdate();
  } catch (e) {
    console.error('closer error', e.message);
  } finally {
    closing = false;
    await armCloser();
  }
}
armCloser();

// ---------- serve the built frontend (one URL for web + APK) ----------
const dist = path.join(here, '..', '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res, next) => (req.path.startsWith('/api') || req.path.startsWith('/uploads') ? next() : res.sendFile(path.join(dist, 'index.html'))));
}

// ---------- errors ----------
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'File too large' });
  console.error('[error]', err?.message || err);
  res.status(500).json({ error: 'Server error' });
});

server.listen(PORT, () => console.log(`ShopOn backend on http://localhost:${PORT} (db: ${dbMode}, payments: ${razorpayEnabled() ? 'razorpay' : 'simulated'})`));
