// Shipping profiles, listings (drafts, publish), shows (drafts, schedule, repeat, cancel). FRESH server please.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const S = await login('seller@demo.com'), O = await login('pokepulls@demo.com'), B = await login('buyer2@demo.com');
let r;

r = await call('GET', '/api/sell/options', B); check('buyers can’t use seller tools', r.status === 403);
r = await call('GET', '/api/sell/options', S); check('options include categories and 3 default shipping profiles', r.data.categories.length > 20 && r.data.profiles.length === 3);
const prof = r.data.profiles[0].id;
r = await call('POST', '/api/shipping-profiles', S, { name: 'Heavy box', weightG: 5000, price: 199 }); check('create shipping profile', r.status === 200 && r.data.label.includes('5 kg'));
r = await call('POST', '/api/shipping-profiles', S, { name: 'x', weightG: 0, price: -1 }); check('bad shipping profile refused', r.status === 400);

// drafts are lenient
r = await call('POST', '/api/listings', S, { title: 'Half done' }); check('save an incomplete draft', r.status === 200 && r.data.status === 'draft');
const dId = r.data.id;
r = await call('POST', `/api/listings/${dId}/publish`, S); check('can’t publish an incomplete draft', r.status === 400, r.data.error);
r = await call('POST', '/api/listings', S, { title: 'T', format: 'swap' }); check('unknown format refused', r.status === 400);
r = await call('POST', '/api/listings', S, { title: 'T', category: 'Nope' }); check('unknown category refused', r.status === 400);
r = await call('POST', '/api/listings', S, { title: 'T', media: ['https://evil.example/x.jpg'] }); check('foreign media URL refused', r.status === 400);
r = await call('POST', '/api/listings', S, { title: 'T', shippingId: 99999 }); check('someone else’s / unknown shipping profile refused', r.status === 400);

const good = { title: 'Nike Air Jordan 1 Retro High', description: 'Brand new, deadstock, with box and all tags.', category: 'Sneakers', condition: 'New', quantity: 1, format: 'auction', price: 5000, timeLimit: 30, suddenDeath: true, shippingId: prof, media: [] };
r = await call('PUT', `/api/listings/${dId}`, S, good); check('update the draft', r.status === 200 && r.data.price === 5000 && r.data.suddenDeath === true);
r = await call('POST', `/api/listings/${dId}/publish`, S); check('still needs a photo', r.status === 400 && /photo/i.test(r.data.error));
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
const up = await fetch(BASE + '/api/upload', { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${S}` }, body: png });
const url = (await up.json()).url; check('uploaded a test image', /^\/uploads\//.test(url));
r = await call('PUT', `/api/listings/${dId}`, S, { ...good, media: [url] }); check('add media', r.data.media[0] === url);
r = await call('PUT', `/api/listings/${dId}`, O, good); check('another seller can’t edit it', r.status === 404);
r = await call('POST', `/api/listings/${dId}/publish`, S); check('publish an auction listing (waits for a show)', r.status === 200 && r.data.listing.status === 'published' && r.data.auctionId === null);
r = await call('PUT', `/api/listings/${dId}`, S, good); check('published listing can’t be edited', r.status === 409);

// Buy It Now goes on sale
r = await call('POST', '/api/listings', S, { ...good, title: 'Gold Automatic Watch', category: 'Watches', format: 'buy_now', price: 12000, quantity: 9, media: [url] });
const bin = r.data.id;
r = await call('POST', `/api/listings/${bin}/publish`, S); check('Buy It Now listing becomes a fixed-price product', r.status === 200 && r.data.auctionId > 0);
const aId = r.data.auctionId;
r = await call('GET', `/api/auctions/${aId}`, B); check('buyers can see it with stock 9 at ₹12,000', r.data.auction.kind === 'fixed' && r.data.auction.stock === 9 && r.data.auction.currentBid === 12000);
r = await call('DELETE', `/api/listings/${bin}`, S); check('on-sale product can’t be deleted', r.status === 409);
r = await call('POST', '/api/listings', S, { ...good, format: 'giveaway', price: null, title: 'Free sticker pack', media: [url] }); const gv = r.data.id;
r = await call('POST', `/api/listings/${gv}/publish`, S); check('giveaway needs no price', r.status === 200);
r = await call('POST', '/api/listings', S, { ...good, buyNowPrice: 4000, media: [url] }); r = await call('POST', `/api/listings/${r.data.id}/publish`, S); check('Buy Now must be above the starting bid', r.status === 400);
r = await call('GET', '/api/listings?status=draft', S); check('draft filter', r.data.listings.every((l) => l.status === 'draft'));

// shows
const soon = Date.now() + 26 * 3600_000;
r = await call('POST', '/api/shows', S, { title: 'Fri' }); check('save an empty draft show', r.status === 200 && r.data.status === 'draft'); const sh = r.data.id;
r = await call('POST', `/api/shows/${sh}/schedule`, S); check('empty show can’t be scheduled', r.status === 400);
r = await call('PUT', `/api/shows/${sh}`, S, { title: 'Friday Night Grails', category: 'Sneakers', thumbnail: url, startsAt: soon, durationMin: 60, shippingId: prof, itemIds: [dId, dId] }); check('duplicate product refused', r.status === 400);
r = await call('PUT', `/api/shows/${sh}`, S, { title: 'Friday Night Grails', category: 'Sneakers', thumbnail: url, startsAt: soon, durationMin: 60, shippingId: prof, itemIds: [dId, bin, gv], tags: ['#vintage', 'rare', 'vintage', 'a', 'b'] });
check('show with 3 lots and de-duplicated tags (max 3)', r.status === 200 && r.data.items.length === 3 && r.data.tags.length === 3 && r.data.lineup.auction === 1 && r.data.lineup.buy_now === 1 && r.data.lineup.giveaway === 1);
r = await call('PUT', `/api/shows/${sh}`, S, { title: 'Friday Night Grails', category: 'Sneakers', thumbnail: url, startsAt: soon, durationMin: 60, shippingId: prof, itemIds: [dId, bin, gv] });
const showOk = r.data;
r = await call('PUT', `/api/shows/${sh}`, S, { ...showOk, itemIds: [gv, dId, bin] }); check('reorder lots', r.data.items.map((i) => i.id).join() === [gv, dId, bin].join());
r = await call('PUT', `/api/shows/${sh}`, S, { ...showOk, itemIds: [gv, dId, bin], startsAt: Date.now() + 60_000 }); const early = await call('POST', `/api/shows/${sh}/schedule`, S); check('start time must be 5+ minutes away', early.status === 400);
r = await call('POST', '/api/listings', S, { title: 'Unfinished' }); const draftL = r.data.id;
r = await call('PUT', `/api/shows/${sh}`, S, { ...showOk, itemIds: [draftL] }); check('draft product can’t be added to a show', r.status === 400);
r = await call('PUT', `/api/shows/${sh}`, O, { ...showOk, itemIds: [dId] }); check('another seller can’t edit the show', r.status === 404);
r = await call('PUT', `/api/shows/${sh}`, S, { ...showOk, itemIds: [gv, dId, bin], repeat: 'weekly' });
r = await call('POST', `/api/shows/${sh}/schedule`, S); check('schedule with weekly repeat creates 4 shows', r.status === 200 && r.data.created === 4 && r.data.show.status === 'scheduled');
r = await call('GET', '/api/shows?tab=upcoming', S); check('upcoming tab lists 4, sorted by date', r.data.counts.upcoming === 4 && r.data.shows[1].startsAt - r.data.shows[0].startsAt === 7 * 86400000);
r = await call('GET', '/api/shows?tab=upcoming&q=grails', S); check('search by title', r.data.counts.upcoming === 4);
r = await call('GET', '/api/shows?tab=upcoming&q=zzz', S); check('search with no match', r.data.counts.upcoming === 0);
r = await call('POST', `/api/shows/${sh}/schedule`, S); check('can’t schedule twice', r.status === 409);
const second = (await call('GET', '/api/shows?tab=upcoming', S)).data.shows[1].id;
r = await call('POST', `/api/shows/${second}/cancel`, S); check('cancel one show of the series', r.status === 200);
r = await call('GET', '/api/shows?tab=past', S); check('cancelled show is under Past', r.data.counts.past === 1 && r.data.counts.upcoming === 3);
r = await call('POST', '/api/shows', S, { title: 'Draft to kill' }); const k = r.data.id;
r = await call('POST', `/api/shows/${k}/cancel`, S); r = await call('GET', `/api/shows/${k}`, S); check('cancelling a draft deletes it', r.status === 404);
r = await call('DELETE', `/api/listings/${dId}`, S); check('published listing used in shows can be deleted (removed from shows)', r.status === 200);
r = await call('GET', `/api/shows/${sh}`, S); check('the show lost that lot', r.data.items.length === 2);
console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
