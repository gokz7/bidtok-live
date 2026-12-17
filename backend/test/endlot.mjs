// Ending an auction early (End stream): the highest bidder wins, nobody can bid after, the win lands in their cart. Fresh server.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const S = await login('seller@demo.com'), B1 = await login('buyer1@demo.com'), B2 = await login('buyer2@demo.com');
let r;
const mk = async (extra) => (await call('POST', '/api/auctions', S, { title: 'Early end lot', emoji: 'X', category: 'Tech', startPrice: 1000, minIncrement: 100, durationSec: 1800, ...extra })).data.auction;

const a = await mk();
check('auction created (30 min)', !!a.id);
r = await call('POST', `/api/auctions/${a.id}/bid`, B1, { amount: 1100 }); check('buyer1 bids 1100', r.status === 200);
r = await call('POST', `/api/auctions/${a.id}/bid`, B2, { amount: 1300 }); check('buyer2 bids 1300', r.status === 200);
r = await call('POST', `/api/auctions/${a.id}/end`, B1); check('a bidder cannot end it', r.status === 404 || r.status === 403);
r = await call('POST', `/api/auctions/${a.id}/end`, S); check('seller ends it early', r.status === 200 && r.data.sold === true && r.data.price === 1300, JSON.stringify(r.data));
r = await call('POST', `/api/auctions/${a.id}/bid`, B1, { amount: 1500 }); check('nobody can bid after the end', r.status === 409);
r = await call('GET', `/api/auctions/${a.id}`, B1); check('lot shows ended, buyer2 on top at 1300', r.data.auction.status === 'ended' && r.data.auction.currentBid === 1300 && r.data.auction.topBidder === 'sneakerhead_99', JSON.stringify(r.data.auction).slice(0, 160));
r = await call('GET', '/api/orders', B2); const o = r.data.orders.find((x) => x.auctionId === a.id);
check('winner gets a pending order at the won price', !!o && o.price === 1300 && o.status === 'pending_payment' && o.kind === 'auction');
r = await call('GET', '/api/orders', B1); check('the other bidder gets no order', !r.data.orders.some((x) => x.auctionId === a.id));
r = await call('GET', '/api/saves', B2); check('the won lot counts in the winner’s cart', r.data.cart.includes(a.id));
r = await call('GET', '/api/saves', B1); check('and not in the other bidder’s cart', !r.data.cart.includes(a.id));
r = await call('POST', `/api/auctions/${a.id}/end`, S); check('ending twice is refused', r.status === 409);

const b = await mk({ title: 'No bids lot' });
r = await call('POST', `/api/auctions/${b.id}/end`, S); check('ending with no bids is fine, no sale', r.status === 200 && r.data.sold === false);
r = await call('GET', '/api/orders', B1); check('no order for a lot nobody bid on', !r.data.orders.some((x) => x.auctionId === b.id));

console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
