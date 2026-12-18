// Find another account by name and message them. Fresh server.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => { const r = await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' }); return { t: r.data.token, id: r.data.user.id }; };
const A = await login('seller@demo.com'), B = await login('buyer2@demo.com');
let r;
r = await call('GET', '/api/users/search?q=sneaker', A.t); check('search finds sneakerhead_99', r.status === 200 && r.data.users.some((u) => u.username === 'sneakerhead_99' && u.id === B.id), JSON.stringify(r.data));
r = await call('GET', '/api/users/search?q=@SNEAKER', A.t); check('search ignores @ and case', r.data.users.some((u) => u.id === B.id));
r = await call('GET', '/api/users/search?q=kicksvault', A.t); check('you never find yourself', !r.data.users.some((u) => u.id === A.id));
r = await call('GET', '/api/users/search?q=', A.t); check('empty search returns nothing', r.status === 200 && r.data.users.length === 0);
r = await call('GET', '/api/users/search?q=sneaker'); check('search needs login', r.status === 401);
r = await call('POST', `/api/dm/${B.id}`, A.t, { text: 'Hi, is the sneaker still available?' }); check('send a message to another account', r.status === 200, JSON.stringify(r.data).slice(0, 100));
r = await call('GET', '/api/dm', B.t); check('they see the conversation with 1 unread', r.data.conversations.some((c) => c.peerId === A.id && c.unread === 1));
r = await call('GET', `/api/dm/${A.id}`, B.t); check('and can read the message', JSON.stringify(r.data).includes('still available'));
r = await call('POST', `/api/dm/${A.id}`, B.t, { text: 'Yes, it is!' }); check('they can reply', r.status === 200);
r = await call('GET', '/api/dm', A.t); check('the first person sees the reply', r.data.conversations.some((c) => c.peerId === B.id && c.unread === 1));
// ---------- username availability for the 2-step sign-up ----------
r = await call('GET', '/api/auth/username?name=KicksVaultLA'); check('a taken username is reported (any case)', r.status === 200 && r.data.available === false && r.data.valid === true);
r = await call('GET', '/api/auth/username?name=fresh_name_42'); check('a free username is available', r.data.available === true);
r = await call('GET', '/api/auth/username?name=a!'); check('a badly formed name is not valid', r.data.valid === false && r.data.available === false);

console.log(failed ? `\n${failed} FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
