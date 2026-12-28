import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X, Flame, SlidersHorizontal, PackageSearch, Bell, MessageSquareText, ShoppingCart } from 'lucide-react';
import { api, getSocket, mediaUrl } from '../api.js';
import { useNow, CATEGORIES, CatImg, Sheet, Empty, money, clock, Avatar, GenieIcon } from '../ui.jsx';
import { CardSkeletons } from '../Card.jsx';
import { PostViewer } from '../PostGrid.jsx';
import { AvatarFace, AVATARS } from '../AiHost.jsx';

const SORTS = [['rec', 'Recommended'], ['end', 'Ending soon'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['bids', 'Most bids']];
const EMPTY_F = { min: '', max: '', buyNow: false, streaming: false, ended: false };

function ShowCard({ a, left, onOpen }) {
  const live = a.status === 'active';
  const fixed = a.kind === 'fixed';
  return (
    <button className="show" onClick={() => onOpen(a.id)}>
      <div className="sh-host"><Avatar name={a.sellerName} /><b>{a.sellerName}</b></div>
      <div className="sh-media">
        {a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" loading="lazy" /> : <CatImg c={a.category} size={84} />}
        {live && (a.streaming || a.aiHost) ? <span className="livepill">Live • {a.viewers}</span> : !live ? <span className="livepill off">{fixed ? 'Sold out' : 'Ended'}</span> : !fixed ? <span className="livepill auc">Auction · {clock(left)}</span> : <span className="livepill buy">Buy now</span>}
      </div>
      <div className="sh-title">{a.title}</div>
      <div className="sh-sub"><em>{a.category}</em> • {money(a.currentBid)}{fixed ? '' : a.bidCount ? ` · ${a.bidCount} bids` : ' starts'}</div>
    </button>
  );
}

export default function Discover({ onOpen, onNav, toast, cat0 = 'All', q0 = '' }) {
  const [posts, setPosts] = useState([]);
  const [openPost, setOpenPost] = useState(null);
  const [items, setItems] = useState(null);
  const [offset, setOffset] = useState(0);
  const [cat, setCat] = useState(cat0);
  const [q, setQ] = useState(q0);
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
    const lp = () => api.get('/api/feed').then((r) => setPosts(r.posts || [])).catch(() => {});
    lp();
    const t = setInterval(lp, 20000);
    return () => clearInterval(t);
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
    else r = [...r].sort((a, b) => live(a) - live(b) || (b.streaming ? 1 : 0) - (a.streaming ? 1 : 0) || b.viewers - a.viewers || (a.kind === 'auction' ? 0 : 1) - (b.kind === 'auction' ? 0 : 1) || a.endsAt - b.endsAt); // live streams first, then auctions ending soonest, then products
    return r;
  }, [items, cat, q, sort, f]);

  const streaming = (items || []).filter((a) => a.status === 'active' && a.streaming);
  const browsing = !q && cat === 'All' && sort === 'rec' && !active;
  // On the plain "For You" view, posts are mixed in after every third show. With a search, category, sort or filter, only shows are listed.
  const feedItems = useMemo(() => {
    const out = shown.map((a) => ({ k: 's' + a.id, a }));
    if (!browsing || !posts.length) return out;
    const mixed = []; let pi = 0;
    out.forEach((it, i) => { mixed.push(it); if ((i + 1) % 3 === 0 && pi < posts.length) { mixed.push({ k: 'p' + posts[pi].id, p: posts[pi] }); pi++; } });
    while (pi < posts.length) { mixed.push({ k: 'p' + posts[pi].id, p: posts[pi] }); pi++; }
    return mixed;
  }, [shown, posts, browsing]);

  const tiles = ['All', ...CATEGORIES];
  return (
    <>
      <div className="hm-top">
        <form className="hm-search" onSubmit={(e) => { e.preventDefault(); e.target.querySelector('input').blur(); }}>
          <Search size={22} />
          <input placeholder="Search ShopOn" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" aria-label="Search products" />
          {q && <button type="button" className="clear" onClick={() => setQ('')} aria-label="Clear search"><X size={18} /></button>}
        </form>
        <button className="hm-ic gn-btn" onClick={() => onNav('genie')} aria-label="Genie"><GenieIcon size={30} /></button>
        <button className="hm-ic" onClick={() => onNav('inbox', { start: 'messages' })} aria-label="Messages"><MessageSquareText size={26} /></button>
        <button className="hm-ic" onClick={() => onNav('inbox')} aria-label="Notifications"><Bell size={26} /></button>
        <button className="hm-gift" onClick={() => onNav('cart')} aria-label="Cart"><ShoppingCart size={22} /></button>
      </div>

      <div className="tiles">
        {tiles.map((c) => (
          <button key={c} className={'tile2' + (cat === c ? ' on' : '')} onClick={() => setCat(c)} aria-pressed={cat === c}>
            <b>{c === 'All' ? 'For You' : c}</b>
            <span className="t2-img">{c === 'All' ? <Flame size={54} /> : <CatImg c={c} size={54} />}</span>
          </button>
        ))}
      </div>

      <div className="sortrow hm-sortrow">
        <button className={'sortchip' + (active ? ' on' : '')} onClick={() => setSheet(true)}><SlidersHorizontal size={14} />Filter{active ? ` (${active})` : ''}</button>
        {SORTS.map(([k, l]) => <button key={k} className={'sortchip' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{l}</button>)}
      </div>

      {err && <div className="error">{err}</div>}
      {!items && !err && <CardSkeletons />}
      {items && feedItems.length === 0 && !err && (
        <Empty icon={PackageSearch} title="No shows found" text="Try a different search, or clear your filters."
          action={q || cat !== 'All' || active > 0 ? <button className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setCat('All'); setF(EMPTY_F); setSort('rec'); }}>Clear all</button> : null} />
      )}
      <div className="shows">{feedItems.map((it) => (it.p ? <PostTile key={it.k} p={it.p} onOpen={setOpenPost} /> : <ShowCard key={it.k} a={it.a} left={it.a.endsAt - clock0} onOpen={onOpen} />))}</div>
      {openPost && <PostViewer post={openPost} onClose={() => setOpenPost(null)} onOpenLot={onOpen} toast={toast} onDeleted={(id) => setPosts((l) => l.filter((x) => x.id !== id))} />}

      {sheet && <FilterSheet f={f} onApply={(n) => { setF(n); setSheet(false); }} onClose={() => setSheet(false)} />}
    </>
  );
}

// A posted photo, video or AI avatar video in the same grid as the shows. Never carries the red LIVE tag.
function PostTile({ p, onOpen }) {
  const av = p.ai && (AVATARS.find((x) => x.id === p.ai) || AVATARS[0]);
  return (
    <button className="show" onClick={() => onOpen(p)}>
      <div className="sh-host"><Avatar name={p.username} /><b>{p.username}</b></div>
      <div className="sh-media">
        {p.ai ? <span className="postface" style={{ background: `radial-gradient(circle at 50% 30%, ${av.bg[0]}, ${av.bg[1]})` }}><AvatarFace id={p.ai} size={130} /></span>
          : p.mediaUrl && p.mediaType === 'video' ? <video src={mediaUrl(p.mediaUrl) + '#t=0.1'} preload="metadata" muted playsInline />
          : p.mediaUrl ? <img src={mediaUrl(p.mediaUrl)} alt="" loading="lazy" /> : <CatImg c={p.auction?.category} size={84} />}
        <span className="livepill auc">{p.ai ? 'AI video' : p.mediaType === 'video' ? 'Video' : 'Photo'}</span>
      </div>
      <div className="sh-title">{p.caption || 'New post'}</div>
      <div className="sh-sub"><em>Post</em> • {p.likes} like{p.likes === 1 ? '' : 's'}</div>
    </button>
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
      <Toggle k="buyNow" label="Buy now available" sub="Fixed-price products and auctions with Buy Now" />
      <Toggle k="streaming" label="Streaming live" sub="Sellers broadcasting right now" />
      <Toggle k="ended" label="Include sold out and ended" sub="Items that have sold out or ended" />
    </Sheet>
  );
}
