import { useCallback, useEffect, useState } from 'react';
import { Search, Bell, Gavel, Package, Trophy, Truck, UserPlus, MessageCircle, Star, CreditCard, PackageX, ShoppingBag, Inbox as Tray, ChevronLeft, Sparkles } from 'lucide-react';
import { api, getSocket } from '../api.js';
import { ago, Avatar, Sheet } from '../ui.jsx';
import { useShop } from '../store.jsx';

const KIND = {
  won: [Trophy, 'red'], sold: [Package, 'green'], paid: [CreditCard, 'green'], shipped: [Truck, ''], delivered: [Package, 'green'],
  review: [Star, ''], outbid: [Gavel, 'red'], comment: [MessageCircle, ''], follow: [UserPlus, ''], soldout: [PackageX, 'red'], alert: [Sparkles, 'red'],
};
const ACCOUNT = new Set(['follow', 'comment']);

function EmptyArt() {
  return (
    <svg width="120" height="96" viewBox="0 0 120 96" fill="none" stroke="#c4c5ca" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="22" y="30" width="76" height="54" rx="10" />
      <path d="M44 30v-6a16 16 0 0 1 32 0v6" />
      <path d="M44 52c0 9 7 14 16 14s16-5 16-14" />
      <path d="M12 20l6 4M108 20l-6 4M60 6v-2" />
    </svg>
  );
}

export default function Inbox({ onOpenLot, onOrders, onChat, start = null }) {
  const { setUnread, unread: nUnread, dmUnread } = useShop();
  const [view, setView] = useState(start === 'messages' ? 'messages' : null); // null | shopping | account | messages
  const [items, setItems] = useState(null);
  const [convs, setConvs] = useState(null);
  const [err, setErr] = useState('');
  const [newMsg, setNewMsg] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!newMsg) return;
    if (!q.trim()) { setFound(null); return; }
    const t = setTimeout(() => api.get(`/api/users/search?q=${encodeURIComponent(q.trim())}`).then((r) => setFound(r.users)).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q, newMsg]);

  const load = useCallback(() => api.get('/api/notifications').then((r) => { setItems(r.items); setUnread(r.unread); setErr(''); }).catch((e) => setErr(e.message)), [setUnread]);
  const loadDm = useCallback(() => api.get('/api/dm').then((r) => setConvs(r.conversations)).catch((e) => setErr(e.message)), []);
  useEffect(() => {
    load(); loadDm();
    const s = getSocket();
    s?.on('notif', load);
    s?.on('dm', loadDm);
    return () => { s?.off('notif', load); s?.off('dm', loadDm); };
  }, [load, loadDm]);

  async function open(n) {
    if (!n.read) { setItems((l) => l.map((x) => (x.id === n.id ? { ...x, read: true } : x))); setUnread((u) => Math.max(0, u - 1)); api.post('/api/notifications/read').catch(() => {}); }
    if (n.orderId) onOrders(n.type === 'sold' || n.type === 'paid' || n.type === 'review'); else if (n.auctionId) onOpenLot(n.auctionId);
  }

  const shop = (items || []).filter((n) => !ACCOUNT.has(n.type));
  const acct = (items || []).filter((n) => ACCOUNT.has(n.type));
  const unreadOf = (l) => l.filter((n) => !n.read).length;

  const List = ({ list, title, text }) => (
    list.length === 0 ? (
      <div className="inbox-empty"><EmptyArt /><b>{title}</b><p>{text}</p></div>
    ) : list.map((n) => {
      const [Icon, tone] = KIND[n.type] || [Bell, ''];
      return (
        <button key={n.id} className="notif" onClick={() => open(n)}>
          <span className={'n-ic ' + tone}><Icon size={20} /></span>
          <span className="n-body"><span style={{ fontWeight: n.read ? 400 : 700 }}>{n.text}</span><div className="when">{ago(n.at)}</div></span>
          {!n.read && <span className="n-dot" aria-label="Unread" />}
        </button>
      );
    })
  );

  if (view) {
    const titles = { shopping: 'Shopping', account: 'Account', messages: 'Messages' };
    return (
      <>
        {!(start === 'messages' && view === 'messages') && (
          <>
          <div className="inbox-title" style={{ position: 'relative' }}>
            <button className="tb-btn" style={{ position: 'absolute', left: 4 }} onClick={() => setView(null)} aria-label="Back"><ChevronLeft size={24} /></button>
            {titles[view]}
          </div>
          <div className="inbox-band" style={{ height: 1 }} />
          </>
        )}
        {err && <div className="error" style={{ margin: 12 }}>{err}</div>}
        <div className="inbox-body">
          {view === 'shopping' && (items ? <List list={shop} title="No notifications yet" text="Notifications from shops will be shown here" /> : <div className="sk" style={{ height: 64, margin: 12 }} />)}
          {view === 'account' && (items ? <List list={acct} title="No notifications yet" text="Followers and comments will be shown here" /> : <div className="sk" style={{ height: 64, margin: 12 }} />)}
          {view === 'messages' && <button className="btn btn-accent btn-block" style={{ margin: '12px 0 4px', width: 'calc(100% - 24px)', marginLeft: 12 }} onClick={() => { setQ(''); setFound(null); setNewMsg(true); }}><MessageCircle size={18} /> New message</button>}
          {view === 'messages' && (
            !convs ? <div className="sk" style={{ height: 64, margin: 12 }} /> :
            convs.length === 0 ? <div className="inbox-empty"><EmptyArt /><b>No messages yet</b><p>Tap New message to find someone by username, or open a seller's page and tap Message</p></div> :
            convs.map((c) => (
              <button key={c.peerId} className="notif" onClick={() => onChat(c.peerId, c.peer)}>
                <Avatar name={c.peer} className="" />
                <span className="n-body"><b>@{c.peer}</b><div style={{ color: 'var(--muted)', fontWeight: c.unread ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.mine ? 'You: ' : ''}{c.text}</div><div className="when">{ago(c.at)}</div></span>
                {c.unread > 0 && <span style={{ alignSelf: 'center', background: 'var(--red)', color: '#fff', borderRadius: 10, padding: '2px 8px', fontSize: 12, fontWeight: 700 }}>{c.unread}</span>}
              </button>
            ))
          )}
        </div>
        {newMsg && (
          <Sheet title="New message" onClose={() => setNewMsg(false)}>
            <div className="ad-search" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 10px' }}>
              <Search size={16} /><input autoFocus className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a username" autoCapitalize="none" autoCorrect="off" style={{ flex: 1 }} />
            </div>
            {found && found.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>No account found with that name.</p>}
            {(found || []).map((u) => (
              <button key={u.id} className="notif" onClick={() => { setNewMsg(false); onChat(u.id, u.username); }}>
                <Avatar name={u.username} className="" />
                <span className="n-body"><b>@{u.username}</b></span>
              </button>
            ))}
          </Sheet>
        )}
      </>
    );
  }

  return (
    <>
      <div className="circles">
        <button className="circle" onClick={() => setView('shopping')}>
          <span className="disc orange"><ShoppingBag size={26} /></span>Shopping
          {unreadOf(shop) > 0 && <span className="badge">{unreadOf(shop)}</span>}
        </button>
        <button className="circle" onClick={() => setView('account')}>
          <span className="disc blue"><Tray size={26} /></span>Account
          {unreadOf(acct) > 0 && <span className="badge">{unreadOf(acct)}</span>}
        </button>
        <button className="circle" onClick={() => setView('messages')}>
          <span className="disc pink"><MessageCircle size={26} /></span>Messages
          {dmUnread > 0 && <span className="badge">{dmUnread}</span>}
        </button>
      </div>
      <div className="inbox-band" />
      {err && <div className="error" style={{ margin: 12 }}>{err}</div>}
      <div className="inbox-body">
        {!items && !err && <div className="sk" style={{ height: 64, margin: 12 }} />}
        {items && <List list={items} title="No notifications yet" text="Notifications from shops will be shown here" />}
      </div>
    </>
  );
}
