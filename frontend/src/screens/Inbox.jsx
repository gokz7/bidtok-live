import { useCallback, useEffect, useState } from 'react';
import { Bell, Gavel, Package, Trophy, Truck, UserPlus, MessageCircle, Star, CreditCard, CheckCheck } from 'lucide-react';
import { api, getSocket } from '../api.js';
import { ago, Empty } from '../ui.jsx';
import { useShop } from '../store.jsx';

const KIND = {
  won: [Trophy, 'red'], sold: [Package, 'green'], paid: [CreditCard, 'green'], shipped: [Truck, ''], delivered: [Package, 'green'],
  review: [Star, ''], outbid: [Gavel, 'red'], comment: [MessageCircle, ''], follow: [UserPlus, ''],
};

export default function Inbox({ onOpenLot, onOrders }) {
  const { setUnread } = useShop();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(() => api.get('/api/notifications').then((r) => { setItems(r.items); setUnread(r.unread); setErr(''); }).catch((e) => setErr(e.message)), [setUnread]);
  useEffect(() => {
    load();
    const s = getSocket();
    s?.on('notif', load);
    return () => s?.off('notif', load);
  }, [load]);

  async function readAll() {
    setItems((l) => l.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try { await api.post('/api/notifications/read'); } catch { load(); }
  }
  async function open(n) {
    if (!n.read) { setItems((l) => l.map((x) => (x.id === n.id ? { ...x, read: true } : x))); setUnread((u) => Math.max(0, u - 1)); api.post('/api/notifications/read').catch(() => {}); }
    if (n.orderId) onOrders(n.type === 'sold' || n.type === 'paid' || n.type === 'review'); else if (n.auctionId) onOpenLot(n.auctionId);
  }
  const unread = (items || []).some((n) => !n.read);

  return (
    <>
      <div className="topbar">
        <h2 className="page" style={{ margin: 0 }}>Inbox</h2>
        {unread && <button className="btn btn-ghost btn-sm" onClick={readAll}><CheckCheck size={16} /> Mark all read</button>}
      </div>
      {err && <div className="error">{err}</div>}
      {!items && !err && [0, 1, 2, 3].map((i) => <div key={i} className="sk" style={{ height: 64, marginTop: 10 }} />)}
      {items && items.length === 0 && <Empty icon={Bell} title="No notifications yet" text="Bids, orders, shipping updates and reviews will show up here." />}
      {(items || []).map((n) => {
        const [Icon, tone] = KIND[n.type] || [Bell, ''];
        return (
          <button key={n.id} className="notif" onClick={() => open(n)}>
            <span className={'n-ic ' + tone}><Icon size={20} /></span>
            <span className="n-body"><span style={{ fontWeight: n.read ? 400 : 700 }}>{n.text}</span><div className="when">{ago(n.at)}</div></span>
            {!n.read && <span className="n-dot" aria-label="Unread" />}
          </button>
        );
      })}
    </>
  );
}
