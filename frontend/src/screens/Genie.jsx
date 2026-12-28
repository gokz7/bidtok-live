import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Sparkles, Star, ChevronDown, ChevronUp, RotateCcw, X, Camera, Bell, Trash2 } from 'lucide-react';
import { shrinkPhoto } from '../photoAI.js';
import { api, mediaUrl } from '../api.js';
import { money, GenieIcon } from '../ui.jsx';

const KINDS = [['any', 'Any'], ['fixed', 'Buy now'], ['auction', 'Auction'], ['live', 'Live now']];
const PRICES = [['Under ₹500', 0, 500], ['₹500 to ₹2,000', 500, 2000], ['₹2,000 to ₹5,000', 2000, 5000], ['₹5,000 and above', 5000, 0]];
const RATINGS = [[0, 'Any'], [3, '3★ & up'], [4, '4★ & up'], [4.5, '4.5★ & up']];
const CONDS = ['New', 'Like New', 'Used - Good', 'Used - Fair'];
const SWATCH = { Black: '#111', White: '#fff', Grey: '#9a9aa2', Red: '#e0242f', Blue: '#2563eb', Green: '#16a34a', Yellow: '#facc15', Orange: '#f97316', Pink: '#ec4899', Purple: '#8b5cf6', Brown: '#7c4a21', Beige: '#e0cfae', Gold: '#d4a017', Silver: '#c0c4cc', Multicolor: 'conic-gradient(#e0242f,#facc15,#16a34a,#2563eb,#8b5cf6,#e0242f)' };
const EMPTY = { category: '', kind: 'any', min: '', max: '', rating: 0, condition: '', color: '', q: '', soft: 0, sem: '', for: '', hint: '' };
const FOR = ['Gift', 'Elderly', 'Kids', 'Beginners', 'Students', 'Travel', 'Home use', 'Professionals'];

// Written help for the questions people ask most. Plain text on purpose: no AI, so the answers are always the same and correct.
const FAQ = [
  ['How do I track my order?', ['track', 'order', 'delivery', 'where is', 'shipped'], 'Open the Buying tab and tap Orders (or Account, then Orders). Tap Track order on the item to see paid, shipped and delivered.'],
  ['How do I bid in an auction?', ['bid', 'bidding', 'auction', 'outbid'], 'Open a live show, pick the item on screen and tap the bid button. The highest bid when the timer ends wins. If someone outbids you, you will see it under Buying, then My Bids.'],
  ['How do I buy a fixed-price item?', ['buy', 'cart', 'checkout', 'pay', 'payment'], 'Tap Add to cart or Buy now on the product. Open your Cart, choose your address and pay.'],
  ['How do I follow a seller?', ['follow', 'seller', 'following'], 'Open the seller from any show or product and tap Follow. Their live shows and new items then show up on your Buying tab.'],
  ['How do I save something for later?', ['save', 'saved', 'wishlist', 'favourite', 'favorite', 'heart'], 'Tap the heart on a product. Everything you save is under Buying, then Saved.'],
  ['How do I return an item or report a problem?', ['return', 'refund', 'problem', 'damaged', 'wrong', 'complaint'], 'Open Orders and tap Report a problem on that order. Describe what went wrong and our team will look at it.'],
  ['How do I leave a review?', ['review', 'rating', 'rate', 'stars'], 'Once an order is delivered, tap Review on it in Orders. Only buyers who received the item can review, so seller ratings are real.'],
  ['How do I become a seller?', ['sell', 'selling', 'seller account', 'list'], 'Go to Account and tap Become a seller. Add a return address and answer a few questions. Your account stays the same.'],
];
const faqFor = (text) => {
  const t = text.toLowerCase();
  return FAQ.map((x) => [x, x[1].filter((k) => t.includes(k)).length]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([x]) => x)[0] || null;
};

const label = (f) => {
  const out = [];
  if (f.category) out.push(['category', f.category]);
  if (f.kind !== 'any') out.push(['kind', KINDS.find(([k]) => k === f.kind)[1]]);
  if (f.min && f.max) out.push(['price', `${money(f.min)} to ${money(f.max)}`]); else if (f.max) out.push(['price', `Under ${money(f.max)}`]); else if (f.min) out.push(['price', `${money(f.min)} and above`]);
  if (f.rating) out.push(['rating', `Seller ${f.rating}★ & up`]);
  if (f.condition) out.push(['condition', f.condition]);
  if (f.color) out.push(['color', f.color]);
  if (f.q) out.push(['q', f.soft ? `Looks like "${f.q}"` : `"${f.q}"`]);
  return out;
};

function Chip({ on, onClick, children, dot }) {
  return <button type="button" className={'gn-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>{dot && <i className="gn-dot" style={{ background: dot }} />}{children}</button>;
}
function Card({ a, onOpen }) {
  return (
    <button className="ac-row" onClick={() => onOpen(a.id)}>
      <span className="ac-th">{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" /> : a.emoji}</span>
      <span className="grow">
        <b>{a.title}</b>
        <em>@{a.sellerName} · {a.rating !== null ? <><Star size={12} style={{ verticalAlign: -1 }} fill="currentColor" /> {a.rating} ({a.reviews})</> : 'Not rated yet'}</em>
        {a.reason && <span className="gn-why">{a.reason}</span>}
        <span className="gn-tags">{a.live && <span className="gn-tag live">LIVE</span>}<span className="gn-tag">{a.kind === 'auction' ? 'Auction' : 'Buy now'}</span>{a.color && <span className="gn-tag">{a.color}</span>}</span>
      </span>
      <span className="ac-price">{a.kind === 'auction' ? 'From ' : ''}{money(a.price)}</span>
    </button>
  );
}

// Genie: guided search. Tap options and press the button, or type a sentence and the options fill in for you to check.
export default function Genie({ onBack, onOpen, toast }) {
  const [f, setF] = useState(EMPTY);
  const [data, setData] = useState(null);
  const [step, setStep] = useState('filters');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [help, setHelp] = useState(null);
  const [allCats, setAllCats] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);
  const [picks, setPicks] = useState(null);
  const [morePicks, setMorePicks] = useState(false);
  const [bot, setBot] = useState(null); // {reply, quick[]} from the Genie chat
  const [alerts, setAlerts] = useState([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    api.get('/api/genie/picks').then((r) => setPicks(r.picks)).catch(() => setPicks([]));
    api.get('/api/genie/alerts').then((r) => setAlerts(r.alerts)).catch(() => {});
  }, []);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v !== '' && v !== 0 && v !== 'any') p.set(k, v);
    return p.toString();
  }, [f]);
  useEffect(() => {
    const id = ++seq.current;
    const t = setTimeout(() => api.get('/api/genie/search?' + qs).then((r) => { if (id === seq.current) setData(r); }).catch(() => {}), 220);
    return () => clearTimeout(t);
  }, [qs]);

  const set = (patch) => { setF((x) => ({ ...x, ...patch })); setNote(''); setBot(null); };
  const reset = () => { setF(EMPTY); setText(''); setNote(''); setHelp(null); setBot(null); };
  const toForm = (g) => ({ ...EMPTY, ...g, min: g.min || '', max: g.max || '', rating: g.rating || 0 });
  const hasF = (g) => !!(g.for || g.category || (g.kind && g.kind !== 'any') || g.min || g.max || g.rating || g.condition || g.color || g.q);
  const sendF = (g) => ({ ...g, min: Number(g.min) || 0, max: Number(g.max) || 0 });
  // one round trip: the server works out what changed and writes the reply from the real counts
  async function chat(msg, filters) {
    const r = await api.post('/api/genie/chat', { text: msg, filters: sendF(filters) });
    if (!r.ok) return null;
    setF(toForm(r.filters)); setBot({ reply: r.reply, quick: r.quick || [] });
    return r;
  }
  async function tapQuick(x) {
    setBusy(true);
    try {
      if (x.say) await chat(x.say, f);
      else await chat('', { ...f, ...x.patch });
    } catch (e2) { toast?.(e2.message); } finally { setBusy(false); }
  }

  async function ask(e) {
    e?.preventDefault();
    const msg = text.trim();
    if (msg.length < 2) return;
    setBusy(true); setHelp(null); setNote('');
    try {
      const fresh = !hasF(f);
      const faq = fresh ? faqFor(msg) : null;
      const r = await api.post('/api/genie/chat', { text: msg, filters: sendF(f) });
      if (!r.ok) { setNote('Type a few words, like "black sneakers under 2000".'); return; }
      const g = r.filters;
      if (faq && !(g.category || g.min || g.max || g.color)) { setHelp(faq); return; }
      if (!hasF(g) && !g.sem) { setNote('I could not find anything to search for in that. Pick the options below instead.'); return; }
      setF(toForm(g)); setBot({ reply: r.reply, quick: r.quick || [] }); setText('');
    } catch (e2) { toast?.(e2.message); } finally { setBusy(false); }
  }
  async function byPhoto(e) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true); setHelp(null); setNote('');
    try {
      const r = await api.post('/api/genie/photo', { image: await shrinkPhoto(file) });
      if (!r.ok) { setNote({ busy: 'The AI is busy right now. Please pick the options below.', not_product: 'That photo does not look like a product.', unclear: 'I could not tell what that is. Please pick the options below.', off: 'Photo search is not switched on for this site.' }[r.reason] || 'I could not read that photo.'); return; }
      setF({ ...EMPTY, ...r.filters, min: '', max: '', rating: 0 });
      setNote(`I looked at your photo${r.name ? `: "${r.name}"` : ''}. Check the options below, then tap Show.`);
    } catch (e2) { setNote(e2.message || 'I could not read that photo.'); } finally { setBusy(false); }
  }
  async function saveAlert() {
    try {
      const r = await api.post('/api/genie/alerts', { filters: f });
      toast?.(r.duplicate ? 'You already have this alert' : 'Alert saved. You will be notified about new matches.');
      setAlerts((await api.get('/api/genie/alerts')).alerts);
    } catch (e2) { toast?.(e2.message); }
  }
  async function dropAlert(id) {
    try { await api.del(`/api/genie/alerts/${id}`); setAlerts((x) => x.filter((a) => a.id !== id)); } catch (e2) { toast?.(e2.message); }
  }
  const useAlert = (a) => { setF({ ...EMPTY, ...a.filters, min: a.filters.min || '', max: a.filters.max || '', rating: a.filters.rating || 0 }); setNote(''); window.scrollTo(0, 0); };

  const active = label(f);
  const cats = data?.categories || [];
  const shownCats = allCats ? cats : cats.slice(0, 10);
  const colors = [...new Set([...(data?.facets.colors || []), ...(f.color ? [f.color] : [])])];
  const priceOn = (p) => Number(f.min || 0) === p[1] && Number(f.max || 0) === p[2];
  const count = data?.count ?? null;

  if (step === 'results' && data) {
    const removeKey = (k) => setF((x) => ({ ...x, ...({ category: { category: '' }, kind: { kind: 'any' }, price: { min: '', max: '' }, rating: { rating: 0 }, condition: { condition: '' }, color: { color: '' }, q: { q: '' } })[k] }));
    return (
      <div className="gn">
        <div className="ac-head"><button className="back" onClick={() => setStep('filters')} aria-label="Change search"><ArrowLeft size={22} /></button><h1>{data.count} result{data.count === 1 ? '' : 's'}</h1></div>
        <div className="gn-active">{active.map(([k, v]) => <button key={k} className="gn-chip on" onClick={() => removeKey(k)}>{v} <X size={13} /></button>)}<button className="gn-link" onClick={() => setStep('filters')}>Change</button></div>
        <button className="gn-alert" onClick={saveAlert}><Bell size={16} /> Alert me when new matches appear</button>
        {data.results.length === 0 && (
          <div className="ac-empty"><b>No exact matches</b><p>Tap a filter above to remove it, or change your search.</p></div>
        )}
        <div className="ac-list">{data.results.map((a) => <Card key={a.id} a={a} onOpen={onOpen} />)}</div>
        {data.unratedCount > 0 && (
          <>
            <div className="ac-h" style={{ marginTop: 16 }}>Sellers not rated yet ({data.unratedCount})</div>
            <p className="muted" style={{ margin: '0 16px 6px', fontSize: 13 }}>These match everything else, but the seller has no delivered-order reviews yet.</p>
            <div className="ac-list">{data.unrated.map((a) => <Card key={a.id} a={a} onOpen={onOpen} />)}</div>
          </>
        )}
        <div style={{ height: 24 }} />
      </div>
    );
  }

  return (
    <div className="gn">
      <div className="ac-head"><button className="back" onClick={onBack} aria-label="Back"><ArrowLeft size={22} /></button><h1><span style={{ verticalAlign: -6, marginRight: 6, display: 'inline-flex' }}><GenieIcon size={28} /></span>Genie</h1><button className="gn-link" onClick={reset}><RotateCcw size={14} /> Reset</button></div>
      <p className="muted" style={{ margin: '0 16px 10px', fontSize: 14 }}>Tell me what you want. Tap the options, or type it and I will fill them in.</p>

      <form className="gn-ask" onSubmit={ask}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder={hasF(f) || f.sem ? 'Refine: cheaper, in blue, live only...' : 'Or type it: "black sneakers under 2000"'} aria-label="Describe what you want" />
        <button type="submit" disabled={busy || text.trim().length < 2}>{busy ? '...' : hasF(f) ? 'Refine' : 'Fill options'}</button>
      </form>
      <label className={'gn-photo' + (busy ? ' off' : '')}><Camera size={16} /> Search by photo<input type="file" accept="image/*" hidden disabled={busy} onChange={byPhoto} /></label>
      {note && <p className="gn-note">{note}</p>}
      {bot && (
        <div className="gn-bot" role="status">
          <p>{bot.reply}</p>
          {bot.quick.length > 0 && <div className="gn-qr">{bot.quick.map((x) => <button key={x.label} type="button" disabled={busy} onClick={() => tapQuick(x)}>{x.label}</button>)}</div>}
        </div>
      )}
      {f.sem && <div className="gn-sem"><Sparkles size={13} /> Meaning: "{f.sem}" <button type="button" aria-label="Remove meaning search" onClick={() => set({ sem: '' })}>×</button></div>}
      {help && <div className="gn-help"><b>{help[0]}</b><p>{help[2]}</p></div>}

      {picks && picks.length > 0 && (
        <>
          <div className="gn-sec">Picks for you</div>
          <div className="ac-list">{(morePicks ? picks : picks.slice(0, 3)).map((a) => <Card key={a.id} a={a} onOpen={onOpen} />)}</div>
          {picks.length > 3 && <button className="gn-link" style={{ margin: '4px 16px 0' }} onClick={() => setMorePicks(!morePicks)}>{morePicks ? 'Show fewer' : `Show ${picks.length - 3} more`}</button>}
        </>
      )}
      {alerts.length > 0 && (
        <>
          <div className="gn-sec"><button className="gn-faq" onClick={() => setAlertsOpen(!alertsOpen)}><Bell size={15} /> Your alerts ({alerts.length}) {alertsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button></div>
          {alertsOpen && alerts.map((a) => (
            <div key={a.id} className="gn-alrow"><button className="grow" onClick={() => useAlert(a)}>{a.name}</button><button onClick={() => dropAlert(a.id)} aria-label={`Delete alert ${a.name}`}><Trash2 size={16} /></button></div>
          ))}
        </>
      )}

      <div className="gn-sec">What are you looking for?</div>
      <div className="gn-chips">
        <Chip on={!f.category} onClick={() => set({ category: '', color: '' })}>All</Chip>
        {shownCats.map((c) => <Chip key={c} on={f.category === c} onClick={() => set({ category: f.category === c ? '' : c, color: '' })}>{c}</Chip>)}
        {cats.length > 10 && <button type="button" className="gn-link" onClick={() => setAllCats(!allCats)}>{allCats ? <>Fewer <ChevronUp size={14} /></> : <>More <ChevronDown size={14} /></>}</button>}
      </div>

      <div className="gn-sec">How do you want to buy?</div>
      <div className="gn-chips">{KINDS.map(([k, l]) => <Chip key={k} on={f.kind === k} onClick={() => set({ kind: k })}>{l}</Chip>)}</div>

      <div className="gn-sec">Price</div>
      <div className="gn-chips">
        <Chip on={!f.min && !f.max} onClick={() => set({ min: '', max: '' })}>Any</Chip>
        {PRICES.map((p) => <Chip key={p[0]} on={priceOn(p)} onClick={() => set({ min: p[1] || '', max: p[2] || '' })}>{p[0]}</Chip>)}
      </div>
      <div className="gn-range">
        <input inputMode="numeric" placeholder="Min ₹" value={f.min} onChange={(e) => set({ min: e.target.value.replace(/\D/g, '').slice(0, 7) })} aria-label="Minimum price" />
        <span>to</span>
        <input inputMode="numeric" placeholder="Max ₹" value={f.max} onChange={(e) => set({ max: e.target.value.replace(/\D/g, '').slice(0, 7) })} aria-label="Maximum price" />
      </div>

      <div className="gn-sec">Seller rating</div>
      <div className="gn-chips">{RATINGS.map(([v, l]) => <Chip key={v} on={f.rating === v} onClick={() => set({ rating: v })}>{l}</Chip>)}</div>
      <p className="gn-hint">Ratings come only from buyers whose order was delivered.</p>

      <div className="gn-sec">Condition</div>
      <div className="gn-chips"><Chip on={!f.condition} onClick={() => set({ condition: '' })}>Any</Chip>{CONDS.map((c) => <Chip key={c} on={f.condition === c} onClick={() => set({ condition: f.condition === c ? '' : c })}>{c}</Chip>)}</div>

      <div className="gn-sec">Good for</div>
      <div className="gn-chips"><Chip on={!f.for} onClick={() => set({ for: '', hint: '' })}>Anyone</Chip>{FOR.map((c) => <Chip key={c} on={f.for === c} onClick={() => set({ for: f.for === c ? '' : c })}>{c}</Chip>)}</div>
      {f.hint && <div className="gn-sem">Looking for: {f.hint}<button type="button" aria-label="Remove suggested words" onClick={() => set({ hint: '' })}>×</button></div>}

      {colors.length > 0 && (
        <>
          <div className="gn-sec">Colour</div>
          <div className="gn-chips"><Chip on={!f.color} onClick={() => set({ color: '' })}>Any</Chip>{colors.map((c) => <Chip key={c} on={f.color === c} dot={SWATCH[c]} onClick={() => set({ color: f.color === c ? '' : c })}>{c}</Chip>)}</div>
        </>
      )}

      {f.q && <div className="gn-sec">{f.soft ? 'Looks like' : 'Also matching the words'} <span className="gn-tag">{f.q}</span> <button className="gn-link" onClick={() => set({ q: '' })}>Remove</button></div>}

      <div className="gn-sec" style={{ marginTop: 22 }}><button className="gn-faq" onClick={() => setFaqOpen(!faqOpen)}>Need help using the app? {faqOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button></div>
      {faqOpen && FAQ.map(([q, , a]) => <details key={q} className="gn-q"><summary>{q}</summary><p>{a}</p></details>)}
      <div style={{ height: 96 }} />

      <div className="gn-go">
        <button className="btn btn-accent" disabled={count === 0} onClick={() => setStep('results')}>
          {count === null ? 'Searching...' : count === 0 ? 'No matches. Change an option' : `Show ${count} result${count === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  );
}
