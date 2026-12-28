// Photo -> category / condition / title / description suggestions (mock Gemini vision). FRESH server, mock Gemini on :4010.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body, raw) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const T = await login('buyer2@demo.com');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64');
const sug = (image, hint, t = T) => call('POST', '/api/sell/suggest', t, { image, hint });
let r;

r = await sug(PNG, '', null); check('needs a login', r.status === 401, r.status);
r = await sug(PNG, '');
check('PNG photo gives all four suggestions', r.status === 200 && r.data.ok && r.data.category === 'Sneakers' && r.data.condition === 'Like New' && r.data.title && r.data.description, JSON.stringify(r.data));
check('the photo suggestion includes the colours', r.data.color === 'White/Blue', JSON.stringify(r.data.color));
check('markdown stars are cleaned from the title', r.data.title === 'White running sneakers', r.data.title);
r = await sug(JPG, ''); check('JPEG photo works too', r.data.ok === true);
r = await sug('data:image/png;base64,' + Buffer.from('hello world, I am not an image').toString('base64'), ''); check('text pretending to be an image is refused', r.status === 400, r.status);
r = await sug('not a data url', ''); check('a non-data-URL is refused', r.status === 400);
r = await sug('data:text/html;base64,PGgxPg==', ''); check('a non-image type is refused', r.status === 400);
r = await sug('data:image/png;base64,' + 'A'.repeat(650_000), ''); check('an oversized photo is refused', r.status === 400, r.status);
r = await call('POST', '/api/sell/suggest', T, null, JSON.stringify({ image: 'data:image/png;base64,' + 'A'.repeat(900_000) })); check('a body over 800 KB is refused', r.status === 413 || r.status === 400, r.status);
r = await call('POST', '/api/auth/login', null, null, JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(60_000) })); check('other routes keep the small 50 KB limit', r.status === 413, r.status);

r = await sug(PNG, 'junk');
check('a category or condition not on our lists is dropped, the rest is kept', r.data.ok && r.data.category === null && r.data.condition === null && !!r.data.title, JSON.stringify(r.data));
r = await sug(PNG, 'unsure badcolor'); check('condition is left empty when the AI is not sure', r.data.ok && r.data.condition === null && r.data.category === 'Sneakers', JSON.stringify(r.data));
check('unknown and repeated colours are dropped, at most two', r.data.color === 'Black/Red', JSON.stringify(r.data.color));
r = await sug(PNG, 'phone'); check('a title or description with a phone number or off-app wording is dropped', r.data.ok && r.data.title === null && r.data.description === null && r.data.category === 'Sneakers', JSON.stringify(r.data));
r = await sug(PNG, 'junk phone'); check('nothing usable gives reason "unclear"', r.data.ok === false && r.data.reason === 'unclear', JSON.stringify(r.data));
r = await sug(PNG, 'person'); check('a photo that is not a product is reported', r.data.ok === false && r.data.reason === 'not_product', JSON.stringify(r.data));
r = await sug(PNG, 'x'.repeat(5000)); check('a long hint is trimmed, not an error', r.status === 200 && r.data.ok);


// ---- avatar script drafting
const T2 = await login('buyer1@demo.com');
const draft = (facts, langs, t = T2) => call('POST', '/api/sell/ai-script', t, { facts, langs });
r = await draft('Nike Air Force 1, white, size 9, like new, Rs 7495', ['en', 'hi']);
check('drafts a pitch in each requested language', r.status === 200 && r.data.ok && r.data.pitch.en && r.data.pitch.hi && Object.keys(r.data.pitch).length === 2, JSON.stringify(r.data));
r = await draft('Nike shoes', ['en', 'xx', 'en']); check('unknown languages are ignored and duplicates merged', r.data.ok && Object.keys(r.data.pitch).join() === 'en', JSON.stringify(r.data));
r = await draft('Nike shoes', ['xx']); check('no valid language is refused', r.status === 400);
r = await draft('x', ['en']); check('too little product info is refused', r.status === 400);
r = await draft('Nike shoes badphone', ['en']); check('a pitch with a phone number is dropped', r.data.ok === false && r.data.reason === 'unclear', JSON.stringify(r.data));
r = await draft('Nike shoes shortone', ['en', 'hi']); check('a pitch that is too short is dropped but the others are kept', r.data.ok && r.data.pitch.en && !r.data.pitch.hi, JSON.stringify(r.data));
r = await draft('Nike shoes mockfail', ['en']); check('AI failure gives a polite "busy"', r.data.ok === false && r.data.reason === 'busy', JSON.stringify(r.data));
r = await draft('Nike shoes', ['en'], null); check('script drafting needs a login', r.status === 401);
let last; for (let i = 0; i < 8; i++) last = await sug(PNG, ''); check('rate limit: too many suggestions in a minute get 429', last.status === 429, last.status);
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
