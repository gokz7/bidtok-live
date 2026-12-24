import { useEffect, useState } from 'react';
import { api, uploadMedia, mediaUrl } from './api.js';
import AiEditor from './AiEditor.jsx';

// "AI video post": the seller pastes a script, picks an avatar, and the avatar presents it on their profile.
export default function AiPostForm({ lots, lot0, toast, onPosted }) {
  const [v, setV] = useState({ avatar: 'priya', pitch: {}, faq: [], info: '' });
  const [caption, setCaption] = useState('');
  const [lot, setLot] = useState(lot0 ? String(lot0) : '');
  const [lotFacts, setLotFacts] = useState(''); // the linked product's own details: they feed "Write it for me" and the answers to buyers' questions
  useEffect(() => {
    if (!lot) { setLotFacts(''); return; }
    api.get(`/api/auctions/${lot}`).then((r) => {
      const a = r.auction; if (!a) return;
      const facts = [`Product: ${a.title}`, a.category && `Category: ${a.category}`, a.condition && `Condition: ${a.condition}`, a.size && `Size: ${a.size}`, a.kind === 'fixed' ? `Price: Rs ${a.currentBid}` : null, a.kind === 'fixed' && a.stock ? `In stock: ${a.stock}` : null, a.subtitle && `About: ${a.subtitle}`].filter(Boolean).join('. ');
      setLotFacts(facts);
      setCaption((c) => c || a.subtitle || a.title);
      setV((x) => (x.info ? x : { ...x, info: facts }));
    }).catch(() => {});
  }, [lot]);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  useEffect(() => { if (!file) { setPreview(''); return undefined; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { setErr(''); }, [v]);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      let photo; if (file) { const up = await uploadMedia(file); if (up.type !== 'image') throw new Error('Please choose a photo'); photo = up.url; }
      const r = await api.post('/api/ai-posts', { avatar: v.avatar, script: v.pitch, faq: v.faq, info: v.info, caption, auctionId: lot || undefined, mediaUrl: photo });
      onPosted(r.post);
    } catch (e2) { setErr(e2.message); toast(e2.message); } finally { setBusy(false); }
  };
  return (
    <div>
      <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>Paste your script and pick an avatar. It appears on your profile as a talking-avatar video, and answers viewers' comments from your product details.</p>
      <AiEditor facts={[lotFacts, caption].filter(Boolean).join('. ')} toast={toast} v={v} onChange={setV} scriptTitle="Your script" />
      <div className="sec-title" style={{ marginTop: 16 }}>6. Description, photo and product</div>
      <textarea className="input" rows={3} maxLength={300} placeholder="Description shown under the video (price, sizes, what is special)" value={caption} onChange={(e) => setCaption(e.target.value)} />
      <label className="btn btn-ghost btn-block" style={{ marginTop: 10, cursor: 'pointer' }}>
        {file ? 'Change product photo' : 'Add a product photo (optional)'}
        <input type="file" accept="image/*" hidden onChange={(e) => setFile(e.target.files?.[0] || null)} />
      </label>
      {preview && <div style={{ position: 'relative', marginTop: 8 }}><img src={preview} alt="" style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 12 }} /><button type="button" className="link" style={{ position: 'absolute', top: 6, right: 8, background: '#fff', borderRadius: 8, padding: '2px 8px' }} onClick={() => setFile(null)}>Remove</button></div>}
      {lots.length > 0 && (
        <select className="input" value={lot} onChange={(e) => setLot(e.target.value)} style={{ marginTop: 10 }}>
          <option value="">Link a product (adds its photo, price, Add to cart and Buy buttons)</option>
          {lots.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      )}
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
      <button type="button" className="btn btn-accent btn-block" style={{ marginTop: 12 }} disabled={busy} onClick={submit}>{busy ? 'Posting...' : 'Post AI video'}</button>
    </div>
  );
}
