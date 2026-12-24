// Messages, user posts, seller filter, seller dashboard. Run against a FRESH server (PGLITE_DIR=memory://).
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const L = async (e) => { const r = await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' }); return { t: r.data.token, id: r.data.user.id }; };
const seller = await L('seller@demo.com'), buyer = await L('buyer1@demo.com'), buyer2 = await L('buyer2@demo.com');
let r;

r = await call('POST', `/api/dm/${seller.id}`, buyer.t, { text: '   ' });
check('empty message refused', r.status === 400);
r = await call('POST', `/api/dm/${seller.id}`, buyer.t, { text: 'x'.repeat(501) });
check('over 500 chars refused', r.status === 400);
r = await call('POST', `/api/dm/${buyer.id}`, buyer.t, { text: 'hi me' });
check("can't message yourself", r.status === 400);
r = await call('POST', '/api/dm/9999', buyer.t, { text: 'hi' });
check('unknown user is 404', r.status === 404);
r = await call('POST', `/api/dm/${seller.id}`, null, { text: 'hi' });
check('login required', r.status === 401);
r = await call('POST', `/api/dm/${seller.id}`, buyer.t, { text: 'Is the Chicago pair still available in UK 9?' });
check('buyer sends a message', r.status === 200 && r.data.message.text.startsWith('Is the'));
r = await call('GET', '/api/dm/unread', seller.t);
check('seller has 1 unread', r.data.unread === 1);
r = await call('GET', '/api/dm', seller.t);
check('conversation list shows the buyer with 1 unread', r.data.conversations.length === 1 && r.data.conversations[0].peer === 'collector_pro' && r.data.conversations[0].unread === 1 && r.data.conversations[0].mine === false);
r = await call('GET', `/api/dm/${buyer.id}`, seller.t);
check('seller opens the thread and sees it', r.data.messages.length === 1 && r.data.peer.username === 'collector_pro');
r = await call('GET', '/api/dm/unread', seller.t);
check('opening the thread marks it read', r.data.unread === 0);
r = await call('POST', `/api/dm/${buyer.id}`, seller.t, { text: 'Yes, UK 9 is available.' });
r = await call('GET', `/api/dm/${seller.id}`, buyer.t);
check('thread is in order for the buyer', r.data.messages.length === 2 && r.data.messages[0].fromId === buyer.id && r.data.messages[1].fromId === seller.id);
r = await call('GET', `/api/dm/${seller.id}`, buyer2.t);
check("a third user does not see their messages", r.data.messages.length === 0);
r = await call('GET', '/api/dm', buyer2.t);
check('third user has no conversations', r.data.conversations.length === 0);

r = await call('GET', `/api/users/${seller.id}/posts`, buyer.t);
check('user posts endpoint returns that user posts only', r.status === 200 && r.data.posts.length >= 1 && r.data.posts.every((p) => p.userId === seller.id));
r = await call('GET', `/api/auctions?seller=${seller.id}`, buyer.t);
check('seller filter returns only that seller lots', r.data.auctions.length >= 3 && r.data.auctions.every((a) => a.sellerId === seller.id));
r = await call('GET', '/api/auctions?seller=abc', buyer.t);
check('bad seller id is a clean 404', r.status === 404);

r = await call('GET', '/api/seller/dashboard', buyer.t);
check('every account has a seller dashboard', r.status === 200);
r = await call('GET', '/api/seller/dashboard', seller.t);
const d = r.data;
check('dashboard has stats and products', r.status === 200 && d.stats && Array.isArray(d.products) && d.products.length >= 5, JSON.stringify(d.stats));
check('revenue counts the two delivered demo orders (9200 + 6400)', d.stats.revenue === 15600, String(d.stats.revenue));
check('nothing to ship or pay yet', d.stats.toShip === 0 && d.stats.toPay === 0);
const fx = d.products.find((p) => p.kind === 'fixed');
r = await call('POST', `/api/auctions/${fx.id}/buy-now`, buyer.t, { qty: 2 });
r = await call('GET', '/api/seller/dashboard', seller.t);
check('a new order shows as awaiting payment, units counted', r.data.stats.toPay === 1 && r.data.products.find((p) => p.id === fx.id).units === 2);

// ---------- addresses ----------
const good = { name: 'Gokul K', phone: '9876543210', line1: '12 Gandhi Street, Anna Nagar', line2: 'Near park', city: 'Chennai', state: 'Tamil Nadu', pincode: '600040' };
// demo buyers now come with a seeded address; start these checks from a clean slate
for (const who of [buyer, buyer2]) for (const x of (await call('GET', '/api/addresses', who.t)).data.addresses) await call('DELETE', `/api/addresses/${x.id}`, who.t);
r = await call('GET', '/api/addresses', null); check('addresses need login', r.status === 401);
r = await call('POST', '/api/addresses', buyer.t, { ...good, phone: '12345' }); check('bad phone refused', r.status === 400);
r = await call('POST', '/api/addresses', buyer.t, { ...good, pincode: '60004' }); check('bad PIN refused', r.status === 400);
r = await call('POST', '/api/addresses', buyer.t, { ...good, name: '' }); check('empty name refused', r.status === 400);
r = await call('POST', '/api/addresses', buyer.t, { ...good, phone: '+91 98765-43210' });
check('+91 and dashes are cleaned', r.status === 200 && r.data.address.phone === '9876543210' && r.data.address.isDefault === true, JSON.stringify(r.data).slice(0, 100));
const a1 = r.data.address.id;
r = await call('POST', '/api/addresses', buyer.t, { ...good, city: 'Madurai', pincode: '625001' });
const a2 = r.data.address.id;
check('second address is not default', r.data.address.isDefault === false);
r = await call('POST', `/api/addresses/${a2}/default`, buyer.t);
r = await call('GET', '/api/addresses', buyer.t);
check('switching default leaves exactly one default', r.data.addresses.filter((x) => x.isDefault).length === 1 && r.data.addresses[0].id === a2);
r = await call('GET', '/api/addresses', buyer2.t); check("other users can't see them", r.data.addresses.length === 0);
r = await call('DELETE', `/api/addresses/${a1}`, buyer2.t); check("other users can't delete them", r.status === 404);
r = await call('DELETE', `/api/addresses/${a2}`, buyer.t);
r = await call('GET', '/api/addresses', buyer.t);
check('deleting the default promotes another', r.data.addresses.length === 1 && r.data.addresses[0].isDefault === true);

// ---------- buyer and seller accounts are separate; a buyer can upgrade
const ob = await call('POST', '/api/auth/register', null, { username: 'newsell' + Date.now() % 100000, email: `ns${Date.now()}@t.com`, password: 'demo1234', role: 'seller' });
const nb = ob.data.token;
r = await call('GET', '/api/me', nb); check('a new account is a buyer (role param ignored)', r.data.role === 'buyer');
r = await call('GET', '/api/sell/options', nb); check('a buyer cannot open the sell tools', r.status === 403);
r = await call('GET', '/api/listings', nb); check('a buyer cannot list items', r.status === 403);
r = await call('POST', '/api/shows', nb, {}); check('a buyer cannot create shows', r.status === 403);
r = await call('POST', '/api/seller/onboarding', nb, { type: 'individual', revenue: 'none', hours: '1-2' }); check('upgrade needs a return address first', r.status === 400);
r = await call('POST', '/api/addresses', nb, { name: 'New Seller', phone: '9876543210', line1: '5 Test Road', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001', kind: 'return' }); check('buyer adds a return address', r.status === 200, JSON.stringify(r.data));
r = await call('POST', '/api/seller/onboarding', nb, { type: 'individual', revenue: 'none', hours: '1-2' }); check('onboarding turns the buyer into a seller', r.status === 200 && r.data.role === 'seller', JSON.stringify(r.data));
r = await call('GET', '/api/sell/options', nb); check('the upgraded account can sell', r.status === 200);
const DB_ = await call('POST', '/api/auth/login', null, { email: 'shopper@demo.com', password: 'demo1234' });
check('the Demo Buyer login works and is a buyer', DB_.status === 200 && DB_.data.user.role === 'buyer', JSON.stringify(DB_.data).slice(0, 120));
r = await call('GET', '/api/sell/options', DB_.data.token); check('the Demo Buyer cannot sell', r.status === 403);
r = await call('GET', '/api/me/following', DB_.data.token); check('the Demo Buyer already follows sellers', r.data.sellers.length === 2, JSON.stringify(r.data.sellers));
const DB2 = await call('POST', '/api/auth/login', null, { email: 'shopper2@demo.com', password: 'demo1234' });
check('the second Demo Buyer works and is a buyer', DB2.status === 200 && DB2.data.user.role === 'buyer');
const DS2 = await call('POST', '/api/auth/login', null, { email: 'pokepulls@demo.com', password: 'demo1234' });
check('the second Demo Seller works and is a seller', DS2.status === 200 && DS2.data.user.role === 'seller');
// the buyer hub: sellers I follow and what they have on sale
const fol = await call('GET', '/api/me/following', buyer.t);
check('following hub lists followed sellers', fol.status === 200 && Array.isArray(fol.data.sellers) && fol.data.sellers.length > 0, JSON.stringify(fol.data).slice(0, 200));
check('following hub shows their products', fol.data.live.length + fol.data.onSale.length > 0);
const ids = new Set(fol.data.sellers.map((x) => x.id)); check('only followed sellers appear', [...fol.data.live, ...fol.data.onSale].every((a) => ids.has(a.sellerId)));
r = await call('GET', '/api/me/following', null); check('following hub needs a login', r.status === 401);

console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
