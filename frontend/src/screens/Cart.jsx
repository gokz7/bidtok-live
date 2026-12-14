import { useEffect, useState } from 'react';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { api, mediaUrl } from '../api.js';
import { money, PageHead, Empty } from '../ui.jsx';
import { useShop } from '../store.jsx';

export default function Cart({ onBack, onOpen, onOrders, toast }) {
  const { refresh, toggle } = useShop();
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState([]);

  const load = () => api.get('/api/saves/cart').then((r) => setItems(r.auctions)).catch((e) => { toast(e.message); setItems([]); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const buyable = (items || []).filter((a) => a.status === 'active');
  const total = buyable.reduce((n, a) => n + a.buyNowPrice, 0);

  async function remove(a) {
    setItems((l) => l.filter((x) => x.id !== a.id));
    await toggle('cart', a.id);
  }
  async function checkout() {
    setBusy(true);
    try {
      const r = await api.post('/api/cart/checkout');
      await refresh();
      if (r.failed.length) { setFailed(r.failed); await load(); toast(r.bought.length ? `${r.bought.length} bought, ${r.failed.length} could not be bought` : 'Nothing could be bought'); }
      else { toast(`${r.bought.length} order${r.bought.length === 1 ? '' : 's'} placed. Pay for them now.`); onOrders(); }
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="app flush">
      <PageHead title={`Cart${items?.length ? ` (${items.length})` : ''}`} onBack={onBack} />
      {!items && <div className="sk" style={{ height: 96, marginTop: 14 }} />}
      {failed.length > 0 && <div className="warn"><b>Not bought:</b> {failed.map((f) => `${f.title} (${f.reason})`).join('; ')}</div>}
      {items && items.length === 0 && <Empty icon={ShoppingCart} title="Your cart is empty" text="Add lots that have a Buy Now price and check out in one go." action={<button className="btn btn-accent btn-sm" onClick={onBack}>Browse products</button>} />}
      {(items || []).map((a) => (
        <div className="row-item" key={a.id}>
          <button className="thumb" onClick={() => onOpen(a.id)}>{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" /> : a.emoji}</button>
          <div className="body">
            <button className="t" style={{ textAlign: 'left' }} onClick={() => onOpen(a.id)}>{a.title}</button>
            <div className="mini">@{a.sellerName}</div>
            <div className="acts">
              <span><span className="price num">{money(a.buyNowPrice)}</span>{a.status !== 'active' && <span className="status" style={{ marginLeft: 8 }}>{a.kind === 'fixed' ? 'Sold out' : 'Ended'}</span>}{a.status === 'active' && a.kind === 'fixed' && a.stock <= 5 && <span className="status red" style={{ marginLeft: 8 }}>Only {a.stock} left</span>}</span>
              <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => remove(a)} aria-label="Remove from cart"><Trash2 size={16} /></button>
            </div>
          </div>
        </div>
      ))}
      {items && items.length > 0 && (
        <div className="cartbar">
          <div className="total"><span className="mini">Total ({buyable.length} item{buyable.length === 1 ? '' : 's'})</span><b className="num">{money(total)}</b></div>
          <button className="btn btn-accent" disabled={busy || buyable.length === 0} onClick={checkout}>{busy ? 'Placing...' : `Checkout (${buyable.length})`}</button>
        </div>
      )}
    </div>
  );
}
