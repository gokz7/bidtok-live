import { useState } from 'react';
import { Plus, Trash2, Sparkles } from 'lucide-react';
import { api } from './api.js';
import { AvatarFace, AVATARS, LANG_LIST, LANG_NAME } from './AiHost.jsx';

export const blankFaq = () => ({ q: {}, a: {}, kw: '' });

// The shared form body: avatar, language tabs, script, extra details and questions.
// v = { avatar, pitch, faq, info }; call onChange with the new value. `lang` starts on the first language that has text.
export default function AiEditor({ v, onChange, scriptTitle = 'What should it say?', startLang = 'en', facts = '', toast }) {
  const [lang, setLang] = useState(startLang);
  const [drafting, setDrafting] = useState(false);
  const [aiLangs, setAiLangs] = useState([]); // languages whose script was written by the AI and not edited since
  const set = (patch) => onChange({ ...v, ...patch });
  // "Write it for me": the AI drafts the spoken script for the open language from the product facts. Only offered while that script is empty.
  const draft = async () => {
    setDrafting(true);
    try {
      const r = await api.post('/api/sell/ai-script', { facts: [facts, v.info].filter(Boolean).join('\n'), langs: [lang] });
      if (r.ok && r.pitch[lang]) { set({ pitch: { ...v.pitch, [lang]: r.pitch[lang] } }); setAiLangs((a) => [...new Set([...a, lang])]); }
      else toast?.({ off: 'The AI is not switched on for this site.', busy: 'The AI is busy right now. Please write it yourself.' }[r.reason] || 'The AI could not write this one. Please write it yourself.');
    } catch (e) { toast?.(e.message); }
    setDrafting(false);
  };
  const filled = (l) => !!(v.pitch[l] || '').trim();
  const setF = (i, k, val) => set({ faq: v.faq.map((f, j) => (j !== i ? f : k === 'kw' ? { ...f, kw: val } : { ...f, [k]: { ...f[k], [lang]: val } })) });
  return (
    <>
      <div className="sec-title" style={{ marginTop: 6 }}>1. Pick an avatar</div>
      <div className="aih-pick">
        {AVATARS.map((a) => (
          <button key={a.id} type="button" className={'aih-opt' + (v.avatar === a.id ? ' on' : '')} style={{ background: `linear-gradient(${a.bg[0]}, ${a.bg[1]})` }} onClick={() => set({ avatar: a.id })} aria-pressed={v.avatar === a.id}>
            <AvatarFace id={a.id} size={64} /><span>{a.name}</span>
          </button>
        ))}
      </div>

      <div className="sec-title" style={{ marginTop: 16 }}>2. Language</div>
      <div className="chips" role="tablist">
        {LANG_LIST.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={lang === k} className={'chip' + (lang === k ? ' on' : '')} onClick={() => setLang(k)}>{n}{filled(k) ? ' ✓' : ''}</button>)}
      </div>
      <p className="mini" style={{ margin: '6px 0 0' }}>Write in at least one language. Add more to reach more viewers; each viewer hears their own language, or your first one if theirs is missing.</p>

      <div className="sec-title" style={{ marginTop: 16 }}>3. {scriptTitle} ({LANG_NAME[lang]}){aiLangs.includes(lang) && <span className="aitag" title="Written by AI. Please read it and change anything that is not right.">AI suggested</span>}</div>
      {!(v.pitch[lang] || '').trim() && facts.trim().length >= 5 && <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 8 }} disabled={drafting} onClick={draft}><Sparkles size={15} /> {drafting ? 'Writing...' : `Write it for me in ${LANG_NAME[lang]}`}</button>}
      <textarea className="input" rows={6} maxLength={1200} value={v.pitch[lang] || ''} onChange={(e) => { set({ pitch: { ...v.pitch, [lang]: e.target.value } }); setAiLangs((a) => a.filter((x) => x !== lang)); }} placeholder="Describe the product: material, size, condition, what is included, delivery. Use short sentences." />
      <div className="mini" style={{ textAlign: 'right' }}>{(v.pitch[lang] || '').length}/1200</div>

      <div className="sec-title" style={{ marginTop: 12 }}>4. Extra details for answering questions</div>
      <p className="mini" style={{ margin: '0 0 6px' }}>Not read aloud. When AI answers are switched on, buyers' questions are answered from this text, your script and the product's price and stock. Anything not written here, the avatar will not claim.</p>
      <textarea className="input" rows={4} maxLength={1500} value={v.info || ''} onChange={(e) => set({ info: e.target.value })} placeholder="Fabric, care, sizes, returns, delivery time, what is in the box..." />

      <div className="sec-title" style={{ marginTop: 16 }}>5. Questions you want answered exactly</div>
      <p className="mini" style={{ margin: '0 0 8px' }}>Keywords are words a buyer might type, separated by commas. In Tamil, Telugu and similar languages, add a few spellings of each word. These always win over the AI.</p>
      {v.faq.map((f, i) => (
        <div key={i} className="aih-faq">
          <input className="input" placeholder={`Question (${LANG_NAME[lang]})`} maxLength={160} value={f.q[lang] || ''} onChange={(e) => setF(i, 'q', e.target.value)} />
          <textarea className="input" rows={2} placeholder={`Answer (${LANG_NAME[lang]})`} maxLength={400} value={f.a[lang] || ''} onChange={(e) => setF(i, 'a', e.target.value)} style={{ marginTop: 6 }} />
          <input className="input" placeholder="Keywords: size, sizes, அளவு" maxLength={200} value={f.kw} onChange={(e) => setF(i, 'kw', e.target.value)} style={{ marginTop: 6 }} />
          <button type="button" className="del-btn" style={{ marginTop: 6, display: 'inline-flex', gap: 6, alignItems: 'center' }} onClick={() => set({ faq: v.faq.filter((_, j) => j !== i) })}><Trash2 size={14} /> Remove</button>
        </div>
      ))}
      {v.faq.length < 12 && <button type="button" className="btn btn-block" onClick={() => set({ faq: [...v.faq, blankFaq()] })}><Plus size={16} /> Add a question</button>}
    </>
  );
}
