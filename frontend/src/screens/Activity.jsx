import { useEffect, useMemo, useState } from 'react';
import { ShoppingCart, Gavel } from 'lucide-react';
import { api, mediaUrl } from '../api.js';
import { money } from '../ui.jsx';

const TABS = [['purchases', 'Purchases'], ['bids', 'Bids'], ['offers', 'Offers'], ['saved', 'Saved']];
const PCHIPS = [['all', 'All'], ['progress', 'In Progress'], ['done', 'Completed'], ['review', 'Pending Review']];
const BCHIPS = [['all', 'All'], ['outbid', 'Outbid'], ['winning', 'Winning'], ['won', 'Won'], ['lost', 'Lost'], ['ended', 'Ended']];
const STATUS = { pending_payment: 'Awaiting payment', paid: 'Paid', paid_simulated: 'Paid', shipped: 'Shipped', delivered: 'Delivered' };
const BSTATE = { winning: ['Winning', 'win'], outbid: ['Outbid', 'out'], won: ['Won', 'win'], lost: ['Lost', ''] };

function Thumb({ url, emoji }) { return <span className="ac-th">{url ? <img src={mediaUrl(url)} alt="" /> : emoji}</span>; }

function Empty({ title, text, action }) {
  return (
    <div className="ac-empty">
      <span className="ac-logo"><Gavel size={54} strokeWidth={2.4} /></span>
      <b>{title}</b>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

// Activity tab: what I bought, what I bid on, offers and saved items.
export default function Activity({ onOpen, onOrders, onBrowse, onCart, start = 'purchases' }) {
  const [tab, setTab] = useState(TABS.some(([k]) => k === start) ? start : 'purchases');
  const [pc, setPc] = useState('all');
  const [bc, setBc] = useState('all');
  const [orders, setOrders] = useState(null);
  const [bids, setBids] = useState(null);
  const [saved, setSaved] = useState(null);
  useEffect(() => {
    api.get('/api/orders').then((r) => setOrders(r.orders)).catch(() => setOrders([]));
    api.get('/api/me/bids').then((r) => setBids(r.bids)).catch(() => setBids([]));
    api.get('/api/saves/wish').then((r) => setSaved(r.auctions)).catch(() => setSaved([]));
  }, [tab]);

  const shownOrders = useMemo(() => (orders || []).filter((o) => pc === 'all' || (pc === 'progress' && o.status !== 'delivered') || (pc === 'done' && o.status === 'delivered') || (pc === 'review' && o.status === 'delivered' && !o.rating)), [orders, pc]);
  const shownBids = useMemo(() => (bids || []).filter((b) => bc === 'all' || b.state === bc || (bc === 'ended' && (b.state === 'won' || b.state === 'lost'))), [bids, bc]);
  const chips = tab === 'purchases' ? [PCHIPS, pc, setPc] : tab === 'bids' ? [BCHIPS, bc, setBc] : null;

  return (
    <>
      <div className="ac-head"><h1>Activity</h1><button className="hm-gift" onClick={onCart} aria-label="Cart"><ShoppingCart size={18} /></button></div>
      <div className="ac-tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {chips && <div className="ac-chips">{chips[0].map(([k, l]) => <button key={k} className={chips[1] === k ? 'on' : ''} onClick={() => chips[2](k)}>{l}</button>)}</div>}

      {tab === 'purchases' && (!orders ? <div className="sk" style={{ height: 70, margin: 16 }} /> : shownOrders.length === 0
        ? <Empty title="There's nothing here at the moment!" text="Start shopping today!" />
        : <div className="ac-list">{shownOrders.map((o) => (
          <button key={o.id} className="ac-row" onClick={onOrders}>
            <Thumb url={o.imageUrl} emoji={o.emoji} />
            <span className="grow"><b>{o.title}</b><em>{STATUS[o.status] || o.status} · from @{o.sellerName}</em></span>
            <span className="ac-price">{money(o.price * (o.qty || 1))}</span>
          </button>))}</div>)}

      {tab === 'bids' && (!bids ? <div className="sk" style={{ height: 70, margin: 16 }} /> : shownBids.length === 0
        ? <Empty title="Keep tabs on your bids here" text="Items you bid on will appear here with your bid and where you stand." action={<button className="ac-btn" onClick={onBrowse}>Browse Shows</button>} />
        : <div className="ac-list">{shownBids.map((b) => {
          const [label, tone] = BSTATE[b.state];
          return (
            <button key={b.auction.id} className="ac-row" onClick={() => onOpen(b.auction.id)}>
              <Thumb url={b.auction.imageUrl} emoji={b.auction.emoji} />
              <span className="grow"><b>{b.auction.title}</b><em>Your bid {money(b.mine)} · Current {money(b.auction.currentBid)}</em></span>
              <span className={'ac-pill ' + tone}>{label}</span>
            </button>);
        })}</div>)}

      {tab === 'offers' && <Empty title="There's nothing here at the moment!" text="Offers aren't available yet." />}

      {tab === 'saved' && (!saved ? <div className="sk" style={{ height: 70, margin: 16 }} /> : saved.length === 0
        ? <Empty title="There's nothing here at the moment!" text="You can start saving anything!" />
        : <div className="ac-list">{saved.map((a) => (
          <button key={a.id} className="ac-row" onClick={() => onOpen(a.id)}>
            <Thumb url={a.imageUrl} emoji={a.emoji} />
            <span className="grow"><b>{a.title}</b><em>@{a.sellerName} · {a.category}</em></span>
            <span className="ac-price">{money(a.currentBid)}</span>
          </button>))}</div>)}
    </>
  );
}
