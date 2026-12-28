// Product vectors for Genie's "search by meaning". Stored as base64 float32 on the auction row, mirrored in memory.
import { db } from './db.js';
import { geminiEmbed, embedOn } from './gemini.js';

const vecs = new Map(); // auction id -> Float32Array
let loaded = false; let busy = false; let lastRun = 0;
const enc = (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64');
const dec = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
export const productText = (a) => [a.title, a.subtitle, a.category, a.color, a.keywords, a.good_for].filter(Boolean).join('. ').replace(/\s+/g, ' ').slice(0, 600);

export async function vectors() {
  if (!loaded) {
    for (const r of await db.all('SELECT id, embedding FROM auctions WHERE embedding IS NOT NULL')) vecs.set(Number(r.id), dec(r.embedding));
    loaded = true;
  }
  return vecs;
}

// Embeds up to `limit` active products that have no vector yet, in one request.
let retry = null;
const later = (ms = 2000) => { if (!retry) retry = setTimeout(() => { retry = null; embedPending(); }, ms).unref(); };
export async function embedPending(limit = 40) {
  if (!embedOn()) return 0;
  if (busy || Date.now() - lastRun < 1500) { later(); return 0; } // a run is under way or just ended: try again shortly, so no new product is skipped
  busy = true; lastRun = Date.now();
  try {
    await vectors();
    const rows = await db.all("SELECT id, title, subtitle, category, color, keywords, good_for FROM auctions WHERE embedding IS NULL AND removed = 0 AND status = 'active' ORDER BY id DESC LIMIT ?", limit);
    if (!rows.length) return 0;
    const out = await geminiEmbed(rows.map(productText), 'RETRIEVAL_DOCUMENT');
    if (!out) return 0;
    if (rows.length === limit) later(500); // more waiting
    for (let i = 0; i < rows.length; i++) { await db.run('UPDATE auctions SET embedding = ? WHERE id = ?', enc(out[i]), rows[i].id); vecs.set(Number(rows[i].id), out[i]); }
    return rows.length;
  } catch (e) { console.error('embed:', e.message); return 0; } finally { busy = false; }
}

const qcache = new Map();
export async function embedQuery(text) {
  const key = String(text).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!key) return null;
  if (qcache.has(key)) return qcache.get(key);
  const out = await geminiEmbed([key], 'RETRIEVAL_QUERY');
  if (!out) return null;
  qcache.set(key, out[0]);
  if (qcache.size > 300) qcache.delete(qcache.keys().next().value);
  return out[0];
}
export const similarity = (a, b) => { let n = 0; const m = Math.min(a.length, b.length); for (let i = 0; i < m; i++) n += a[i] * b[i]; return n; };
