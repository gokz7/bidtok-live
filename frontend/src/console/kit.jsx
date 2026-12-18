import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Search, X, ChevronLeft, ChevronRight, MoreVertical } from 'lucide-react';
import { api, mediaUrl } from '../api.js';

export const Ctx = createContext(null);
export const useCx = () => useContext(Ctx);
export const fmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
export const dt = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
export const dd = (t) => (t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const oid = (id) => '#' + String(id).padStart(4, '0');

const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

// Paged list with filters: `f` holds the filters, set() changes them and goes back to page 1.
export function useList(path, init = {}) {
  const [f, setF] = useState({ page: 1, ...init });
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(true);
  const seq = useRef(0);
  const key = JSON.stringify(f);
  const load = useCallback(async () => {
    const n = ++seq.current; setBusy(true);
    try { const d = await api.get(`${path}?${qs(JSON.parse(key))}`); if (n === seq.current) { setData(d); setErr(''); } }
    catch (e) { if (n === seq.current) setErr(e.message); }
    finally { if (n === seq.current) setBusy(false); }
  }, [path, key]);
  useEffect(() => { load(); }, [load]);
  const set = (patch) => setF((x) => ({ ...x, page: 1, ...patch }));
  return { f, set, page: (p) => setF((x) => ({ ...x, page: p })), data, err, busy, reload: load };
}
export function useGet(path) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => api.get(path).then((d) => { setData(d); setErr(''); }).catch((e) => setErr(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return { data, err, reload: load };
}

export function Page({ title, sub, actions, children }) {
  return (
    <div className="cx-page">
      <div className="cx-h"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="sp" />{actions}</div>
      {children}
    </div>
  );
}
export const Card = ({ title, sub, children, style, actions }) => <div className="cx-card" style={style}>{title && (actions ? <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}><h3 style={{ margin: 0 }}>{title}</h3><span style={{ flex: 1 }} />{actions}</div> : <h3>{title}</h3>)}{sub && <p className="sub">{sub}</p>}{children}</div>;
export const Stat = ({ label, value, sub, tone, onClick }) => <div className={'cx-stat' + (tone ? ' t-' + tone : '') + (onClick ? ' click' : '')} onClick={onClick}><span>{label}</span><b className="num">{value}</b>{sub && <i>{sub}</i>}</div>;
export const Badge = ({ tone, children }) => <span className={'cx-badge' + (tone ? ' ' + tone : '')}>{children}</span>;
export const Empty = ({ title, text }) => <div className="cx-empty"><b>{title}</b>{text}</div>;
export const Btn = ({ kind, sm, children, ...p }) => <button type="button" className={'cx-btn' + (kind ? ' ' + kind : '') + (sm ? ' sm' : '')} {...p}>{children}</button>;

export function Tabs({ value, onChange, items }) {
  return <div className="cx-tabs">{items.map(([k, l, c]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}{c != null && <span className="c">{c}</span>}</button>)}</div>;
}
export function SearchBox({ value, onChange, placeholder = 'Search...' }) {
  const [v, setV] = useState(value || '');
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } const t = setTimeout(() => onChange(v), 300); return () => clearTimeout(t); }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="cx-search grow"><Search size={17} /><input className="cx-in" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} /></div>;
}
export const Select = ({ value, onChange, options, label }) => (
  <select className="cx-in" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={label}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
);
export function Dates({ f, set }) {
  return <>
    <input className="cx-in" type="date" value={f.from || ''} onChange={(e) => set({ from: e.target.value })} aria-label="From date" title="From date" />
    <input className="cx-in" type="date" value={f.to || ''} onChange={(e) => set({ to: e.target.value })} aria-label="To date" title="To date" />
  </>;
}

export function Table({ cols, rows, empty, onRow, busy }) {
  if (!rows) return <div className="cx-empty">Loading...</div>;
  if (!rows.length) return empty || <Empty title="Nothing here" text="No results for these filters." />;
  return (
    <div className="cx-wrap" style={{ opacity: busy ? 0.6 : 1 }}>
      <table className="cx-table">
        <thead><tr>{cols.map((c) => <th key={c.h} style={c.w ? { width: c.w } : undefined}>{c.h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.key ?? r.id ?? i} className={onRow ? 'click' : ''} onClick={onRow ? () => onRow(r) : undefined}>{cols.map((c) => <td key={c.h} onClick={c.stop ? (e) => e.stopPropagation() : undefined}>{c.r(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
export function Pager({ data, onPage, noun = 'results' }) {
  if (!data || !data.total) return null;
  const from = (data.page - 1) * data.per + 1, to = Math.min(data.total, data.page * data.per);
  return (
    <div className="cx-pg">
      <span>Showing {from}-{to} of {data.total} {noun}</span>
      <div className="btns">
        <Btn sm disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft size={15} /> Previous</Btn>
        <span>Page {data.page} of {data.pages}</span>
        <Btn sm disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)}>Next <ChevronRight size={15} /></Btn>
      </div>
    </div>
  );
}
export function Modal({ title, onClose, wide, children, footer }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="cx-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'cx-modal' + (wide ? ' wide' : '')} role="dialog" aria-label={title}>
        <header><h3>{title}</h3><button className="cx-x" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        <div className="bd">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}
export function ConfirmModal({ title, text, ok = 'Confirm', danger, onYes, onClose }) {
  const [busy, setBusy] = useState(false);
  return <Modal title={title} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind={danger ? 'bad' : 'pri'} disabled={busy} onClick={async () => { setBusy(true); try { await onYes(); onClose(); } finally { setBusy(false); } }}>{busy ? 'Working...' : ok}</Btn></>}><p style={{ margin: 0, fontSize: 15 }}>{text}</p></Modal>;
}
export function Menu({ items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (!open) return; const h = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, [open]);
  const list = items.filter(Boolean);
  if (!list.length) return null;
  return (
    <span className="cx-menu" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button className="cx-x" aria-label="Actions" onClick={() => setOpen(!open)}><MoreVertical size={18} /></button>
      {open && <div className="pop">{list.map(([l, fn, bad]) => <button key={l} className={bad ? 'bad' : ''} onClick={() => { setOpen(false); fn(); }}>{l}</button>)}</div>}
    </span>
  );
}
export const Toggle = ({ on, onChange, label, sub }) => (
  <div className="cx-tgl"><button className={'cx-sw' + (on ? ' on' : '')} onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label} /><div><b>{label}</b>{sub && <div className="mut" style={{ fontSize: 13 }}>{sub}</div>}</div></div>
);
export const Avatar = ({ name }) => <span className="cx-mini-av">{(name || '?')[0].toUpperCase()}</span>;
export function Thumb({ url, emoji }) {
  const src = url ? mediaUrl(url) : '';
  return <span className="cx-thumb">{src ? <img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : emoji || '\u{1F4E6}'}</span>;
}
export function Bars({ days, pick = 'sales', money = true }) {
  const max = Math.max(1, ...days.map((d) => d[pick]));
  return <div className="cx-chart">{days.map((d, i) => <div className="col" key={i} title={`${d.label}: ${money ? fmt(d[pick]) : d[pick]}`}><div className={'bar' + (d[pick] ? '' : ' z')} style={{ height: Math.max(3, (d[pick] / max) * 130) }} /><span className="lb">{d.label}</span></div>)}</div>;
}
export const ORDER_TONE = { pending: ['Pending payment', 'warn'], paid: ['Paid', 'info'], shipped: ['Shipped', 'pink'], delivered: ['Delivered', 'ok'], refunded: ['Refunded', 'bad'] };
export const OrderBadge = ({ s }) => { const [l, t] = ORDER_TONE[s] || [s, '']; return <Badge tone={t}>{l}</Badge>; };
