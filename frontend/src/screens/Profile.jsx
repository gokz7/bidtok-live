import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Headphones, Settings as Gear, Wallet, Box, Truck, Star, PackageOpen, MapPin, Heart, ShoppingCart, LayoutDashboard, Store, Video, PlusSquare, Radio } from 'lucide-react';
import { api } from '../api.js';
import { Avatar, Stars } from '../ui.jsx';
import { useShop } from '../store.jsx';
import PostGrid from '../PostGrid.jsx';
import { HelpSheet } from './Settings.jsx';

export default function Profile({ user, onNav, onOpen, toast }) {
  const { wish, cart } = useShop();
  const [orders, setOrders] = useState(null);
  const [stats, setStats] = useState(null);
  const [rev, setRev] = useState(null);
  const [posts, setPosts] = useState(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    api.get('/api/orders').then((r) => setOrders(r.orders)).catch(() => {});
    api.get(`/api/users/${user.id}`).then((r) => setStats(r.stats)).catch(() => {});
    api.get(`/api/users/${user.id}/posts`).then((r) => setPosts(r.posts)).catch(() => setPosts([]));
    if (user.role === 'seller') api.get(`/api/users/${user.id}/reviews`).then(setRev).catch(() => {});
  }, [user.id, user.role]);

  const n = (f) => (orders || []).filter(f).length;
  const STAT = [
    ['To pay', Wallet, 'pay', n((o) => o.status === 'pending_payment')],
    ['To ship', Box, 'ship', n((o) => ['paid', 'paid_simulated'].includes(o.status))],
    ['To receive', Truck, 'sent', n((o) => o.status === 'shipped')],
    ['To review', Star, 'rev', n((o) => o.status === 'delivered' && o.rating == null)],
  ];
  const Row = ({ icon: Icon, label, count, onClick }) => (
    <button className="wrow" onClick={onClick}><Icon size={21} />{label}{count > 0 && <span className="count-chip">{count}</span>}<ChevronRight size={18} className="chev" /></button>
  );
  const seller = user.role === 'seller';

  return (
    <>
      <div className="pf-top">
        <button onClick={() => setHelp(true)} aria-label="Help"><Headphones size={24} /></button>
        <button onClick={() => onNav('settings')} aria-label="Settings"><Gear size={24} /></button>
      </div>
      <div className="pf-id">
        <Avatar name={user.username} red />
        <div style={{ minWidth: 0 }}>
          <div className="pf-name"><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.username}</span><ChevronDown size={16} /></div>
          <div className="pf-handle">@{user.username} · {seller ? 'Seller' : 'Buyer'}{rev?.count > 0 ? ` · ${rev.average.toFixed(1)}★ (${rev.count})` : ''}</div>
          <div className="pf-handle" style={{ marginTop: 2 }}>{stats ? `${stats.following} following · ${stats.followers} followers` : ''}</div>
        </div>
      </div>

      <div className="wcard" style={{ marginTop: 0 }}>
        <div className="wcard-h">Your orders<button className="all" onClick={() => onNav('orders')}>View all<ChevronRight size={16} /></button></div>
        <div className="ostat">
          {STAT.map(([l, Icon, k, c]) => (
            <button key={k} onClick={() => onNav('orders', { startTab: k })}>
              <span className="ic"><Icon size={26} strokeWidth={1.7} />{c > 0 && <span className="n">{c}</span>}</span>{l}
            </button>
          ))}
          <button onClick={() => toast('Returns and refunds are not available yet')}><span className="ic"><PackageOpen size={26} strokeWidth={1.7} /></span>Returns</button>
        </div>
      </div>

      <div className="wcard">
        <Row icon={MapPin} label="Address" onClick={() => onNav('address')} />
      </div>
      <div className="wcard">
        <Row icon={ShoppingCart} label="Cart" count={cart.size} onClick={() => onNav('cart')} />
        <Row icon={Heart} label="Favourites" count={wish.size} onClick={() => onNav('saved')} />
      </div>

      {seller && (
        <>
          <div className="sub-label">Seller tools</div>
          <div className="wcard" style={{ marginTop: 8 }}>
            <Row icon={Radio} label="Go LIVE with a product" onClick={() => onNav('sell', { live: true })} />
            <Row icon={Store} label="Sell a product" onClick={() => onNav('sell')} />
            <Row icon={PlusSquare} label="Create a post" onClick={() => onNav('post')} />
            <Row icon={LayoutDashboard} label="Seller dashboard" onClick={() => onNav('dashboard')} />
            <Row icon={Box} label="Sales to ship" onClick={() => onNav('sales')} />
            <Row icon={Video} label="My shop page" onClick={() => onNav('seller', { id: user.id })} />
          </div>
        </>
      )}

      <div className="sec-title" style={{ marginTop: 18 }}>My videos <span className="mini">{posts ? posts.length : ''}</span></div>
      <PostGrid posts={posts} onOpenLot={onOpen} toast={toast} />
      {rev && rev.count > 0 && (
        <>
          <div className="sec-title">Your seller rating</div>
          <div className="bigrate"><b className="num">{rev.average.toFixed(1)}</b><div><Stars value={rev.average} size={16} /><div className="mini">{rev.count} review{rev.count === 1 ? '' : 's'}</div></div></div>
        </>
      )}
      {help && <HelpSheet onClose={() => setHelp(false)} />}
    </>
  );
}
