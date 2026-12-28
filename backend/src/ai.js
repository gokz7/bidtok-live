// AI host: a seller picks a cartoon avatar and types what to say about a fixed-price product.
// Viewers' phones do the speaking (browser voices), so this server only stores and validates the text.
import { bus } from './events.js';
import { db, tx } from './db.js';
import { HttpError } from './auctions.js';
import { scanChat } from './console.js';
import { geminiOn, geminiReply, geminiSpeech, lastTtsError } from './gemini.js';

export const LANGS = { en: 'English', hi: 'हिन्दी', ta: 'தமிழ்', te: 'తెలుగు', ml: 'മലയാളം', kn: 'ಕನ್ನಡ' };
export const AVATARS = ['priya', 'arjun', 'meena', 'ravi', 'anita', 'kabir', 'nova', 'kiko', 'sage', 'pixel', 'mira', 'bolt'];
const MAX_FAQ = 12, PITCH = 1200, ANS = 400, QUE = 160, KW = 200, INFO = 1500;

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


export async function cleanFaq(input) {
  const faqIn = Array.isArray(input) ? input.slice(0, MAX_FAQ) : [];
  const faq = [];
  for (const f of faqIn) {
    const q = await langMap('Question', f?.q, QUE), ans = await langMap('Answer', f?.a, ANS);
    const kw = txt(f?.kw, KW);
    if (!Object.keys(ans).length && !kw && !Object.keys(q).length) continue; // blank row
    if (!Object.keys(ans).length) throw new HttpError(400, 'Every question needs an answer');
    if (norm(kw).split(/[,;\n]/).map((k) => k.trim()).filter((k) => k.length >= 2).length === 0) throw new HttpError(400, 'Add at least one keyword to each question, so the avatar knows when to answer it');
    faq.push({ id: faq.length + 1, q, a: ans, kw });
  }
  return faq;
}

export async function cleanScript(label, obj) {
  const m = await langMap(label, obj, PITCH);
  if (!Object.keys(m).length) throw new HttpError(400, 'Write what the avatar should say, in at least one language');
  for (const k of Object.keys(m)) m[k] = m[k].replace(/[*_#`]+/g, '').replace(/(^|\s)[\u2022\u00B7\u25AA]\s*/g, '$1').replace(/\s+/g, ' ').trim(); // pasted bullets and markdown would be read out loud
  if (Object.values(m).some((t) => t.length < 20)) throw new HttpError(400, 'Each script needs at least 20 characters');
  return m;
}

// Which of our six languages is this text written in? (script check; Latin text counts as English)
export function detectLang(t) {
  const s = String(t || '');
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/[\u0B80-\u0BFF]/.test(s)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(s)) return 'te';
  if (/[\u0D00-\u0D7F]/.test(s)) return 'ml';
  if (/[\u0C80-\u0CFF]/.test(s)) return 'kn';
  return 'en';
}

export const ASK_SELLER = {
  en: 'Good question! Please ask the seller directly.',
  hi: 'अच्छा सवाल! कृपया विक्रेता से सीधे पूछें।',
  ta: 'நல்ல கேள்வி! விற்பனையாளரிடம் நேரடியாகக் கேளுங்கள்.',
  te: 'మంచి ప్రశ్న! దయచేసి విక్రేతను నేరుగా అడగండి.',
  ml: 'നല്ല ചോദ്യം! ദയവായി വിൽപ്പനക്കാരനോട് നേരിട്ട് ചോദിക്കൂ.',
  kn: 'ಒಳ್ಳೆಯ ಪ್ರಶ್ನೆ! ದಯವಿಟ್ಟು ಮಾರಾಟಗಾರರನ್ನು ನೇರವಾಗಿ ಕೇಳಿ.',
};

export function matchFaq(faq, text) {
  const t = norm(text);
  let best = null, bestHits = 0;
  for (const f of faq || []) {
    const hits = norm(f.kw).split(/[,;\n]/).map((k) => k.trim()).filter((k) => k.length >= 2 && t.includes(k)).length;
    if (hits > bestHits) { best = f; bestHits = hits; }
  }
  return best;
}
const isQuestion = (t) => /[?？]/.test(t);
const pickLang = (map, want, primary) => (map[want] ? want : map[primary] ? primary : Object.keys(map)[0]);

export async function saveAiHost(userId, auctionId, body) {
  const a = await db.get('SELECT id, seller_id, kind, removed FROM auctions WHERE id = ?', auctionId);
  if (!a || a.seller_id !== userId || a.removed) throw new HttpError(404, 'Listing not found');
  if (a.kind !== 'fixed') throw new HttpError(400, 'The AI host works on fixed-price products. Auctions are not supported yet.');
  const avatar = AVATARS.includes(body?.avatar) ? body.avatar : null;
  if (!avatar) throw new HttpError(400, 'Pick an avatar');
  const pitch = await langMap('Pitch', body?.pitch, PITCH);
  if (!Object.keys(pitch).length) throw new HttpError(400, 'Write what the avatar should say, in at least one language');
  if (Object.values(pitch).some((t) => t.length < 20)) throw new HttpError(400, 'Each pitch needs at least 20 characters');
  const faq = await cleanFaq(body?.faq);
  const info = await cleanText('Extra details', txt(body?.info, INFO));
  const primary = Object.keys(pitch)[0];
  const enabled = body?.enabled === false ? 0 : 1;
  const now = Date.now();
  const ex = await db.get('SELECT auction_id FROM ai_hosts WHERE auction_id = ?', auctionId);
  if (ex) await db.run('UPDATE ai_hosts SET avatar = ?, primary_lang = ?, pitch = ?, faq = ?, info = ?, enabled = ?, updated_at = ? WHERE auction_id = ?', avatar, primary, JSON.stringify(pitch), JSON.stringify(faq), info, enabled, now, auctionId);
  else await db.run('INSERT INTO ai_hosts (auction_id, user_id, avatar, primary_lang, pitch, faq, info, enabled, updated_at) VALUES (?,?,?,?,?,?,?,?,?)', auctionId, userId, avatar, primary, JSON.stringify(pitch), JSON.stringify(faq), info, enabled, now);
  if (enabled) bus.emit('lot:live', String(auctionId)); // an AI-hosted item counts as live for Genie alerts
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
    auctionId, avatar: r.avatar, primary: r.primary_lang, enabled: !!r.enabled, pitch: parse(r.pitch, {}), ...(owner ? { info: r.info || '' } : {}),
    faq: faq.map((f) => (owner ? f : { id: f.id, q: f.q, a: f.a })), langs: LANGS, updatedAt: Number(r.updated_at),
  };
}

const lastSay = new Map(); // auctionId -> last time the avatar answered (stops chat spam from triggering a flood)

// What the model may use when answering in a live room: the listing's own fields, the seller's script and extra details.
async function roomInfo(auctionId, hostRow) {
  const a = await db.get('SELECT title, subtitle, category, item_condition, size, start_price, buy_now_price, stock FROM auctions WHERE id = ?', auctionId);
  const bits = [`Product: ${a.title}`, a.subtitle && `Headline: ${a.subtitle}`, `Category: ${a.category}`, a.item_condition && `Condition: ${a.item_condition}`, a.size && `Size: ${a.size}`,
    `Price: Rs ${a.buy_now_price || a.start_price}`, a.stock != null && `In stock: ${a.stock}`];
  const pitch = Object.values(parse(hostRow.pitch, {}))[0];
  if (pitch) bits.push(`Seller's pitch: ${pitch}`);
  if (hostRow.info) bits.push(`Extra details: ${hostRow.info}`);
  for (const f of parse(hostRow.faq, [])) { const q = Object.values(f.q || {})[0], an = Object.values(f.a || {})[0]; if (an) bits.push(`Q: ${q || f.kw}\nA: ${an}`); }
  return bits.filter(Boolean).join('\n');
}

// Decide whether a viewer's chat message should make the avatar answer.
// Returns { faqId } (an FAQ the seller wrote, or 0 for "ask the seller") or { text, lang } (written by the AI model), or null for no reply.
export async function answerFor(auctionId, askerId, text) {
  const r = await db.get('SELECT h.*, a.seller_id FROM ai_hosts h JOIN auctions a ON a.id = h.auction_id WHERE h.auction_id = ?', auctionId);
  if (!r || !r.enabled || r.seller_id === askerId) return null;
  const now = Date.now();
  if (now - (lastSay.get(auctionId) || 0) < 6000) return null;
  lastSay.set(auctionId, now);
  const hit = matchFaq(parse(r.faq, []), text);
  if (hit) return { faqId: hit.id };
  const ai = await geminiReply({ info: await roomInfo(auctionId, r), question: text });
  if (ai) return { text: ai.text, lang: ai.lang };
  if (isQuestion(text)) return { faqId: 0 };
  lastSay.delete(auctionId); // nothing was said, so do not block the next real question
  return null;
}

// ---------- AI video posts ----------
export async function createAiPost(userId, body) {
  const avatar = AVATARS.includes(body?.avatar) ? body.avatar : null;
  if (!avatar) throw new HttpError(400, 'Pick an avatar');
  const script = await cleanScript('Script', body?.script);
  const faq = await cleanFaq(body?.faq);
  const info = await cleanText('Extra details', txt(body?.info, INFO));
  const caption = await cleanText('Caption', txt(body?.caption, 300));
  let linked = null;
  if (body?.auctionId) {
    const n = Number(body.auctionId);
    const a = Number.isSafeInteger(n) && n > 0 && n <= 2_147_483_647 ? await db.get('SELECT seller_id FROM auctions WHERE id = ? AND removed = 0', n) : null;
    if (!a || a.seller_id !== userId) throw new HttpError(403, 'You can only link your own products');
    linked = n;
  }
  const photo = typeof body?.mediaUrl === 'string' && body.mediaUrl && !/\/video\/|\.(mp4|webm|mov)(\?|$)/i.test(body.mediaUrl) ? body.mediaUrl : null; // optional product photo, already checked by the route
  const primary = Object.keys(script)[0];
  const id = await tx(async (t) => {
    const pid = await t.insert('INSERT INTO posts (user_id, caption, media_url, media_type, auction_id, created_at) VALUES (?,?,?,?,?,?)', userId, caption, photo, photo ? 'image' : null, linked, Date.now());
    await t.run('INSERT INTO ai_scripts (post_id, avatar, primary_lang, script, info, faq) VALUES (?,?,?,?,?,?)', pid, avatar, primary, JSON.stringify(script), info, JSON.stringify(faq));
    return pid;
  });
  generateAudio(id, avatar, script).catch(() => {}); // runs in the background; the post is usable straight away
  return id;
}

// One spoken clip per language, made once when the post is created (viewers never trigger calls). Only the newest AUDIO_KEEP posts keep clips.
const AUDIO_KEEP = Number(process.env.AI_AUDIO_KEEP || 40);
export async function generateAudio(postId, avatar, script) {
  for (const [lang, text] of Object.entries(script)) {
    const wav = await geminiSpeech({ text, avatar });
    if (!wav) continue;
    await db.run('INSERT INTO ai_audio (post_id, lang, wav, created_at) VALUES (?,?,?,?) ON CONFLICT (post_id, lang) DO UPDATE SET wav = EXCLUDED.wav', postId, lang, wav, Date.now());
  }
  await db.run('DELETE FROM ai_audio WHERE post_id NOT IN (SELECT post_id FROM ai_audio GROUP BY post_id ORDER BY MAX(created_at) DESC LIMIT ?)', AUDIO_KEEP);
}

// The owner can (re)make the voice for one of their posts; returns what happened so a failure is visible instead of silent.
export async function regenerateAudio(userId, postId) {
  const r = await db.get('SELECT s.avatar, s.script, p.user_id FROM ai_scripts s JOIN posts p ON p.id = s.post_id WHERE s.post_id = ? AND p.removed = 0', postId);
  if (!r) throw new HttpError(404, 'Not an AI post');
  if (r.user_id !== userId) throw new HttpError(403, 'Only the owner can do this');
  if (!geminiOn()) return { ok: false, reason: 'GEMINI_API_KEY is not set on the server', audio: [] };
  await db.run('DELETE FROM ai_audio WHERE post_id = ?', postId);
  await generateAudio(postId, r.avatar, parse(r.script, {}));
  const audio = (await db.all('SELECT lang FROM ai_audio WHERE post_id = ?', postId)).map((x) => x.lang);
  return { ok: audio.length > 0, reason: audio.length ? '' : lastTtsError() || 'Gemini returned no audio', audio };
}

export async function getAiAudio(postId, lang) {
  const r = await db.get('SELECT a.wav FROM ai_audio a JOIN posts p ON p.id = a.post_id WHERE a.post_id = ? AND a.lang = ? AND p.removed = 0', postId, String(lang).slice(0, 3));
  return r ? Buffer.from(r.wav) : null;
}

export async function getAiScript(postId) {
  const r = await db.get('SELECT s.*, p.removed FROM ai_scripts s JOIN posts p ON p.id = s.post_id WHERE s.post_id = ?', postId);
  if (!r || r.removed) return null;
  const audio = (await db.all('SELECT lang FROM ai_audio WHERE post_id = ?', postId)).map((x) => x.lang);
  return { postId, avatar: r.avatar, primary: r.primary_lang, audio, pitch: parse(r.script, {}), faq: parse(r.faq, []).map((f) => ({ id: f.id, q: f.q, a: f.a })) };
}

const postCool = new Map(); // postId -> [timestamps of AI replies], keeps replies to a few per minute
// Called after someone comments on an AI post. Writes the avatar's reply as a comment (flagged ai) from the post owner's account.
// Friendly one-liners for "hi" and "thanks", so the avatar is not silent on those and no AI quota is spent on them.
const GREET = /^\s*(hi+|hello+|hey+|hii+|namaste|namaskar|vanakkam|namaskaram|namaskara|good (morning|evening|afternoon)|\u0928\u092E\u0938\u094D\u0924\u0947|\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD|\u0C28\u0C2E\u0C38\u0C4D\u0C15\u0C3E\u0C30\u0C02|\u0D28\u0D2E\u0D38\u0D4D\u0D15\u0D3E\u0D30\u0D02|\u0CA8\u0CAE\u0CB8\u0CCD\u0C95\u0CBE\u0CB0)\s*[!.]*\s*$/i;
const THANKS = /^\s*(thanks?( you)?|thank u|thx|ty|nandri|dhanyavad|shukriya|\u0928\u094D\u092F\u0935\u093E\u0926|\u0BA8\u0BA9\u0BCD\u0BB1\u0BBF)\s*[!.]*\s*$/i;
const GREET_REPLY = {
  en: 'Hi! I am the AI host. Ask me anything about this product, like price, size or delivery.',
  hi: '\u0928\u092E\u0938\u094D\u0924\u0947! \u092E\u0948\u0902 AI \u0939\u094B\u0938\u094D\u091F \u0939\u0942\u0901\u0964 \u0907\u0938 \u092A\u094D\u0930\u094B\u0921\u0915\u094D\u091F \u0915\u0947 \u092C\u093E\u0930\u0947 \u092E\u0947\u0902 \u0915\u0941\u091B \u092D\u0940 \u092A\u0942\u091B\u093F\u090F\u0964',
  ta: '\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD! \u0BA8\u0BBE\u0BA9\u0BCD AI \u0BB9\u0BCB\u0BB8\u0BCD\u0B9F\u0BCD. \u0B87\u0BA8\u0BCD\u0BA4 \u0BAA\u0BCA\u0BB0\u0BC1\u0BB3\u0BCD \u0BAA\u0BB1\u0BCD\u0BB1\u0BBF \u0B8E\u0BA4\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0B95\u0BC7\u0BB3\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.',
  te: '\u0C28\u0C2E\u0C38\u0C4D\u0C15\u0C3E\u0C30\u0C02! \u0C28\u0C47\u0C28\u0C41 AI \u0C39\u0C4B\u0C38\u0C4D\u0C1F\u0C4D. \u0C08 \u0C09\u0C24\u0C4D\u0C2A\u0C24\u0C4D\u0C24\u0C3F \u0C17\u0C41\u0C30\u0C3F\u0C02\u0C1A\u0C3F \u0C0F\u0C26\u0C48\u0C28\u0C3E \u0C05\u0C21\u0C17\u0C02\u0C21\u0C3F.',
  ml: '\u0D28\u0D2E\u0D38\u0D4D\u0D15\u0D3E\u0D30\u0D02! \u0D1E\u0D3E\u0D7B AI \u0D39\u0D4B\u0D38\u0D4D\u0D31\u0D4D\u0D31\u0D4D \u0D06\u0D23\u0D4D. \u0D08 \u0D09\u0D7D\u0D2A\u0D4D\u0D2A\u0D28\u0D4D\u0D28\u0D24\u0D4D\u0D24\u0D46\u0D15\u0D4D\u0D15\u0D41\u0D31\u0D3F\u0D1A\u0D4D\u0D1A\u0D4D \u0D0E\u0D28\u0D4D\u0D24\u0D41\u0D02 \u0D1A\u0D4B\u0D26\u0D3F\u0D15\u0D4D\u0D15\u0D42.',
  kn: '\u0CA8\u0CAE\u0CB8\u0CCD\u0C95\u0CBE\u0CB0! \u0CA8\u0CBE\u0CA8\u0CC1 AI \u0CB9\u0CCB\u0CB8\u0CCD\u0C9F\u0CCD. \u0C88 \u0CB5\u0CB8\u0CCD\u0CA4\u0CC1\u0CB5\u0CBF\u0CA8 \u0CAC\u0C97\u0CCD\u0C97\u0CC6 \u0CAF\u0CBE\u0CB5\u0CC1\u0CA6\u0CA8\u0CCD\u0CA8\u0CC1 \u0C95\u0CC7\u0CB3\u0CBF.',
};
const THANKS_REPLY = { en: 'You are welcome! Ask me if you have any other question.' };
export async function replyToComment(postId, commenterId, text) {
  const r = await db.get('SELECT s.*, p.user_id AS owner FROM ai_scripts s JOIN posts p ON p.id = s.post_id WHERE s.post_id = ? AND p.removed = 0', postId);
  if (!r || r.owner === commenterId) return null;
  const now = Date.now();
  const recent = (postCool.get(postId) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 4) return null;
  postCool.set(postId, [...recent, now]);
  const faq = parse(r.faq, []);
  let reply = null;
  if (GREET.test(text)) reply = GREET_REPLY[detectLang(text)] || GREET_REPLY.en;
  else if (THANKS.test(text)) reply = THANKS_REPLY.en;
  const hit = reply ? null : matchFaq(faq, text);
  if (hit) { const l = pickLang(hit.a, detectLang(text), r.primary_lang); reply = hit.a[l]; }
  if (!reply) {
    const post = await db.get('SELECT caption, auction_id FROM posts WHERE id = ?', postId);
    const bits = [`Post: ${post.caption || ''}`, ...Object.values(parse(r.script, {})).slice(0, 1).map((x) => `Script: ${x}`), r.info && `Extra details: ${r.info}`,
      ...faq.map((f) => `Q: ${Object.values(f.q || {})[0] || f.kw}\nA: ${Object.values(f.a || {})[0]}`)];
    if (post.auction_id) { const a = await db.get('SELECT title, category, item_condition, size, start_price, buy_now_price, stock FROM auctions WHERE id = ?', post.auction_id); if (a) bits.push(`Product: ${a.title}, ${a.category}${a.item_condition ? ', ' + a.item_condition : ''}${a.size ? ', size ' + a.size : ''}, Rs ${a.buy_now_price || a.start_price}, in stock ${a.stock ?? 'n/a'}`); }
    const g = await geminiReply({ info: bits.filter(Boolean).join('\n'), question: text });
    if (g) reply = g.text;
  }
  if (!reply && isQuestion(text)) reply = ASK_SELLER[detectLang(text)];
  if (!reply) return null;
  return db.insert('INSERT INTO post_comments (post_id, user_id, text, created_at, ai) VALUES (?,?,?,?,1)', postId, r.owner, reply, Date.now());
}
