// One list used by the whole app. The first five are the ones the demo data already uses.
// Mutable on purpose: the admin console edits the list and console.js refreshes this array in place.
export const DEFAULT_CATEGORIES = [
  'Sneakers', 'Fashion', 'Watches', 'Collectibles', 'Tech',
  'Trading Cards', 'Sports Cards', 'Jewellery', 'Electronics', 'Home & Garden', 'Beauty', 'Music', 'Video Games',
  'Toys & Hobbies', 'Books & Movies', 'Comics', 'Anime & Manga', 'Antiques & Vintage', 'Coins & Money',
  'Art & Handmade', 'Baby & Kids', 'Outdoors & Sports', 'Pets', 'Food & Drink', 'Cars & Bikes',
];
export const CATEGORIES = [...DEFAULT_CATEGORIES];
export const CONDITIONS = ['New', 'Like New', 'Used - Good', 'Used - Fair', 'Damaged', 'For parts'];
export const SUGGESTED_TAGS = ['Vintage', 'Graded', 'Sealed', 'Limited Edition', 'Near Mint', 'Rare', 'Handmade', 'Imported'];

// Colour words used by the photo AI and the Genie search filter.
export const COLORS = ['Black', 'White', 'Grey', 'Red', 'Blue', 'Green', 'Yellow', 'Orange', 'Pink', 'Purple', 'Brown', 'Beige', 'Gold', 'Silver', 'Multicolor'];

// "Good for": who or what an item suits. Sellers tick up to four; Genie uses them to match a buyer's situation ("a gift for my grandpa").
export const GOOD_FOR = ['Gift', 'Elderly', 'Kids', 'Beginners', 'Students', 'Travel', 'Home use', 'Professionals'];
const VAGUE = new Set(['best', 'good', 'nice', 'great', 'quality', 'cheap', 'new', 'top', 'all', 'everyone', 'anyone', 'item', 'product', 'sale', 'offer', 'deal']);
// Fixed tags (up to 4) plus the seller's own short tags (up to 3 of up to 40 characters, letters and numbers only, no vague words).
// up to 40 characters, cut at a word boundary rather than in the middle of a word
const tagText = (t) => {
  const full = t.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (full.length <= 40) return full;
  return (/\s/.test(full.charAt(40)) ? full.slice(0, 40) : full.slice(0, 40).replace(/\s+\S*$/, '')).trim();
};
export const cleanGoodFor = (v) => {
  const list = Array.isArray(v) ? v : String(v || '').split(',');
  const fixed = []; const custom = []; const seen = new Set();
  for (const raw of list) {
    const t = String(raw).trim();
    if (GOOD_FOR.includes(t)) { if (!fixed.includes(t) && fixed.length < 4) { fixed.push(t); seen.add(t.toLowerCase()); } continue; }
    const c = tagText(t);
    if (c.length < 3 || /^[\d\s-]+$/.test(c) || VAGUE.has(c.toLowerCase()) || seen.has(c.toLowerCase()) || custom.length >= 3) continue;
    seen.add(c.toLowerCase()); custom.push(c.charAt(0).toUpperCase() + c.slice(1).toLowerCase());
  }
  return [...fixed, ...custom].join(',');
};
export const goodForList = (s) => (s ? String(s).split(',').map((x) => x.trim()).filter(Boolean) : []);
