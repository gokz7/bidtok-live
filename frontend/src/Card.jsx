import { Eye, Heart } from 'lucide-react';
import { mediaUrl } from './api.js';
import { money, clock, Rate } from './ui.jsx';
import CatIcon from './CatIcon.jsx';
import { useShop } from './store.jsx';

export function ProductCard({ a, left, onOpen, delay = 0 }) {
  const { wish, toggle } = useShop();
  const live = a.status === 'active';
  const on = wish.has(a.id);
  const fixed = a.kind === 'fixed';
  const showBadge = !fixed || a.streaming || !live;
  return (
    <div className={'card' + (live ? '' : ' done')} style={{ animationDelay: `${Math.min(delay, 8) * 30}ms` }}>
      <div className="card-media" role="button" tabIndex={0} onClick={() => onOpen(a.id)} onKeyDown={(e) => e.key === 'Enter' && onOpen(a.id)}>
        {a.imageUrl ? <img className="card-img" src={mediaUrl(a.imageUrl)} alt="" loading="lazy" /> : <span>{a.emoji}</span>}
        {showBadge && <span className={'badge' + (live ? '' : ' off')}>{live && <i className="dot" />}{live ? (a.streaming ? 'STREAMING' : 'LIVE') : fixed ? 'SOLD OUT' : 'ENDED'}</span>}
        {(!fixed || a.streaming) && <span className="views"><Eye size={12} /> {a.viewers}</span>}
        <span className="cat-tag"><CatIcon name={a.category} size={14} /></span>
      </div>
      <button className={'heart-btn' + (on ? ' on' : '')} onClick={() => toggle('wish', a.id)} aria-label={on ? 'Remove from favourites' : 'Add to favourites'} aria-pressed={on}>
        <Heart size={17} fill={on ? 'currentColor' : 'none'} />
      </button>
      <div className="card-body" onClick={() => onOpen(a.id)}>
        <div className="card-title">{a.title}</div>
        <div className="ptags">
          {fixed ? (live ? <span className="ptag">Free delivery</span> : <span className="ptag grey">Sold out</span>) : live ? <span className="ptag">Live auction</span> : <span className="ptag grey">Ended</span>}
          {fixed && live && a.stock <= 5 ? <span className="ptag">Only {a.stock} left</span> : null}
          {!fixed && a.buyNowPrice && live ? <span className="ptag">Buy now</span> : null}
        </div>
        <div className="card-meta">
          <span className="price num">{money(a.currentBid)}</span>
          <span className="mini num">{fixed ? '' : live ? (left != null ? clock(left) : '') : a.bidCount ? 'Sold' : ''}</span>
        </div>
        <div className="sub"><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>@{a.sellerName}</span><Rate r={a.sellerRating} n={a.sellerReviews} /></div>
      </div>
    </div>
  );
}

export const CardSkeletons = ({ n = 6 }) => (
  <div className="grid">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="sk-card"><div className="sk sk-img" /><div className="sk sk-l" /><div className="sk sk-l s" /></div>
    ))}
  </div>
);
