import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, Check, Plus, Camera, Upload, Star, ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import { uploadMedia, mediaUrl, api } from '../../api.js';
import { Sheet } from '../../ui.jsx';

export const isVideo = (u) => /\.(mp4|webm|mov)$/i.test(u || '');

// Full-screen step-by-step flow: slim progress bar, one idea per step, buttons that never move.
export function Wizard({ title, steps, step, onStep, onClose, onBack, children, secondary, primary }) {
  const body = useRef(null);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [step]);
  return (
    <div className="wz" role="dialog" aria-label={title}>
      <div className="wz-top">
        <button onClick={onClose} aria-label="Close"><X size={26} /></button>
        <b>{title}</b>
        <span style={{ width: 26 }} />
      </div>
      <div className="wz-steps" role="list">
        {steps.map((s, i) => (
          <button key={s} role="listitem" className={(i < step ? 'done ' : '') + (i === step ? 'now' : '')} onClick={() => i < step && onStep(i)} disabled={i > step} aria-current={i === step ? 'step' : undefined}>
            <i>{i < step ? <Check size={14} strokeWidth={3} /> : i + 1}</i><span>{s}</span>
          </button>
        ))}
      </div>
      <div className="wz-body" ref={body}>{children}</div>
      <div className="wz-foot">
        {secondary}
        {step > 0 && <button className="btn btn-ghost" onClick={onBack}><ArrowLeft size={16} />Back</button>}
        <span className="grow" />
        {primary}
      </div>
    </div>
  );
}

// small tag shown next to a field the AI filled in; it goes away when the seller edits the field
// The seller's choice to use AI photo suggestions. Remembered on this device; on by default.
const AI_KEY = 'bt_ai_suggest';
export const aiSuggestOn = () => { try { return localStorage.getItem(AI_KEY) !== 'off'; } catch { return true; } };
export function AiSwitch({ on, onChange }) {
  const flip = () => { const v = !on; try { localStorage.setItem(AI_KEY, v ? 'on' : 'off'); } catch { /* private mode */ } onChange(v); };
  return (
    <label className="ai-sw">
      <input type="checkbox" checked={on} onChange={flip} />
      <span><b>AI suggestions {on ? 'on' : 'off'}</b><em>{on ? 'Your first photo is shared with Google to suggest the details.' : 'Nothing is sent. Fill in the details yourself.'}</em></span>
    </label>
  );
}
// "Good for": who an item suits. Up to four; buyers searching for a gift or for someone in particular find these first.
export const GOOD_FOR = ['Gift', 'Elderly', 'Kids', 'Beginners', 'Students', 'Travel', 'Home use', 'Professionals'];
export function GoodFor({ value = [], onChange, suggestFrom }) {
  const on = Array.isArray(value) ? value : [];
  const fixed = on.filter((t) => GOOD_FOR.includes(t)); const custom = on.filter((t) => !GOOD_FOR.includes(t));
  const [txt, setTxt] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const flip = (t) => { setNote(''); onChange(on.includes(t) ? on.filter((x) => x !== t) : fixed.length >= 4 ? on : [...on, t]); };
  const add = () => {
    const t = txt.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (t.length < 3) { setNote('Type at least 3 letters.'); return; }
    if (custom.length >= 3) { setNote('You can add up to 3 of your own tags.'); return; }
    if (on.some((x) => x.toLowerCase() === t.toLowerCase())) { setTxt(''); return; }
    setNote(''); setTxt(''); onChange([...on, t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()]);
  };
  async function suggest() {
    setBusy(true); setNote('');
    try {
      const r = await api.post('/api/sell/ai-tags', suggestFrom());
      if (!r.ok) { setNote({ off: 'AI suggestions are not available right now.', busy: 'The AI is busy right now. Please add tags yourself.', unclear: 'Nothing clear to suggest from that description. Add more detail, or pick tags yourself.' }[r.reason] || 'No suggestions.'); return; }
      let nf = fixed.length; let nc = custom.length; const next = [...on]; const added = [];
      for (const t of r.tags) {
        if (next.some((x) => x.toLowerCase() === t.toLowerCase())) continue;
        if (GOOD_FOR.includes(t) ? nf < 4 : nc < 3) { next.push(t); added.push(t); if (GOOD_FOR.includes(t)) nf++; else nc++; }
      }
      onChange(next);
      setNote(added.length ? `AI suggested: ${added.join(', ')}. Tap a tag to remove it if it is not right.` : 'Those suggestions are already added.');
    } catch (e) { setNote(e.message); } finally { setBusy(false); }
  }
  return (
    <div>
      <div className="gf-row">
        {GOOD_FOR.map((t) => <button type="button" key={t} className={'gf-chip' + (on.includes(t) ? ' on' : '')} aria-pressed={on.includes(t)} onClick={() => flip(t)}>{t}</button>)}
        {custom.map((t) => <button type="button" key={t} className="gf-chip on" aria-label={`Remove ${t}`} onClick={() => flip(t)}>{t} ×</button>)}
      </div>
      <div className="gf-add">
        <input className="input" value={txt} maxLength={40} placeholder="Add your own, e.g. wet surfaces" aria-label="Add your own Good for tag" onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" onClick={add} disabled={txt.trim().length < 3}>Add</button>
      </div>
      {suggestFrom && aiSuggestOn() && <button type="button" className="gf-ai" disabled={busy} onClick={suggest}>{busy ? 'Reading your description...' : 'Suggest with AI from my description'}</button>}
      {note && <p className="mini gf-note">{note}</p>}
    </div>
  );
}
export const AiTag = () => <span className="aitag" title="Suggested by AI from your photo. Please check it.">AI suggested</span>;

export function Field({ label, hint, right, children, error, ai }) {
  return (
    <label className="fld">
      <span className="fld-l"><b>{label}{ai && <AiTag />}</b>{right && <em>{right}</em>}</span>
      {children}
      {error ? <span className="fld-e">{error}</span> : hint ? <span className="fld-h">{hint}</span> : null}
    </label>
  );
}

// A dropdown that opens a roomy sheet (easy to tap on a phone). Searchable when the list is long.
export function Choice({ label, value, options, onChange, placeholder = 'Select...', hint, searchable, error, ai }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const cur = opts.find((o) => o.value === value);
  const shown = opts.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="fld">
      <span className="fld-l"><b>{label}{ai && <AiTag />}</b></span>
      <button type="button" className={'fld-btn' + (cur ? '' : ' ph')} onClick={() => { setQ(''); setOpen(true); }}>{cur ? cur.label : placeholder}<ChevronRight size={18} /></button>
      {error ? <span className="fld-e">{error}</span> : hint ? <span className="fld-h">{hint}</span> : null}
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          {(searchable || opts.length > 12) && <input className="input" autoFocus placeholder="Search..." value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 8 }} />}
          <div className="radios">
            {shown.map((o) => (
              <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => { onChange(o.value); setOpen(false); }}>{o.label}<i className="radio" /></button>
            ))}
            {shown.length === 0 && <div className="mini" style={{ padding: 12 }}>Nothing matches “{q}”.</div>}
          </div>
        </Sheet>
      )}
    </div>
  );
}

// Alarm-style time picker: three scroll wheels (hour, minute, AM/PM). value = minutes since midnight.
const ITEM = 44;
function Wheel({ items, index, onIndex }) {
  const ref = useRef(null);
  const t = useRef(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = index * ITEM; }, []); // eslint-disable-line
  const onScroll = () => {
    clearTimeout(t.current);
    t.current = setTimeout(() => {
      const i = Math.max(0, Math.min(items.length - 1, Math.round(ref.current.scrollTop / ITEM)));
      ref.current.scrollTo({ top: i * ITEM, behavior: 'smooth' });
      onIndex(i);
    }, 90);
  };
  return (
    <div className="wheel" ref={ref} onScroll={onScroll}>
      <div style={{ height: ITEM * 2 }} />
      {items.map((l, i) => <div key={l} className={'wheel-i' + (i === index ? ' on' : '')} onClick={() => { ref.current.scrollTo({ top: i * ITEM, behavior: 'smooth' }); onIndex(i); }}>{l}</div>)}
      <div style={{ height: ITEM * 2 }} />
    </div>
  );
}
export function TimePicker({ label, value, onChange, error }) {
  const [open, setOpen] = useState(false);
  const base = value ?? 20 * 60;
  const [h24, setH24] = useState(Math.floor(base / 60));
  const [m, setM] = useState(base % 60);
  const hh = h24 % 12 === 0 ? 12 : h24 % 12;
  const pm = h24 >= 12;
  const fmt = (v) => { const h = Math.floor(v / 60), mi = v % 60; return `${h % 12 === 0 ? 12 : h % 12}:${String(mi).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
  const setHour = (h12) => setH24((pm ? 12 : 0) + (h12 % 12));
  const setAp = (p) => setH24((h24 % 12) + (p ? 12 : 0));
  const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const MINS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
  return (
    <div className="fld">
      <span className="fld-l"><b>{label}</b></span>
      <button type="button" className={'fld-btn' + (value == null ? ' ph' : '')} onClick={() => { const b = value ?? 20 * 60; setH24(Math.floor(b / 60)); setM(b % 60); setOpen(true); }}>{value == null ? 'Set a time' : fmt(value)}<ChevronRight size={18} /></button>
      {error ? <span className="fld-e">{error}</span> : null}
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          <div className="wheels">
            <div className="wheel-band" />
            <Wheel items={HOURS} index={hh - 1} onIndex={(i) => setHour(i + 1)} />
            <div className="wheel-colon">:</div>
            <Wheel items={MINS} index={m} onIndex={setM} />
            <Wheel items={['AM', 'PM']} index={pm ? 1 : 0} onIndex={(i) => setAp(i === 1)} />
          </div>
          <button className="btn btn-accent btn-block" style={{ marginTop: 14, minHeight: 50, borderRadius: 999 }} onClick={() => { onChange(h24 * 60 + m); setOpen(false); }}>Done</button>
        </Sheet>
      )}
    </div>
  );
}

export function Toggle({ label, sub, on, onChange, disabled }) {
  return (
    <button type="button" className="tgl" onClick={() => !disabled && onChange(!on)} aria-pressed={on} disabled={disabled}>
      <span className="grow"><b>{label}</b>{sub && <span>{sub}</span>}</span>
      <span className={'sw' + (on ? ' on' : '')} aria-hidden="true" />
    </button>
  );
}

export function Seg({ value, options, onChange }) {
  return (
    <div className="segx" role="tablist">
      {options.map(([v, l, Icon]) => <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{Icon && <Icon size={16} />}{l}</button>)}
    </div>
  );
}

// Price coach: what similar items on ShopOn sell for. One tap, one request. The range is worked out from real prices; the AI only words the tip.
export function PriceCoach({ getBody, onUse }) {
  const [r, setR] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function ask() {
    setBusy(true); setErr('');
    try { setR(await api.post('/api/sell/price-coach', getBody())); } catch (e) { setErr(e.message); setR(null); } finally { setBusy(false); }
  }
  const rs = (v) => '₹' + Number(v).toLocaleString('en-IN');
  return (
    <div className="pc">
      <button type="button" className="gf-ai" disabled={busy} onClick={ask}>{busy ? 'Checking similar items...' : 'Price coach: what do similar items sell for?'}</button>
      {err && <p className="mini gf-note">{err}</p>}
      {r && !r.enough && <p className="mini gf-note">{r.note}</p>}
      {r && r.enough && (
        <div className="pc-card">
          <div className="pc-range"><span><em>Low</em><b>{rs(r.low)}</b></span><span className="mid"><em>Typical</em><b>{rs(r.mid)}</b></span><span><em>High</em><b>{rs(r.high)}</b></span></div>
          <p>{r.tip}</p>
          <p className="mini">Based on {r.n} {r.basis === 'similar' ? 'similar items' : `items in ${r.category}`} on ShopOn{r.by === 'ai' ? '. Tip worded by AI' : ''}.</p>
          {r.examples?.length > 0 && <p className="mini">e.g. {r.examples.map((x) => `${x.title} ${rs(x.price)}`).join(' · ')}</p>}
          {onUse && <button type="button" className="pc-use" onClick={() => onUse(r.suggested)}>Use {rs(r.suggested)}</button>}
        </div>
      )}
    </div>
  );
}

export function Money({ value, onChange, placeholder, max = 1000000, ...p }) {
  return (
    <div className="money"><span>₹</span><input inputMode="numeric" placeholder={placeholder} value={value ?? ''} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, String(max).length); onChange(d === '' ? null : Math.min(Number(d), max)); }} {...p} /></div>
  );
}

// Upload photos/videos from the gallery or the camera. First item is the main one; reorder and remove.
export function MediaPicker({ media, onChange, max = 10, single, toast, onPhoto }) {
  const [busy, setBusy] = useState(0);
  const pick = useRef(null), cam = useRef(null);
  async function add(files) {
    const list = [...files].slice(0, single ? 1 : max - media.length);
    if (!list.length) return;
    setBusy(list.length);
    const firstImg = list.find((x) => x.type.startsWith('image/'));
    if (firstImg && onPhoto) onPhoto(firstImg); // lets the caller ask the AI about the photo while the upload runs
    const out = [];
    for (const f of list) {
      try { out.push((await uploadMedia(f)).url); } catch (e) { toast(e.message); }
      setBusy((n) => n - 1);
    }
    onChange(single ? out.slice(0, 1) : [...media, ...out]);
  }
  const move = (i, d) => { const m = [...media]; const j = i + d; if (j < 0 || j >= m.length) return; [m[i], m[j]] = [m[j], m[i]]; onChange(m); };
  const main = (i) => { const m = [...media]; const [x] = m.splice(i, 1); m.unshift(x); onChange(m); };
  const full = single ? media.length >= 1 : media.length >= max;
  return (
    <div>
      <div className="mp-actions">
        <button className="btn btn-accent" disabled={full || busy > 0} onClick={() => pick.current.click()}><Upload size={18} />{single ? 'Choose photo or video' : 'Upload photos & videos'}</button>
        <button className="btn btn-ghost" disabled={full || busy > 0} onClick={() => cam.current.click()}><Camera size={18} />Take photo</button>
      </div>
      <input ref={pick} type="file" accept="image/*,video/*" multiple={!single} hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <div className="mp-grid">
        {media.map((u, i) => (
          <div key={u} className={'mp-tile' + (i === 0 ? ' main' : '')}>
            {isVideo(u) ? <video src={mediaUrl(u)} muted playsInline /> : <img src={mediaUrl(u)} alt="" />}
            {i === 0 && !single && <span className="mp-badge"><Star size={12} fill="currentColor" strokeWidth={0} />Main</span>}
            <div className="mp-ctl">
              {!single && i > 0 && <button onClick={() => main(i)} aria-label="Make main"><Star size={15} /></button>}
              {!single && i > 0 && <button onClick={() => move(i, -1)} aria-label="Move earlier"><ChevronLeft size={15} /></button>}
              {!single && i < media.length - 1 && <button onClick={() => move(i, 1)} aria-label="Move later"><ChevronRight size={15} /></button>}
              <button onClick={() => onChange(media.filter((x) => x !== u))} aria-label="Remove"><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
        {Array.from({ length: busy }, (_, i) => <div key={'b' + i} className="mp-tile sk" />)}
        {media.length === 0 && busy === 0 && <div className="mp-empty">No media yet</div>}
      </div>
    </div>
  );
}

export function SummaryRow({ label, value, onEdit }) {
  return (
    <div className="srow"><span>{label}</span><b>{value || '—'}</b>{onEdit && <button onClick={onEdit}>Edit</button>}</div>
  );
}

export function Problems({ list, stepNames, go }) {
  if (!list.length) return <div className="okbox"><Check size={18} />Everything looks good.</div>;
  return (
    <div className="probs">
      <b>Fix these first</b>
      {list.map((p, i) => <div key={i}><span>{p.text}</span><button onClick={() => go(p.step)}>Go to {stepNames[p.step]}<ChevronRight size={14} /></button></div>)}
    </div>
  );
}

export const AddBtn = ({ children, ...p }) => <button className="btn btn-ghost btn-block" {...p}><Plus size={18} />{children}</button>;
export { ArrowRight };
