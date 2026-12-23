import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from './api.js';
import { Sheet } from './ui.jsx';
import { AvatarFace, AVATARS, LANG_LIST, LANG_NAME } from './AiHost.jsx';

const blankFaq = () => ({ q: {}, a: {}, kw: '' });

// Seller form: choose the avatar, write what it says (any of six languages), and add questions it can answer.
export default function AiHostSetup({ auctionId, title, onClose, onSaved, toast }) {
  const [loaded, setLoaded] = useState(false);
  const [avatar, setAvatar] = useState('nova');
  const [pitch, setPitch] = useState({});
  const [faq, setFaq] = useState([]);
  const [enabled, setEnabled] = useState(true);
  const [lang, setLang] = useState('en');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.get(`/api/auctions/${auctionId}/ai-host`).then((r) => {
      setAvatar(r.avatar); setPitch(r.pitch); setFaq(r.faq.map((f) => ({ q: f.q, a: f.a, kw: f.kw || '' }))); setEnabled(r.enabled);
      setLang(r.primary || 'en');
    }).catch(() => { /* not set up yet */ }).finally(() => setLoaded(true));
  }, [auctionId]);

  const setP = (v) => setPitch((p) => ({ ...p, [lang]: v }));
  const setF = (i, k, v) => setFaq((l) => l.map((f, j) => (j !== i ? f : k === 'kw' ? { ...f, kw: v } : { ...f, [k]: { ...f[k], [lang]: v } })));
  const filled = (l) => !!(pitch[l] || '').trim();

  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.put(`/api/sell/ai-host/${auctionId}`, { avatar, pitch, faq, enabled });
      toast(r.enabled ? 'AI host is on for this product' : 'Saved. The AI host is switched off.');
      onSaved?.(r); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Sheet title="AI host" onClose={onClose} footer={<button className="btn btn-accent btn-block" disabled={busy || !loaded} onClick={save}>{busy ? 'Saving...' : 'Save AI host'}</button>}>
      <p className="muted" style={{ marginTop: 0 }}>An avatar presents <b>{title}</b> in the live room and answers questions from the list below. Viewers see an "AI HOST" tag.</p>

      <div className="sec-title" style={{ marginTop: 6 }}>1. Pick an avatar</div>
      <div className="aih-pick">
        {AVATARS.map((a) => (
          <button key={a.id} type="button" className={'aih-opt' + (avatar === a.id ? ' on' : '')} style={{ background: `linear-gradient(${a.bg[0]}, ${a.bg[1]})` }} onClick={() => setAvatar(a.id)} aria-pressed={avatar === a.id}>
            <AvatarFace id={a.id} size={64} /><span>{a.name}</span>
          </button>
        ))}
      </div>

      <div className="sec-title" style={{ marginTop: 16 }}>2. Language</div>
      <div className="chips" role="tablist">
        {LANG_LIST.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={lang === k} className={'chip' + (lang === k ? ' on' : '')} onClick={() => setLang(k)}>{n}{filled(k) ? ' ✓' : ''}</button>)}
      </div>
      <p className="mini" style={{ margin: '6px 0 0' }}>Write in at least one language. Add more to reach more viewers; each viewer hears their own language, or your first one if theirs is missing.</p>

      <div className="sec-title" style={{ marginTop: 16 }}>3. What should it say? ({LANG_NAME[lang]})</div>
      <textarea className="input" rows={6} maxLength={1200} value={pitch[lang] || ''} onChange={(e) => setP(e.target.value)} placeholder="Describe the product: material, size, condition, what is included, delivery. Use short sentences." />
      <div className="mini" style={{ textAlign: 'right' }}>{(pitch[lang] || '').length}/1200</div>

      <div className="sec-title" style={{ marginTop: 16 }}>4. Questions it can answer</div>
      <p className="mini" style={{ margin: '0 0 8px' }}>Keywords are words a buyer might type, separated by commas. In Tamil, Telugu and similar languages, add a few spellings of each word. Anything else gets "please ask the seller".</p>
      {faq.map((f, i) => (
        <div key={i} className="aih-faq">
          <input className="input" placeholder={`Question (${LANG_NAME[lang]})`} maxLength={160} value={f.q[lang] || ''} onChange={(e) => setF(i, 'q', e.target.value)} />
          <textarea className="input" rows={2} placeholder={`Answer (${LANG_NAME[lang]})`} maxLength={400} value={f.a[lang] || ''} onChange={(e) => setF(i, 'a', e.target.value)} style={{ marginTop: 6 }} />
          <input className="input" placeholder="Keywords: size, sizes, அளவு" maxLength={200} value={f.kw} onChange={(e) => setF(i, 'kw', e.target.value)} style={{ marginTop: 6 }} />
          <button type="button" className="del-btn" style={{ marginTop: 6, display: 'inline-flex', gap: 6, alignItems: 'center' }} onClick={() => setFaq((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /> Remove</button>
        </div>
      ))}
      {faq.length < 12 && <button type="button" className="btn btn-block" onClick={() => setFaq((l) => [...l, blankFaq()])}><Plus size={16} /> Add a question</button>}

      <label className="aih-toggle"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> AI host is on</label>
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    </Sheet>
  );
}
