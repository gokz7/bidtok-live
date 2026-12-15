import { useEffect, useState } from 'react';
import { Gavel } from 'lucide-react';

// Opening screen: yellow, floating products, Wowbid's own mark. Shown once per app launch.
const ITEMS = [
  ['👟', '6%', '10%', 54, 0], ['🎧', '70%', '6%', 50, 0.4], ['📷', '78%', '30%', 44, 0.8], ['👜', '4%', '34%', 50, 1.2],
  ['🃏', '80%', '58%', 46, 0.2], ['🎮', '8%', '66%', 52, 0.6], ['⌚', '66%', '80%', 46, 1], ['💎', '30%', '86%', 40, 1.4],
  ['🧢', '48%', '12%', 40, 0.9], ['🪴', '86%', '82%', 38, 0.3],
];
export default function Splash({ onDone }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setOut(true), 2100);
    const b = setTimeout(onDone, 2500);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={'splash' + (out ? ' out' : '')}>
      {ITEMS.map(([e, x, y, s, d], i) => <span key={i} className="sp-item" style={{ left: x, top: y, fontSize: s, animationDelay: `${d}s` }}>{e}</span>)}
      <div className="sp-logo"><Gavel size={58} strokeWidth={2.4} /></div>
      <div className="sp-name">Wowbid</div>
      <div className="sp-pill">Bid Now! ››</div>
    </div>
  );
}
