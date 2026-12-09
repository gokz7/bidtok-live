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
      <div className="search">
        <Search size={18} />
        <input className="input" placeholder="Search live auctions, sneakers..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="chips">
        {['All', ...CATEGORIES].map((c) => (
          <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c !== 'All' && <CatIcon name={c} size={16} />}{c}</button>
        ))}
      </div>

      <div className="banner">
        <div>
          <b><Flame size={12} style={{ verticalAlign: -1 }} /> LIVE DROP EVENT</b>
          <span>Tap any stream to bid in real time.</span>
        </div>
        {user.role === 'seller' && <button className="btn btn-accent" onClick={onGoLive}>+ Go Live</button>}
      </div>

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
                <span className={'badge' + (live ? '' : ' off')}>{live && <i className="dot" />}{live ? 'LIVE' : 'ENDED'}</span>
                <span className="views"><Eye size={12} /> {a.viewers}</span>
                <span className="cat-tag"><CatIcon name={a.category} size={14} /></span>
              </div>
              <div className="card-body">
                <div className="card-title">{a.title}</div>
                <div className="card-meta">
                  <span className="price num">{money(a.currentBid)}</span>
                  <span className="mini num">{live ? clock(left) : 'Sold'}</span>
                </div>
                <div className="mini" style={{ marginTop: 4 }}>@{a.sellerName}</div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}
