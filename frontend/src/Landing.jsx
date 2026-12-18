// Public landing page for the website (not shown inside the Android app). Text and pictures come from the admin's
// Landing Page editor; the items shown are real, live listings.
import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { api, mediaUrl } from './api.js';
import { Logo } from './ui.jsx';
import { InfoBody, INFO_TITLES } from './screens/InfoPage.jsx';
import './landing.css';

function QR({ text }) {
  const svg = useMemo(() => { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch { return ''; } }, [text]);
  return <div className="ln-qr" role="img" aria-label="QR code for the app download" dangerouslySetInnerHTML={{ __html: svg }} />;
}
function Phone({ src, items }) {
  return (
    <div className="ln-phone"><div className="ln-screen">
      {src ? <img src={mediaUrl(src)} alt="" /> : (
        <div className="ln-feed">
          <div className="ln-live"><i />LIVE</div>
          {items.slice(0, 4).map((i) => (
            <div className="ln-card" key={i.id}>
              <span className="th">{i.image ? <img src={mediaUrl(i.image)} alt="" loading="lazy" /> : i.emoji}</span>
              <span className="tx"><b>{i.title}</b><i>₹{i.price.toLocaleString('en-IN')}</i></span>
            </div>
          ))}
          {!items.length && <div className="ln-card"><span className="tx"><b>Live items appear here</b><i>Sellers go live all day</i></span></div>}
        </div>
      )}
    </div></div>
  );
}
function Download({ label, url, qr, light }) {
  if (!url && !qr) return null;
  return (
    <div className={'ln-dl' + (light ? ' light' : '')}>
      {qr ? <img className="ln-qr" src={mediaUrl(qr)} alt="QR code" /> : <QR text={url} />}
      <div><b>{label || 'Download the app'}</b><span>Scan with your phone</span>{url && <a href={url} target="_blank" rel="noopener noreferrer">Open link</a>}</div>
    </div>
  );
}

export default function Landing({ onAuth }) {
  const [d, setD] = useState(null);
  const [info, setInfo] = useState(null);
  useEffect(() => { document.title = 'ShopOn: live shopping'; api.get('/api/landing').then(setD).catch(() => setD({ failed: true })); }, []);
  const go = (link) => { if (link === '/signup') onAuth('signup'); else if (link === '/login') onAuth('login'); else if (/^https:/.test(link)) window.open(link, '_blank', 'noopener'); };
  const Btn = ({ text, link, kind }) => (text && link ? <button className={'ln-btn ' + (kind || '')} onClick={() => go(link)}>{text}</button> : null);

  if (!d) return <div className="ln"><div className="ln-load">Loading...</div></div>;
  if (d.failed) return <div className="ln"><div className="ln-load"><Logo size={56} /><h2>ShopOn</h2><button className="ln-btn pri" onClick={() => onAuth('login')}>Sign in</button></div></div>;
  const { page: p, items, stats } = d;
  const dl = p.download_url;
  return (
    <div className="ln">
      <header className="ln-top"><div className="brand"><Logo size={34} /><b>ShopOn</b></div><span className="sp" />
        <button className="ln-link" onClick={() => onAuth('login')}>Sign in</button><button className="ln-btn pri sm" onClick={() => onAuth('signup')}>Get started</button></header>

      <section className="ln-hero">
        <div className="in">
          <div className="tx">
            {stats.live > 0 && <span className="pill"><i />{stats.live} item{stats.live === 1 ? '' : 's'} live right now</span>}
            <h1>{p.hero.title}</h1><p>{p.hero.subtitle}</p>
            <div className="row"><Btn text={p.hero.primary_text} link={p.hero.primary_link} kind="pri" /><Btn text={p.hero.secondary_text} link={p.hero.secondary_link} kind="ghost" /></div>
            <Download label={p.hero.download_label} url={dl} qr={p.hero.qr_image} light />
          </div>
          <div className="ph"><Phone src={p.hero.main_image} items={items} /><Phone src={p.hero.second_image} items={[...items].reverse()} /></div>
        </div>
      </section>

      <section className="ln-dark">
        <div className="in rev"><div className="ph"><Phone src={p.join.image} items={items} /></div>
          <div className="tx"><h2>{p.join.title}</h2><p>{p.join.subtitle}</p><Download label={p.join.download_label} url={dl} qr={p.join.qr_image} /></div></div>
      </section>

      <section className="ln-soft">
        <div className="in"><div className="tx"><h2>{p.all.title}</h2><p>{p.all.subtitle}</p><Download label={p.all.download_label} url={dl} qr={p.all.qr_image} light /></div>
          <div className="ph"><Phone src={p.all.image} items={[...items].reverse()} /></div></div>
      </section>

      <section className="ln-hero ln-end">
        <div className="in rev"><div className="ph"><Phone src={p.deals.image} items={items} /></div>
          <div className="tx">{p.deals.badge && <span className="pill">{p.deals.badge}</span>}<h2>{p.deals.title}</h2><p>{p.deals.subtitle}</p>
            <div className="row"><Btn text={p.deals.button_text} link={p.deals.button_link} kind="pri" /></div>
            <Download label={p.deals.download_label} url={dl} qr={p.deals.qr_image} light /></div></div>
      </section>

      <footer className="ln-foot"><div className="links">{Object.keys(INFO_TITLES).map((k) => <button key={k} onClick={() => setInfo(k)}>{INFO_TITLES[k]}</button>)}</div>
        <div>&copy; {p.footer.year} ShopOn</div></footer>

      {info && <div className="ln-scrim" onClick={() => setInfo(null)}><div className="ln-box" onClick={(e) => e.stopPropagation()}><button className="ln-close" onClick={() => setInfo(null)} aria-label="Close">&times;</button><InfoBody pk={info} /></div></div>}
    </div>
  );
}
