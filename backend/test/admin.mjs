// Admin panel: access control, stats, lists, suspend, take down. FRESH server started with ADMIN_EMAILS=timepieces@demo.com
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const AD = await login('timepieces@demo.com'), S = await login('seller@demo.com'), B = await login('buyer2@demo.com');
let r;
r = await call('GET', '/api/me', AD); check('the admin is flagged as admin', r.data.admin === true);
r = await call('GET', '/api/me', B); check('normal users are not admin', r.data.admin === false);
for (const u of ['/api/admin/stats', '/api/admin/users', '/api/admin/shows', '/api/admin/listings', '/api/admin/orders']) {
  r = await call('GET', u, B); check(`buyer is blocked from ${u}`, r.status === 403);
  r = await call('GET', u, S); check(`seller is blocked from ${u}`, r.status === 403);
  r = await call('GET', u); check(`logged-out is blocked from ${u}`, r.status === 401);
}
r = await call('POST', '/api/admin/users/2/suspend', B, { on: true }); check('buyer can’t suspend anyone', r.status === 403);

r = await call('GET', '/api/admin/stats', AD);
check('stats: user counts add up', r.status === 200 && r.data.users.total === r.data.users.sellers + r.data.users.buyers && r.data.users.total >= 7 && r.data.users.sellers >= 5, JSON.stringify(r.data.users));
check('stats: shows, listings, bids, orders present', typeof r.data.shows.live === 'number' && r.data.listings.auctions > 0 && r.data.bids > 0 && typeof r.data.orders.sales === 'number');
check('stats: 7-day chart', r.data.days.length === 7);
r = await call('GET', '/api/admin/users', AD);
const sk = r.data.users.find((u) => u.username === 'kicksvaultla');
check('users list shows email and role', !!sk && sk.email === 'seller@demo.com' && sk.role === 'seller' && sk.suspended === false);
check('users list marks the admin', r.data.users.find((u) => u.email === 'timepieces@demo.com').admin === true);
r = await call('GET', '/api/admin/users?q=kicks', AD); check('users search', r.data.users.length === 1 && r.data.users[0].username === 'kicksvaultla');
r = await call('GET', '/api/admin/orders', AD); check('orders list', Array.isArray(r.data.orders));
r = await call('GET', '/api/admin/orders?status=pending', AD); check('orders filter', r.status === 200);

// take down a listing
const feed = (await call('GET', '/api/auctions', B)).data.auctions.filter((a) => a.status === 'active' && a.kind === 'auction');
const lot = feed[0];
r = await call('POST', `/api/admin/auctions/${lot.id}/takedown`, AD); check('take down a listing', r.status === 200, r.data.error);
r = await call('GET', '/api/auctions', B); check('it disappears from the feed', !r.data.auctions.some((a) => a.id === lot.id));
r = await call('POST', `/api/auctions/${lot.id}/bid`, B, { amount: lot.currentBid + 10000 }); check('nobody can bid on it any more', r.status >= 400);
r = await call('POST', `/api/admin/auctions/${lot.id}/takedown`, AD); check('can’t take it down twice', r.status === 409);
await new Promise((x) => setTimeout(x, 1200));
r = await call('GET', '/api/orders', B); check('no order was created for a removed lot', !(r.data.orders || []).some((o) => o.auctionId === lot.id));

// suspend a buyer
const bu = (await call('GET', '/api/admin/users?q=sneakerhead', AD)).data.users[0];
r = await call('POST', `/api/admin/users/${bu.id}/suspend`, AD, { on: true }); check('suspend a buyer', r.status === 200, r.data.error);
r = await call('GET', '/api/me', B); check('their existing login stops working', r.status === 401);
r = await call('POST', '/api/auth/login', null, { email: 'buyer2@demo.com', password: 'demo1234' }); check('they can’t log in again', r.status === 403 && /suspended/i.test(r.data.error || ''));
r = await call('GET', '/api/admin/users?q=sneakerhead', AD); check('list shows them as suspended', r.data.users[0].suspended === true);
r = await call('POST', `/api/admin/users/${bu.id}/suspend`, AD, { on: false }); check('reinstate', r.status === 200);
r = await call('POST', '/api/auth/login', null, { email: 'buyer2@demo.com', password: 'demo1234' }); check('they can log in again', r.status === 200);
const me = (await call('GET', '/api/me', AD)).data;
r = await call('POST', `/api/admin/users/${me.id}/suspend`, AD, { on: true }); check('admin can’t suspend themselves', r.status === 400);
r = await call('POST', '/api/admin/users/999999/suspend', AD, { on: true }); check('unknown user = 404', r.status === 404);

// suspend a seller: their running lots come down
const pu = (await call('GET', '/api/admin/users?q=pixellab', AD)).data.users[0];
const before = (await call('GET', '/api/auctions', AD)).data.auctions.filter((a) => a.sellerId === pu.id && a.status === 'active').length;
r = await call('POST', `/api/admin/users/${pu.id}/suspend`, AD, { on: true }); check('suspend a seller', r.status === 200 && r.data.closed.length === before, `closed ${r.data.closed?.length} of ${before}`);
const after = (await call('GET', '/api/auctions', AD)).data.auctions.filter((a) => a.sellerId === pu.id && a.status === 'active').length;
check('their products leave the feed', before > 0 && after === 0);

// take down a live show
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
const url = (await (await fetch(BASE + '/api/upload', { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${S}` }, body: png })).json()).url;
const prof = (await call('GET', '/api/sell/options', S)).data.profiles[0].id;
const x = await call('POST', '/api/listings', S, { title: 'Admin test sneaker', description: 'Brand new, with box and all tags included.', category: 'Sneakers', condition: 'New', quantity: 1, shippingId: prof, media: [url], format: 'auction', price: 800, timeLimit: 60 });
await call('POST', `/api/listings/${x.data.id}/publish`, S);
const sh = (await call('POST', '/api/shows', S, { title: 'Admin test show', category: 'Sneakers', thumbnail: url, startsAt: Date.now() + 3600_000, shippingId: prof, itemIds: [x.data.id] })).data;
await call('POST', `/api/shows/${sh.id}/schedule`, S);
r = await call('POST', `/api/shows/${sh.id}/start`, S); const live = r.data.first;
r = await call('GET', '/api/admin/shows?q=admin test', AD); check('shows list has the live show', r.data.shows.some((s) => s.id === sh.id && s.status === 'live'));
r = await call('POST', `/api/admin/shows/${sh.id}/takedown`, AD); check('take down a live show', r.status === 200 && r.data.wasLive === true, r.data.error);
r = await call('GET', `/api/shows/${sh.id}`, S); check('the show is cancelled', r.data.status === 'cancelled');
r = await call('GET', `/api/auctions/${live}`, B); check('its running lot is closed', r.data.auction.status === 'ended');
r = await call('POST', `/api/admin/shows/${sh.id}/takedown`, AD); check('can’t take it down twice', r.status === 409);

r = await call('GET', '/api/admin/stats', AD);
check('admin actions are logged', r.data.recent.length >= 5 && r.data.recent.some((e) => e.action === 'Took down show') && r.data.recent.every((e) => e.admin === 'timepiecesin'), r.data.recent.map((e) => e.action).join(','));
check('suspended count shows in stats', r.data.users.suspended === 1);

// ---------- remove everything ----------
r = await call('POST', '/api/admin/clear', B, { confirm: 'REMOVE ALL' }); check('only an admin can clear everything', r.status === 403);
r = await call('POST', '/api/admin/clear', AD, {}); check('clearing needs the typed confirmation', r.status === 400);
r = await call('POST', '/api/admin/clear', AD, { confirm: 'REMOVE ALL' }); check('admin can remove everything', r.status === 200 && r.data.listings > 0, JSON.stringify(r.data));
r = await call('GET', '/api/auctions', B); check('the feed is empty afterwards', (r.data.auctions || []).filter((a) => a.status === 'active').length === 0);
r = await call('GET', '/api/admin/listings', AD); check('the admin list only shows live items, so it is empty too', r.data.listings.length === 0);

console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
