import { useEffect, useRef, useState } from 'react';
import { Video, Bot, Sparkles } from 'lucide-react';
import { shrinkPhoto } from '../photoAI.js';
import { AiTag, AiSwitch, aiSuggestOn, GoodFor, PriceCoach } from './sell/kit.jsx';
import { api, uploadMedia, getConfig } from '../api.js';
import { CATEGORIES, CAT_EMOJI } from '../ui.jsx';
import CatIcon from '../CatIcon.jsx';
import MediaPicker from '../Media.jsx';

const EMOJIS = ['👟', '🐉', '👾', '🧥', '⌚', '🎮', '📷', '🎧', '👜', '📦'];
const DURATIONS = [['30s', 30], ['1 min', 60], ['5 min', 300], ['30 min', 1800]];

export default function GoLive({ user, onCreated, toast }) {
  const [f, setF] = useState({
    goodFor: [], title: '', subtitle: '', emoji: '👟', category: 'Sneakers', condition: '', size: '', color: '',
    startPrice: '5000', buyNowPrice: '', minIncrement: '500', durationSec: 60, price: '1999', stock: '10',
  });
  const [kind, setKind] = useState('fixed'); // fixed = normal shop product, auction = timed bidding
  const fixed = kind === 'fixed';
  const [ai, setAi] = useState(false); // present this product with an AI host avatar (set up right after listing)
  const [photo, setPhoto] = useState(null);
  const [aiOn, setAiOn] = useState(aiSuggestOn);
  const [video, setVideo] = useState(null);
  const [busy, setBusy] = useState('');
  const [canCam, setCanCam] = useState(false);
  const [cam, setCam] = useState(true);
  useEffect(() => { getConfig().then((c) => setCanCam(!!c?.liveVideo)).catch(() => {}); }, []);
  const [aiKeys, setAiKeys] = useState([]); // fields the AI filled in from the photo; each tag goes away when the seller edits that field
  const [aiNote, setAiNote] = useState('');
  const edit = (patch) => { setF((x) => ({ ...x, ...patch })); setAiKeys((k) => k.filter((x) => !(x in patch))); };
  const set = (k) => (e) => edit({ [k]: e.target.value });
  const asked = useRef(false);
  useEffect(() => { // the first photo: the AI suggests the item name, headline, category and condition (only for fields still empty)
    if (!aiOn || !photo || asked.current || f.title.trim()) return;
    asked.current = true; setAiNote('The AI is looking at your photo to suggest details...');
    (async () => {
      try {
        const r = await api.post('/api/sell/suggest', { image: await shrinkPhoto(photo), hint: '' });
        if (!r.ok) { setAiNote({ busy: 'The AI is busy right now. Please fill in the details yourself.', not_product: 'That photo does not look like a product.', unclear: 'I could not tell what this is from the photo.' }[r.reason] || ''); return; }
        const put = {};
        if (r.title) put.title = r.title;
        if (r.description) put.subtitle = r.description.split(/(?<=[.!?])\s/)[0].slice(0, 80);
        if (r.category && CATEGORIES.includes(r.category)) { put.category = r.category; put.emoji = CAT_EMOJI[r.category] || undefined; }
        if (r.condition) put.condition = r.condition;
        if (r.color) put.color = r.color;
        setF((x) => ({ ...x, ...Object.fromEntries(Object.entries(put).filter(([k, v]) => v && (k === 'category' || !x[k]))) }));
        setAiKeys(Object.keys(put).filter((k) => k !== 'emoji'));
        setAiNote(r.condition ? '' : 'The condition cannot be judged from a photo, so please fill it in yourself.');
      } catch { setAiNote(''); }
    })();
  }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (user.role !== 'seller') {
    return (
      <>
        <h2 className="page">Sell</h2>
        <div className="error">Only seller accounts can list products or go live. Log out and use the demo seller (seller@demo.com), or sign up as "Sell live".</div>
      </>
    );
  }

  async function submit(e) {
    e.preventDefault();
    try {
      let imageUrl, videoUrl;
      if (photo) { setBusy('Uploading photo...'); imageUrl = (await uploadMedia(photo)).url; }
      if (video) { setBusy('Uploading video...'); videoUrl = (await uploadMedia(video)).url; }
      setBusy('Starting...');
      const r = await api.post('/api/auctions', fixed
        ? { ...f, kind: 'fixed', price: Number(f.price), stock: Number(f.stock), imageUrl, videoUrl }
        : { ...f, startPrice: Number(f.startPrice), minIncrement: Number(f.minIncrement), buyNowPrice: f.buyNowPrice === '' ? null : Number(f.buyNowPrice), imageUrl, videoUrl });
      onCreated(r.auction.id, canCam && cam && !(fixed && ai), fixed && ai);
    } catch (e2) {
      toast(e2.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="topbar"><h2 className="page" style={{ margin: 0 }}>Sell</h2></div>
      <div className="seg">
        <button type="button" className={fixed ? 'on' : ''} onClick={() => { setKind('fixed'); setCam(false); }}>Fixed price</button>
        <button type="button" className={!fixed ? 'on' : ''} onClick={() => { setKind('auction'); setCam(true); setAi(false); }}>Live auction</button>
      </div>
      <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>{fixed
        ? 'A normal shop listing: set a price and stock, and buyers can add it to the cart or buy it any time. You can also go live to show it off.'
        : 'Buyers bid against a countdown. The highest bid when the clock hits zero wins.'}</p>

      <label className="label">Item{aiKeys.includes('title') && <AiTag />}</label>
      <input className="input" placeholder="e.g. Air Jordan 1 Chicago" value={f.title} onChange={set('title')} maxLength={80} />
      <label className="label">Stream headline (optional){aiKeys.includes('subtitle') && <AiTag />}</label>
      <input className="input" placeholder={fixed ? 'e.g. Live demo and unboxing' : 'e.g. Grail Sneaker Vault - ₹1 starts!'} value={f.subtitle} onChange={set('subtitle')} maxLength={80} />

      <label className="label">Product photo (optional)</label>
      <MediaPicker file={photo} onChange={setPhoto} accept="image/*" label="Add photo" />
      <AiSwitch on={aiOn} onChange={(v) => { setAiOn(v); if (!v) setAiNote(''); }} />
      {aiNote && <p className="mini" style={{ margin: '6px 0 0' }}><Sparkles size={13} style={{ verticalAlign: -2 }} /> {aiNote}</p>}
      <label className="label">Product video (optional, plays in the live room)</label>
      <MediaPicker file={video} onChange={setVideo} accept="video/mp4,video/webm,video/quicktime" label="Add video" video />
      <label className="label">How do you want to go live?</label>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={!ai} className={!ai ? 'on' : ''} onClick={() => { setAi(false); setCam(true); }}><Video size={15} style={{ verticalAlign: -3 }} /> On camera</button>
        <button type="button" role="tab" aria-selected={ai} className={ai ? 'on' : ''} disabled={!fixed} onClick={() => { setAi(true); setCam(false); }}><Bot size={15} style={{ verticalAlign: -3 }} /> AI avatar</button>
      </div>
      <p className="mini" style={{ margin: '8px 0 0' }}>{ai
        ? 'A cartoon or human-style avatar presents this product and answers buyer questions in up to six Indian languages. You set it up right after listing, and the AI can write the script for you.'
        : !canCam ? 'Live video is not set up on this server (LiveKit keys missing). It works on the deployed site.'
          : fixed ? 'You stream this product from your camera right away.' : 'You stream this auction from your camera right away.'}{!fixed && ' AI avatar is for shop products (fixed price), not auctions.'}</p>

      <label className="label">Icon (used when there is no photo)</label>
      <div className="emoji-pick">
        {EMOJIS.map((em) => (
          <button type="button" key={em} className={f.emoji === em ? 'on' : ''} onClick={() => setF({ ...f, emoji: em })}>{em}</button>
        ))}
      </div>

      <label className="label">Category{aiKeys.includes('category') && <AiTag />}</label>
      <div className="chips">
        {CATEGORIES.map((c) => (
          <button type="button" key={c} className={'chip' + (f.category === c ? ' on' : '')} onClick={() => edit({ category: c, emoji: CAT_EMOJI[c] || f.emoji })}><CatIcon name={c} size={16} />{c}</button>
        ))}
      </div>

      <div className="row2">
        <div><label className="label">Condition{aiKeys.includes('condition') && <AiTag />}</label><input className="input" placeholder="Deadstock" value={f.condition} onChange={set('condition')} /></div>
        <div><label className="label">Size</label><input className="input" placeholder="UK 9" value={f.size} onChange={set('size')} /></div>
      </div>

      <div><label className="label">Colour{aiKeys.includes('color') && <AiTag />}</label><input className="input" placeholder="e.g. Black/White" maxLength={30} value={f.color} onChange={set('color')} /></div>
      <div><label className="label">Good for (optional)</label><GoodFor value={f.goodFor} onChange={(goodFor) => edit({ goodFor })} suggestFrom={() => ({ title: f.title, description: [f.subtitle, f.keywords].filter(Boolean).join('. '), category: f.category })} /></div>
      {fixed ? (
        <div className="row2">
          <div><label className="label">Price (₹)</label><input className="input" inputMode="numeric" value={f.price} onChange={set('price')} />
            <PriceCoach getBody={() => ({ category: f.category, title: f.title, condition: f.condition, price: f.price })} onUse={(p) => edit({ price: String(p) })} /></div>
          <div><label className="label">Stock (units)</label><input className="input" inputMode="numeric" value={f.stock} onChange={set('stock')} /></div>
        </div>
      ) : (
        <>
          <div className="row2">
            <div><label className="label">Start price (₹)</label><input className="input" inputMode="numeric" value={f.startPrice} onChange={set('startPrice')} /></div>
            <div><label className="label">Bid step (₹)</label><input className="input" inputMode="numeric" value={f.minIncrement} onChange={set('minIncrement')} /></div>
          </div>
          <label className="label">Buy Now price (₹, optional)</label>
          <input className="input" inputMode="numeric" value={f.buyNowPrice} onChange={set('buyNowPrice')} />
          <label className="label">Auction length</label>
          <div className="chips">
            {DURATIONS.map(([l, s]) => (
              <button type="button" key={s} className={'chip' + (f.durationSec === s ? ' on' : '')} onClick={() => setF({ ...f, durationSec: s })}>{l}</button>
            ))}
          </div>
        </>
      )}

      <button className="btn btn-accent btn-block" style={{ marginTop: 22 }} disabled={!!busy}>{busy || (fixed ? (canCam && cam ? 'List product and go live' : 'List product') : 'Start auction')}</button>
    </form>
  );
}
