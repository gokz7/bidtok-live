import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Globe, Pencil, Plus, ImagePlus, X, CircleCheck, CircleAlert, Loader } from 'lucide-react';
import { api, uploadMedia, mediaUrl } from '../../api.js';
import { PageHead, money } from '../../ui.jsx';
import { AvatarFace, AVATARS, LANG_LIST } from '../../AiHost.jsx';

// Import products from the seller's own website: prove the site is theirs, check and edit the list, then list them all.
const PAGE = 40;

export default function ImportSite({ onBack, onDone, toast }) {
  const [opts, setOpts] = useState(null);
  const [step, setStep] = useState('start'); // start | preview | running
  const [url, setUrl] = useState('');
  const [ver, setVer] = useState(null); // { host, verified, required, tag }
  const [busy, setBusy] = useState('');
  const [pv, setPv] = useState(null); // preview from the server
  const [items, setItems] = useState([]);
  const [rate, setRate] = useState('');
  const [condition, setCondition] = useState('New');
  const [shipping, setShipping] = useState('');
  const [q, setQ] = useState('');
  const [show, setShow] = useState(PAGE);
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const [job, setJob] = useState(null);
  const [aiOn, setAiOn] = useState(false);
  const [avatar, setAvatar] = useState('priya');
  const [langs, setLangs] = useState(['en']);
  const [pit, setPit] = useState(null); // pitches to review after listing
  const [pitMsg, setPitMsg] = useState('');
  const manualId = useRef(0);

  useEffect(() => {
    api.get('/api/sell/options').then((o) => { setOpts(o); setShipping(o.profiles[0]?.id || ''); }).catch((e) => toast(e.message));
    api.get('/api/sell/import/latest').then((r) => { if (r.job && r.job.status === 'running') { setJob(r.job); setStep('running'); } }).catch(() => {});
  }, [toast]);

  useEffect(() => {
    if (step !== 'running' || !job) return undefined;
    if (job.status === 'done') return undefined;
    const t = setInterval(() => api.get(`/api/sell/import/${job.id}`).then(setJob).catch(() => {}), 1500);
    return () => clearInterval(t);
  }, [step, job]);

  const cur = pv?.currency && pv.currency !== 'INR' ? pv.currency : null;
  const rateNum = cur ? Number(rate) : 1;
  const rateOk = !cur || (Number.isFinite(rateNum) && rateNum > 0);

  const priceOf = (it) => (it.e.price !== undefined ? (it.e.price === '' ? null : Number(it.e.price)) : it.price && rateOk ? Math.round(it.price * rateNum) : null);
  const view = (it) => ({
    title: it.e.title ?? it.title, description: it.e.description ?? it.description, price: priceOf(it), category: it.e.category ?? it.category ?? '', quantity: Number(it.e.quantity ?? it.quantity) || 5,
  });
  const problem = (it) => {
    const v = view(it);
    if (it.already) return 'Already imported before';
    if ((v.title || '').trim().length < 3) return 'Needs a title';
    if ((v.description || '').trim().length < 10) return 'Needs a description (10+ characters)';
    if (!(v.price >= 1)) return cur && !rateOk ? `Set the ${cur} to ₹ rate above` : 'Needs a price in ₹';
    if (v.price > 1_000_000) return 'Price is too high';
    if (!v.category) return 'Pick a category';
    if (it.manual ? !it.media.length : !it.keep.length) return 'Needs a photo';
    return '';
  };
  const upd = (id, patch) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...patch, edited: true } : x)));
  const edit = (id, patch) => setItems((l) => l.map((x) => (x.id === id ? { ...x, e: { ...x.e, ...patch }, edited: true } : x)));

  async function check(doCheck) {
    setBusy('verify'); setMsg('');
    try { setVer(await api.post('/api/sell/import/verify', { url, check: doCheck })); if (doCheck) toast('Website verified'); } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  }
  async function fetchProducts() {
    setBusy('fetch'); setMsg('');
    try {
      const r = await api.post('/api/sell/import/fetch', { url });
      setPv(r); setShow(PAGE); setOpen(null);
      setItems(r.items.map((x) => ({ ...x, sel: false, e: {}, keep: x.images.map((_, i) => i), manual: false })));
      setStep('preview');
    } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  }
  function addManual() {
    const id = 'm' + ++manualId.current;
    setItems((l) => [{ id, manual: true, sel: true, title: '', description: '', price: null, currency: null, images: [], media: [], category: null, quantity: 5, e: {}, keep: [], edited: false }, ...l]);
    setOpen(id); setQ('');
  }
  async function addPhoto(it, file) {
    if (!file) return;
    try { const r = await uploadMedia(file); upd(it.id, { media: [...it.media, r.url].slice(0, 3) }); } catch (e) { toast(e.message); }
  }
  async function start() {
    const picked = items.filter((x) => x.sel);
    if (!picked.length) { setMsg('Tick at least one product.'); return; }
    const bad = picked.find((x) => problem(x));
    if (bad) { setMsg(`"${view(bad).title || 'New product'}": ${problem(bad)}.`); setOpen(bad.id); setQ(''); return; }
    setBusy('start'); setMsg('');
    try {
      const body = {
        condition, shippingId: Number(shipping),
        items: picked.filter((x) => !x.manual).map((x) => {
          const v = view(x);
          return { id: x.id, sel: true, price: v.price, category: v.category, quantity: v.quantity, keep: x.keep, ...(x.e.title !== undefined ? { title: v.title } : {}), ...(x.e.description !== undefined ? { description: v.description } : {}) };
        }),
        manual: picked.filter((x) => x.manual).map((x) => ({ ...view(x), media: x.media })),
        ...(aiOn ? { aiHost: { avatar, langs } } : {}),
      };
      setJob(await api.post(`/api/sell/import/${pv.jobId}/start`, body)); setStep('running');
    } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  }

  async function openPitches() {
    setBusy('pitch'); setPitMsg('');
    try { const r = await api.get(`/api/sell/import/${job.id}/pitches`); setPit(r.items); setStep('pitches'); } catch (e) { toast(e.message); } finally { setBusy(''); }
  }
  const setPitchText = (id, lang, text) => setPit((l) => l.map((x) => (x.auctionId === id ? { ...x, pitch: { ...x.pitch, [lang]: text }, touched: true } : x)));
  async function savePitches() {
    setBusy('pitch'); setPitMsg('');
    try {
      const r = await api.post(`/api/sell/import/${job.id}/pitches`, { items: pit.map((x) => ({ auctionId: x.auctionId, enabled: x.enabled, ...(x.touched ? { pitch: x.pitch } : {}) })) });
      if (r.failed.length) { setPitMsg(r.failed.map((f) => `${f.title || 'A product'}: ${f.error}`).join(' ')); toast(`${r.saved} saved. ${r.failed.length} need a fix.`); } else { toast(`${r.saved} AI host${r.saved === 1 ? '' : 's'} saved`); onDone(); }
    } catch (e) { setPitMsg(e.message); } finally { setBusy(''); }
  }

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return items.filter((x) => !k || view(x).title.toLowerCase().includes(k));
  }, [items, q, rate]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = items.filter((x) => !problem(x));
  const nSel = items.filter((x) => x.sel).length;

  // ---------- review the AI pitches
  if (step === 'pitches' && pit) {
    const nOn = pit.filter((x) => x.enabled).length;
    return (
      <div className="app flush">
        <PageHead title="AI avatar pitches" onBack={() => setStep('running')} />
        <div className="hub-body">
          <p className="mini">Read each pitch and switch on the ones you like. Switched-on products show the avatar to viewers with an "AI HOST" tag. Nothing is spoken until you switch it on.</p>
          <div className="imp-links"><button onClick={() => setPit((l) => l.map((x) => ({ ...x, enabled: true })))}>Switch all on</button><button onClick={() => setPit((l) => l.map((x) => ({ ...x, enabled: false })))}>All off</button></div>
          {pit.map((x) => (
            <div className="imp-row" key={x.auctionId}>
              <div className="imp-top">
                <span className="imp-th" style={{ background: 'none' }}><AvatarFace id={x.avatar} size={52} /></span>
                <div className="grow">
                  <b>{x.title}</b>
                  <div className="imp-chips"><span className="chip">{x.by === 'ai' ? 'Written by AI' : 'Plain pitch from the details'}</span></div>
                </div>
                <label className="imp-sw"><input type="checkbox" checked={x.enabled} onChange={(e) => setPit((l) => l.map((y) => (y.auctionId === x.auctionId ? { ...y, enabled: e.target.checked } : y)))} aria-label={`AI host on for ${x.title}`} /><span>{x.enabled ? 'On' : 'Off'}</span></label>
              </div>
              {Object.keys(x.pitch).map((l) => (
                <div key={l}>
                  <label className="label" htmlFor={`pt${x.auctionId}${l}`}>{LANG_LIST.find((z) => z[0] === l)?.[1] || l}</label>
                  <textarea id={`pt${x.auctionId}${l}`} className="input" rows={3} maxLength={1200} value={x.pitch[l]} onChange={(e) => setPitchText(x.auctionId, l, e.target.value)} />
                </div>
              ))}
            </div>
          ))}
          <p className="imp-err" aria-live="polite" aria-atomic="true">{pitMsg}</p>
          <div className="imp-foot"><button className="btn btn-accent btn-block" disabled={busy === 'pitch'} onClick={savePitches}>{busy === 'pitch' ? 'Saving...' : `Save, ${nOn} AI host${nOn === 1 ? '' : 's'} on`}</button></div>
        </div>
      </div>
    );
  }

  // ---------- running / done
  if (step === 'running' && job) {
    const done = job.ok + job.failed;
    return (
      <div className="app flush">
        <PageHead title="Importing products" onBack={onBack} />
        <div className="hub-body">
          <div className="imp-bar"><div style={{ width: `${job.total ? Math.round((done / job.total) * 100) : 0}%` }} /></div>
          <p className="mini" aria-live="polite">{job.status === 'done' ? `Done. ${job.ok} of ${job.total} listed as separate products.` : `Listing ${done} of ${job.total}. You can leave this screen. It keeps going.`}</p>
          {job.items.map((x) => (
            <div className="imp-res" key={x.id}>
              {x.status === 'ok' ? <CircleCheck size={18} className="imp-s-ok" /> : x.status === 'fail' ? <CircleAlert size={18} className="imp-s-bad" /> : <Loader size={18} className="imp-s-mut" />}
              <span className="grow">{x.title}</span>
              <em className={x.status === 'fail' ? 'imp-s-bad' : ''}>{x.status === 'ok' ? 'Listed' : x.status === 'fail' ? x.reason : 'Waiting'}</em>
            </div>
          ))}
          {job.status === 'done' && (
            <>
              {job.ai && job.ok > 0 && <button className="btn btn-accent btn-block" style={{ marginTop: 14 }} disabled={busy === 'pitch'} onClick={openPitches}>{busy === 'pitch' ? 'Opening...' : `Review AI avatar pitches (${job.ok})`}</button>}
              <button className={'btn btn-block ' + (job.ai && job.ok > 0 ? 'btn-ghost' : 'btn-accent')} style={{ marginTop: job.ai && job.ok > 0 ? 8 : 14 }} onClick={onDone}>View my products</button>
              <button className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={() => { setStep('start'); setJob(null); setPv(null); setItems([]); }}>Import more</button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------- preview
  if (step === 'preview' && pv) {
    return (
      <div className="app flush">
        <PageHead title="Check your products" onBack={() => setStep('start')} />
        <div className="hub-body">
          <p className="mini"><b>{pv.total}</b> products found on {pv.host} ({pv.platform}).{pv.truncated ? ` Showing the first ${pv.limit}. Run the import again for more.` : ''}</p>
          {cur && (
            <div className="imp-card">
              <label className="label" style={{ marginTop: 0 }} htmlFor="imp-rate">Prices on this site are in {cur}. 1 {cur} = ₹</label>
              <input id="imp-rate" className="input" inputMode="decimal" placeholder="e.g. 83" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9.]/g, '').slice(0, 8))} />
              <p className="mini">You set the rate. We do not guess it. You can still change any price below.</p>
            </div>
          )}
          {!pv.currency && <p className="imp-warn">We could not tell which currency this site uses. We assumed ₹, so check the prices.</p>}
          <div className="imp-two">
            <div><label className="label" htmlFor="imp-cond">Condition (all products)</label>
              <select id="imp-cond" className="input" value={condition} onChange={(e) => setCondition(e.target.value)}>{opts?.conditions.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div><label className="label" htmlFor="imp-ship">Shipping (all products)</label>
              <select id="imp-ship" className="input" value={shipping} onChange={(e) => setShipping(e.target.value)}>{opts?.profiles.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
          </div>
          <input className="input" style={{ marginTop: 12 }} placeholder="Search these products" aria-label="Search these products" value={q} onChange={(e) => { setQ(e.target.value); setShow(PAGE); }} />
          <div className="imp-links">
            <button onClick={() => setItems((l) => l.map((x) => ({ ...x, sel: !problem(x) })))}>Select all ready ({ready.length})</button>
            <button onClick={() => setItems((l) => l.map((x) => ({ ...x, sel: false })))}>Clear</button>
          </div>
          {shown.slice(0, show).map((it) => {
            const v = view(it), p = problem(it), isOpen = open === it.id;
            const img = it.manual ? it.media[0] : it.images[it.keep[0]];
            return (
              <div className="imp-row" key={it.id}>
                <div className="imp-top">
                  <button className={'imp-ck' + (it.sel ? ' on' : '')} role="checkbox" aria-checked={it.sel} aria-label={`Include ${v.title || 'new product'}`} onClick={() => setItems((l) => l.map((x) => (x.id === it.id ? { ...x, sel: !x.sel } : x)))}>{it.sel && <Check size={14} />}</button>
                  <span className="imp-th">{img ? <img src={it.manual ? mediaUrl(img) : img} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Globe size={20} />}</span>
                  <div className="grow">
                    <b>{v.title || 'New product'}</b>
                    <em className="imp-ds">{v.description || 'No description yet'}</em>
                    <div className="imp-chips">
                      <span className="imp-pr">{v.price >= 1 ? money(v.price) : '₹ ?'}</span>
                      <span className="chip">{v.category || 'No category'}</span>
                      <span className="chip">Stock {v.quantity}</span>
                      {it.manual && <span className="chip">Added by you</span>}
                      {it.edited && !it.manual && <span className="chip">Edited</span>}
                      {!it.inStock && !it.manual && <span className="chip">Out of stock on site</span>}
                      <button className="imp-lk" onClick={() => setOpen(isOpen ? null : it.id)}><Pencil size={12} /> {isOpen ? 'Close' : 'Edit'}</button>
                    </div>
                    {p && <p className="imp-warn" style={{ margin: '4px 0 0' }}>{p}</p>}
                  </div>
                </div>
                {isOpen && (
                  <div className="imp-ed">
                    <label className="label" htmlFor={`t${it.id}`}>Title</label>
                    <input id={`t${it.id}`} className="input" maxLength={80} value={v.title} onChange={(e) => (it.manual ? upd(it.id, { title: e.target.value }) : edit(it.id, { title: e.target.value }))} />
                    <label className="label" htmlFor={`d${it.id}`}>Description</label>
                    <textarea id={`d${it.id}`} className="input" rows={4} maxLength={1000} value={v.description} onChange={(e) => (it.manual ? upd(it.id, { description: e.target.value }) : edit(it.id, { description: e.target.value }))} />
                    <div className="imp-two">
                      <div><label className="label" htmlFor={`p${it.id}`}>Price (₹)</label>
                        <input id={`p${it.id}`} className="input" inputMode="numeric" value={v.price ?? ''} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 7); (it.manual ? upd(it.id, { e: { ...it.e, price: d } }) : edit(it.id, { price: d })); }} /></div>
                      <div><label className="label" htmlFor={`q${it.id}`}>Stock</label>
                        <input id={`q${it.id}`} className="input" inputMode="numeric" value={v.quantity} onChange={(e) => edit(it.id, { quantity: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></div>
                    </div>
                    <label className="label" htmlFor={`c${it.id}`}>Category</label>
                    <select id={`c${it.id}`} className="input" value={v.category} onChange={(e) => edit(it.id, { category: e.target.value })}><option value="">Pick a category</option>{opts?.categories.map((c) => <option key={c}>{c}</option>)}</select>
                    <label className="label">Photos (up to 3)</label>
                    <div className="imp-photos">
                      {(it.manual ? it.media : it.images).map((u, i) => {
                        if (!it.manual && !it.keep.includes(i)) return null;
                        return (
                          <span className="imp-ph" key={u + i}>
                            <img src={it.manual ? mediaUrl(u) : u} alt={`Photo ${i + 1}`} referrerPolicy="no-referrer" />
                            <button aria-label={`Remove photo ${i + 1}`} onClick={() => (it.manual ? upd(it.id, { media: it.media.filter((_, j) => j !== i) }) : upd(it.id, { keep: it.keep.filter((k) => k !== i) }))}><X size={12} /></button>
                          </span>
                        );
                      })}
                      {it.manual && it.media.length < 3 && (
                        <label className="imp-add"><ImagePlus size={20} /><input type="file" accept="image/*" hidden onChange={(e) => { addPhoto(it, e.target.files?.[0]); e.target.value = ''; }} /></label>
                      )}
                    </div>
                    {!it.manual && it.images.length > it.keep.length && <button className="imp-lk" onClick={() => upd(it.id, { keep: it.images.map((_, i) => i) })}>Bring back removed photos</button>}
                    <button className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => setOpen(null)}>Done</button>
                  </div>
                )}
              </div>
            );
          })}
          {shown.length > show && <button className="btn btn-ghost btn-block" onClick={() => setShow((n) => n + PAGE)}>Show more ({shown.length - show} left)</button>}
          {shown.length === 0 && <p className="mini">No products match.</p>}
          <button className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={addManual}><Plus size={16} /> Add a product myself</button>
          <div className="imp-card">
            <label className="imp-chk"><input type="checkbox" checked={aiOn} onChange={(e) => setAiOn(e.target.checked)} /> <b>Also sell these with an AI avatar host</b></label>
            <p className="mini">Each product gets an animated avatar that presents it in its live room and answers buyers&apos; questions. Viewers see an &quot;AI HOST&quot; tag. After listing, you read each pitch and switch it on.</p>
            {aiOn && (
              <>
                <label className="label">Avatar</label>
                <div className="imp-avs">
                  {AVATARS.map((a) => <button key={a.id} className={avatar === a.id ? 'on' : ''} aria-pressed={avatar === a.id} onClick={() => setAvatar(a.id)}><AvatarFace id={a.id} size={46} /><span>{a.name}</span></button>)}
                </div>
                <label className="label">Languages (up to 3)</label>
                <div className="imp-chips">
                  {LANG_LIST.map(([k, n]) => <button key={k} className={'imp-lang' + (langs.includes(k) ? ' on' : '')} aria-pressed={langs.includes(k)} onClick={() => setLangs((l) => (l.includes(k) ? (l.length > 1 ? l.filter((x) => x !== k) : l) : l.length < 3 ? [...l, k] : l))}>{n}</button>)}
                </div>
                <p className="mini">Pitches use only each product&apos;s own details. If the AI is busy, a plain pitch is built from the same details.</p>
              </>
            )}
          </div>
          <p className="imp-err" aria-live="polite" aria-atomic="true">{msg}</p>
          <div className="imp-foot"><button className="btn btn-accent btn-block" disabled={busy === 'start'} onClick={start}>{busy === 'start' ? 'Starting...' : `List ${nSel} product${nSel === 1 ? '' : 's'}`}</button></div>
        </div>
      </div>
    );
  }

  // ---------- start
  return (
    <div className="app flush">
      <PageHead title="Import from my website" onBack={onBack} />
      <div className="hub-body">
        <p className="mini">Paste your shop link. We read your products, you check and edit them, and we list them for you. Works with Shopify and WooCommerce shops, and with sites that publish product data for Google.</p>
        <label className="label" htmlFor="imp-url">Website link</label>
        <input id="imp-url" className="input" placeholder="https://yourshop.com" inputMode="url" autoCapitalize="off" autoCorrect="off" value={url} onChange={(e) => { setUrl(e.target.value); setVer(null); setMsg(''); }} />
        {!ver && <button className="btn btn-accent btn-block" style={{ marginTop: 12 }} disabled={!url.trim() || busy === 'verify'} onClick={() => check(false)}>{busy === 'verify' ? 'Checking...' : 'Continue'}</button>}
        {ver && !ver.verified && (
          <div className="imp-card">
            <b>Prove this website is yours</b>
            <p className="mini">Add this line inside the &lt;head&gt; of your home page, save it, then tap the button. This stops anyone importing another shop&apos;s products.</p>
            <code className="imp-code">{ver.tag}</code>
            <button className="btn btn-ghost btn-block" onClick={() => { navigator.clipboard?.writeText(ver.tag); toast('Copied'); }}><Copy size={16} /> Copy the line</button>
            <button className="btn btn-accent btn-block" style={{ marginTop: 8 }} disabled={busy === 'verify'} onClick={() => check(true)}>{busy === 'verify' ? 'Checking...' : 'I added it, check now'}</button>
          </div>
        )}
        {ver?.verified && (
          <>
            <p className="imp-ok"><CircleCheck size={16} /> {ver.required ? `${ver.host} is verified as yours.` : `${ver.host}: ownership check is switched off on this server.`}</p>
            <button className="btn btn-accent btn-block" disabled={busy === 'fetch'} onClick={fetchProducts}>{busy === 'fetch' ? 'Reading your products...' : 'Fetch products'}</button>
          </>
        )}
        <p className="imp-err" aria-live="polite" aria-atomic="true">{msg}</p>
      </div>
    </div>
  );
}
