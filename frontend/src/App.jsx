import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Home, Search, PlusCircle, MessageSquareHeart, CircleUserRound } from 'lucide-react';
import { api, getToken, setToken, connectSocket, disconnectSocket } from './api.js';
import { ShopProvider, useShop } from './store.jsx';
import Auth from './screens/Auth.jsx';
import Discover from './screens/Discover.jsx';
import Room from './screens/Room.jsx';
import GoLive from './screens/GoLive.jsx';
import { Composer } from './screens/Feed.jsx';
import Categories from './screens/Categories.jsx';
import Account from './screens/Account.jsx';
import { SellSheet, Onboarding } from './SellFlow.jsx';
import ListingWizard from './screens/sell/ListingWizard.jsx';
import ShowWizard from './screens/sell/ShowWizard.jsx';
import Splash from './Splash.jsx';
import LiveBar from './LiveBar.jsx';
import Activity from './screens/Activity.jsx';
import { stopHostStream } from './Stream.jsx';
import SellerHub from './screens/sell/SellerHub.jsx';
import Address from './screens/Address.jsx';
import Settings from './screens/Settings.jsx';
import { PageHead, loadCategories } from './ui.jsx';
import Orders from './screens/Orders.jsx';
import Cart from './screens/Cart.jsx';
import Saved from './screens/Saved.jsx';
import Inbox from './screens/Inbox.jsx';
import Chat from './screens/Chat.jsx';
import SellerPage from './screens/SellerPage.jsx';
import Dashboard from './screens/Dashboard.jsx';
import Admin from './screens/Admin.jsx';
import InfoPage from './screens/InfoPage.jsx';
import { ApplySheet } from './Moderation.jsx';
import Landing from './Landing.jsx';
const ConsoleApp = lazy(() => import('./console/Console.jsx')); // desktop admin: loaded only on /admin

// ?lot=ID in the URL (a shared product link) opens that product after login
function takeLotParam() {
  try {
    const p = new URLSearchParams(location.search);
    const id = Number(p.get('lot'));
    if (id > 0) { history.replaceState(null, '', location.pathname); return id; }
  } catch { /* ignore */ }
  return null;
}

function Shell({ user, setUser, onLogout, toast, msg }) {
  const { unread, dmUnread } = useShop();
  const [tab, setTab] = useState('discover');
  const [stack, setStack] = useState([]); // overlay pages, last = on top: {name, ...props}
  const page = stack[stack.length - 1] || null;
  const [roomId, setRoomId] = useState(() => takeLotParam());
  const [autoStream, setAutoStream] = useState(false);
  const [feedView, setFeedView] = useState('shows'); // 'videos' right after posting, so the new post is the first thing you see
  const [autoAi, setAutoAi] = useState(false); // just listed with "Present with an AI host": open its setup in the room
  const [sellOpen, setSellOpen] = useState(false);
  const [applyOpen, setApplyOpen] = useState(false);
  const [onboard, setOnboard] = useState(null); // null | the sell action to continue with after onboarding
  const [cat0, setCat0] = useState('All');
  const [q0, setQ0] = useState('');
  const [, bump] = useState(0);
  useEffect(() => { loadCategories().then((ok) => ok && bump((n) => n + 1)); }, []);

  const openRoom = (id) => setRoomId(id);
  // run a scheduled show: start it, open its first lot with the camera ready
  const startShow = async (sh) => {
    try {
      const r = await api.post(`/api/shows/${sh.id}/start`);
      toast('You\'re live. Your show has started.');
      const target = r.first || r.console.activeAuctionId || r.console.lots.find((l) => l.auctionId)?.auctionId;
      if (target) { setAutoStream(true); setRoomId(target); } else nav('hub', { tab: 'shows' });
    } catch (e) { toast(e.message); }
  };
  const openShow = async (sh) => {
    try {
      const r = await api.get(`/api/shows/${sh.id}/console`);
      const target = r.activeAuctionId || [...r.lots].reverse().find((l) => l.auctionId)?.auctionId;
      if (target) setRoomId(target); else toast('Start a lot from the Seller Hub first');
    } catch (e) { toast(e.message); }
  };
  const closeRoom = () => { setRoomId(null); setAutoStream(false); setAutoAi(false); };
  const nav = (name, props = {}) => { setStack((s) => [...s, { name, ...props }]); window.scrollTo(0, 0); };
  const back = () => setStack((s) => s.slice(0, -1));
  const swap = (name, props = {}) => setStack((s) => [...s.slice(0, -1), { name, ...props }]);
  // from the room: close it first, then open the page
  const fromRoom = (name, props) => { closeRoom(); nav(name, props); };
  const openChat = (id, peerName) => nav('chat', { id, peerName });
  const openSeller = (id) => nav('seller', { id });
  const pickSell = (k) => {
    setSellOpen(false);
    if (user.sellerStatus && user.sellerStatus !== 'approved') { setApplyOpen(true); return; }
    if (user.role !== 'seller') { setOnboard(k); return; }
    openSell(k);
  };
  const openSell = (k) => {
    if (k === 'live') nav('sell', { live: true });
    else if (k === 'list') nav('listing');
    else if (k === 'show') nav('showwiz');
    else if (k === 'post') nav('post');
    else nav('hub');
  };
  const NavBtn = ({ id, icon: Icon, label, dot }) => (
    <button className={tab === id ? 'on' : ''} onClick={() => { setTab(id); if (id === 'discover') setCat0('All'); window.scrollTo(0, 0); }} aria-current={tab === id ? 'page' : undefined}>
      <Icon size={25} strokeWidth={tab === id ? 2.2 : 1.8} fill={tab === id ? 'currentColor' : 'none'} />{label}
      {dot && <span className="reddot" aria-label="New" />}
    </button>
  );

  return (
    <>
      {page?.name === 'inbox' && (
        <div className="app flush">
          <PageHead title={page.start === 'messages' ? 'Messages' : 'Notifications'} onBack={back} />
          <Inbox start={page.start} onOpenLot={(id) => { back(); openRoom(id); }} onOrders={(sales) => swap(sales && user.role === 'seller' ? 'sales' : 'orders')} onChat={openChat} />
        </div>
      )}
      {page?.name === 'cart' && <Cart onBack={back} onOpen={openRoom} onOrders={() => swap('orders')} onAddress={() => nav('address')} toast={toast} />}
      {page?.name === 'saved' && <Saved onBack={back} onOpen={openRoom} toast={toast} />}
      {(page?.name === 'orders' || page?.name === 'sales') && <Orders key={page.name + (page.startTab || '')} user={user} startSales={page.name === 'sales'} startTab={page.startTab} onBack={back} onOpen={openRoom} onAddress={() => nav('address')} toast={toast} />}
      {page?.name === 'listing' && <ListingWizard key={page.id || 'new'} id={page.id} toast={toast} onClose={back} onDone={() => back()} />}
      {page?.name === 'showwiz' && <ShowWizard key={page.id || 'new'} id={page.id} toast={toast} onDone={back} />}
      {page?.name === 'hub' && <SellerHub onBack={back} nav={nav} onOpen={openRoom} onStartShow={startShow} onOpenShow={openShow} toast={toast} startTab={page.tab} />}
      {page?.name === 'dashboard' && <Dashboard onBack={back} onOpen={openRoom} onSales={() => nav('sales')} toast={toast} />}
      {page?.name === 'seller' && <SellerPage key={page.id} me={user.id} sellerId={page.id} onBack={back} onOpen={openRoom} onChat={openChat} toast={toast} />}
      {page?.name === 'admin' && user.admin && <Admin onBack={back} toast={toast} />}
      {page?.name === 'address' && <Address onBack={back} toast={toast} />}
      {page?.name === 'info' && <InfoPage pk={page.key} user={user} onBack={back} toast={toast} />}
      {page?.name === 'settings' && <Settings onBack={back} onNav={nav} onLogout={onLogout} toast={toast} />}
      {page?.name === 'sell' && (
        <div className="app flush">
          <PageHead title={page.live ? 'Go LIVE' : 'Sell a product'} onBack={back} />
          <GoLive user={user} toast={toast} onCreated={(id, cam, ai) => { setAutoStream(!!cam); setAutoAi(!!ai); back(); setRoomId(id); }} />
        </div>
      )}
      {page?.name === 'post' && (
        <div className="app flush"><PageHead title="Create a post" onBack={back} />
          <Composer user={user} toast={toast} onClose={back} onPosted={() => { back(); setFeedView('videos'); setTab('discover'); toast('Posted'); }} />
        </div>
      )}
      {page?.name === 'chat' && <Chat key={page.id} me={user.id} peerId={page.id} peerName={page.peerName} onBack={back} toast={toast} />}

      {!page && (
        <>
          <div className="app">
            {tab === 'discover' && <Discover key={cat0 + '|' + q0 + '|' + feedView} view0={feedView} toast={toast} cat0={cat0} q0={q0} onOpen={openRoom} onNav={(t, p) => (t === 'cart' || t === 'inbox' ? nav(t, p) : setTab(t))} />}
            {tab === 'categories' && <Categories onCart={() => nav('cart')} onSearch={(t) => { setQ0(t); setCat0('All'); setTab('discover'); window.scrollTo(0, 0); }} onPick={(c) => { setQ0(''); setCat0(c); setTab('discover'); window.scrollTo(0, 0); }} />}
            {tab === 'activity' && <Activity onOpen={openRoom} onOrders={() => nav('orders')} onBrowse={() => { setCat0('All'); setQ0(''); setTab('discover'); }} onCart={() => nav('cart')} />}
            {tab === 'profile' && <Account user={user} onNav={nav} onLogout={onLogout} onOnboard={() => setOnboard('hub')} toast={toast} />}
          </div>
          <nav className="nav">
            <NavBtn id="discover" icon={Home} label="Home" />
            <NavBtn id="categories" icon={Search} label="Categories" />
            <button onClick={() => setSellOpen(true)}><PlusCircle size={25} strokeWidth={1.8} />Sell</button>
            <NavBtn id="activity" icon={MessageSquareHeart} label="Activity" dot={unread + dmUnread > 0} />
            <NavBtn id="profile" icon={CircleUserRound} label="Account" />
          </nav>
        </>
      )}

      {applyOpen && <ApplySheet user={user} onClose={() => setApplyOpen(false)} onDone={(u) => { setUser(u); toast('Application sent'); }} />}
      {sellOpen && <SellSheet onClose={() => setSellOpen(false)} onPick={pickSell} />}
      {onboard && <Onboarding toast={toast} onClose={() => setOnboard(null)} onDone={(u) => { setUser(u); const k = onboard; setOnboard(null); toast('You can sell now'); openSell(k); }} />}
      {roomId && <Room key={roomId} id={roomId} user={user} toast={toast} autoStart={autoStream} autoAi={autoAi} onBack={closeRoom} onSwitch={(nid) => setRoomId(nid)} onPay={() => fromRoom('orders')} onCart={() => fromRoom('cart')} onSeller={(id) => fromRoom('seller', { id })} onChat={(id, n) => fromRoom('chat', { id, peerName: n })} />}
      <LiveBar roomOpen={!!roomId} onReturn={openRoom} />
      {msg && <div className="toast" role="status" style={page ? { bottom: 'calc(var(--safe-bottom) + 90px)' } : undefined}>{msg}</div>}
    </>
  );
}

// the landing page is for the website only: not inside the Android app, and not on deep links like ?lot=12
function isWebHome() {
  try { return !window.Capacitor?.isNativePlatform?.() && location.pathname === '/' && !location.search; } catch { return false; }
}

export default function App() {
  if (location.pathname.startsWith('/admin')) return <Suspense fallback={null}><ConsoleApp /></Suspense>; // desktop admin console (its own layout and sign-in)
  return <PhoneApp />;
}

function PhoneApp() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [splash, setSplash] = useState(true);
  const [auth, setAuth] = useState(null); // null = show the landing page (website only); 'login' | 'signup' = show sign in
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
  function logout() { stopHostStream(); setToken(null); disconnectSocket(); setUser(null); setAuth(null); }

  const splashEl = splash ? <Splash onDone={() => setSplash(false)} /> : null;
  if (booting) return <>{splashEl}<div className="app"><div className="empty" style={{ paddingTop: '30vh' }}>Loading...</div></div></>;
  if (!user) {
    if (auth === null && isWebHome()) return <>{splashEl}<Landing onAuth={(m) => setAuth(m)} /></>;
    return <>{splashEl}{auth && isWebHome() && <button className="ln-back" onClick={() => setAuth(null)}>&larr; Back to home</button>}<Auth key={auth || 'welcome'} start={auth || undefined} onLogin={login} /></>;
  }
  return (
    <ShopProvider key={user.id} toast={toast}>
      {splashEl}
      <Shell user={user} setUser={setUser} onLogout={logout} toast={toast} msg={msg} />
    </ShopProvider>
  );
}
