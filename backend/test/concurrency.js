// Proves the auction engine is correct under simultaneous bids.
// Usage: start the server, then `npm run test:concurrency` (optionally BASE_URL=https://your-app).
const BASE = process.env.BASE_URL || 'http://localhost:4000';
const N = 20;

async function call(method, url, token, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (email) => (await call('POST', '/api/auth/login', null, { email, password: 'demo1234' })).data.token;

const t1 = await login('buyer1@demo.com');
const t2 = await login('buyer2@demo.com');
if (!t1 || !t2) { console.error('Login failed. Did you start the server and seed the data?'); process.exit(1); }

// Fresh short auction so the test never depends on leftover state.
const ts = await login('seller@demo.com');
const created = await call('POST', '/api/auctions', ts, {
  title: 'Concurrency test lot', emoji: '\u{1F9EA}', category: 'Tech', startPrice: 100, minIncrement: 5, durationSec: 120,
});
const id = created.data.auction.id;
const base = created.data.auction.currentBid;
const amount = base + 5;

console.log(`Auction #${id}: current bid ₹${base}. Firing ${N} simultaneous bids of ₹${amount} from 2 users...`);
const results = await Promise.all(
  Array.from({ length: N }, (_, i) => call('POST', `/api/auctions/${id}/bid`, i % 2 ? t2 : t1, { amount }))
);
const ok = results.filter((r) => r.status === 200).length;
const rejected = results.filter((r) => r.status === 409).length;

const after = (await call('GET', `/api/auctions/${id}`, t1)).data;
const maxBid = Math.max(...after.bids.map((b) => b.amount));

console.log(`Accepted: ${ok}   Rejected: ${rejected}   Other: ${N - ok - rejected}`);
console.log(`Final current_bid: ₹${after.auction.currentBid}   Highest bid in bids table: ₹${maxBid}   Bids recorded: ${after.bids.length}`);

const pass = ok === 1 && after.bids.length === 1 && after.auction.currentBid === maxBid && maxBid === amount;
console.log(pass ? '\nPASS: exactly one bid won, and the database agrees.' : '\nFAIL: the auction engine is not consistent.');
process.exit(pass ? 0 : 1);
