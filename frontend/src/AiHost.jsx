import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { blobUrl } from './api.js';
import { Volume2, VolumeX, Settings2 } from 'lucide-react';

// ---------- languages ----------
export const LANG_LIST = [
  ['en', 'English', 'en-IN'], ['hi', 'हिन्दी', 'hi-IN'], ['ta', 'தமிழ்', 'ta-IN'],
  ['te', 'తెలుగు', 'te-IN'], ['ml', 'മലയാളം', 'ml-IN'], ['kn', 'ಕನ್ನಡ', 'kn-IN'],
];
const TAG = Object.fromEntries(LANG_LIST.map(([k, , t]) => [k, t]));
export const LANG_NAME = Object.fromEntries(LANG_LIST.map(([k, n]) => [k, n]));

const ASK_SELLER = {
  en: 'Good question! Please ask the seller directly.',
  hi: 'अच्छा सवाल! कृपया विक्रेता से सीधे पूछें।',
  ta: 'நல்ல கேள்வி! விற்பனையாளரிடம் நேரடியாகக் கேளுங்கள்.',
  te: 'మంచి ప్రశ్న! దయచేసి విక్రేతను నేరుగా అడగండి.',
  ml: 'നല്ല ചോദ്യം! ദയവായി വിൽപ്പനക്കാരനോട് നേരിട്ട് ചോദിക്കൂ.',
  kn: 'ಒಳ್ಳೆಯ ಪ್ರಶ್ನೆ! ದಯವಿಟ್ಟು ಮಾರಾಟಗಾರರನ್ನು ನೇರವಾಗಿ ಕೇಳಿ.',
};

// ---------- voices (the viewer's own phone does the talking) ----------
const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window ? window.speechSynthesis : null);
export function pickVoice(lang) {
  const vs = synth()?.getVoices?.() || [];
  const tag = TAG[lang];
  const norm = (v) => v.lang.replace('_', '-').toLowerCase();
  return vs.find((v) => norm(v) === tag.toLowerCase()) || vs.find((v) => norm(v).startsWith(lang)) || null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const sentences = (t) => (String(t).match(/[^.!?।\n]+[.!?।]*/g) || [t]).map((s) => s.trim()).filter(Boolean);

function useSpeaker() {
  const [speaking, setSpeaking] = useState(false);
  const [open, setOpen] = useState(0);
  const token = useRef(0);
  const real = useRef(false);   // true while a real audio clip drives the mouth
  const clip = useRef(null);    // { audio, done }
  const actx = useRef(null);
  useEffect(() => {
    if (!speaking) { setOpen(0); return undefined; }
    const t = setInterval(() => { if (!real.current) setOpen(0.15 + Math.random() * 0.85); }, 120);
    return () => clearInterval(t);
  }, [speaking]);
  const killClip = () => { const c = clip.current; clip.current = null; real.current = false; if (c) { try { c.audio.pause(); } catch { /* ignore */ } c.done(true); } };
  const stop = useCallback(() => { token.current += 1; synth()?.cancel(); killClip(); setSpeaking(false); }, []);

  // Plays a recorded clip. The mouth follows the real loudness; captions change sentence by sentence in proportion to the sentence lengths.
  const playClip = useCallback((url, text, onSentence) => new Promise((resolve) => {
    const audio = new Audio(url);
    const parts = sentences(text);
    const total = parts.reduce((n, p) => n + p.length, 0) || 1;
    let shown = -1, raf = 0, an = null, buf = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx.current = actx.current || new AC();
      actx.current.resume?.();
      const src = actx.current.createMediaElementSource(audio);
      an = actx.current.createAnalyser(); an.fftSize = 512; buf = new Uint8Array(an.fftSize);
      src.connect(an); an.connect(actx.current.destination);
    } catch { an = null; } // no WebAudio: the clip still plays, the mouth just moves randomly
    real.current = !!an;
    const tick = () => {
      if (an) { an.getByteTimeDomainData(buf); let m = 0; for (let i = 0; i < buf.length; i++) m += (buf[i] - 128) ** 2; setOpen(Math.min(1, Math.sqrt(m / buf.length) / 128 * 5)); }
      if (audio.duration > 0) {
        let acc = 0, idx = 0; const at = audio.currentTime / audio.duration * total;
        for (let i = 0; i < parts.length; i++) { acc += parts[i].length; if (at < acc) { idx = i; break; } idx = i; }
        if (idx !== shown) { shown = idx; onSentence?.(parts[idx]); }
      }
      raf = requestAnimationFrame(tick);
    };
    const done = (ok = true) => { cancelAnimationFrame(raf); real.current = false; resolve(ok); };
    clip.current = { audio, done };
    audio.onended = () => { clip.current = null; done(); };
    audio.onerror = () => { clip.current = null; done(false); };
    audio.play().then(() => { onSentence?.(parts[0]); raf = requestAnimationFrame(tick); }, () => { clip.current = null; done(false); });
  }), []);

  // Speaks sentence by sentence (long text gets cut off on some phones). Resolves when finished or replaced by newer speech.
  // clipUrl: a recorded voice for this exact text; if it fails to play, the phone's own voice is used.
  const speak = useCallback(async (text, lang, onSentence, clipUrl) => {
    const my = ++token.current;
    synth()?.cancel(); killClip();
    setSpeaking(true);
    if (clipUrl) {
      const played = await playClip(clipUrl, text, onSentence);
      if (token.current !== my) return false;
      if (played) { setSpeaking(false); return true; }
    }
    for (const s of sentences(text)) {
      if (token.current !== my) return false;
      onSentence?.(s);
      const voice = pickVoice(lang);
      if (voice) {
        await new Promise((res) => {
          const u = new SpeechSynthesisUtterance(s);
          u.voice = voice; u.lang = voice.lang; u.rate = 0.95;
          u.onend = res; u.onerror = res;
          synth().speak(u);
        });
      } else await sleep(Math.min(6000, s.length * 55 + 300)); // no voice installed: the avatar still "talks" while the subtitles show
    }
    if (token.current === my) { setSpeaking(false); return true; }
    return false;
  }, [playClip]);
  useEffect(() => () => { token.current += 1; synth()?.cancel(); killClip(); }, []);
  return { speaking, open, speak, stop };
}

// ---------- six original avatars ----------
export const AVATARS = [
  { id: 'nova', name: 'Nova', bg: ['#ffd1e6', '#ff7ab5'], body: '#f0267a' },
  { id: 'kiko', name: 'Kiko', bg: ['#fff0b3', '#ffc94d'], body: '#ff9a3d' },
  { id: 'sage', name: 'Sage', bg: ['#d4f5dc', '#6ccf8b'], body: '#2fae62' },
  { id: 'pixel', name: 'Pixel', bg: ['#d3e6ff', '#6aa6ff'], body: '#3d7dff' },
  { id: 'mira', name: 'Mira', bg: ['#e8dcff', '#a98bff'], body: '#7c5cff' },
  { id: 'bolt', name: 'Bolt', bg: ['#ffd9c2', '#ff8a4c'], body: '#ff6a1f' },
];
const ink = '#2b1b2e';
const SKIN = { nova: '#fff4f9', kiko: '#ffd45e', sage: '#aef0c3', pixel: '#e8f1ff', mira: '#ffd7b8', bolt: '#ffe3cf' };

// open: 0 closed .. 1 wide (follows the voice); wave: raise a hand to greet
export function AvatarFace({ id = 'nova', open = 0, size = 160, wave = false }) {
  const info = AVATARS.find((x) => x.id === id) || AVATARS[0];
  const lift = open * 4;
  const brows = (y, dx, w = 20) => (
    <g stroke={ink} strokeWidth="4.5" strokeLinecap="round" fill="none" style={{ transform: `translateY(${-lift}px)`, transition: 'transform .1s' }}>
      <path d={`M${100 - dx - w / 2} ${y} Q${100 - dx} ${y - 7} ${100 - dx + w / 2} ${y - 2}`} /><path d={`M${100 + dx - w / 2} ${y - 2} Q${100 + dx} ${y - 7} ${100 + dx + w / 2} ${y}`} />
    </g>
  );
  const eyes = (y = 92, dx = 30, r = 9, withBrows = true) => (
    <g>
      {withBrows && brows(y - r - 9, dx)}
      <g className="aih-eyes">
        <ellipse cx={100 - dx} cy={y} rx={r} ry={r} fill="#fff" /><ellipse cx={100 + dx} cy={y} rx={r} ry={r} fill="#fff" />
        <circle cx={100 - dx + 1} cy={y + 1} r={r * 0.55} fill={ink} /><circle cx={100 + dx + 1} cy={y + 1} r={r * 0.55} fill={ink} />
        <circle cx={100 - dx + 3} cy={y - 2} r={2} fill="#fff" /><circle cx={100 + dx + 3} cy={y - 2} r={2} fill="#fff" />
      </g>
    </g>
  );
  // three mouth shapes: closed smile, mid "o", wide open with tongue
  const mouth = (y = 132, w = 17) => {
    if (open < 0.14) return <path d={`M${100 - w * 0.75} ${y} Q100 ${y + 11} ${100 + w * 0.75} ${y}`} stroke={ink} strokeWidth="4.5" fill="none" strokeLinecap="round" />;
    const ry = 4 + open * 14, rx = w * (0.5 + open * 0.4);
    return (<g><ellipse cx="100" cy={y + ry * 0.4} rx={rx} ry={ry} fill={ink} />{open > 0.5 && <ellipse cx="100" cy={y + ry * 0.95} rx={rx * 0.6} ry={ry * 0.42} fill="#e8587f" />}</g>);
  };
  let art;
  if (id === 'nova') {
    art = (<>
      <line x1="100" y1="34" x2="100" y2="54" stroke={ink} strokeWidth="5" /><circle cx="100" cy="30" r="9" fill="#f0267a" />
      <rect x="40" y="52" width="120" height="116" rx="34" fill={SKIN.nova} stroke={ink} strokeWidth="5" />
      <rect x="28" y="96" width="14" height="30" rx="7" fill="#f0267a" /><rect x="158" y="96" width="14" height="30" rx="7" fill="#f0267a" />
      {eyes(98)}<circle cx="64" cy="122" r="7" fill="#ff9ac4" opacity=".8" /><circle cx="136" cy="122" r="7" fill="#ff9ac4" opacity=".8" />{mouth(138)}
    </>);
  } else if (id === 'kiko') {
    art = (<>
      <path d="M44 74 L52 28 L88 58 Z" fill="#ffb81f" stroke={ink} strokeWidth="5" strokeLinejoin="round" /><path d="M156 74 L148 28 L112 58 Z" fill="#ffb81f" stroke={ink} strokeWidth="5" strokeLinejoin="round" />
      <circle cx="100" cy="104" r="62" fill={SKIN.kiko} stroke={ink} strokeWidth="5" />
      {eyes(96, 28, 9)}<path d="M94 114 L106 114 L100 122 Z" fill="#e0527f" />{mouth(136, 15)}
      <g stroke={ink} strokeWidth="3" strokeLinecap="round"><line x1="40" y1="116" x2="68" y2="120" /><line x1="40" y1="130" x2="68" y2="128" /><line x1="160" y1="116" x2="132" y2="120" /><line x1="160" y1="130" x2="132" y2="128" /></g>
    </>);
  } else if (id === 'sage') {
    art = (<>
      <path d="M100 46 C100 20 124 14 140 20 C140 40 124 52 100 46 Z" fill="#35b56a" stroke={ink} strokeWidth="4" /><line x1="100" y1="48" x2="100" y2="62" stroke={ink} strokeWidth="5" />
      <ellipse cx="100" cy="112" rx="60" ry="58" fill={SKIN.sage} stroke={ink} strokeWidth="5" />
      <g fill="#fff" stroke={ink} strokeWidth="4"><circle cx="72" cy="98" r="19" /><circle cx="128" cy="98" r="19" /></g><line x1="91" y1="98" x2="109" y2="98" stroke={ink} strokeWidth="4" />
      {brows(70, 28, 24)}<circle cx="73" cy="99" r="7" fill={ink} /><circle cx="129" cy="99" r="7" fill={ink} /><circle cx="76" cy="96" r="2.2" fill="#fff" /><circle cx="132" cy="96" r="2.2" fill="#fff" />{mouth(140, 16)}
    </>);
  } else if (id === 'pixel') {
    art = (<>
      <rect x="46" y="48" width="108" height="112" rx="10" fill={SKIN.pixel} stroke={ink} strokeWidth="5" />
      <rect x="32" y="88" width="14" height="36" rx="3" fill="#4d8dff" stroke={ink} strokeWidth="3" /><rect x="154" y="88" width="14" height="36" rx="3" fill="#4d8dff" stroke={ink} strokeWidth="3" />
      <rect x="58" y="72" width="84" height="38" rx="8" fill="#16263f" /><g className="aih-eyes"><rect x="68" y="84" width="20" height="14" rx="3" fill="#6cf0ff" /><rect x="112" y="84" width="20" height="14" rx="3" fill="#6cf0ff" /></g>
      <rect x="74" y={128} width="52" height={6 + open * 18} rx="4" fill={ink} /><rect x="82" y={128} width="36" height="4" fill="#fff" opacity={open > 0.3 ? 0.9 : 0} />
      <rect x="92" y="34" width="16" height="14" rx="3" fill="#4d8dff" stroke={ink} strokeWidth="3" />
    </>);
  } else if (id === 'mira') {
    art = (<>
      <circle cx="100" cy="34" r="16" fill="#5b3a8c" stroke={ink} strokeWidth="4" />
      <circle cx="100" cy="106" r="58" fill={SKIN.mira} stroke={ink} strokeWidth="5" />
      <path d="M42 104 C40 52 72 44 100 44 C128 44 160 52 158 104 C146 80 126 70 100 70 C74 70 54 80 42 104 Z" fill="#5b3a8c" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      {eyes(104, 26, 8)}<circle cx="68" cy="124" r="7" fill="#ff9a8a" opacity=".7" /><circle cx="132" cy="124" r="7" fill="#ff9a8a" opacity=".7" />{mouth(136, 14)}
    </>);
  } else { // bolt
    art = (<>
      <path d="M52 70 L62 34 L82 58 L100 26 L118 58 L138 34 L148 70 Z" fill="#ff7a2f" stroke={ink} strokeWidth="5" strokeLinejoin="round" />
      <circle cx="100" cy="112" r="58" fill={SKIN.bolt} stroke={ink} strokeWidth="5" />
      <rect x="44" y="76" width="112" height="16" rx="8" fill="#ff7a2f" stroke={ink} strokeWidth="4" />
      <path d="M104 74 L90 94 L100 94 L94 112 L112 88 L101 88 Z" fill="#ffe14d" stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
      {eyes(114, 28, 9, false)}{mouth(142, 17)}
    </>);
  }
  return (
    <svg className="aih-face" viewBox="0 0 200 240" width={size} height={Math.round(size * 1.2)} role="img" aria-label="AI host avatar">
      <path d="M26 240 C26 196 58 176 100 176 C142 176 174 196 174 240 Z" fill={info.body} stroke={ink} strokeWidth="5" />
      <path d="M84 176 Q100 196 116 176" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" />
      {wave && (
        <g className="aih-wave">
          <path d="M166 214 C190 204 196 176 190 150" fill="none" stroke={ink} strokeWidth="14" strokeLinecap="round" />
          <path d="M166 214 C190 204 196 176 190 150" fill="none" stroke={info.body} strokeWidth="8" strokeLinecap="round" />
          <circle cx="190" cy="142" r="12" fill={SKIN[id] || '#ffd7b8'} stroke={ink} strokeWidth="4" />
        </g>
      )}
      <g className="aih-head">{art}</g>
    </svg>
  );
}

// ---------- the stage a viewer sees ----------
export function guessLang(t) {
  const s = String(t || '');
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/[\u0B80-\u0BFF]/.test(s)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(s)) return 'te';
  if (/[\u0D00-\u0D7F]/.test(s)) return 'ml';
  if (/[\u0C80-\u0CFF]/.test(s)) return 'kn';
  return 'en';
}

export default function AiHostStage({ ai, say, isHost, onSettings, compact }) {
  const info = AVATARS.find((x) => x.id === ai.avatar) || AVATARS[0];
  const have = useMemo(() => LANG_LIST.map(([k]) => k).filter((k) => ai.pitch[k]), [ai.pitch]);
  const [lang, setLang] = useState(() => {
    let saved = null; try { saved = localStorage.getItem('ai_lang'); } catch { /* storage blocked */ }
    const dev = (navigator.language || 'en').slice(0, 2);
    return [saved, dev, ai.primary].find((l) => l && ai.pitch[l]) || have[0];
  });
  const [sound, setSound] = useState(false);
  const [caption, setCaption] = useState('');
  const [noVoice, setNoVoice] = useState(false);
  const [loopKey, setLoopKey] = useState(0);
  const [wave, setWave] = useState(false);
  const sp = useSpeaker();
  const epoch = useRef(0);
  const [clips, setClips] = useState({}); // lang -> blob URL of the recorded voice
  const spokenLang = ai.pitch[lang] ? lang : ai.primary;
  const pitch = ai.pitch[spokenLang];
  useEffect(() => { // recorded voices (made by Gemini when the post was created) are downloaded once; without them the phone's voice is used
    let dead = false;
    (ai.audio || []).forEach((l) => { if (ai.postId) blobUrl(`/api/posts/${ai.postId}/ai-audio/${l}`).then((u) => { if (!dead && u) setClips((c) => ({ ...c, [l]: u })); }); });
    return () => { dead = true; };
  }, [ai.postId, ai.audio]);
  const clipRef = useRef({}); clipRef.current = clips;

  const pick = (l) => { setLang(l); try { localStorage.setItem('ai_lang', l); } catch { /* ignore */ } epoch.current += 1; setLoopKey((k) => k + 1); };
  useEffect(() => { // voices load a moment after the page does on many phones
    const s = synth(); if (!s) return undefined;
    const upd = () => setNoVoice(sound && !clipRef.current[spokenLang] && !pickVoice(spokenLang));
    upd(); s.addEventListener?.('voiceschanged', upd);
    return () => s.removeEventListener?.('voiceschanged', upd);
  }, [sound, spokenLang, !!clips[spokenLang]]);

  // the pitch repeats every little while, so people who walk in later still hear it
  useEffect(() => {
    if (!sound) { // sound is off: show the script one sentence at a time so it can be read
      const parts = sentences(pitch); let i = 0; setCaption(parts[0] || '');
      const t = setInterval(() => { i = (i + 1) % parts.length; setCaption(parts[i]); }, 4200);
      return () => clearInterval(t);
    }
    const my = ++epoch.current;
    (async () => {
      while (epoch.current === my) {
        setWave(true); setTimeout(() => setWave(false), 2600);
        await sp.speak(pitch, spokenLang, setCaption, clipRef.current[spokenLang]);
        if (epoch.current !== my) return;
        await sleep(18000);
      }
    })();
    return () => { epoch.current += 1; sp.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound, pitch, spokenLang, loopKey, !!clips[spokenLang]]);

  // someone asked something in chat: answer from the seller's FAQ, then carry on with the pitch
  useEffect(() => {
    if (!say) return;
    const f = say.faqId ? ai.faq.find((x) => x.id === say.faqId) : null;
    let text, al;
    if (say.text) { text = say.text; al = say.lang || guessLang(say.text); } // written by the AI model
    else if (f) { text = f.a[lang] || f.a[ai.primary] || Object.values(f.a)[0]; al = f.a[lang] ? lang : f.a[ai.primary] ? ai.primary : Object.keys(f.a)[0]; }
    else { text = ASK_SELLER[lang] || ASK_SELLER.en; al = lang; }
    const my = ++epoch.current;
    setCaption(text);
    (async () => {
      if (sound) { await sp.speak(text, al, setCaption); } else await sleep(9000);
      if (epoch.current === my) { await sleep(2500); if (epoch.current === my) setLoopKey((k) => k + 1); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say]);

  useEffect(() => { // stop talking when the app goes to the background
    const v = () => { if (document.hidden) { epoch.current += 1; sp.stop(); } else setLoopKey((k) => k + 1); };
    document.addEventListener('visibilitychange', v);
    return () => document.removeEventListener('visibilitychange', v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={'aih' + (compact ? ' compact' : '')} style={{ background: `radial-gradient(circle at 50% 30%, ${info.bg[0]}, ${info.bg[1]})` }}>
      <span className="badge aih-tag">AI HOST</span>
      <div className="aih-langs">
        {have.length > 1 && have.map((l) => <button key={l} className={'aih-lang' + (l === lang ? ' on' : '')} onClick={() => pick(l)}>{LANG_NAME[l]}</button>)}
      </div>
      <button className="pillbtn aih-snd" onClick={() => { if (sound) { sp.stop(); } setSound((x) => !x); }} aria-pressed={sound}>
        {sound ? <><VolumeX size={15} /> Mute</> : <><Volume2 size={15} /> Tap to hear</>}
      </button>
      <div className="aih-body">
        <div className={'aih-av' + (sp.speaking ? ' talk' : '')}><AvatarFace id={info.id} open={sp.speaking ? sp.open : 0} size={150} wave={wave} /></div>
        <div className="aih-cap" aria-live="polite">{caption}</div>
        {noVoice && <div className="aih-note">No {LANG_NAME[spokenLang]} voice on this phone, so you will see subtitles only. To hear it, install the voice in Settings, Language, Text-to-speech.</div>}
      </div>
      {isHost && <button className="pillbtn aih-set" onClick={onSettings}><Settings2 size={15} /> AI host settings</button>}
    </div>
  );
}
