import { useEffect, useMemo, useState } from 'react';
import { ArrowUp, ArrowDown, X, Plus, Check } from 'lucide-react';
import { api, mediaUrl } from '../../api.js';
import { Sheet, money } from '../../ui.jsx';
import { Wizard, Field, Choice, Toggle, MediaPicker, SummaryRow, Problems, isVideo } from './kit.jsx';
import ListingWizard from './ListingWizard.jsx';

const STEPS = ['Details', 'Date & time', 'Products', 'Settings', 'Review'];
const REPEATS = [{ value: 'none', label: 'Does not repeat' }, { value: 'daily', label: 'Every day (7 shows)' }, { value: 'weekly', label: 'Every week (4 shows)' }];
const durLabel = (m) => (m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : m === 90 ? '1 hour 30 min' : `${m / 60} hours`);
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 360].map((m) => ({ value: m, label: durLabel(m) }));
const VIS = [{ value: 'public', label: 'Public. Anyone can find and follow it' }, { value: 'unlisted', label: 'Unlisted. Only people with the link' }];
const TIMES = Array.from({ length: 96 }, (_, i) => { const h = Math.floor(i / 4), m = (i % 4) * 15; return { value: h * 60 + m, label: new Date(2000, 0, 1, h, m).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toUpperCase() }; });
const FMT = { auction: 'Auction', buy_now: 'Buy It Now', giveaway: 'Giveaway' };

const pad = (n) => String(n).padStart(2, '0');
const toDateStr = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const startMs = (dateStr, mins) => { if (!dateStr || mins == null) return null; const [y, m, d] = dateStr.split('-').map(Number); return new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60).getTime(); };
const nice = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

const BLANK = { title: '', description: '', category: '', thumbnail: null, tags: [], date: '', time: null, repeat: 'none', durationMin: 60, shippingId: null, combined: false, notes: '', visibility: 'public', itemIds: [] };

function problems(f, n) {
  const p = [];
  const at = startMs(f.date, f.time);
  if (f.title.trim().length < 3) p.push({ step: 0, text: 'Add a show title (3 to 80 characters).' });
  if (!f.category) p.push({ step: 0, text: 'Choose a category.' });
  if (!f.thumbnail) p.push({ step: 0, text: 'Add a thumbnail photo or video.' });
  if (!at) p.push({ step: 1, text: 'Pick a date and start time.' });
  else if (at < Date.now() + 5 * 60_000) p.push({ step: 1, text: 'The start time must be at least 5 minutes from now.' });
  if (n < 1) p.push({ step: 2, text: 'Add at least one product.' });
  if (f.shippingId == null) p.push({ step: 3, text: 'Choose a default shipping profile.' });
  return p;
}

// Schedule a Show: Details, Date & time, Products, Settings, Review. Saves as a draft until you schedule it.
export default function ShowWizard({ id, onClose, onDone, toast }) {
  const [f, setF] = useState(BLANK);
  const [sid, setSid] = useState(id || null);
  const [opts, setOpts] = useState(null);
  const [inv, setInv] = useState(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leave, setLeave] = useState(false);
  const [tag, setTag] = useState('');
  const [q, setQ] = useState('');
  const [newListing, setNewListing] = useState(false);
  const set = (patch) => { setF((x) => ({ ...x, ...patch })); setDirty(true); };

  const loadInv = () => api.get('/api/listings?status=published').then((r) => setInv(r.listings)).catch((e) => toast(e.message));
  useEffect(() => {
    api.get('/api/sell/options').then(setOpts).catch((e) => toast(e.message));
    loadInv();
    if (id) api.get(`/api/shows/${id}`).then((s) => setF({ ...BLANK, ...s, date: s.startsAt ? toDateStr(s.startsAt) : '', time: s.startsAt ? new Date(s.startsAt).getHours() * 60 + new Date(s.startsAt).getMinutes() : null, itemIds: s.items.map((i) => i.id) })).catch((e) => toast(e.message));
  }, [id, toast]);

  const byId = useMemo(() => Object.fromEntries((inv || []).map((l) => [l.id, l])), [inv]);
  const chosen = f.itemIds.map((i) => byId[i]).filter(Boolean);
  const lineup = { auction: chosen.filter((l) => l.format === 'auction').length, buy_now: chosen.filter((l) => l.format === 'buy_now').length, giveaway: chosen.filter((l) => l.format === 'giveaway').length };
  const probs = useMemo(() => problems(f, chosen.length), [f, chosen.length]);
  const at = startMs(f.date, f.time);
  const profile = opts?.profiles.find((p) => p.id === f.shippingId);

  const body = () => ({ ...f, startsAt: at, itemIds: inv ? chosen.map((l) => l.id) : f.itemIds });
  async function save(quiet) {
    const s = sid ? await api.put(`/api/shows/${sid}`, body()) : await api.post('/api/shows', body());
    setSid(s.id); setDirty(false);
    if (!quiet) toast('Draft saved');
    return s.id;
  }
  async function draftAndClose() { setBusy(true); try { await save(); onDone(); } catch (e) { toast(e.message); } finally { setBusy(false); } }
  async function schedule() {
    setBusy(true);
    try {
      const idNow = await save(true);
      const r = await api.post(`/api/shows/${idNow}/schedule`);
      toast(r.created > 1 ? `Scheduled. ${r.created} shows created.` : 'Show scheduled');
      onDone();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  }
  const toggleItem = (lid) => set({ itemIds: f.itemIds.includes(lid) ? f.itemIds.filter((x) => x !== lid) : [...f.itemIds, lid] });
  const moveItem = (i, d) => { const a = [...f.itemIds]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set({ itemIds: a }); };
  const addTag = (t) => { const v = t.trim().replace(/^#/, '').slice(0, 24); if (!v || f.tags.length >= 3 || f.tags.some((x) => x.toLowerCase() === v.toLowerCase())) return; set({ tags: [...f.tags, v] }); setTag(''); };
  const close = () => (dirty ? setLeave(true) : onDone());
  const err = (s, re) => probs.find((p) => p.step === s && re.test(p.text))?.text;
  const shownInv = (inv || []).filter((l) => !q || `${l.title} ${l.category}`.toLowerCase().includes(q.toLowerCase()));
  const minDate = toDateStr(Date.now());

  if (newListing) return <ListingWizard toast={toast} onClose={() => setNewListing(false)} onDone={async (l) => { await loadInv(); set({ itemIds: [...f.itemIds, l.id] }); setNewListing(false); }} />;

  return (
    <Wizard title={sid ? 'Edit show' : 'Schedule a show'} steps={STEPS} step={step} onStep={setStep} onClose={close} onBack={() => setStep(step - 1)}
      secondary={<button className="btn btn-ghost" disabled={busy} onClick={draftAndClose}>Save draft</button>}
      primary={step < 4 ? <button className="btn btn-accent" onClick={() => setStep(step + 1)}>Next</button>
        : <button className="btn btn-accent" disabled={busy || probs.length > 0} onClick={schedule}>{busy ? 'Scheduling...' : 'Schedule show'}</button>}>
      {!opts ? <div className="empty">Loading...</div> : (
        <>
          {step === 0 && (
            <>
              <h1 className="wz-h">Show details</h1>
              <Field label="Show title" right={`${f.title.length}/80`}><input className="input" maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Friday Night Grails" /></Field>
              <Field label="Description" hint="What will be sold, starting prices, giveaways, shipping notes."><textarea className="input" rows={4} maxLength={1000} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
              <Choice label="Category" value={f.category} options={opts.categories} onChange={(category) => set({ category })} searchable placeholder="Choose a category" />
              <div className="fld"><span className="fld-l"><b>Thumbnail</b></span>
                <MediaPicker single media={f.thumbnail ? [f.thumbnail] : []} onChange={(m) => set({ thumbnail: m[0] || null })} toast={toast} />
                <span className="fld-h">Shown on your show card. Keep the subject inside the frame.</span>
              </div>
              <div className="fld"><span className="fld-l"><b>Tags</b><em>{f.tags.length}/3</em></span>
                <div className="tagrow">
                  <input className="input" value={tag} maxLength={24} placeholder="Add a tag" onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(tag); } }} />
                  <button className="btn btn-ghost" disabled={!tag.trim() || f.tags.length >= 3} onClick={() => addTag(tag)}>Add</button>
                </div>
                <div className="chips2">
                  {f.tags.map((t) => <button key={t} className="on" onClick={() => set({ tags: f.tags.filter((x) => x !== t) })}>#{t}<X size={13} /></button>)}
                  {opts.tags.filter((t) => !f.tags.includes(t)).map((t) => <button key={t} disabled={f.tags.length >= 3} onClick={() => addTag(t)}>{t}</button>)}
                </div>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h1 className="wz-h">Date and time</h1>
              <div className="two">
                <Field label="Date" error={err(1, /date/i)}><input className="input" type="date" min={minDate} value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
                <Choice label="Start time" value={f.time} options={TIMES} onChange={(time) => set({ time })} placeholder="Pick a time" />
              </div>
              {at ? <div className={'note' + (at < Date.now() + 5 * 60_000 ? ' bad' : '')}>{nice(at)} · {tz}{at < Date.now() + 5 * 60_000 ? '. Pick a time at least 5 minutes from now.' : ''}</div> : null}
              <Choice label="Repeat show" value={f.repeat} options={REPEATS} onChange={(repeat) => set({ repeat })} hint="Repeating creates separate shows you can edit or cancel one at a time." />
              <Choice label="Estimated duration" value={f.durationMin} options={DURATIONS} onChange={(durationMin) => set({ durationMin })} />
            </>
          )}
          {step === 2 && (
            <>
              <h1 className="wz-h">Products</h1>
              <div className="lineup"><b>{chosen.length} in lineup</b><span>{lineup.auction} auction</span><span>{lineup.buy_now} Buy It Now</span><span>{lineup.giveaway} giveaway</span></div>
              {chosen.length === 0 ? <div className="dashed">No products yet. Pick from your inventory below or create a new listing.</div> : (
                <div className="lots">
                  {chosen.map((l, i) => (
                    <div key={l.id} className="wlot">
                      <span className="wlot-n">#{i + 1}</span>
                      <span className="wlot-img">{l.media[0] && !isVideo(l.media[0]) ? <img src={mediaUrl(l.media[0])} alt="" /> : null}</span>
                      <span className="grow"><b>{l.title}</b><em>{FMT[l.format]}{l.price ? ` · ${money(l.price)}` : ''} · Qty {l.quantity}</em></span>
                      <button aria-label="Move up" disabled={i === 0} onClick={() => moveItem(i, -1)}><ArrowUp size={16} /></button>
                      <button aria-label="Move down" disabled={i === chosen.length - 1} onClick={() => moveItem(i, 1)}><ArrowDown size={16} /></button>
                      <button aria-label="Remove" onClick={() => toggleItem(l.id)}><X size={16} /></button>
                    </div>
                  ))}
                </div>
              )}
              <button className="btn btn-accent btn-block" style={{ margin: '14px 0 6px' }} onClick={() => setNewListing(true)}><Plus size={18} />Create a new listing</button>
              <div className="wz-sub">Add from your inventory</div>
              {inv && inv.length > 5 && <input className="input" placeholder="Search your inventory" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 8 }} />}
              {!inv ? <div className="mini">Loading...</div> : inv.length === 0 ? <div className="dashed">Your inventory is empty. Create your first listing above.</div> : (
                <div className="invlist">
                  {shownInv.map((l) => {
                    const on = f.itemIds.includes(l.id);
                    return (
                      <button key={l.id} className={on ? 'on' : ''} onClick={() => toggleItem(l.id)} aria-pressed={on}>
                        <span className="wlot-img">{l.media[0] && !isVideo(l.media[0]) ? <img src={mediaUrl(l.media[0])} alt="" /> : null}</span>
                        <span className="grow"><b>{l.title}</b><em>{FMT[l.format]}{l.price ? ` · ${money(l.price)}` : ''} · Qty {l.quantity}{l.shows ? ` · in ${l.shows} show${l.shows > 1 ? 's' : ''}` : ''}</em></span>
                        <i className="chk">{on && <Check size={16} strokeWidth={3} />}</i>
                      </button>
                    );
                  })}
                  {shownInv.length === 0 && <div className="mini">Nothing matches “{q}”.</div>}
                </div>
              )}
            </>
          )}
          {step === 3 && (
            <>
              <h1 className="wz-h">Shipping and settings</h1>
              <Choice label="Default shipping profile" value={f.shippingId} options={opts.profiles.map((p) => ({ value: p.id, label: p.label }))} onChange={(shippingId) => set({ shippingId })} placeholder="Choose a profile" hint="Used for items in this show." />
              <Toggle label="Combined shipping" sub="Buyers who win several items pay one combined shipping charge." on={f.combined} onChange={(combined) => set({ combined })} />
              <Field label="Show notes" hint="Buyers see these on your show page."><textarea className="input" rows={3} maxLength={1000} value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="e.g. ₹1 starts, giveaway every 10 lots, combined shipping" /></Field>
              <Choice label="Visibility" value={f.visibility} options={VIS} onChange={(visibility) => set({ visibility })} />
            </>
          )}
          {step === 4 && (
            <>
              <h1 className="wz-h">Review and schedule</h1>
              <div className="rv-card">
                <div className="rv-thumb">{f.thumbnail ? (isVideo(f.thumbnail) ? <video src={mediaUrl(f.thumbnail)} muted /> : <img src={mediaUrl(f.thumbnail)} alt="" />) : <span>No thumbnail</span>}</div>
                <div><b>{f.title || 'Untitled show'}</b><span>{f.category || 'No category'}{at ? ` · ${nice(at)}` : ''}</span><em>{chosen.length} product{chosen.length === 1 ? '' : 's'}{f.tags.length ? ` · ${f.tags.map((t) => '#' + t).join(' ')}` : ''}</em></div>
              </div>
              <div className="srows">
                <SummaryRow label="Title" value={f.title} onEdit={() => setStep(0)} />
                <SummaryRow label="Category" value={f.category} onEdit={() => setStep(0)} />
                <SummaryRow label="When" value={at ? `${nice(at)} (${tz})` : ''} onEdit={() => setStep(1)} />
                <SummaryRow label="Repeat" value={REPEATS.find((r) => r.value === f.repeat)?.label} onEdit={() => setStep(1)} />
                <SummaryRow label="Products" value={`${chosen.length} (${lineup.auction} auction, ${lineup.buy_now} Buy It Now, ${lineup.giveaway} giveaway)`} onEdit={() => setStep(2)} />
                <SummaryRow label="Shipping" value={profile?.label} onEdit={() => setStep(3)} />
                <SummaryRow label="Visibility" value={VIS.find((v) => v.value === f.visibility)?.label.split('.')[0]} onEdit={() => setStep(3)} />
              </div>
              <Problems list={probs} stepNames={STEPS} go={setStep} />
            </>
          )}
        </>
      )}
      {leave && (
        <Sheet title="Leave without saving?" onClose={() => setLeave(false)} footer={<><button className="btn btn-ghost" onClick={onDone}>Discard</button><button className="btn btn-accent" disabled={busy} onClick={draftAndClose}>Save draft</button></>}>
          <p className="wz-p" style={{ margin: 0 }}>You have changes that aren't saved yet.</p>
        </Sheet>
      )}
    </Wizard>
  );
}
