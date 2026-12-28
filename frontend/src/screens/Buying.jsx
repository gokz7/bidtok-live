import { useEffect, useState } from 'react';
import { ShoppingCart, Gavel, Heart, Package, Users } from 'lucide-react';
import { api, mediaUrl } from '../api.js';
import { money, GenieIcon } from '../ui.jsx';
import { useShop } from '../store.jsx';

function Thumb({ url, emoji }) { return <span className="ac-th">{url ? <img src={mediaUrl(url)} alt="" /> : emoji}</span>; }

// The buyer's home base (replaces the Sell tab for buyer accounts): bids, cart, saved, orders, and the sellers they follow.
export default function Buying({ onGenie, onGo, onCart, onOpen, onSeller, onBrowse }) {
  const { cart, wish } = useShop();
  const [bids, setBids] = useState(null);
  const [orders, setOrders] = useState(null);
  const [fol, setFol] = useState(null);
  useEffect(() => {
    api.get('/api/me/bids').then((r) => setBids(r.bids)).catch(() => setBids([]));
    api.get('/api/orders').then((r) => setOrders(r.orders)).catch(() => setOrders([]));
    api.get('/api/me/following').then(setFol).catch(() => setFol({ sellers: [], live: [], onSale: [] }));
  }, []);

  const active = (bids || []).filter((b) => b.state === 'winning' || b.state === 'outbid');
  const outbid = active.filter((b) => b.state === 'outbid').length;
  const toShip = (orders || []).filter((o) => o.status !== 'delivered').length;
  const Tile = ({ icon: Icon, label, sub, n, hot, onClick }) => (
    <button className={'buy-tile' + (hot ? ' hot' : '')} onClick={onClick}>
      <Icon size={22} />
      <b>{label}{n > 0 && <span className="count-chip">{n}</span>}</b>
      <span>{sub}</span>
    </button>
  );
  const Row = ({ a, live }) => (
    <button className="ac-row" onClick={() => onOpen(a.id)}>
      <Thumb url={a.imageUrl} emoji={a.emoji} />
      <span className="grow"><b>{a.title}</b><em>@{a.sellerName} · {a.category}</em></span>
      {live ? <span className="ac-pill out">LIVE</span> : <span className="ac-price">{money(a.currentBid)}</span>}
    </button>
  );

  return (
    <>
      <div className="ac-head"><h1>Buying</h1><button className="hm-gift" onClick={onCart} aria-label="Cart"><ShoppingCart size={18} /></button></div>

      <button className="gn-promo" onClick={onGenie}><GenieIcon size={34} variant="light" /><span className="grow"><b>Not sure what to buy? Ask Genie</b><em>Pick a category, price and more. I find it for you.</em></span></button>

      {outbid > 0 && (
        <button className="buy-alert" onClick={() => onGo('bids')}>
          <Gavel size={18} /><span className="grow"><b>You were outbid on {outbid} item{outbid > 1 ? 's' : ''}</b><em>Tap to bid again</em></span>
        </button>
      )}

      <div className="buy-tiles">
        <Tile icon={Gavel} label="My Bids" n={active.length} hot={outbid > 0} sub={bids ? (active.length ? `${active.length - outbid} winning${outbid ? ` · ${outbid} outbid` : ''}` : 'No active bids') : ' '} onClick={() => onGo('bids')} />
        <Tile icon={ShoppingCart} label="Cart" n={cart.size} sub={cart.size ? 'Ready to check out' : 'Your cart is empty'} onClick={onCart} />
        <Tile icon={Heart} label="Saved" n={wish.size} sub={wish.size ? 'Your favourites' : 'Nothing saved yet'} onClick={() => onGo('saved')} />
        <Tile icon={Package} label="Orders" n={toShip} sub={orders ? (toShip ? 'In progress' : 'Track and review') : ' '} onClick={() => onGo('purchases')} />
      </div>

      <div className="ac-h" style={{ marginTop: 18 }}>Live now from sellers you follow</div>
      {!fol ? <div className="sk" style={{ height: 70, margin: 16 }} /> : fol.live.length === 0
        ? <p className="muted" style={{ margin: '4px 16px 8px', fontSize: 14 }}>{fol.sellers.length ? 'None of your sellers are live right now.' : 'Follow sellers to see when they go live.'}</p>
        : <div className="ac-list">{fol.live.map((a) => <Row key={a.id} a={a} live />)}</div>}

      {fol && fol.onSale.length > 0 && (
        <>
          <div className="ac-h" style={{ marginTop: 18 }}>New from sellers you follow</div>
          <div className="ac-list">{fol.onSale.map((a) => <Row key={a.id} a={a} />)}</div>
        </>
      )}

      <div className="ac-h" style={{ marginTop: 18 }}><Users size={15} style={{ verticalAlign: -2 }} /> Sellers you follow</div>
      {fol && (fol.sellers.length === 0
        ? <div className="ac-empty"><b>You are not following anyone yet</b><p>Open a seller from any show and tap Follow. Their live shows and new items show up here.</p><button className="ac-btn" onClick={onBrowse}>Browse Shows</button></div>
        : <div className="chips" style={{ padding: '0 16px 24px' }}>{fol.sellers.map((s) => <button key={s.id} className="chip" onClick={() => onSeller(s.id)}>{s.live && <span className="livedot" aria-hidden="true" />}@{s.username}</button>)}</div>)}
    </>
  );
}
