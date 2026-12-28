// Genie: guided search, typo tolerance, colour facets, seller-rating filter, and the typed-sentence parser (mock Gemini). FRESH server.
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (e) => (await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' })).data.token;
const S = await login('seller@demo.com'), B = await login('shopper@demo.com');
let s_me;
const mk = (b) => call('POST', '/api/auctions', S, { kind: 'fixed', emoji: '\u{1F45F}', condition: 'New', stock: 3, ...b });
let r = await mk({ title: 'Black low top canvas sneaker', subtitle: 'Everyday canvas pair', category: 'Sneakers', price: 1800, color: 'Black', keywords: 'low top canvas rubber sole' });
check('seller lists a black sneaker with a colour', r.status === 200 && r.data.auction.color === 'Black', JSON.stringify(r.data).slice(0, 140));
const blackId = r.data.auction.id;
r = await mk({ title: 'Red high top leather sneaker', subtitle: 'Statement pair', category: 'Sneakers', price: 2600, color: 'Red', keywords: 'high top leather' });
const redId = r.data.auction.id;
const q = (p, t = B) => call('GET', '/api/genie/search?' + new URLSearchParams(p), t);

r = await q({}, null); check('search needs a login', r.status === 401);
r = await q({ category: 'Sneakers', max: 2000, color: 'Black', q: 'low top' });
check('the example request finds the black low top under 2000', r.status === 200 && r.data.results.some((x) => x.id === blackId) && !r.data.results.some((x) => x.id === redId), JSON.stringify(r.data.results.map((x) => x.title)));
check('count matches the results', r.data.count === r.data.results.length);
r = await q({ category: 'Sneakers', max: 2000 }); check('price ceiling is applied', r.data.results.every((x) => x.price <= 2000) && r.data.results.some((x) => x.id === blackId) && !r.data.results.some((x) => x.id === redId));
r = await q({ category: 'Sneakers', min: 2500 }); check('price floor is applied', r.data.results.every((x) => x.price >= 2500) && r.data.results.some((x) => x.id === redId));
r = await q({ min: 5000, max: 100 }); check('reversed min and max are swapped, not an error', r.status === 200);
r = await q({ q: 'low tpo' }); check('a swapped-letter typo still finds it', r.data.results.some((x) => x.id === blackId), JSON.stringify(r.data.results.map((x) => x.title)));
r = await q({ q: 'sneker' }); check('a one-letter typo still finds sneakers', r.data.results.some((x) => x.id === blackId));
r = await q({ q: 'canvas' }); check('words from the description are searched', r.data.results.some((x) => x.id === blackId));
r = await q({ q: 'banana hammock' }); check('nonsense finds nothing', r.data.count === 0);
r = await q({ category: 'Sneakers' });
check('colour chips only offer colours that exist', r.data.facets.colors.includes('Black') && r.data.facets.colors.includes('Red') && !r.data.facets.colors.includes('Purple'), JSON.stringify(r.data.facets));
r = await q({ category: 'Sneakers', color: 'Red' }); check('colour filter works', r.data.results.length >= 1 && r.data.results.every((x) => (x.color || '').includes('Red')));
check('colour facets ignore the colour filter itself', r.data.facets.colors.includes('Black'));
r = await q({ kind: 'auction', category: 'Sneakers' }); check('auction filter drops buy-now items', !r.data.results.some((x) => x.id === blackId) && r.data.results.every((x) => x.kind === 'auction'));
r = await q({ kind: 'fixed', category: 'Sneakers' }); check('buy-now filter keeps them', r.data.results.some((x) => x.id === blackId) && r.data.results.every((x) => x.kind === 'fixed'));
r = await q({ kind: 'live' }); check('live filter returns only live or AI-host items', r.status === 200 && r.data.results.every((x) => x.live));
r = await q({ category: 'Not a category', kind: 'zzz', rating: 'abc', color: 'Hot Pink' }); check('unknown filter values are ignored', r.status === 200 && r.data.filters.category === '' && r.data.filters.kind === 'any' && r.data.filters.rating === 0 && r.data.filters.color === '');
r = await q({ category: 'Sneakers', rating: 4 });
check('rating filter keeps only sellers rated 4+', r.data.results.every((x) => x.rating !== null && x.rating >= 4), JSON.stringify(r.data.results.map((x) => x.rating)));
check('sellers with no rating yet are listed separately, not hidden', r.data.results.length + r.data.unratedCount >= 1 && r.data.unrated.every((x) => x.rating === null));
r = await q({ category: 'Sneakers' }, S); check('a seller does not see their own items', !r.data.results.some((x) => x.id === blackId));


// ---------- Picks for you
const reg = async (n) => (await call('POST', '/api/auth/register', null, { username: n + (Date.now() % 100000), email: `${n}${Date.now()}@t.example`, password: 'demo1234' })).data.token;
const NB = await reg('newbuyer');
r = await call('GET', '/api/genie/picks', null); check('picks need a login', r.status === 401);
r = await call('GET', '/api/genie/picks', NB);
check('a brand-new buyer gets popular or new items, each with a reason', r.status === 200 && r.data.picks.length > 0 && r.data.picks.every((x) => /Popular on ShopOn|Live now|New on ShopOn/.test(x.reason)), JSON.stringify(r.data.picks.map((x) => x.reason)));
r = await call('GET', '/api/genie/picks', S); check('a seller never gets their own items as picks', r.data.picks.length > 0 && r.data.picks.every((x) => ![blackId, redId].includes(x.id)));
await call('POST', `/api/saves/wish/${blackId}`, NB);
r = await call('GET', '/api/genie/picks', NB);
check('saving a sneaker makes sneakers the top pick, with the reason', r.data.picks[0].category === 'Sneakers' && /Because you saved Sneakers/.test(r.data.picks[0].reason) && r.data.picks[0].id !== blackId, JSON.stringify(r.data.picks.slice(0, 2).map((x) => [x.title, x.reason])));
r = await call('GET', '/api/genie/picks', B); check('followed sellers show "who you follow"', r.data.picks.some((x) => /who you follow/.test(x.reason)), JSON.stringify(r.data.picks.map((x) => x.reason)));
check('picks list is capped and not one seller only', r.data.picks.length <= 12 && new Set(r.data.picks.map((x) => x.sellerId)).size > 1);

// ---------- search by photo
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
r = await call('POST', '/api/genie/photo', null, { image: PNG }); check('photo search needs a login', r.status === 401);
r = await call('POST', '/api/genie/photo', B, { image: PNG });
check('photo search returns category, colour and soft words to check', r.data.ok && r.data.filters.category === 'Sneakers' && r.data.filters.color === 'White' && r.data.filters.soft === 1 && r.data.filters.q.length > 3, JSON.stringify(r.data));
r = await call('POST', '/api/genie/photo', B, { image: 'data:image/png;base64,AAAA' }); check('a fake image is refused politely', r.status === 400 || r.data.ok === false, r.status);
r = await q({ category: 'Sneakers', color: 'Purple', q: 'zzz qqq', soft: '1' });
check('soft words rank but do not hide results', r.data.count > 0, String(r.data.count));
r = await q({ category: 'Sneakers', q: 'canvas low top', color: 'Black', soft: '1' }); check('soft words and colour put the best match first', r.data.results[0].id === blackId || r.data.results[0].live, r.data.results[0].title);

// ---------- alerts
r = await call('POST', '/api/genie/alerts', B, { filters: {} }); check('an alert needs at least one option', r.status === 400);
r = await call('POST', '/api/genie/alerts', B, { filters: { category: 'Sneakers', color: 'Green', max: 2000 } });
check('alert saved with a readable name', r.status === 200 && /Green Sneakers/.test(r.data.name), JSON.stringify(r.data));
const al1 = r.data.id;
r = await call('POST', '/api/genie/alerts', B, { filters: { category: 'Sneakers', color: 'Green', max: 2000 } }); check('the same alert is not saved twice', r.data.duplicate === true && r.data.id === al1);
r = await call('POST', '/api/genie/alerts', B, { filters: { category: 'Sneakers', color: 'Green', kind: 'live' } }); const al2 = r.data.id;
r = await call('GET', '/api/genie/alerts', B); check('alerts are listed', r.data.alerts.length >= 2 && r.data.alerts.some((x) => x.id === al1));
r = await call('DELETE', `/api/genie/alerts/${al1}`, NB); check('nobody else can delete my alert', r.status === 404);
const countAlerts = async () => (await call('GET', '/api/notifications', B)).data.items.filter((n) => n.type === 'alert');
const before = (await countAlerts()).length;
const g1 = await mk({ title: 'Green low top sneaker', subtitle: 'Fresh pair', category: 'Sneakers', price: 1500, color: 'Green', keywords: 'low top' });
await new Promise((x) => setTimeout(x, 700));
let al = await countAlerts();
check('a new matching item triggers a notification', al.length === before + 1 && /New match/.test(al[0].text) && al[0].auctionId === g1.data.auction.id, JSON.stringify(al[0]));
await mk({ title: 'Green pricey sneaker', subtitle: 'Too dear', category: 'Sneakers', price: 2500, color: 'Green' });
await mk({ title: 'Green watch', subtitle: 'Wrong category', category: 'Watches', price: 900, color: 'Green' });
await new Promise((x) => setTimeout(x, 700));
al = await countAlerts(); check('items over the price or in another category do not trigger it', al.length === before + 1);
const hostBody = { avatar: 'priya', pitch: { en: 'Hello everyone, this is a lovely green low top sneaker you will enjoy.' }, faq: [], info: '', enabled: true };
r = await call('PUT', `/api/sell/ai-host/${g1.data.auction.id}`, S, hostBody); check('seller switches the AI host on', r.status === 200, JSON.stringify(r.data).slice(0, 120));
await new Promise((x) => setTimeout(x, 700));
al = await countAlerts(); check('going live triggers the live alert, once', al.length === before + 2 && al.some((n) => /Live now/.test(n.text)), JSON.stringify(al.map((n) => n.text)));
r = await call('PUT', `/api/sell/ai-host/${g1.data.auction.id}`, S, hostBody); await new Promise((x) => setTimeout(x, 600));
al = await countAlerts(); check('saving again does not notify twice', al.length === before + 2);
const sellerAlert = await call('POST', '/api/genie/alerts', S, { filters: { category: 'Sneakers', color: 'Green' } });
await mk({ title: 'Green second sneaker', subtitle: 'x', category: 'Sneakers', price: 1200, color: 'Green' }); await new Promise((x) => setTimeout(x, 600));
check('a seller is not alerted about their own item', (await call('GET', '/api/notifications', S)).data.items.filter((n) => n.type === 'alert').length === 0);
r = await call('DELETE', `/api/genie/alerts/${al2}`, B); check('I can delete my own alert', r.status === 200);
let made = 0; for (let i = 0; i < 12; i++) { const x = await call('POST', '/api/genie/alerts', NB, { filters: { category: 'Tech', max: 1000 + i } }); if (x.status === 200) made++; }
check('at most 10 alerts per person', made === 10, String(made));


// ---------- Genie chat: refine in plain words
const chat = (text, filters = {}, t = B) => call('POST', '/api/genie/chat', t, { text, filters });
r = await chat('cheaper', {}, null); check('chat needs a login', r.status === 401);
r = await chat('I need a black sneaker low top under 2000');
check('first message becomes filters, a reply and chips', r.data.ok && r.data.filters.category === 'Sneakers' && r.data.filters.color === 'Black' && r.data.filters.max === 2000 && r.data.filters.sem.length > 5 && /match/.test(r.data.reply) && Array.isArray(r.data.quick) && typeof r.data.count === 'number', JSON.stringify(r.data).slice(0, 300));
const f1 = r.data.filters;
r = await chat('cheaper', f1); check('"cheaper" lowers the limit by code, not by AI', r.data.filters.max === 1500 && r.data.filters.category === 'Sneakers' && /^Updated:/.test(r.data.reply), JSON.stringify(r.data.filters) + r.data.reply);
r = await chat('in blue', f1); check('"in blue" changes only the colour', r.data.filters.color === 'Blue' && r.data.filters.max === 2000 && r.data.filters.category === 'Sneakers');
r = await chat('any colour', f1); check('"any colour" clears the colour', r.data.filters.color === '' && r.data.filters.max === 2000);
r = await chat('watches under 1500', f1); check('a different product starts a fresh search', r.data.filters.category === 'Watches' && r.data.filters.color === '' && r.data.filters.max === 1500, JSON.stringify(r.data.filters));
r = await chat('sneaker halluc', f1); check('a price the AI made up is ignored', r.data.filters.max === 2000, JSON.stringify(r.data.filters));
r = await chat('cheaper mockfail', f1); check('without the AI the basic reader still handles "cheaper"', r.data.by === 'basic' && r.data.filters.max === 1500, JSON.stringify(r.data));
r = await chat('', { category: 'Sneakers', max: 100 }); check('no matches: the reply offers ways to loosen it', /nothing/.test(r.data.reply) && r.data.quick.some((x) => x.patch && x.patch.max === 0), JSON.stringify(r.data.quick));
r = await chat('', {}); check('many matches: the reply asks what kind of item', /What kind of item/.test(r.data.reply) && r.data.quick.length >= 3 && r.data.quick.every((x) => x.patch.category), r.data.reply);
r = await chat('', { category: 'Sneakers' }); check('a short list says how many and offers refinements', /^\d+ match/.test(r.data.reply) && /Tap the button/.test(r.data.reply), r.data.reply);
r = await chat('x', { category: 'Sneakers' }); check('a one-letter message is refused politely', r.data.ok === false);

// ---------- meaning search (mock embeddings: "monsoon" means waterproof / rain)
await mk({ title: 'Trail jacket', subtitle: 'Hooded outer layer', category: 'Fashion', price: 2200, color: 'Green', keywords: 'waterproof rain proof hooded' });
await mk({ title: 'Cotton kurta', subtitle: 'Soft everyday kurta', category: 'Fashion', price: 1500, color: 'White', keywords: 'cotton plain' });
await q({ category: 'Fashion', sem: 'warm up' }); // a meaning search also tops up any missing product vectors
await new Promise((x) => setTimeout(x, 3500));
r = await q({ category: 'Fashion', q: 'monsoon' }); check('word search alone cannot find it', r.data.count === 0);
r = await q({ category: 'Fashion', sem: 'monsoon' });
check('meaning search ranks the waterproof jacket first', r.data.semantic === true && r.data.results[0].title === 'Trail jacket' && r.data.count >= 2, JSON.stringify(r.data.results.slice(0, 2).map((x) => x.title)) + r.data.semantic);
r = await q({ category: 'Fashion', sem: 'monsoon', max: 1800 }); check('hard filters still apply on top of meaning', !r.data.results.some((x) => x.title === 'Trail jacket') && r.data.results.length >= 1);
r = await q({ category: 'Fashion', sem: 'a rainy day embedfail' }); check('if the embedding service fails, search still answers (by words)', r.status === 200 && r.data.semantic === false && r.data.count >= 2, JSON.stringify([r.status, r.data.semantic, r.data.count]));
r = await chat('monsoon jacket please', {}); check('a typed sentence carries its meaning along', r.data.filters.sem === 'monsoon jacket please' && r.data.semantic === true);
r = await call('POST', '/api/genie/alerts', B, { filters: { sem: 'monsoon', soft: 1, q: 'jacket' } }); check('a meaning or photo search alone cannot become an alert', r.status === 400);
r = await call('POST', '/api/genie/alerts', B, { filters: { category: 'Fashion', sem: 'monsoon', q: 'jacket', soft: 1 } }); check('an alert keeps only the real filters', r.status === 200 && r.data.name === 'Fashion', JSON.stringify(r.data));


// ---------- Good for tags + situations ("a tool for my grandpa")
const gf = (b) => mk({ category: 'Home & Garden', price: 900, ...b });
r = await gf({ title: 'Garden trowel steel', subtitle: 'Heavy steel trowel', goodFor: ['Professionals'] });
const heavyId = r.data.auction.id;
r = await gf({ title: 'Garden trowel light', subtitle: 'Easy grip trowel', goodFor: ['Elderly', 'Gift', 'x'], keywords: 'lightweight easy grip' });
check('seller can tag who an item is good for (unknown tags dropped)', r.status === 200 && JSON.stringify(r.data.auction.goodFor) === '["Elderly","Gift"]', JSON.stringify(r.data.auction.goodFor));
const lightId = r.data.auction.id;
r = await q({ category: 'Home & Garden', for: 'Elderly' }); check('"good for" ranks tagged items first and hides nothing', r.data.results[0].id === lightId && r.data.results.some((x) => x.id === heavyId), JSON.stringify(r.data.results.slice(0, 2).map((x) => x.title)));
r = await q({ category: 'Home & Garden', hint: 'lightweight easy grip' }); check('situation words rank matching items first', r.data.results[0].id === lightId);
r = await call('POST', '/api/genie/parse', B, { text: 'a tool for my grandpa' }); check('the AI turns "for my grandpa" into Elderly plus practical words', r.data.filters.for === 'Elderly' && /lightweight/.test(r.data.filters.hint), JSON.stringify(r.data.filters));
r = await call('POST', '/api/genie/parse', B, { text: 'a gift for kids mockfail' }); check('without the AI the basic reader still spots who it is for', r.data.by === 'basic' && r.data.filters.for === 'Kids', JSON.stringify(r.data.filters));
r = await chat('something for my grandpa'); check('chat keeps the situation', r.data.filters.for === 'Elderly' && r.data.filters.hint.length > 3 && r.data.count >= 2, JSON.stringify(r.data.filters));
r = await call('POST', '/api/genie/alerts', B, { filters: { category: 'Home & Garden', for: 'Elderly', hint: 'light' } }); check('an alert drops the ranking-only fields', r.status === 200 && r.data.name === 'Home & Garden', JSON.stringify(r.data));

r = await call('POST', '/api/listings', S, { title: 'Draft with tags', category: 'Home & Garden', goodFor: ['Kids', 'Travel', 'x'] });
check('a draft listing keeps its Good for tags', r.status === 200 && JSON.stringify(r.data.goodFor) === '["Kids","Travel"]', JSON.stringify(r.data).slice(0, 200));
const did = r.data.id;
r = await call('PUT', '/api/listings/' + did, S, { title: 'Draft with tags', category: 'Home & Garden', goodFor: ['Gift'] });
check('and can change them', JSON.stringify(r.data.goodFor) === '["Gift"]', JSON.stringify(r.data.goodFor));


// ---------- typed tags + AI tag suggestions from the description
r = await gf({ title: 'Typed tags trowel', goodFor: ['Gift', 'hostel students', 'BEST', 'x', 'call 9876543210 now', 'Wet surfaces', 'wet surfaces', 'Cricket fans', 'Extra fourth'] });
check('typed tags are cleaned: vague, tiny, phone-number and duplicate ones dropped, max 3 custom', r.status === 200 && JSON.stringify(r.data.auction.goodFor) === '["Gift","Hostel students","Wet surfaces","Cricket fans"]', JSON.stringify(r.data.auction.goodFor));
r = await q({ q: 'hostel' }); check('a typed tag is searchable by its words', r.data.results.some((x) => x.title === 'Typed tags trowel'));
r = await call('POST', '/api/sell/ai-tags', S, { title: 'Lightweight grip gloves', description: 'Lightweight gloves with a rubber grip palm', category: 'Home & Garden' });
check('AI suggests tags from the description', r.data.ok && r.data.tags.includes('Elderly') && r.data.tags.includes('Wet surfaces'), JSON.stringify(r.data));
r = await call('POST', '/api/sell/ai-tags', S, { title: 'Plain thing', description: 'Plain thing for sale today junk' }); check('junk, vague and phone-number tags from the AI are dropped', r.data.ok === false && r.data.reason === 'unclear', JSON.stringify(r.data));
r = await call('POST', '/api/sell/ai-tags', S, { title: 'Many things', description: 'many many many things here' }); check('the AI is capped at three custom tags', r.data.ok && r.data.tags.length === 3, JSON.stringify(r.data));
r = await call('POST', '/api/sell/ai-tags', S, { title: 'Lightweight grip gloves mockfail', description: 'Lightweight gloves with grip' }); check('if the AI fails, the seller is told and nothing is saved', r.data.ok === false && r.data.reason === 'busy');
r = await call('POST', '/api/sell/ai-tags', S, { title: 'ab', description: '' }); check('too little text is refused', r.status === 400);
r = await call('POST', '/api/sell/ai-tags', B, { title: 'Lightweight grip gloves', description: 'Lightweight gloves' }); check('buyers cannot use it', r.status === 403);
r = await call('PUT', '/api/listings/999999/tags', S, { goodFor: ['Gift'] }); check('tags for a listing that is not yours or missing give 404', r.status === 404);
r = await call('PUT', '/api/listings/' + did + '/tags', S, { goodFor: ['Kids', 'Rainy days'] }); check('a seller can retag a listing', r.data.ok && JSON.stringify(r.data.goodFor) === '["Kids","Rainy days"]', JSON.stringify(r.data));

r = await gf({ title: 'Long tag trowel', goodFor: ['light weight best for elder people and more words', 'x'] });
check('a typed tag can be a short phrase of up to 40 characters, cut at a whole word', r.data.auction.goodFor.length === 1 && r.data.auction.goodFor[0] === 'Light weight best for elder people and', JSON.stringify(r.data.auction.goodFor));

// ---- typed sentence -> filters
const parse = (text, t = B) => call('POST', '/api/genie/parse', t, { text });
r = await parse('I need a black sneaker, low top style, under 2000rs, seller 4 star', null); check('parse needs a login', r.status === 401);
r = await parse('I need a black sneaker, low top style, under 2000rs, seller 4 star');
check('AI turns the sentence into filters', r.data.by === 'ai' && r.data.filters.category === 'Sneakers' && r.data.filters.color === 'Black' && r.data.filters.max === 2000 && r.data.filters.rating === 4 && /low top/.test(r.data.filters.q), JSON.stringify(r.data));
r = await parse('sneaker halluc'); check('a price the AI made up is dropped', r.data.filters.max === 0, JSON.stringify(r.data.filters));
r = await parse('black sneaker under 1500 live auction mockfail'); check('when the AI fails, the basic reader still works', r.data.by === 'basic' && r.data.filters.category === 'Sneakers' && r.data.filters.color === 'Black' && r.data.filters.max === 1500 && r.data.filters.kind === 'auction', JSON.stringify(r.data));
r = await parse('watches between 1k and 5k used mockfail'); check('basic reader: price range, k suffix, condition', r.data.filters.category === 'Watches' && r.data.filters.min === 1000 && r.data.filters.max === 5000 && r.data.filters.condition === 'Used - Good', JSON.stringify(r.data.filters));
r = await parse('blck snekers low top under 1500 mockfail'); check('basic reader tolerates spelling mistakes', r.data.filters.category === 'Sneakers' && r.data.filters.color === 'Black' && r.data.filters.max === 1500, JSON.stringify(r.data.filters));
r = await parse('x'); check('too-short text is refused politely', r.data.ok === false);
let last; for (let i = 0; i < 18; i++) last = await parse('sneaker'); check('rate limit: too many Genie sentences get 429', last.status === 429, last.status);
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
