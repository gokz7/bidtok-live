import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getSocket } from './api.js';

const Ctx = createContext(null);
export const useShop = () => useContext(Ctx);

// Favourites, cart and the unread-notification count, shared by every screen.
export function ShopProvider({ toast, children }) {
  const [wish, setWish] = useState(new Set());
  const [cart, setCart] = useState(new Set());
  const [unread, setUnread] = useState(0);
  const [dmUnread, setDmUnread] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const [s, u, d] = await Promise.all([api.get('/api/saves'), api.get('/api/notifications/unread'), api.get('/api/dm/unread')]);
      setWish(new Set(s.wish));
      setCart(new Set(s.cart));
      setUnread(u.unread);
      setDmUnread(d.unread);
    } catch { /* offline: keep what we have */ }
  }, []);

  useEffect(() => {
    refresh();
    const ping = () => {
      api.get('/api/notifications/unread').then((u) => setUnread(u.unread)).catch(() => {});
      api.get('/api/dm/unread').then((d) => setDmUnread(d.unread)).catch(() => {});
    };
    const t = setInterval(ping, 30000);
    const s = getSocket();
    s?.on('notif', ping);
    s?.on('dm', ping);
    return () => { clearInterval(t); s?.off('notif', ping); s?.off('dm', ping); };
  }, [refresh]);

  // optimistic toggle; rolls back (and says why) if the server refuses
  const toggle = useCallback(async (kind, id) => {
    const set = kind === 'wish' ? wish : cart;
    const setter = kind === 'wish' ? setWish : setCart;
    const was = set.has(id);
    const flip = (on) => setter((p) => { const n = new Set(p); on ? n.add(id) : n.delete(id); return n; });
    flip(!was);
    try {
      const r = await api.post(`/api/saves/${kind}/${id}`);
      flip(r.on);
      toast(kind === 'wish' ? (r.on ? 'Added to favourites' : 'Removed from favourites') : (r.on ? 'Added to cart' : 'Removed from cart'));
    } catch (e) {
      flip(was);
      toast(e.message);
    }
  }, [wish, cart, toast]);

  const value = useMemo(() => ({ wish, cart, unread, setUnread, dmUnread, setDmUnread, toggle, refresh }), [wish, cart, unread, dmUnread, toggle, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
