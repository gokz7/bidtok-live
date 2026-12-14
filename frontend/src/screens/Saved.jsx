import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import { api } from '../api.js';
import { PageHead, Empty, useNow } from '../ui.jsx';
import { ProductCard, CardSkeletons } from '../Card.jsx';
import { useShop } from '../store.jsx';

export default function Saved({ onBack, onOpen, toast }) {
  const { wish } = useShop();
  const [items, setItems] = useState(null);
  const [offset, setOffset] = useState(0);
  const now = useNow(1000);
  useEffect(() => {
    api.get('/api/saves/wish').then((r) => { setItems(r.auctions); setOffset(0); }).catch((e) => { toast(e.message); setItems([]); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // un-hearting removes the card right away
  const shown = (items || []).filter((a) => wish.has(a.id));
  return (
    <div className="app flush">
      <PageHead title="Favourites" onBack={onBack} />
      {!items && <div style={{ marginTop: 14 }}><CardSkeletons n={4} /></div>}
      {items && shown.length === 0 && <Empty icon={Heart} title="No favourites yet" text="Tap the heart on any product to save it here." action={<button className="btn btn-accent btn-sm" onClick={onBack}>Browse products</button>} />}
      <div className="grid" style={{ marginTop: 14 }}>{shown.map((a, i) => <ProductCard key={a.id} a={a} delay={i} left={a.endsAt - (now + offset)} onOpen={onOpen} />)}</div>
    </div>
  );
}
