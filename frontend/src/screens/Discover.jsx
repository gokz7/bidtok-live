import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X, Flame, Heart, ShoppingCart, SlidersHorizontal, Zap, PackageSearch, Eye } from 'lucide-react';
import { api, getSocket, mediaUrl } from '../api.js';
import { useNow, CATEGORIES, Sheet, Empty } from '../ui.jsx';
import CatIcon from '../CatIcon.jsx';
import { ProductCard, CardSkeletons } from '../Card.jsx';
import { useShop } from '../store.jsx';

const SORTS = [['rec', 'Recommended'], ['end', 'Ending soon'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['bids', 'Most bids']];
const EMPTY_F = { min: '', max: '', buyNow: false, streaming: false, ended: false };

export default function Discover({ user, onOpen, onGoLive, onNav }) {
  const { wish, cart } = useShop();
  const [items, setItems] = useState(null);
  const [offset, setOffset] = useState(0);
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('rec');
  const [f, setF] = useState(EMPTY_F);
  const [sheet, setSheet] = useState(false);
  const [err, setErr] = useState('');
  const now = useNow(1000);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/auctions');
      setItems(r.auctions);
      setOffset(r.serverNow - Date.now());
      setErr('');
    } catch (e) { setErr(e.message); }
  }, []);

  useEffect(() => {
    load();
    const s = getSocket();
    s?.on('lobby_update', load);
    const t = setInterval(load, 8000);
    return () => { s?.off('lobby_update', load); clearInterval(t); };
  }, [load]);

  const active = (f.min ? 1 : 0) + (f.max ? 1 : 0) + (f.buyNow ? 1 : 0) + (f.streaming ? 1 : 0) + (f.ended ? 1 : 0);
  const clock0 = now + offset;

  const shown = useMemo(() => {
    const min = Number(f.min) || 0, max = Number(f.max) || Infinity;
    const term = q.trim().toLowerCase();
    let r = (items || []).filter((a) =>
      (f.ended || a.status === 'active') &&
      (cat === 'All' || a.category === cat) &&
      (!term || `${a.title} ${a.subtitle || ''} ${a.sellerName} ${a.category}`.toLowerCase().includes(term)) &&
      a.currentBid >= min && a.currentBid <= max &&
      (!f.buyNow || a.buyNowPrice) && (!f.streaming || a.streaming)
    );
    const live = (a) => (a.status === 'active' ? 0 : 1);
    if (sort === 'end') r = [...r].sort((a, b) => live(a) - live(b) || a.endsAt - b.endsAt);
    else if (sort === 'low') r = [...r].sort((a, b) => a.currentBid - b.currentBid);
    else if (sort === 'high') r = [...r].sort((a, b) => b.currentBid - a.currentBid);
    else if (sort === 'bids') r = [...r].sort((a, b) => b.bidCount - a.bidCount);
    else r = [...r].sort((a, b) => live(a) - live(b) || (b.streaming ? 1 : 0) - (a.streaming ? 1 : 0) || b.viewers - a.viewers);
    return r;
  }, [items, cat, q, sort, f]);

  const liveNow = (items || []).filter((a) => a.status === 'active');
  const streaming = liveNow.filter((a) => a.streaming);
  const browsing = !q && cat === 'All' && sort === 'rec' && !active;

  return (
    <>
      <div className="topbar">
        <div className="brand"><span className="logo"><Zap size={18} /></span><span>BidTok<em>.live</em></span></div>
        <div className="tb-actions">
          <button className="tb-btn" onClick={() => onNav('saved')} aria-label="Favourites"><Heart size={24} />{wish.size > 0 && <span className="count-badge">{wish.size}</span>}</button>
          <button className="tb-btn" onClick={() => onNav('cart')} aria-label="Cart"><ShoppingCart size={24} />{cart.size > 0 && <span className="count-badge">{cart.size}</span>}</button>
        </div>
      </div>

      <form className="search" onSubmit={(e) => { e.preventDefault(); e.target.querySelector('input').blur(); }}>
        <Search size={18} />
        <input placeholder="Search products and sellers" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
        {q && <button type="button" className="clear" onClick={() => setQ('')} aria-label="Clear search"><X size={18} /></button>}
        <button className="search-go">Search</button>
      </form>

      <div className="cats">
        {['All', ...CATEGORIES].map((c) => (
          <button key={c} className={'cat' + (cat === c ? ' on' : '')} onClick={() => setCat(c)} aria-pressed={cat === c}>
            <span className="ic">{c === 'All' ? <Flame size={22} /> : <CatIcon name={c} size={22} />}</span>{c}
          </button>
        ))}
      </div>

      {browsing && (
        <div className="promo">
          <div>
            <b>{liveNow.length ? `${liveNow.length} live auction${liveNow.length > 1 ? 's' : ''} on now` : 'Live auction deals'}</b>
            <span>Highest bid wins when the clock hits zero.</span>
          </div>
          {user.role === 'seller' && <button className="btn" onClick={onGoLive}>+ Sell</button>}
        </div>
      )}

      {browsing && streaming.length > 0 && (
        <>
          <div className="sec-title">Live now <span className="mini">{streaming.length} streaming</span></div>
          <div className="lstrip">
            {streaming.map((a) => (
              <button key={a.id} className="lcard" onClick={() => onOpen(a.id)}>
                <div className="card-media">
                  {a.imageUrl ? <img className="card-img" src={mediaUrl(a.imageUrl)} alt="" /> : <span>{a.emoji}</span>}
                  <span className="badge"><i className="dot" />LIVE</span>
                  <span className="views"><Eye size={12} /> {a.viewers}</span>
                </div>
                <div className="card-body"><div className="card-title" style={{ minHeight: 0, fontSize: 13 }}>{a.title}</div><div className="mini">@{a.sellerName}</div></div>
              </button>
            ))}
          </div>
        </>
      )}

      <div className="sortrow">
        <button className={'sortchip' + (active ? ' on' : '')} onClick={() => setSheet(true)}><SlidersHorizontal size={14} />Filter{active ? ` (${active})` : ''}</button>
        {SORTS.map(([k, l]) => <button key={k} className={'sortchip' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{l}</button>)}
      </div>

      <div className="sec-title">{q ? `Results for "${q}"` : cat === 'All' ? 'Trending now' : cat} <span className="mini">{items ? `${shown.length} item${shown.length === 1 ? '' : 's'}` : ''}</span></div>

      {err && <div className="error">{err}</div>}
      {!items && !err && <CardSkeletons />}
      {items && shown.length === 0 && !err && (
        <Empty icon={PackageSearch} title="No products found" text="Try a different search, or clear your filters."
          action={(q || cat !== 'All' || active) && <button className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setCat('All'); setF(EMPTY_F); setSort('rec'); }}>Clear all</button>} />
      )}
      <div className="grid">{shown.map((a, i) => <ProductCard key={a.id} a={a} delay={i} left={a.endsAt - clock0} onOpen={onOpen} />)}</div>

      {sheet && <FilterSheet f={f} onApply={(n) => { setF(n); setSheet(false); }} onClose={() => setSheet(false)} />}
    </>
  );
}

function FilterSheet({ f, onApply, onClose }) {
  const [d, setD] = useState(f);
  const num = (k) => (e) => setD({ ...d, [k]: e.target.value.replace(/\D/g, '').slice(0, 7) });
  const Toggle = ({ k, label, sub }) => (
    <button type="button" className="camopt" style={{ marginTop: 8 }} onClick={() => setD({ ...d, [k]: !d[k] })} aria-pressed={d[k]}>
      <span className="grow"><b style={{ fontSize: 14 }}>{label}</b><span className="mini">{sub}</span></span>
      <span className="tog" aria-hidden="true" />
    </button>
  );
  return (
    <Sheet title="Filter" onClose={onClose} footer={<>
      <button className="btn btn-ghost" onClick={() => setD({ ...d, ...EMPTY_F })}>Reset</button>
      <button className="btn btn-accent" onClick={() => onApply(d)}>Show results</button>
    </>}>
      <div className="sec-h" style={{ marginTop: 4 }}>Price range</div>
      <div className="row2">
        <input className="input" inputMode="numeric" placeholder="Min ₹" value={d.min} onChange={num('min')} aria-label="Minimum price" />
        <input className="input" inputMode="numeric" placeholder="Max ₹" value={d.max} onChange={num('max')} aria-label="Maximum price" />
      </div>
      <div className="sec-h">Show only</div>
      <Toggle k="buyNow" label="Buy Now available" sub="Skip the bidding and buy instantly" />
      <Toggle k="streaming" label="Streaming live" sub="Sellers broadcasting right now" />
      <Toggle k="ended" label="Include ended auctions" sub="Items that have already sold" />
    </Sheet>
  );
}
