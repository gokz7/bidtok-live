import { useCallback, useEffect, useState } from 'react';
import { Check, CreditCard, Package, Star } from 'lucide-react';
import { api, loadScript, mediaUrl } from '../api.js';
import { money, ago, PageHead, Empty, Sheet, Stars } from '../ui.jsx';
import { DisputeSheet } from '../Moderation.jsx';

const isPaid = (s) => ['paid', 'paid_simulated', 'shipped', 'delivered'].includes(s);
const STATUS = {
  pending_payment: ['To pay', 'red'], paid: ['To ship', ''], paid_simulated: ['To ship', ''], shipped: ['Shipped', ''], delivered: ['Delivered', 'green'],
};
const TABS = [['all', 'All', () => true], ['pay', 'To pay', (o) => o.status === 'pending_payment'], ['ship', 'To ship', (o) => ['paid', 'paid_simulated'].includes(o.status)], ['sent', 'To receive', (o) => o.status === 'shipped'], ['rev', 'To review', (o) => o.status === 'delivered' && o.rating == null], ['done', 'Completed', (o) => o.status === 'delivered']];

function Timeline({ o }) {
  const steps = [
    ['Order placed', o.at],
    ['Payment received', o.paidAt || (isPaid(o.status) ? o.at : null)],
    ['Shipped by seller', o.shippedAt],
    ['Delivered', o.deliveredAt],
  ];
  const lastDone = steps.reduce((n, [, t], i) => (t ? i : n), 0);
  return (
    <div className="timeline">
      {steps.map(([label, t], i) => (
        <div key={label} className={'tl ' + (t ? 'done' : i === lastDone + 1 ? 'now' : 'todo')}>
          <span className="tl-dot">{t ? <Check size={10} strokeWidth={3} /> : null}</span>
          <div><div className="tt">{label}</div>{t ? <div className="mini">{new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div> : null}</div>
        </div>
      ))}
    </div>
  );
}

function ReviewSheet({ o, onClose, onDone, toast }) {
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api.post(`/api/orders/${o.id}/review`, { rating: stars, text }); toast('Thanks for your review'); onDone(); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  }
  return (
    <Sheet title="Rate your order" onClose={onClose} footer={<button className="btn btn-accent" disabled={!stars || busy} onClick={save}>{busy ? 'Posting...' : 'Post review'}</button>}>
      <div className="mini" style={{ textAlign: 'center' }}>{o.title} from @{o.sellerName}</div>
      <div className="starpick">{[1, 2, 3, 4, 5].map((i) => <button key={i} className={i <= stars ? 'on' : ''} onClick={() => setStars(i)} aria-label={`${i} star${i > 1 ? 's' : ''}`}><Star size={38} fill="currentColor" strokeWidth={0} /></button>)}</div>
      <textarea className="input" rows={4} maxLength={300} placeholder="Tell others what you thought (optional)" value={text} onChange={(e) => setText(e.target.value)} style={{ resize: 'none' }} />
      <div className="mini" style={{ textAlign: 'right', marginTop: 4 }}>{text.length}/300</div>
    </Sheet>
  );
}

export default function Orders({ user, toast, onBack, onOpen, onAddress, startSales, startTab }) {
  const [view, setView] = useState(startSales && user.role === 'seller' ? 'sales' : 'buy');
  const [tab, setTab] = useState(startTab || 'all');
  const [orders, setOrders] = useState(null);
  const [sales, setSales] = useState(null);
  const [mode, setMode] = useState('simulated');
  const [busyId, setBusyId] = useState(null);
  const [open, setOpen] = useState(null);
  const [review, setReview] = useState(null);
  const [dispute, setDispute] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/orders');
      setOrders(r.orders); setMode(r.payments);
      if (user.role === 'seller') setSales((await api.get('/api/seller/orders')).orders);
      setErr('');
    } catch (e) { setErr(e.message); }
  }, [user.role]);
  useEffect(() => { load(); }, [load]);

  async function pay(o) {
    setBusyId(o.id);
    try {
      if (mode === 'razorpay') {
        const intent = await api.post(`/api/orders/${o.id}/pay-intent`);
        await loadScript('https://checkout.razorpay.com/v1/checkout.js');
        await new Promise((resolve, reject) => {
          const rz = new window.Razorpay({
            key: intent.keyId, amount: intent.amount, currency: intent.currency, order_id: intent.orderId,
            name: intent.name, description: intent.description, theme: { color: '#f0267a' },
            handler: (resp) => api.post(`/api/orders/${o.id}/verify`, resp).then(resolve, reject),
            modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
          });
          rz.on('payment.failed', (r) => reject(new Error(r?.error?.description || 'Payment failed')));
          rz.open();
        });
        toast('Payment successful');
      } else {
        await api.post(`/api/orders/${o.id}/pay-simulated`);
        toast('Paid (demo mode, no real money)');
      }
      await load();
    } catch (e) {
      toast(e.message);
      if (/address/i.test(e.message) && onAddress) onAddress();
    } finally { setBusyId(null); }
  }
  async function step(o, what) {
    setBusyId(o.id);
    try { await api.post(`/api/orders/${o.id}/${what}`); toast(what === 'ship' ? 'Marked as shipped' : 'Marked as delivered'); await load(); }
    catch (e) { toast(e.message); } finally { setBusyId(null); }
  }

  const list = view === 'buy' ? orders : sales;
  const fn = TABS.find((t) => t[0] === tab)[2];
  const rows = (list || []).filter(fn);
  const count = (f) => (list || []).filter(f).length;

  return (
    <div className="app flush">
      <PageHead title={view === 'buy' ? 'Your orders' : 'Sales'} onBack={onBack} />
      {user.role === 'seller' && (
        <div className="seg" style={{ margin: '10px 0 0' }}>
          <button className={view === 'buy' ? 'on' : ''} onClick={() => setView('buy')}>My purchases</button>
          <button className={view === 'sales' ? 'on' : ''} onClick={() => setView('sales')}>My sales</button>
        </div>
      )}
      <div className="tabs" style={{ marginTop: 6 }}>
        {TABS.map(([k, l, f]) => { const n = k === 'pay' || k === 'ship' || k === 'sent' || k === 'rev' ? count(f) : 0; return <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}{n > 0 && <span className="n">{n}</span>}</button>; })}
      </div>

      {err && <div className="error">{err}</div>}
      {!list && !err && [0, 1].map((i) => <div key={i} className="sk" style={{ height: 150, marginTop: 12 }} />)}
      {list && rows.length === 0 && (
        <Empty icon={Package} title={tab === 'all' ? (view === 'buy' ? 'No orders yet' : 'No sales yet') : 'Nothing here'}
          text={tab === 'all' ? (view === 'buy' ? 'Win an auction or tap Buy Now and it will show up here.' : 'When a buyer wins or buys one of your lots, it appears here.') : 'No orders in this status.'} />
      )}
      {rows.map((o) => {
        const [label, tone] = o.refundedAt ? ['Refunded', 'red'] : STATUS[o.status] || [o.status, ''];
        const sale = view === 'sales';
        return (
          <div className="order" key={o.id}>
            <div className="order-head"><b>{sale ? `Buyer @${o.buyerName}` : `@${o.sellerName}`}</b><span className={'status ' + tone}>{label}</span></div>
            <div className="order-body">
              <div className="thumb">{o.imageUrl ? <img src={mediaUrl(o.imageUrl)} alt="" /> : o.emoji}</div>
              <div className="grow">
                <button style={{ textAlign: 'left', fontWeight: 600, lineHeight: 1.3 }} onClick={() => onOpen(o.auctionId)}>{o.title}</button>
                <div className="mini" style={{ marginTop: 3 }}>Order #{String(o.id).padStart(4, '0')} · {ago(o.at)}</div>
                <div className="price num" style={{ marginTop: 6 }}>{money(o.price)}{o.qty > 1 && <span className="mini" style={{ marginLeft: 8, fontWeight: 600 }}>x{o.qty}</span>}</div>
              </div>
            </div>
            {o.shipTo && <div className="ship-to"><b>{sale ? 'Ship to' : 'Delivering to'}</b> {o.shipTo.name} · {o.shipTo.line1}{o.shipTo.line2 ? ', ' + o.shipTo.line2 : ''}, {o.shipTo.city}, {o.shipTo.state} {o.shipTo.pincode}{sale ? ' · ' + o.shipTo.phone : ''}</div>}
            {open === o.id && <Timeline o={o} />}
            <div className="order-foot">
              <button className="btn btn-ghost btn-sm" onClick={() => setOpen(open === o.id ? null : o.id)}>{open === o.id ? 'Hide tracking' : 'Track order'}</button>
              {!sale && o.status === 'pending_payment' && <button className="btn btn-accent btn-sm" disabled={busyId === o.id} onClick={() => pay(o)}><CreditCard size={15} /> {busyId === o.id ? 'Please wait' : `Pay ${money(o.price)}`}</button>}
              {!sale && o.status === 'delivered' && !o.refundedAt && !o.rating && <button className="btn btn-outline btn-sm" onClick={() => setReview(o)}><Star size={15} /> Review</button>}
              {!sale && isPaid(o.status) && !o.refundedAt && (o.openDispute ? <span className="mini" style={{ alignSelf: 'center' }}>Dispute open</span> : <button className="btn btn-ghost btn-sm" onClick={() => setDispute(o)}>Report a problem</button>)}
              {!sale && o.rating && <span className="mini" style={{ alignSelf: 'center', marginLeft: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center' }}><Stars value={o.rating} size={12} /> Your review</span>}
              {sale && ['paid', 'paid_simulated'].includes(o.status) && <button className="btn btn-accent btn-sm" disabled={busyId === o.id} onClick={() => step(o, 'ship')}>Mark shipped</button>}
              {sale && o.status === 'shipped' && <button className="btn btn-accent btn-sm" disabled={busyId === o.id} onClick={() => step(o, 'deliver')}>Mark delivered</button>}
              {sale && o.status === 'pending_payment' && <span className="mini" style={{ alignSelf: 'center', marginLeft: 'auto' }}>Waiting for payment</span>}
            </div>
          </div>
        );
      })}
      {mode !== 'razorpay' && view === 'buy' && orders?.some((o) => o.status === 'pending_payment') && <p className="mini" style={{ textAlign: 'center', marginTop: 16 }}>Demo mode: paying only marks the order as paid.</p>}
      {dispute && <DisputeSheet order={dispute} toast={toast} onClose={() => setDispute(null)} onDone={load} />}
      {review && <ReviewSheet o={review} toast={toast} onClose={() => setReview(null)} onDone={() => { setReview(null); load(); }} />}
    </div>
  );
}
