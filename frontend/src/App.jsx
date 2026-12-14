import { useCallback, useEffect, useRef, useState } from 'react';
import { Home, Images, Plus, Mail, User } from 'lucide-react';
import { api, getToken, setToken, connectSocket, disconnectSocket } from './api.js';
import { ShopProvider, useShop } from './store.jsx';
import Auth from './screens/Auth.jsx';
import Discover from './screens/Discover.jsx';
import Room from './screens/Room.jsx';
import GoLive from './screens/GoLive.jsx';
import Feed from './screens/Feed.jsx';
import Orders from './screens/Orders.jsx';
import Profile from './screens/Profile.jsx';
import Cart from './screens/Cart.jsx';
import Saved from './screens/Saved.jsx';
import Inbox from './screens/Inbox.jsx';

// ?lot=ID in the URL (a shared product link) opens that product after login
function takeLotParam() {
  try {
    const p = new URLSearchParams(location.search);
    const id = Number(p.get('lot'));
    if (id > 0) { history.replaceState(null, '', location.pathname); return id; }
  } catch { /* ignore */ }
  return null;
}

function Shell({ user, onLogout, toast, msg }) {
  const { unread } = useShop();
  const [tab, setTab] = useState('discover');
  const [page, setPage] = useState(null); // null | cart | saved | orders | sales
  const [roomId, setRoomId] = useState(() => takeLotParam());
  const [autoStream, setAutoStream] = useState(false);

  const openRoom = (id) => setRoomId(id);
  const closeRoom = () => { setRoomId(null); setAutoStream(false); };
  const nav = (p) => { setPage(p); window.scrollTo(0, 0); };
  const NavBtn = ({ id, icon: Icon, label, badge }) => (
    <button className={tab === id ? 'on' : ''} onClick={() => { setTab(id); window.scrollTo(0, 0); }} aria-current={tab === id ? 'page' : undefined}>
      <Icon size={24} strokeWidth={tab === id ? 2.4 : 1.9} />{label}
      {badge > 0 && <span className="count-badge">{badge > 99 ? '99+' : badge}</span>}
    </button>
  );

  return (
    <>
      {page === 'cart' && <Cart onBack={() => setPage(null)} onOpen={openRoom} onOrders={() => nav('orders')} toast={toast} />}
      {page === 'saved' && <Saved onBack={() => setPage(null)} onOpen={openRoom} toast={toast} />}
      {(page === 'orders' || page === 'sales') && <Orders key={page} user={user} startSales={page === 'sales'} onBack={() => setPage(null)} onOpen={openRoom} toast={toast} />}

      {!page && (
        <>
          <div className="app">
            {tab === 'discover' && <Discover user={user} onOpen={openRoom} onNav={nav} onGoLive={() => setTab('golive')} />}
            {tab === 'golive' && <GoLive user={user} toast={toast} onCreated={(id, cam) => { setAutoStream(!!cam); setTab('discover'); setRoomId(id); }} />}
            {tab === 'feed' && <Feed user={user} toast={toast} onOpenRoom={openRoom} />}
            {tab === 'inbox' && <Inbox onOpenLot={openRoom} onOrders={(sales) => nav(sales && user.role === 'seller' ? 'sales' : 'orders')} />}
            {tab === 'profile' && <Profile user={user} onLogout={onLogout} onNav={nav} />}
          </div>
          <nav className="nav">
            <NavBtn id="discover" icon={Home} label="Shop" />
            <NavBtn id="feed" icon={Images} label="Feed" />
            <button className={'go' + (tab === 'golive' ? ' on' : '')} onClick={() => setTab('golive')} aria-label="Go live"><span className="disc"><Plus size={22} strokeWidth={2.6} /></span></button>
            <NavBtn id="inbox" icon={Mail} label="Inbox" badge={unread} />
            <NavBtn id="profile" icon={User} label="Profile" />
          </nav>
        </>
      )}

      {roomId && <Room key={roomId} id={roomId} user={user} toast={toast} autoStart={autoStream} onBack={closeRoom} onPay={() => { closeRoom(); nav('orders'); }} />}
      {msg && <div className="toast" role="status" style={page ? { bottom: 'calc(var(--safe-bottom) + 90px)' } : undefined}>{msg}</div>}
    </>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [msg, setMsg] = useState('');
  const timer = useRef(null);

  const toast = useCallback((m) => {
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 2400);
  }, []);

  useEffect(() => {
    if (!getToken()) { setBooting(false); return; }
    api.get('/api/me')
      .then((u) => { connectSocket(); setUser(u); })
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  function login(token, u) { setToken(token); connectSocket(); setUser(u); }
  function logout() { setToken(null); disconnectSocket(); setUser(null); }

  if (booting) return <div className="app"><div className="empty" style={{ paddingTop: '30vh' }}>Loading...</div></div>;
  if (!user) return <Auth onLogin={login} />;
  return (
    <ShopProvider key={user.id} toast={toast}>
      <Shell user={user} onLogout={logout} toast={toast} msg={msg} />
    </ShopProvider>
  );
}
