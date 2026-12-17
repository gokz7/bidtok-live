// Checkout: the order needs a delivery address before it can be paid; the seller sees where to ship. Fresh server.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const tag = Date.now().toString(36);
let r = await call('POST', '/api/auth/register', null, { username: 'chk_' + tag, email: `chk_${tag}@example.com`, password: 'password123', role: 'buyer' });
const N = r.data.token; check('new buyer registers', !!N, r.data.error);
const S = await login('seller@demo.com'), B2 = await login('buyer2@demo.com');
const fixed = (await call('GET', '/api/auctions', N)).data.auctions.find((a) => a.kind === 'fixed' && a.status === 'active' && a.sellerName === 'kicksvaultla');
r = await call('POST', `/api/auctions/${fixed.id}/buy-now`, N, { qty: 1 }); check('order is placed unpaid', r.status === 200, r.data.error);
let orders = (await call('GET', '/api/orders', N)).data.orders; const o = orders[0];
check('order starts unpaid with no address', o.status === 'pending_payment' && o.shipTo === null);
r = await call('POST', `/api/orders/${o.id}/pay-simulated`, N, {}); check('paying without an address is refused', r.status === 400 && /address/i.test(r.data.error), r.data.error);
orders = (await call('GET', '/api/orders', N)).data.orders; check('order is still unpaid', orders[0].status === 'pending_payment');

const addr = { name: 'Chk Buyer', phone: '9812345678', line1: '4 Lake View Road, T Nagar', line2: '', city: 'Chennai', state: 'Tamil Nadu', pincode: '600017' };
r = await call('POST', '/api/addresses', N, addr); check('buyer adds an address', r.status === 200, r.data.error); const aid = r.data.address.id;
const other = (await call('GET', '/api/addresses', B2)).data.addresses[0];
r = await call('POST', `/api/orders/${o.id}/pay-simulated`, N, { addressId: other.id }); check('someone else’s address is refused', r.status === 400);
r = await call('POST', `/api/orders/${o.id}/pay-simulated`, N, { addressId: 999999 }); check('unknown address is refused', r.status === 400);
r = await call('POST', `/api/orders/${o.id}/pay-simulated`, N, { addressId: aid }); check('pays with the chosen address', r.status === 200, r.data.error);
orders = (await call('GET', '/api/orders', N)).data.orders;
check('order keeps a copy of the address', orders[0].status === 'paid_simulated' && orders[0].shipTo?.pincode === '600017' && orders[0].shipTo?.line1.includes('Lake View'));
r = await call('GET', '/api/seller/orders', S); const so = r.data.orders.find((x) => x.id === o.id);
check('seller sees where to ship', so?.shipTo?.city === 'Chennai' && so.shipTo.name === 'Chk Buyer');
// a demo buyer with a default address pays without choosing one
const b2 = (await call('GET', '/api/auctions', B2)).data.auctions.find((a) => a.kind === 'fixed' && a.status === 'active' && a.stock > 1);
await call('POST', `/api/auctions/${b2.id}/buy-now`, B2, { qty: 1 });
const o2 = (await call('GET', '/api/orders', B2)).data.orders.find((x) => x.status === 'pending_payment');
r = await call('POST', `/api/orders/${o2.id}/pay-simulated`, B2, {}); check('default address is used when none is chosen', r.status === 200, r.data.error);
console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED'); process.exit(failed ? 1 : 0);
