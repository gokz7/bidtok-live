// AI host: a seller picks a cartoon avatar and types what to say about a fixed-price product.
// Viewers' phones do the speaking (browser voices), so this server only stores and validates the text.
import { db } from './db.js';
import { HttpError } from './auctions.js';
import { scanChat } from './console.js';

export const LANGS = { en: 'English', hi: 'हिन्दी', ta: 'தமிழ்', te: 'తెలుగు', ml: 'മലയാളം', kn: 'ಕನ್ನಡ' };
export const AVATARS = ['nova', 'kiko', 'sage', 'pixel', 'mira', 'bolt'];
const MAX_FAQ = 12, PITCH = 1200, ANS = 400, QUE = 160, KW = 200;

const txt = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s) => String(s || '').normalize('NFC').toLowerCase();

async function cleanText(label, s) {
  if (!s) return s;
  const { reasons } = await scanChat(s);
  if (reasons.length) throw new HttpError(400, `${label}: remove the ${reasons[0].toLowerCase()}. Buyers must stay on ShopOn.`);
  return s;
}

// text maps look like { en: '...', hi: '...' }; keep only known languages with text in them
async function langMap(label, obj, max) {
  const out = {};
  for (const l of Object.keys(LANGS)) {
    const t = txt(obj?.[l], max);
    if (t) out[l] = await cleanText(`${label} (${LANGS[l]})`, t);
  }
  return out;
}

export async function saveAiHost(userId, auctionId, body) {
  const a = await db.get('SELECT id, seller_id, kind, removed FROM auctions WHERE id = ?', auctionId);
  if (!a || a.seller_id !== userId || a.removed) throw new HttpError(404, 'Listing not found');
  if (a.kind !== 'fixed') throw new HttpError(400, 'The AI host works on fixed-price products. Auctions are not supported yet.');
  const avatar = AVATARS.includes(body?.avatar) ? body.avatar : null;
  if (!avatar) throw new HttpError(400, 'Pick an avatar');
  const pitch = await langMap('Pitch', body?.pitch, PITCH);
  if (!Object.keys(pitch).length) throw new HttpError(400, 'Write what the avatar should say, in at least one language');
  if (Object.values(pitch).some((t) => t.length < 20)) throw new HttpError(400, 'Each pitch needs at least 20 characters');
  const faqIn = Array.isArray(body?.faq) ? body.faq.slice(0, MAX_FAQ) : [];
  const faq = [];
  for (const f of faqIn) {
    const q = await langMap('Question', f?.q, QUE), ans = await langMap('Answer', f?.a, ANS);
    const kw = txt(f?.kw, KW);
    if (!Object.keys(ans).length && !kw && !Object.keys(q).length) continue; // blank row
    if (!Object.keys(ans).length) throw new HttpError(400, 'Every question needs an answer');
    if (norm(kw).split(/[,;\n]/).map((k) => k.trim()).filter((k) => k.length >= 2).length === 0) throw new HttpError(400, 'Add at least one keyword to each question, so the avatar knows when to answer it');
    faq.push({ id: faq.length + 1, q, a: ans, kw });
  }
  const primary = Object.keys(pitch)[0];
  const enabled = body?.enabled === false ? 0 : 1;
  const now = Date.now();
  const ex = await db.get('SELECT auction_id FROM ai_hosts WHERE auction_id = ?', auctionId);
  if (ex) await db.run('UPDATE ai_hosts SET avatar = ?, primary_lang = ?, pitch = ?, faq = ?, enabled = ?, updated_at = ? WHERE auction_id = ?', avatar, primary, JSON.stringify(pitch), JSON.stringify(faq), enabled, now, auctionId);
  else await db.run('INSERT INTO ai_hosts (auction_id, user_id, avatar, primary_lang, pitch, faq, enabled, updated_at) VALUES (?,?,?,?,?,?,?,?)', auctionId, userId, avatar, primary, JSON.stringify(pitch), JSON.stringify(faq), enabled, now);
  return getAiHost(auctionId, userId);
}

const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// Viewers get the public shape (no keywords). The seller asks with `owner` to get everything back for editing.
export async function getAiHost(auctionId, viewerId) {
  const r = await db.get('SELECT h.*, a.seller_id, a.removed FROM ai_hosts h JOIN auctions a ON a.id = h.auction_id WHERE h.auction_id = ?', auctionId);
  if (!r || r.removed) return null;
  const owner = viewerId === r.seller_id;
  if (!owner && !r.enabled) return null;
  const faq = parse(r.faq, []);
  return {
    auctionId, avatar: r.avatar, primary: r.primary_lang, enabled: !!r.enabled, pitch: parse(r.pitch, {}),
    faq: faq.map((f) => (owner ? f : { id: f.id, q: f.q, a: f.a })), langs: LANGS, updatedAt: Number(r.updated_at),
  };
}

const lastSay = new Map(); // auctionId -> last time the avatar answered (stops chat spam from triggering a flood)
// Decide whether a viewer's chat message should make the avatar answer. Returns { faqId } or null.
export async function answerFor(auctionId, askerId, text) {
  const r = await db.get('SELECT h.faq, h.enabled, a.seller_id FROM ai_hosts h JOIN auctions a ON a.id = h.auction_id WHERE h.auction_id = ?', auctionId);
  if (!r || !r.enabled || r.seller_id === askerId) return null;
  const now = Date.now();
  if (now - (lastSay.get(auctionId) || 0) < 6000) return null;
  const t = norm(text);
  let best = null, bestHits = 0;
  for (const f of parse(r.faq, [])) {
    const hits = norm(f.kw).split(/[,;\n]/).map((k) => k.trim()).filter((k) => k.length >= 2 && t.includes(k)).length;
    if (hits > bestHits) { best = f; bestHits = hits; }
  }
  if (!best && !/[?？]/.test(text)) return null; // only reply "ask the seller" to real questions
  lastSay.set(auctionId, now);
  return { faqId: best ? best.id : 0 };
}
