// Tiny in-memory rate limiter (fine for one server instance). Blocks brute-force logins,
// bid/upload spam and similar abuse. Counters live in memory and reset on restart.
import { HttpError } from './auctions.js';

const hits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
}, 60_000).unref();

export const rateLimit = (name, max, windowMs, keyFn = (req) => req.ip) => (req, res, next) => {
  const key = `${name}:${keyFn(req)}`;
  const now = Date.now();
  let h = hits.get(key);
  if (!h || h.reset <= now) {
    h = { n: 0, reset: now + windowMs };
    hits.set(key, h);
  }
  h.n += 1;
  if (h.n > max) {
    res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
    return next(new HttpError(429, 'Too many requests. Please wait a bit and try again.'));
  }
  next();
};
