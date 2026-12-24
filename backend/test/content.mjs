// v27: site content pages, landing, business address, help, contact, shipping profiles, seller approvals, flagged accounts/auctions.
// FRESH server, ADMIN_EMAILS=timepieces@demo.com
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

// ---- access ----
for (const u of ['/pages/about', '/help', '/contact-messages', '/shipping-profiles', '/approvals', '/flagged-accounts', '/flagged-auctions']) {
  r = await call('GET', A + u, B1); check(`non-admin blocked from ${u}`, r.status === 403);
}
r = await call('PUT', `${A}/pages/about`, B1, { title: 'x' }); check('non-admin cannot edit a page', r.status === 403);

// ---- text pages ----
r = await call('GET', '/api/pages/about'); check('public About page works without sign-in, default text', r.status === 200 && r.data.title === 'About Us' && r.data.custom === false && r.data.sections.length >= 2);
r = await call('GET', '/api/pages/business'); check('business details are not a public page', r.status === 404);
r = await call('GET', '/api/pages/nope'); check('unknown page is 404', r.status === 404);
r = await call('PUT', `${A}/pages/about`, AD, { title: 'About ShopOn', subtitle: 'Hi', sections: [{ title: 'Why', content: 'Because live shopping is fun.' }, { title: '', content: '' }] });
check('admin saves About (empty section dropped)', r.status === 200 && r.data.custom === true && r.data.sections.length === 1, JSON.stringify(r.data).slice(0, 120));
r = await call('GET', '/api/pages/about'); check('the app now shows the edited text', r.data.title === 'About ShopOn' && r.data.sections[0].title === 'Why');
r = await call('PUT', `${A}/pages/about`, AD, { title: '', sections: [] }); check('a page needs a title', r.status === 400);
r = await call('PUT', `${A}/pages/faq`, AD, { title: 'FAQ', sections: Array.from({ length: 41 }, (_, i) => ({ title: 'q' + i, content: 'a' })) }); check('more than 40 sections refused', r.status === 400);
r = await call('DELETE', `${A}/pages/about`, AD); check('reset to default', r.status === 200 && r.data.custom === false && r.data.title === 'About Us');
r = await call('GET', '/api/pages/about'); check('the app shows the default again', r.data.title === 'About Us');

// ---- landing ----
r = await call('GET', '/api/landing'); check('public landing: page text + live items', r.status === 200 && r.data.page.hero.title.length > 3 && r.data.items.length > 0 && r.data.stats.live > 0);
const L = (await call('GET', `${A}/pages/landing`, AD)).data;
const bad = (patch) => ({ ...L, ...patch });
r = await call('PUT', `${A}/pages/landing`, AD, bad({ hero: { ...L.hero, primary_link: 'javascript:alert(1)' } })); check('script link refused', r.status === 400);
r = await call('PUT', `${A}/pages/landing`, AD, bad({ hero: { ...L.hero, main_image: 'https://evil.example/x.png' } })); check('image from another site refused', r.status === 400);
r = await call('PUT', `${A}/pages/landing`, AD, bad({ download_url: 'http://insecure.example/app.apk' })); check('download link must be https', r.status === 400);
r = await call('PUT', `${A}/pages/landing`, AD, bad({ hero: { ...L.hero, title: '' } })); check('section title required', r.status === 400);
r = await call('PUT', `${A}/pages/landing`, AD, bad({ download_url: 'https://github.com/gokz7/bidtok-live/releases', hero: { ...L.hero, title: 'Live shopping, ShopOn style', primary_link: '/signup', secondary_link: 'https://example.com/browse' }, footer: { year: '2027' } }));
check('landing saved', r.status === 200 && r.data.custom && r.data.hero.title === 'Live shopping, ShopOn style' && r.data.footer.year === '2027');
r = await call('GET', '/api/landing'); check('public landing shows the edit and the download link', r.data.page.hero.title === 'Live shopping, ShopOn style' && r.data.page.download_url.includes('releases') && r.data.page.deals.title.length > 3);
r = await call('DELETE', `${A}/pages/landing`, AD); check('landing reset', r.data.custom === false);

// ---- business address, contact page ----
const BIZ = { name: 'ShopOn Retail Pvt Ltd', email: 'support@shopon.example', phone: '+91 98765 43210', street: '12 MG Road', line2: 'Floor 2', city: 'Bengaluru', state: 'Karnataka', zip: '560001', country: 'India' };
r = await call('PUT', `${A}/pages/business`, AD, { ...BIZ, zip: '5600' }); check('PIN code must be 6 digits', r.status === 400);
r = await call('PUT', `${A}/pages/business`, AD, { ...BIZ, state: 'Atlantis' }); check('state must be a real Indian state', r.status === 400);
r = await call('PUT', `${A}/pages/business`, AD, { ...BIZ, email: 'nope' }); check('business email validated', r.status === 400);
r = await call('PUT', `${A}/pages/business`, AD, { ...BIZ, phone: '12' }); check('business phone validated', r.status === 400);
r = await call('GET', '/api/pages/contact'); check('contact page empty before the address is saved', r.data.email === '' && r.data.show_form === true);
r = await call('PUT', `${A}/pages/business`, AD, BIZ); check('business address saved', r.status === 200 && r.data.custom && r.data.city === 'Bengaluru');
r = await call('GET', '/api/pages/contact'); check('contact page now shows the business email, phone and address', r.data.email === BIZ.email && r.data.phone === BIZ.phone && r.data.address.includes('12 MG Road') && r.data.address.includes('560001'));
r = await call('PUT', `${A}/pages/contact`, AD, { title: 'Contact Us', description: 'Write to us', email: 'help@shopon.example', phone: '', address: '', show_form: true, sections: [] });
r = await call('GET', '/api/pages/contact'); check('contact page’s own email wins over the business one', r.data.email === 'help@shopon.example' && r.data.phone === BIZ.phone);
const ordAny = (await call('GET', `${A}/orders`, AD)).data.rows[0];
r = await call('GET', `${A}/orders/${ordAny.id}`, AD); check('order detail carries the ship-from business address', r.data.shipFrom?.name === BIZ.name && r.data.shipFrom.state === 'Karnataka');

// ---- contact form ----
r = await call('POST', '/api/contact', null, { name: 'A', email: 'a@b.co', message: 'hello there friend' }); check('contact: name too short', r.status === 400);
r = await call('POST', '/api/contact', null, { name: 'Asha', email: 'bad', message: 'hello there friend' }); check('contact: bad email', r.status === 400);
r = await call('POST', '/api/contact', null, { name: 'Asha', email: 'asha@example.com', message: 'hi' }); check('contact: message too short', r.status === 400);
r = await call('POST', '/api/contact', null, { name: 'Asha', email: 'asha@example.com', message: 'My order has not arrived yet, please help.' }); check('contact: message sent without signing in', r.status === 200);
r = await call('GET', `${A}/contact-messages`, AD); const cm = r.data.rows[0];
check('admin sees it as new', r.data.total === 1 && cm.status === 'new' && cm.email === 'asha@example.com' && r.data.counts.new === 1);
r = await call('GET', '/api/admin/dashboard', AD); check('dashboard counts the new message', r.data.open.messages === 1);
r = await call('POST', `${A}/contact-messages/${cm.id}`, AD, { status: 'handled' }); check('mark handled', r.status === 200);
r = await call('GET', `${A}/contact-messages?status=new`, AD); check('handled leaves the new list', r.data.rows.length === 0);
await call('PUT', `${A}/pages/contact`, AD, { title: 'Contact Us', show_form: false, sections: [] });
r = await call('POST', '/api/contact', null, { name: 'Asha', email: 'asha@example.com', message: 'Another message please.' }); check('form switched off → refused', r.status === 403);
await call('DELETE', `${A}/pages/contact`, AD);

// ---- help articles ----
r = await call('GET', '/api/help'); check('help centre starts with real articles', r.status === 200 && r.data.articles.length >= 6);
r = await call('POST', `${A}/help`, AD, { title: 'Hi', body: 'short' }); check('article needs a title and some text', r.status === 400);
r = await call('POST', `${A}/help`, AD, { title: 'Shipping times', body: 'Most orders ship in two working days.', topic: 'Orders', published: false }); const art = r.data;
check('draft article created', r.status === 200 && art.published === false);
r = await call('GET', '/api/help'); check('a draft is hidden from the app', !r.data.articles.some((x) => x.id === art.id));
r = await call('GET', `${A}/help`, AD); check('but admin sees it', r.data.articles.some((x) => x.id === art.id));
r = await call('PUT', `${A}/help/${art.id}`, AD, { title: 'Shipping times', body: 'Most orders ship in two working days.', topic: 'Orders', published: true }); check('publish it', r.status === 200 && r.data.published);
r = await call('GET', '/api/help'); check('now the app shows it', r.data.articles.some((x) => x.id === art.id));
r = await call('DELETE', `${A}/help/${art.id}`, AD); check('delete it', r.status === 200);
r = await call('DELETE', `${A}/help/${art.id}`, AD); check('delete twice → 404', r.status === 404);

// ---- shipping profiles ----
r = await call('GET', '/api/sell/options', S); check('seller has default profiles', r.status === 200 && r.data.profiles?.length > 0);
r = await call('GET', `${A}/shipping-profiles?q=kicks`, AD); check('admin lists profiles with seller and usage', r.status === 200 && r.data.rows.length > 0 && r.data.rows[0].seller === 'kicksvaultla' && typeof r.data.rows[0].listings === 'number' && r.data.totals.profiles >= r.data.rows.length);
r = await call('POST', '/api/shipping-profiles', S, { name: 'Temp box', weightG: 400, price: 45 }); const sp = r.data;
r = await call('PUT', `${A}/shipping-profiles/${sp.id}`, AD, { price: 9999 }); check('price over ₹5,000 refused', r.status === 400);
r = await call('PUT', `${A}/shipping-profiles/${sp.id}`, AD, { name: 'Temp box 2', weightG: 500, price: 60 }); check('admin edits a profile', r.status === 200);
r = await call('GET', `${A}/shipping-profiles?q=temp box 2`, AD); check('edit is stored', r.data.rows.length === 1 && r.data.rows[0].price === 60 && r.data.rows[0].weightG === 500);
const used = (await call('GET', `${A}/shipping-profiles?per=100`, AD)).data.rows.find((x) => x.listings + x.shows > 0);
if (used) { r = await call('DELETE', `${A}/shipping-profiles/${used.id}`, AD); check('a profile in use cannot be deleted', r.status === 409); } else check('(no profile in use in seed data)', true);
r = await call('DELETE', `${A}/shipping-profiles/${sp.id}`, AD); check('unused profile deleted', r.status === 200);

// ---- seller approvals ----
r = await call('POST', '/api/me/apply-seller', B1, { note: 'I sell sneakers and cards' }); check('applying while approval is off → told no need', r.status === 400);
r = await call('PUT', `${A}/settings`, AD, { seller_approval: true }); check('approval switched on', r.data.seller_approval === '1');
r = await call('GET', '/api/me', S); check('existing sellers stay approved', r.data.sellerStatus === 'approved' && r.data.sellerApproval === true);
r = await call('POST', '/api/listings', S, { title: 'Still allowed', format: 'fixed' }); check('an approved seller can still create listings', r.status !== 403, String(r.status));
const reg = async (name) => (await call('POST', '/api/auth/register', null, { username: name, email: name + '@t.example', password: 'password123' })).data;
const N1 = await reg('newbie_one'), N2 = await reg('newbie_two');
check('new accounts are buyers', N1.user.role === 'buyer');
// a buyer who wants to sell upgrades first (return address + a few questions); the approval rules then apply on top
for (const N of [N1, N2]) {
  await call('POST', '/api/addresses', N.token, { name: 'New Seller', phone: '9876543210', line1: '5 Test Road', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001', kind: 'return' });
  const up = await call('POST', '/api/seller/onboarding', N.token, { type: 'individual', revenue: 'none', hours: '1-2' });
  check('upgrade to seller works', up.status === 200 && up.data.role === 'seller', JSON.stringify(up.data));
}
check('new accounts start as not approved', N1.user.sellerStatus === 'none');
r = await call('POST', '/api/listings', N1.token, { title: 'Nope', format: 'fixed' }); check('unapproved account cannot create a listing', r.status === 403 && /Apply to sell/.test(r.data.error), r.data.error);
r = await call('POST', '/api/auctions', N1.token, { title: 'Nope', emoji: 'X', category: 'Tech', startPrice: 100, minIncrement: 10, durationSec: 600 }); check('or go live', r.status === 403);
r = await call('POST', '/api/shows', N1.token, { title: 'Nope' }); check('or create a show', r.status === 403);
r = await call('POST', '/api/me/apply-seller', N1.token, { note: 'short' }); check('application needs a real note', r.status === 400);
r = await call('POST', '/api/me/apply-seller', N1.token, { note: 'I resell vintage watches and cards.' }); check('apply → pending', r.status === 200 && r.data.sellerStatus === 'pending');
r = await call('POST', '/api/me/apply-seller', N1.token, { note: 'I resell vintage watches and cards.' }); check('applying twice is refused', r.status === 409);
r = await call('POST', '/api/listings', N1.token, { title: 'Nope', format: 'fixed' }); check('pending still cannot sell, message says reviewing', r.status === 403 && /reviewed/.test(r.data.error));
await call('POST', '/api/me/apply-seller', N2.token, { note: 'I want to sell collectible toys.' });
r = await call('GET', `${A}/approvals`, AD); check('admin sees two pending with their notes', r.data.total === 2 && r.data.counts.pending === 2 && r.data.rows.some((x) => x.note.includes('watches')) && r.data.enabled === true);
r = await call('GET', '/api/admin/dashboard', AD); check('dashboard counts pending approvals', r.data.open.approvals === 2);
r = await call('POST', `${A}/approvals/${N1.user.id}`, AD, { action: 'approve' }); check('approve', r.status === 200 && r.data.status === 'approved');
r = await call('POST', '/api/listings', N1.token, { title: 'Now allowed', format: 'fixed' }); check('approved account can sell', r.status !== 403, String(r.status));
r = await call('GET', '/api/notifications', N1.token); check('they were notified', JSON.stringify(r.data).includes('approved'));
r = await call('POST', `${A}/approvals/${N1.user.id}`, AD, { action: 'approve' }); check('deciding twice is refused', r.status === 409);
r = await call('POST', `${A}/approvals/${N2.user.id}`, AD, { action: 'reject', note: 'Please add a business name.' }); check('reject with a reason', r.status === 200 && r.data.status === 'rejected');
r = await call('GET', '/api/me', N2.token); check('rejected status is visible to the user', r.data.sellerStatus === 'rejected');
r = await call('GET', `${A}/approvals?status=rejected`, AD); check('rejected tab lists them', r.data.rows.length === 1 && r.data.rows[0].username === 'newbie_two');
r = await call('POST', '/api/me/apply-seller', N2.token, { note: 'Now with a business name: Toy Corner.' }); check('rejected users can re-apply', r.status === 200 && r.data.sellerStatus === 'pending');
await call('PUT', `${A}/settings`, AD, { seller_approval: false });
r = await call('POST', '/api/listings', N2.token, { title: 'Open again', format: 'fixed' }); check('switching approval off lets everyone sell again', r.status !== 403, String(r.status));
r = await call('GET', '/api/me', N2.token); check('and the app sees sellerApproval=false', r.data.sellerApproval === false && r.data.sellerStatus === 'approved');
const N3 = await reg('newbie_three'); check('accounts created while off are approved', N3.user.sellerStatus === 'approved');

// ---- flagged accounts ----
const sid = (await call('GET', '/api/me', S)).data.id;
r = await call('POST', '/api/reports', B1, { kind: 'user', id: sid, reason: 'Scam or fraud', details: 'Asked me to pay outside' }); check('buyer1 reports seller', r.status === 200);
r = await call('POST', '/api/reports', B2, { kind: 'user', id: sid, reason: 'Scam or fraud', details: 'Same' }); check('buyer2 reports seller', r.status === 200);
const lot = (await call('GET', '/api/auctions', B1)).data.auctions.find((a) => a.sellerName === 'kicksvaultla');
r = await call('POST', '/api/reports', N3.token, { kind: 'listing', id: lot.id, reason: 'Counterfeit or fake', details: 'looks fake' }); check('a third person reports one of their listings', r.status === 200);
r = await call('GET', `${A}/flagged-accounts`, AD); const fa = r.data.rows.find((x) => x.userId === sid);
check('flagged accounts ranks by open reports, counts distinct reporters and listing reports', !!fa && fa.open === 3 && fa.reporters === 3 && fa.total === 3 && fa.topReason === 'Scam or fraud' && r.data.rows[0].userId === sid, JSON.stringify(fa));
r = await call('GET', `${A}/reports?uid=${sid}&status=open`, AD); check('reports filter by account includes listing reports', r.data.total === 3);
r = await call('GET', `${A}/reports?uid=${N3.user.id}&status=open`, AD); check('and nobody else’s', r.data.total === 0);
for (const rep of (await call('GET', `${A}/reports?uid=${sid}&status=open`, AD)).data.rows) await call('POST', `${A}/reports/${rep.id}/resolve`, AD, { action: 'dismiss' });
r = await call('GET', `${A}/flagged-accounts?q=kicks`, AD); check('after dismissing: open 0, history kept', r.data.rows[0].open === 0 && r.data.rows[0].total === 3);

// ---- flagged auctions: a won lot whose order was removed ----
const mk = async () => (await call('POST', '/api/auctions', S, { title: 'Flag me', emoji: 'X', category: 'Tech', startPrice: 1000, minIncrement: 100, durationSec: 1800 })).data.auction;
const w = await mk();
await call('POST', `/api/auctions/${w.id}/bid`, B1, { amount: 1100 });
await call('POST', `/api/auctions/${w.id}/end`, S);
r = await call('GET', `${A}/flagged-auctions`, AD); check('a won lot with its order is NOT flagged', !r.data.rows.some((x) => x.id === w.id));
const ord = (await call('GET', '/api/orders', B1)).data.orders.find((x) => x.auctionId === w.id);
await call('DELETE', `/api/orders/${ord.id}`, B1);
r = await call('GET', `${A}/flagged-auctions`, AD); const fl = r.data.rows.find((x) => x.id === w.id);
check('after the winner removes the order it is flagged: no one was charged', !!fl && fl.winner === 'collector_pro' && fl.seller === 'kicksvaultla' && fl.amount === 1100);
r = await call('GET', `${A}/flagged-auctions?q=nomatch`, AD); check('search narrows it', r.data.rows.length === 0);

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
