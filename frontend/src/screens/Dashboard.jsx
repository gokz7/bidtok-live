import { useEffect, useState } from 'react';
import { Package, Trash2 } from 'lucide-react';
import { api, mediaUrl } from '../api.js';
import { money, PageHead, Empty } from '../ui.jsx';

function StockEdit({ a, onSaved, toast }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api.post(`/api/auctions/${a.id}/stock`, { stock: Number(v) }); setV(''); toast(Number(v) === 0 ? 'Taken off sale' : 'Stock updated'); onSaved(); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="mini-stock">
      <input className="input" inputMode="numeric" placeholder={String(a.stock)} value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-label="Stock" />
      <button className="btn btn-accent btn-sm" disabled={v === '' || busy} onClick={save}>Set</button>
    </div>
  );
}

export default function Dashboard({ onBack, onOpen, onSales, toast }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);
  const load = () => api.get('/api/seller/dashboard').then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const lots = d?.products || [];
  async function del(a) {
    try { await api.del(`/api/auctions/${a.id}`); toast('Deleted'); } catch (e) { toast(e.message); }
    setAsk(null); load();
  }

  return (
    <div className="app flush">
      <PageHead title="Seller dashboard" onBack={onBack} />
      {err && <div className="error">{err}</div>}
      {!d && !err && <div className="sk" style={{ height: 170, marginTop: 14 }} />}
      {d && (
        <>
          <div className="tiles">
            <div className="tile"><span className="mini">Revenue (paid)</span><b className="num">{money(d.stats.revenue)}</b></div>
            <div className="tile"><span className="mini">Active listings</span><b className="num">{d.stats.active}</b></div>
            <button className={'tile' + (d.stats.toShip ? ' hot' : '')} style={{ textAlign: 'left' }} onClick={onSales}><span className="mini">To ship</span><b className="num">{d.stats.toShip}</b></button>
            <button className="tile" style={{ textAlign: 'left' }} onClick={onSales}><span className="mini">Awaiting payment</span><b className="num">{d.stats.toPay}</b></button>
          </div>
          <div className="sec-title">Your listings <span className="mini">{lots.length}</span></div>
          {lots.length === 0 && <Empty icon={Package} title="No listings yet" text="Tap + to list a product or start a live auction." />}
          {lots.map((a) => (
            <div className="prow" key={a.id}>
              <button className="thumb" onClick={() => onOpen(a.id)} aria-label="Open">{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" /> : a.emoji}</button>
              <div className="grow">
                <button style={{ textAlign: 'left', fontWeight: 600, lineHeight: 1.25, display: 'block', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => onOpen(a.id)}>{a.title}</button>
                <div className="mini" style={{ marginTop: 2 }}>
                  {a.kind === 'fixed' ? `Fixed ${money(a.currentBid)}` : `Auction ${money(a.currentBid)}`} · {a.units} sold
                </div>
                <div style={{ marginTop: 4 }}><span className={'status ' + (a.status === 'active' ? 'green' : '')}>{a.status === 'active' ? (a.kind === 'fixed' ? `${a.stock} in stock` : 'Live') : a.kind === 'fixed' ? 'Sold out' : 'Ended'}</span></div>
              </div>
              {a.kind === 'fixed' && <StockEdit a={a} onSaved={load} toast={toast} />}
              <button className={'del-btn' + (ask === a.id ? ' arm' : '')} aria-label="Delete listing" onClick={() => (ask === a.id ? del(a) : setAsk(a.id))}>{ask === a.id ? 'Tap to delete' : <Trash2 size={17} />}</button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
