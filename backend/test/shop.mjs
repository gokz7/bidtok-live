// Shop features end to end: forgot password (against a fake Brevo), favourites + cart + checkout, reviews,
// order tracking, inbox. Start a FRESH server with:
//   BREVO_API_KEY=k MAIL_FROM=noreply@example.com BREVO_URL=http://127.0.0.1:4310 PGLITE_DIR=memory:// node src/index.js
import http from 'node:http';
import crypto from 'node:crypto';
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e, p = 'demo1234') => (await call('POST', '/api/auth/login', null, { email: e, password: p })).data.token;

// fake Brevo: records every email the server tries to send
const mails = [];
const fake = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => { mails.push({ key: req.headers['api-key'], ...JSON.parse(b) }); res.writeHead(201, { 'content-type': 'application/json' }); res.end('{"messageId":"x"}'); });
}).listen(4310);

const seller = await login('seller@demo.com');          // owns lot 1
const seller2 = await login('pokepulls@demo.com');      // owns lot 2
const buyer = await login('buyer1@demo.com');
const buyer2 = await login('buyer2@demo.com');
let r;

// ---------- forgot password ----------
r = await call('POST', '/api/auth/login', null, { email: 'COLLECTOR_PRO', password: 'demo1234' });
check('login works with a username, any letter case', r.status === 200 && !!r.data.token);
r = await call('POST', '/api/auth/login', null, { email: 'collector_pro', password: 'wrong-pass' });
check('wrong password with a username is refused', r.status === 401);
check('config says password reset is on', (await call('GET', '/api/config')).data.passwordReset === true);
const tag = crypto.randomBytes(3).toString('hex');
const email = `reset${tag}@test.com`;
r = await call('POST', '/api/auth/register', null, { username: 'reset_' + tag, email, password: 'oldpassword1' });
check('throwaway account registered', r.status === 200);
r = await call('POST', '/api/auth/forgot', null, { email: 'nope' });
check('forgot rejects a malformed email', r.status === 400);
r = await call('POST', '/api/auth/forgot', null, { email: `ghost${tag}@test.com` });
check('unknown email gets the same ok answer', r.status === 200 && r.data.ok === true);
check('...and no email is sent for it', mails.length === 0);
r = await call('POST', '/api/auth/forgot', null, { email });
check('known email gets ok', r.status === 200 && r.data.ok === true);
await new Promise((x) => setTimeout(x, 200));
const mail = mails.at(-1);
const code = mail?.textContent?.match(/\b(\d{6})\b/)?.[1];
check('one email sent with the API key and a 6-digit code', mails.length === 1 && mail.key === 'k' && !!code && mail.to[0].email === email);
r = await call('POST', '/api/auth/reset', null, { email, code: code === '000000' ? '111111' : '000000', password: 'brandnewpass1' });
check('wrong code is rejected', r.status === 400);
r = await call('POST', '/api/auth/reset', null, { email, code, password: 'short' });
check('weak new password is rejected', r.status === 400);
r = await call('POST', '/api/auth/reset', null, { email, code, password: 'brandnewpass1' });
check('right code resets the password and signs in', r.status === 200 && !!r.data.token);
check('new password works', !!(await login(email, 'brandnewpass1')));
check('old password no longer works', !(await login(email, 'oldpassword1')));
r = await call('POST', '/api/auth/reset', null, { email, code, password: 'anotherpass12' });
check('a code works only once', r.status === 400);
await call('POST', '/api/auth/forgot', null, { email });
let bad = 0;
for (let i = 0; i < 5; i++) { r = await call('POST', '/api/auth/reset', null, { email, code: '123456' === mails.at(-1).textContent.match(/\b(\d{6})\b/)[1] ? '654321' : '123456', password: 'anotherpass12' }); if (r.status === 400) bad++; }
const code2 = mails.at(-1).textContent.match(/\b(\d{6})\b/)[1];
r = await call('POST', '/api/auth/reset', null, { email, code: code2, password: 'anotherpass12' });
check('5 wrong guesses lock that code out', bad === 5 && r.status === 400);

// ---------- favourites and cart ----------
r = await call('POST', '/api/saves/wish/1', buyer);
check('favourite a lot', r.status === 200 && r.data.on === true);
r = await call('GET', '/api/saves', buyer);
check('favourite shows in the list', r.data.wish.includes(1));
r = await call('GET', '/api/saves/wish', buyer);
check('favourites list returns full lots', r.data.auctions?.[0]?.id === 1 && !!r.data.auctions[0].title);
r = await call('POST', '/api/saves/wish/1', buyer);
check('toggling again removes it', r.data.on === false);
r = await call('POST', '/api/saves/bogus/1', buyer);
check('unknown list kind is 404', r.status === 404);
r = await call('POST', '/api/saves/cart/1', seller);
check("seller can't put their own lot in the cart", r.status === 403);
r = await call('POST', '/api/saves/cart/1', buyer);
check('add lot 1 to cart', r.status === 200 && r.data.on === true);
r = await call('POST', '/api/saves/cart/2', buyer);
check('add lot 2 to cart', r.data.on === true);
r = await call('POST', '/api/saves/cart/999', buyer);
check('missing lot is 404', r.status === 404);
// someone else buys lot 2 first, so it must fail alone in checkout
r = await call('POST', '/api/auctions/2/buy-now', buyer2);
check('another buyer buys lot 2 first', r.status === 200);
r = await call('POST', '/api/cart/checkout', buyer);
check('checkout buys lot 1 and reports lot 2 failed', r.status === 200 && r.data.bought.join() === '1' && r.data.failed.length === 1 && r.data.failed[0].auctionId === 2, JSON.stringify(r.data));
r = await call('GET', '/api/saves', buyer);
check('saved cart is emptied; the bought lot waits for payment in the cart', r.data.cart.join() === '1', JSON.stringify(r.data.cart));
r = await call('POST', '/api/cart/checkout', buyer);
check('empty checkout is harmless', r.status === 200 && r.data.bought.length === 0);

// ---------- orders, reviews, tracking ----------
r = await call('GET', '/api/orders', buyer);
const o1 = r.data.orders.find((o) => o.auctionId === 1);
check('order for lot 1 exists, pending payment', !!o1 && o1.status === 'pending_payment' && o1.rating == null);
r = await call('POST', `/api/orders/${o1.id}/review`, buyer, { rating: 5, text: 'x' });
check('cannot review before paying', r.status === 409);
r = await call('POST', `/api/orders/${o1.id}/ship`, seller);
check("seller can't ship an unpaid order", r.status === 409);
r = await call('POST', `/api/orders/${o1.id}/pay-simulated`, buyer);
check('pay the order', r.status === 200);
r = await call('POST', `/api/orders/${o1.id}/review`, buyer2, { rating: 5, text: 'x' });
check("someone else can't review my order", r.status === 404);
r = await call('POST', `/api/orders/${o1.id}/review`, buyer, { rating: 9, text: 'x' });
check('rating must be 1 to 5', r.status === 400);
r = await call('POST', `/api/orders/${o1.id}/ship`, buyer);
check('only the seller of an order can ship it', r.status === 403 || r.status === 404);
r = await call('POST', `/api/orders/${o1.id}/ship`, seller2);
check("another seller can't ship it", r.status === 404);
r = await call('GET', '/api/seller/orders', seller);
check('seller sees the order with buyer name', r.data.orders.some((o) => o.id === o1.id && o.buyerName === 'collector_pro'));
r = await call('POST', `/api/orders/${o1.id}/deliver`, seller);
check('cannot deliver before shipping', r.status === 409);
r = await call('POST', `/api/orders/${o1.id}/review`, buyer, { rating: 1, text: 'not here yet' });
check('cannot review a paid order that has not shipped', r.status === 409 && /delivered/.test(r.data.error || ''), JSON.stringify(r.data));
r = await call('POST', `/api/orders/${o1.id}/ship`, seller);
check('seller ships', r.status === 200 && r.data.status === 'shipped');
r = await call('POST', `/api/orders/${o1.id}/ship`, seller);
check('shipping twice is refused', r.status === 409);
r = await call('POST', `/api/orders/${o1.id}/review`, buyer, { rating: 1, text: 'still on the way' });
check('cannot review a shipped order that has not arrived', r.status === 409);
r = await call('POST', `/api/orders/${o1.id}/deliver`, seller);
check('seller delivers', r.status === 200 && r.data.status === 'delivered');
r = await call('GET', '/api/orders', buyer);
const o1b = r.data.orders.find((o) => o.id === o1.id);
check('buyer sees tracking timestamps', o1b.status === 'delivered' && !!o1b.paidAt && !!o1b.shippedAt && !!o1b.deliveredAt);
r = await call('POST', `/api/orders/${o1.id}/review`, buyer, { rating: 4, text: 'Solid pair, fast shipping.' });
check('buyer leaves a review', r.status === 200);
r = await call('POST', `/api/orders/${o1.id}/review`, buyer, { rating: 5, text: 'again' });
check('one review per order', r.status === 409);
r = await call('GET', '/api/users/1/reviews', buyer2);
const rv = r.data.reviews?.find((x) => x.text === 'Solid pair, fast shipping.');
check('seller reviews + average appear', r.data.count === 3 && rv && r.data.average > 0, `count=${r.data.count} avg=${r.data.average}`);
r = await call('POST', `/api/reviews/${rv.id}/helpful`, buyer2);
check('another user marks it helpful', r.data.on === true && r.data.helpful === 1);
r = await call('POST', `/api/reviews/${rv.id}/helpful`, buyer);
check("can't vote on your own review", r.status === 403);

// ---------- inbox ----------
r = await call('GET', '/api/notifications', buyer);
const types = r.data.items.map((i) => i.type);
check('buyer inbox: bought, shipped, delivered', ['won', 'shipped', 'delivered'].every((t) => types.includes(t)), types.join());
check('unread count matches', r.data.unread === r.data.items.filter((i) => !i.read).length && r.data.unread > 0);
r = await call('GET', '/api/notifications', seller);
const st = r.data.items.map((i) => i.type);
check('seller inbox: sold, paid, review', ['sold', 'paid', 'review'].every((t) => st.includes(t)), st.join());
check('paid notification is not duplicated', st.filter((t) => t === 'paid').length === 1);
await call('POST', '/api/notifications/read', buyer);
r = await call('GET', '/api/notifications/unread', buyer);
check('mark all read clears the badge', r.data.unread === 0);
// outbid
await call('POST', '/api/auctions/3/bid', buyer, { amount: 10000 });
await call('POST', '/api/auctions/3/bid', buyer2, { amount: 10500 });
r = await call('GET', '/api/notifications', buyer);
check('outbid notification', r.data.items.some((i) => i.type === 'outbid' && i.auctionId === 3));

fake.close();
console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
