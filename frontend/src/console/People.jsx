import { useState } from 'react';
import { api } from '../api.js';
import { Page, Card, Stat, Badge, Btn, Tabs, SearchBox, Select, Dates, Table, Pager, Modal, ConfirmModal, Menu, Avatar, Thumb, Bars, OrderBadge, useList, useGet, useCx, fmt, dt, dd, oid } from './kit.jsx';

export function Dashboard() {
  const { go } = useCx();
  const { data: s } = useGet('/api/admin/dashboard');
  if (!s) return <Page title="Dashboard" sub="Loading..."><div className="cx-empty">Loading...</div></Page>;
  const o = s.open;
  return (
    <Page title="Dashboard" sub="Overview of ShopOn activity">
      <div className="cx-stats">
        <Stat label="Total users" value={s.users.total} sub={`${s.users.newWeek} joined this week`} onClick={() => go('users')} />
        <Stat label="Live shows" value={s.shows.live} tone={s.shows.live ? 'a' : undefined} sub={`${s.shows.scheduled} scheduled · ${s.shows.total} total`} onClick={() => go('shows')} />
        <Stat label="Sales (paid)" value={fmt(s.orders.sales)} tone="ok" sub={`${fmt(s.orders.salesToday)} in the last 24 h`} onClick={() => go('revenue')} />
        <Stat label="Orders" value={s.orders.total} sub={`${s.orders.paid} paid · ${s.orders.pending} unpaid · ${s.orders.refunded} refunded`} onClick={() => go('orders')} />
      </div>
      <div className="cx-stats">
        <Stat label="Open disputes" value={o.disputes} tone={o.disputes ? 'bad' : undefined} onClick={() => go('disputes')} />
        <Stat label="Open reports" value={o.reports} tone={o.reports ? 'bad' : undefined} onClick={() => go('reports')} />
        <Stat label="New chat flags" value={o.flags} tone={o.flags ? 'warn' : undefined} onClick={() => go('flags')} />
        <Stat label="Orders to ship" value={o.needsShipping} tone={o.needsShipping ? 'warn' : undefined} onClick={() => go('shipments')} />
        <Stat label="Active listings" value={s.listings.auctions + s.listings.products} sub={`${s.listings.auctions} auctions · ${s.listings.products} products`} onClick={() => go('inventory')} />
        <Stat label="Bids placed" value={s.bids} />
      </div>
      <div className="cx-2">
        <Card title="Sales, last 7 days"><Bars days={s.days} /></Card>
        <Card title="Top sellers" sub="By paid sales">
          {!s.top.length ? <p className="mut">No sales yet.</p> : <ul className="cx-list">{s.top.map((t) => <li key={t.id}><Avatar name={t.username} /><div className="grow"><b>@{t.username}</b><span>{t.orders} {t.orders === 1 ? 'order' : 'orders'}</span></div><b className="num">{fmt(t.sales)}</b></li>)}</ul>}
        </Card>
      </div>
      <div className="cx-3">
        <Card title="Recent users"><ul className="cx-list">{s.recentUsers.map((u) => <li key={u.id}><Avatar name={u.username} /><div className="grow"><b>@{u.username}</b><span>{u.email}</span></div>{u.suspended ? <Badge tone="bad">Suspended</Badge> : <span className="mut">{dd(u.at)}</span>}</li>)}</ul></Card>
        <Card title="Recent shows"><ul className="cx-list">{!s.recentShows.length && <li className="mut">No shows yet.</li>}{s.recentShows.map((x) => <li key={x.id}><div className="grow"><b>{x.title || 'Untitled'}</b><span>@{x.host} · {dt(x.startsAt)}</span></div><Badge tone={x.status === 'live' ? 'bad' : x.status === 'scheduled' ? 'info' : ''}>{x.status}</Badge></li>)}</ul></Card>
        <Card title="Recent orders"><ul className="cx-list">{!s.recentOrders.length && <li className="mut">No orders yet.</li>}{s.recentOrders.map((x) => <li key={x.id}><div className="grow"><b>{x.title}</b><span>{oid(x.id)} · @{x.buyer}</span></div><div style={{ textAlign: 'right' }}><b className="num">{fmt(x.amount)}</b><div><OrderBadge s={x.state} /></div></div></li>)}</ul></Card>
      </div>
      <Card title="Admin activity" sub="Latest actions by admins">
        {!s.recent.length ? <p className="mut">Nothing yet.</p> : <ul className="cx-list">{s.recent.map((r, i) => <li key={i}><div className="grow"><b>{r.action}</b><span>{r.target}</span></div><span className="mut">@{r.admin || 'admin'} · {dt(r.at)}</span></li>)}</ul>}
      </Card>
    </Page>
  );
}

function UserDetail({ id, onClose, onChanged }) {
  const { toast } = useCx();
  const { data: u, reload } = useGet(`/api/admin/c/users/${id}`);
  const [ask, setAsk] = useState(false);
  if (!u) return <Modal title="User" onClose={onClose}>Loading...</Modal>;
  const sus = async () => { try { await api.post(`/api/admin/users/${u.id}/suspend`, { on: !u.suspended }); toast(u.suspended ? 'User reinstated' : 'User suspended'); reload(); onChanged(); } catch (e) { toast(e.message); throw e; } };
  const st = u.stats;
  return (
    <Modal wide title={`@${u.username}`} onClose={onClose} footer={!u.admin && <Btn kind={u.suspended ? 'pri' : 'bad'} onClick={() => setAsk(true)}>{u.suspended ? 'Reinstate user' : 'Suspend user'}</Btn>}>
      <dl className="cx-kv"><dt>Email</dt><dd>{u.email}</dd><dt>Joined</dt><dd>{dt(u.at)}</dd><dt>Status</dt><dd>{u.suspended ? <Badge tone="bad">Suspended</Badge> : u.admin ? <Badge tone="pink">Admin</Badge> : <Badge tone="ok">Active</Badge>}</dd>
        <dt>Default address</dt><dd>{u.address ? `${u.address.name}, ${u.address.line1}${u.address.line2 ? ', ' + u.address.line2 : ''}, ${u.address.city}, ${u.address.state} ${u.address.pincode} · ${u.address.phone}` : 'None saved'}</dd></dl>
      <div className="cx-stats">
        <Stat label="Orders bought" value={st.bought} sub={fmt(st.spent) + ' spent'} /><Stat label="Items sold" value={st.sold} sub={fmt(st.earned) + ' earned'} /><Stat label="Listings" value={st.listings} sub={st.shows + ' shows'} /><Stat label="Bids" value={st.bids} /><Stat label="Reports against" value={st.reportsAgainst} tone={st.reportsAgainst ? 'bad' : undefined} />
      </div>
      <div className="cx-2">
        <div><h4 style={{ margin: '0 0 6px' }}>Recent orders</h4>{!u.orders.length ? <p className="mut">None</p> : <ul className="cx-list">{u.orders.map((o) => <li key={o.id}><div className="grow"><b>{o.title}</b><span>{oid(o.id)} · {dd(o.at)}</span></div><OrderBadge s={o.state} /><b className="num">{fmt(o.amount)}</b></li>)}</ul>}</div>
        <div><h4 style={{ margin: '0 0 6px' }}>Recent listings</h4>{!u.listings.length ? <p className="mut">None</p> : <ul className="cx-list">{u.listings.map((l) => <li key={l.id}><div className="grow"><b>{l.title}</b><span>{l.kind === 'fixed' ? 'Buy now' : 'Auction'}</span></div><Badge tone={l.removed ? 'bad' : l.status === 'active' ? 'ok' : ''}>{l.removed ? 'Removed' : l.status}</Badge></li>)}</ul>}</div>
      </div>
      {ask && <ConfirmModal danger={!u.suspended} title={u.suspended ? 'Reinstate user?' : 'Suspend user?'} ok={u.suspended ? 'Reinstate' : 'Suspend'} text={u.suspended ? `@${u.username} will be able to sign in again.` : `@${u.username} is signed out, can’t sign in, and their live lots and shows come down.`} onYes={sus} onClose={() => setAsk(false)} />}
    </Modal>
  );
}

export function Users() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/users', { sort: 'new' });
  const [view, setView] = useState(null), [ask, setAsk] = useState(null);
  const d = L.data;
  const sus = async (u) => { try { await api.post(`/api/admin/users/${u.id}/suspend`, { on: !u.suspended }); toast(u.suspended ? 'User reinstated' : 'User suspended'); L.reload(); } catch (e) { toast(e.message); throw e; } };
  return (
    <Page title="Users" sub="Everyone who has signed up. Every account can buy and sell.">
      <div className="cx-stats"><Stat label="All users" value={d?.counts.all ?? '-'} /><Stat label="Suspended" value={d?.counts.suspended ?? '-'} tone={d?.counts.suspended ? 'bad' : undefined} /></div>
      <Card>
        <div className="cx-bar">
          <SearchBox placeholder="Search by username or email..." value={L.f.q} onChange={(q) => L.set({ q })} />
          <Select label="Status" value={L.f.status} onChange={(status) => L.set({ status })} options={[['', 'All statuses'], ['active', 'Active'], ['suspended', 'Suspended']]} />
          <Select label="Sort" value={L.f.sort} onChange={(sort) => L.set({ sort })} options={[['new', 'Newest first'], ['old', 'Oldest first'], ['name', 'Name A-Z']]} />
          <Dates f={L.f} set={L.set} />
        </div>
        {L.err && <div className="cx-err">{L.err}</div>}
        <Table busy={L.busy} rows={d?.rows} onRow={(u) => setView(u.id)} cols={[
          { h: 'User', r: (u) => <div className="cx-cell"><Avatar name={u.username} /><div><div className="t">@{u.username} {u.admin && <Badge tone="pink">Admin</Badge>}</div><div className="s">{u.email}</div></div></div> },
          { h: 'Joined', r: (u) => dd(u.at) }, { h: 'Orders', r: (u) => u.bought }, { h: 'Listings', r: (u) => u.listings }, { h: 'Sales', r: (u) => <span className="num">{fmt(u.sales)}</span> },
          { h: 'Status', r: (u) => (u.suspended ? <Badge tone="bad">Suspended</Badge> : <Badge tone="ok">Active</Badge>) },
          { h: 'Actions', stop: true, r: (u) => <Menu items={[['View details', () => setView(u.id)], !u.admin && [u.suspended ? 'Reinstate' : 'Suspend', () => setAsk(u), !u.suspended]]} /> },
        ]} />
        <Pager data={d} onPage={L.page} noun="users" />
      </Card>
      {view && <UserDetail id={view} onClose={() => setView(null)} onChanged={L.reload} />}
      {ask && <ConfirmModal danger={!ask.suspended} title={ask.suspended ? 'Reinstate user?' : 'Suspend user?'} ok={ask.suspended ? 'Reinstate' : 'Suspend'} text={ask.suspended ? `@${ask.username} will be able to sign in again.` : `@${ask.username} is signed out and their live lots and shows come down.`} onYes={() => sus(ask)} onClose={() => setAsk(null)} />}
    </Page>
  );
}

export function Inventory() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/inventory', { status: 'active' });
  const cats = useGet('/api/categories').data?.categories || [];
  const [ask, setAsk] = useState(null);
  const d = L.data;
  const down = async (a) => { try { await api.post(`/api/admin/auctions/${a.id}/takedown`); toast('Listing taken down'); L.reload(); } catch (e) { toast(e.message); throw e; } };
  const c = d?.counts;
  return (
    <Page title="Inventory" sub="Every product and auction on the platform">
      <div className="cx-stats"><Stat label="All listings" value={c?.all ?? '-'} /><Stat label="Active now" value={c?.active ?? '-'} tone="ok" /><Stat label="Taken down" value={c?.removed ?? '-'} tone={c?.removed ? 'bad' : undefined} /><Stat label="Categories used" value={c?.categories ?? '-'} /></div>
      <Card title="All products" sub="View and manage all listings">
        <Tabs value={L.f.status || ''} onChange={(status) => L.set({ status })} items={[['active', 'Active'], ['ended', 'Ended'], ['removed', 'Taken down'], ['', 'All']]} />
        <div className="cx-bar">
          <SearchBox placeholder="Search by title or seller..." value={L.f.q} onChange={(q) => L.set({ q })} />
          <Select label="Type" value={L.f.type} onChange={(type) => L.set({ type })} options={[['', 'All types'], ['auction', 'Auction'], ['fixed', 'Buy now']]} />
          <Select label="Category" value={L.f.category} onChange={(category) => L.set({ category })} options={[['', 'All categories'], ...cats.map((x) => [x, x])]} />
        </div>
        {L.err && <div className="cx-err">{L.err}</div>}
        <Table busy={L.busy} rows={d?.rows} cols={[
          { h: 'Product', r: (a) => <div className="cx-cell"><Thumb url={a.image_url} emoji={a.emoji} /><div><div className="t">{a.title}</div><div className="s">#{a.id}{a.showId ? ' · in a show' : ''}</div></div></div> },
          { h: 'Owner', r: (a) => '@' + a.seller }, { h: 'Category', r: (a) => a.category },
          { h: 'Type', r: (a) => <Badge tone={a.kind === 'fixed' ? '' : 'pink'}>{a.kind === 'fixed' ? 'Buy now' : 'Auction'}</Badge> },
          { h: 'Price', r: (a) => <span className="num">{fmt(a.price)}</span> },
          { h: 'Stock / bids', r: (a) => (a.kind === 'fixed' ? `${a.stock ?? 0} in stock` : `${a.bids} bids`) },
          { h: 'Status', r: (a) => (a.removed ? <Badge tone="bad">Taken down</Badge> : a.status === 'active' ? <Badge tone="ok">Active</Badge> : <Badge>Ended</Badge>) },
          { h: 'Actions', stop: true, r: (a) => <Menu items={[['Open in app', () => window.open(`/?lot=${a.id}`, '_blank')], !a.removed && a.status === 'active' && ['Take down', () => setAsk(a), true]]} /> },
        ]} />
        <Pager data={d} onPage={L.page} noun="listings" />
      </Card>
      {ask && <ConfirmModal danger title="Take down this listing?" ok="Take down" text={`“${ask.title}” by @${ask.seller} is hidden, bidding stops, and no order is created.`} onYes={() => down(ask)} onClose={() => setAsk(null)} />}
    </Page>
  );
}
