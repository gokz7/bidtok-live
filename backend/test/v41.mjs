// v41: listing risk review, seller price coach, "complete the look". FRESH server, ADMIN_EMAILS=timepieces@demo.com, mock Gemini.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body, raw) {
  const res = await fetch(BASE + url, { method, headers: { ...(raw ? { 'Content-Type': raw } : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const S = await login('seller@demo.com'), S2 = await login('pokepulls@demo.com'), B = await login('shopper@demo.com'), A = await login('timepieces@demo.com');
const mk = (t, b) => call('POST', '/api/auctions', t, { kind: 'fixed', emoji: '\u{1F4E6}', condition: 'New', stock: 3, category: 'Home & Garden', price: 1000, ...b });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let r;

// ---------- price coach
const coach = (b, t = S) => call('POST', '/api/sell/price-coach', t, b);
r = await coach({ category: 'Home & Garden', title: 'Garden trowel', price: 800 }, B); check('buyers cannot use the price coach', r.status === 403);
r = await coach({ category: 'Home & Garden', title: 'Garden trowel' }); check('with no similar items it says there is too little data (no made-up price)', r.data.ok && r.data.enough === false && /too few/.test(r.data.note) && !('suggested' in r.data), JSON.stringify(r.data));
r = await coach({ category: 'Nope', title: 'Garden trowel' }); check('unknown category is refused', r.status === 400);
r = await coach({ category: 'Home & Garden', title: 'ab' }); check('too short a name is refused', r.status === 400);
for (const p of [900, 1000, 1000, 1100, 1200, 1000]) await mk(S2, { title: 'Garden trowel steel ' + p, price: p });
r = await coach({ category: 'Home & Garden', title: 'Garden trowel', condition: 'New', price: 600 });
check('range comes from real prices: low 1000, middle 1000, high 1100', r.data.enough && r.data.n === 6 && r.data.mid === 1000 && r.data.low <= 1000 && r.data.high >= 1100 && r.data.basis === 'similar', JSON.stringify(r.data).slice(0, 300));
check('it compares your price: 600 is 40% below, so "below"', r.data.compare.pct === -40 && r.data.compare.verdict === 'below', JSON.stringify(r.data.compare));
check('the AI tip is used when its numbers are not made up', r.data.by === 'ai' && r.data.tip.length > 20, r.data.tip);
r = await coach({ category: 'Home & Garden', title: 'Garden trowel', condition: 'Damaged', price: 1050 });
check('an AI tip with an invented number is dropped for the code tip', r.data.by === 'code' && /₹/.test(r.data.tip) && r.data.compare.verdict === 'near', r.data.tip);
r = await coach({ category: 'Home & Garden', title: 'Completely different thing' });
check('with no name match it falls back to the whole category and says so', r.data.enough && r.data.basis === 'category' && r.data.n >= 6, JSON.stringify([r.data.basis, r.data.n]));

// ---------- risk scoring
const lots = await call('GET', '/api/admin/c/risk', A); check('admin can open the risk queue', lots.status === 200 && Array.isArray(lots.data.rows));
r = await call('GET', '/api/admin/c/risk', B); check('buyers cannot open the risk queue', r.status === 403);
r = await call('GET', '/api/admin/c/risk', S); check('sellers cannot open the risk queue', r.status === 403);
const cheap = await mk(S, { title: 'Garden spade cheap', price: 300 }); await wait(1500);
const q1 = async (extra = '') => (await call('GET', '/api/admin/c/risk?status=all' + extra, A)).data.rows;
let row = (await q1()).find((x) => x.id === cheap.data.auction.id);
check('a very cheap item is flagged with the arithmetic as the reason', row && row.reasons.some((x) => x.code === 'low_price' && /30% of the typical/.test(x.text)) && row.score === 30 && row.level === 'medium', JSON.stringify(row?.reasons));
check('the flag has a readable sentence', row.note && row.note.length > 20, row.note);
const scam = await mk(S, { title: 'Garden fork call 9876543210', price: 300, keywords: 'wire money first' }); await wait(1500);
row = (await q1()).find((x) => x.id === scam.data.auction.id);
check('phone number + AI "pay outside" signal + low price add up to high', row && row.level === 'high' && row.reasons.some((x) => x.code === 'contact_text') && row.reasons.some((x) => x.code === 'ai_off_platform_payment') && row.reasons.some((x) => x.code === 'low_price'), JSON.stringify(row?.reasons.map((x) => x.code)) + row?.score);
const fake = await mk(S, { title: 'Fake summary test', price: 300 }); await wait(1500);
row = (await q1()).find((x) => x.id === fake.data.auction.id);
check('an AI sentence that invents a number is replaced by the code sentence', row && /^Flagged because:/.test(row.note), row?.note);
const mf = await mk(S, { title: 'Garden hose mockfail', price: 300 }); await wait(1500);
row = (await q1()).find((x) => x.id === mf.data.auction.id);
check('if the AI is down the rules still score the item', row && row.score >= 30 && !row.reasons.some((x) => x.code.startsWith('ai_')), JSON.stringify(row?.reasons.map((x) => x.code)));
const honest = await mk(S, { title: 'Garden gloves plain', price: 1000 }); await wait(1500);
row = (await q1()).find((x) => x.id === honest.data.auction.id);
check('a normal item scores low and is not in the open queue', row && row.level === 'low' && !(await call('GET', '/api/admin/c/risk', A)).data.rows.some((x) => x.id === honest.data.auction.id));

// same photo file used by two sellers
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const up1 = await call('POST', '/api/upload', S, jpg, 'image/jpeg'); const up2 = await call('POST', '/api/upload', S2, jpg, 'image/jpeg');
check('two uploads of the same file get different URLs', up1.data.url && up2.data.url && up1.data.url !== up2.data.url);
await mk(S, { title: 'Garden photo one', price: 1000, imageUrl: up1.data.url }); await wait(1200);
const d2 = await mk(S2, { title: 'Garden photo two', price: 1000, imageUrl: up2.data.url }); await wait(1500);
row = (await q1()).find((x) => x.id === d2.data.auction.id);
check('the same photo on another seller is flagged and names the other seller', row && row.reasons.some((x) => x.code === 'dup_photo' && /@/.test(x.text)) && row.score >= 40, JSON.stringify(row?.reasons));
const jpg2 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 9)]);
const o1 = await call('POST', '/api/upload', S, jpg2, 'image/jpeg'); const o2 = await call('POST', '/api/upload', S, jpg2, 'image/jpeg');
await mk(S, { title: 'Garden own one', price: 1000, imageUrl: o1.data.url }); await wait(1200);
const own = await mk(S, { title: 'Garden own two', price: 1000, imageUrl: o2.data.url }); await wait(1500);
row = (await q1()).find((x) => x.id === own.data.auction.id);
check('the same seller reusing their own photo is not flagged', row && !row.reasons.some((x) => x.code === 'dup_photo'));

// review actions
const id = cheap.data.auction.id;
r = await call('POST', `/api/admin/c/risk/${id}/review`, B, { action: 'clear' }); check('only admins can review', r.status === 403);
r = await call('POST', `/api/admin/c/risk/${id}/review`, A, { action: 'bogus' }); check('unknown action refused', r.status === 400);
r = await call('POST', `/api/admin/c/risk/${id}/review`, A, { action: 'clear' }); check('admin can clear a flag', r.status === 200);
r = await call('POST', `/api/admin/c/risk/${id}/review`, A, { action: 'clear' }); check('a reviewed flag cannot be reviewed twice', r.status === 409);
check('cleared items leave the open queue', !(await call('GET', '/api/admin/c/risk', A)).data.rows.some((x) => x.id === id) && (await call('GET', '/api/admin/c/risk?status=cleared', A)).data.rows.some((x) => x.id === id));
const sid = scam.data.auction.id;
r = await call('POST', `/api/admin/c/risk/${sid}/review`, A, { action: 'takedown' }); check('admin can take a flagged listing down', r.status === 200);
const gone = await call('GET', `/api/auctions/${sid}`, B); check('the taken-down listing is no longer on sale', gone.status === 404 || gone.data.removed === true || gone.data.auction?.status === 'ended' || gone.data.status === 'ended', JSON.stringify(gone.data).slice(0, 120));
r = await call('POST', `/api/admin/c/risk/999999/review`, A, { action: 'clear' }); check('unknown listing gives 404', r.status === 404);
r = await call('POST', `/api/admin/c/risk/${d2.data.auction.id}/recheck`, A); check('admin can re-check a listing', r.status === 200 && r.data.score >= 40);
r = await call('POST', `/api/admin/c/risk/999999/recheck`, A); check('re-check of a missing listing is 404', r.status === 404);
r = await call('POST', '/api/admin/c/risk/scan', A); check('admin can scan older listings', r.status === 200 && typeof r.data.scanned === 'number');
r = await call('GET', '/api/admin/c/risk/summary', A); check('summary counts add up and nothing is left unscored', r.data.unscored === 0 && r.data.cleared >= 1 && r.data.removed >= 1 && r.data.scored >= 6, JSON.stringify(r.data));
r = await call('GET', '/api/admin/c/risk?q=spade&status=all', A); check('search finds a listing by title', r.data.rows.some((x) => x.id === id));
r = await call('GET', '/api/admin/c/risk?level=high&status=all', A); check('level filter works', r.data.rows.length >= 1 && r.data.rows.every((x) => x.level === 'high'));

// ---------- complete the look
const shoe = await call('POST', '/api/auctions', S, { kind: 'fixed', emoji: '\u{1F45F}', condition: 'New', stock: 3, category: 'Sneakers', price: 1800, title: 'Black runner shoe', color: 'Black' });
const bag = await mk(S, { title: 'Black canvas tote bag', price: 900, color: 'Black' });
const stranger = await mk(S2, { title: 'Garden watering can', price: 40000, color: 'Pink' });
const toolSet = await mk(S, { title: 'Lightweight hand tool set with pliers', price: 2500, color: 'Yellow' });
const sameCat = await call('POST', '/api/auctions', S, { kind: 'fixed', emoji: '\u{1F45F}', condition: 'New', stock: 3, category: 'Sneakers', price: 1900, title: 'Black second shoe', color: 'Black' });
await wait(1500);
const pairs = (ids, t = B) => call('GET', '/api/genie/pairs?ids=' + ids.join(','), t);
r = await pairs([shoe.data.auction.id], null); check('pairs need a login', r.status === 401);
r = await pairs([]); check('no ids gives an empty list', r.data.items.length === 0);
r = await pairs([shoe.data.auction.id]);
check('the same seller\'s matching-colour item in another category is suggested with a reason', r.data.items.some((x) => x.id === bag.data.auction.id && x.why.length > 5), JSON.stringify(r.data.items.map((x) => [x.title, x.why])));
check('items from the same category are not suggested', !r.data.items.some((x) => x.id === sameCat.data.auction.id));
check('an unrelated item with no evidence is not shown', !r.data.items.some((x) => x.id === stranger.data.auction.id));
check('a same-seller item with a different colour and no shared savers is not suggested', !r.data.items.some((x) => x.id === toolSet.data.auction.id), JSON.stringify(r.data.items.map((x) => [x.title, x.why])));
check('no suggestion is labelled "Similar style"', r.data.items.every((x) => !/similar style/i.test(x.why)));
check('the item itself is never suggested', !r.data.items.some((x) => x.id === shoe.data.auction.id));
// people who saved one also saved the other: one person is not enough, two are
const B2 = await login('shopper2@demo.com'), B3 = await login('buyer1@demo.com');
for (const t of [B, B2, B3]) await call('POST', `/api/saves/wish/${shoe.data.auction.id}`, t);
await call('POST', `/api/saves/wish/${stranger.data.auction.id}`, B2);
r = await pairs([shoe.data.auction.id]);
check('one shared saver is not enough evidence', !r.data.items.some((x) => x.id === stranger.data.auction.id), JSON.stringify(r.data.items.map((x) => [x.title, x.why])));
await call('POST', `/api/saves/wish/${stranger.data.auction.id}`, B3);
r = await pairs([shoe.data.auction.id]);
check('two people who saved both make "often saved together"', r.data.items.some((x) => x.id === stranger.data.auction.id && /together/i.test(x.why)), JSON.stringify(r.data.items.map((x) => [x.title, x.why])));
check('weak matches (same colour and price only) are not shown', !r.data.items.some((x) => /Hoodie/.test(x.title)), JSON.stringify(r.data.items.map((x) => x.title)));
r = await pairs([shoe.data.auction.id], S); check('sellers do not get their own items suggested back', !r.data.items.some((x) => x.id === bag.data.auction.id));
r = await pairs([shoe.data.auction.id, 'abc', -5, 999999]); check('bad ids are ignored', r.status === 200 && Array.isArray(r.data.items));

console.log(failed ? `\n${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
