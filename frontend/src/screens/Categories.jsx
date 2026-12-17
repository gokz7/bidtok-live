import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ShoppingCart, ChevronRight, X, BarChart3 } from 'lucide-react';
import { api } from '../api.js';
import { CATEGORIES, CatImg } from '../ui.jsx';

const TABS = [['rec', 'Recommended'], ['pop', 'Popular'], ['az', 'A-Z']];
// "live" only when a seller is really streaming; otherwise say how many items are for sale
const viewersText = (n, live = 0, items = 0) => (n > 0 ? `${n} Viewer${n === 1 ? '' : 's'}` : live > 0 ? `${live} live` : items > 0 ? `${items} item${items === 1 ? '' : 's'}` : 'No items yet');
const Dot = ({ on = true }) => <span className={'vdot' + (on ? '' : ' off')}><BarChart3 size={10} strokeWidth={3} /></span>;

// Categories tab: Trending Today strip, then every category as a card with its live viewers.
export default function Categories({ onPick, onSearch, onCart }) {
  const [stats, setStats] = useState({});
  const [tab, setTab] = useState('rec');
  const [q, setQ] = useState('');
  const catsRef = useRef(null);
  useEffect(() => {
    api.get('/api/auctions').then((r) => {
      const c = {};
      for (const a of r.auctions) {
        if (a.status !== 'active') continue;
        const x = c[a.category] || (c[a.category] = { live: 0, items: 0, viewers: 0 });
        x.items += 1;
        if (a.streaming) { x.live += 1; x.viewers += a.viewers || 0; }
      }
      setStats(c);
    }).catch(() => {});
  }, []);
  const v = (c) => stats[c]?.viewers || 0;
  const trending = useMemo(() => CATEGORIES.filter((c) => stats[c]?.items).sort((a, b) => v(b) - v(a) || stats[b].live - stats[a].live || stats[b].items - stats[a].items).slice(0, 10), [stats]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    if (tab === 'az') return [...CATEGORIES].sort((a, b) => a.localeCompare(b));
    if (tab === 'pop') return [...CATEGORIES].sort((a, b) => v(b) - v(a) || (stats[b]?.live || 0) - (stats[a]?.live || 0) || (stats[b]?.items || 0) - (stats[a]?.items || 0));
    return CATEGORIES;
  }, [tab, stats]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div className="hm-top cat-top">
        <form className="hm-search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) onSearch(q.trim()); }}>
          <Search size={20} />
          <input placeholder="Search ShopOn" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" aria-label="Search products" />
          {q && <button type="button" className="clear" onClick={() => setQ('')} aria-label="Clear search"><X size={16} /></button>}
        </form>
        <button className="hm-gift" onClick={onCart} aria-label="Cart"><ShoppingCart size={18} /></button>
      </div>

      {trending.length > 0 && (
        <>
          <div className="cx-head"><h2>Trending Today</h2><button onClick={() => catsRef.current?.scrollIntoView({ behavior: 'smooth' })}>Show All<ChevronRight size={16} /></button></div>
          <div className="trend">
            {trending.map((c) => (
              <button key={c} className="trend-i" onClick={() => onPick(c)}>
                <span className="tr-img"><CatImg c={c} size={38} /></span>
                <span className="tr-t"><b>{c}</b><span><Dot on={v(c) > 0 || !!stats[c]?.live} />{viewersText(v(c), stats[c]?.live, stats[c]?.items)}</span></span>
              </button>
            ))}
          </div>
        </>
      )}

      <h2 className="cx-h2" ref={catsRef}>Categories</h2>
      <div className="cx-tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="cx-grid">
        {list.map((c) => (
          <button key={c} className="cx-card" onClick={() => onPick(c)}>
            <b>{c}</b>
            <span className="cx-img"><CatImg c={c} size={78} /></span>
            <span className="cx-v"><Dot on={v(c) > 0 || !!stats[c]?.live} />{viewersText(v(c), stats[c]?.live, stats[c]?.items)}</span>
          </button>
        ))}
      </div>
    </>
  );
}
