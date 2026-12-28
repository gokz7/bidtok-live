import { useEffect, useState } from 'react';
import { Heart, Share2, ShoppingCart, ThumbsUp, Star, Check, Plus, MessageCircle } from 'lucide-react';
import { api, mediaUrl } from '../api.js';
import { money, ago, Sheet, Stars, Avatar, shareLot } from '../ui.jsx';
import { useShop } from '../store.jsx';
import Look from './Look.jsx';

export default function ProductSheet({ a, user, live, canBuyNow, onBuyNow, onClose, toast, onSeller, onChat, onOpenLot }) {
  const fixed = a.kind === 'fixed';
  const { wish, cart, toggle } = useShop();
  const [rev, setRev] = useState(null);
  const [seller, setSeller] = useState(null);
  const [following, setFollowing] = useState(false);
  const mine = a.sellerId === user.id;
  const inCart = cart.has(a.id);
  const fav = wish.has(a.id);

  useEffect(() => {
    api.get(`/api/users/${a.sellerId}/reviews`).then(setRev).catch(() => setRev({ count: 0, average: 0, reviews: [] }));
    api.get(`/api/users/${a.sellerId}`).then((r) => { setSeller(r); setFollowing(!!r.following); }).catch(() => {});
  }, [a.sellerId]);

  async function follow() {
    try { const r = await api.post(`/api/users/${a.sellerId}/follow`); setFollowing(r.following); setSeller((s) => s && { ...s, stats: { ...s.stats, followers: s.stats.followers + (r.following ? 1 : -1) } }); }
    catch (e) { toast(e.message); }
  }
  async function helpful(r) {
    try {
      const x = await api.post(`/api/reviews/${r.id}/helpful`);
      setRev((v) => ({ ...v, reviews: v.reviews.map((y) => (y.id === r.id ? { ...y, helpful: x.helpful, mine: x.on } : y)) }));
    } catch (e) { toast(e.message); }
  }

  const photo = mediaUrl(a.imageUrl);
  const specs = [['Category', a.category], ['Condition', a.condition], ['Size', a.size], fixed ? ['In stock', live ? String(a.stock) : 'Sold out'] : ['Bid step', money(a.minIncrement)], fixed ? ['Delivery', 'Free'] : ['Lot', '#' + String(a.lot).padStart(2, '0')]].filter(([, v]) => v);

  return (
    <Sheet onClose={onClose} footer={
      mine ? <button className="btn btn-ghost" onClick={onClose}>Close</button> : <>
        <button className="btn btn-outline fixed" onClick={() => toggle('wish', a.id)} aria-label="Favourite" aria-pressed={fav}><Heart size={20} fill={fav ? 'var(--red)' : 'none'} color={fav ? 'var(--red)' : 'currentColor'} /></button>
        {a.buyNowPrice && live ? (
          <>
            <button className="btn btn-outline" onClick={() => toggle('cart', a.id)}>{inCart ? <><Check size={18} /> In cart</> : <><ShoppingCart size={18} /> Add to cart</>}</button>
            <button className="btn btn-accent" disabled={!canBuyNow} onClick={onBuyNow}>Buy now</button>
          </>
        ) : <button className="btn btn-accent" onClick={onClose}>{live ? (fixed ? 'Close' : 'Back to bidding') : 'Close'}</button>}
      </>
    }>
      <div className="phero">{photo ? <img src={photo} alt="" /> : <span>{a.emoji}</span>}</div>
      <div className="pinfo">
        <div><span className="price num">{money(a.currentBid)}</span>{!fixed && a.buyNowPrice && live && <span className="was">Buy now {money(a.buyNowPrice)}</span>}</div>
        <h3 className="ptitle">{a.title}</h3>
        <div className="pmeta">
          {fixed ? (live ? <span className="ptag">In stock</span> : <span className="ptag grey">Sold out</span>) : live ? <span className="ptag">Live auction</span> : <span className="ptag grey">Ended</span>}
          {fixed && live && a.stock <= 5 ? <span className="ptag">Only {a.stock} left</span> : null}
          {!fixed && a.buyNowPrice && live ? <span className="ptag">Buy now available</span> : null}
          {!fixed && <span className="ptag grey">{a.bidCount} bid{a.bidCount === 1 ? '' : 's'}</span>}
        </div>
      </div>

      <div className="sellerbar">
        <button onClick={() => onSeller?.(a.sellerId)} aria-label="Open seller page"><Avatar name={a.sellerName} /></button>
        <button className="grow" style={{ textAlign: 'left' }} onClick={() => onSeller?.(a.sellerId)}>
          <div className="sb-name">@{a.sellerName}</div>
          <div className="mini" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 }}>
            {rev?.count ? <><Star size={12} fill="var(--star)" strokeWidth={0} /><b style={{ color: 'var(--text)' }}>{rev.average.toFixed(1)}</b> ({rev.count})</> : <span>No ratings yet</span>}
            {seller && <span>· {seller.stats.followers} follower{seller.stats.followers === 1 ? '' : 's'}</span>}
          </div>
        </button>
        {!mine && <button className="icon-btn" onClick={() => onChat?.(a.sellerId, a.sellerName)} aria-label="Message seller"><MessageCircle size={18} /></button>}
        {!mine && <button className={'btn btn-sm ' + (following ? 'btn-ghost' : 'btn-accent')} onClick={follow}>{following ? 'Following' : <><Plus size={14} /> Follow</>}</button>}
      </div>

      <div className="sec-h">Details</div>
      <dl className="specs" style={{ margin: 0 }}>{specs.flatMap(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={k + 'v'}>{v}</dd>])}</dl>

      <div className="sec-h">Seller reviews {rev?.count ? <span className="mini">{rev.count} total</span> : null}</div>
      {!rev && <div className="sk" style={{ height: 70 }} />}
      {rev && rev.count === 0 && <p className="muted" style={{ margin: 0 }}>No reviews yet. Reviews appear after buyers pay and rate their order.</p>}
      {rev && rev.count > 0 && (
        <>
          <div className="bigrate"><b className="num">{rev.average.toFixed(1)}</b><div><Stars value={rev.average} size={16} /><div className="mini">{rev.count} review{rev.count === 1 ? '' : 's'}</div></div></div>
          {rev.reviews.map((r) => (
            <div className="rev" key={r.id}>
              <div className="rev-head"><Avatar name={r.username} /><b style={{ fontSize: 13 }}>@{r.username}</b><span className="mini">· {ago(r.at)}</span></div>
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}><Stars value={r.rating} /><span className="mini" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</span></div>
              {r.text && <p className="rev-text">{r.text}</p>}
              {r.buyerId !== user.id && <button className={'helpful' + (r.mine ? ' on' : '')} onClick={() => helpful(r)} aria-pressed={r.mine}><ThumbsUp size={14} fill={r.mine ? 'currentColor' : 'none'} /> Helpful{r.helpful ? ` (${r.helpful})` : ''}</button>}
              {r.buyerId === user.id && r.helpful > 0 && <span className="helpful"><ThumbsUp size={14} /> {r.helpful} found this helpful</span>}
            </div>
          ))}
        </>
      )}
      {onOpenLot && <Look ids={[a.id]} onOpen={(id) => { onClose(); onOpenLot(id); }} />}
      <button className="btn btn-ghost btn-block" style={{ marginTop: 12 }} onClick={() => shareLot(a, toast)}><Share2 size={18} /> Share this product</button>
    </Sheet>
  );
}
