// Checks rate limits, password change, delete post, and the Razorpay webhook.
// Start the server with RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET set, then run this
// with the same RAZORPAY_WEBHOOK_SECRET in its environment. (Uses a throwaway account, so it is repeatable.)
import crypto from 'node:crypto';
const BASE = process.env.BASE_URL || 'http://localhost:4000';
const WH = process.env.RAZORPAY_WEBHOOK_SECRET || '';
let failed = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) failed++; };
async function call(method, url, token, body, headers = {}) {
  const raw = typeof body === 'string';
  const res = await fetch(BASE + url, {
    method,
    headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e, p = 'demo1234') => (await call('POST', '/api/auth/login', null, { email: e, password: p })).data.token;

// ---- accounts ----
const tag = crypto.randomBytes(3).toString('hex');
let r = await call('POST', '/api/auth/register', null, { username: 'user_' + tag, email: `u${tag}@test.com`, password: 'short', role: 'buyer' });
check('rejects 5-character password', r.status === 400, r.data.error);
r = await call('POST', '/api/auth/register', null, { username: 'user_' + tag, email: `u${tag}@test.com`, password: 'longenough1', role: 'buyer' });
check('registers a new user', r.status === 200 && !!r.data.token);
const tok = r.data.token;
r = await call('POST', '/api/me/password', tok, { current: 'wrongwrong', next: 'newpassword1' });
check('password change needs the current password', r.status === 401);
r = await call('POST', '/api/me/password', tok, { current: 'longenough1', next: 'tiny' });
check('rejects a too-short new password', r.status === 400);
r = await call('POST', '/api/me/password', tok, { current: 'longenough1', next: 'newpassword1' });
check('changes password', r.status === 200);
check('old password no longer works', !(await login(`u${tag}@test.com`, 'longenough1')));
check('new password works', !!(await login(`u${tag}@test.com`, 'newpassword1')));

// ---- delete post ----
const t1 = await login('buyer1@demo.com'), t2 = await login('buyer2@demo.com');
r = await call('POST', '/api/posts', t1, { caption: 'delete me' });
const pid = r.data.post.id;
await call('POST', `/api/posts/${pid}/comments`, t2, { text: 'hi' });
await call('POST', `/api/posts/${pid}/like`, t2);
r = await call('DELETE', `/api/posts/${pid}`, t2);
check("can't delete someone else's post", r.status === 403);
r = await call('DELETE', `/api/posts/${pid}`, t1);
check('author deletes own post (with likes + comments)', r.status === 200);
r = await call('GET', '/api/feed', t1);
check('deleted post is gone from the feed', !r.data.posts.some((p) => p.id === pid));
r = await call('DELETE', `/api/posts/${pid}`, t1);
check('deleting twice -> 404', r.status === 404);
r = await call('DELETE', '/api/posts/abc', t1);
check('bad id -> 404 not 500', r.status === 404);

// ---- webhook ----
if (WH) {
  const ts = await login('seller@demo.com');
  const mk = await call('POST', '/api/auctions', ts, { title: 'Webhook lot', emoji: 'W', category: 'Tech', startPrice: 1000, minIncrement: 100, durationSec: 120, buyNowPrice: 5000 });
  const lot = mk.data.auction.id;
  await call('POST', `/api/auctions/${lot}/buy-now`, t1);
  let o = (await call('GET', '/api/orders', t1)).data.orders.find((x) => x.auctionId === lot);
  const intent = await call('POST', `/api/orders/${o.id}/pay-intent`, t1);
  const rid = intent.data.orderId;
  const body = (amount, currency = 'INR', order = rid) => JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_WH' + tag, order_id: order, amount, currency } } } });
  const sign = (b) => crypto.createHmac('sha256', WH).update(b).digest('hex');
  const post = (b, sig) => call('POST', '/api/webhooks/razorpay', null, b, { 'Content-Type': 'application/json', 'X-Razorpay-Signature': sig });
  r = await post(body(500000), 'deadbeef');
  check('webhook rejects a bad signature', r.status === 400);
  r = await post(body(500000), sign(body(500000)).replace(/.$/, 'x'));
  check('webhook rejects a tampered signature', r.status === 400);
  o = (await call('GET', '/api/orders', t1)).data.orders.find((x) => x.auctionId === lot);
  check('order still unpaid after bad webhooks', o.status === 'pending_payment');
  r = await post(body(100), sign(body(100)));
  check('webhook ignores a wrong amount', r.status === 200);
  o = (await call('GET', '/api/orders', t1)).data.orders.find((x) => x.auctionId === lot);
  check('order unpaid after wrong-amount event', o.status === 'pending_payment');
  r = await post(body(500000), sign(body(500000)));
  check('valid webhook accepted', r.status === 200);
  o = (await call('GET', '/api/orders', t1)).data.orders.find((x) => x.auctionId === lot);
  check('order marked paid by the webhook alone (no browser callback)', o.status === 'paid');
  r = await post(body(500000), sign(body(500000)));
  check('replayed webhook is harmless', r.status === 200);
  r = await post(body(500000, 'INR', 'order_UNKNOWN'), sign(body(500000, 'INR', 'order_UNKNOWN')));
  check('webhook for an unknown order -> 200 (no retry storm)', r.status === 200);
} else console.log('SKIP webhook checks (RAZORPAY_WEBHOOK_SECRET not set)');

// ---- rate limit (last, so it cannot disturb the checks above) ----
let blocked = 0;
for (let i = 0; i < 14; i++) {
  const x = await call('POST', '/api/auth/login', null, { email: `nobody${tag}@test.com`, password: 'wrongwrong' });
  if (x.status === 429) blocked++;
}
check('repeated wrong logins get blocked (429)', blocked >= 3, `${blocked} of 14 blocked`);
const ok = await login('buyer2@demo.com');
check('other accounts are not affected by that block', !!ok);

console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
