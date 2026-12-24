import { useState } from 'react';
import { ChevronRight, ShoppingBag, ShoppingCart, Heart, MapPin, KeyRound, Headphones, Package, Store, LayoutDashboard, Gift, Info, ShieldCheck } from 'lucide-react';
import { Avatar } from '../ui.jsx';
import { useShop } from '../store.jsx';
import { HelpSheet } from './Settings.jsx';

// Account tab, laid out like Whatnot's: identity, selling banner, circular-icon rows, help rows, Sign out.
export default function Account({ user, onNav, onLogout, onOnboard, toast }) {
  const { cart, wish } = useShop();
  const [help, setHelp] = useState(false);
  const seller = user.role === 'seller';
  const Row = ({ icon: Icon, label, count, onClick }) => (
    <button className="acrow" onClick={onClick}>
      <span className="ac-ic"><Icon size={20} /></span>{label}{count > 0 && <span className="count-chip">{count}</span>}<ChevronRight size={18} className="chev" />
    </button>
  );
  return (
    <>
      <div className="ac-id">
        <Avatar name={user.username} />
        <div className="grow"><div className="ac-name">{user.username}</div><div className="ac-sub">{seller ? 'Seller' : 'Buyer'}</div></div>
        <button className="pill-white" onClick={() => onNav('seller', { id: user.id })}>View Profile</button>
      </div>

      <div className="ac-banner">
        {seller ? (
          <>
            <div><b>Your Seller Hub</b><span>Shows, inventory and what to ship next.</span></div>
            <button className="btn btn-accent btn-sm" onClick={() => onNav('hub')}>Open</button>
          </>
        ) : (
          <>
            <div><b>Become a seller</b><span>Your account stays the same. Add a return address and answer a few questions, it takes a minute.</span></div>
            <button className="btn btn-accent btn-sm" onClick={onOnboard}>Get started</button>
          </>
        )}
      </div>

      <div className="ac-h">Account</div>
      <div className="ac-tiles">
        <button onClick={() => onNav('orders')}><Package size={22} />Orders</button>
        <button onClick={() => onNav('saved')}><Heart size={22} />Saved{wish.size > 0 && <span className="count-chip">{wish.size}</span>}</button>
      </div>
      <div className="aclist">
        <Row icon={ShoppingCart} label="Cart" count={cart.size} onClick={() => onNav('cart')} />
        {seller && <Row icon={Store} label="Sales to ship" onClick={() => onNav('sales')} />}
        {seller && <Row icon={LayoutDashboard} label="Seller Hub" onClick={() => onNav('hub')} />}
        {user?.admin && <Row icon={ShieldCheck} label="Admin panel" onClick={() => onNav('admin')} />}
        <Row icon={MapPin} label="Addresses" onClick={() => onNav('address')} />
        <Row icon={KeyRound} label="Change password" onClick={() => onNav('settings')} />
        <Row icon={Gift} label="Giveaways" onClick={() => toast('Giveaways are coming soon')} />
      </div>

      <div className="ac-h">Help &amp; Legal</div>
      <div className="aclist">
        <Row icon={Headphones} label="Contact Us" onClick={() => setHelp(true)} />
        <Row icon={Info} label="FAQ's" onClick={() => setHelp(true)} />
      </div>
      <button className="pill-white wide" onClick={onLogout}>Sign out</button>
      {help && <HelpSheet onClose={() => setHelp(false)} />}
    </>
  );
}
