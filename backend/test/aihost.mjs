// v28: AI host (avatar + pitch + FAQ in six languages). FRESH server.
import { io } from 'socket.io-client';
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const L = async (e) => { const r = await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' }); return { t: r.data.token, id: r.data.user.id }; };
const S = await L('seller@demo.com'), B1 = await L('buyer1@demo.com'), B2 = await L('buyer2@demo.com');
let r;
r = await call('POST', '/api/auctions', S.t, { kind: 'fixed', title: 'AI Test Kurta', category: 'Fashion', price: 1500, stock: 5 }); const fx = r.data.auction.id;
const au = (await call('GET', '/api/auctions', S.t)).data.auctions.find((a) => a.kind === 'auction' && a.sellerId === S.id)?.id;
const good = {
  avatar: 'nova', pitch: { en: 'Hello! This is a handmade cotton kurta, soft and breathable, in size M and L.', ta: 'வணக்கம்! இது கையால் செய்யப்பட்ட பருத்தி குர்தா, மென்மையாக இருக்கும்.', hi: 'नमस्ते! यह हाथ से बना सूती कुर्ता है, बहुत आरामदायक।' },
  faq: [
    { q: { en: 'What sizes are there?' }, a: { en: 'Sizes M and L are available.', ta: 'M மற்றும் L அளவுகள் உள்ளன.' }, kw: 'size, sizes, அளவு, साइज' },
    { q: { en: 'Delivery time?' }, a: { en: 'Delivery takes 4 to 6 days.' }, kw: 'delivery, shipping, ship, எத்தனை நாள்' },
  ],
};

r = await call('GET', '/api/ai-host/options', B1.t); check('options list six languages and avatars', Object.keys(r.data.langs).length === 6 && r.data.avatars.length === 6);
r = await call('PUT', `/api/sell/ai-host/${fx}`, B1.t, good); check('another user cannot set it up', r.status === 404 || r.status === 403, r.status);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, avatar: 'dragon' }); check('unknown avatar rejected', r.status === 400);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, pitch: {} }); check('empty pitch rejected', r.status === 400);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, pitch: { en: 'too short' } }); check('very short pitch rejected', r.status === 400);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, pitch: { en: 'Great kurta. Please WhatsApp me for a cheaper price today.' } }); check('off-app contact in the pitch is rejected', r.status === 400 && /ShopOn/.test(r.data.error), r.data.error);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, pitch: { en: 'Call 9876543210 to buy this lovely cotton kurta now.' } }); check('phone number in the pitch is rejected', r.status === 400);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, faq: [{ q: { en: 'x' }, a: { en: 'Pay on upi to me' }, kw: 'pay' }] }); check('off-app text in an answer is rejected', r.status === 400);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, faq: [{ q: { en: 'x' }, a: { en: 'ok fine' }, kw: '' }] }); check('a question without keywords is rejected', r.status === 400);
check('seller has an auction to test with', !!au); r = await call('PUT', `/api/sell/ai-host/${au}`, S.t, good); check('auctions are not supported yet', r.status === 400);

r = await call('GET', `/api/auctions/${fx}/ai-host`, B1.t); check('nothing before setup', r.status === 404);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, good); check('seller saves the AI host', r.status === 200 && r.data.avatar === 'nova' && r.data.primary === 'en' && r.data.faq.length === 2, r.data.error);
check('all three pitch languages stored (Tamil and Hindi survive)', r.data.pitch.ta?.includes('வணக்கம்') && r.data.pitch.hi?.includes('नमस्ते'));
r = await call('GET', `/api/auctions/${fx}/ai-host`, B1.t); check('viewers can read it', r.status === 200 && r.data.faq.length === 2);
check('viewers do not get the keywords', r.data.faq.every((f) => f.kw === undefined));
r = await call('GET', `/api/auctions/${fx}/ai-host`, S.t); check('the seller gets keywords back to edit', r.data.faq[0].kw.includes('size'));
r = await call('GET', `/api/auctions/${fx}/ai-host`, null); check('login required', r.status === 401);

// chat answers
const sock = (token) => new Promise((res, rej) => { const s = io(BASE, { auth: { token }, transports: ['websocket'] }); s.on('connect', () => res(s)); s.on('connect_error', rej); });
const sb = await sock(B1.t), sb2 = await sock(B2.t), ss = await sock(S.t);
for (const s of [sb, sb2, ss]) await new Promise((res) => { s.emit('join_auction', fx, () => res()); setTimeout(res, 400); });
const say = []; sb2.on('ai_say', (p) => say.push(p));
const send = (s, text) => new Promise((res) => s.emit('chat_message', { auctionId: fx, text }, res));
const wait = (ms) => new Promise((r2) => setTimeout(r2, ms));
await send(sb, 'what sizes do you have'); await wait(500);
check('FAQ question makes the avatar answer (everyone in the room hears it)', say.length === 1 && say[0].faqId === 1, JSON.stringify(say));
await send(sb, 'and delivery?'); await wait(500);
check('answers are rate limited to one per few seconds', say.length === 1);
await wait(6200);
await send(sb, 'how long does delivery take'); await wait(500);
check('second FAQ matches after the pause', say.length === 2 && say[1].faqId === 2, JSON.stringify(say));
await wait(6200);
await send(sb, 'is it machine washable?'); await wait(500);
check('unknown question gets the "ask the seller" reply (faqId 0)', say.length === 3 && say[2].faqId === 0);
await wait(6200);
await send(sb, 'nice kurta!'); await wait(500);
check('a comment that is not a question gets no reply', say.length === 3);
await send(ss, 'what sizes?'); await wait(500);
check('the seller’s own messages never trigger the avatar', say.length === 3);
await wait(6200);
await send(sb, 'என்ன அளவு இருக்கு'); await wait(500);
check('Tamil keyword matches', say.length === 4 && say[3].faqId === 1, JSON.stringify(say[3]));

// disable
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, enabled: false }); check('seller can switch it off', r.status === 200 && r.data.enabled === false);
r = await call('GET', `/api/auctions/${fx}/ai-host`, B1.t); check('viewers see nothing when it is off', r.status === 404);
r = await call('GET', `/api/auctions/${fx}/ai-host`, S.t); check('the seller still sees the settings', r.status === 200 && r.data.enabled === false);
await wait(6200); await send(sb, 'what sizes?'); await wait(500);
check('no answers while off', say.length === 4);
r = await call('PUT', `/api/sell/ai-host/${fx}`, S.t, { ...good, pitch: { kn: 'ನಮಸ್ಕಾರ! ಇದು ಕೈಯಿಂದ ಮಾಡಿದ ಹತ್ತಿ ಕುರ್ತಾ ಆಗಿದೆ.' }, enabled: true }); check('a Kannada-only pitch is fine and sets the main language', r.status === 200 && r.data.primary === 'kn');
sb.close(); sb2.close(); ss.close();
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
