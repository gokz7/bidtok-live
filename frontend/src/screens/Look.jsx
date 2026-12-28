import { useEffect, useState } from 'react';
import { api, mediaUrl } from '../api.js';
import { money } from '../ui.jsx';

// "Complete the look": items that go with the ones you are viewing or have in your cart. Shows nothing when there is not enough evidence.
export default function Look({ ids, onOpen, title = 'Complete the look', style }) {
  const [items, setItems] = useState(null);
  const key = ids.join(',');
  useEffect(() => {
    let live = true;
    if (!key) { setItems([]); return undefined; }
    api.get('/api/genie/pairs?ids=' + key).then((r) => live && setItems(r.items || [])).catch(() => live && setItems([]));
    return () => { live = false; };
  }, [key]);
  if (!items || items.length === 0) return null;
  return (
    <div className="look" style={style}>
      <div className="sec-h">{title}</div>
      <div className="look-row">
        {items.map((a) => (
          <button key={a.id} className="look-card" onClick={() => onOpen(a.id)}>
            <span className="look-img">{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" loading="lazy" /> : a.emoji}</span>
            <b>{a.title}</b>
            <span className="look-price">{a.kind === 'auction' ? 'From ' : ''}{money(a.price)}</span>
            <em>{a.why}</em>
          </button>
        ))}
      </div>
    </div>
  );
}
