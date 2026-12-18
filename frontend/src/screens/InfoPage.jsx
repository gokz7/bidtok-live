// About / FAQ / Privacy / Terms / Contact: the text comes from what the admin saved (or ShopOn's default).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { PageHead } from '../ui.jsx';

export function InfoBody({ pk, user, toast }) {
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ name: user?.username || '', email: user?.email || '', message: '' });
  const [sent, setSent] = useState(false), [busy, setBusy] = useState(false), [ferr, setFerr] = useState('');
  useEffect(() => { api.get(`/api/pages/${pk}`).then(setP).catch((e) => setErr(e.message)); }, [pk]);
  if (err) return <div className="empty">{err}</div>;
  if (!p) return <div className="empty">Loading...</div>;
  const send = async (e) => {
    e.preventDefault(); setFerr(''); setBusy(true);
    try { await api.post('/api/contact', f); setSent(true); toast?.('Message sent'); } catch (x) { setFerr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="info">
      <h2>{p.title}</h2>
      {p.subtitle && <p className="sub">{p.subtitle}</p>}
      {pk === 'contact' && p.description && <p>{p.description}</p>}
      {pk === 'faq'
        ? p.sections.map((s, i) => <details key={i}><summary>{s.title}</summary><p>{s.content}</p></details>)
        : p.sections.map((s, i) => <section key={i}><h3>{s.title}</h3><p>{s.content}</p></section>)}
      {pk === 'contact' && (p.email || p.phone || p.address) && (
        <section><h3>Reach us</h3>
          {p.email && <p>Email: <a href={'mailto:' + p.email}>{p.email}</a></p>}
          {p.phone && <p>Phone: <a href={'tel:' + p.phone.replace(/[^\d+]/g, '')}>{p.phone}</a></p>}
          {p.address && <p>{p.address}</p>}
        </section>
      )}
      {pk === 'contact' && p.show_form && (
        <section><h3>Send us a message</h3>
          {sent ? <p className="ok-note">Thanks. We got your message and will reply by email.</p> : (
            <form onSubmit={send} style={{ display: 'grid', gap: 10 }}>
              <input className="input" placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              <input className="input" type="email" placeholder="Your email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
              <textarea className="input" rows={4} placeholder="How can we help?" maxLength={1500} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} style={{ height: 'auto', padding: 12 }} />
              {ferr && <div className="error">{ferr}</div>}
              <button className="btn btn-accent btn-block" disabled={busy}>{busy ? 'Sending...' : 'Send message'}</button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
export const INFO_TITLES = { about: 'About us', faq: 'FAQ', privacy: 'Privacy policy', terms: 'Terms of service', contact: 'Contact us' };
export default function InfoPage({ pk, user, onBack, toast }) {
  return <div className="app grey flush"><PageHead title={INFO_TITLES[pk]} onBack={onBack} /><InfoBody pk={pk} user={user} toast={toast} /></div>;
}
