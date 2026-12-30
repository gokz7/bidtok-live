// Read the products from a seller's own website. Three ways, tried in this order:
//   1. Shopify stores   (/products.json)
//   2. WooCommerce      (/wp-json/wc/store/v1/products)
//   3. Any page with product data for Google (JSON-LD), found through the sitemap or the home page
// Every reader returns the same shape. Nothing here touches the database. Prices stay in the shop's own currency.
import { safeGet } from './safefetch.js';

export const MAX_PRODUCTS = 300;
const MAX_PAGES = 60; // product pages read one by one in the JSON-LD way

export function siteOrigin(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('Paste your website address');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { throw new Error('That is not a valid web address'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Use an http or https address');
  if (!u.hostname.includes('.') && u.hostname !== 'localhost') throw new Error('That is not a valid web address');
  return { origin: u.origin, host: u.host.toLowerCase() };
}

const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ' };
export function stripHtml(h) {
  return String(h || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENT[m])
    .replace(/&#(\d+);/g, (_, n) => (Number(n) < 0x10ffff ? String.fromCodePoint(Number(n)) : ' '))
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Where a seller's meta tag proves the site is theirs.
export function hasVerifyTag(html, token) {
  const tags = String(html || '').match(/<meta\b[^>]*>/gi) || [];
  return tags.some((t) => /name\s*=\s*["']shopon-verify["']/i.test(t) && new RegExp(`content\\s*=\\s*["']${token}["']`, 'i').test(t));
}

// Simple word rules. They only suggest: the seller can change it, and a product we cannot place is left empty on purpose.
const RULES = [
  ['Sneakers', /\b(sneakers?|running shoes?|trainers?|air max|yeezy)\b/i],
  ['Watches', /\b(watch(es)?|chronograph)\b/i],
  ['Jewellery', /\b(jewel(le)?ry|necklaces?|earrings?|bracelets?|pendants?|bangles?|anklets?|(diamond|gold|silver|engagement|wedding) rings?)\b/i],
  ['Video Games', /\b(playstation|xbox|nintendo|gamepad|video games?|game console)\b/i],
  ['Electronics', /\b(phones?|smartphones?|headphones?|earbuds?|speakers?|laptops?|tablets?|chargers?|cables?|cameras?|tvs?|monitors?|keyboards?|mouse|power ?banks?|bluetooth|usb|wireless)\b/i],
  ['Beauty', /\b(skincare|serum|lipstick|makeup|shampoo|conditioner|perfume|moisturi[sz]er|cosmetics?|face wash|lotion|sunscreen)\b/i],
  ['Baby & Kids', /\b(baby|infant|toddler|diapers?)\b/i],
  ['Toys & Hobbies', /\b(toys?|puzzles?|lego|board games?|action figures?)\b/i],
  ['Books & Movies', /\b(books?|novels?|dvd|blu-?ray)\b/i],
  ['Music', /\b(guitars?|ukuleles?|vinyl|violin|drums?)\b/i],
  ['Home & Garden', /\b(furniture|kitchen|cookware|lamps?|curtains?|bed ?sheets?|pillows?|garden|decor|tea set|mugs?|vases?|storage|towels?|rugs?|candles?)\b/i],
  ['Outdoors & Sports', /\b(cricket|football|yoga|gym|dumbbells?|camping|bicycles?|fitness|trekking|sports?)\b/i],
  ['Pets', /\b(dogs?|cats?|pets?|puppy)\b/i],
  ['Food & Drink', /\b(tea|coffee|snacks?|chocolates?|spices?|honey|masala|pickles?)\b/i],
  ['Art & Handmade', /\b(handmade|handcrafted|paintings?|crafts?)\b/i],
  ['Cars & Bikes', /\b(motorcycles?|helmets?|tyres?|car accessories)\b/i],
  ['Fashion', /\b(shirts?|t-?shirts?|tees?|kurtas?|kurtis?|sarees?|dress(es)?|jeans|jackets?|hoodies?|trousers?|pants|skirts?|tops?|shoes?|sandals?|boots?|bags?|wallets?|belts?|scarf|scarves|caps?|clothing|apparel|footwear|socks)\b/i],
];
export function guessCategory(title, hint, categories) {
  for (const text of [String(title || ''), String(hint || '')]) {
    for (const [cat, re] of RULES) if (categories.includes(cat) && re.test(text)) return cat;
  }
  return null;
}

const num = (v) => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
const clip = (s, n) => String(s || '').trim().slice(0, n);
const httpUrls = (arr) => arr.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 3);
const getJson = async (url, get) => { const r = await get(url, { accept: 'application/json', maxBytes: 8_000_000 }); if (r.status !== 200) return null; try { return { data: JSON.parse(r.body.toString('utf8')), headers: r.headers }; } catch { return null; } };

async function readShopify(origin, get) {
  const out = []; let truncated = false;
  for (let page = 1; page <= 2; page++) {
    const j = await getJson(`${origin}/products.json?limit=250&page=${page}`, get);
    if (!j || !Array.isArray(j.data?.products)) { if (page === 1) return null; break; }
    for (const p of j.data.products) {
      const prices = (p.variants || []).map((v) => num(v.price)).filter(Boolean);
      out.push({
        key: `shopify:${p.id}`, title: clip(p.title, 200), description: stripHtml(p.body_html), price: prices.length ? Math.min(...prices) : null,
        images: httpUrls((p.images || []).map((i) => i.src)), hint: [p.product_type, Array.isArray(p.tags) ? p.tags.join(' ') : p.tags].filter(Boolean).join(' '),
        brand: clip(p.vendor, 40), sku: clip(p.variants?.[0]?.sku, 40), inStock: (p.variants || []).some((v) => v.available !== false), url: `${origin}/products/${p.handle}`,
      });
    }
    if (j.data.products.length < 250) break;
    if (page === 2) truncated = true;
  }
  const meta = await getJson(`${origin}/meta.json`, get).catch(() => null);
  return { platform: 'Shopify', currency: String(meta?.data?.currency || '').toUpperCase() || null, products: out, truncated };
}

async function readWoo(origin, get) {
  const out = []; let truncated = false, currency = null;
  for (let page = 1; page <= 3; page++) {
    const j = await getJson(`${origin}/wp-json/wc/store/v1/products?per_page=100&page=${page}`, get);
    if (!j || !Array.isArray(j.data)) { if (page === 1) return null; break; }
    for (const p of j.data) {
      const minor = Number(p.prices?.currency_minor_unit ?? 2);
      currency = currency || String(p.prices?.currency_code || '').toUpperCase() || null;
      out.push({
        key: `woo:${p.id}`, title: clip(stripHtml(p.name), 200), description: stripHtml(p.description) || stripHtml(p.short_description), price: num(Number(p.prices?.price) / 10 ** minor),
        images: httpUrls((p.images || []).map((i) => i.src)), hint: (p.categories || []).map((c) => c.name).join(' '), brand: '', sku: clip(p.sku, 40),
        inStock: p.is_in_stock !== false, url: p.permalink || origin,
      });
    }
    if (j.data.length < 100) break;
    if (page === 3) truncated = true;
  }
  return { platform: 'WooCommerce', currency, products: out, truncated };
}

// JSON-LD: <script type="application/ld+json"> blocks that describe a Product.
export function jsonLdProducts(html, pageUrl) {
  const out = [];
  const blocks = [...String(html || '').matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const seen = new Set();
  const walk = (n, depth = 0) => {
    if (!n || typeof n !== 'object' || depth > 6 || seen.has(n)) return;
    seen.add(n);
    if (Array.isArray(n)) { n.forEach((x) => walk(x, depth + 1)); return; }
    const t = [].concat(n['@type'] || []);
    if (t.includes('Product')) out.push(productFromLd(n, pageUrl));
    for (const k of ['@graph', 'itemListElement', 'item', 'mainEntity']) if (n[k]) walk(n[k], depth + 1);
  };
  for (const b of blocks) { try { walk(JSON.parse(b.trim())); } catch { /* skip a broken block */ } }
  return out.filter((p) => p.title);
}
function productFromLd(n, pageUrl) {
  const offers = [].concat(n.offers || []).flatMap((o) => (o && o.offers ? [].concat(o.offers) : [o])).filter(Boolean);
  const price = offers.map((o) => num(o.price ?? o.lowPrice)).filter(Boolean);
  const imgs = [].concat(n.image || []).map((i) => (typeof i === 'string' ? i : i?.url)).filter(Boolean).map((u) => { try { return new URL(u, pageUrl).toString(); } catch { return null; } }).filter(Boolean);
  const url = typeof n.url === 'string' ? n.url : pageUrl;
  return {
    key: `ld:${url}`, title: clip(stripHtml(n.name), 200), description: stripHtml(n.description), price: price.length ? Math.min(...price) : null, images: httpUrls(imgs),
    hint: typeof n.category === 'string' ? n.category : '', brand: clip(typeof n.brand === 'string' ? n.brand : n.brand?.name, 40), sku: clip(n.sku, 40),
    inStock: offers.length ? !offers.every((o) => /OutOfStock|SoldOut|Discontinued/i.test(String(o.availability || ''))) : true, url,
    currency: String(offers.find((o) => o.priceCurrency)?.priceCurrency || '').toUpperCase() || null,
  };
}

const locs = (xml) => [...String(xml || '').matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => stripHtml(m[1]));
async function readStructured(origin, host, get) {
  const found = new Map();
  const add = (list) => list.forEach((p) => { if (!found.has(p.key)) found.set(p.key, p); });
  const home = await get(origin + '/', { maxBytes: 2_000_000 }).catch(() => null);
  if (home && home.status === 200) add(jsonLdProducts(home.body.toString('utf8'), origin + '/'));
  // product page addresses from the sitemap
  let pages = [];
  const sm = await get(origin + '/sitemap.xml', { accept: 'application/xml,text/xml', maxBytes: 3_000_000 }).catch(() => null);
  if (sm && sm.status === 200) {
    let urls = locs(sm.body.toString('utf8'));
    const subs = urls.filter((u) => /\.xml(\?|$)/i.test(u) && /product/i.test(u)).slice(0, 3);
    if (subs.length) {
      urls = [];
      for (const s of subs) { const r = await get(s, { accept: 'application/xml,text/xml', maxBytes: 3_000_000 }).catch(() => null); if (r && r.status === 200) urls.push(...locs(r.body.toString('utf8'))); }
    }
    pages = urls.filter((u) => { try { return new URL(u).host.toLowerCase() === host && /\/(products?|p|item|shop)\//i.test(u); } catch { return false; } });
  }
  const todo = [...new Set(pages)].slice(0, MAX_PAGES);
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < todo.length) {
      const u = todo[i++];
      const r = await get(u, { maxBytes: 1_500_000 }).catch(() => null);
      if (r && r.status === 200) add(jsonLdProducts(r.body.toString('utf8'), u));
    }
  }));
  if (!found.size) return null;
  const list = [...found.values()];
  const cur = list.find((p) => p.currency)?.currency || null;
  return { platform: 'Product pages', currency: cur, products: list, truncated: pages.length > MAX_PAGES };
}

export async function readSite(input, get = safeGet) {
  const { origin, host } = siteOrigin(input);
  let r = null;
  for (const reader of [() => readShopify(origin, get), () => readWoo(origin, get), () => readStructured(origin, host, get)]) {
    try { r = await reader(); } catch { r = null; }
    if (r && r.products.length) break;
    r = null;
  }
  if (!r) return null;
  const seen = new Set();
  const products = r.products.filter((p) => p.title && !seen.has(p.key) && seen.add(p.key));
  const cut = products.length > MAX_PRODUCTS;
  return { origin, host, platform: r.platform, currency: r.currency, products: products.slice(0, MAX_PRODUCTS), truncated: r.truncated || cut, total: products.length };
}
