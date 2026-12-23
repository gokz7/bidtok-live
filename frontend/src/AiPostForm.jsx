import { useEffect, useState } from 'react';
import { api } from './api.js';
import AiEditor from './AiEditor.jsx';

// "AI video post": the seller pastes a script, picks an avatar, and the avatar presents it on their profile.
export default function AiPostForm({ lots, toast, onPosted }) {
  const [v, setV] = useState({ avatar: 'priya', pitch: {}, faq: [], info: '' });
  const [caption, setCaption] = useState('');
  const [lot, setLot] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { setErr(''); }, [v]);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api.post('/api/ai-posts', { avatar: v.avatar, script: v.pitch, faq: v.faq, info: v.info, caption, auctionId: lot || undefined });
      onPosted(r.post);
    } catch (e2) { setErr(e2.message); toast(e2.message); } finally { setBusy(false); }
  };
  return (
    <div>
      <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>Paste your script and pick an avatar. It appears on your profile as a talking-avatar video, and answers viewers' comments from your product details.</p>
      <AiEditor v={v} onChange={setV} scriptTitle="Your script" />
      <div className="sec-title" style={{ marginTop: 16 }}>6. Caption and product</div>
      <textarea className="input" rows={2} maxLength={300} placeholder="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} />
      {lots.length > 0 && (
        <select className="input" value={lot} onChange={(e) => setLot(e.target.value)} style={{ marginTop: 10 }}>
          <option value="">Link a product (optional, adds a View product button)</option>
          {lots.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      )}
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
      <button type="button" className="btn btn-accent btn-block" style={{ marginTop: 12 }} disabled={busy} onClick={submit}>{busy ? 'Posting...' : 'Post AI video'}</button>
    </div>
  );
}
