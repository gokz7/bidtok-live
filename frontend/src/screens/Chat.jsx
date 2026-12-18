import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, MessageCircle, Flag } from 'lucide-react';
import { api, getSocket } from '../api.js';
import { PageHead } from '../ui.jsx';
import { useShop } from '../store.jsx';
import { ReportSheet } from '../Moderation.jsx';

const hm = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export default function Chat({ me, peerId, peerName, onBack, toast }) {
  const { setDmUnread } = useShop();
  const [msgs, setMsgs] = useState(null);
  const [rep, setRep] = useState(null);
  const [name, setName] = useState(peerName || '');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);

  const load = useCallback(() => api.get(`/api/dm/${peerId}`).then((r) => { setMsgs(r.messages); setName(r.peer.username); api.get('/api/dm/unread').then((d) => setDmUnread(d.unread)).catch(() => {}); }).catch((e) => { toast(e.message); setMsgs([]); }), [peerId, toast, setDmUnread]);
  useEffect(() => {
    load();
    const s = getSocket();
    const on = (m) => { if (m.fromId === peerId) load(); };
    s?.on('dm', on);
    return () => s?.off('dm', on);
  }, [load, peerId]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs]);

  async function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try { const r = await api.post(`/api/dm/${peerId}`, { text: t }); setMsgs((l) => [...(l || []), r.message]); setText(''); }
    catch (e2) { toast(e2.message); } finally { setBusy(false); }
  }

  return (
    <div className="app flush chat">
      <PageHead title={name ? '@' + name : 'Chat'} onBack={onBack} />
      <div className="chat-list">
        {!msgs && <div className="sk" style={{ height: 40, width: '60%' }} />}
        {msgs && msgs.length === 0 && <div className="empty"><span className="ei"><MessageCircle size={32} /></span><b>Say hello</b><p>Ask about sizes, shipping or availability.</p></div>}
        {(msgs || []).map((m) => <div key={m.id} className={'bub ' + (m.fromId === me ? 'me' : 'them')}>{m.text}<span className="t">{hm(m.at)}{m.fromId !== me && <button type="button" aria-label="Report message" onClick={() => setRep(m.id)} style={{ background: 'none', border: 0, color: 'inherit', padding: '0 0 0 8px', cursor: 'pointer', verticalAlign: 'middle' }}><Flag size={11} /> Report</button>}</span></div>)}
        <div ref={end} />
      </div>
      <form className="chat-bar" onSubmit={send}>
        <input className="input" placeholder="Message..." value={text} maxLength={500} onChange={(e) => setText(e.target.value)} aria-label="Message" />
        <button className="icon-btn" disabled={!text.trim() || busy} aria-label="Send"><Send size={18} /></button>
      </form>
      {rep && <ReportSheet kind="message" id={rep} toast={toast} onClose={() => setRep(null)} />}
    </div>
  );
}
