import { useEffect, useMemo, useRef, useState } from 'react';
import { Gavel, ShoppingBag, Gift, Plus, Sparkles } from 'lucide-react';
import { shrinkPhoto } from '../../photoAI.js';
import { api, mediaUrl } from '../../api.js';
import { Sheet, money } from '../../ui.jsx';
import { Wizard, Field, Choice, AiTag, AiSwitch, GoodFor, PriceCoach, aiSuggestOn, Toggle, Seg, Money, MediaPicker, SummaryRow, Problems, isVideo } from './kit.jsx';

const STEPS = ['Media', 'Details', 'Pricing', 'Shipping', 'Review'];
const secLabel = (s) => (s < 60 || s === 90 ? `${s} seconds` : s === 60 ? '1 minute' : `${s / 60} minutes`);
const TIME_LIMITS = [10, 15, 20, 30, 45, 60, 90, 120].map((s) => ({ value: s, label: secLabel(s) }));
const FORMATS = { auction: 'Auction', buy_now: 'Buy It Now', giveaway: 'Giveaway' };
const HAZMAT = [['none', 'No hazardous materials'], ['battery', 'Contains a battery'], ['liquid', 'Contains liquid'], ['aerosol', 'Aerosol or pressurised'], ['other', 'Other hazardous material']].map(([value, label]) => ({ value, label }));

const BLANK = { goodFor: [], title: '', description: '', category: '', condition: '', brand: '', model: '', sku: '', size: '', color: '', quantity: 1, cost: null, format: 'auction', price: null, buyNowPrice: null, timeLimit: 30, suddenDeath: false, sequential: true, shippingId: null, hazmat: 'none', media: [] };

// Same rules as the server, so the Review step can say exactly what is missing before you press Publish.
function problems(f) {
  const p = [];
  if (!f.media.length) p.push({ step: 0, text: 'Add at least one photo or video.' });
  if (!f.category) p.push({ step: 1, text: 'Choose a category.' });
  if (f.title.trim().length < 3) p.push({ step: 1, text: 'Add a title (3 to 80 characters).' });
  if (f.description.trim().length < 10) p.push({ step: 1, text: 'Add a description (at least 10 characters).' });
  if (!f.condition) p.push({ step: 1, text: 'Choose the condition.' });
  if (!(f.quantity >= 1)) p.push({ step: 2, text: 'Quantity must be at least 1.' });
  if (f.format === 'auction' && !(f.price >= 1)) p.push({ step: 2, text: 'Set a starting bid of ₹1 or more.' });
  if (f.format === 'buy_now' && !(f.price >= 1)) p.push({ step: 2, text: 'Set a price of ₹1 or more.' });
  if (f.format === 'auction' && f.buyNowPrice != null && f.buyNowPrice <= f.price) p.push({ step: 2, text: 'Buy Now price must be above the starting bid.' });
  if (f.shippingId == null) p.push({ step: 3, text: 'Choose a shipping profile.' });
  return p;
}

// Create Listing: Media, Details, Pricing, Shipping, Review. Works on a saved draft, so nothing is lost.
export default function ListingWizard({ id, onClose, onDone, toast }) {
  const [f, setF] = useState(BLANK);
  const [lid, setLid] = useState(id || null);
  const [opts, setOpts] = useState(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leave, setLeave] = useState(false);
  const [newProf, setNewProf] = useState(null);
  const [aiKeys, setAiKeys] = useState([]); // fields the AI filled in; each tag disappears when the seller edits that field
  const [avatarAfter, setAvatarAfter] = useState(false); // after publishing, open the AI avatar video form for this item
  const set = (patch, fromAi) => { setF((x) => ({ ...x, ...patch })); setDirty(true); if (!fromAi) setAiKeys((k) => k.filter((x) => !(x in patch))); };
  // AI suggestions from the photo: fills only EMPTY fields, tags them "AI suggested", and can be cleared in one tap.
  const [ai, setAi] = useState(null); // { state: 'loading' | 'note', note }
  const [aiOn, setAiOn] = useState(aiSuggestOn);
  const asked = useRef(false);
  const fRef = useRef(f); fRef.current = f; // the AI answer can arrive after the seller has started typing: only still-empty fields are filled
  async function suggest(blob) {
    setAi({ state: 'loading' });
    try {
      const image = await shrinkPhoto(blob);
      const r = await api.post('/api/sell/suggest', { image, hint: f.title });
      if (!r.ok) {
        const note = { busy: 'The AI is busy right now. Please fill in the details yourself.', not_product: 'That photo does not look like a product, so I could not suggest details.', unclear: 'I could not tell what this is from the photo. Please fill in the details yourself.' }[r.reason];
        setAi(note ? { state: 'note', note } : null); return;
      }
      const put = {};
      for (const k of ['category', 'title', 'description', 'condition', 'color']) if (r[k] && !fRef.current[k]) put[k] = r[k];
      if (Object.keys(put).length) { set(put, true); setAiKeys((k) => [...new Set([...k, ...Object.keys(put)])]); }
      setAi(!r.condition && !fRef.current.condition ? { state: 'note', note: 'The condition cannot be judged from a photo, so please choose it yourself.' } : null);
    } catch { setAi(null); } // never block the seller: if anything fails they just fill in the form
  }
  const onPhoto = (file) => { if (!aiOn || asked.current || f.title || f.description || f.category) return; asked.current = true; suggest(file); };
  async function suggestFromSaved() { // for a draft you come back to, or after changing the photo
    try { const blob = await (await fetch(mediaUrl(f.media[0]))).blob(); await suggest(blob); } catch { setAi({ state: 'note', note: 'I could not read that photo. Please fill in the details yourself.' }); }
  }
  const clearAi = () => { set(Object.fromEntries(aiKeys.map((k) => [k, ''])), true); setAiKeys([]); setAi(null); };
  const aiNote = ai && (ai.state === 'loading' ? <div className="aisug"><Sparkles size={16} /> The AI is looking at your photo to suggest details...</div> : <div className="aisug note">{ai.note}</div>);

  useEffect(() => {
    api.get('/api/sell/options').then(setOpts).catch((e) => toast(e.message));
    if (id) api.get(`/api/listings/${id}`).then((l) => setF({ ...BLANK, ...l, price: l.price, buyNowPrice: l.buyNowPrice })).catch((e) => toast(e.message));
  }, [id, toast]);

  const probs = useMemo(() => problems(f), [f]);
  const profile = opts?.profiles.find((p) => p.id === f.shippingId);

  async function save(quiet) {
    const body = { ...f };
    const l = lid ? await api.put(`/api/listings/${lid}`, body) : await api.post('/api/listings', body);
    setLid(l.id); setDirty(false);
    if (!quiet) toast('Draft saved');
    return l.id;
  }
  async function draftAndClose() { setBusy(true); try { await save(); onClose(); } catch (e) { toast(e.message); } finally { setBusy(false); } }
  async function publish() {
    setBusy(true);
    try {
      const idNow = await save(true);
      const r = await api.post(`/api/listings/${idNow}/publish`);
      toast(f.format === 'buy_now' ? (avatarAfter ? 'Published. Now set up your AI avatar video.' : 'Published. It is on sale now.') : 'Published to your inventory');
      onDone(r.listing, avatarAfter && f.format === 'buy_now' ? r.auctionId : null);
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  }
  async function addProfile() {
    try {
      const p = await api.post('/api/shipping-profiles', { name: newProf.name, weightG: Math.round(Number(newProf.kg) * 1000), price: Number(newProf.price) });
      setOpts((o) => ({ ...o, profiles: [...o.profiles, p] })); set({ shippingId: p.id }); setNewProf(null);
    } catch (e) { toast(e.message); }
  }
  const close = () => (dirty ? setLeave(true) : onClose());
  const next = () => setStep((s) => Math.min(4, s + 1));
  const stepErr = (s) => probs.filter((p) => p.step === s);

  return (
    <Wizard title={lid ? 'Edit draft listing' : 'Create listing'} steps={STEPS} step={step} onStep={setStep} onClose={close} onBack={() => setStep(step - 1)}
      secondary={<button className="btn btn-ghost" disabled={busy} onClick={draftAndClose}>Save draft</button>}
      primary={step < 4
        ? <button className="btn btn-accent" onClick={next}>Next</button>
        : <button className="btn btn-accent" disabled={busy || probs.length > 0} onClick={publish}>{busy ? 'Publishing...' : 'Publish'}</button>}>
      {!opts ? <div className="empty">Loading...</div> : (
        <>
          {step === 0 && (
            <>
              <h1 className="wz-h">Add photos and video</h1>
              <p className="wz-p">The first one is the main image buyers see. Add up to 10, then reorder with the arrows or tap the star to make one main.</p>
              <MediaPicker media={f.media} onChange={(media) => set({ media })} toast={toast} onPhoto={onPhoto} />
              {aiOn && aiNote}
              <AiSwitch on={aiOn} onChange={(v) => { setAiOn(v); if (!v) setAiNote(''); }} />
            </>
          )}
          {step === 1 && (
            <>
              <h1 className="wz-h">Details</h1>
              {aiNote}
              {aiKeys.length > 0 && <div className="aisug note"><span><Sparkles size={14} /> Tagged fields were suggested by AI from your photo. Please check them.</span><button type="button" className="link" onClick={clearAi}>Clear</button></div>}
              {!ai && f.media.length > 0 && !f.title && !f.description && aiKeys.length === 0 && <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 10 }} onClick={suggestFromSaved}><Sparkles size={15} /> Suggest details from my photo</button>}
              <Choice label="Category" ai={aiKeys.includes('category')} value={f.category} options={opts.categories} onChange={(category) => set({ category })} searchable placeholder="Choose a category" />
              <Field label="Title" ai={aiKeys.includes('title')} right={`${f.title.length}/80`} hint="Clear and searchable, the way a buyer would type it."><input className="input" maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Nike Air Jordan 1 Retro High" /></Field>
              <Field label="Description" ai={aiKeys.includes('description')} right={`${f.description.length}/1000`}><textarea className="input" rows={5} maxLength={1000} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="Condition, flaws, measurements, what's included" /></Field>
              <Choice label="Condition" ai={aiKeys.includes('condition')} value={f.condition} options={opts.conditions} onChange={(condition) => set({ condition })} placeholder="Choose the condition" />
              <div className="two">
                <Field label="Brand"><input className="input" maxLength={40} value={f.brand} onChange={(e) => set({ brand: e.target.value })} placeholder="Optional" /></Field>
                <Field label="Model"><input className="input" maxLength={60} value={f.model} onChange={(e) => set({ model: e.target.value })} placeholder="Optional" /></Field>
                <Field label="Size"><input className="input" maxLength={20} value={f.size} onChange={(e) => set({ size: e.target.value })} placeholder="e.g. UK 9" /></Field>
                <Field label="Colour" ai={aiKeys.includes('color')}><input className="input" maxLength={30} value={f.color} onChange={(e) => set({ color: e.target.value })} placeholder="e.g. Red/Black" /></Field>
              </div>
              <Field label="Good for" hint="Optional. Pick up to 4, and add up to 3 of your own. Buyers looking for a gift, or for someone in particular, find these first. Tag only what is true for your item."><GoodFor value={f.goodFor} onChange={(goodFor) => set({ goodFor })} suggestFrom={() => ({ title: f.title, description: f.description, category: f.category })} /></Field>
              <Field label="SKU" hint="Your own product code. Only you see it."><input className="input" maxLength={40} value={f.sku} onChange={(e) => set({ sku: e.target.value })} placeholder="Optional" /></Field>
            </>
          )}
          {step === 2 && (
            <>
              <h1 className="wz-h">How do you want to sell it?</h1>
              <Seg value={f.format} onChange={(format) => set({ format })} options={[['auction', 'Auction', Gavel], ['buy_now', 'Buy It Now', ShoppingBag], ['giveaway', 'Giveaway', Gift]]} />
              {f.format === 'auction' && (
                <>
                  <Field label="Starting bid"><Money value={f.price} onChange={(price) => set({ price })} placeholder="e.g. 500" /></Field>
                  <PriceCoach getBody={() => ({ category: f.category, title: f.title, condition: f.condition, price: f.price })} onUse={(price) => set({ price })} />
                  <Field label="Buy Now price" hint="Optional. Buyers can skip the bidding and pay this."><Money value={f.buyNowPrice} onChange={(buyNowPrice) => set({ buyNowPrice })} placeholder="Optional" /></Field>
                  <Choice label="Time limit" value={f.timeLimit} options={TIME_LIMITS} onChange={(timeLimit) => set({ timeLimit })} hint="How long each bidding round runs when you start it live." />
                  <Toggle label="Sudden Death" sub="The timer never extends. When it reaches 00:01, the last bidder wins. Applies when the lot runs in a live show." on={f.suddenDeath} onChange={(suddenDeath) => set({ suddenDeath })} />
                  <Toggle label="Run as numbered lots" sub="With a quantity above 1, each unit runs as its own timed auction (#1, #2, …)." on={f.sequential} onChange={(sequential) => set({ sequential })} />
                  <div className="note">Auctions are reserved for live shows. After publishing, add it to a show from Schedule a Show.</div>
                </>
              )}
              {f.format === 'buy_now' && (
                <>
                <Field label="Price" hint="Goes on sale as soon as you publish."><Money value={f.price} onChange={(price) => set({ price })} placeholder="e.g. 1499" /></Field>
                <PriceCoach getBody={() => ({ category: f.category, title: f.title, condition: f.condition, price: f.price })} onUse={(price) => set({ price })} />
                </>
              )}
              {f.format === 'giveaway' && <div className="note">Viewers enter during a live show and you draw a random winner. Buyers pay only shipping.</div>}
              <Field label="Quantity available" error={stepErr(2).find((p) => /Quantity/.test(p.text))?.text}>
                <input className="input" inputMode="numeric" value={f.quantity} onChange={(e) => set({ quantity: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0 })} />
              </Field>
              <Field label="Cost per item" hint="Private. Only you see it, for profit tracking."><Money value={f.cost} onChange={(cost) => set({ cost })} placeholder="Optional" /></Field>
            </>
          )}
          {step === 3 && (
            <>
              <h1 className="wz-h">Shipping</h1>
              <Choice label="Shipping profile" value={f.shippingId} options={opts.profiles.map((p) => ({ value: p.id, label: p.label }))} onChange={(shippingId) => set({ shippingId })} placeholder="Choose a profile" />
              <button className="btn btn-ghost btn-block" onClick={() => setNewProf({ name: '', kg: '', price: '' })}><Plus size={18} />Create shipping profile</button>
              <div style={{ height: 16 }} />
              <Choice label="Hazardous materials" value={f.hazmat} options={HAZMAT} onChange={(hazmat) => set({ hazmat })} />
            </>
          )}
          {step === 4 && (
            <>
              <h1 className="wz-h">Review</h1>
              <div className="rv-card">
                <div className="rv-thumb">{f.media[0] ? (isVideo(f.media[0]) ? <video src={mediaUrl(f.media[0])} muted /> : <img src={mediaUrl(f.media[0])} alt="" />) : <span>No media</span>}</div>
                <div><b>{f.title || 'Untitled listing'}</b><span>{[f.category, f.condition].filter(Boolean).join(' · ') || 'Add details'}</span><em>{f.price ? money(f.price) : f.format === 'giveaway' ? 'Giveaway' : '₹0'}</em></div>
              </div>
              <div className="srows">
                <SummaryRow label="Media" value={`${f.media.length} item${f.media.length === 1 ? '' : 's'}`} onEdit={() => setStep(0)} />
                <SummaryRow label="Category" value={f.category} onEdit={() => setStep(1)} />
                <SummaryRow label="Condition" value={f.condition} onEdit={() => setStep(1)} />
                <SummaryRow label="Format" value={FORMATS[f.format]} onEdit={() => setStep(2)} />
                <SummaryRow label={f.format === 'auction' ? 'Starting bid' : 'Price'} value={f.format === 'giveaway' ? 'Free' : f.price ? money(f.price) : ''} onEdit={() => setStep(2)} />
                {f.format === 'auction' && <SummaryRow label="Time limit" value={TIME_LIMITS.find((t) => t.value === f.timeLimit)?.label + (f.suddenDeath ? ' · Sudden Death' : '')} onEdit={() => setStep(2)} />}
                <SummaryRow label="Quantity" value={String(f.quantity)} onEdit={() => setStep(2)} />
                <SummaryRow label="Shipping" value={profile?.label} onEdit={() => setStep(3)} />
              </div>
              {f.format === 'buy_now' && <Toggle label="Also sell this with an AI avatar video" sub="After publishing, an avatar presents this item in a video post with Add to cart. The AI can write the script for you." on={avatarAfter} onChange={setAvatarAfter} />}
              <Problems list={probs} stepNames={STEPS} go={setStep} />
            </>
          )}
        </>
      )}
      {newProf && (
        <Sheet title="New shipping profile" onClose={() => setNewProf(null)} footer={<button className="btn btn-accent btn-block" disabled={newProf.name.trim().length < 2 || !Number(newProf.kg) || newProf.price === ''} onClick={addProfile}>Save profile</button>}>
          <Field label="Name"><input className="input" maxLength={40} value={newProf.name} onChange={(e) => setNewProf({ ...newProf, name: e.target.value })} placeholder="e.g. Small box" /></Field>
          <div className="two">
            <Field label="Weight (kg)"><input className="input" inputMode="decimal" value={newProf.kg} onChange={(e) => setNewProf({ ...newProf, kg: e.target.value.replace(/[^\d.]/g, '').slice(0, 5) })} placeholder="0.5" /></Field>
            <Field label="Price charged (₹)"><input className="input" inputMode="numeric" value={newProf.price} onChange={(e) => setNewProf({ ...newProf, price: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="0 for free" /></Field>
          </div>
        </Sheet>
      )}
      {leave && (
        <Sheet title="Leave without saving?" onClose={() => setLeave(false)} footer={<><button className="btn btn-ghost" onClick={onClose}>Discard</button><button className="btn btn-accent" disabled={busy} onClick={draftAndClose}>Save draft</button></>}>
          <p className="wz-p" style={{ margin: 0 }}>You have changes that aren't saved yet.</p>
        </Sheet>
      )}
    </Wizard>
  );
}
