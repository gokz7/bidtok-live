// Fetch a web page or image from an address a seller typed. The server must never be tricked into reaching
// private addresses (our own network, cloud metadata, localhost), so every connection is checked:
//   - only http and https, standard ports, no user:password in the address
//   - the real IP addresses the name resolves to are checked at connect time (this also stops DNS tricks)
//   - redirects are followed by hand (max 3) and each hop is checked again
//   - size and time are capped
// IMPORT_ALLOW_PRIVATE=1 lifts the address checks. It exists only so tests can talk to a fake shop on localhost.
// Never set it in production.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const bl = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) bl.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) bl.addSubnet(a, p, 'ipv6');

export function isPrivateIp(ip) {
  const s = String(ip).replace(/^\[|\]$/g, '');
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return bl.check(mapped[1], 'ipv4');
  const v = net.isIP(s);
  if (!v) return true;
  return bl.check(s, v === 4 ? 'ipv4' : 'ipv6');
}

export class FetchError extends Error {}

export async function safeGet(url, opts = {}) {
  const allowPrivate = opts.allowPrivate ?? process.env.IMPORT_ALLOW_PRIVATE === '1';
  const maxBytes = opts.maxBytes ?? 2_000_000, timeout = opts.timeout ?? 8000;
  let cur = String(url);
  for (let hop = 0; hop <= 3; hop++) {
    let u;
    try { u = new URL(cur); } catch { throw new FetchError('That is not a valid web address'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new FetchError('Only http and https addresses are allowed');
    if (u.username || u.password) throw new FetchError('Addresses with a password are not allowed');
    if (!allowPrivate && u.port && u.port !== '80' && u.port !== '443') throw new FetchError('That address uses a port we do not allow');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!allowPrivate && (net.isIP(host) ? isPrivateIp(host) : /^localhost$|\.local$|\.internal$/i.test(host))) throw new FetchError('That address is not allowed');
    const res = await once(u, { allowPrivate, maxBytes, timeout, accept: opts.accept || '*/*' });
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) { cur = new URL(res.headers.location, u).toString(); continue; }
    return { ...res, url: u.toString() };
  }
  throw new FetchError('Too many redirects');
}

function once(u, { allowPrivate, maxBytes, timeout, accept }) {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http;
    const lookup = (hostname, o, cb) => dns.lookup(hostname, { ...(o || {}), all: true }, (err, addrs) => {
      if (err) return cb(err);
      const ok = allowPrivate ? addrs : addrs.filter((a) => !isPrivateIp(a.address));
      if (!ok.length) return cb(new Error('That address is not allowed'));
      return o && o.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
    });
    const req = lib.request(u, { method: 'GET', lookup, timeout, headers: { 'user-agent': 'ShopOnImport/1.0 (+seller product import)', accept, 'accept-encoding': 'gzip' } }, (r) => {
      const enc = String(r.headers['content-encoding'] || '').toLowerCase();
      const src = enc === 'gzip' ? r.pipe(zlib.createGunzip()) : r;
      const chunks = []; let n = 0, done = false;
      const fail = (e) => { if (!done) { done = true; req.destroy(); reject(e instanceof FetchError ? e : new FetchError(e.message || 'Download failed')); } };
      src.on('data', (c) => { n += c.length; if (n > maxBytes) return fail(new FetchError('That file is too big')); chunks.push(c); });
      src.on('end', () => { if (!done) { done = true; resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }); } });
      src.on('error', fail); r.on('error', fail);
    });
    req.on('timeout', () => { req.destroy(); reject(new FetchError('The website took too long to answer')); });
    req.on('error', (e) => reject(e instanceof FetchError ? e : new FetchError(/not allowed/.test(e.message) ? e.message : 'Could not reach that website')));
    req.end();
  });
}
