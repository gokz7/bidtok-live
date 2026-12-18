import { useState } from 'react';
import { api } from '../api.js';
import { Page, Card, Stat, Badge, Btn, Tabs, SearchBox, Dates, Table, Pager, Modal, ConfirmModal, Menu, Thumb, Bars, OrderBadge, useList, useGet, useCx, fmt, dt, dd, oid } from './kit.jsx';

// run an order action, then refresh the list
function useOrderActions(reload) {
  const { toast } = useCx();
  return async (id, what, ok) => { try { await api.post(`/api/admin/c/orders/${id}/${what}`); toast(ok); reload(); } catch (e) { toast(e.message); throw e; } };
}

function OrderDetail({ id, onClose, onChanged }) {
  const { data: o, reload } = useGet(`/api/admin/c/orders/${id}`);
  const { go } = useCx();
  const act = useOrderActions(() => { reload(); onChanged(); });
  const [ask, setAsk] = useState(false);
  if (!o) return <Modal title="Order" onClose={onClose}>Loading...</Modal>;
  const paid = o.state !== 'pending';
  const steps = [['Order placed', o.at], ['Payment received', paid ? o.paidAt || o.at : null], ['Shipped', o.shippedAt], ['Delivered', o.deliveredAt], ['Refunded', o.refundedAt]].filter((x) => x[0] !== 'Refunded' || x[1]);
  return (
    <Modal wide title={`Order ${oid(o.id)}`} onClose={onClose} footer={<>
      {o.state === 'paid' && <Btn kind="pri" onClick={() => act(o.id, 'ship', 'Marked as shipped')}>Mark shipped</Btn>}
      {o.state === 'shipped' && <Btn kind="pri" onClick={() => act(o.id, 'deliver', 'Marked as delivered')}>Mark delivered</Btn>}
      {paid && o.state !== 'refunded' && <Btn kind="bad" onClick={() => setAsk(true)}>Refund {fmt(o.amount)}</Btn>}
    </>}>
      <div className="cx-2">
        <div>
          <div className="cx-cell" style={{ marginBottom: 14 }}><Thumb url={o.imageUrl} /><div><div className="t" style={{ fontSize: 16 }}>{o.title}</div><div className="s">Qty {o.qty} · {o.kind === 'fixed' ? 'Buy now' : 'Auction win'}</div></div></div>
          <dl className="cx-kv"><dt>Status</dt><dd><OrderBadge s={o.state} /></dd><dt>Buyer</dt><dd>@{o.buyer}</dd><dt>Seller</dt><dd>@{o.seller}</dd><dt>Placed</dt><dd>{dt(o.at)}</dd><dt>Payment</dt><dd>{!paid ? 'Not paid yet' : o.simulated ? 'Demo payment' : o.paymentRef || 'Paid'}</dd></dl>
          <h4 style={{ margin: '0 0 8px' }}>Money</h4>
          <dl className="cx-kv"><dt>Order total</dt><dd className="num">{fmt(o.amount)}</dd><dt>Platform fee</dt><dd className="num">{paid ? fmt(o.fee) : '—'}</dd><dt>Seller payout</dt><dd className="num">{paid ? fmt(o.payout) : '—'}</dd></dl>
        </div>
        <div>
          <h4 style={{ margin: '0 0 8px' }}>Ship to</h4>
          {o.shipTo ? <p style={{ margin: '0 0 16px', lineHeight: 1.6 }}><b>{o.shipTo.name}</b><br />{o.shipTo.line1}{o.shipTo.line2 ? ', ' + o.shipTo.line2 : ''}<br />{o.shipTo.city}, {o.shipTo.state} {o.shipTo.pincode}<br />{o.shipTo.phone}</p> : <p className="mut" style={{ margin: '0 0 16px' }}>No address yet (added when the buyer pays).</p>}
          <h4 style={{ margin: '0 0 8px' }}>Timeline</h4>
          <div className="cx-tl">{steps.map(([l, t]) => <div key={l} className={t ? 'd' : ''}><i />{l}{t ? ' · ' + dt(t) : ''}</div>)}</div>
          {o.disputes.length > 0 && <><h4 style={{ margin: '16px 0 8px' }}>Disputes</h4>{o.disputes.map((d) => <p key={d.id} style={{ margin: '0 0 4px' }}><Badge tone={d.status === 'open' ? 'warn' : d.status === 'refunded' ? 'bad' : ''}>{d.status}</Badge> {d.reason} · {dd(d.at)} <button className="cx-btn sm" onClick={() => { onClose(); go('disputes'); }}>Open disputes</button></p>)}</>}
        </div>
      </div>
      {ask && <ConfirmModal danger title="Refund this order?" ok={`Refund ${fmt(o.amount)}`} text={`${fmt(o.amount)} goes back to @${o.buyer}.${o.kind === 'fixed' ? ' The stock is returned to the product.' : ''} This can’t be undone.`} onYes={() => act(o.id, 'refund', 'Order refunded')} onClose={() => setAsk(false)} />}
    </Modal>
  );
}

export function Orders() {
  const L = useList('/api/admin/c/orders');
  const act = useOrderActions(L.reload);
  const [view, setView] = useState(null), [ask, setAsk] = useState(null);
  const d = L.data, c = d?.counts || {};
  const total = Object.values(c).reduce((s, x) => s + x, 0);
  return (
    <Page title="Orders Management" sub="Every order, from auction wins to buy-now purchases">
      <Card>
        <Tabs value={L.f.status || ''} onChange={(status) => L.set({ status })} items={[['', 'All', total], ['pending', 'Pending payment', c.pending || 0], ['paid', 'Paid', c.paid || 0], ['shipped', 'Shipped', c.shipped || 0], ['delivered', 'Delivered', c.delivered || 0], ['refunded', 'Refunded', c.refunded || 0]]} />
        <div className="cx-bar"><SearchBox placeholder="Search by order #, product, buyer or seller..." value={L.f.q} onChange={(q) => L.set({ q })} /><Dates f={L.f} set={L.set} /></div>
        {L.err && <div className="cx-err">{L.err}</div>}
        <Table busy={L.busy} rows={d?.rows} onRow={(o) => setView(o.id)} cols={[
          { h: 'Order', r: (o) => <b>{oid(o.id)}</b> },
          { h: 'Product', r: (o) => <div className="cx-cell"><Thumb url={o.imageUrl} /><div><div className="t">{o.title}</div><div className="s">Qty {o.qty}</div></div></div> },
          { h: 'Buyer', r: (o) => '@' + o.buyer }, { h: 'Seller', r: (o) => '@' + o.seller },
          { h: 'Amount', r: (o) => <span className="num">{fmt(o.amount)}</span> }, { h: 'Status', r: (o) => <OrderBadge s={o.state} /> }, { h: 'Date', r: (o) => dd(o.at) },
          { h: 'Actions', stop: true, r: (o) => <Menu items={[['View details', () => setView(o.id)], o.state === 'paid' && ['Mark shipped', () => act(o.id, 'ship', 'Marked as shipped')], o.state === 'shipped' && ['Mark delivered', () => act(o.id, 'deliver', 'Marked as delivered')], ['paid', 'shipped', 'delivered'].includes(o.state) && ['Refund', () => setAsk(o), true]]} /> },
        ]} />
        <Pager data={d} onPage={L.page} noun="orders" />
      </Card>
      {view && <OrderDetail id={view} onClose={() => setView(null)} onChanged={L.reload} />}
      {ask && <ConfirmModal danger title="Refund this order?" ok={`Refund ${fmt(ask.amount)}`} text={`${fmt(ask.amount)} goes back to @${ask.buyer}. This can’t be undone.`} onYes={() => act(ask.id, 'refund', 'Order refunded')} onClose={() => setAsk(null)} />}
    </Page>
  );
}

const SHIP = { needs_address: ['Needs address', 'warn'], processing: ['Processing', 'info'], shipped: ['Shipped', 'pink'], delivered: ['Delivered', 'ok'] };
export function Shipments() {
  const L = useList('/api/admin/c/shipments', { status: 'processing' });
  const act = useOrderActions(L.reload);
  const d = L.data, c = d?.counts || {};
  return (
    <Page title="Shipments" sub="Paid orders on their way to buyers. Refunded and unpaid orders are not listed.">
      <div className="cx-stats"><Stat label="Needs address" value={c.needs_address || 0} tone={c.needs_address ? 'warn' : undefined} /><Stat label="Processing" value={c.processing || 0} /><Stat label="Shipped" value={c.shipped || 0} /><Stat label="Delivered" value={c.delivered || 0} tone="ok" /></div>
      <Card>
        <Tabs value={L.f.status || ''} onChange={(status) => L.set({ status })} items={[['', 'All'], ['needs_address', 'Needs address'], ['processing', 'Processing'], ['shipped', 'Shipped'], ['delivered', 'Delivered']]} />
        <div className="cx-bar"><SearchBox placeholder="Search by product, buyer or seller..." value={L.f.q} onChange={(q) => L.set({ q })} /></div>
        <Table busy={L.busy} rows={d?.rows} cols={[
          { h: 'Customer', r: (s) => <div><b>@{s.buyer}</b><div className="mut" style={{ fontSize: 12 }}>{s.to ? s.to.name + ' · ' + s.to.phone : '—'}</div></div> },
          { h: 'Item', r: (s) => <div><div className="t" style={{ fontWeight: 600 }}>{s.title}</div><div className="mut" style={{ fontSize: 12 }}>{oid(s.id)} · Qty {s.qty} · from @{s.seller}</div></div> },
          { h: 'Ship to', r: (s) => s.to ? <span>{s.to.line1}, {s.city}</span> : <span className="mut">No address</span> },
          { h: 'Order date', r: (s) => dd(s.at) }, { h: 'Total', r: (s) => <span className="num">{fmt(s.amount)}</span> },
          { h: 'Status', r: (s) => { const [l, t] = SHIP[s.ship] || [s.ship, '']; return <Badge tone={t}>{l}</Badge>; } },
          { h: 'Actions', stop: true, r: (s) => s.ship === 'shipped' ? <Btn sm onClick={() => act(s.id, 'deliver', 'Marked as delivered')}>Mark delivered</Btn> : s.ship === 'delivered' ? <span className="mut">Done</span> : <Btn sm kind="pri" onClick={() => act(s.id, 'ship', 'Marked as shipped')}>Mark shipped</Btn> },
        ]} />
        <Pager data={d} onPage={L.page} noun="shipments" />
      </Card>
    </Page>
  );
}

export function Transactions() {
  const { go } = useCx();
  const L = useList('/api/admin/c/transactions');
  const d = L.data;
  return (
    <Page title="Transactions" sub="Every payment and refund. Fees use the platform fee rate in Settings.">
      <Card title="Transaction history" sub={d ? `${d.total} transactions` : ''}>
        <Tabs value={L.f.type || ''} onChange={(type) => L.set({ type })} items={[['', 'All'], ['sale', 'Sales'], ['refund', 'Refunds']]} />
        <div className="cx-bar"><SearchBox placeholder="Search by product or username..." value={L.f.q} onChange={(q) => L.set({ q })} /><Dates f={L.f} set={L.set} /></div>
        <Table busy={L.busy} rows={d?.rows} cols={[
          { h: 'Transaction', r: (t) => <span className="mut num">{(t.type === 'sale' ? 'S-' : 'R-') + String(t.id).padStart(4, '0')}</span> },
          { h: 'Info', r: (t) => <div><div style={{ fontWeight: 600 }}>{t.type === 'sale' ? 'Purchase' : 'Refund'}: {t.title}</div><div className="mut" style={{ fontSize: 12 }}>From @{t.buyer} to @{t.seller}</div></div> },
          { h: 'Amount', r: (t) => <span className={'num ' + (t.amount < 0 ? 'neg' : 'pos')}>{t.amount < 0 ? '-' : ''}{fmt(Math.abs(t.amount))}</span> },
          { h: 'Platform fee', r: (t) => <span className="num">{t.fee < 0 ? '-' : ''}{fmt(Math.abs(t.fee))}</span> },
          { h: 'Date', r: (t) => dt(t.at) },
          { h: 'Status', r: (t) => (t.type === 'refund' ? <Badge tone="bad">Refunded</Badge> : t.refunded ? <Badge tone="bad">Later refunded</Badge> : <Badge tone="ok">Completed</Badge>) },
        ]} />
        <Pager data={d} onPage={L.page} noun="transactions" />
      </Card>
      <p className="mut">Need a refund? Open the order in <a href="#orders" onClick={(e) => { e.preventDefault(); go('orders'); }} style={{ color: 'var(--a)' }}>Orders</a>.</p>
    </Page>
  );
}

export function Revenue() {
  const { go } = useCx();
  const { data: r } = useGet('/api/admin/c/revenue');
  if (!r) return <Page title="Revenue" sub="Loading..."><div className="cx-empty">Loading...</div></Page>;
  const max = Math.max(1, ...r.categories.map((c) => c.gross));
  return (
    <Page title="Revenue" sub="Platform revenue and financial overview" actions={<Btn onClick={() => go('settings')}>Platform fee: {r.feePct}%</Btn>}>
      <div className="cx-stats">
        <Stat label="Gross sales" value={fmt(r.gross)} tone="ok" sub={`${r.orders} paid orders`} />
        <Stat label={`Platform fees (${r.feePct}%)`} value={fmt(r.fees)} tone="a" sub="What ShopOn keeps" />
        <Stat label="Seller payouts" value={fmt(r.payouts)} sub="Sales minus fees" />
        <Stat label="Refunded" value={fmt(r.refunds)} tone={r.refunds ? 'bad' : undefined} sub={`${r.refundCount} orders`} />
        <Stat label="Awaiting payment" value={fmt(r.pending)} tone={r.pending ? 'warn' : undefined} sub={`${r.pendingCount} unpaid orders`} />
      </div>
      <div className="cx-2">
        <Card title="Gross sales, last 14 days"><Bars days={r.days} pick="gross" /></Card>
        <Card title="Platform fees, last 14 days"><Bars days={r.days} pick="fee" /></Card>
      </div>
      <Card title="Sales by category" sub="Paid, not refunded">
        {!r.categories.length ? <p className="mut">No paid orders yet.</p> : r.categories.map((c) => <div className="cx-hbar" key={c.name}><span>{c.name}</span><div className="tr"><div className="fl" style={{ width: (c.gross / max) * 100 + '%' }} /></div><b className="num" style={{ textAlign: 'right' }}>{fmt(c.gross)}</b></div>)}
      </Card>
    </Page>
  );
}
