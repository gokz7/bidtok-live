import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { api } from '../api.js';
import { CATEGORIES } from '../ui.jsx';
import CatIcon from '../CatIcon.jsx';

// Categories tab: one big row per category with the number of live listings in it.
export default function Categories({ onPick }) {
  const [counts, setCounts] = useState({});
  useEffect(() => {
    api.get('/api/auctions').then((r) => {
      const c = {};
      for (const a of r.auctions) if (a.status === 'active') c[a.category] = (c[a.category] || 0) + 1;
      setCounts(c);
    }).catch(() => {});
  }, []);
  return (
    <>
      <div className="wn-title">Categories</div>
      <div className="catgrid">
        {CATEGORIES.map((c) => (
          <button key={c} className="cattile" onClick={() => onPick(c)}>
            <span className="ct-ic"><CatIcon name={c} size={30} /></span>
            <b>{c}</b>
            <span>{counts[c] || 0} live now</span>
            <ChevronRight size={18} className="chev" />
          </button>
        ))}
      </div>
    </>
  );
}
