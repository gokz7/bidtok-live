import { useEffect, useState } from 'react';
import { ChevronLeft, Star, X } from 'lucide-react';
import { api, SITE_URL } from './api.js';

export const money = (n) => '₹' + Number(n).toLocaleString('en-IN');

export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function ago(ms) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const CATEGORIES = [
  'Sneakers', 'Fashion', 'Watches', 'Collectibles', 'Tech',
  'Trading Cards', 'Sports Cards', 'Jewellery', 'Electronics', 'Home & Garden', 'Beauty', 'Music', 'Video Games',
  'Toys & Hobbies', 'Books & Movies', 'Comics', 'Anime & Manga', 'Antiques & Vintage', 'Coins & Money',
  'Art & Handmade', 'Baby & Kids', 'Outdoors & Sports', 'Pets', 'Food & Drink', 'Cars & Bikes',
];
// The admin can add, rename and switch off categories, so the list is loaded from the server and swapped in place.
export async function loadCategories() {
  try { const r = await api.get('/api/categories'); if (r.categories?.length) { CATEGORIES.splice(0, CATEGORIES.length, ...r.categories); return true; } } catch { /* keep the built-in list */ }
  return false;
}
// 3D category pictures (Microsoft Fluent Emoji, MIT licence, see THIRD_PARTY_NOTICES.md). Emoji is the fallback.
export const catSlug = (c) => c.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/^-+|-+$/g, '');
export function CatImg({ c, size = 48 }) {
  const [bad, setBad] = useState(false);
  if (bad || !c) return <span style={{ fontSize: size * 0.85, lineHeight: 1 }}>{CAT_EMOJI[c] || '\u{1F4E6}'}</span>;
  return <img className="catimg" src={`/cat/${catSlug(c)}.png`} width={size} height={size} alt="" loading="lazy" onError={() => setBad(true)} />;
}
export const CAT_EMOJI = {
  Sneakers: '\u{1F45F}', Fashion: '\u{1F9E5}', Watches: '⌚', Collectibles: '\u{1F409}', Tech: '\u{1F3AE}', 'Trading Cards': '\u{1F0CF}', 'Sports Cards': '\u{1F3C0}',
  Jewellery: '\u{1F48D}', Electronics: '\u{1F4F1}', 'Home & Garden': '\u{1F3E1}', Beauty: '\u{1F484}', Music: '\u{1F3B8}', 'Video Games': '\u{1F579}️',
  'Toys & Hobbies': '\u{1F9F8}', 'Books & Movies': '\u{1F4DA}', Comics: '\u{1F4A5}', 'Anime & Manga': '\u{1F338}', 'Antiques & Vintage': '\u{1F3FA}',
  'Coins & Money': '\u{1FA99}', 'Art & Handmade': '\u{1F3A8}', 'Baby & Kids': '\u{1F37C}', 'Outdoors & Sports': '⛺', Pets: '\u{1F43E}',
  'Food & Drink': '\u{1F36B}', 'Cars & Bikes': '\u{1F697}',
};

// Re-render every `ms` so countdowns tick. Returns Date.now().
export function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Stars({ value, size = 14 }) {
  return (
    <span className="stars" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} fill="currentColor" strokeWidth={0} className={i <= Math.round(value) ? '' : 'off'} />)}
    </span>
  );
}

export const Avatar = ({ name, red, className = '' }) => <span className={'avatar' + (red ? ' red' : '') + ' ' + className}>{(name || '?')[0].toUpperCase()}</span>;

export function PageHead({ title, onBack, right }) {
  return (
    <div className="pagehead">
      <button className="tb-btn" onClick={onBack} aria-label="Back"><ChevronLeft size={24} /></button>
      <h2>{title}</h2>
      <div>{right}</div>
    </div>
  );
}

export function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="empty">
      <span className="ei"><Icon size={32} /></span>
      <b>{title}</b>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Sheet({ title, onClose, children, footer }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        {!title && <button className="sheet-x" onClick={onClose} aria-label="Close"><X size={18} /></button>}
        {title && (
          <div className="sheet-head">
            <h3>{title}</h3>
            <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
          </div>
        )}
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

// Replaces window.confirm: a small in-app sheet.
export function Confirm({ title, text, ok = 'Confirm', onYes, onNo }) {
  return (
    <div className="scrim" style={{ alignItems: 'center', padding: 24 }} onClick={onNo}>
      <div className="sheet confirm" style={{ borderRadius: 14, maxWidth: 340 }} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="row2">
          <button className="btn btn-ghost" onClick={onNo}>Cancel</button>
          <button className="btn btn-accent" onClick={onYes}>{ok}</button>
        </div>
      </div>
    </div>
  );
}

// Share a lot: the phone's share sheet if there is one, otherwise copy the link.
export async function shareLot(a, toast) {
  const url = a.id ? `${SITE_URL}/?lot=${a.id}` : SITE_URL;
  const data = { title: a.title, text: `${a.title} on ShopOn`, url };
  try {
    if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) { await navigator.share(data); return; }
  } catch (e) {
    if (e?.name === 'AbortError') return;
  }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); }
  catch { toast(url); }
}

// Seller rating line used on cards and the product sheet
export const Rate = ({ r, n }) => (r ? <span className="rate"><Star size={12} fill="currentColor" strokeWidth={0} />{r.toFixed(1)}{n != null && <span className="muted" style={{ fontWeight: 400 }}>({n})</span>}</span> : null);

export { api };

// ShopOn's own mark: a shopping bag with a play button (shop + live).
export function Logo({ size = 40, className = '' }) {
  return (
    <svg className={'logo-svg ' + className} width={size} height={size} viewBox="0 0 1024 1024" role="img" aria-label="ShopOn">
      <defs><linearGradient id="lgR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffc83d"/><stop offset="0.35" stopColor="#ff5a4f"/><stop offset="1" stopColor="#f0267a"/></linearGradient><linearGradient id="lgF" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff3d6e"/><stop offset="1" stopColor="#e5117f"/></linearGradient></defs><rect x="0" y="0" width="1024" height="1024" rx="250" fill="url(#lgR)"/><rect x="48" y="48" width="928" height="928" rx="210" fill="#fff"/><rect x="150" y="190" width="724" height="644" rx="120" fill="url(#lgF)"/><path d="M400 462 C400 330 624 330 624 462" fill="none" stroke="#fff" strokeWidth="34" strokeLinecap="round"/><path d="M330 450 H694 a30 30 0 0 1 30 28 L744 740 a40 40 0 0 1 -40 42 H320 a40 40 0 0 1 -40 -42 L300 478 a30 30 0 0 1 30 -28Z" fill="#fff"/><path d="M460 540 L460 690 L596 615Z" fill="#f0267a" stroke="#f0267a" strokeWidth="34" strokeLinejoin="round"/>
    </svg>
  );
}

// Genie: our own magic-lamp badge. "pink" = white lamp on a pink disc; "light" = pink lamp on a white disc (for pink backgrounds).
export function GenieIcon({ size = 28, variant = 'pink' }) {
  const bg = variant === 'light' ? '#ffffff' : '#e0245e';
  const fg = variant === 'light' ? '#e0245e' : '#ffffff';
  const spark = variant === 'light' ? '#f0a020' : '#ffd37a';
  return (
    <svg className="genie-ic" width={size} height={size} viewBox="0 0 124 124" aria-hidden="true" focusable="false">
      <circle cx="62" cy="62" r="62" fill={bg} />
      <g transform="translate(8,38) scale(0.76)">
        <path d="M40 84 L70 84 L76 94 L34 94 Z" fill={fg} />
        <path d="M14 46 L96 46 C96 66 80 82 55 82 C30 82 14 66 14 46 Z" fill={fg} />
        <path d="M92 50 C112 52 118 38 124 26 L129 29 C127 48 112 64 92 62 Z" fill={fg} />
        <path d="M16 52 C0 50 -2 70 20 68" fill="none" stroke={fg} strokeWidth="7" strokeLinecap="round" />
        <path d="M30 46 C30 32 80 32 80 46 Z" fill={fg} />
        <circle cx="55" cy="23" r="4.5" fill={fg} />
        <path d="M126 24 C138 12 116 6 126 -4" fill="none" stroke={spark} strokeWidth="6" strokeLinecap="round" />
        <path d="M126 -28 L128.6 -21 L135 -18.5 L128.6 -16 L126 -9 L123.4 -16 L117 -18.5 L123.4 -21 Z" fill={spark} />
      </g>
    </svg>
  );
}
