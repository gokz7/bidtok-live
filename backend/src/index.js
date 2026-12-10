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
import { seed } from './seed.js';
import {
  HttpError, paddle, getAuction, listAuctions, recentBids, recentChat, addChat,
  createAuction, placeBid, buyNow, closeExpired, nextEndsAt, ordersFor, toId,
} from './auctions.js';
import { feed, getPost, createPost, deletePost, toggleLike, listComments, addComment, toggleFollow, profileStats } from './posts.js';
import { rateLimit } from './limits.js';
import { razorpayEnabled, publicKeyId, createRazorpayOrder, verifySignature, verifyWebhook } from './payments.js';

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
if (!process.env.JWT_SECRET) console.warn('[warn] JWT_SECRET not set, using an insecure dev default.');
const CATEGORIES = ['Sneakers', 'Fashion', 'Watches', 'Collectibles', 'Tech'];
const CLOUD = process.env.CLOUDINARY_CLOUD_NAME || '';
const CLOUD_PRESET = process.env.CLOUDINARY_UPLOAD_PRESET || '';
// Live video (LiveKit). Without these three variables the app still works, with the old simulated stage.
const LK_URL = process.env.LIVEKIT_URL || '';
const LK_KEY = process.env.LIVEKIT_API_KEY || '';
const LK_SECRET = process.env.LIVEKIT_API_SECRET || '';
const lkEnabled = !!(LK_URL && LK_KEY && LK_SECRET);
const streaming = new Map(); // auctionId -> socket id of the host who is streaming right now

const here = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(here, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

await seed(); // only seeds when the database is empty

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
      }
    }
    res.json({ ok: true }); // always 200 for valid signatures so Razorpay doesn't retry forever
  } catch (e) {
    next(e);
  }
});

app.use(express.json({ limit: '50kb' }));
app.use('/api', rateLimit('api', 600, 60_000)); // generous per-IP ceiling for everything

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });

// ---------- helpers ----------
const room = (id) => `a:${id}`;
const viewers = (id) => io.sockets.adapter.rooms.get(room(id))?.size || 0;

function view(a) {
  return {
    id: a.id, lot: a.id, title: a.title, subtitle: a.subtitle, emoji: a.emoji, category: a.category,
    condition: a.item_condition, size: a.size, startPrice: a.start_price, buyNowPrice: a.buy_now_price,
    minIncrement: a.min_increment, currentBid: a.current_bid, endsAt: a.ends_at, status: a.status,
    sellerId: a.seller_id, sellerName: a.seller_name, topBidder: a.top_bidder || null,
    topBidderId: a.highest_bidder_id || null, topPaddle: a.highest_bidder_id ? paddle(a.highest_bidder_id) : null,
    bidCount: a.bid_count, viewers: viewers(a.id), streaming: streaming.has(a.id), imageUrl: a.image_url || null, videoUrl: a.video_url || null,
  };
}
const publicUser = (u) => ({ id: u.id, username: u.username, email: u.email, role: u.role, paddle: paddle(u.id) });
const sign = (u) => jwt.sign({ uid: u.id }, JWT_SECRET, { expiresIn: '30d' });

async function userFromToken(token) {
  let uid;
  try {
    ({ uid } = jwt.verify(token, JWT_SECRET));
  } catch {
    return null;
  }
  if (!Number.isSafeInteger(uid) || uid < 1 || uid > 2_147_483_647) return null;
  return (await db.get('SELECT * FROM users WHERE id = ?', uid)) || null;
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

// ---------- routes ----------
app.get('/api/health', (_req, res) => res.json({ ok: true, db: dbMode, serverNow: Date.now() }));

// Public config the app reads on start: which payment mode and where to upload media.
app.get('/api/config', (_req, res) =>
  res.json({
    currency: 'INR',
    payments: razorpayEnabled() ? 'razorpay' : 'simulated',
    cloudinary: CLOUD && CLOUD_PRESET ? { cloudName: CLOUD, preset: CLOUD_PRESET } : null,
    liveVideo: lkEnabled,
  })
);

app.post('/api/auth/register', rateLimit('register', 10, 3_600_000), h(async (req) => {
  const { username, email, password, role } = req.body || {};
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username || '')) throw new HttpError(400, 'Username: 3-20 letters, numbers or _');
  if (!/^\S+@\S+\.\S+$/.test(email || '')) throw new HttpError(400, 'Enter a valid email');
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) throw new HttpError(400, 'Password must be 8 to 72 characters');
  if (!['buyer', 'seller'].includes(role)) throw new HttpError(400, 'Role must be buyer or seller');
  try {
    const id = await db.insert(
      'INSERT INTO users (username, email, password_hash, role, created_at) VALUES (?,?,?,?,?)',
      username, email, await bcrypt.hash(password, 10), role, Date.now()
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
  const u = await db.get('SELECT * FROM users WHERE lower(email) = lower(?)', String(email || ''));
  if (!u || !(await bcrypt.compare(String(password || ''), u.password_hash))) throw new HttpError(401, 'Wrong email or password');
  return { token: sign(u), user: publicUser(u) };
}));

app.get('/api/me', auth, h((req) => publicUser(req.user)));

app.post('/api/me/password', auth, rateLimit('pw', 5, 600_000, (r) => r.user.id), h(async (req) => {
  const { current, next } = req.body || {};
  if (!(await bcrypt.compare(String(current || ''), req.user.password_hash))) throw new HttpError(401, 'Current password is wrong');
  if (typeof next !== 'string' || next.length < 8 || next.length > 72) throw new HttpError(400, 'New password must be 8 to 72 characters');
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', await bcrypt.hash(next, 10), req.user.id);
  return { ok: true };
}));

app.get('/api/auctions', auth, h(async () => ({ serverNow: Date.now(), auctions: (await listAuctions()).map(view) })));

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
  if (host && a.status !== 'active') throw new HttpError(409, 'This auction has ended');
  const at = new AccessToken(LK_KEY, LK_SECRET, { identity: `u${req.user.id}${host ? '-host' : ''}`, name: req.user.username, ttl: '2h' });
  at.addGrant({ room: `auction-${a.id}`, roomJoin: true, canPublish: host, canPublishData: false, canSubscribe: true });
  return { token: await at.toJwt(), url: LK_URL, host };
}));

app.post('/api/auctions', auth, rateLimit('lot', 20, 600_000, (r) => r.user.id), h(async (req) => {
  if (req.user.role !== 'seller') throw new HttpError(403, 'Only seller accounts can go live');
  const b = req.body || {};
  const int = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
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
  await buyNow(id, req.user.id);
  streaming.delete(id);
  io.to(room(id)).emit('stream_state', { auctionId: id, on: false });
  const a = view(await getAuction(id));
  io.to(room(id)).emit('auction_ended', { auction: a, serverNow: Date.now() });
  lobbyUpdate();
  return { auction: a, serverNow: Date.now() };
}));

// ---------- orders & payments ----------
app.get('/api/orders', auth, h(async (req) => ({ orders: await ordersFor(req.user.id), payments: razorpayEnabled() ? 'razorpay' : 'simulated' })));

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
  const rzpId = await createRazorpayOrder(o);
  await db.run('UPDATE orders SET razorpay_order_id = ? WHERE id = ? AND status = ?', rzpId, o.id, 'pending_payment');
  return { keyId: publicKeyId(), orderId: rzpId, amount: o.price * 100, currency: 'INR', name: 'BidTok.live', description: o.title };
}));

// Step 2 (Razorpay): verify the signature on the server before marking the order paid.
app.post('/api/orders/:id/verify', auth, h(async (req) => {
  const o = await myOrder(req);
  const { razorpay_order_id: rid, razorpay_payment_id: pid, razorpay_signature: sig } = req.body || {};
  if (!razorpayEnabled()) throw new HttpError(409, 'Razorpay is not configured on this server');
  if (!o.razorpay_order_id || o.razorpay_order_id !== rid) throw new HttpError(400, 'Payment does not match this order');
  if (!verifySignature(rid, pid, sig)) throw new HttpError(400, 'Payment signature check failed');
  await db.run("UPDATE orders SET status = 'paid', razorpay_payment_id = ?, paid_at = ? WHERE id = ? AND status = 'pending_payment'", String(pid), Date.now(), o.id);
  return { ok: true, status: 'paid' };
}));

// Demo mode: when no Razorpay keys are set, "Pay" just marks the order paid (clearly labelled simulated).
app.post('/api/orders/:id/pay-simulated', auth, h(async (req) => {
  const o = await myOrder(req);
  if (razorpayEnabled()) throw new HttpError(409, 'Use the real checkout');
  if (o.status !== 'pending_payment') throw new HttpError(409, 'This order is already paid');
  await db.run("UPDATE orders SET status = 'paid_simulated', paid_at = ? WHERE id = ? AND status = 'pending_payment'", Date.now(), o.id);
  return { ok: true, status: 'paid_simulated' };
}));

// ---------- feed ----------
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
app.get('/api/posts/:id/comments', auth, h(async (req) => ({ comments: await listComments(toId(req.params.id)) })));
app.post('/api/posts/:id/comments', auth, rateLimit('comment', 60, 600_000, (r) => r.user.id), h(async (req) => ({ comment: await addComment(req.user.id, toId(req.params.id), req.body?.text) })));
app.post('/api/users/:id/follow', auth, h((req) => toggleFollow(req.user.id, toId(req.params.id))));
app.get('/api/users/:id', auth, h(async (req) => {
  const u = await db.get('SELECT * FROM users WHERE id = ?', toId(req.params.id));
  if (!u) throw new HttpError(404, 'User not found');
  return { user: publicUser(u), stats: await profileStats(u.id) };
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
  socket.on('join_auction', async (id) => {
    try {
      id = toId(id);
      if (!(await getAuction(id))) return;
      socket.join(room(id));
      socket.data.rooms.add(id);
      emitViewers(id);
    } catch { /* bad id or database hiccup: ignore */ }
  });
  socket.on('leave_auction', (id) => {
    id = Number(id);
    socket.leave(room(id));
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
      const msg = await addChat(id, socket.data.user.id, text);
      io.to(room(id)).emit('chat', { auctionId: id, msg });
      ack?.({ ok: true });
    } catch {
      ack?.({ ok: false });
    }
  });
  // The host tells everyone when the camera goes on/off. Only the lot's seller is believed.
  socket.on('stream_state', async (p, ack) => {
    try {
      const id = toId(p?.auctionId);
      const a = await getAuction(id);
      if (!a || a.seller_id !== socket.data.user.id || a.status !== 'active') return ack?.({ ok: false });
      if (p.on) streaming.set(id, socket.id); else if (streaming.get(id) === socket.id) streaming.delete(id);
      io.to(room(id)).emit('stream_state', { auctionId: id, on: streaming.has(id) });
      io.emit('lobby_update');
      ack?.({ ok: true });
    } catch { ack?.({ ok: false }); }
  });
  socket.on('disconnect', () => {
    for (const [id, sid] of streaming) {
      if (sid === socket.id) { streaming.delete(id); io.to(room(id)).emit('stream_state', { auctionId: id, on: false }); io.emit('lobby_update'); }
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
    for (const id of closed) {
      streaming.delete(id);
      io.to(room(id)).emit('stream_state', { auctionId: id, on: false });
      io.to(room(id)).emit('auction_ended', { auction: view(await getAuction(id)), serverNow: Date.now() });
    }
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

server.listen(PORT, () => console.log(`BidTok backend on http://localhost:${PORT} (db: ${dbMode}, payments: ${razorpayEnabled() ? 'razorpay' : 'simulated'})`));
