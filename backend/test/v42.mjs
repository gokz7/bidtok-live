// v42: import products from a seller's website. FRESH server started with IMPORT_ALLOW_PRIVATE=1 (so it can read the fake shops below on localhost),
// ADMIN_EMAILS=timepieces@demo.com and the mock Gemini. The address guard itself is tested directly with the flag off.
import http from 'node:http';
import { safeGet, isPrivateIp } from '../src/safefetch.js';
import { stripHtml, siteOrigin, guessCategory, jsonLdProducts } from '../src/siteread.js';
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body, raw) {
  const res = await fetch(BASE + url, { method, headers: { ...(raw ? { 'Content-Type': raw } : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const S = await login('seller@demo.com'), S2 = await login('pokepulls@demo.com'), B = await login('shopper@demo.com'), A = await login('timepieces@demo.com');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let r;

// ---------- the address guard (flag off)
for (const u of ['http://127.0.0.1/', 'http://localhost/x', 'http://10.1.2.3/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://192.168.1.1/', 'http://172.16.0.5/']) {
  let msg = ''; try { await safeGet(u, { allowPrivate: false }); } catch (e) { msg = e.message; }
  check('blocked: ' + u, /not allowed|Could not reach/.test(msg), msg);
}
for (const [u, why] of [['file:///etc/passwd', 'only http'], ['http://user:pw@example.com/', 'password'], ['http://93.184.216.34:8080/', 'port'], ['ftp://example.com/', 'only http']]) {
  let msg = ''; try { await safeGet(u, { allowPrivate: false }); } catch (e) { msg = e.message; }
  check('refused (' + why + '): ' + u, msg.length > 0 && !/ECONN|ENOTFOUND/.test(msg), msg);
}
check('private ip table', isPrivateIp('10.0.0.1') && isPrivateIp('127.0.0.1') && isPrivateIp('::1') && isPrivateIp('fd00::1') && isPrivateIp('::ffff:10.0.0.1') && !isPrivateIp('93.184.216.34') && !isPrivateIp('8.8.8.8'));
check('site address is tidied', siteOrigin('MyStore.com/').origin === 'https://mystore.com' && siteOrigin('http://shop.in/a/b?x=1').host === 'shop.in');
check('bad addresses are refused', (() => { try { siteOrigin(''); return false; } catch { return true; } })() && (() => { try { siteOrigin('ftp://x.com'); return false; } catch { return true; } })() && (() => { try { siteOrigin('nodots'); return false; } catch { return true; } })());
check('html is turned into plain text', stripHtml('<p>Soft &amp; warm</p><script>x()</script><ul><li>One</li><li>Two</li></ul>') === 'Soft & warm\nOne\nTwo');
check('category guesses are simple and can be empty', guessCategory('Cotton kurta', '', ['Fashion']) === 'Fashion' && guessCategory('Tea set', '', ['Home & Garden', 'Food & Drink']) === 'Home & Garden' && guessCategory('Mystery thing', '', ['Fashion']) === null);
check('json-ld reads products inside a graph', jsonLdProducts('<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"Lamp","offers":{"price":"99.5","priceCurrency":"INR"}}]}</script>', 'http://x.in/p')[0]?.price === 99.5);

// ---------- fake shops
const JPG = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, n)]);
let tagA = '', tagB = '', tagC = '';
const shopA = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'); const send = (c, t, b) => { s.writeHead(c, { 'content-type': t }); s.end(b); };
  if (u.pathname === '/') return send(200, 'text/html', `<html><head>${tagA}</head><body>Shop</body></html>`);
  if (u.pathname === '/products.json') return send(200, 'application/json', JSON.stringify({ products: [
    { id: 11, title: 'Cotton kurta blue', handle: 'kurta', body_html: '<p>Soft cotton, regular fit.</p><p>Machine washable.</p>', vendor: 'Loom', product_type: 'Kurta', tags: 'cotton, ethnic', variants: [{ price: '1499.00', sku: 'K1', available: true }, { price: '1599.00', sku: 'K2', available: true }], images: [{ src: `http://127.0.0.1:4101/img/a.jpg` }, { src: `http://127.0.0.1:4101/img/b.jpg` }] },
    { id: 12, title: 'Wireless headphones', handle: 'hp', body_html: 'Bluetooth 5.3 with 30 hour battery life.', vendor: 'Sonic', product_type: '', tags: ['bluetooth', 'audio'], variants: [{ price: '2999.00', available: true }], images: [{ src: 'http://127.0.0.1:4101/img/c.jpg' }] },
    { id: 13, title: 'Steel analog watch', handle: 'w', body_html: 'Water resistant steel watch, two year warranty.', vendor: 'Tick', product_type: 'Watch', tags: [], variants: [{ price: '39.00', available: true }], images: [{ src: 'http://127.0.0.1:4101/img/c.jpg' }] },
    { id: 14, title: 'Mystery thing', handle: 'm', body_html: '', vendor: '', product_type: '', tags: [], variants: [{ price: '500.00', available: true }], images: [{ src: 'http://127.0.0.1:4101/img/broken.jpg' }] },
  ] }));
  if (u.pathname === '/meta.json') return send(200, 'application/json', JSON.stringify({ currency: 'INR' }));
  if (u.pathname === '/img/a.jpg') { s.writeHead(200, { 'content-type': 'image/jpeg' }); return s.end(JPG(1)); }
  if (u.pathname === '/img/b.jpg') { s.writeHead(200, { 'content-type': 'image/jpeg' }); return s.end(JPG(2)); }
  if (u.pathname === '/img/c.jpg') { s.writeHead(200, { 'content-type': 'image/jpeg' }); return s.end(JPG(3)); }
  return send(404, 'text/plain', 'no');
});
const shopB = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'); const send = (c, t, b) => { s.writeHead(c, { 'content-type': t }); s.end(b); };
  if (u.pathname === '/') return send(200, 'text/html', `<html><head>${tagB}</head></html>`);
  if (u.pathname === '/wp-json/wc/store/v1/products') return send(200, 'application/json', JSON.stringify(u.searchParams.get('page') === '1' ? [
    { id: 1, name: 'Brass &amp; copper pot', description: '<p>Heavy brass pot for the kitchen.</p>', short_description: '', sku: 'BP', permalink: 'http://127.0.0.1:4102/p/1', is_in_stock: true, prices: { price: '249900', currency_code: 'INR', currency_minor_unit: 2 }, images: [{ src: 'http://127.0.0.1:4101/img/a.jpg' }], categories: [{ name: 'Kitchen' }] },
    { id: 2, name: 'Yoga mat', description: '', short_description: 'Non slip yoga mat, 6mm thick.', sku: 'YM', permalink: 'http://127.0.0.1:4102/p/2', is_in_stock: false, prices: { price: '' , currency_code: 'INR', currency_minor_unit: 2 }, images: [], categories: [] },
  ] : []));
  return send(404, 'text/plain', 'no');
});
const shopC = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'); const send = (c, t, b) => { s.writeHead(c, { 'content-type': t }); s.end(b); };
  const ld = (name, price, extra = '') => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name, description: 'A well made ' + name + ' for the home.', image: ['/i/' + name.length + '.jpg'], offers: { '@type': 'Offer', price, priceCurrency: 'INR', availability: 'https://schema.org/InStock' } })}</script>`;
  if (u.pathname === '/') return send(200, 'text/html', `<html><head>${tagC}${ld('Brass lamp', '1200')}</head></html>`);
  if (u.pathname === '/sitemap.xml') return send(200, 'application/xml', '<urlset><url><loc>http://127.0.0.1:4103/product/oak-stool</loc></url><url><loc>http://127.0.0.1:4103/product/brass-diya</loc></url><url><loc>http://127.0.0.1:4103/about</loc></url><url><loc>http://evil.example/product/x</loc></url></urlset>');
  if (u.pathname === '/product/oak-stool') return send(200, 'text/html', `<html><head>${ld('Oak stool', '3500')}</head></html>`);
  if (u.pathname === '/product/brass-diya') return send(200, 'text/html', `<html><head>${ld('Brass diya', '450')}</head></html>`);
  return send(404, 'text/plain', 'no');
});
const shopD = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<html><head></head><body>Just a blog</body></html>'); });
await Promise.all([[shopA, 4101], [shopB, 4102], [shopC, 4103], [shopD, 4104]].map(([sv, p]) => new Promise((ok) => sv.listen(p, '127.0.0.1', ok))));
const URL_A = 'http://127.0.0.1:4101', URL_B = 'http://127.0.0.1:4102', URL_C = 'http://127.0.0.1:4103', URL_D = 'http://127.0.0.1:4104';

// ---------- ownership
r = await call('POST', '/api/sell/import/verify', B, { url: URL_A }); check('buyers cannot import', r.status === 403);
r = await call('POST', '/api/sell/import/verify', null, { url: URL_A }); check('login is needed', r.status === 401);
r = await call('POST', '/api/sell/import/verify', S, { url: 'not a url at all' }); check('bad address is refused', r.status === 400);
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_A }); check('cannot read a site before it is verified', r.status === 403, r.data.error);
r = await call('POST', '/api/sell/import/verify', S, { url: URL_A }); check('verify gives a line to add', r.status === 200 && r.data.verified === false && /shopon-verify" content="[a-f0-9]{24}"/.test(r.data.tag), r.data.tag);
tagA = r.data.tag;
const tokenA = (tagA.match(/content="([a-f0-9]+)"/) || [])[1];
tagA = '';
r = await call('POST', '/api/sell/import/verify', S, { url: URL_A, check: true }); check('check fails while the line is missing', r.status === 400 && /could not find/i.test(r.data.error || ''), r.data.error);
tagA = '<meta name="shopon-verify" content="wrongtoken">';
r = await call('POST', '/api/sell/import/verify', S, { url: URL_A, check: true }); check('a wrong code does not verify', r.status === 400);
tagA = `<meta name="shopon-verify" content="${tokenA}">`;
r = await call('POST', '/api/sell/import/verify', S2, { url: URL_A, check: true }); check('another seller cannot use my code', r.status === 400, r.data.error);
r = await call('POST', '/api/sell/import/verify', S, { url: URL_A, check: true }); check('the right line verifies the site', r.status === 200 && r.data.verified === true);
r = await call('POST', '/api/sell/import/fetch', S2, { url: URL_A }); check('another seller still cannot read it', r.status === 403);

// ---------- preview (Shopify-style)
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_A });
const pv = r.data; const it = (t) => (pv.items || []).find((x) => x.title === t);
check('shopify shop is read', r.status === 200 && pv.platform === 'Shopify' && pv.items.length === 4 && pv.currency === 'INR', JSON.stringify(pv).slice(0, 200));
check('title, lowest price, photos, plain description', it('Cotton kurta blue')?.price === 1499 && it('Cotton kurta blue').images.length === 2 && it('Cotton kurta blue').description === 'Soft cotton, regular fit.\nMachine washable.');
check('categories are guessed, unknown stays empty', it('Cotton kurta blue').category === 'Fashion' && it('Wireless headphones').category === 'Electronics' && it('Steel analog watch').category === 'Watches' && it('Mystery thing').category === null);
check('default quantity is offered', it('Cotton kurta blue').quantity === 5);

// ---------- start: checks
const profiles = (await call('GET', '/api/sell/options', S)).data.profiles;
const ship = profiles[0].id;
const P = (t, x = {}) => ({ id: it(t).id, sel: true, title: it(t).title, description: it(t).description, price: it(t).price, category: it(t).category, quantity: 5, ...x });
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { shippingId: ship, items: [P('Cotton kurta blue')] }); check('condition is required', r.status === 400);
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { condition: 'New', items: [P('Cotton kurta blue')] }); check('shipping profile is required', r.status === 400);
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { condition: 'Nope', shippingId: ship, items: [P('Cotton kurta blue')] }); check('unknown condition refused', r.status === 400);
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { condition: 'New', shippingId: 999999, items: [P('Cotton kurta blue')] }); check('unknown shipping profile refused', r.status === 400);
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { condition: 'New', shippingId: ship, items: [] }); check('nothing ticked is refused', r.status === 400);
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S2, { condition: 'New', shippingId: ship, items: [P('Cotton kurta blue')] }); check('another seller cannot start my import', r.status === 404);
r = await call('GET', `/api/sell/import/${pv.jobId}`, S2); check('another seller cannot read my import', r.status === 404);
const jpg = JPG(9);
const mine = await call('POST', '/api/upload', S, jpg, 'image/jpeg');
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { condition: 'New', shippingId: ship, items: [P('Cotton kurta blue')], manual: [{ title: 'Hand made diya', description: 'Painted clay diya, set of six.', price: 300, category: 'Art & Handmade', media: ['https://evil.example/a.jpg'] }] }); check('a photo address that is not ours is refused', r.status === 400);

// ---------- start: the real run
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { condition: 'New', shippingId: ship, items: [
  P('Cotton kurta blue', { title: 'Cotton kurta, blue' }), P('Wireless headphones'), P('Steel analog watch', { price: 3200 }), P('Mystery thing', { category: 'Fashion', price: 500 }),
], manual: [
  { title: 'Hand made diya', description: 'Painted clay diya, set of six.', price: 300, category: 'Art & Handmade', quantity: 12, media: [mine.data.url] },
  { title: 'Nameless item', description: 'No photo was added here.', price: 100, category: 'Fashion', media: [] },
] });
check('start accepted and running', r.status === 200 && r.data.status === 'running' && r.data.total === 6, JSON.stringify(r.data).slice(0, 160));
r = await call('POST', `/api/sell/import/${pv.jobId}/start`, S, { condition: 'New', shippingId: ship, items: [P('Cotton kurta blue')] }); check('cannot start the same import twice', r.status === 409);
let jv; for (let i = 0; i < 40; i++) { jv = (await call('GET', `/api/sell/import/${pv.jobId}`, S)).data; if (jv.status === 'done') break; await wait(500); }
check('job finishes', jv.status === 'done', JSON.stringify(jv).slice(0, 200));
const st = (t) => jv.items.find((x) => x.title === t);
check('four products listed', jv.ok === 4 && st('Cotton kurta, blue').status === 'ok' && st('Wireless headphones').status === 'ok' && st('Steel analog watch').status === 'ok' && st('Hand made diya').status === 'ok', JSON.stringify(jv.items.map((x) => [x.title, x.status, x.reason])));
check('a product with no description fails alone with a reason', st('Mystery thing').status === 'fail' && /description/i.test(st('Mystery thing').reason || ''), st('Mystery thing').reason);
check('a manual product without a photo fails alone', st('Nameless item').status === 'fail' && /photo/i.test(st('Nameless item').reason || ''), st('Nameless item').reason);
check('failures do not stop the rest', jv.failed === 2 && jv.waiting === 0);
const a1 = await call('GET', `/api/auctions/${st('Cotton kurta, blue').auctionId}`, S);
const L = a1.data.auction || a1.data;
check('each is a separate Buy It Now product with the seller\'s edits', L.kind === 'fixed' && L.title === 'Cotton kurta, blue' && (L.currentBid === 1499 || L.buyNowPrice === 1499 || L.price === 1499), JSON.stringify(L).slice(0, 220));
check('photos were copied into our own storage', /^\/uploads\/[a-f0-9]{32}\.jpg$/.test(L.imageUrl || ''), L.imageUrl);
const a3 = (await call('GET', `/api/auctions/${st('Steel analog watch').auctionId}`, S)).data; const L3 = a3.auction || a3;
check('an edited price is used', (L3.currentBid ?? L3.price ?? L3.buyNowPrice) === 3200, JSON.stringify(L3).slice(0, 160));
const a5 = (await call('GET', `/api/auctions/${st('Hand made diya').auctionId}`, S)).data; const L5 = a5.auction || a5;
check('manual product keeps its own photo and quantity', L5.imageUrl === mine.data.url && (L5.stock ?? L5.quantity) === 12, JSON.stringify(L5).slice(0, 200));
check('default quantity applied', (L.stock ?? L.quantity) === 5);
r = await call('GET', '/api/sell/import/latest', S); check('latest import can be reopened', r.data.job && r.data.job.id === pv.jobId && r.data.job.status === 'done');
await wait(1500);
r = await call('GET', '/api/admin/c/risk?status=all&q=Cotton', A); check('imported listings go through risk scoring', r.status === 200 && r.data.rows.some((x) => /Cotton kurta/.test(x.title)), JSON.stringify(r.data.rows?.map((x) => x.title)));

// ---------- import again
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_A });
const pv2 = r.data; const it2 = (t) => pv2.items.find((x) => x.title === t);
check('products imported before are marked', it2('Cotton kurta blue').already === true && it2('Wireless headphones').already === true && it2('Mystery thing').already === false, JSON.stringify(pv2.items.map((x) => [x.title, x.already])));
r = await call('POST', `/api/sell/import/${pv2.jobId}/start`, S, { condition: 'New', shippingId: ship, items: [{ id: it2('Cotton kurta blue').id, sel: true, title: 'Cotton kurta blue', description: it2('Cotton kurta blue').description, price: 1499, category: 'Fashion', quantity: 5 }] });
for (let i = 0; i < 20; i++) { jv = (await call('GET', `/api/sell/import/${pv2.jobId}`, S)).data; if (jv.status === 'done') break; await wait(400); }
check('importing the same product again does not create a copy', jv.failed === 1 && /already/i.test(jv.items[0].reason || ''), JSON.stringify(jv.items));
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_A }); check('a new preview replaces the old unused one', r.status === 200);

// ---------- WooCommerce
r = await call('POST', '/api/sell/import/verify', S, { url: URL_B }); tagB = r.data.tag;
r = await call('POST', '/api/sell/import/verify', S, { url: URL_B, check: true }); check('woo site verified', r.data.verified === true);
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_B });
check('woocommerce shop is read, price from minor units, html decoded', r.status === 200 && r.data.platform === 'WooCommerce' && r.data.items.length === 2 && r.data.items[0].price === 2499 && r.data.items[0].title === 'Brass & copper pot' && r.data.items[0].description === 'Heavy brass pot for the kitchen.', JSON.stringify(r.data.items).slice(0, 260));
check('woo: short description used, missing price is empty, out of stock flagged', r.data.items[1].description === 'Non slip yoga mat, 6mm thick.' && r.data.items[1].price === null && r.data.items[1].inStock === false);

r = await call('POST', '/api/sell/import/fetch', S, { url: URL_B });
const bigItems = Array.from({ length: 300 }, (_, i) => ({ id: 900000 + i, sel: true, title: 'T'.repeat(70), description: 'D'.repeat(1000), price: 100, category: 'Fashion', quantity: 1, keep: [0, 1, 2] }));
r = await call('POST', `/api/sell/import/${r.data.jobId}/start`, S, { condition: 'New', shippingId: ship, items: bigItems });
check('a request for 300 products with long descriptions is not refused as too large', r.status === 400 && /tick at least one/i.test(r.data.error || ''), r.status + ' ' + (r.data.error || ''));

// ---------- JSON-LD site
r = await call('POST', '/api/sell/import/verify', S, { url: URL_C }); tagC = r.data.tag;
r = await call('POST', '/api/sell/import/verify', S, { url: URL_C, check: true });
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_C });
const names = (r.data.items || []).map((x) => x.title).sort();
check('structured-data site: home page and sitemap pages are read, other hosts are ignored', r.data.platform === 'Product pages' && JSON.stringify(names) === JSON.stringify(['Brass diya', 'Brass lamp', 'Oak stool']), JSON.stringify(names));
check('structured-data prices and photo addresses', r.data.items.find((x) => x.title === 'Oak stool').price === 3500 && /^http:\/\/127\.0\.0\.1:4103\/i\//.test(r.data.items[0].images[0] || ''));

// ---------- nothing found
r = await call('POST', '/api/sell/import/verify', S, { url: URL_D }); const tagD = r.data.tag;
shopD.removeAllListeners('request'); shopD.on('request', (q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<html><head>${tagD}</head><body>blog</body></html>`); });
r = await call('POST', '/api/sell/import/verify', S, { url: URL_D, check: true });
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_D }); check('a site with no products says so clearly', r.status === 422 && /could not find products/i.test(r.data.error || ''), r.data.error);

// ---------- AI avatar host for imported products
let tagE = '';
const shopE = http.createServer((q, s2) => {
  const u = new URL(q.url, 'http://x'); const send = (c, t, b) => { s2.writeHead(c, { 'content-type': t }); s2.end(b); };
  if (u.pathname === '/') return send(200, 'text/html', `<html><head>${tagE}</head></html>`);
  if (u.pathname === '/products.json') return send(200, 'application/json', JSON.stringify({ products: [
    { id: 21, title: 'Brass lamp inventnum', handle: 'l', body_html: 'Handmade brass lamp for the living room.', vendor: '', product_type: 'Lamp', tags: [], variants: [{ price: '1200.00', available: true }], images: [{ src: 'http://127.0.0.1:4101/img/a.jpg' }] },
    { id: 22, title: 'Leather wallet', handle: 'w', body_html: 'Slim leather wallet with six card slots.', vendor: 'Hide', product_type: '', tags: [], variants: [{ price: '899.00', available: true }], images: [{ src: 'http://127.0.0.1:4101/img/b.jpg' }] },
    { id: 23, title: 'Cotton shirt badphone', handle: 'b', body_html: 'Plain cotton shirt in regular fit.', vendor: '', product_type: 'Shirt', tags: [], variants: [{ price: '700.00', available: true }], images: [{ src: 'http://127.0.0.1:4101/img/c.jpg' }] },
    { id: 24, title: 'Steel bottle mockfail', handle: 's', body_html: 'Insulated steel bottle, keeps drinks cold.', vendor: '', product_type: 'Bottle', tags: [], variants: [{ price: '450.00', available: true }], images: [{ src: 'http://127.0.0.1:4101/img/a.jpg' }] },
  ] }));
  if (u.pathname === '/meta.json') return send(200, 'application/json', JSON.stringify({ currency: 'INR' }));
  return send(404, 'text/plain', 'no');
});
await new Promise((ok) => shopE.listen(4105, '127.0.0.1', ok));
const URL_E = 'http://127.0.0.1:4105';
r = await call('POST', '/api/sell/import/verify', S, { url: URL_E }); tagE = r.data.tag;
r = await call('POST', '/api/sell/import/verify', S, { url: URL_E, check: true });
r = await call('POST', '/api/sell/import/fetch', S, { url: URL_E });
const pe = r.data; const ie = (t) => pe.items.find((x) => x.title === t);
const PE = (t) => ({ id: ie(t).id, sel: true, title: ie(t).title, description: ie(t).description, price: ie(t).price, category: 'Home & Garden', quantity: 5 });
const all4 = ['Brass lamp inventnum', 'Leather wallet', 'Cotton shirt badphone', 'Steel bottle mockfail'].map(PE);
r = await call('POST', `/api/sell/import/${pe.jobId}/start`, S, { condition: 'New', shippingId: ship, items: all4, aiHost: { avatar: 'nobody', langs: ['en'] } }); check('unknown avatar is refused', r.status === 400);
r = await call('POST', `/api/sell/import/${pe.jobId}/start`, S, { condition: 'New', shippingId: ship, items: all4, aiHost: { avatar: 'nova', langs: ['xx'] } }); check('no valid language is refused', r.status === 400);
r = await call('POST', `/api/sell/import/${pe.jobId}/start`, S, { condition: 'New', shippingId: ship, items: all4, aiHost: { avatar: 'nova', langs: ['en', 'hi'] } });
check('import with an AI host starts', r.status === 200 && r.data.ai === true, JSON.stringify(r.data).slice(0, 120));
for (let i = 0; i < 60; i++) { jv = (await call('GET', `/api/sell/import/${pe.jobId}`, S)).data; if (jv.status === 'done') break; await wait(500); }
check('all four listed', jv.status === 'done' && jv.ok === 4, JSON.stringify(jv.items.map((x) => [x.title, x.status, x.reason])));
r = await call('GET', `/api/sell/import/${pe.jobId}/pitches`, B); check('buyers cannot read pitches', r.status === 403);
r = await call('GET', `/api/sell/import/${pe.jobId}/pitches`, S2); check('another seller cannot read my pitches', r.status === 404);
r = await call('GET', `/api/sell/import/${pe.jobId}/pitches`, S);
const pit = r.data.items || []; const pt = (t) => pit.find((x) => x.title === t);
check('every listed product has a host and a pitch, all switched off', pit.length === 4 && pit.every((x) => x.enabled === false && x.pitch.en && x.pitch.en.length >= 20 && x.avatar === 'nova'), JSON.stringify(pit.map((x) => [x.title, x.by, x.enabled])));
check('a clean AI pitch is kept, in both languages', pt('Leather wallet').by === 'ai' && !!pt('Leather wallet').pitch.hi);
check('an AI pitch with an invented number is replaced by a plain pitch from the facts', pt('Brass lamp inventnum').by === 'template' && !/99999/.test(JSON.stringify(pt('Brass lamp inventnum').pitch)) && /Rs 1200/.test(pt('Brass lamp inventnum').pitch.en), JSON.stringify(pt('Brass lamp inventnum').pitch));
check('an AI pitch with a phone number is not used', pt('Cotton shirt badphone').by === 'template' && !/9876543210/.test(JSON.stringify(pt('Cotton shirt badphone').pitch)));
check('when the AI fails, a plain pitch is still made', pt('Steel bottle mockfail').by === 'template' && /Rs 450/.test(pt('Steel bottle mockfail').pitch.en));
r = await call('GET', `/api/auctions/${pt('Leather wallet').auctionId}/ai-host`, B); check('viewers see nothing until the seller switches a host on', r.status === 404);
const edited = { en: 'Hi, this slim leather wallet has six card slots. Ask me anything!', hi: pt('Leather wallet').pitch.hi };
r = await call('POST', `/api/sell/import/${pe.jobId}/pitches`, S, { items: [
  { auctionId: pt('Leather wallet').auctionId, pitch: edited, enabled: true },
  { auctionId: pt('Brass lamp inventnum').auctionId, enabled: true },
  { auctionId: pt('Steel bottle mockfail').auctionId, pitch: { en: 'Call 9876543210 now for a bottle deal today.' }, enabled: true },
  { auctionId: pt('Cotton shirt badphone').auctionId, enabled: false },
  { auctionId: a1.data.auction?.id || 1, enabled: true },
] });
check('review saves the good ones and reports the bad ones', r.data.saved === 3 && r.data.failed.length === 2 && r.data.failed.some((f) => /not part/i.test(f.error)) && r.data.failed.some((f) => /phone|contact|number/i.test(f.error)), JSON.stringify(r.data));
r = await call('GET', `/api/auctions/${pt('Leather wallet').auctionId}/ai-host`, B); check('a switched-on host is visible to viewers with the edited pitch', r.status === 200 && r.data.enabled === true && r.data.pitch.en === edited.en);
r = await call('GET', `/api/auctions/${pt('Brass lamp inventnum').auctionId}/ai-host`, B); check('the second approved host is on', r.status === 200);
r = await call('GET', `/api/auctions/${pt('Cotton shirt badphone').auctionId}/ai-host`, B); check('a host left off stays hidden', r.status === 404);
r = await call('GET', `/api/auctions/${pt('Steel bottle mockfail').auctionId}/ai-host`, B); check('a rejected pitch does not go live', r.status === 404);
const bigPitches = Array.from({ length: 150 }, (_, i) => ({ auctionId: 800000 + i, pitch: { en: 'P'.repeat(1000), hi: 'Q'.repeat(1000) }, enabled: true }));
r = await call('POST', `/api/sell/import/${pe.jobId}/pitches`, S, { items: bigPitches });
check('saving 150 long pitches is not refused as too large', r.status === 200 && r.data.failed.length === 150, r.status + ' ' + JSON.stringify(r.data).slice(0, 100));
shopE.close();

for (const sv of [shopA, shopB, shopC, shopD]) sv.close();
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
