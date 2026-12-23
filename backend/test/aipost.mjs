// v29: AI video posts + avatar replies to comments (Gemini mocked). FRESH server with GEMINI_API_KEY=test-key.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const L = async (e) => { const r = await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' }); return { t: r.data.token, id: r.data.user.id, name: r.data.user.username }; };
const S = await L('seller@demo.com'), B1 = await L('buyer1@demo.com'), B2 = await L('buyer2@demo.com');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let r;
r = await call('POST', '/api/auctions', S.t, { kind: 'fixed', title: 'Post Kurta', category: 'Fashion', price: 1500, stock: 4 }); const lot = r.data.auction.id;
const good = { avatar: 'kiko', caption: 'New cotton kurta, watch the avatar explain it', auctionId: lot,
  script: { en: 'Hello everyone! This is our handmade cotton kurta. Soft, breathable and perfect for summer.', ta: 'அனைவருக்கும் வணக்கம்! இது எங்கள் கையால் செய்யப்பட்ட பருத்தி குர்தா.' },
  info: 'Cotton kurta, sizes M and L, hand wash recommended, ships in 4 to 6 days.',
  faq: [{ q: { en: 'Sizes?' }, a: { en: 'Sizes M and L are in stock.', ta: 'M மற்றும் L அளவுகள் உள்ளன.' }, kw: 'size, அளவு' }] };

r = await call('POST', '/api/ai-posts', B1.t, { ...good, auctionId: lot }); check('cannot link someone else’s product', r.status === 403 || r.status === 400, r.status);
r = await call('POST', '/api/ai-posts', S.t, { ...good, avatar: 'dragon' }); check('bad avatar rejected', r.status === 400);
r = await call('POST', '/api/ai-posts', S.t, { ...good, script: {} }); check('empty script rejected', r.status === 400);
r = await call('POST', '/api/ai-posts', S.t, { ...good, script: { en: 'Call me on 9876543210 to buy this kurta right now please.' } }); check('phone number in a script rejected', r.status === 400);
r = await call('POST', '/api/ai-posts', S.t, { ...good, info: 'pay me on upi to get a discount on this' }); check('off-app text in the extra details rejected', r.status === 400);
r = await call('POST', '/api/ai-posts', S.t, good); const post = r.data.post; check('seller creates an AI post', r.status === 200 && post?.id && post.ai === 'kiko' && post.mediaUrl === null, JSON.stringify(r.data).slice(0, 120));
r = await call('GET', `/api/users/${S.id}/posts`, B1.t); check('it shows on the seller’s profile with the avatar flag', r.data.posts.some((p) => p.id === post.id && p.ai === 'kiko'));
r = await call('GET', `/api/posts/${post.id}/ai-script`, B1.t); check('viewers can load the script and public FAQ', r.status === 200 && r.data.pitch.ta && r.data.faq.length === 1 && r.data.faq[0].kw === undefined && r.data.info === undefined);
r = await call('GET', `/api/posts/${post.id}/ai-script`, B1.t).then(async () => call('POST', '/api/posts', S.t, { caption: 'plain post' })); const plain = r.data.post;
r = await call('GET', `/api/posts/${plain.id}/ai-script`, B1.t); check('a normal post has no AI script', r.status === 404);

const comments = async (t = B1.t) => (await call('GET', `/api/posts/${post.id}/comments`, t)).data.comments;
r = await call('POST', `/api/posts/${post.id}/comments`, B1.t, { text: 'what sizes do you have' }); check('buyer comments', r.status === 200);
await wait(1200); let cs = await comments();
check('avatar replies from the FAQ, flagged as AI, from the seller account', cs.length === 2 && cs[1].ai && cs[1].username === S.name && /M and L/.test(cs[1].text), JSON.stringify(cs.map((c) => [c.ai, c.text])));
r = await call('POST', `/api/posts/${post.id}/comments`, B2.t, { text: 'is it machine washable?' }); await wait(1200); cs = await comments();
check('a question outside the FAQ is answered by the AI model', cs.some((c) => c.ai && /machine washable/.test(c.text)), JSON.stringify(cs.map((c) => c.text)));
r = await call('POST', `/api/posts/${post.id}/comments`, B1.t, { text: 'தமிழில் எவ்வளவு?' }); await wait(1200); cs = await comments();
check('an unanswerable question gets "ask the seller" in Tamil', cs.some((c) => c.ai && /விற்பனையாளரிடம்/.test(c.text)), JSON.stringify(cs.map((c) => c.text)));
const n0 = cs.length;
r = await call('POST', `/api/posts/${post.id}/comments`, B2.t, { text: 'lovely colour' }); await wait(1000); cs = await comments();
check('a comment that is not a question gets no AI reply', cs.length === n0 + 1);
r = await call('POST', `/api/posts/${post.id}/comments`, S.t, { text: 'thanks everyone, ask me anything?' }); await wait(1000); cs = await comments();
check('the seller’s own comment gets no AI reply', cs.length === n0 + 2);
for (let i = 0; i < 6; i++) await call('POST', `/api/posts/${post.id}/comments`, B1.t, { text: `is it machine washable? ${i}` });
await wait(2500); cs = await comments(); const aiN = cs.filter((c) => c.ai).length;
check('AI replies per post are capped per minute (4 max)', aiN <= 4, 'ai replies: ' + aiN);
r = await call('GET', '/api/feed', B1.t); check('comment count includes AI replies', r.data.posts.find((p) => p.id === post.id).comments === cs.length);
r = await call('POST', `/api/posts/${plain.id}/comments`, B1.t, { text: 'is it machine washable?' }); await wait(1000);
check('a normal post never gets AI replies', (await call('GET', `/api/posts/${plain.id}/comments`, B1.t)).data.comments.length === 1);
const aiComment = cs.find((c) => c.ai);
r = await call('POST', '/api/reports', B1.t, { kind: 'comment', id: aiComment.id, reason: 'Other' }); check('an AI reply can be reported like any comment', r.status === 200 || r.status === 201, r.status);

// ---- spoken audio (made in the background by the mock speech model)
await wait(1500);
r = await call('GET', `/api/posts/${post.id}/ai-script`, B1.t);
check('script lists the languages that have a spoken clip', Array.isArray(r.data.audio) && r.data.audio.length >= 1, JSON.stringify(r.data.audio));
const lang0 = r.data.audio[0];
const ares = await fetch(`${BASE}/api/posts/${post.id}/ai-audio/${lang0}`, { headers: { Authorization: 'Bearer ' + B1.t } });
const abuf = Buffer.from(await ares.arrayBuffer());
check('audio endpoint returns a WAV file', ares.status === 200 && abuf.toString('ascii', 0, 4) === 'RIFF' && abuf.toString('ascii', 8, 12) === 'WAVE', ares.status + ' ' + abuf.length);
check('clip was downsampled to 16 kHz', abuf.readUInt32LE(24) === 16000);
check('clip is about one second of audio', Math.abs((abuf.length - 44) / 32000 - 1) < 0.1, String(abuf.length));
r = await call('GET', `/api/posts/${post.id}/ai-audio/ta`, B1.t); check('a language with no clip gives 404', r.status === 404 || r.data.audio === undefined, r.status);
r = await call('GET', `/api/posts/${plain.id}/ai-audio/en`, B1.t); check('a normal post has no audio', r.status === 404, r.status);
const noAuth = await fetch(`${BASE}/api/posts/${post.id}/ai-audio/${lang0}`); check('audio needs a login', noAuth.status === 401, noAuth.status);

// ---- remake voice + delete cleanup
r = await call('POST', `/api/posts/${post.id}/ai-audio`, B1.t); check('only the owner can remake the voice', r.status === 403, r.status);
r = await call('POST', `/api/posts/${post.id}/ai-audio`, S.t); check('owner can remake the voice', r.status === 200 && r.data.ok === true && r.data.audio.length >= 1, JSON.stringify(r.data));
r = await call('DELETE', `/api/posts/${post.id}`, B1.t); check('others cannot delete the post', r.status === 403, r.status);
r = await call('DELETE', `/api/posts/${post.id}`, S.t); check('owner deletes the AI post', r.status === 200, r.status);
r = await call('GET', `/api/posts/${post.id}/ai-script`, B1.t); check('script is gone after delete', r.status === 404, r.status);
r = await fetch(`${BASE}/api/posts/${post.id}/ai-audio/en`, { headers: { Authorization: 'Bearer ' + B1.t } }); check('audio is gone after delete', r.status === 404, r.status);
r = await call('POST', '/api/ai-posts', S.t, { avatar: 'arjun', caption: 'human avatar', script: { en: 'Namaste, this is a human style presenter.' } }); check('human-style avatar is accepted', r.status < 300, r.status);

// ---- product photo, bullet clean-up, live flag
r = await call('POST', '/api/ai-posts', S.t, { avatar: 'priya', caption: 'x', script: { en: '\u2022 Soft cotton kurta.\n\u2022 **Free** delivery today.' }, mediaUrl: 'https://evil.example/x.jpg' }); check('a photo from an unknown site is refused', r.status === 400, r.status);
r = await call('POST', '/api/ai-posts', S.t, { avatar: 'priya', caption: 'x', script: { en: '\u2022 Soft cotton kurta.\n\u2022 **Free** delivery today.' } });
const bp = r.data.post; r = await call('GET', `/api/posts/${bp.id}/ai-script`, B1.t);
check('bullets and markdown are removed from the script', r.data.pitch.en === 'Soft cotton kurta. Free delivery today.', r.data.pitch.en);
const lot2 = (await call('GET', '/api/auctions', S.t)).data.auctions.find((a) => a.kind === 'fixed' && a.status === 'active' && a.sellerName === 'kicksvaultla');
r = await call('PUT', `/api/sell/ai-host/${lot2.id}`, S.t, { avatar: 'arjun', pitch: { en: 'Welcome to my live room, this is a great product.' }, faq: [], enabled: true });
const after = (await call('GET', '/api/auctions', B1.t)).data.auctions.find((a) => a.id === lot2.id);
check('a room with the AI host on is flagged aiHost in the list', r.status === 200 && after.aiHost === true && after.streaming === false, r.status + ' ' + JSON.stringify(after.aiHost));
const other = (await call('GET', '/api/auctions', B1.t)).data.auctions.find((a) => a.id !== lot2.id && a.kind === 'fixed');
check('other rooms are not flagged', other && other.aiHost === false);

// ---- greetings and thanks are answered by code, without spending AI quota
r = await call('POST', '/api/ai-posts', S.t, { avatar: 'meena', caption: 'greet', script: { en: 'Hello, this is a short script about our product.' } }); const gp = r.data.post;
const gcm = async () => (await call('GET', `/api/posts/${gp.id}/comments`, B1.t)).data.comments;
await call('POST', `/api/posts/${gp.id}/comments`, B1.t, { text: 'hi' }); await wait(800);
check('"hi" gets a friendly AI greeting', (await gcm()).some((c) => c.ai && /AI host/.test(c.text)));
await call('POST', `/api/posts/${gp.id}/comments`, B2.t, { text: '\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD' }); await wait(800);
check('a Tamil greeting gets the Tamil reply', (await gcm()).some((c) => c.ai && /\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD! /.test(c.text)));
await call('POST', `/api/posts/${gp.id}/comments`, B1.t, { text: 'thanks' }); await wait(800);
check('"thanks" gets a reply', (await gcm()).some((c) => c.ai && /welcome/i.test(c.text)));
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
