export const money = (n) => '\u20b9' + Number(n).toLocaleString('en-IN');

export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const CATEGORIES = ['Sneakers', 'Fashion', 'Watches', 'Collectibles', 'Tech'];
export const CAT_EMOJI = { Sneakers: '\u{1F45F}', Fashion: '\u{1F9E5}', Watches: '\u231A', Collectibles: '\u{1F409}', Tech: '\u{1F3AE}' };

// Re-render every `ms` so countdowns tick. Returns Date.now().
import { useEffect, useState } from 'react';
export function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
