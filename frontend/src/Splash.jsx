import { useEffect, useState } from 'react';
import { Logo } from './ui.jsx';

// Opening screen: yellow, floating products, ShopOn's own mark. Shown once per app launch.
const ITEMS = [
  ['sneakers', '4%', '8%', 92, 0], ['electronics', '66%', '5%', 84, 0.4], ['watches', '72%', '27%', 78, 0.8], ['fashion', '2%', '32%', 88, 1.2],
  ['collectibles', '74%', '55%', 82, 0.2], ['video-games', '3%', '72%', 86, 0.6], ['jewellery', '58%', '78%', 76, 1], ['tech', '34%', '84%', 74, 1.4],
  ['trading-cards', '40%', '6%', 70, 0.9], ['home---garden', '76%', '84%', 72, 0.3],
];
// Real photos: drop files named 1.jpg ... 10.jpg into frontend/public/splash/. Any slot without a photo falls back to the 3D picture.
function Floater({ n, fallback, x, y, size, delay }) {
  const [src, setSrc] = useState(`/splash/${n}.jpg`);
  const photo = src.startsWith('/splash/');
  return (
    <img className={'sp-item' + (photo ? ' sp-photo' : '')} src={src} alt="" width={photo ? size : size} height={photo ? size : size}
      onError={() => setSrc(`/cat/${fallback}.png`)} style={{ left: x, top: y, animationDelay: `${delay}s` }} />
  );
}
export default function Splash({ onDone }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setOut(true), 2800);
    const b = setTimeout(onDone, 3200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={'splash' + (out ? ' out' : '')}>
      {ITEMS.map(([e, x, y, s, d], i) => <Floater key={i} n={i + 1} fallback={e} x={x} y={y} size={s} delay={d} />)}
      <div className="sp-logo"><Logo size={132} /></div>
      <div className="sp-name">ShopOn</div>
      <div className="sp-pill">Shop live ››</div>
      <div className="sp-quote">Every Win matters</div>
    </div>
  );
}
