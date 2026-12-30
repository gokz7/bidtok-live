// Import a seller's products from their own website.
//   1. The seller proves the site is theirs (a one-line meta tag on the home page).
//   2. We read the products and keep them as a "preview" job. The seller edits, ticks and adds products.
//   3. On confirm, a background job copies up to 3 photos per product into our own storage and lists each product
//      as its own Buy It Now listing. A product that fails never stops the others. A restart resumes the job.
import crypto from 'node:crypto';
import { db, tx } from './db.js';
import { HttpError } from './auctions.js';
import { CATEGORIES, CONDITIONS } from './categories.js';
import { saveListing, publishListing } from './sell.js';
import { safeGet } from './safefetch.js';
import { readSite, siteOrigin, hasVerifyTag, guessCategory, MAX_PRODUCTS } from './siteread.js';
import { draftPitch } from './suggest.js';
import { saveAiHost, getAiHost, AVATARS, LANGS } from './ai.js';
import { scanChat } from './console.js';

const json = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
export const DEFAULT_QTY = 5; // websites rarely publish stock, so the seller checks it in the preview
const requireVerify = () => String(process.env.IMPORT_REQUIRE_VERIFY || 'on').toLowerCase() !== 'off';

export function sniffImage(b) {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

// ---------- ownership ----------
const tagFor = (token) => `<meta name="shopon-verify" content="${token}">`;
export async function startVerify(userId, input) {
  let o;
  try { o = siteOrigin(input); } catch (e) { throw new HttpError(400, e.message); }
  let row = await db.get('SELECT * FROM import_sites WHERE user_id = ? AND host = ?', userId, o.host);
  if (!row) {
    await db.run('INSERT INTO import_sites (user_id, host, token, created_at) VALUES (?,?,?,?)', userId, o.host, crypto.randomBytes(12).toString('hex'), Date.now());
    row = await db.get('SELECT * FROM import_sites WHERE user_id = ? AND host = ?', userId, o.host);
  }
  return { host: o.host, verified: !!row.verified_at || !requireVerify(), required: requireVerify(), tag: tagFor(row.token) };
}
export async function checkVerify(userId, input) {
  const s = await startVerify(userId, input);
  if (s.verified) return s;
  const o = siteOrigin(input);
  const row = await db.get('SELECT * FROM import_sites WHERE user_id = ? AND host = ?', userId, o.host);
  let html = '';
  try { const r = await safeGet(o.origin + '/', { maxBytes: 1_500_000 }); html = r.body.toString('utf8'); } catch (e) { throw new HttpError(400, e.message); }
  if (!hasVerifyTag(html, row.token)) throw new HttpError(400, 'We could not find the line on your home page yet. Add it inside the <head> of the page, save, then try again.');
  await db.run('UPDATE import_sites SET verified_at = ? WHERE user_id = ? AND host = ?', Date.now(), userId, o.host);
  return { ...s, verified: true };
}

// ---------- preview ----------
const itemView = (id, d, e = {}, extra = {}) => ({
  id, title: e.title ?? d.title, description: e.description ?? d.description, price: d.price, currency: d.currency || null,
  images: (d.images || []).slice(0, 3), category: e.category ?? d.category ?? null, brand: d.brand || '', inStock: d.inStock !== false, url: d.url || null,
  quantity: e.quantity ?? DEFAULT_QTY, ...extra,
});

export async function previewSite(userId, input) {
  let o;
  try { o = siteOrigin(input); } catch (e) { throw new HttpError(400, e.message); }
  if (requireVerify()) {
    const row = await db.get('SELECT verified_at FROM import_sites WHERE user_id = ? AND host = ?', userId, o.host);
    if (!row?.verified_at) throw new HttpError(403, 'Verify that this website is yours first');
  }
  if (await db.get("SELECT id FROM import_jobs WHERE user_id = ? AND status = 'running'", userId)) throw new HttpError(409, 'An import is still running. Wait for it to finish.');
  const site = await readSite(o.origin);
  if (!site) throw new HttpError(422, 'We could not find products on that website. It works with Shopify and WooCommerce shops, and with sites that publish product data for Google.');
  await dropOldPreviews(userId);
  const prior = new Set((await db.all("SELECT i.item_key FROM import_items i JOIN import_jobs j ON j.id = i.job_id WHERE j.user_id = ? AND j.host = ? AND i.status = 'ok'", userId, o.host)).map((r) => r.item_key));
  const jobId = await db.insert('INSERT INTO import_jobs (user_id, host, platform, currency, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', userId, o.host, site.platform, site.currency, 'preview', Date.now(), Date.now());
  const items = [];
  for (const p of site.products) {
    const d = { ...p, currency: p.currency || site.currency, category: guessCategory(p.title, p.hint, CATEGORIES) };
    const id = await db.insert('INSERT INTO import_items (job_id, item_key, data, sel, status) VALUES (?,?,?,0,?)', jobId, p.key, JSON.stringify(d), 'pending');
    items.push(itemView(id, d, {}, { already: prior.has(p.key) }));
  }
  return { jobId, host: o.host, platform: site.platform, currency: site.currency, total: site.total, truncated: site.truncated, limit: MAX_PRODUCTS, items };
}
async function dropOldPreviews(userId) {
  const old = await db.all("SELECT id FROM import_jobs WHERE user_id = ? AND status = 'preview'", userId);
  for (const j of old) { await db.run('DELETE FROM import_items WHERE job_id = ?', j.id); await db.run('DELETE FROM import_jobs WHERE id = ?', j.id); }
}

// ---------- start ----------
const intIn = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
export async function startJob(userId, jobId, b, deps) {
  const job = await db.get('SELECT * FROM import_jobs WHERE id = ? AND user_id = ?', jobId, userId);
  if (!job) throw new HttpError(404, 'Import not found');
  if (job.status !== 'preview') throw new HttpError(409, 'This import has already started');
  if (await db.get("SELECT id FROM import_jobs WHERE user_id = ? AND status = 'running'", userId)) throw new HttpError(409, 'Another import is still running');
  const condition = clip(b.condition, 20);
  if (!CONDITIONS.includes(condition)) throw new HttpError(400, 'Choose the condition of your products');
  const shippingId = intIn(b.shippingId);
  if (!shippingId || !(await db.get('SELECT id FROM shipping_profiles WHERE id = ? AND user_id = ?', shippingId, userId))) throw new HttpError(400, 'Choose a shipping profile');
  const picks = Array.isArray(b.items) ? b.items : [];
  const manual = Array.isArray(b.manual) ? b.manual.slice(0, 50) : [];
  let aiAvatar = null, aiLangs = null;
  if (b.aiHost) {
    aiAvatar = AVATARS.includes(b.aiHost.avatar) ? b.aiHost.avatar : null;
    if (!aiAvatar) throw new HttpError(400, 'Pick an avatar');
    const langs = [...new Set((Array.isArray(b.aiHost.langs) ? b.aiHost.langs : ['en']).filter((l) => LANGS[l]))].slice(0, 3);
    if (!langs.length) throw new HttpError(400, 'Choose at least one language for the avatar');
    aiLangs = langs.join(',');
  }
  let selected = 0;
  await tx(async (t) => {
    for (const p of picks) {
      const row = await t.get('SELECT id, data FROM import_items WHERE id = ? AND job_id = ?', intIn(p.id), jobId);
      if (!row || !p.sel) continue;
      const d = json(row.data, {});
      const keep = Array.isArray(p.keep) ? [...new Set(p.keep.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < (d.images || []).length))].slice(0, 3) : null;
      const e = { price: intIn(p.price), category: clip(p.category, 40), quantity: intIn(p.quantity), keep };
      if (typeof p.title === 'string') e.title = clip(p.title, 80); // only sent when the seller changed it: the preview already holds the original
      if (typeof p.description === 'string') e.description = clip(p.description, 1000);
      await t.run('UPDATE import_items SET edits = ?, sel = 1 WHERE id = ?', JSON.stringify(e), row.id);
      selected++;
    }
    for (const m of manual) {
      const media = (Array.isArray(m.media) ? m.media : []).slice(0, 3).map(deps.cleanUrl);
      const e = { title: clip(m.title, 80), description: clip(m.description, 1000), price: intIn(m.price), category: clip(m.category, 40), quantity: intIn(m.quantity), media };
      await t.run('INSERT INTO import_items (job_id, item_key, data, edits, sel, status) VALUES (?,?,?,?,1,?)', jobId, null, JSON.stringify({ manual: true, title: e.title, images: [] }), JSON.stringify(e), 'pending');
      selected++;
    }
    if (!selected) throw new HttpError(400, 'Tick at least one product');
    await t.run("UPDATE import_jobs SET status = 'running', condition = ?, shipping_id = ?, ai_avatar = ?, ai_langs = ?, updated_at = ? WHERE id = ?", condition, shippingId, aiAvatar, aiLangs, Date.now(), jobId);
  });
  runJob(jobId, deps).catch((e) => console.error('import job', jobId, e.message));
  return jobView(userId, jobId);
}

// ---------- the worker ----------
const active = new Set();
export async function runJob(jobId, deps) {
  if (active.has(jobId)) return;
  active.add(jobId);
  try {
    const job = await db.get('SELECT * FROM import_jobs WHERE id = ?', jobId);
    if (!job || job.status !== 'running') return;
    for (;;) {
      const it = await db.get("SELECT * FROM import_items WHERE job_id = ? AND sel = 1 AND status = 'pending' ORDER BY id LIMIT 1", jobId);
      if (!it) break;
      let status = 'ok', reason = null, auctionId = null, pitchBy = null;
      try { ({ auctionId, pitchBy } = await doItem(job, it, deps)); } catch (e) { status = 'fail'; reason = clip(e instanceof HttpError || e.expose ? e.message : 'Could not list this product', 120); if (!(e instanceof HttpError) && !e.expose) console.error('import item', it.id, e.message); }
      await db.run('UPDATE import_items SET status = ?, reason = ?, auction_id = ?, pitch_by = ? WHERE id = ?', status, reason, auctionId, pitchBy, it.id);
      await db.run('UPDATE import_jobs SET updated_at = ? WHERE id = ?', Date.now(), jobId);
    }
    await db.run("UPDATE import_jobs SET status = 'done', updated_at = ? WHERE id = ?", Date.now(), jobId);
    deps.onDone?.();
  } finally { active.delete(jobId); }
}
export async function resumeJobs(deps) {
  for (const j of await db.all("SELECT id FROM import_jobs WHERE status = 'running'")) runJob(j.id, deps).catch((e) => console.error('import resume', e.message));
}

const bad = (m) => Object.assign(new Error(m), { expose: true });
async function doItem(job, it, deps) {
  const d = json(it.data, {}), e = json(it.edits, {});
  if (it.item_key) {
    const dup = await db.get("SELECT i.id FROM import_items i JOIN import_jobs j ON j.id = i.job_id WHERE j.user_id = ? AND j.host = ? AND i.item_key = ? AND i.status = 'ok' AND i.id <> ?", job.user_id, job.host, it.item_key, it.id);
    if (dup) throw bad('Already imported before');
  }
  const title = clip(e.title || d.title, 80), description = clip(e.description ?? d.description, 1000), price = e.price ?? null;
  const category = e.category || d.category || '';
  if (title.length < 3) throw bad('Needs a title');
  if (description.length < 10) throw bad('Needs a description (10+ characters)');
  if (!Number.isInteger(price) || price < 1 || price > 1_000_000) throw bad('Needs a price in ₹');
  if (!CATEGORIES.includes(category)) throw bad('Needs a category');
  const quantity = Number.isInteger(e.quantity) && e.quantity >= 1 ? e.quantity : DEFAULT_QTY;
  let media = [];
  if (d.manual) media = e.media || [];
  else {
    const keep = Array.isArray(e.keep) ? e.keep : (d.images || []).map((_, i) => i).slice(0, 3);
    for (const i of keep) {
      const url = d.images[i];
      try {
        const r = await safeGet(url, { maxBytes: 8 * 1024 * 1024, timeout: 12000, accept: 'image/*' });
        const mime = r.status === 200 ? sniffImage(r.body) : null;
        if (mime) media.push(await deps.store(r.body, mime));
      } catch { /* try the next photo */ }
    }
  }
  if (!media.length) throw bad(d.manual ? 'Needs a photo' : 'Photo could not be copied');
  const l = await saveListing(job.user_id, null, { title, description, category, condition: job.condition, brand: d.brand || '', sku: d.sku || '', quantity, format: 'buy_now', price, shippingId: job.shipping_id, media }, deps.cleanUrl);
  const r = await publishListing(job.user_id, l.id);
  let pitchBy = null;
  if (job.ai_avatar && r.auctionId) pitchBy = await prepareAiHost(job, r.auctionId, { title, description, price, category, brand: d.brand || '', condition: job.condition }).catch((e) => { console.error('import pitch', e.message); return null; });
  return { auctionId: r.auctionId || null, pitchBy };
}

// ---------- the AI avatar host for an imported product ----------
// The pitch is written from the product's own facts. Any number the AI writes must already be in those facts, otherwise
// that language is dropped. When the AI is off, busy or fails, a plain pitch is built by code from the same facts.
// The host is saved SWITCHED OFF: the seller reviews the pitches and switches them on.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function pitchIsSafe(text, facts) {
  const known = new Set(String(facts).replace(/,/g, '').match(/[0-9]+/g) || []);
  const digits = String(text).replace(/,/g, '').match(/\p{Nd}+/gu) || [];
  return digits.every((d) => /^[0-9]+$/.test(d) && known.has(d)); // native-script digits are refused, plain numbers must already be in the facts
}
export function templatePitch({ title, description, price }) {
  const first = String(description || '').replace(/\s+/g, ' ').trim().match(/^[^.!?\n]{10,160}[.!?]?/)?.[0] || '';
  const bits = [`Hello and welcome! This is ${title}.`, first && (/[.!?]$/.test(first) ? first : first + '.'), `It is priced at Rs ${price}.`, 'Ask me anything, or add it to your cart.'];
  return bits.filter(Boolean).join(' ').slice(0, 700);
}
async function prepareAiHost(job, auctionId, f) {
  const langs = String(job.ai_langs || 'en').split(',').filter(Boolean);
  const facts = [`Product: ${f.title}`, `Category: ${f.category}`, f.condition && `Condition: ${f.condition}`, f.brand && `Brand: ${f.brand}`, `Price: Rs ${f.price}`, `Details: ${clip(f.description, 600)}`].filter(Boolean).join('\n');
  let pitch = {}, by = 'template';
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await draftPitch(facts, langs).catch(() => ({ ok: false }));
    if (r.ok) { for (const [l, t] of Object.entries(r.pitch)) if (pitchIsSafe(t, facts)) pitch[l] = t; break; }
    if (r.reason === 'busy' && attempt === 0) await sleep(process.env.IMPORT_PITCH_WAIT_MS ? Number(process.env.IMPORT_PITCH_WAIT_MS) : 5000); else break;
  }
  if (Object.keys(pitch).length) by = 'ai';
  else {
    let t = templatePitch(f);
    if ((await scanChat(t)).reasons.length) t = templatePitch({ ...f, description: '' });
    pitch = { en: t };
  }
  await saveAiHost(job.user_id, auctionId, { avatar: job.ai_avatar, pitch, enabled: false });
  return by;
}

// The seller reviews the pitches after listing and switches the hosts on.
export async function listPitches(userId, jobId) {
  const job = await db.get('SELECT id, ai_avatar FROM import_jobs WHERE id = ? AND user_id = ?', jobId, userId);
  if (!job) throw new HttpError(404, 'Import not found');
  const rows = await db.all("SELECT id, data, edits, auction_id, pitch_by FROM import_items WHERE job_id = ? AND sel = 1 AND status = 'ok' AND auction_id IS NOT NULL ORDER BY id", jobId);
  const out = [];
  for (const r of rows) {
    const host = await getAiHost(r.auction_id, userId);
    if (!host) continue;
    const d = json(r.data, {}), e = json(r.edits, {});
    out.push({ auctionId: r.auction_id, title: e.title || d.title, by: r.pitch_by || 'template', enabled: host.enabled, avatar: host.avatar, pitch: host.pitch, primary: host.primary });
  }
  return { avatar: job.ai_avatar, langs: LANGS, items: out };
}
export async function applyPitches(userId, jobId, items) {
  const ok = new Map((await listPitches(userId, jobId)).items.map((i) => [i.auctionId, i]));
  let saved = 0; const failed = [];
  for (const it of (Array.isArray(items) ? items : []).slice(0, 400)) {
    const cur = ok.get(Number(it.auctionId));
    if (!cur) { failed.push({ auctionId: it.auctionId, error: 'Not part of this import' }); continue; }
    const host = await getAiHost(cur.auctionId, userId);
    try { await saveAiHost(userId, cur.auctionId, { avatar: host.avatar, pitch: it.pitch && typeof it.pitch === 'object' ? it.pitch : host.pitch, faq: host.faq, info: host.info, enabled: it.enabled !== false }); saved++; } catch (e) { failed.push({ auctionId: cur.auctionId, title: cur.title, error: e.message }); }
  }
  return { saved, failed };
}

// ---------- progress ----------
export async function jobView(userId, jobId) {
  const job = await db.get('SELECT * FROM import_jobs WHERE id = ? AND user_id = ?', jobId, userId);
  if (!job) throw new HttpError(404, 'Import not found');
  const rows = await db.all('SELECT id, data, edits, status, reason, auction_id FROM import_items WHERE job_id = ? AND sel = 1 ORDER BY id', jobId);
  const items = rows.map((r) => { const d = json(r.data, {}), e = json(r.edits, {}); return { id: r.id, title: e.title || d.title, status: r.status, reason: r.reason, auctionId: r.auction_id }; });
  const n = (s) => items.filter((i) => i.status === s).length;
  return { id: job.id, status: job.status, host: job.host, ai: !!job.ai_avatar, total: items.length, ok: n('ok'), failed: n('fail'), waiting: n('pending'), items };
}
export async function latestJob(userId) {
  const j = await db.get("SELECT id FROM import_jobs WHERE user_id = ? AND status IN ('running','done') ORDER BY id DESC LIMIT 1", userId);
  return j ? jobView(userId, j.id) : null;
}
