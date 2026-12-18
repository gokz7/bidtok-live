import { useEffect, useState } from 'react';
import { ChevronRight, KeyRound, MapPin, Package, Heart, ShoppingCart, Headphones, LogOut, Info, CircleHelp, Shield, FileText, MessageCircle } from 'lucide-react';
import { api } from '../api.js';
import { PageHead, Sheet } from '../ui.jsx';

export function HelpSheet({ onClose }) {
  const [list, setList] = useState(null);
  useEffect(() => { api.get('/api/help').then((d) => setList(d.articles)).catch(() => setList([])); }, []);
  const topics = [...new Set((list || []).map((a) => a.topic))];
  return (
    <Sheet title="Help Centre" onClose={onClose}>
      <div className="help-list">
        {!list && <div className="empty">Loading...</div>}
        {list && !list.length && <div className="empty">No help articles yet.</div>}
        {topics.map((t) => <div key={t}><div className="topic">{t}</div>{list.filter((a) => a.topic === t).map((a) => <details key={a.id}><summary>{a.title}</summary><p style={{ whiteSpace: 'pre-wrap' }}>{a.body}</p></details>)}</div>)}
      </div>
    </Sheet>
  );
}

export default function Settings({ onBack, onNav, onLogout, toast }) {
  const [pw, setPw] = useState(null);
  const [err, setErr] = useState('');
  const [help, setHelp] = useState(false);

  async function change(e) {
    e.preventDefault(); setErr('');
    try { await api.post('/api/me/password', { current: pw.current, next: pw.next }); setPw(null); toast('Password changed'); }
    catch (e2) { setErr(e2.message); }
  }
  const Row = ({ icon: Icon, label, onClick }) => <button className="wrow" onClick={onClick}><Icon size={20} color="#8a8b91" />{label}<ChevronRight size={18} className="chev" /></button>;

  return (
    <div className="app grey flush">
      <PageHead title="Settings and privacy" onBack={onBack} />
      <div className="set-group">
        <div className="set-h">Account</div>
        <div className="wcard">
          <Row icon={KeyRound} label="Change password" onClick={() => { setErr(''); setPw({ current: '', next: '' }); }} />
          <Row icon={MapPin} label="Address" onClick={() => onNav('address')} />
        </div>
        <div className="set-h">Shopping</div>
        <div className="wcard">
          <Row icon={Package} label="Your orders" onClick={() => onNav('orders')} />
          <Row icon={Heart} label="Favourites" onClick={() => onNav('saved')} />
          <Row icon={ShoppingCart} label="Cart" onClick={() => onNav('cart')} />
        </div>
        <div className="set-h">Support &amp; about</div>
        <div className="wcard">
          <Row icon={Headphones} label="Help Centre" onClick={() => setHelp(true)} />
          <Row icon={CircleHelp} label="FAQ" onClick={() => onNav('info', { key: 'faq' })} />
          <Row icon={Info} label="About us" onClick={() => onNav('info', { key: 'about' })} />
          <Row icon={MessageCircle} label="Contact us" onClick={() => onNav('info', { key: 'contact' })} />
          <Row icon={Shield} label="Privacy policy" onClick={() => onNav('info', { key: 'privacy' })} />
          <Row icon={FileText} label="Terms of service" onClick={() => onNav('info', { key: 'terms' })} />
        </div>
        <div className="set-h">Login</div>
        <div className="wcard"><Row icon={LogOut} label="Log out" onClick={onLogout} /></div>
        <div className="set-ver"><Info size={13} style={{ verticalAlign: -2 }} /> ShopOn v27.1</div>
      </div>
      {help && <HelpSheet onClose={() => setHelp(false)} />}
      {pw && (
        <Sheet title="Change password" onClose={() => setPw(null)} footer={<button className="btn btn-accent btn-block" form="pw-form" disabled={!pw.current || pw.next.length < 8}>Save password</button>}>
          <form id="pw-form" onSubmit={change} style={{ display: 'grid', gap: 10 }}>
            <input className="input" type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            <input className="input" type="password" placeholder="New password (8+ characters)" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            {err && <div className="error">{err}</div>}
          </form>
        </Sheet>
      )}
    </div>
  );
}
