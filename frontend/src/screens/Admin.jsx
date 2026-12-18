import { useCallback, useEffect, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import { api } from '../api.js';
import { PageHead, money } from '../ui.jsx';

const TABS = [['overview', 'Overview'], ['users', 'Users'], ['shows', 'Shows'], ['listings', 'Listings'], ['orders', 'Orders']];
const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
const day = (t) => (t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' }) : '—');

function Stat({ label, value, sub }) {
  return <div className="ad-stat"><b>{value}</b><span>{label}</span>{sub && <i>{sub}</i>}</div>;
}

// Two-step button: first tap asks, second tap does it. The "armed" key lives in the parent, so a list refresh can't un-arm it.
function Confirm({ id, armed, setArmed, label, ask, danger, onYes, busy }) {
  const arm = armed === id;
  return (
    <button className={'ad-btn' + (danger ? ' danger' : '') + (arm ? ' arm' : '')} disabled={busy}
      onClick={() => (arm ? (setArmed(null), onYes()) : setArmed(id))}>
      {arm ? ask : label}
    </button>
  );
}

// Bulk clear: the admin has to type REMOVE ALL, so it can't happen by a stray tap.
function ClearAll({ onGo, busy }) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState('');
  if (!open) return <button className="ad-btn danger" style={{ marginBottom: 10 }} onClick={() => setOpen(true)}>Remove all listings and shows</button>;
  return (
    <div className="ad-card">
      <div className="ad-sub">This takes down every active listing and ends every live or scheduled show. Type <b>REMOVE ALL</b> to confirm.</div>
      <input className="input" value={t} onChange={(e) => setT(e.target.value)} placeholder="REMOVE ALL" autoCapitalize="characters" style={{ margin: '8px 0' }} />
      <button className="ad-btn danger arm" disabled={busy || t.trim() !== 'REMOVE ALL'} style={{ opacity: t.trim() === 'REMOVE ALL' ? 1 : 0.45 }} onClick={() => { setOpen(false); setT(''); onGo(); }}>Remove everything</button>{' '}
      <button className="ad-btn" onClick={() => { setOpen(false); setT(''); }}>Cancel</button>
    </div>
  );
}

function Overview({ s }) {
  const max = Math.max(1, ...s.days.map((d) => d.sales));
  return (
    <>
      <div className="ad-grid">
        <Stat label="Total users" value={s.users.total} sub={`+${s.users.newWeek} this week`} />
        <Stat label="Users who sell" value={s.users.sellers} />
        <Stat label="Users who buy" value={s.users.buyers} />
        <Stat label="Suspended" value={s.users.suspended} />
        <Stat label="Live shows" value={s.shows.live} sub={`${s.shows.scheduled} scheduled`} />
        <Stat label="Active auctions" value={s.listings.auctions} />
        <Stat label="Products on sale" value={s.listings.products} />
        <Stat label="Bids placed" value={s.bids} />
        <Stat label="Orders" value={s.orders.total} sub={`${s.orders.paid} paid · ${s.orders.pending} unpaid`} />
        <Stat label="Sales today" value={money(s.orders.salesToday)} />
        <Stat label="Total sales" value={money(s.orders.sales)} />
        <Stat label="All listings ever" value={s.listings.total} />
      </div>
      <h3 className="ad-h">Sales, last 7 days</h3>
      <div className="ad-bars">
        {s.days.map((d, i) => (
          <div key={i} title={`${d.orders} orders`}>
            <span style={{ height: Math.max(3, (d.sales / max) * 90) + 'px' }} />
            <small>{d.label}</small>
          </div>
        ))}
      </div>
      <h3 className="ad-h">Top sellers</h3>
      {s.top.length === 0 ? <p className="ad-none">No paid orders yet.</p> : s.top.map((t, i) => (
        <div className="ad-row" key={t.id}><div className="ad-main"><b>{i + 1}. @{t.username}</b><span>{t.orders} orders</span></div><b>{money(t.sales)}</b></div>
      ))}
      <h3 className="ad-h">Recent admin actions</h3>
      {s.recent.length === 0 ? <p className="ad-none">Nothing yet.</p> : s.recent.map((r, i) => (
        <div className="ad-row" key={i}><div className="ad-main"><b>{r.action}</b><span>{r.target} · by @{r.admin}</span></div><small>{when(r.at)}</small></div>
      ))}
    </>
  );
}

export default function Admin({ onBack, toast }) {
  const [tab, setTab] = useState('overview');
  const [q, setQ] = useState('');
  const [ostatus, setOstatus] = useState('all');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      if (tab === 'overview') setData(await api.get('/api/admin/stats'));
      else if (tab === 'orders') setData(await api.get(`/api/admin/orders?status=${ostatus}`));
      else setData(await api.get(`/api/admin/${tab}?q=${encodeURIComponent(q)}`));
    } catch (e) { setErr(e.message); setData(null); }
  }, [tab, q, ostatus]);

  useEffect(() => { setData(null); const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load]);

  const act = async (fn, ok) => {
    setBusy(true);
    try { await fn(); toast(ok); await load(); } catch (e) { toast(e.message); }
    setBusy(false);
  };

  return (
    <div className="page admin">
      <PageHead title="Admin panel" onBack={onBack} right={<ShieldCheck size={20} />} />
      <a className="ad-btn" style={{ display: 'block', textAlign: 'center', margin: '0 0 10px', textDecoration: 'none' }} href="/admin" target="_blank" rel="noreferrer">Open the full desktop admin console</a>
      <div className="ad-tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setQ(''); setArmed(null); }}>{l}</button>)}</div>
      {['users', 'shows', 'listings'].includes(tab) && (
        <label className="ad-search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'users' ? 'Search name or email' : tab === 'shows' ? 'Search show or seller' : 'Search item or seller'} /></label>
      )}
      {tab === 'orders' && (
        <div className="ad-chips">{[['all', 'All'], ['paid', 'Paid'], ['pending', 'Unpaid']].map(([k, l]) => <button key={k} className={ostatus === k ? 'on' : ''} onClick={() => setOstatus(k)}>{l}</button>)}</div>
      )}
      <div className="ad-body">
        {err && <p className="ad-err">{err}</p>}
        {!data && !err && <p className="ad-none">Loading…</p>}
        {data && tab === 'overview' && data.days && <Overview s={data} />}
        {tab === 'users' && Array.isArray(data?.users) && data.users.map((u) => (
          <div className="ad-card" key={u.id}>
            <div className="ad-line"><b>@{u.username}</b>
              {u.admin && <span className="ad-tag adm">admin</span>}
              {u.suspended && <span className="ad-tag sus">suspended</span>}
            </div>
            <div className="ad-sub">{u.email}</div>
            <div className="ad-sub">Joined {day(u.at)} · {u.bought} orders placed{` · ${u.listings} listings · ${money(u.sales)} sold`}</div>
            {!u.admin && (u.suspended
              ? <Confirm id={`u${u.id}`} armed={armed} setArmed={setArmed} label="Reinstate" ask="Tap again to reinstate" busy={busy} onYes={() => act(() => api.post(`/api/admin/users/${u.id}/suspend`, { on: false }), 'Reinstated')} />
              : <Confirm id={`u${u.id}`} armed={armed} setArmed={setArmed} danger label="Suspend" ask="Tap again to suspend" busy={busy} onYes={() => act(() => api.post(`/api/admin/users/${u.id}/suspend`, { on: true }), 'Suspended')} />)}
          </div>
        ))}
        {tab === 'shows' && Array.isArray(data?.shows) && (data.shows.length === 0 ? <p className="ad-none">No shows found.</p> : data.shows.map((s) => (
          <div className="ad-card" key={s.id}>
            <div className="ad-line"><b>{s.title}</b><span className={'ad-tag ' + s.status}>{s.status}</span></div>
            <div className="ad-sub">@{s.seller} · {s.category} · {s.items} items · {when(s.startsAt)}</div>
            {['live', 'scheduled'].includes(s.status) && <Confirm id={`s${s.id}`} armed={armed} setArmed={setArmed} danger label="Take down" ask="Tap again to take down" busy={busy} onYes={() => act(() => api.post(`/api/admin/shows/${s.id}/takedown`), 'Show taken down')} />}
          </div>
        )))}
        {tab === 'listings' && Array.isArray(data?.listings) && data.listings.length > 0 && <ClearAll busy={busy} onGo={() => act(() => api.post('/api/admin/clear', { confirm: 'REMOVE ALL' }), 'Everything removed')} />}
        {tab === 'listings' && Array.isArray(data?.listings) && (data.listings.length === 0 ? <p className="ad-none">No listings found.</p> : data.listings.map((l) => (
          <div className="ad-card" key={l.id}>
            <div className="ad-line"><b>{l.title}</b><span className={'ad-tag ' + (l.removed ? 'sus' : l.status)}>{l.removed ? 'removed' : l.status}</span></div>
            <div className="ad-sub">@{l.seller} · {l.kind === 'fixed' ? 'Buy now' : 'Auction'} · {money(l.price)} · {l.bids} bids</div>
            {!l.removed && <Confirm id={`l${l.id}`} armed={armed} setArmed={setArmed} danger label="Take down" ask="Tap again to take down" busy={busy} onYes={() => act(() => api.post(`/api/admin/auctions/${l.id}/takedown`), 'Listing taken down')} />}
          </div>
        )))}
        {tab === 'orders' && Array.isArray(data?.orders) && (data.orders.length === 0 ? <p className="ad-none">No orders.</p> : data.orders.map((o) => (
          <div className="ad-row" key={o.id}>
            <div className="ad-main"><b>{o.title}</b><span>@{o.buyer} bought from @{o.seller} · {o.status.replace('_', ' ')}</span></div>
            <div className="ad-amt"><b>{money(o.amount)}</b><small>{day(o.at)}</small></div>
          </div>
        )))}
      </div>
    </div>
  );
}
