import { useCallback, useEffect, useRef, useState } from 'react';
import { Room as LKRoom, RoomEvent, Track } from 'livekit-client';
import { api, getSocket } from './api.js';

const friendly = (e) => {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || /permission/i.test(e?.message || '')) return 'Camera or microphone permission was denied. Allow it and try again.';
  if (n === 'NotFoundError' || n === 'NotReadableError') return 'No usable camera found.';
  return e?.message || 'Could not start the stream';
};

// ---- The host's camera session lives OUTSIDE React, so it survives leaving the room ----
// (the seller can browse the app while still live; a small "You're live" bar brings them back).
const HS = { lk: null, track: null, live: false, auctionId: null, showId: null, title: '', facing: 'user', err: '', busy: false, subs: new Set(), onShowEnd: null };
const ping = () => HS.subs.forEach((f) => f());
export function useHostSession() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); HS.subs.add(f); return () => HS.subs.delete(f); }, []);
  return HS;
}
const hostAnnounce = (on) => getSocket()?.emit('stream_state', { auctionId: HS.auctionId, on });
async function hostDrop() {
  const r = HS.lk;
  HS.lk = null; HS.track = null;
  if (r) { try { await r.disconnect(); } catch { /* already gone */ } }
}
export async function stopHostStream() {
  if (!HS.live && !HS.lk) return;
  hostAnnounce(false);
  HS.live = false;
  const s = getSocket();
  if (s) { if (HS.onShowEnd) s.off('show_ended', HS.onShowEnd); if (HS.onConnect) s.off('connect', HS.onConnect); }
  HS.onShowEnd = null; HS.onConnect = null;
  await hostDrop();
  ping();
}

// Live video through LiveKit. The seller (host) publishes camera + mic, everyone else watches.
// `streaming` comes from the server (the host announces it over the socket), so viewers only
// connect while someone is really live. In a show one camera serves every lot.
export function useLiveStream({ auctionId, showId = null, title = '', isHost, streaming, ended, supported }) {
  const videoRef = useRef(null);
  const lk = useRef(null);
  const idRef = useRef(auctionId);
  idRef.current = auctionId;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [needAudio, setNeedAudio] = useState(false);
  const hs = useHostSession();
  const hostLive = isHost && hs.live && (showId ? hs.showId === showId : hs.auctionId === auctionId);

  const join = useCallback(async () => {
    const t = await api.post(`/api/auctions/${idRef.current}/stream-token`);
    const r = new LKRoom({ adaptiveStream: true, dynacast: true });
    r.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Video && videoRef.current) track.attach(videoRef.current);
      if (track.kind === Track.Kind.Audio) { const el = track.attach(); el.style.display = 'none'; document.body.appendChild(el); }
    });
    r.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => { if (el.tagName === 'AUDIO') el.remove(); }));
    r.on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedAudio(!r.canPlaybackAudio));
    await r.connect(t.url, t.token);
    return r;
  }, []);

  // viewers: connect only while the host is streaming
  const streamKey = showId ? `s${showId}` : `a${auctionId}`;
  useEffect(() => {
    if (!supported || isHost || !streaming || ended) return undefined;
    let dead = false;
    setErr('');
    (async () => {
      try {
        const r = await join();
        if (dead) { await r.disconnect(); return; }
        lk.current = r;
        setNeedAudio(!r.canPlaybackAudio);
      } catch (e) { if (!dead) setErr('Stream unavailable right now'); }
    })();
    return () => { dead = true; setNeedAudio(false); const r = lk.current; lk.current = null; if (r) r.disconnect().catch(() => {}); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, isHost, streaming, ended && !showId, streamKey, join]);

  // host: coming back to the room (or the next lot), put the running camera on this screen
  useEffect(() => {
    if (!hostLive) return;
    if (HS.auctionId !== auctionId) { HS.auctionId = auctionId; ping(); }
    if (HS.track && videoRef.current) HS.track.attach(videoRef.current);
  });

  async function start() {
    setErr(''); setBusy(true);
    try {
      HS.auctionId = auctionId; HS.showId = showId; HS.title = title;
      const r = await join();
      HS.lk = r; HS.live = true; ping();
      await r.localParticipant.setCameraEnabled(true, { facingMode: HS.facing });
      await r.localParticipant.setMicrophoneEnabled(true);
      const pub = r.localParticipant.getTrackPublication(Track.Source.Camera);
      HS.track = pub?.track || null;
      if (HS.track && videoRef.current) HS.track.attach(videoRef.current);
      hostAnnounce(true);
      const s = getSocket();
      if (s) {
        HS.onConnect = () => { if (HS.live) hostAnnounce(true); }; // the server forgets the camera when the connection drops
        HS.onShowEnd = ({ showId: sid }) => { if (sid === HS.showId) stopHostStream(); };
        s.on('connect', HS.onConnect); s.on('show_ended', HS.onShowEnd);
      }
      ping();
    } catch (e) {
      setErr(friendly(e));
      HS.live = false; await hostDrop(); ping();
    } finally { setBusy(false); }
  }

  const stop = () => stopHostStream();

  async function flip() {
    const r = HS.lk;
    if (!r) return;
    const next = HS.facing === 'user' ? 'environment' : 'user';
    try {
      await r.localParticipant.setCameraEnabled(false);
      await r.localParticipant.setCameraEnabled(true, { facingMode: next });
      const pub = r.localParticipant.getTrackPublication(Track.Source.Camera);
      HS.track = pub?.track || null;
      if (HS.track && videoRef.current) HS.track.attach(videoRef.current);
      HS.facing = next; ping();
    } catch (e) { setErr(friendly(e)); }
  }

  async function unmute() { try { await lk.current?.startAudio(); setNeedAudio(false); } catch { /* ignore */ } }

  // a single auction ending switches its camera off. A show keeps its camera until the show ends.
  useEffect(() => { if (ended && !showId && hostLive) stopHostStream(); }, [ended, showId, hostLive]);

  return { videoRef, hostLive, busy, err, needAudio, facing: hs.facing, start, stop, flip, unmute };
}
