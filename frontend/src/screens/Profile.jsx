import { useEffect, useState } from 'react';
import { ChevronRight, Heart, KeyRound, LogOut, Package, ShoppingCart, Store, Star } from 'lucide-react';
import { api } from '../api.js';
import { Avatar, Stars } from '../ui.jsx';
import { useShop } from '../store.jsx';

export default function Profile({ user, onLogout, onNav }) {
  const { wish, cart } = useShop();
  const [orders, setOrders] = useState(null);
  const [stats, setStats] = useState(null);
  const [rev, setRev] = useState(null);
  useEffect(() => {
    api.get('/api/orders').then((r) => setOrders(r.orders)).catch(() => {});
    api.get(`/api/users/${user.id}`).then((r) => setStats(r.stats)).catch(() => {});
    if (user.role === 'seller') api.get(`/api/users/${user.id}/reviews`).then(setRev).catch(() => {});
  }, [user.id, user.role]);

  const [pw, setPw] = useState(null);
  const [pwMsg, setPwMsg] = useState('');
  async function changePassword(e) {
    e.preventDefault();
    setPwMsg('');
    try {
      await api.post('/api/me/password', { current: pw.current, next: pw.next });
      setPw(null);
      setPwMsg('Password changed.');
    } catch (err) { setPwMsg(err.message); }
  }
  const toPay = (orders || []).filter((o) => o.status === 'pending_payment').length;
  const Item = ({ icon: Icon, label, count, onClick, danger }) => (
    <button className={'menu-item' + (danger ? ' danger' : '')} onClick={onClick}>
      <Icon size={22} className="mi" />{label}
      {count > 0 && <span className="count-chip">{count}</span>}
      {!danger && <ChevronRight size={18} className="chev" />}
    </button>
  );

  return (
    <>
      <div className="phead" style={{ paddingTop: 20 }}>
        <Avatar name={user.username} red />
        <h2>@{user.username}</h2>
        <div className="mini" style={{ marginTop: 2 }}>{user.email}</div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <span className="status">{user.role === 'seller' ? 'Seller' : 'Buyer'}</span>
          <span className="status">Paddle {user.paddle}</span>
          {rev?.count > 0 && <span className="status"><Star size={12} fill="var(--star)" strokeWidth={0} /> {rev.average.toFixed(1)} ({rev.count})</span>}
        </div>
      </div>
      <div className="pstats">
        <div><b className="num">{stats?.following ?? '-'}</b><span className="mini">Following</span></div>
        <div><b className="num">{stats?.followers ?? '-'}</b><span className="mini">Followers</span></div>
        <div><b className="num">{stats?.posts ?? '-'}</b><span className="mini">Posts</span></div>
      </div>

      <div className="menu">
        <Item icon={Package} label="Orders" count={toPay} onClick={() => onNav('orders')} />
        {user.role === 'seller' && <Item icon={Store} label="Sales to ship" onClick={() => onNav('sales')} />}
        <Item icon={ShoppingCart} label="Cart" count={cart.size} onClick={() => onNav('cart')} />
        <Item icon={Heart} label="Favourites" count={wish.size} onClick={() => onNav('saved')} />
        <Item icon={KeyRound} label="Change password" onClick={() => { setPwMsg(''); setPw(pw ? null : { current: '', next: '' }); }} />
        {pw && (
          <form className="menu-form" onSubmit={changePassword}>
            <input className="input" type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            <input className="input" type="password" placeholder="New password (8+ characters)" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <button className="btn btn-accent" disabled={!pw.current || pw.next.length < 8}>Save password</button>
          </form>
        )}
        {pwMsg && <div className={pwMsg === 'Password changed.' ? 'ok' : 'error'} style={{ margin: '10px 16px' }}>{pwMsg}</div>}
        <Item icon={LogOut} label="Log out" danger onClick={onLogout} />
      </div>
      {rev && rev.count > 0 && (
        <>
          <div className="sec-title">Your seller rating</div>
          <div className="bigrate"><b className="num">{rev.average.toFixed(1)}</b><div><Stars value={rev.average} size={16} /><div className="mini">{rev.count} review{rev.count === 1 ? '' : 's'}</div></div></div>
        </>
      )}
    </>
  );
}
