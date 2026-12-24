import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Sheet } from './ui.jsx';
import AiEditor from './AiEditor.jsx';

// Seller form for a product's live-room AI host.
export default function AiHostSetup({ auctionId, title, onClose, onSaved, toast }) {
  const [loaded, setLoaded] = useState(false);
  const [v, setV] = useState({ avatar: 'priya', pitch: {}, faq: [], info: '' });
  const [start, setStart] = useState('en');
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.get(`/api/auctions/${auctionId}/ai-host`).then((r) => {
      setV({ avatar: r.avatar, pitch: r.pitch, faq: r.faq.map((f) => ({ q: f.q, a: f.a, kw: f.kw || '' })), info: r.info || '' });
      setEnabled(r.enabled); setStart(r.primary || 'en');
    }).catch(() => { /* not set up yet */ }).finally(() => setLoaded(true));
  }, [auctionId]);

  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.put(`/api/sell/ai-host/${auctionId}`, { ...v, enabled });
      toast(r.enabled ? 'AI host is on for this product' : 'Saved. The AI host is switched off.');
      onSaved?.(r); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Sheet title="AI host" onClose={onClose} footer={<button className="btn btn-accent btn-block" disabled={busy || !loaded} onClick={save}>{busy ? 'Saving...' : 'Save AI host'}</button>}>
      <p className="muted" style={{ marginTop: 0 }}>An avatar presents <b>{title}</b> in the live room and answers buyers' questions. Viewers see an "AI HOST" tag.</p>
      {loaded && <AiEditor facts={title || ''} toast={toast} key={start} v={v} onChange={setV} startLang={start} />}
      <label className="aih-toggle"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> AI host is on</label>
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    </Sheet>
  );
}
