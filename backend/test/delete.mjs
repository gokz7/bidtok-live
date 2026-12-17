// Seller delete: products on sale, auctions, inventory. Fresh server.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const S = await login('seller@demo.com'), S2 = await login('pokepulls@demo.com'), B = await login('buyer1@demo.com'), B2 = await login('buyer2@demo.com');
let r;
const feed = async (t) => (await call('GET', '/api/auctions', t)).data.auctions;
const mine = (await feed(B)).filter((a) => a.sellerName === 'kicksvaultla' || a.seller === 'kicksvaultla');
const fixed = (await feed(B)).find((a) => a.kind === 'fixed' && a.status === 'active');
const auc = (await feed(B)).find((a) => a.kind === 'auction' && a.status === 'active' && a.id !== fixed?.id);
check('have demo data', !!fixed && !!auc);
const owner = async (a) => ((await call('GET', `/api/auctions/${a.id}`, B)).data.auction || {}).sellerId;
// who owns them?
const tok = {}; for (const [e, t] of [['seller@demo.com', S], ['pokepulls@demo.com', S2]]) tok[(await call('GET', '/api/me', t)).data.id] = t;
const ownerTok = async (a) => tok[await owner(a)] || null;

r = await call('DELETE', `/api/auctions/${fixed.id}`, B); check('someone else can’t delete my item', r.status === 403 || r.status === 404);
const ft = await ownerTok(fixed); const wrong = ft === S ? S2 : S;
if (ft) {
  r = await call('DELETE', `/api/auctions/${fixed.id}`, wrong); check('another seller can’t delete mine', r.status === 404);
  r = await call('DELETE', `/api/auctions/${fixed.id}`, ft); check('seller deletes own product on sale', r.status === 200, r.data.error);
  check('it leaves the feed', !(await feed(B)).some((a) => a.id === fixed.id));
  r = await call('POST', `/api/auctions/${fixed.id}/buy-now`, B, { qty: 1 }); check('nobody can buy it any more', r.status >= 400);
  r = await call('DELETE', `/api/auctions/${fixed.id}`, ft); check('second delete is 409', r.status === 409);
  r = await call('GET', '/api/seller/dashboard', ft); check('gone from my dashboard', !r.data.products.some((a) => a.id === fixed.id));
} else check('could find owner token', false);

// auction with a bid cannot be deleted; without a bid it can
const at = await ownerTok(auc);
r = await call('POST', `/api/auctions/${auc.id}/bid`, B2, { amount: auc.currentBid + auc.minIncrement }); check('buyer bids', r.status === 200, r.data.error);
r = await call('DELETE', `/api/auctions/${auc.id}`, at); check('auction with bids can’t be deleted', r.status === 409 && /bid/i.test(r.data.error));
check('it is still in the feed', (await feed(B)).some((a) => a.id === auc.id));
const auc2 = (await feed(B)).find((a) => a.kind === 'auction' && a.status === 'active' && a.id !== auc.id && a.bidCount === 0);
if (auc2) { const t2 = await ownerTok(auc2); r = await call('DELETE', `/api/auctions/${auc2.id}`, t2); check('auction with no bids can be deleted', r.status === 200, r.data.error); check('and leaves the feed', !(await feed(B)).some((a) => a.id === auc2.id)); }
else console.log('SKIP no bid-free auction in seed');

// inventory: published buy-now listing deletes and takes the product off sale
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
const url = (await (await fetch(BASE + '/api/upload', { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${S}` }, body: png })).json()).url;
const prof = (await call('GET', '/api/sell/options', S)).data.profiles[0].id;
const mk = async (fmt, extra) => (await call('POST', '/api/listings', S, { title: 'Delete test ' + fmt, description: 'Brand new, with box and all tags included.', category: 'Sneakers', condition: 'New', quantity: 3, shippingId: prof, media: [url], format: fmt, ...extra })).data;
const bn = await mk('buy_now', { price: 700 }); r = await call('POST', `/api/listings/${bn.id}/publish`, S);
const aid = r.data.auctionId; check('buy-now listing is on sale', (await feed(B)).some((a) => a.id === aid));
r = await call('DELETE', `/api/listings/${bn.id}`, S); check('deleting the listing works', r.status === 200, r.data.error);
check('product is off sale', !(await feed(B)).some((a) => a.id === aid));
r = await call('GET', '/api/listings', S); check('listing is gone from inventory', !r.data.listings.some((l) => l.id === bn.id));
const dr = await mk('auction', { price: 500, timeLimit: 30 }); r = await call('DELETE', `/api/listings/${dr.id}`, S); check('draft deletes', r.status === 200);

console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED'); process.exit(failed ? 1 : 0);
