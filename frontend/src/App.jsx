import { useCallback, useEffect, useRef, useState } from 'react';
import { Home, Compass, MessageSquare, User } from 'lucide-react';
import { api, getToken, setToken, connectSocket, disconnectSocket } from './api.js';
import { ShopProvider, useShop } from './store.jsx';
import Auth from './screens/Auth.jsx';
import Discover from './screens/Discover.jsx';
import Room from './screens/Room.jsx';
import GoLive from './screens/GoLive.jsx';
import Feed, { Composer } from './screens/Feed.jsx';
import Address from './screens/Address.jsx';
import Settings from './screens/Settings.jsx';
import { PageHead } from './ui.jsx';
import Orders from './screens/Orders.jsx';
import Profile from './screens/Profile.jsx';
import Cart from './screens/Cart.jsx';
import Saved from './screens/Saved.jsx';
import Inbox from './screens/Inbox.jsx';
import Chat from './screens/Chat.jsx';
import SellerPage from './screens/SellerPage.jsx';
import Dashboard from './screens/Dashboard.jsx';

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
  const { unread, dmUnread } = useShop();
  const [tab, setTab] = useState('discover');
  const [stack, setStack] = useState([]); // overlay pages, last = on top: {name, ...props}
  const page = stack[stack.length - 1] || null;
  const [roomId, setRoomId] = useState(() => takeLotParam());
  const [autoStream, setAutoStream] = useState(false);

  const openRoom = (id) => setRoomId(id);
  const closeRoom = () => { setRoomId(null); setAutoStream(false); };
  const nav = (name, props = {}) => { setStack((s) => [...s, { name, ...props }]); window.scrollTo(0, 0); };
  const back = () => setStack((s) => s.slice(0, -1));
  const swap = (name, props = {}) => setStack((s) => [...s.slice(0, -1), { name, ...props }]);
  // from the room: close it first, then open the page
  const fromRoom = (name, props) => { closeRoom(); nav(name, props); };
  const openChat = (id, peerName) => nav('chat', { id, peerName });
  const openSeller = (id) => nav('seller', { id });
  const NavBtn = ({ id, icon: Icon, label, dot }) => (
    <button className={tab === id ? 'on' : ''} onClick={() => { setTab(id); window.scrollTo(0, 0); }} aria-current={tab === id ? 'page' : undefined}>
      <Icon size={25} strokeWidth={tab === id ? (id === 'feed' ? 2.8 : 2.2) : 1.8} fill={tab === id && id !== 'feed' ? 'currentColor' : 'none'} />{label}
      {dot && <span className="reddot" aria-label="New" />}
    </button>
  );

  return (
    <>
      {page?.name === 'cart' && <Cart onBack={back} onOpen={openRoom} onOrders={() => swap('orders')} toast={toast} />}
      {page?.name === 'saved' && <Saved onBack={back} onOpen={openRoom} toast={toast} />}
      {(page?.name === 'orders' || page?.name === 'sales') && <Orders key={page.name + (page.startTab || '')} user={user} startSales={page.name === 'sales'} startTab={page.startTab} onBack={back} onOpen={openRoom} toast={toast} />}
      {page?.name === 'dashboard' && <Dashboard onBack={back} onOpen={openRoom} onSales={() => nav('sales')} toast={toast} />}
      {page?.name === 'seller' && <SellerPage key={page.id} me={user.id} sellerId={page.id} onBack={back} onOpen={openRoom} onChat={openChat} toast={toast} />}
      {page?.name === 'address' && <Address onBack={back} toast={toast} />}
      {page?.name === 'settings' && <Settings onBack={back} onNav={nav} onLogout={onLogout} toast={toast} />}
      {page?.name === 'sell' && (
        <div className="app flush">
          <PageHead title={page.live ? 'Go LIVE' : 'Sell a product'} onBack={back} />
          <GoLive user={user} toast={toast} onCreated={(id, cam) => { setAutoStream(!!cam); back(); setRoomId(id); }} />
        </div>
      )}
      {page?.name === 'post' && (
        <div className="app flush"><PageHead title="Create a post" onBack={back} />
          <Composer user={user} toast={toast} onClose={back} onPosted={() => { back(); setTab('feed'); toast('Posted'); }} />
        </div>
      )}
      {page?.name === 'chat' && <Chat key={page.id} me={user.id} peerId={page.id} peerName={page.peerName} onBack={back} toast={toast} />}

      {!page && (
        <>
          <div className={'app ' + (tab === 'feed' ? 'dark' : 'grey')}>
            {tab === 'discover' && <Discover onOpen={openRoom} />}
            {tab === 'feed' && <Feed user={user} toast={toast} onOpenRoom={openRoom} onNav={nav} onSearch={() => setTab('discover')} />}
            {tab === 'inbox' && <Inbox onOpenLot={openRoom} onOrders={(sales) => nav(sales && user.role === 'seller' ? 'sales' : 'orders')} onChat={openChat} />}
            {tab === 'profile' && <Profile user={user} onNav={nav} onOpen={openRoom} toast={toast} />}
          </div>
          <nav className={'nav' + (tab === 'feed' ? ' dark' : '')}>
            <NavBtn id="discover" icon={Home} label="Home" />
            <NavBtn id="feed" icon={Compass} label="Explore" />
            <NavBtn id="inbox" icon={MessageSquare} label="Inbox" dot={unread + dmUnread > 0} />
            <NavBtn id="profile" icon={User} label="Profile" />
          </nav>
        </>
      )}

      {roomId && <Room key={roomId} id={roomId} user={user} toast={toast} autoStart={autoStream} onBack={closeRoom} onPay={() => fromRoom('orders')} onSeller={(id) => fromRoom('seller', { id })} onChat={(id, n) => fromRoom('chat', { id, peerName: n })} />}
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
