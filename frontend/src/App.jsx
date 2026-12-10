import { useCallback, useEffect, useRef, useState } from 'react';
import { Home, Images, Plus, ShoppingBag, User, Zap } from 'lucide-react';
import { api, getToken, setToken, connectSocket, disconnectSocket } from './api.js';
import Auth from './screens/Auth.jsx';
import Discover from './screens/Discover.jsx';
import Room from './screens/Room.jsx';
import GoLive from './screens/GoLive.jsx';
import Feed from './screens/Feed.jsx';
import Orders from './screens/Orders.jsx';
import Profile from './screens/Profile.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState('discover');
  const [roomId, setRoomId] = useState(null);
  const [autoStream, setAutoStream] = useState(false);
  const [msg, setMsg] = useState('');
  const timer = useRef(null);

  const toast = useCallback((m) => {
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 2600);
  }, []);

  useEffect(() => {
    if (!getToken()) { setBooting(false); return; }
    api.get('/api/me')
      .then((u) => { connectSocket(); setUser(u); })
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  function login(token, u) {
    setToken(token);
    connectSocket();
    setUser(u);
    setTab('discover');
  }
  function logout() {
    setToken(null);
    disconnectSocket();
    setUser(null);
    setRoomId(null);
  }

  if (booting) return <div className="app"><div className="empty">Loading...</div></div>;
  if (!user) return <Auth onLogin={login} />;

  const NavBtn = ({ id, icon: Icon, label }) => (
    <button className={tab === id ? 'on' : ''} onClick={() => setTab(id)}><Icon size={22} />{label}</button>
  );

  return (
    <>
      <div className="app">
        <div className="topbar">
          <div className="brand"><span className="logo"><Zap size={20} /></span><span>BidTok<em>.live</em></span></div>
          <span className="pill">{user.paddle} · @{user.username}</span>
        </div>
        {tab === 'discover' && <Discover user={user} onOpen={setRoomId} onGoLive={() => setTab('golive')} />}
        {tab === 'golive' && <GoLive user={user} toast={toast} onCreated={(id, cam) => { setAutoStream(!!cam); setTab('discover'); setRoomId(id); }} />}
        {tab === 'feed' && <Feed user={user} toast={toast} onOpenRoom={setRoomId} />}
        {tab === 'orders' && <Orders toast={toast} />}
        {tab === 'profile' && <Profile user={user} onLogout={logout} />}
      </div>

      <nav className="nav">
        <NavBtn id="discover" icon={Home} label="Shop" />
        <NavBtn id="feed" icon={Images} label="Feed" />
        <button className={'go' + (tab === 'golive' ? ' on' : '')} onClick={() => setTab('golive')}>
          <span className="disc"><Plus size={22} /></span>
        </button>
        <NavBtn id="orders" icon={ShoppingBag} label="Orders" />
        <NavBtn id="profile" icon={User} label="Profile" />
      </nav>

      {roomId && <Room key={roomId} id={roomId} user={user} toast={toast} autoStart={autoStream} onBack={() => { setRoomId(null); setAutoStream(false); }} onPay={() => { setRoomId(null); setTab('orders'); }} />}
      {msg && <div className="toast">{msg}</div>}
    </>
  );
}
