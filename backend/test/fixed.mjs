// Fixed-price products: create, stock, buy, last-unit race, cart, auctions unaffected.
// Run against a FRESH server: PGLITE_DIR=memory:// node src/index.js
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const seller = await login('seller@demo.com');
const other = await login('pokepulls@demo.com');
const b1 = await login('buyer1@demo.com');
const b2 = await login('buyer2@demo.com');
let r;

r = await call('GET', '/api/auctions', b1);
const fx = r.data.auctions.filter((a) => a.kind === 'fixed');
check('seed has fixed-price products', fx.length >= 6, String(fx.length));
check('fixed product has stock and a price', fx.every((a) => a.stock > 0 && a.currentBid === a.buyNowPrice));
check('auctions are still kind auction', r.data.auctions.some((a) => a.kind === 'auction' && a.id === 1));

r = await call('POST', '/api/auctions', b1, { kind: 'fixed', title: 'Nope', category: 'Tech', price: 100, stock: 3 });
check('any account can list a product', r.status === 200 || r.status === 201);
r = await call('POST', '/api/auctions', seller, { kind: 'fixed', title: 'Test Hoodie', category: 'Fashion', price: 0, stock: 3 });
check('price must be positive', r.status === 400);
r = await call('POST', '/api/auctions', seller, { kind: 'fixed', title: 'Test Hoodie', category: 'Fashion', price: 1200, stock: 0 });
check('stock must be at least 1', r.status === 400);
r = await call('POST', '/api/auctions', seller, { kind: 'fixed', title: 'Test Hoodie', category: 'Fashion', price: 1200, stock: 3 });
check('seller lists a fixed product', r.status === 200 && r.data.auction.kind === 'fixed' && r.data.auction.stock === 3, r.data.error);
const id = r.data.auction.id;

r = await call('POST', `/api/auctions/${id}/bid`, b1, { amount: 2000 });
check('bidding on a fixed product is refused', r.status === 409);
r = await call('POST', `/api/auctions/${id}/buy-now`, seller, {});
check("can't buy your own product", r.status === 403);
r = await call('POST', `/api/auctions/${id}/buy-now`, b1, { qty: 0 });
check('qty 0 refused', r.status === 400);
r = await call('POST', `/api/auctions/${id}/buy-now`, b1, { qty: 99 });
check('qty over the limit refused', r.status === 400);
r = await call('POST', `/api/auctions/${id}/buy-now`, b1, { qty: 4 });
check('cannot buy more than stock', r.status === 409 && /Only 3 left/.test(r.data.error), r.data.error);
r = await call('POST', `/api/auctions/${id}/buy-now`, b1, { qty: 2 });
check('buy 2 of 3', r.status === 200 && r.data.price === 2400 && r.data.auction.stock === 1 && r.data.auction.status === 'active', JSON.stringify(r.data).slice(0, 120));

// the SAME buyer may buy the same product again (no one-order-per-product limit)
r = await call('POST', `/api/auctions/${id}/buy-now`, b1, {});
check('same buyer can order again', r.status === 200 && r.data.auction.stock === 0 && r.data.auction.status === 'ended');
r = await call('POST', `/api/auctions/${id}/buy-now`, b2, {});
check('sold out is refused', r.status === 409 && /Sold out/.test(r.data.error), r.data.error);

r = await call('GET', '/api/orders', b1);
const mine = r.data.orders.filter((o) => o.auctionId === id);
check('two separate orders exist, qty and price right', mine.length === 2 && mine.some((o) => o.qty === 2 && o.price === 2400) && mine.some((o) => o.qty === 1 && o.price === 1200), JSON.stringify(mine.map((o) => [o.qty, o.price])));
r = await call('GET', '/api/seller/orders', seller);
check('seller sees both orders', r.data.orders.filter((o) => o.auctionId === id).length === 2);

// restock puts it back on sale
r = await call('POST', `/api/auctions/${id}/stock`, b1, { stock: 5 });
check('only the owner can change stock', r.status === 403 || r.status === 404);
r = await call('POST', `/api/auctions/${id}/stock`, other, { stock: 5 });
check("another seller cannot change my stock", r.status === 404);
r = await call('POST', `/api/auctions/${id}/stock`, seller, { stock: -1 });
check('negative stock refused', r.status === 400);
r = await call('POST', `/api/auctions/${id}/stock`, seller, { stock: 5 });
check('restock reopens the product', r.status === 200 && r.data.auction.status === 'active' && r.data.auction.stock === 5);
r = await call('POST', `/api/auctions/${id}/stock`, seller, { stock: 0 });
check('stock 0 takes it off sale', r.data.auction.status === 'ended');
r = await call('POST', `/api/auctions/1/stock`, seller, { stock: 3 });
check('auctions have no stock', r.status === 409);

// last-unit race: 10 buyers at once, stock 1 -> exactly one wins
r = await call('POST', '/api/auctions', seller, { kind: 'fixed', title: 'Last unit', category: 'Tech', price: 500, stock: 1 });
const last = r.data.auction.id;
const res = await Promise.all(Array.from({ length: 10 }, (_, i) => call('POST', `/api/auctions/${last}/buy-now`, i % 2 ? b1 : b2, {})));
const won = res.filter((x) => x.status === 200).length;
check('last unit race: exactly one buyer wins', won === 1, `won=${won}`);
r = await call('GET', '/api/auctions', b1);
check('stock never goes negative', r.data.auctions.find((a) => a.id === last).stock === 0);

// cart: add, checkout, sold-out fails alone
r = await call('POST', '/api/auctions', seller, { kind: 'fixed', title: 'Cart item A', category: 'Tech', price: 300, stock: 5 });
const A = r.data.auction.id;
r = await call('POST', '/api/auctions', seller, { kind: 'fixed', title: 'Cart item B', category: 'Tech', price: 400, stock: 1 });
const B = r.data.auction.id;
for (const x of [A, B]) { r = await call('POST', `/api/saves/cart/${x}`, b1); check('fixed product goes in cart', r.status === 200 && r.data.on === true); }
await call('POST', `/api/auctions/${B}/buy-now`, b2, {});
r = await call('POST', '/api/cart/checkout', b1);
check('checkout buys A, B fails alone', r.status === 200 && r.data.bought.includes(A) && r.data.failed.some((f) => f.auctionId === B), JSON.stringify(r.data));
r = await call('GET', '/api/auctions', b1);
check('A stock decreased by 1', r.data.auctions.find((a) => a.id === A).stock === 4);

// the auction closer is not confused by fixed products (they never expire)
await new Promise((x) => setTimeout(x, 1500));
r = await call('GET', '/api/auctions', b1);
check('in-stock fixed products are still active', r.data.auctions.filter((a) => a.kind === 'fixed' && a.stock > 0).every((a) => a.status === 'active'));
r = await call('GET', '/api/notifications', seller);
check('seller got sold and sold-out notifications', r.data.items.some((n) => n.type === 'sold') && r.data.items.some((n) => n.type === 'soldout'));

console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
