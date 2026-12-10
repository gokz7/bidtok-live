import { useCallback, useEffect, useState } from 'react';
import { Search, Eye, Flame } from 'lucide-react';
import { api, getSocket, mediaUrl } from '../api.js';
import { money, clock, useNow, CATEGORIES } from '../ui.jsx';
import CatIcon from '../CatIcon.jsx';

export default function Discover({ onOpen, onGoLive, user }) {
  const [items, setItems] = useState(null);
  const [offset, setOffset] = useState(0);
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const now = useNow(1000);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/auctions');
      setItems(r.auctions);
      setOffset(r.serverNow - Date.now());
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    const s = getSocket();
    s?.on('lobby_update', load);
    const t = setInterval(load, 8000);
    return () => { s?.off('lobby_update', load); clearInterval(t); };
  }, [load]);

  const shown = (items || []).filter(
    (a) => (cat === 'All' || a.category === cat) && (a.title + a.subtitle + a.sellerName).toLowerCase().includes(q.toLowerCase())
  );

  return (
    <>
      <div className="shop-search">
        <Search size={18} />
        <input placeholder="Search products, sellers..." value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" aria-label="Search">Search</button>
      </div>
      <div className="cats">
        {['All', ...CATEGORIES].map((c) => (
          <button key={c} className={'cat' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>
            <span className="ic">{c === 'All' ? <Flame size={22} /> : <CatIcon name={c} size={22} />}</span>{c}
          </button>
        ))}
      </div>

      <div className="promo">
        <div>
          <b>Live auction deals</b>
          <span>Bid in real time. Highest bid wins.</span>
        </div>
        {user.role === 'seller' && <button className="btn" onClick={onGoLive}>+ Sell</button>}
      </div>
      <div className="sec-title">Trending now</div>

      {err && <div className="error">{err}</div>}
      {items && shown.length === 0 && !err && <div className="empty">No auctions here yet.</div>}

      <div className="grid">
        {shown.map((a) => {
          const live = a.status === 'active';
          const left = a.endsAt - (now + offset);
          return (
            <button key={a.id} className={'card ' + (live ? 'live' : 'done')} onClick={() => onOpen(a.id)}>
              <div className="card-media">
                {a.imageUrl ? <img className="card-img" src={mediaUrl(a.imageUrl)} alt="" loading="lazy" /> : <span>{a.emoji}</span>}
                <span className={'badge' + (live ? '' : ' off')}>{live && <i className="dot" />}{live ? (a.streaming ? 'STREAMING' : 'LIVE') : 'ENDED'}</span>
                <span className="views"><Eye size={12} /> {a.viewers}</span>
                <span className="cat-tag"><CatIcon name={a.category} size={14} /></span>
              </div>
              <div className="card-body">
                <div className="card-title">{a.title}</div>
                <div className="ptags">
                  {live ? <span className="ptag">Live auction</span> : <span className="ptag grey">Ended</span>}
                  {a.buyNowPrice ? <span className="ptag">Buy now</span> : null}
                </div>
                <div className="card-meta">
                  <span className="price num">{money(a.currentBid)}</span>
                  <span className="mini num">{live ? clock(left) + ' left' : 'Sold'}</span>
                </div>
                <div className="mini" style={{ marginTop: 3 }}>@{a.sellerName} · {a.bidCount} bids</div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}
