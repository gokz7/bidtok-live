import { useEffect, useState } from 'react';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { api, mediaUrl } from '../api.js';
import { money, PageHead, Empty, Sheet } from '../ui.jsx';
import { useShop } from '../store.jsx';
import Look from './Look.jsx';

export default function Cart({ onBack, onOpen, onOrders, onAddress, toast }) {
  const { refresh, toggle } = useShop();
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState([]);
  const [review, setReview] = useState(false);
  const [addrs, setAddrs] = useState(null);
  const [pick, setPick] = useState(null);
  const [won, setWon] = useState([]);
  const [askRm, setAskRm] = useState(null);

  const load = () => api.get('/api/saves/cart').then((r) => setItems(r.auctions)).catch((e) => { toast(e.message); setItems([]); });
  useEffect(() => { load(); api.get('/api/orders').then((r) => setWon((r.orders || []).filter((o) => o.kind === 'auction' && o.status === 'pending_payment'))).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const buyable = (items || []).filter((a) => a.status === 'active');
  const total = buyable.reduce((n, a) => n + a.buyNowPrice, 0);

  async function remove(a) {
    setItems((l) => l.filter((x) => x.id !== a.id));
    await toggle('cart', a.id);
  }
  async function openReview() {
    setReview(true); setAddrs(null);
    try {
      const r = await api.get('/api/addresses');
      setAddrs(r.addresses);
      setPick((r.addresses.find((a) => a.isDefault) || r.addresses[0])?.id ?? null);
    } catch (e) { toast(e.message); setAddrs([]); }
  }
  async function checkout() {
    setBusy(true);
    try {
      if (pick) await api.post(`/api/addresses/${pick}/default`);
      const r = await api.post('/api/cart/checkout');
      setReview(false);
      await refresh();
      if (r.failed.length) { setFailed(r.failed); await load(); toast(r.bought.length ? `${r.bought.length} bought, ${r.failed.length} could not be bought` : 'Nothing could be bought'); }
      else { toast(`${r.bought.length} order${r.bought.length === 1 ? '' : 's'} placed. Pay for them now.`); onOrders(); }
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="app flush">
      <PageHead title={`Cart${items?.length || won.length ? ` (${(items?.length || 0) + won.length})` : ''}`} onBack={onBack} />
      {won.length > 0 && (
        <>
          <h3 className="ad-h" style={{ margin: '14px 0 6px' }}>To pay · won at your price</h3>
          {won.map((o) => (
            <div className="row-item" key={o.id}>
              <button className="thumb" onClick={() => onOpen(o.auctionId)}>{o.imageUrl ? <img src={mediaUrl(o.imageUrl)} alt="" /> : o.emoji}</button>
              <div className="body">
                <button className="t" style={{ textAlign: 'left' }} onClick={() => onOpen(o.auctionId)}>{o.title}</button>
                <div className="mini">@{o.sellerName} · your price</div>
                <div className="acts">
                  <span className="price num">{money(o.price * (o.qty || 1))}</span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button className={'del-btn' + (askRm === o.id ? ' arm' : '')} aria-label="Remove from cart"
                      onClick={async () => { if (askRm !== o.id) { setAskRm(o.id); return; } setAskRm(null); try { await api.del(`/api/orders/${o.id}`); setWon((l) => l.filter((x) => x.id !== o.id)); await refresh(); toast('Removed from cart'); } catch (e) { toast(e.message); } }}>
                      {askRm === o.id ? 'Tap to remove' : <Trash2 size={16} />}</button>
                    <button className="btn btn-accent btn-sm" onClick={onOrders}>Pay now</button>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </>
      )}
      {!items && <div className="sk" style={{ height: 96, marginTop: 14 }} />}
      {failed.length > 0 && <div className="warn"><b>Not bought:</b> {failed.map((f) => `${f.title} (${f.reason})`).join('; ')}</div>}
      {items && items.length === 0 && won.length === 0 && <Empty icon={ShoppingCart} title="Your cart is empty" text="Add lots that have a Buy Now price and check out in one go." action={<button className="btn btn-accent btn-sm" onClick={onBack}>Browse products</button>} />}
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
      {items && items.length > 0 && <Look ids={items.map((a) => a.id)} onOpen={onOpen} style={{ marginBottom: 90 }} />}
      {items && items.length > 0 && (
        <div className="cartbar">
          <div className="total"><span className="mini">Total ({buyable.length} item{buyable.length === 1 ? '' : 's'})</span><b className="num">{money(total)}</b></div>
          <button className="btn btn-accent" disabled={busy || buyable.length === 0} onClick={openReview}>{`Checkout (${buyable.length})`}</button>
        </div>
      )}
      {review && (
        <Sheet title="Review your order" onClose={() => !busy && setReview(false)}
          footer={<button className="btn btn-accent btn-block" disabled={busy || !pick || buyable.length === 0} onClick={checkout}>{busy ? 'Placing...' : `Place order · ${money(total)}`}</button>}>
          <div className="rv-list">
            {buyable.map((a) => (
              <div className="rv-item" key={a.id}>
                <span className="rv-th">{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" /> : a.emoji}</span>
                <span className="rv-t">{a.title}<small>@{a.sellerName}</small></span>
                <b className="num">{money(a.buyNowPrice)}</b>
              </div>
            ))}
          </div>
          <div className="rv-total"><span>Total</span><b className="num">{money(total)}</b></div>
          <h4 className="rv-h">Deliver to</h4>
          {!addrs && <div className="sk" style={{ height: 70 }} />}
          {addrs && addrs.length === 0 && (
            <div className="rv-none">You have no delivery address yet.<button className="btn btn-outline btn-sm" onClick={() => { setReview(false); onAddress(); }}>Add an address</button></div>
          )}
          {addrs && addrs.map((a) => (
            <button key={a.id} className={'rv-addr' + (pick === a.id ? ' on' : '')} onClick={() => setPick(a.id)}>
              <i />
              <span><b>{a.name}</b> · {a.phone}<small>{a.line1}{a.line2 ? ', ' + a.line2 : ''}, {a.city}, {a.state} {a.pincode}</small></span>
            </button>
          ))}
          {addrs && addrs.length > 0 && <button className="rv-link" onClick={() => { setReview(false); onAddress(); }}>Add or edit addresses</button>}
          <p className="mini" style={{ marginTop: 12 }}>Your order is placed now. You pay for it on the next screen.</p>
        </Sheet>
      )}
    </div>
  );
}
