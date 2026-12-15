import { useCallback, useEffect, useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import { api } from '../api.js';
import { PageHead, Empty } from '../ui.jsx';

export const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];
const BLANK = { name: '', phone: '', pincode: '', state: '', city: '', line1: '', line2: '', isDefault: false };

export default function Address({ onBack, toast }) {
  const [list, setList] = useState(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(() => api.get('/api/addresses').then((r) => setList(r.addresses)).catch((e) => { toast(e.message); setList([]); }), [toast]);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const digits = (k, n) => (e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '').slice(0, n) });
  const valid = f.name.trim().length >= 2 && /^[6-9]\d{9}$/.test(f.phone) && /^[1-9]\d{5}$/.test(f.pincode) && f.state && f.city.trim().length >= 2 && f.line1.trim().length >= 5;

  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await api.post('/api/addresses', f); setAdding(false); setF(BLANK); await load(); toast('Address saved'); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }
  async function makeDefault(id) { try { await api.post(`/api/addresses/${id}/default`); await load(); } catch (e) { toast(e.message); } }
  async function remove(id) { try { await api.del(`/api/addresses/${id}`); await load(); toast('Address deleted'); } catch (e) { toast(e.message); } }

  if (adding) {
    return (
      <div className="app grey flush" style={{ paddingBottom: 100 }}>
        <PageHead title="Add new address" onBack={() => { setAdding(false); setErr(''); }} />
        <form id="addr-form" className="form-card" onSubmit={save}>
          <label>Full name</label>
          <input className="input" autoComplete="name" maxLength={60} value={f.name} onChange={set('name')} placeholder="First and last name" />
          <label>Phone number</label>
          <div className="row" style={{ display: 'flex', gap: 8 }}>
            <span className="input" style={{ width: 64, display: 'grid', placeItems: 'center', flex: 'none' }}>+91</span>
            <input className="input" inputMode="numeric" autoComplete="tel-national" value={f.phone} onChange={digits('phone', 10)} placeholder="10-digit mobile number" />
          </div>
          <label>PIN code</label>
          <input className="input" inputMode="numeric" autoComplete="postal-code" value={f.pincode} onChange={digits('pincode', 6)} placeholder="6-digit PIN code" />
          <label>State</label>
          <select className="input" value={f.state} onChange={set('state')}><option value="">Select state</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select>
          <label>City</label>
          <input className="input" autoComplete="address-level2" maxLength={40} value={f.city} onChange={set('city')} placeholder="City / district" />
          <label>House no., building, street, area</label>
          <input className="input" autoComplete="address-line1" maxLength={120} value={f.line1} onChange={set('line1')} placeholder="e.g. 12 Gandhi Street, Anna Nagar" />
          <label>Landmark (optional)</label>
          <input className="input" autoComplete="address-line2" maxLength={120} value={f.line2} onChange={set('line2')} placeholder="Near park, temple, etc." />
          <button type="button" className="camopt" style={{ marginTop: 14 }} onClick={() => setF({ ...f, isDefault: !f.isDefault })} aria-pressed={f.isDefault}>
            <span className="grow"><b style={{ fontSize: 14 }}>Set as default address</b></span><span className="tog" aria-hidden="true" />
          </button>
          {err && <div className="error" style={{ marginTop: 12 }}>{err}</div>}
        </form>
        <div className="sticky-cta"><button className="btn btn-accent btn-block" form="addr-form" disabled={!valid || busy}>{busy ? 'Saving...' : 'Save'}</button></div>
      </div>
    );
  }

  return (
    <div className="app grey flush" style={{ paddingBottom: 100 }}>
      <PageHead title="Address" onBack={onBack} />
      {!list && <div className="sk" style={{ height: 110, marginTop: 12 }} />}
      {list && list.length === 0 && <Empty icon={MapPin} title="No addresses yet" text="Add a delivery address to check out faster." />}
      {(list || []).map((a) => (
        <div key={a.id} className="addr">
          <div className="top">{a.name} <span className="mini">+91 {a.phone}</span>{a.isDefault && <span className="tag">Default</span>}</div>
          <p>{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.pincode}</p>
          <div className="acts">
            {!a.isDefault && <button onClick={() => makeDefault(a.id)}>Set as default</button>}
            <button className="del" onClick={() => remove(a.id)}>Delete</button>
          </div>
        </div>
      ))}
      <div className="sticky-cta"><button className="btn btn-accent btn-block" onClick={() => setAdding(true)} disabled={(list || []).length >= 10}><Plus size={18} /> Add new address</button></div>
    </div>
  );
}
