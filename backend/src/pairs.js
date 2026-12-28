// "Complete the look": items that go with what you are looking at or have in your cart.
// Signals are plain: other buyers who saved or bought both, the meaning vectors (when they exist), same seller, colour, "good for" tags and price fit.
// An item needs real evidence to be shown, so a shop with little data shows nothing instead of random items.
import { db } from './db.js';
import { vectors } from './embed.js';
import { similarity } from './embed.js';
import { toCard } from './genie.js';

const n = (v) => Number(v || 0);
const split = (s) => String(s || '').split('/').filter(Boolean);

export async function completeTheLook(srcIds, lots, limit = 8) {
  const byId = new Map(lots.map((l) => [l.id, l]));
  const src = srcIds.map((id) => byId.get(id)).filter(Boolean);
  if (!src.length) return [];
  const srcSet = new Set(src.map((s) => s.id));
  const srcCats = new Set(src.map((s) => s.category));
  const vecs = await vectors();
  // who saved or bought each source item, and what else those people saved or bought
  const co = new Map();
  for (const s of src) {
    const rows = await db.all(`SELECT x.auction_id AS id, COUNT(DISTINCT x.user_id) AS c FROM (
        SELECT user_id, auction_id FROM saves UNION SELECT user_id, auction_id FROM orders WHERE status IN ('paid','paid_simulated','shipped','delivered')
      ) x WHERE x.auction_id <> ? AND x.user_id IN (
        SELECT user_id FROM saves WHERE auction_id = ? UNION SELECT user_id FROM orders WHERE auction_id = ? AND status IN ('paid','paid_simulated','shipped','delivered')
      ) GROUP BY x.auction_id`, s.id, s.id, s.id);
    for (const r of rows) co.set(r.id, Math.max(co.get(r.id) || 0, n(r.c)));
  }
  const out = [];
  for (const c of lots) {
    if (c.status !== 'active' || srcSet.has(c.id) || srcCats.has(c.category) || (c.kind === 'fixed' && c.stock === 0)) continue;
    let best = null;
    for (const s of src) {
      const parts = { co: Math.min(3, co.get(c.id) || 0) * 1.5, cos: 0, seller: 0, color: 0, tag: 0, price: 0 };
      if (vecs.has(c.id) && vecs.has(s.id)) parts.cos = Math.max(0, similarity(vecs.get(s.id), vecs.get(c.id))) * 3;
      if (c.sellerId === s.sellerId) parts.seller = 1;
      if (split(c.color).some((x) => split(s.color).includes(x))) parts.color = 1;
      if ((c.goodFor || []).some((x) => (s.goodFor || []).includes(x))) parts.tag = 1;
      if (s.currentBid > 0 && c.currentBid >= s.currentBid * 0.25 && c.currentBid <= s.currentBid * 1.5) parts.price = 0.5;
      const score = Object.values(parts).reduce((a, b) => a + b, 0);
      if (!best || score > best.score) best = { score, parts, s };
    }
    // Real evidence is required: two or more people saved or bought both, or the same seller with a matching colour.
    // Meaning, tags and price only help rank items that already have evidence; they never put an item on the strip by themselves.
    const p = best.parts;
    if (!(p.co >= 3 || (p.seller && p.color))) continue;
    const why = p.co >= 3 ? 'Often saved or bought together' : 'Same seller, matching colour';
    out.push({ ...toCard(c), why, score: best.score });
  }
  return out.sort((a, b) => b.score - a.score || a.id - b.id).slice(0, limit).map(({ score, ...x }) => x);
}
