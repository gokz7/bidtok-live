import { useCallback, useEffect, useRef, useState } from 'react';
import { Room as LKRoom, RoomEvent, Track } from 'livekit-client';
import { api, getSocket } from './api.js';

const friendly = (e) => {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || /permission/i.test(e?.message || '')) return 'Camera or microphone permission was denied. Allow it and try again.';
  if (n === 'NotFoundError' || n === 'NotReadableError') return 'No usable camera found.';
  return e?.message || 'Could not start the stream';
};

// Live video through LiveKit. The seller (host) publishes camera + mic, everyone else watches.
// `streaming` comes from the server (the host announces it over the socket), so viewers only
// connect while someone is really live.
export function useLiveStream({ auctionId, isHost, streaming, ended, supported }) {
  const videoRef = useRef(null);
  const lk = useRef(null);
  const localTrack = useRef(null);
  const hostLiveRef = useRef(false);
  const [hostLive, setHostLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [needAudio, setNeedAudio] = useState(false);
  const [facing, setFacing] = useState('user');

  const drop = useCallback(async () => {
    const r = lk.current;
    lk.current = null;
    localTrack.current = null;
    if (r) { try { await r.disconnect(); } catch { /* already gone */ } }
  }, []);

  const join = useCallback(async () => {
    const t = await api.post(`/api/auctions/${auctionId}/stream-token`);
    const r = new LKRoom({ adaptiveStream: true, dynacast: true });
    r.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Video && videoRef.current) track.attach(videoRef.current);
      if (track.kind === Track.Kind.Audio) { const el = track.attach(); el.style.display = 'none'; document.body.appendChild(el); }
    });
    r.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => { if (el.tagName === 'AUDIO') el.remove(); }));
    r.on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedAudio(!r.canPlaybackAudio));
    await r.connect(t.url, t.token);
    return r;
  }, [auctionId]);

  // viewers: connect only while the host is streaming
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
    return () => { dead = true; setNeedAudio(false); drop(); };
  }, [supported, isHost, streaming, ended, join, drop]);

  const announce = (on) => getSocket()?.emit('stream_state', { auctionId, on });

  async function start() {
    setErr(''); setBusy(true);
    try {
      const r = await join();
      lk.current = r;
      setHostLive(true); hostLiveRef.current = true;
      await r.localParticipant.setCameraEnabled(true, { facingMode: facing });
      await r.localParticipant.setMicrophoneEnabled(true);
      const pub = r.localParticipant.getTrackPublication(Track.Source.Camera);
      localTrack.current = pub?.track || null;
      if (localTrack.current && videoRef.current) localTrack.current.attach(videoRef.current);
      announce(true);
    } catch (e) {
      setErr(friendly(e));
      setHostLive(false); hostLiveRef.current = false;
      await drop();
    } finally { setBusy(false); }
  }

  async function stop() {
    hostLiveRef.current = false;
    setHostLive(false);
    announce(false);
    await drop();
  }

  async function flip() {
    const r = lk.current;
    if (!r) return;
    const next = facing === 'user' ? 'environment' : 'user';
    try {
      await r.localParticipant.setCameraEnabled(false);
      await r.localParticipant.setCameraEnabled(true, { facingMode: next });
      const pub = r.localParticipant.getTrackPublication(Track.Source.Camera);
      localTrack.current = pub?.track || null;
      if (localTrack.current && videoRef.current) localTrack.current.attach(videoRef.current);
      setFacing(next);
    } catch (e) { setErr(friendly(e)); }
  }

  async function unmute() { try { await lk.current?.startAudio(); setNeedAudio(false); } catch { /* ignore */ } }

  // leaving the room (or the auction ending) must switch the camera off
  useEffect(() => () => {
    if (hostLiveRef.current) getSocket()?.emit('stream_state', { auctionId, on: false });
    drop();
  }, [auctionId, drop]);
  useEffect(() => { if (ended && hostLiveRef.current) { hostLiveRef.current = false; setHostLive(false); drop(); } }, [ended, drop]);

  return { videoRef, hostLive, busy, err, needAudio, facing, start, stop, flip, unmute };
}
