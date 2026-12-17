import { useEffect, useState } from 'react';
import { Logo } from './ui.jsx';

// Opening screen: yellow, floating products, ShopOn's own mark. Shown once per app launch.
const ITEMS = [
  ['👟', '6%', '10%', 73, 0], ['🎧', '70%', '6%', 68, 0.4], ['📷', '78%', '30%', 59, 0.8], ['👜', '4%', '34%', 68, 1.2],
  ['🃏', '80%', '58%', 62, 0.2], ['🎮', '3%', '76%', 70, 0.6], ['⌚', '56%', '80%', 62, 1], ['💎', '30%', '86%', 54, 1.4],
  ['🧢', '48%', '12%', 54, 0.9], ['🪴', '84%', '86%', 51, 0.3],
];
export default function Splash({ onDone }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setOut(true), 2800);
    const b = setTimeout(onDone, 3200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={'splash' + (out ? ' out' : '')}>
      {ITEMS.map(([e, x, y, s, d], i) => <span key={i} className="sp-item" style={{ left: x, top: y, fontSize: s, animationDelay: `${d}s` }}>{e}</span>)}
      <div className="sp-logo"><Logo size={132} /></div>
      <div className="sp-name">ShopOn</div>
      <div className="sp-pill">Shop live ››</div>
      <div className="sp-quote">“Every Win matters”</div>
    </div>
  );
}
