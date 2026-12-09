// End-to-end API checks for uploads, feed, and payments. Server must be running.
// For the Razorpay checks, start the server with RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET (and optionally RAZORPAY_API).
import crypto from 'node:crypto';
const BASE = process.env.BASE_URL || 'http://localhost:4000';
const SECRET = process.env.RAZORPAY_KEY_SECRET || '';
let failed = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) failed++; };

async function call(method, url, token, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const res = await fetch(BASE + url, {
    method,
    headers: { ...(isBuf ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : isBuf ? body : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const [ts, t1, t2] = [await login('seller@demo.com'), await login('buyer1@demo.com'), await login('buyer2@demo.com')];

// ---- uploads ----
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200, 2)]);
let r = await call('POST', '/api/upload', ts, png, { 'Content-Type': 'image/png' });
check('upload PNG', r.status === 200 && /^\/uploads\/[a-f0-9]{32}\.png$/.test(r.data.url), r.data.url);
const imageUrl = r.data.url;
const served = await fetch(BASE + imageUrl);
check('uploaded file is served', served.status === 200 && served.headers.get('content-type')?.startsWith('image/png'));
r = await call('POST', '/api/upload', ts, mp4, { 'Content-Type': 'video/mp4' });
check('upload MP4', r.status === 200 && r.data.type === 'video');
const videoUrl = r.data.url;
r = await call('POST', '/api/upload', ts, Buffer.from('<script>alert(1)</script>-----------'), { 'Content-Type': 'image/png' });
check('rejects HTML disguised as PNG', r.status === 400, r.data.error);
r = await call('POST', '/api/upload', ts, Buffer.from('<html>hello world</html>'), { 'Content-Type': 'text/html' });
check('rejects text/html upload', r.status === 415 || r.status === 400, String(r.status));
r = await call('POST', '/api/upload', ts, Buffer.concat([png, Buffer.alloc(9 * 1024 * 1024)]), { 'Content-Type': 'image/png' });
check('rejects 9 MB image', r.status === 413, r.data.error);
r = await call('POST', '/api/upload', null, png, { 'Content-Type': 'image/png' });
check('upload needs login', r.status === 401);

// ---- auction with media ----
const mk = (extra) => call('POST', '/api/auctions', ts, { title: 'Media lot', emoji: 'X', category: 'Tech', startPrice: 1000, minIncrement: 100, durationSec: 120, buyNowPrice: 5000, ...extra });
r = await mk({ imageUrl, videoUrl });
check('auction with photo + video', r.status === 200 && r.data.auction.imageUrl === imageUrl && r.data.auction.videoUrl === videoUrl);
const lot = r.data.auction.id;
r = await mk({ imageUrl: 'https://evil.example/x.png' });
check('rejects foreign image URL', r.status === 400, r.data.error);
r = await mk({ imageUrl: '/uploads/../../etc/passwd' });
check('rejects path trick in URL', r.status === 400);

// ---- feed ----
r = await call('GET', '/api/feed', t1);
check('feed has seeded posts', r.status === 200 && r.data.posts.length >= 4, `${r.data.posts?.length} posts`);
const seeded = r.data.posts[0];
check('post links to its lot', !!seeded.auction?.title);
r = await call('POST', '/api/posts', t2, { caption: 'Look at this!', mediaUrl: imageUrl, mediaType: 'image' });
check('create post with photo', r.status === 200 && r.data.post.mediaUrl === imageUrl);
const postId = r.data.post.id;
r = await call('POST', '/api/posts', t2, { caption: '' });
check('rejects empty post', r.status === 400);
r = await call('POST', '/api/posts', t2, { caption: 'x', auctionId: lot });
check("can't link someone else's lot", r.status === 403);
r = await call('POST', '/api/posts', ts, { caption: 'My lot is live', auctionId: lot });
check('seller can link own lot', r.status === 200 && r.data.post.auction.id === lot);
r = await call('POST', `/api/posts/${postId}/like`, t1);
check('like', r.data.liked === true && r.data.count === 1);
r = await call('POST', `/api/posts/${postId}/like`, t1);
check('unlike', r.data.liked === false && r.data.count === 0);
r = await call('POST', `/api/posts/${postId}/comments`, t1, { text: 'Nice!' });
check('comment', r.status === 200 && r.data.comment.text === 'Nice!');
r = await call('GET', `/api/posts/${postId}/comments`, t2);
check('read comments', r.data.comments.length === 1);
const me2 = (await call('GET', '/api/me', t2)).data;
r = await call('POST', `/api/users/${me2.id}/follow`, t2);
check("can't follow yourself", r.status === 400);
r = await call('POST', `/api/users/${me2.id}/follow`, t1);
check('follow', r.data.following === true);
r = await call('GET', '/api/feed?tab=following', t1);
check('following tab shows followed user', r.data.posts.some((p) => p.id === postId));
r = await call('GET', '/api/feed?tab=following', t2);
check('following tab is not everything', r.data.posts.every((p) => p.isMine));
r = await call('POST', `/api/users/${me2.id}/follow`, t1);
check('unfollow', r.data.following === false);

// ---- payments ----
r = await call('POST', `/api/auctions/${lot}/buy-now`, t1);
check('buy now', r.status === 200);
r = await call('GET', '/api/orders', t1);
const order = r.data.orders.find((o) => o.auctionId === lot);
check('order starts pending_payment', order?.status === 'pending_payment' && order.imageUrl === imageUrl, `mode=${r.data.payments}`);
const mode = r.data.payments;
r = await call('POST', `/api/orders/${order.id}/pay-intent`, t2);
check("other user can't pay my order", r.status === 404);

if (mode === 'razorpay') {
  r = await call('POST', `/api/orders/${order.id}/pay-intent`, t1);
  check('pay-intent returns Razorpay order (amount in paise)', r.status === 200 && r.data.amount === 500000 && r.data.currency === 'INR' && !!r.data.orderId, JSON.stringify(r.data));
  const rid = r.data.orderId;
  const pid = 'pay_TEST123';
  r = await call('POST', `/api/orders/${order.id}/verify`, t1, { razorpay_order_id: rid, razorpay_payment_id: pid, razorpay_signature: 'deadbeef' });
  check('rejects bad signature', r.status === 400, r.data.error);
  r = await call('POST', `/api/orders/${order.id}/verify`, t1, { razorpay_order_id: 'order_OTHER', razorpay_payment_id: pid, razorpay_signature: crypto.createHmac('sha256', SECRET).update(`order_OTHER|${pid}`).digest('hex') });
  check('rejects signature for a different order', r.status === 400, r.data.error);
  const sig = crypto.createHmac('sha256', SECRET).update(`${rid}|${pid}`).digest('hex');
  r = await call('POST', `/api/orders/${order.id}/verify`, t1, { razorpay_order_id: rid, razorpay_payment_id: pid, razorpay_signature: sig });
  check('accepts correct signature', r.status === 200 && r.data.status === 'paid');
  r = await call('GET', '/api/orders', t1);
  check('order is now paid', r.data.orders.find((o) => o.id === order.id).status === 'paid');
  r = await call('POST', `/api/orders/${order.id}/pay-intent`, t1);
  check("can't pay twice", r.status === 409);
  r = await call('POST', `/api/orders/${order.id}/pay-simulated`, t1);
  check('simulated pay disabled when Razorpay is on', r.status === 409);
} else {
  r = await call('POST', `/api/orders/${order.id}/pay-intent`, t1);
  check('pay-intent refused without keys', r.status === 409);
  r = await call('POST', `/api/orders/${order.id}/pay-simulated`, t1);
  check('simulated payment works', r.status === 200 && r.data.status === 'paid_simulated');
  r = await call('POST', `/api/orders/${order.id}/pay-simulated`, t1);
  check("can't pay twice", r.status === 409);
}

console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
