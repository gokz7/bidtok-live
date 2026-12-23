import { useEffect, useState } from 'react';
import { Video, Bot } from 'lucide-react';
import { api, uploadMedia, getConfig } from '../api.js';
import { CATEGORIES, CAT_EMOJI } from '../ui.jsx';
import CatIcon from '../CatIcon.jsx';
import MediaPicker from '../Media.jsx';

const EMOJIS = ['👟', '🐉', '👾', '🧥', '⌚', '🎮', '📷', '🎧', '👜', '📦'];
const DURATIONS = [['30s', 30], ['1 min', 60], ['5 min', 300], ['30 min', 1800]];

export default function GoLive({ user, onCreated, toast }) {
  const [f, setF] = useState({
    title: '', subtitle: '', emoji: '👟', category: 'Sneakers', condition: '', size: '',
    startPrice: '5000', buyNowPrice: '', minIncrement: '500', durationSec: 60, price: '1999', stock: '10',
  });
  const [kind, setKind] = useState('fixed'); // fixed = normal shop product, auction = timed bidding
  const fixed = kind === 'fixed';
  const [ai, setAi] = useState(false); // present this product with an AI host avatar (set up right after listing)
  const [photo, setPhoto] = useState(null);
  const [video, setVideo] = useState(null);
  const [busy, setBusy] = useState('');
  const [canCam, setCanCam] = useState(false);
  const [cam, setCam] = useState(true);
  useEffect(() => { getConfig().then((c) => setCanCam(!!c?.liveVideo)).catch(() => {}); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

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

      <label className="label">Item</label>
      <input className="input" placeholder="e.g. Air Jordan 1 Chicago" value={f.title} onChange={set('title')} maxLength={80} />
      <label className="label">Stream headline (optional)</label>
      <input className="input" placeholder={fixed ? 'e.g. Live demo and unboxing' : 'e.g. Grail Sneaker Vault - ₹1 starts!'} value={f.subtitle} onChange={set('subtitle')} maxLength={80} />

      <label className="label">Product photo (optional)</label>
      <MediaPicker file={photo} onChange={setPhoto} accept="image/*" label="Add photo" />
      <label className="label">Product video (optional, plays in the live room)</label>
      <MediaPicker file={video} onChange={setVideo} accept="video/mp4,video/webm,video/quicktime" label="Add video" video />
      <button type="button" className={'camopt' + (canCam && cam ? ' on' : '')} disabled={!canCam} onClick={() => { setCam(!cam); if (!cam) setAi(false); }} aria-pressed={canCam && cam} style={canCam ? undefined : { opacity: 0.6 }}>
        <span className="camic"><Video size={20} /></span>
        <span className="grow"><b>Go live with camera</b><span className="mini">{!canCam ? 'Live video is not set up on this server (LiveKit keys missing). It works on the deployed site.' : fixed ? 'Start streaming this product from your camera right away' : 'Start streaming from your camera as soon as the auction opens'}</span></span>
        <span className="tog" aria-hidden="true" />
      </button>

      {fixed && (
        <button type="button" className={'camopt' + (ai ? ' on' : '')} onClick={() => { setAi(!ai); if (!ai) setCam(false); }} aria-pressed={ai}>
          <span className="camic"><Bot size={20} /></span>
          <span className="grow"><b>Present with an AI host</b><span className="mini">A cartoon avatar presents this product and answers buyer questions, in up to six Indian languages. You set it up right after listing.</span></span>
          <span className="tog" aria-hidden="true" />
        </button>
      )}

      <label className="label">Icon (used when there is no photo)</label>
      <div className="emoji-pick">
        {EMOJIS.map((em) => (
          <button type="button" key={em} className={f.emoji === em ? 'on' : ''} onClick={() => setF({ ...f, emoji: em })}>{em}</button>
        ))}
      </div>

      <label className="label">Category</label>
      <div className="chips">
        {CATEGORIES.map((c) => (
          <button type="button" key={c} className={'chip' + (f.category === c ? ' on' : '')} onClick={() => setF({ ...f, category: c, emoji: CAT_EMOJI[c] || f.emoji })}><CatIcon name={c} size={16} />{c}</button>
        ))}
      </div>

      <div className="row2">
        <div><label className="label">Condition</label><input className="input" placeholder="Deadstock" value={f.condition} onChange={set('condition')} /></div>
        <div><label className="label">Size</label><input className="input" placeholder="UK 9" value={f.size} onChange={set('size')} /></div>
      </div>
      {fixed ? (
        <div className="row2">
          <div><label className="label">Price (₹)</label><input className="input" inputMode="numeric" value={f.price} onChange={set('price')} /></div>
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
