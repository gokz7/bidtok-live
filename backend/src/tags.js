// Good-for tags: clean them, and drop typed tags that fail the same chat scan used for comments (phone numbers, abuse, links).
import { cleanGoodFor, GOOD_FOR } from './categories.js';
import { scanChat } from './console.js';

export async function vetTags(v) {
  const raw = (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
  const ok = [];
  for (const t of raw) if (GOOD_FOR.includes(t) || (await scanChat(t)).reasons.length === 0) ok.push(t); // scan first, so a rejected tag does not use up a slot
  return cleanGoodFor(ok);
}
