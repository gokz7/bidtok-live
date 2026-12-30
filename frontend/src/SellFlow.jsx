import { useState } from 'react';
import { ChevronRight, ChevronLeft, X, Radio, Plus, LayoutDashboard, CalendarPlus, PlusSquare, Globe } from 'lucide-react';
import { api } from './api.js';
import { Sheet } from './ui.jsx';
import { STATES } from './screens/Address.jsx';

// "Sell" bottom sheet, same structure as Whatnot's: Go Live / List an Item / Seller Hub.
export function SellSheet({ onClose, onPick }) {
  const Row = ({ icon: Icon, title, sub, k }) => (
    <button className="sellrow" onClick={() => onPick(k)}>
      <span className="sr-ic"><Icon size={26} /></span>
      <span className="grow"><b>{title}</b><span>{sub}</span></span>
      <ChevronRight size={20} className="chev" />
    </button>
  );
  return (
    <Sheet title="Sell" onClose={onClose}>
      <div className="sellrows">
        <Row k="live" icon={Radio} title="Go Live" sub="Start a live show and sell on camera" />
        <Row k="list" icon={Plus} title="List an Item" sub="Auction, Buy It Now or Giveaway" />
        <Row k="import" icon={Globe} title="Import from website" sub="Paste your shop link to list products" />
        <Row k="show" icon={CalendarPlus} title="Schedule a Show" sub="Plan your next live show" />
        <Row k="hub" icon={LayoutDashboard} title="Seller Hub" sub="Inventory, shows, orders, sales" />
      </div>
    </Sheet>
  );
}

const REVENUE = [
  ['none', 'None! I am just getting started!'], ['lt1k', 'Less than ₹10,000'], ['1k-5k', '₹10,000 - ₹50,000'], ['5k-20k', '₹50,000 - ₹2,00,000'],
  ['20k-50k', '₹2,00,000 - ₹5,00,000'], ['50k-100k', '₹5,00,000 - ₹10,00,000'], ['100k-1m', '₹10,00,000 - ₹1,00,00,000'], ['1m+', '₹1,00,00,000+'],
];
const HOURS = [['1-2', '1-2 hours'], ['3-10', '3-10 hours'], ['11-20', '11-20 hours'], ['21-40', '21-40 hours'], ['40+', '40+ hours']];
const TYPES = [['individual', "I'm an individual", "I'm selling under my name, not as a registered business."], ['business', "I'm a registered business", 'I own or work for an officially registered business.']];
const BAR = [30, 57, 71, 86]; // progress values taken from the real onboarding screens

const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

// Seller onboarding: describe yourself, revenue, hours, return address (with Whatnot's "Verify Address" step).
export function Onboarding({ onClose, onDone, toast }) {
  const [step, setStep] = useState(0);
  const [type, setType] = useState('');
  const [revenue, setRevenue] = useState('');
  const [hours, setHours] = useState('');
  const [f, setF] = useState({ name: '', line1: '', line2: '', city: '', state: '', pincode: '' });
  const [verify, setVerify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const addrOk = f.name.trim().length >= 2 && f.line1.trim().length >= 5 && f.city.trim().length >= 2 && f.state && /^[1-9]\d{5}$/.test(f.pincode);
  const ready = [!!type, !!revenue, !!hours, addrOk][step];

  async function finish(addr) {
    setBusy(true); setErr('');
    try {
      await api.post('/api/addresses', { ...addr, kind: 'return' });
      const u = await api.post('/api/seller/onboarding', { type, revenue, hours });
      onDone(u);
    } catch (e) { setErr(e.message); setVerify(false); } finally { setBusy(false); }
  }
  const entered = { name: f.name.trim(), line1: f.line1.trim(), line2: f.line2.trim(), city: f.city.trim(), state: f.state, pincode: f.pincode };
  const suggested = { ...entered, name: titleCase(entered.name), line1: titleCase(entered.line1), city: titleCase(entered.city) };

  const Opt = ({ v, cur, set: setV, title, sub }) => (
    <button className={'obopt' + (cur === v ? ' on' : '')} onClick={() => setV(v)} aria-pressed={cur === v}>
      <span className="grow"><b>{title}</b>{sub && <span>{sub}</span>}</span><i className="radio" />
    </button>
  );

  return (
    <div className="ob">
      <div className="ob-top">
        <button onClick={() => (step ? setStep(step - 1) : onClose())} aria-label="Back"><ChevronLeft size={28} /></button>
        <button onClick={onClose} aria-label="Close"><X size={28} /></button>
      </div>
      <div className="ob-body">
        {step === 0 && (<><h1>What best describes you?</h1>{TYPES.map(([v, t, s]) => <Opt key={v} v={v} cur={type} set={setType} title={t} sub={s} />)}</>)}
        {step === 1 && (<><h1>What is your monthly revenue?</h1><p>How much revenue do you make from all your sales during a typical month? We'll use this to suit rewards and tools to your size and goals.</p>{REVENUE.map(([v, t]) => <Opt key={v} v={v} cur={revenue} set={setRevenue} title={t} />)}</>)}
        {step === 2 && (<><h1>How much time could you and/or your team spend going live each week?</h1><p>Whether you want to go live once in a while, or every day, we can support your goals.</p>{HOURS.map(([v, t]) => <Opt key={v} v={v} cur={hours} set={setHours} title={t} />)}</>)}
        {step === 3 && (
          <>
            <h1>What's your return address?</h1>
            <p>We'll use the distance between your address and your buyer's to estimate how much they'll pay for shipping.</p>
            <div className="obfields">
              <div className="obf"><select value="India" disabled><option>India</option></select></div>
              <div className="obf"><input placeholder="Full Name" autoComplete="name" value={f.name} onChange={set('name')} maxLength={60} /></div>
              <div className="obf"><input placeholder="Address" autoComplete="address-line1" value={f.line1} onChange={set('line1')} maxLength={120} /></div>
              <div className="obf"><input placeholder="Address 2" autoComplete="address-line2" value={f.line2} onChange={set('line2')} maxLength={120} /></div>
              <div className="obf"><input placeholder="City" autoComplete="address-level2" value={f.city} onChange={set('city')} maxLength={40} /></div>
              <div className="obrow">
                <div className="obf"><select value={f.state} onChange={set('state')} className={f.state ? '' : 'ph'}><option value="">State</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
                <div className="obf"><input placeholder="Postal Code" inputMode="numeric" autoComplete="postal-code" value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></div>
              </div>
              {err && <div className="error">{err}</div>}
            </div>
          </>
        )}
      </div>
      <div className="ob-foot">
        <div className="ob-bar"><i style={{ width: BAR[step] + '%' }} /></div>
        <div className="ob-next"><button className="btn btn-accent" disabled={!ready || busy} onClick={() => (step < 3 ? setStep(step + 1) : setVerify(true))}>{busy ? 'Saving...' : 'Next'}</button></div>
      </div>
      {verify && (
        <div className="ob-modal">
          <div className="ob-card">
            <h3>Verify Address</h3>
            <p>We found this address for the one you entered.</p>
            <p className="addr-lines">{suggested.name}<br />{suggested.line1}{suggested.line2 ? `, ${suggested.line2}` : ''}<br />{suggested.city}, {suggested.state.toUpperCase()} {suggested.pincode}</p>
            <button onClick={() => finish(suggested)}>Accept Suggested Address</button>
            <button onClick={() => finish(entered)}>Use Entered Address</button>
            <button onClick={() => setVerify(false)}>Edit Entered Address</button>
          </div>
        </div>
      )}
    </div>
  );
}
