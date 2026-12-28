// Desktop admin console at /admin. Separate from the phone app: sidebar layout, tables, filters.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, LayoutDashboard, Users as UsersIcon, Flag, MessageSquareWarning, Package, ShoppingCart, TriangleAlert, CreditCard, Truck, CircleDollarSign, FolderOpen, Video, Settings as Cog, LogOut, Clock, Boxes, Gavel, MapPin, Home, BookOpen, CircleHelp, Info, Shield, FileCheck, MessageCircle, CircleUserRound , ShieldAlert} from 'lucide-react';
import './console.css';
import { api, getToken, setToken } from '../api.js';
import { Logo } from '../ui.jsx';
import Auth from '../screens/Auth.jsx';
import { Ctx } from './kit.jsx';
import { Dashboard, Users, Inventory } from './People.jsx';
import { Orders, Shipments, Transactions, Revenue } from './Commerce.jsx';
import { Shows, Categories, Disputes, Reports, Flags, Settings } from './Platform.jsx';
import { AskMe } from './AskMe.jsx';
import { Risk } from './Risk.jsx';
import { LandingEditor, TextPageEditor, HelpArticles, BusinessAddress, ShippingProfiles, Approvals, FlaggedAuctions, Profile } from './Content.jsx';

const About = () => <TextPageEditor pk="about" />, Faq = () => <TextPageEditor pk="faq" />, Privacy = () => <TextPageEditor pk="privacy" />, Terms = () => <TextPageEditor pk="terms" />, Contact = () => <TextPageEditor pk="contact" />;

const NAV = [
  ['OVERVIEW', [['dashboard', 'Dashboard', LayoutDashboard], ['ask', 'Ask Me!', Sparkles]]],
  ['USER MANAGEMENT', [['users', 'Users', UsersIcon], ['approvals', 'Pending Approvals', Clock, 'approvals'], ['reports', 'Reported Cases', Flag, 'reports'], ['flags', 'Chat Flags', MessageSquareWarning, 'flags']]],
  ['COMMERCE', [['inventory', 'Inventory', Package], ['orders', 'Orders', ShoppingCart], ['disputes', 'Disputes', TriangleAlert, 'disputes'], ['risk', 'Risk Review', ShieldAlert, 'risk'], ['transactions', 'Transactions', CreditCard], ['shipments', 'Shipments', Truck, 'needsShipping']]],
  ['PLATFORM', [['revenue', 'Revenue', CircleDollarSign], ['categories', 'Categories', FolderOpen], ['shows', 'Shows', Video], ['shipping-profiles', 'Shipping Profiles', Boxes], ['flagged-auctions', 'Flagged Auctions', Gavel], ['business', 'Business Address', MapPin]]],
  ['PAGES', [['landing', 'Landing Page', Home], ['help', 'General', BookOpen], ['faq', 'FAQ', CircleHelp], ['about', 'About Us', Info], ['privacy', 'Privacy Policy', Shield], ['terms', 'Terms of Service', FileCheck], ['contact', 'Contact Us', MessageCircle, 'messages']]],
  ['ACCOUNT', [['profile', 'Profile', CircleUserRound], ['settings', 'Settings', Cog]]],
];
const PAGES = { risk: Risk, dashboard: Dashboard, ask: AskMe, users: Users, inventory: Inventory, orders: Orders, shipments: Shipments, transactions: Transactions, revenue: Revenue, shows: Shows, categories: Categories, disputes: Disputes, reports: Reports, flags: Flags, settings: Settings, approvals: Approvals, 'shipping-profiles': ShippingProfiles, 'flagged-auctions': FlaggedAuctions, business: BusinessAddress, landing: LandingEditor, help: HelpArticles, faq: Faq, about: About, privacy: Privacy, terms: Terms, contact: Contact, profile: Profile };
const pageFromPath = () => { const p = location.pathname.replace(/^\/admin\/?/, '').split('/')[0]; return PAGES[p] ? p : 'dashboard'; };

function Gate({ user, onLogout }) {
  return (
    <div className="cx-login">
      <Logo size={44} />
      <h2>Not an admin account</h2>
      <p>@{user.username} can’t open the admin console. Sign in with an admin email.</p>
      <button className="cx-btn pri" onClick={onLogout}>Sign in as someone else</button>
    </div>
  );
}

export default function ConsoleApp() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [page, setPage] = useState(pageFromPath);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState({});
  const timer = useRef(null);
  const toast = useCallback((m) => { setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(''), 2600); }, []);
  const go = useCallback((p) => { history.pushState(null, '', '/admin/' + p); setPage(p); }, []);

  useEffect(() => { document.title = 'ShopOn Admin'; const h = () => setPage(pageFromPath()); window.addEventListener('popstate', h); return () => window.removeEventListener('popstate', h); }, []);
  useEffect(() => {
    if (!getToken()) { setBooting(false); return; }
    api.get('/api/me').then(setUser).catch(() => setToken(null)).finally(() => setBooting(false));
  }, []);
  // numbers next to Reported Cases, Disputes, Chat Flags and Shipments
  useEffect(() => {
    if (!user?.admin) return;
    const f = () => api.get('/api/admin/dashboard').then((d) => setOpen(d.open)).catch(() => {});
    f(); const t = setInterval(f, 30000); return () => clearInterval(t);
  }, [user, page]);
  const logout = () => { setToken(null); setUser(null); };

  if (booting) return <div className="cx" style={{ placeItems: 'center', display: 'grid' }}>Loading...</div>;
  if (!user) return <div className="cx" style={{ overflowY: 'auto' }}><div style={{ margin: 'auto', width: 'min(440px,100%)', padding: 20 }}><Auth onLogin={(token, u) => { setToken(token); setUser(u); }} /></div></div>;
  if (!user.admin) return <div className="cx" style={{ display: 'flex' }}><Gate user={user} onLogout={logout} /></div>;

  const Page = PAGES[page];
  return (
    <Ctx.Provider value={{ toast, go, user }}>
      <div className="cx">
        <div className="cx-top">
          <div className="cx-brand"><Logo size={36} /><div><b>ShopOn</b><span>Admin Panel</span></div></div>
          <div className="sp" />
          <div className="cx-me">{user.email}<br /><span className="tag">Admin</span></div>
          <div className="cx-av">{user.username[0].toUpperCase()}</div>
          <button className="cx-x" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={18} /></button>
        </div>
        <div className="cx-body">
          <nav className="cx-side">
            {NAV.map(([g, items]) => (
              <div key={g}><div className="cx-grp">{g}</div>
                {items.map(([k, l, Icon, badge]) => <button key={k} className={'cx-nav' + (page === k ? ' on' : '')} onClick={() => go(k)}><Icon size={19} />{l}{badge && open[badge] > 0 && <span className="n">{open[badge]}</span>}</button>)}
              </div>
            ))}
          </nav>
          <main className="cx-main"><Page key={page} user={user} /></main>
        </div>
        {msg && <div className="cx-toast" role="status">{msg}</div>}
      </div>
    </Ctx.Provider>
  );
}
