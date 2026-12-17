// Running a show live: start, lots one at a time, Sudden Death, end lot, end show. FRESH server please.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const S = await login('seller@demo.com'), O = await login('pokepulls@demo.com'), B = await login('buyer2@demo.com'), B1 = await login('buyer1@demo.com');
let r;
const prof = (await call('GET', '/api/sell/options', S)).data.profiles[0].id;
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
const url = (await (await fetch(BASE + '/api/upload', { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${S}` }, body: png })).json()).url;
const base = { description: 'Brand new, with box and all tags included.', category: 'Sneakers', condition: 'New', quantity: 1, shippingId: prof, media: [url] };
const mk = async (o) => { const x = await call('POST', '/api/listings', S, { ...base, ...o }); const p = await call('POST', `/api/listings/${x.data.id}/publish`, S); return { id: x.data.id, auctionId: p.data.auctionId }; };
const L1 = await mk({ title: 'Sudden death sneaker', format: 'auction', price: 1000, timeLimit: 10, suddenDeath: true });
const L2 = await mk({ title: 'Normal sneaker', format: 'auction', price: 500, timeLimit: 10, suddenDeath: false });
const L3 = await mk({ title: 'Unsold sneaker', format: 'auction', price: 300, timeLimit: 10 });
const BN = await mk({ title: 'Buy now watch', format: 'buy_now', price: 2500, quantity: 4, category: 'Watches' });
const GV = await mk({ title: 'Free sticker', format: 'giveaway', price: 0 });
const start = Date.now() + 3600_000;
const show = (await call('POST', '/api/shows', S, { title: 'Test show', category: 'Sneakers', thumbnail: url, startsAt: start, durationMin: 60, shippingId: prof, itemIds: [L1.id, L2.id, L3.id, BN.id, GV.id] })).data;
r = await call('POST', `/api/shows/${show.id}/start`, S); check('can’t start a show that is only a draft', r.status === 409);
await call('POST', `/api/shows/${show.id}/schedule`, S);
r = await call('POST', `/api/shows/${show.id}/start`, B); check('only the host can start a show', r.status === 403 || r.status === 404);
r = await call('POST', `/api/shows/${show.id}/start`, O); check('another seller can’t start my show', r.status === 404);
r = await call('POST', `/api/shows/${show.id}/start`, S);
check('start show', r.status === 200 && r.data.console.show.status === 'live', r.data.error);
const lot1 = r.data.first; check('the first auction lot goes live by itself', Number.isInteger(lot1));
const con = r.data.console;
check('console lists all 5 products with their state', con.lots.length === 5 && con.lots[0].state === 'live' && con.lots[1].state === 'queued' && con.lots[3].state === 'onsale' && con.lots[4].state === 'giveaway', con.lots.map((l) => l.state).join(','));
r = await call('GET', `/api/auctions/${lot1}`, B); check('viewers can see the lot with its show id and Sudden Death', r.data.auction.showId === show.id && r.data.auction.suddenDeath === true);
r = await call('GET', `/api/auctions/${BN.auctionId}`, B); check('Buy It Now product joins the show', r.data.auction.showId === show.id);
r = await call('GET', `/api/shows/${show.id}/live`, B); check('viewers can ask which lot is running', r.data.status === 'live' && r.data.activeAuctionId === lot1);
r = await call('POST', `/api/shows/${show.id}/start-lot`, S, { listingId: L2.id }); check('only one lot at a time', r.status === 409);
r = await call('POST', '/api/shows/' + show.id + '/start', S); check('starting again is harmless', r.status === 200);

// Sudden Death: a bid in the last 10 seconds must not move the clock
const before = (await call('GET', `/api/auctions/${lot1}`, B)).data.auction.endsAt;
r = await call('POST', `/api/auctions/${lot1}/bid`, B, { amount: 1050 }); check('bid on the Sudden Death lot', r.status === 200, r.data.error);
check('Sudden Death: the timer did NOT extend', r.data.extended === false && r.data.auction.endsAt === before, `${before} -> ${r.data.auction.endsAt}`);
r = await call('POST', `/api/shows/${show.id}/end-lot`, S); check('end the lot now', r.status === 200, r.data.error);
await new Promise((x) => setTimeout(x, 1500));
r = await call('GET', `/api/shows/${show.id}/console`, S);
check('lot 1 is sold to the bidder', r.data.lots[0].state === 'sold' && r.data.lots[0].price === 1050 && !!r.data.lots[0].winner, JSON.stringify(r.data.lots[0]));
check('no lot is running now', r.data.activeAuctionId === null);
r = await call('GET', '/api/orders', B); check('the winner got an order', (r.data.orders || r.data).some((o) => o.title === 'Sudden death sneaker'));
r = await call('GET', `/api/shows/${show.id}/live`, B); check('between lots nothing is active', r.data.activeAuctionId === null);

// Normal lot: a last-seconds bid DOES extend
r = await call('POST', `/api/shows/${show.id}/start-lot`, S, { listingId: L2.id }); check('start lot 2', r.status === 200, r.data.error);
const lot2 = r.data.auctionId;
r = await call('POST', `/api/auctions/${lot2}/bid`, B, { amount: 550 }); check('normal lot: a late bid extends the clock', r.status === 200 && r.data.extended === true, r.data.error);
r = await call('POST', `/api/shows/${show.id}/start-lot`, S, { listingId: L1.id }); check('a sold product can’t go again', r.status === 409);
r = await call('POST', `/api/shows/${show.id}/start-lot`, S, { listingId: BN.id }); check('Buy It Now products aren’t run as lots', r.status === 400);
r = await call('POST', `/api/shows/${show.id}/start-lot`, S, { listingId: GV.id }); check('giveaways are not available yet', r.status === 400);
await call('POST', `/api/shows/${show.id}/end-lot`, S);
await new Promise((x) => setTimeout(x, 1500));

// Unsold lot can be run again
r = await call('POST', `/api/shows/${show.id}/start-lot`, S, { listingId: L3.id }); check('start lot 3', r.status === 200);
await call('POST', `/api/shows/${show.id}/end-lot`, S);
await new Promise((x) => setTimeout(x, 1500));
r = await call('GET', `/api/shows/${show.id}/console`, S); check('lot 3 ended with no bids = unsold', r.data.lots[2].state === 'unsold');
r = await call('POST', `/api/shows/${show.id}/start-lot`, S, { listingId: L3.id }); check('an unsold product can be run again', r.status === 200, r.data.error);

// A second show can't start while one is running
const show2 = (await call('POST', '/api/shows', S, { title: 'Second show', category: 'Sneakers', thumbnail: url, startsAt: start + 7200_000, shippingId: prof, itemIds: [GV.id] })).data;
await call('POST', `/api/shows/${show2.id}/schedule`, S);
r = await call('POST', `/api/shows/${show2.id}/start`, S); check('only one live show at a time', r.status === 409);

// End the show: the running lot closes, buy-now products keep selling
r = await call('POST', `/api/shows/${show.id}/end`, B); check('only the host can end a show', r.status === 403 || r.status === 404);
r = await call('POST', `/api/shows/${show.id}/end`, S); check('end show', r.status === 200 && r.data.ended === true, r.data.error);
await new Promise((x) => setTimeout(x, 1500));
r = await call('GET', `/api/shows/${show.id}`, S); check('show is ended', r.data.status === 'ended');
r = await call('GET', `/api/auctions/${r.data.items[2].auctionId}`, B); check('the running lot was closed', r.data.auction.status === 'ended');
r = await call('GET', `/api/auctions/${BN.auctionId}`, B); check('the Buy It Now product is still on sale and detached', r.data.auction.status === 'active' && r.data.auction.showId === null);
r = await call('POST', `/api/shows/${show.id}/end`, S); check('can’t end it twice', r.status === 409);
r = await call('POST', `/api/shows/${show2.id}/start`, S); check('the next show can start now', r.status === 200, r.data.error);
r = await call('GET', '/api/shows?tab=live', S); check('Live tab shows the running show', r.data.counts.live === 1);
r = await call('GET', '/api/shows?tab=past', S); check('Past tab shows the ended show', r.data.counts.past >= 1);

r = await call('GET', '/api/me/bids', B);
check('my bids lists lots I bid on with my state', r.data.bids.some((x) => x.auction.title === 'Sudden death sneaker' && x.state === 'won' && x.mine === 1050), JSON.stringify(r.data.bids.map((x) => x.state)));
r = await call('GET', '/api/me/bids', B1); check('another user does not see my bids', r.data.bids.every((x) => x.auction.title !== 'Sudden death sneaker'));
console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
