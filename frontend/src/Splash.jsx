import { useEffect, useRef, useState } from 'react';
import { Logo } from './ui.jsx';

// Opening screen: products orbit the logo on two counter-rotating rings, ripples pulse behind it.
// Real photos: put 1.jpg ... 10.jpg in frontend/public/splash/. A slot without a photo falls back to a 3D picture.
const FALLBACK = ['sneakers', 'watches', 'electronics', 'fashion', 'collectibles', 'video-games', 'jewellery', 'tech', 'trading-cards', 'home---garden'];
const RINGS = [
  { ids: [1, 3, 5, 7], R: 'min(114px, 31.5vw)', size: 48, dur: 16, dir: 'normal' },
  { ids: [2, 4, 6, 8, 9, 10], R: 'min(150px, 40.5vw)', size: 56, dur: 24, dir: 'reverse' },
];

function Card({ n, size, ang, dur, dir }) {
  const [src, setSrc] = useState(`/splash/${n}.jpg`);
  const photo = src.startsWith('/splash/');
  const back = dir === 'normal' ? 'reverse' : 'normal';
  return (
    <span className="orb-slot" style={{ width: size, height: size, margin: `${-size / 2}px 0 0 ${-size / 2}px`, transform: `rotate(${ang}deg) translateY(calc(var(--R) * -1)) rotate(${-ang}deg)` }}>
      <img className={'orb-card' + (photo ? ' sp-photo' : '')} src={src} alt="" style={{ animationDuration: `${dur}s`, animationDirection: back }}
        onError={() => setSrc(`/cat/${FALLBACK[n - 1]}.png`)} />
    </span>
  );
}

export default function Splash({ onDone, onOut }) {
  const [out, setOut] = useState(false);
  const cb = useRef({ onDone, onOut }); // keep the timers running even when the parent re-renders with new callbacks
  cb.current = { onDone, onOut };
  useEffect(() => {
    const a = setTimeout(() => { setOut(true); cb.current.onOut?.(); }, 3400);
    const b = setTimeout(() => cb.current.onDone?.(), 3900);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  return (
    <div className={'splash' + (out ? ' out' : '')}>
      <div className="sp-stage">
        <i className="sp-ripple" /><i className="sp-ripple r2" /><i className="sp-ripple r3" />
        {RINGS.map((r, k) => (
          <div className="orb-in" key={k} style={{ '--R': r.R, animationDelay: `${0.15 + k * 0.2}s` }}>
            <div className="orb" style={{ animationDuration: `${r.dur}s`, animationDirection: r.dir }}>
              {r.ids.map((n, i) => <Card key={n} n={n} size={r.size} ang={(360 / r.ids.length) * i + k * 30} dur={r.dur} dir={r.dir} />)}
            </div>
          </div>
        ))}
        <div className="sp-logo"><Logo size={132} /></div>
      </div>
      <div className="sp-name">ShopOn</div>
      <div className="sp-pill">Shop live ››</div>
      <div className="sp-quote">Every Win matters</div>
    </div>
  );
}
