import { useState } from 'react';
import { ChevronRight, KeyRound, MapPin, Package, Heart, ShoppingCart, Headphones, LogOut, Info } from 'lucide-react';
import { api } from '../api.js';
import { PageHead, Sheet } from '../ui.jsx';

export function HelpSheet({ onClose }) {
  return (
    <Sheet title="Help Centre" onClose={onClose}>
      <div style={{ display: 'grid', gap: 14, fontSize: 14, lineHeight: 1.5 }}>
        <div><b>Where is my order?</b><br />Profile → Your orders. Each order shows its stage: To pay, To ship, To receive.</div>
        <div><b>I have a question about a product</b><br />Open the product, tap the seller, then Message.</div>
        <div><b>Payments</b><br />Checkout runs in Razorpay test mode in this build, so no real money moves.</div>
        <div><b>Returns and refunds</b><br />Not available in this version.</div>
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
        <div className="wcard"><Row icon={Headphones} label="Help Centre" onClick={() => setHelp(true)} /></div>
        <div className="set-h">Login</div>
        <div className="wcard"><Row icon={LogOut} label="Log out" onClick={onLogout} /></div>
        <div className="set-ver"><Info size={13} style={{ verticalAlign: -2 }} /> BidTok.live v10.1</div>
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
