// Report a listing / show / person, and report a problem with an order. Both end up in the admin console.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Sheet } from './ui.jsx';

let reasons = null;
function useReasons() {
  const [r, setR] = useState(reasons);
  useEffect(() => { if (!reasons) api.get('/api/report-reasons').then((x) => { reasons = x; setR(x); }).catch(() => {}); }, []);
  return r;
}

function Form({ title, list, onClose, onSend, label, note }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title={title} onClose={onClose} footer={<button className="btn btn-accent btn-block" disabled={!reason || busy} onClick={async () => { setBusy(true); try { await onSend(reason, details); onClose(); } finally { setBusy(false); } }}>{busy ? 'Sending...' : label}</button>}>
      {note && <p className="mini" style={{ margin: '0 0 10px' }}>{note}</p>}
      <div className="rp-list">
        {(list || []).map((x) => <button key={x} type="button" className={'rp' + (reason === x ? ' on' : '')} onClick={() => setReason(x)}>{x}</button>)}
      </div>
      <textarea className="input" rows={3} maxLength={600} placeholder="Add details (optional)" value={details} onChange={(e) => setDetails(e.target.value)} style={{ marginTop: 10 }} />
    </Sheet>
  );
}

export function ReportSheet({ kind, id, onClose, toast }) {
  const r = useReasons();
  const name = { listing: 'this listing', show: 'this show', user: 'this account', post: 'this post', comment: 'this comment', message: 'this message' }[kind];
  return <Form title={`Report ${name}`} list={r?.reasons} onClose={onClose} label="Send report" note="Our team reviews every report."
    onSend={async (reason, details) => { try { await api.post('/api/reports', { kind, id, reason, details }); toast('Thanks. We’ll review it.'); } catch (e) { toast(e.message); throw e; } }} />;
}

export function DisputeSheet({ order, onClose, onDone, toast }) {
  const r = useReasons();
  return <Form title="Report a problem" list={r?.disputes} onClose={onClose} label="Open dispute" note={`Order #${String(order.id).padStart(4, '0')} · ${order.title}. If we agree, you get a refund.`}
    onSend={async (reason, details) => { try { await api.post(`/api/orders/${order.id}/dispute`, { reason, details }); toast('Dispute opened. We’ll get back to you.'); onDone?.(); } catch (e) { toast(e.message); throw e; } }} />;
}

// Shown instead of the sell menu when the admin requires approval for new sellers
export function ApplySheet({ user, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const st = user.sellerStatus;
  async function apply() {
    setBusy(true); setErr('');
    try { onDone(await api.post('/api/me/apply-seller', { note })); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  if (st === 'pending') return <Sheet title="Application sent" onClose={onClose}><p style={{ fontSize: 14.5, lineHeight: 1.5 }}>Your seller application is being reviewed. You will get a notification when there is a decision.</p></Sheet>;
  return (
    <Sheet title="Become a seller" onClose={onClose} footer={<button className="btn btn-accent btn-block" disabled={busy || note.trim().length < 10} onClick={apply}>{busy ? 'Sending...' : 'Send application'}</button>}>
      <p style={{ fontSize: 14.5, lineHeight: 1.5, marginTop: 0 }}>{st === 'rejected' ? 'Your last application was not approved. You can apply again.' : 'New sellers are approved by our team before they can list or go live.'}</p>
      <textarea className="input" rows={4} maxLength={400} placeholder="What do you plan to sell?" value={note} onChange={(e) => setNote(e.target.value)} style={{ height: 'auto', padding: 12 }} />
      {err && <div className="error" style={{ marginTop: 8 }}>{err}</div>}
    </Sheet>
  );
}
