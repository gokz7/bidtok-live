import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, Check, Plus, Camera, Upload, Star, ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import { uploadMedia, mediaUrl } from '../../api.js';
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

export function Field({ label, hint, right, children, error }) {
  return (
    <label className="fld">
      <span className="fld-l"><b>{label}</b>{right && <em>{right}</em>}</span>
      {children}
      {error ? <span className="fld-e">{error}</span> : hint ? <span className="fld-h">{hint}</span> : null}
    </label>
  );
}

// A dropdown that opens a roomy sheet (easy to tap on a phone). Searchable when the list is long.
export function Choice({ label, value, options, onChange, placeholder = 'Select...', hint, searchable, error }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const cur = opts.find((o) => o.value === value);
  const shown = opts.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="fld">
      <span className="fld-l"><b>{label}</b></span>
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

export function Money({ value, onChange, placeholder, max = 1000000, ...p }) {
  return (
    <div className="money"><span>₹</span><input inputMode="numeric" placeholder={placeholder} value={value ?? ''} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, String(max).length); onChange(d === '' ? null : Math.min(Number(d), max)); }} {...p} /></div>
  );
}

// Upload photos/videos from the gallery or the camera. First item is the main one; reorder and remove.
export function MediaPicker({ media, onChange, max = 10, single, toast }) {
  const [busy, setBusy] = useState(0);
  const pick = useRef(null), cam = useRef(null);
  async function add(files) {
    const list = [...files].slice(0, single ? 1 : max - media.length);
    if (!list.length) return;
    setBusy(list.length);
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
