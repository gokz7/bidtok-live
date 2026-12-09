import { Shirt, Watch, Gem, Gamepad2, Tag } from 'lucide-react';

export function Sneaker({ size = 20, strokeWidth = 2, ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
      <path d="M3 16V8.2A1.2 1.2 0 0 1 4.2 7H6a1.4 1.4 0 0 1 1.1.55l.55.7c.85 1.1 2.1 1.85 3.5 2.05l5.1.75c2 .3 3.6 1.7 4.15 3.6l.35 1.35v1z" />
      <path d="M2.5 20h19" /><path d="M10 9.5l1.6-1.6" /><path d="M12.6 11l1.6-1.6" />
    </svg>
  );
}

const MAP = { Sneakers: Sneaker, Fashion: Shirt, Watches: Watch, Collectibles: Gem, Tech: Gamepad2 };
export default function CatIcon({ name, size = 18 }) {
  const I = MAP[name] || Tag;
  return <I size={size} />;
}
