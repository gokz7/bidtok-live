import { useCallback, useEffect, useState } from 'react';
import { Package, CreditCard, CheckCircle2 } from 'lucide-react';
import { api, loadScript, mediaUrl } from '../api.js';
import { money } from '../ui.jsx';

const LABEL = { pending_payment: 'Awaiting payment', paid: 'Paid', paid_simulated: 'Paid (demo mode)' };

export default function Orders({ toast }) {
  const [orders, setOrders] = useState(null);
  const [mode, setMode] = useState('simulated');
  const [busyId, setBusyId] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(() =>
    api.get('/api/orders').then((r) => { setOrders(r.orders); setMode(r.payments); }).catch((e) => setErr(e.message)), []);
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
            name: intent.name, description: intent.description, theme: { color: '#C8FF00' },
            // The server re-checks Razorpay's signature before marking the order paid.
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
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <h2 className="page">Your Purchases &amp; Wins</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        {mode === 'razorpay' ? 'Payments run through Razorpay in test mode. No real money moves.' : 'Demo mode: paying only marks the order as paid.'}
      </p>
      {err && <div className="error">{err}</div>}
      {orders && orders.length === 0 && <div className="empty">No orders yet. Win an auction or hit Buy Now.</div>}
      {(orders || []).map((o) => (
        <div className="list-item" key={o.id} style={{ alignItems: 'flex-start' }}>
          <div className="em">{o.imageUrl ? <img src={mediaUrl(o.imageUrl)} alt="" /> : o.emoji}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="tag">Order #{String(o.id).padStart(4, '0')}</div>
            <div style={{ fontWeight: 700 }}>{o.title}</div>
            <div className="mini">@{o.sellerName} · <span className="price num" style={{ fontSize: 15 }}>{money(o.price)}</span></div>
            <div className="mini" style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center' }}>
              {o.status === 'pending_payment' ? <Package size={13} /> : <CheckCircle2 size={13} />} {LABEL[o.status] || o.status}
            </div>
            {o.status === 'pending_payment' && (
              <button className="btn btn-accent btn-block" style={{ marginTop: 10, minHeight: 44 }} disabled={busyId === o.id} onClick={() => pay(o)}>
                <CreditCard size={18} /> {busyId === o.id ? 'Please wait...' : `Pay ${money(o.price)}`}
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
