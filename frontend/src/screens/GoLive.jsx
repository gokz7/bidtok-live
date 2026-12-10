import { useEffect, useState } from 'react';
import { Video } from 'lucide-react';
import { api, uploadMedia, getConfig } from '../api.js';
import { CATEGORIES, CAT_EMOJI } from '../ui.jsx';
import CatIcon from '../CatIcon.jsx';
import MediaPicker from '../Media.jsx';

const EMOJIS = ['👟', '🐉', '👾', '🧥', '⌚', '🎮', '📷', '🎧', '👜', '📦'];
const DURATIONS = [['30s', 30], ['1 min', 60], ['5 min', 300], ['30 min', 1800]];

export default function GoLive({ user, onCreated, toast }) {
  const [f, setF] = useState({
    title: '', subtitle: '', emoji: '👟', category: 'Sneakers', condition: '', size: '',
    startPrice: '5000', buyNowPrice: '', minIncrement: '500', durationSec: 60,
  });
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
        <h2 className="page">Go Live</h2>
        <div className="error">Only seller accounts can start an auction. Log out and use the demo seller (seller@demo.com), or sign up as "Sell live".</div>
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
      const r = await api.post('/api/auctions', {
        ...f,
        startPrice: Number(f.startPrice),
        minIncrement: Number(f.minIncrement),
        buyNowPrice: f.buyNowPrice === '' ? null : Number(f.buyNowPrice),
        imageUrl, videoUrl,
      });
      onCreated(r.auction.id, canCam && cam);
    } catch (e2) {
      toast(e2.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <form onSubmit={submit}>
      <h2 className="page">Go Live</h2>
      <p className="muted" style={{ marginTop: 0 }}>List a lot and start the auction clock.</p>

      <label className="label">Item</label>
      <input className="input" placeholder="e.g. Air Jordan 1 Chicago" value={f.title} onChange={set('title')} maxLength={80} />
      <label className="label">Stream headline (optional)</label>
      <input className="input" placeholder="e.g. Grail Sneaker Vault - ₹1 starts!" value={f.subtitle} onChange={set('subtitle')} maxLength={80} />

      <label className="label">Product photo (optional)</label>
      <MediaPicker file={photo} onChange={setPhoto} accept="image/*" label="Add photo" />
      <label className="label">Product video (optional, plays in the live room)</label>
      <MediaPicker file={video} onChange={setVideo} accept="video/mp4,video/webm,video/quicktime" label="Add video" video />
      {canCam && (
        <button type="button" className={'camopt' + (cam ? ' on' : '')} onClick={() => setCam(!cam)} aria-pressed={cam}>
          <span className="camic"><Video size={20} /></span>
          <span className="grow"><b>Go live with camera</b><span className="mini">Start streaming from your camera as soon as the auction opens</span></span>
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

      <button className="btn btn-accent btn-block" style={{ marginTop: 22 }} disabled={!!busy}>{busy || 'Start auction'}</button>
    </form>
  );
}
