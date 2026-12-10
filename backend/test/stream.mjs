// Live-video plumbing: token permissions, host-only stream flag, cleanup. (Media itself needs a real LiveKit server.)
// Start the server with LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET set (any values), then run this
// with the same LIVEKIT_API_SECRET in its environment.
import crypto from 'node:crypto';
import { io } from 'socket.io-client';
const BASE = process.env.BASE_URL || 'http://localhost:4000';
const SECRET = process.env.LIVEKIT_API_SECRET || 'testsecret_testsecret_testsecret_12';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const jwtPart = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());
const sock = (token) => new Promise((res, rej) => { const s = io(BASE, { auth: { token }, transports: ['websocket'] }); s.on('connect', () => res(s)); s.on('connect_error', rej); });
const emit = (s, ev, p) => new Promise((res) => s.emit(ev, p, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const cfg = (await call('GET', '/api/config')).data;
check('config says live video is on', cfg.liveVideo === true);

const seller = await login('seller@demo.com');      // kicksvaultla owns lot 1
const buyer = await login('buyer1@demo.com');
const rival = await login('pokepulls@demo.com');    // another seller, not the owner of lot 1
let r = await call('POST', '/api/auctions/1/stream-token');
check('token needs a login', r.status === 401);
r = await call('POST', '/api/auctions/1/stream-token', seller);
check('host gets a token', r.status === 200 && !!r.data.token && r.data.host === true, r.data.error);
const hg = jwtPart(r.data.token);
check('host token can publish', hg.video?.canPublish === true && hg.video?.room === 'auction-1');
const [h, p, sig] = r.data.token.split('.');
const good = crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url');
check('token is signed with the LiveKit secret', sig === good);
r = await call('POST', '/api/auctions/1/stream-token', buyer);
check('viewer gets a watch-only token', r.status === 200 && r.data.host === false && jwtPart(r.data.token).video?.canPublish === false);
r = await call('POST', '/api/auctions/1/stream-token', rival);
check('another seller cannot publish to this lot', r.status === 200 && r.data.host === false && jwtPart(r.data.token).video?.canPublish === false);
r = await call('POST', '/api/auctions/9999/stream-token', seller);
check('unknown auction is 404', r.status === 404);

// stream flag: only the owner is believed
const sSock = await sock(seller), bSock = await sock(buyer);
const events = [];
bSock.on('stream_state', (e) => events.push(e));
bSock.emit('join_auction', 1);
await wait(200);
let ack = await emit(bSock, 'stream_state', { auctionId: 1, on: true });
check('a viewer cannot announce a stream', ack?.ok === false);
const rSock = await sock(rival);
ack = await emit(rSock, 'stream_state', { auctionId: 1, on: true });
check('a different seller cannot announce a stream', ack?.ok === false);
ack = await emit(sSock, 'stream_state', { auctionId: 1, on: true });
await wait(300);
check('owner can announce a stream', ack?.ok === true);
check('viewers in the room are told', events.some((e) => e.auctionId === 1 && e.on === true));
let a = (await call('GET', '/api/auctions/1', buyer)).data.auction;
check('auction JSON shows streaming=true', a.streaming === true);
sSock.disconnect();
await wait(400);
a = (await call('GET', '/api/auctions/1', buyer)).data.auction;
check('flag clears when the host disconnects', a.streaming === false);
check('viewers are told it stopped', events.some((e) => e.on === false));
bSock.disconnect(); rSock.disconnect();
console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
