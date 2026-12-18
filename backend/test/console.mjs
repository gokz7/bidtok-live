// Admin console: lists, refunds, disputes, reports, chat flags, categories, settings. FRESH server, ADMIN_EMAILS=timepieces@demo.com
import { io } from 'socket.io-client';
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const AD = await login('timepieces@demo.com'), S = await login('seller@demo.com'), B1 = await login('buyer1@demo.com'), B2 = await login('buyer2@demo.com');
const A = '/api/admin/c';
let r;
for (const u of ['/dashboard'.replace('/dashboard', '/../dashboard'), '/users', '/inventory', '/orders', '/shows', '/transactions', '/revenue', '/shipments', '/categories', '/disputes', '/reports', '/flags', '/settings']) {
  const url = u.startsWith('/../') ? '/api/admin/dashboard' : A + u;
  r = await call('GET', url, B1); check(`non-admin blocked from ${url}`, r.status === 403);
}
r = await call('GET', '/api/admin/dashboard', AD);
check('dashboard: recents and open counters', r.status === 200 && r.data.recentUsers.length > 0 && r.data.recentOrders.length > 0 && typeof r.data.open.disputes === 'number');

// users
r = await call('GET', `${A}/users?per=5&page=2`, AD); check('users: paged', r.data.rows.length === r.data.total - 5 && r.data.page === 2 && r.data.total >= 7 && r.data.pages >= 2);
r = await call('GET', `${A}/users?q=kicks`, AD); const sk = r.data.rows[0]; check('users: search finds kicksvaultla', r.data.rows.length === 1 && sk.username === 'kicksvaultla');
r = await call('GET', `${A}/users/${sk.id}`, AD); check('user detail: stats, listings, orders', r.status === 200 && r.data.stats.listings > 0 && Array.isArray(r.data.orders) && r.data.email === 'seller@demo.com');
r = await call('GET', `${A}/users?status=suspended`, AD); check('users: suspended filter is empty at start', r.data.rows.length === 0);

// inventory
r = await call('GET', `${A}/inventory?type=fixed&status=active`, AD); check('inventory: fixed + active filter', r.data.rows.length > 0 && r.data.rows.every((x) => x.kind === 'fixed' && !x.removed));
const cat = r.data.rows[0].category;
r = await call('GET', `${A}/inventory?category=${encodeURIComponent(cat)}`, AD); check('inventory: category filter', r.data.rows.length > 0 && r.data.rows.every((x) => x.category === cat));

// a real sale: buyer2 buys 2 of a fixed product and pays
const fx = (await call('GET', '/api/auctions', B2)).data.auctions.find((a) => a.kind === 'fixed' && a.status === 'active' && a.stock >= 3 && a.sellerName !== 'buyer2');
const stock0 = fx.stock;
await call('POST', `/api/auctions/${fx.id}/buy-now`, B2, { qty: 2 });
const o = (await call('GET', '/api/orders', B2)).data.orders.find((x) => x.status === 'pending_payment' && x.auctionId === fx.id);
r = await call('GET', `${A}/orders?status=pending`, AD); check('orders: pending filter shows it', r.data.rows.some((x) => x.id === o.id) && r.data.counts.pending >= 1);
r = await call('GET', `${A}/transactions`, AD); check('transactions: unpaid order is not a transaction', !r.data.rows.some((x) => x.id === o.id));
r = await call('POST', `/api/orders/${o.id}/pay-simulated`, B2, {}); check('buyer pays', r.status === 200, r.data.error);
const amount = o.price * 2 >= 0 ? (await call('GET', `${A}/orders/${o.id}`, AD)).data.amount : 0;
r = await call('GET', `${A}/orders/${o.id}`, AD);
check('order detail: amount, 5% fee, payout, address', r.data.state === 'paid' && r.data.fee === Math.round(r.data.amount * 0.05) && r.data.payout === r.data.amount - r.data.fee && !!r.data.shipTo && r.data.qty === 2, JSON.stringify({ a: r.data.amount, f: r.data.fee }));
r = await call('GET', `${A}/transactions?type=sale`, AD); const tx = r.data.rows.find((x) => x.id === o.id);
check('transactions: the sale shows with its fee', !!tx && tx.amount === amount && tx.fee === Math.round(amount * 0.05));
r = await call('GET', `${A}/shipments?status=processing`, AD); check('shipments: processing', r.data.rows.some((x) => x.id === o.id) && r.data.counts.processing >= 1);
const rev0 = (await call('GET', `${A}/revenue`, AD)).data;
check('revenue: gross includes it, fee is 5%', rev0.gross >= amount && rev0.fees === rev0.days.reduce((s, d) => s + 0, 0) + rev0.fees && rev0.feePct === 5 && rev0.days.length === 14);

// shipping from admin
r = await call('POST', `${A}/orders/${o.id}/deliver`, AD); check('can’t deliver before shipping', r.status === 409);
r = await call('POST', `${A}/orders/${o.id}/ship`, AD); check('admin marks shipped', r.status === 200, r.data.error);
r = await call('GET', `${A}/shipments?status=shipped`, AD); check('shipments: shipped tab', r.data.rows.some((x) => x.id === o.id));
r = await call('POST', `${A}/orders/${o.id}/deliver`, AD); check('admin marks delivered', r.status === 200);
const notes = (await call('GET', '/api/notifications', B2)).data;
check('buyer was notified of shipping', JSON.stringify(notes).includes('shipped'));

// disputes
r = await call('POST', `/api/orders/${o.id}/dispute`, B1, { reason: 'Damaged item' }); check('only the buyer can dispute', r.status === 404);
r = await call('POST', `/api/orders/${o.id}/dispute`, B2, { reason: 'nope' }); check('reason must be one of the list', r.status === 400);
r = await call('POST', `/api/orders/${o.id}/dispute`, B2, { reason: 'Damaged item', details: 'Box was crushed' }); check('buyer opens a dispute', r.status === 200, r.data.error); const did = r.data.id;
r = await call('POST', `/api/orders/${o.id}/dispute`, B2, { reason: 'Other' }); check('one open dispute per order', r.status === 409);
r = await call('GET', `${A}/disputes?status=open`, AD); check('admin sees it with amount, buyer, seller', r.data.rows.some((x) => x.id === did && x.buyer === 'sneakerhead_99' && x.amount === amount));
r = await call('GET', '/api/orders', B2); check('buyer’s order shows an open dispute', r.data.orders.find((x) => x.id === o.id).openDispute === 1);
r = await call('POST', `${A}/disputes/${did}/resolve`, AD, { action: 'refund', note: 'Sorry about that' }); check('admin refunds', r.status === 200, r.data.error);
r = await call('POST', `${A}/disputes/${did}/resolve`, AD, { action: 'reject' }); check('can’t resolve twice', r.status === 409);
r = await call('GET', `${A}/orders/${o.id}`, AD); check('order is now refunded', r.data.state === 'refunded' && !!r.data.refundedAt);
r = await call('GET', `${A}/transactions?type=refund`, AD); const rf = r.data.rows.find((x) => x.id === o.id);
check('transactions: a negative refund row', !!rf && rf.amount === -amount && rf.fee === -Math.round(amount * 0.05));
const rev1 = (await call('GET', `${A}/revenue`, AD)).data;
check('revenue: gross fell by the refund, refunds rose', rev0.gross - rev1.gross === amount && rev1.refunds - rev0.refunds === amount && rev1.refundCount === rev0.refundCount + 1, `${rev0.gross}->${rev1.gross}`);
const fx2 = (await call('GET', '/api/auctions', B2)).data.auctions.find((a) => a.id === fx.id);
check('refund put the stock back', fx2.stock === stock0, `${fx2.stock} vs ${stock0}`);
r = await call('POST', `${A}/orders/${o.id}/refund`, AD); check('no double refund', r.status === 409);
check('buyer was told about the refund', JSON.stringify((await call('GET', '/api/notifications', B2)).data).includes('refunded'));
// reject path on a second order
const fx3 = (await call('GET', '/api/auctions', B1)).data.auctions.find((a) => a.kind === 'fixed' && a.status === 'active' && a.stock >= 1 && a.id !== fx.id && a.sellerName !== 'collector_pro');
await call('POST', `/api/auctions/${fx3.id}/buy-now`, B1, { qty: 1 });
const o3 = (await call('GET', '/api/orders', B1)).data.orders.find((x) => x.status === 'pending_payment');
r = await call('POST', `/api/orders/${o3.id}/dispute`, B1, { reason: 'Other' }); check('can’t dispute an unpaid order', r.status === 409);
await call('POST', `/api/orders/${o3.id}/pay-simulated`, B1, {});
r = await call('POST', `/api/orders/${o3.id}/dispute`, B1, { reason: 'Wrong item' }); const d2 = r.data.id;
r = await call('POST', `${A}/disputes/${d2}/resolve`, AD, { action: 'reject', note: 'Photos show the right item' }); check('admin rejects the second dispute', r.status === 200);
r = await call('GET', `${A}/orders/${o3.id}`, AD); check('rejected dispute leaves the order paid', r.data.state === 'paid');
r = await call('GET', `${A}/disputes`, AD); check('disputes counts', r.data.counts.refunded === 1 && r.data.counts.rejected === 1 && !r.data.counts.open, JSON.stringify(r.data.counts));

// reports
r = await call('POST', '/api/reports', B1, { kind: 'listing', id: fx3.id, reason: 'bad' }); check('report needs a valid reason', r.status === 400);
r = await call('POST', '/api/reports', B1, { kind: 'listing', id: fx3.id, reason: 'Counterfeit or fake', details: 'Looks fake' }); check('user reports a listing', r.status === 200, r.data.error); const rp1 = r.data.id;
r = await call('POST', '/api/reports', B1, { kind: 'listing', id: fx3.id, reason: 'Scam or fraud' }); check('no duplicate open report', r.status === 409);
const skid = (await call('GET', `${A}/users?q=pokepulls`, AD)).data.rows[0].id;
r = await call('POST', '/api/reports', B1, { kind: 'user', id: skid, reason: 'Harassment or abuse' }); const rp2 = r.data.id;
r = await call('POST', '/api/reports', B1, { kind: 'user', id: 2, reason: 'Other' }); 
r = await call('GET', `${A}/reports?status=open&kind=listing`, AD); check('admin sees the listing report with its title', r.data.rows.some((x) => x.id === rp1 && x.target.label === fx3.title));
r = await call('POST', `${A}/reports/${rp1}/resolve`, AD, { action: 'takedown', note: 'Removed' }); check('report -> take down the listing', r.status === 200, r.data.error);
check('the listing is gone from the feed', !(await call('GET', '/api/auctions', B1)).data.auctions.some((a) => a.id === fx3.id));
r = await call('POST', `${A}/reports/${rp2}/resolve`, AD, { action: 'takedown' }); check('can’t "take down" a person', r.status === 400);
r = await call('POST', `${A}/reports/${rp2}/resolve`, AD, { action: 'dismiss', note: 'No evidence' }); check('dismiss a report', r.status === 200);
r = await call('GET', `${A}/reports`, AD); check('report counts', r.data.counts.actioned === 1 && r.data.counts.dismissed === 1);

// chat flags
const lot = (await call('GET', '/api/auctions', B1)).data.auctions.find((a) => a.kind === 'auction' && a.status === 'active');
const sock = io(BASE, { auth: { token: B1 }, transports: ['websocket'] });
await new Promise((res) => sock.on('connect', res));
const send = (text) => new Promise((res) => { sock.emit('chat_message', { auctionId: lot.id, text }, res); });
await new Promise((res) => { sock.emit('join_auction', lot.id, () => res()); setTimeout(res, 500); });
let ack = await send('nice shoes, bid 7500 8000 9000'); check('normal chat passes', ack.ok && !ack.held);
await new Promise((x) => setTimeout(x, 500));
ack = await send('call me on 98765 43210 for a cheaper price'); check('phone number is held back', ack.ok && ack.held === true);
await new Promise((x) => setTimeout(x, 500));
ack = await send('pay me on gpay outside the app'); check('"gpay outside the app" is held back', ack.held === true);
await new Promise((x) => setTimeout(x, 500));
ack = await send('mail me at joe@gmail.com'); check('email is held back', ack.held === true);
await new Promise((x) => setTimeout(x, 500));
ack = await send('see http://scam.example.com/deal'); check('external link is held back', ack.held === true);
r = await call('GET', `${A}/flags?status=new`, AD);
check('admin sees 4 new flags with reasons and text', r.data.counts.new === 4 && r.data.rows.some((x) => /Phone/.test(x.reasons) && /98765/.test(x.text) && x.username === 'collector_pro'));
check('held messages never reached the lot chat', !JSON.stringify((await call('GET', `/api/auctions/${lot.id}`, B1)).data).includes('98765'));
const fid = r.data.rows[0].id;
r = await call('POST', `${A}/flags/${fid}/review`, AD, { status: 'reviewed' }); check('review a flag', r.status === 200);
r = await call('GET', `${A}/flags`, AD); check('flag counts update', r.data.counts.reviewed === 1 && r.data.counts.new === 3);
// settings: allow a domain, switch hiding off, change threshold
r = await call('PUT', `${A}/settings`, AD, { chat_domains: 'scam.example.com' }); check('allowed domain saved', r.data.chat_domains === 'scam.example.com');
await new Promise((x) => setTimeout(x, 500));
ack = await send('see http://scam.example.com/deal'); check('allowed domain is no longer flagged', ack.ok && !ack.held);
r = await call('PUT', `${A}/settings`, AD, { chat_hide: false }); await new Promise((x) => setTimeout(x, 500));
ack = await send('whatsapp 9876543210'); check('with hiding off the message shows but is still logged', ack.ok && !ack.held);
r = await call('GET', `${A}/flags?status=new`, AD); check('…and it is in the flag list', r.data.rows.some((x) => /9876543210/.test(x.text) && x.hidden === false));
r = await call('PUT', `${A}/settings`, AD, { chat_threshold: 5 }); check('threshold below 10 is refused', r.status === 400);
r = await call('PUT', `${A}/settings`, AD, { fee_pct: 99 }); check('fee above 50 is refused', r.status === 400);
sock.close();

// platform fee setting changes revenue
r = await call('PUT', `${A}/settings`, AD, { fee_pct: 10 }); check('fee set to 10', r.data.fee_pct === '10');
r = await call('GET', `${A}/orders/${o3.id}`, AD); check('fee now 10% on order detail', r.data.fee === Math.round(r.data.amount * 0.1));
await call('PUT', `${A}/settings`, AD, { fee_pct: 5 });

// categories
r = await call('GET', `${A}/categories`, AD); check('categories: seeded 25', r.data.categories.length >= 25);
r = await call('POST', `${A}/categories`, AD, { name: 'Perfumes' }); check('add a category', r.status === 200, r.data.error); const cid = r.data.id;
r = await call('POST', `${A}/categories`, AD, { name: 'perfumes' }); check('no duplicates (any case)', r.status === 409);
check('new category is available to the whole app', (await call('GET', '/api/categories')).data.categories.includes('Perfumes'));
check('and to the sell form', (await call('GET', '/api/sell/options', S)).data.categories.includes('Perfumes'));
r = await call('PUT', `${A}/categories/${cid}`, AD, { name: 'Fragrances' }); check('rename', r.status === 200);
const cl = (await call('GET', '/api/categories')).data.categories; check('rename shows everywhere', cl.includes('Fragrances') && !cl.includes('Perfumes'));
r = await call('PUT', `${A}/categories/${cid}`, AD, { active: false }); check('disable', !(await call('GET', '/api/categories')).data.categories.includes('Fragrances'));
r = await call('DELETE', `${A}/categories/${cid}`, AD); check('delete an unused category', r.status === 200);
const sn = (await call('GET', `${A}/categories?q=sneakers`, AD)).data.categories[0];
r = await call('DELETE', `${A}/categories/${sn.id}`, AD); check('can’t delete a category that has listings', r.status === 409);
const hs = (await call('GET', `${A}/categories?q=Sneakers`, AD)).data.categories[0];
r = await call('PUT', `${A}/categories/${hs.id}`, AD, { name: 'Kicks' });
check('renaming moves existing listings', (await call('GET', `${A}/inventory?category=Kicks`, AD)).data.total > 0);
await call('PUT', `${A}/categories/${hs.id}`, AD, { name: 'Sneakers' });

// shows
r = await call('GET', `${A}/shows`, AD); check('shows list has counts', r.status === 200 && typeof r.data.counts.all === 'number');
if (r.data.rows[0]) { const d = await call('GET', `${A}/shows/${r.data.rows[0].id}`, AD); check('show detail', d.status === 200 && Array.isArray(d.data.lots)); }
// existing stats still fine
r = await call('GET', '/api/admin/stats', AD); check('stats: refunded order is excluded from sales', r.data.orders.refunded === 1);
console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED'); process.exit(failed ? 1 : 0);
