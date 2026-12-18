// Admin console: site content (landing page, FAQ, About, Privacy, Terms, Contact), help articles,
// business address, shipping profiles, seller approvals, flagged auctions and the admin profile.
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, Plus, ArrowUp, ArrowDown, Save, MapPin, Lock } from 'lucide-react';
import { api, mediaUrl, uploadMedia } from '../api.js';
import { Page, Card, Stat, Badge, Btn, Tabs, SearchBox, Table, Pager, Modal, ConfirmModal, Toggle, Avatar, useList, useGet, useCx, fmt, dt, dd } from './kit.jsx';

const Field = ({ label, hint, children }) => <div className="cx-fld"><label>{label}</label>{children}{hint && <span className="hint">{hint}</span>}</div>;
const Txt = ({ v, on, area, rows = 3, ...p }) => area
  ? <textarea className="cx-in" rows={rows} value={v ?? ''} onChange={(e) => on(e.target.value)} {...p} />
  : <input className="cx-in" value={v ?? ''} onChange={(e) => on(e.target.value)} {...p} />;

function ImageField({ label, value, onChange }) {
  const { toast } = useCx();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast('Choose a picture (JPG, PNG or WebP)'); return; }
    setBusy(true);
    try { const r = await uploadMedia(f); onChange(r.url); } catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return (
    <Field label={label}>
      <div className="cx-img">
        {value ? <img src={mediaUrl(value)} alt="" /> : <ImagePlus size={26} />}
        <div className="act">
          <Btn sm onClick={() => ref.current?.click()} disabled={busy}>{busy ? 'Uploading...' : value ? 'Replace' : 'Upload'}</Btn>
          {value && <Btn sm onClick={() => onChange('')}>Remove</Btn>}
        </div>
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
      </div>
    </Field>
  );
}
// preset buttons plus a custom https address
function LinkField({ label, value, onChange }) {
  const custom = value && !['/signup', '/login'].includes(value);
  return (
    <Field label={label}>
      <select className="cx-in" value={custom ? 'custom' : value || ''} onChange={(e) => onChange(e.target.value === 'custom' ? 'https://' : e.target.value)}>
        <option value="">No link</option><option value="/signup">Sign up</option><option value="/login">Sign in</option><option value="custom">Another website...</option>
      </select>
      {custom && <input className="cx-in" style={{ marginTop: 6 }} placeholder="https://" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}
function SaveBar({ dirty, busy, onSave, onReset, custom }) {
  return <>
    {custom && <Btn onClick={onReset}>Reset to default</Btn>}
    <Btn kind="pri" disabled={!dirty || busy} onClick={onSave}><Save size={16} /> {busy ? 'Saving...' : 'Save changes'}</Btn>
  </>;
}
// loads a page, keeps a draft, saves/reset through the admin API
function usePage(pk) {
  const { toast } = useCx();
  const { data, reload } = useGet(`/api/admin/c/pages/${pk}`);
  const [d, setD] = useState(null), [base, setBase] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false);
  useEffect(() => { if (data) { setD(data); setBase(JSON.stringify(strip(data))); } }, [data]);
  const dirty = d && JSON.stringify(strip(d)) !== base;
  const save = async () => { setBusy(true); try { const r = await api.put(`/api/admin/c/pages/${pk}`, strip(d)); setD(r); setBase(JSON.stringify(strip(r))); toast('Saved. The app shows it now.'); } catch (e) { toast(e.message); } finally { setBusy(false); } };
  const reset = async () => { await api.del(`/api/admin/c/pages/${pk}`); toast('Back to the default text'); reload(); };
  return { d, setD, dirty, busy, save, ask, setAsk, reset, custom: d?.custom };
}
const strip = (x) => { const { custom, updatedAt, states, ...r } = x || {}; return r; }; // eslint-disable-line no-unused-vars

// ---------- Landing page ----------
const LTABS = [['hero', 'Section 1: Hero'], ['join', 'Section 2: Join the fun'], ['all', 'Section 3: Find what you love'], ['deals', 'Section 4: Great finds'], ['footer', 'Footer']];
export function LandingEditor() {
  const P = usePage('landing');
  const [tab, setTab] = useState('hero');
  const d = P.d;
  if (!d) return <Page title="Landing Page Editor"><div className="cx-empty">Loading...</div></Page>;
  const set = (sec, k, v) => P.setD({ ...d, [sec]: { ...d[sec], [k]: v } });
  const s = d[tab];
  const T = (k, label, area) => <Field label={label}><Txt v={s[k]} on={(v) => set(tab, k, v)} area={area} /></Field>;
  const I = (k, label) => <ImageField label={label} value={s[k]} onChange={(v) => set(tab, k, v)} />;
  const Lk = (k, label) => <LinkField label={label} value={s[k]} onChange={(v) => set(tab, k, v)} />;
  return (
    <Page title="Landing Page Editor" sub="The page visitors see on the website before they sign in. It does not show inside the Android app." actions={<SaveBar dirty={P.dirty} busy={P.busy} onSave={P.save} onReset={() => P.setAsk(true)} custom={P.custom} />}>
      <Tabs value={tab} onChange={setTab} items={LTABS} />
      {tab === 'hero' && <Card title="Section 1: Hero" sub="Main banner with the headline and buttons">
        <Field label="Title"><Txt v={s.title} on={(v) => set('hero', 'title', v)} /></Field>
        <Field label="Subtitle"><Txt area v={s.subtitle} on={(v) => set('hero', 'subtitle', v)} /></Field>
        <div className="cx-g2">{T('primary_text', 'Primary button text')}{Lk('primary_link', 'Primary button link')}{T('secondary_text', 'Secondary button text')}{Lk('secondary_link', 'Secondary button link')}</div>
        {T('download_label', 'Download label')}
        <h4>Images</h4><div className="cx-g3">{I('main_image', 'Main phone screenshot')}{I('second_image', 'Second phone screenshot')}{I('qr_image', 'QR code image (optional)')}</div>
        <Field label="App download link" hint="Used by the Download buttons and the automatic QR code. Leave empty to hide them. An uploaded QR image replaces the automatic one."><Txt v={d.download_url} on={(v) => P.setD({ ...d, download_url: v })} placeholder="https://" /></Field>
      </Card>}
      {(tab === 'join' || tab === 'all') && <Card title={tab === 'join' ? 'Section 2: Join the fun' : 'Section 3: Find what you love'} sub={tab === 'join' ? 'Auctions and live shows, with a phone picture' : 'Search and discovery, with a phone picture'}>
        {T('title', 'Title')}{T('subtitle', 'Subtitle', true)}{T('download_label', 'Download label')}
        <h4>Images</h4><div className="cx-g2">{I('image', 'Phone screenshot')}{I('qr_image', 'QR code image (optional)')}</div>
      </Card>}
      {tab === 'deals' && <Card title="Section 4: Great finds" sub="Final call to action">
        {T('title', 'Title')}{T('subtitle', 'Subtitle', true)}
        <div className="cx-g2">{T('button_text', 'Button text')}{Lk('button_link', 'Button link')}</div>
        {T('badge', 'Trust badge text')}{T('download_label', 'Download label')}
        <h4>Images</h4><div className="cx-g2">{I('image', 'Phone screenshot')}{I('qr_image', 'QR code image (optional)')}</div>
      </Card>}
      {tab === 'footer' && <Card title="Footer" sub="Bottom of the page"><Field label="Copyright year"><Txt v={s.year} on={(v) => set('footer', 'year', v)} style={{ maxWidth: 160 }} /></Field></Card>}
      {P.ask && <ConfirmModal title="Reset the landing page?" text="Your text and pictures are removed and the default page comes back." ok="Reset" danger onYes={P.reset} onClose={() => P.setAsk(false)} />}
    </Page>
  );
}

// ---------- About / FAQ / Privacy / Terms / Contact ----------
const TEXT = { about: ['About Us Page Editor', 'Manage the About Us page'], faq: ['FAQ Editor', 'Questions and answers shown in the app'], privacy: ['Privacy Policy Editor', 'Manage the Privacy Policy'], terms: ['Terms of Service Editor', 'Manage the Terms of Service'], contact: ['Contact Page Editor', 'Manage the Contact Us page'] };
export function TextPageEditor({ pk }) {
  const P = usePage(pk);
  const d = P.d;
  if (!d) return <Page title={TEXT[pk][0]}><div className="cx-empty">Loading...</div></Page>;
  const faq = pk === 'faq';
  const secs = d.sections || [];
  const put = (sections) => P.setD({ ...d, sections });
  const edit = (i, k, v) => put(secs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const move = (i, to) => { const a = [...secs]; [a[i], a[to]] = [a[to], a[i]]; put(a); };
  return (
    <Page title={TEXT[pk][0]} sub={TEXT[pk][1] + '. Changes show in the app as soon as you save.'} actions={<SaveBar dirty={P.dirty} busy={P.busy} onSave={P.save} onReset={() => P.setAsk(true)} custom={P.custom} />}>
      <Card title="Page settings" sub="The main title and subtitle">
        <Field label="Title"><Txt v={d.title} on={(v) => P.setD({ ...d, title: v })} /></Field>
        <Field label="Subtitle (optional)"><Txt v={d.subtitle} on={(v) => P.setD({ ...d, subtitle: v })} /></Field>
        {pk === 'contact' && <>
          <Field label="Description (optional)"><Txt area v={d.description} on={(v) => P.setD({ ...d, description: v })} /></Field>
        </>}
      </Card>
      {pk === 'contact' && <Card title="Contact information" sub="Leave a field empty to use the Business Address details instead">
        <Field label="Email (optional)"><Txt v={d.email} on={(v) => P.setD({ ...d, email: v })} placeholder="support@example.com" /></Field>
        <Field label="Phone (optional)"><Txt v={d.phone} on={(v) => P.setD({ ...d, phone: v })} placeholder="+91 98765 43210" /></Field>
        <Field label="Address (optional)"><Txt area v={d.address} on={(v) => P.setD({ ...d, address: v })} /></Field>
        <Toggle on={!!d.show_form} onChange={(v) => P.setD({ ...d, show_form: v })} label="Show the contact form on the page" sub="Messages arrive in the list below." />
      </Card>}
      <Card title={pk === 'contact' ? 'Additional sections (optional)' : 'Content sections'} sub={faq ? 'Add questions and answers' : 'Add and manage page sections'}>
        {!secs.length && <p className="mut">No sections yet.</p>}
        {secs.map((x, i) => (
          <div className="cx-sec" key={i}>
            <div className="top"><b>{faq ? 'Question' : 'Section'} #{i + 1}</b><span className="sp" />
              <Btn sm disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move up"><ArrowUp size={14} /></Btn>
              <Btn sm disabled={i === secs.length - 1} onClick={() => move(i, i + 1)} aria-label="Move down"><ArrowDown size={14} /></Btn>
              <Btn sm kind="bad" onClick={() => put(secs.filter((_, j) => j !== i))} aria-label="Delete"><Trash2 size={14} /></Btn></div>
            <Field label={faq ? 'Question' : 'Section title'}><Txt v={x.title} on={(v) => edit(i, 'title', v)} /></Field>
            <Field label={faq ? 'Answer' : 'Section content'}><Txt area rows={faq ? 3 : 6} v={x.content} on={(v) => edit(i, 'content', v)} /></Field>
          </div>
        ))}
        <Btn onClick={() => put([...secs, { title: '', content: '' }])}><Plus size={16} /> Add {faq ? 'question' : 'section'}</Btn>
      </Card>
      {pk === 'contact' && <Messages />}
      {P.ask && <ConfirmModal title="Reset this page?" text="Your edits are removed and the default text comes back." ok="Reset" danger onYes={P.reset} onClose={() => P.setAsk(false)} />}
    </Page>
  );
}
function Messages() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/contact-messages', { status: 'new' });
  const d = L.data, c = d?.counts || {};
  const set = async (m, status) => { try { await api.post(`/api/admin/c/contact-messages/${m.id}`, { status }); L.reload(); } catch (e) { toast(e.message); } };
  return (
    <Card title="Messages received" sub="Sent from the contact form. Reply by email.">
      <Tabs value={L.f.status || ''} onChange={(status) => L.set({ status })} items={[['new', 'New', c.new || 0], ['handled', 'Handled', c.handled || 0], ['', 'All']]} />
      <Table busy={L.busy} rows={d?.rows} empty={<div className="cx-empty"><b>No messages</b>Visitors who use the contact form show up here.</div>} cols={[
        { h: 'From', r: (m) => <div><b>{m.name}</b><div className="mut" style={{ fontSize: 12 }}><a href={'mailto:' + m.email} style={{ color: 'var(--a)' }}>{m.email}</a></div></div> },
        { h: 'Message', r: (m) => <div style={{ maxWidth: 420, whiteSpace: 'pre-wrap' }}>{m.message}</div> }, { h: 'Date', r: (m) => dt(m.at) },
        { h: 'Status', r: (m) => <Badge tone={m.status === 'new' ? 'warn' : 'ok'}>{m.status}</Badge> },
        { h: 'Actions', r: (m) => m.status === 'new' ? <Btn sm kind="pri" onClick={() => set(m, 'handled')}>Mark handled</Btn> : <Btn sm onClick={() => set(m, 'new')}>Reopen</Btn> },
      ]} />
      <Pager data={d} onPage={L.page} noun="messages" />
    </Card>
  );
}

// ---------- General help articles ----------
export function HelpArticles() {
  const { toast } = useCx();
  const { data, reload } = useGet('/api/admin/c/help');
  const [edit, setEdit] = useState(null), [ask, setAsk] = useState(null);
  const list = data?.articles;
  const save = async () => {
    try { await (edit.id ? api.put(`/api/admin/c/help/${edit.id}`, edit) : api.post('/api/admin/c/help', edit)); toast('Article saved'); setEdit(null); reload(); } catch (e) { toast(e.message); }
  };
  return (
    <Page title="General Help Articles" sub="The Help Centre in the app shows the published ones" actions={<Btn kind="pri" onClick={() => setEdit({ title: '', body: '', topic: 'General', published: true })}><Plus size={16} /> New article</Btn>}>
      <Card>
        <Table rows={list} empty={<div className="cx-empty"><b>No articles yet</b>Create your first help article for buyers and sellers.</div>} cols={[
          { h: 'Title', r: (a) => <div><b>{a.title}</b><div className="mut" style={{ fontSize: 12, maxWidth: 520, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.body}</div></div> },
          { h: 'Topic', r: (a) => <Badge tone="pink">{a.topic}</Badge> }, { h: 'Status', r: (a) => <Badge tone={a.published ? 'ok' : ''}>{a.published ? 'Published' : 'Draft'}</Badge> }, { h: 'Updated', r: (a) => dd(a.updatedAt) },
          { h: 'Actions', stop: true, r: (a) => <span style={{ display: 'flex', gap: 6 }}><Btn sm onClick={() => setEdit(a)}>Edit</Btn><Btn sm kind="bad" onClick={() => setAsk(a)}>Delete</Btn></span> },
        ]} />
      </Card>
      {edit && <Modal wide title={edit.id ? 'Edit article' : 'New article'} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="pri" onClick={save}>Save article</Btn></>}>
        <div className="cx-g2"><Field label="Title"><Txt v={edit.title} on={(v) => setEdit({ ...edit, title: v })} /></Field><Field label="Topic"><Txt v={edit.topic} on={(v) => setEdit({ ...edit, topic: v })} /></Field></div>
        <Field label="Article text"><Txt area rows={9} v={edit.body} on={(v) => setEdit({ ...edit, body: v })} /></Field>
        <Toggle on={edit.published} onChange={(v) => setEdit({ ...edit, published: v })} label="Published" sub="Drafts are hidden from the app." />
      </Modal>}
      {ask && <ConfirmModal title="Delete this article?" text={`“${ask.title}” is removed from the Help Centre.`} ok="Delete" danger onYes={async () => { try { await api.del(`/api/admin/c/help/${ask.id}`); toast('Deleted'); reload(); } catch (e) { toast(e.message); throw e; } }} onClose={() => setAsk(null)} />}
    </Page>
  );
}

// ---------- Business address ----------
export function BusinessAddress() {
  const { toast } = useCx();
  const { data, reload } = useGet('/api/admin/c/pages/business');
  const [d, setD] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setD(strip(data)); }, [data]);
  if (!d) return <Page title="Business Address"><div className="cx-empty">Loading...</div></Page>;
  const set = (k) => (v) => setD({ ...d, [k]: v });
  const india = d.country === 'India';
  const save = async () => { setBusy(true); try { await api.put('/api/admin/c/pages/business', d); toast('Business address saved'); reload(); } catch (e) { toast(e.message); } finally { setBusy(false); } };
  return (
    <Page title="Business Address" sub="Your business details. They appear on the Contact page and as the ship-from address on every order.">
      <Card title="Address details" sub={data.custom ? 'Saved. Shown on the Contact page and in order details.' : 'Not set yet. Fill this in and save.'}>
        <Field label="Business name *"><Txt v={d.name} on={set('name')} placeholder="Your business or company name" /></Field>
        <div className="cx-g2"><Field label="Email *"><Txt v={d.email} on={set('email')} placeholder="support@example.com" /></Field><Field label="Phone *"><Txt v={d.phone} on={set('phone')} placeholder="+91 98765 43210" /></Field></div>
        <Field label="Street address *"><Txt v={d.street} on={set('street')} placeholder="12 MG Road" /></Field>
        <Field label="Address line 2"><Txt v={d.line2} on={set('line2')} placeholder="Suite, floor, building (optional)" /></Field>
        <div className="cx-g3">
          <Field label="City *"><Txt v={d.city} on={set('city')} /></Field>
          <Field label="State *">{india ? <select className="cx-in" value={d.state} onChange={(e) => set('state')(e.target.value)}><option value="">Select state</option>{data.states.map((s) => <option key={s}>{s}</option>)}</select> : <Txt v={d.state} on={set('state')} />}</Field>
          <Field label={india ? 'PIN code *' : 'Postal code *'}><Txt v={d.zip} on={set('zip')} placeholder={india ? '560001' : ''} /></Field>
        </div>
        <Field label="Country"><select className="cx-in" value={india ? 'India' : 'Other'} onChange={(e) => setD({ ...d, country: e.target.value === 'India' ? 'India' : 'Other', state: '' })}><option>India</option><option>Other</option></select></Field>
        {!india && <Field label="Country name"><Txt v={d.country === 'Other' ? '' : d.country} on={set('country')} /></Field>}
        <Btn kind="pri" style={{ width: '100%', justifyContent: 'center' }} disabled={busy} onClick={save}><MapPin size={16} /> {busy ? 'Saving...' : 'Save address'}</Btn>
      </Card>
    </Page>
  );
}

// ---------- Shipping profiles ----------
export function ShippingProfiles() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/shipping-profiles');
  const [edit, setEdit] = useState(null), [ask, setAsk] = useState(null);
  const d = L.data, t = d?.totals || {};
  const save = async () => { try { await api.put(`/api/admin/c/shipping-profiles/${edit.id}`, { name: edit.name, weightG: edit.weightG, price: edit.price }); toast('Profile saved'); setEdit(null); L.reload(); } catch (e) { toast(e.message); } };
  return (
    <Page title="Shipping Profiles" sub="The weight and price presets that sellers create for their listings and shows">
      <div className="cx-stats"><Stat label="Profiles" value={t.profiles || 0} /><Stat label="Sellers with profiles" value={t.sellers || 0} /><Stat label="Average shipping price" value={fmt(t.avgPrice)} /></div>
      <Card>
        <div className="cx-bar"><SearchBox placeholder="Search by profile or seller..." value={L.f.q} onChange={(q) => L.set({ q })} /></div>
        <Table busy={L.busy} rows={d?.rows} empty={<div className="cx-empty"><b>No shipping profiles</b>Sellers get default profiles when they open the listing form.</div>} cols={[
          { h: 'Profile', r: (p) => <b>{p.name}</b> }, { h: 'Seller', r: (p) => <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Avatar name={p.seller} />@{p.seller}</span> },
          { h: 'Weight', r: (p) => (p.weightG >= 1000 ? (p.weightG / 1000).toFixed(p.weightG % 1000 ? 1 : 0) + ' kg' : p.weightG + ' g') }, { h: 'Price', r: (p) => <span className="num">{fmt(p.price)}</span> },
          { h: 'Used by', r: (p) => (p.listings + p.shows ? `${p.listings} listing${p.listings === 1 ? '' : 's'}, ${p.shows} show${p.shows === 1 ? '' : 's'}` : <span className="mut">Not used</span>) }, { h: 'Created', r: (p) => dd(p.at) },
          { h: 'Actions', stop: true, r: (p) => <span style={{ display: 'flex', gap: 6 }}><Btn sm onClick={() => setEdit({ ...p })}>Edit</Btn><Btn sm kind="bad" onClick={() => setAsk(p)}>Delete</Btn></span> },
        ]} />
        <Pager data={d} onPage={L.page} noun="profiles" />
      </Card>
      {edit && <Modal title={`Edit profile for @${edit.seller}`} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="pri" onClick={save}>Save</Btn></>}>
        <Field label="Name"><Txt v={edit.name} on={(v) => setEdit({ ...edit, name: v })} /></Field>
        <div className="cx-g2"><Field label="Weight (grams)"><Txt type="number" v={edit.weightG} on={(v) => setEdit({ ...edit, weightG: v })} /></Field><Field label="Shipping price (₹)"><Txt type="number" v={edit.price} on={(v) => setEdit({ ...edit, price: v })} /></Field></div>
      </Modal>}
      {ask && <ConfirmModal title="Delete this profile?" text={`“${ask.name}” by @${ask.seller}. Profiles that listings or shows still use can’t be deleted.`} ok="Delete" danger onYes={async () => { try { await api.del(`/api/admin/c/shipping-profiles/${ask.id}`); toast('Deleted'); L.reload(); } catch (e) { toast(e.message); throw e; } }} onClose={() => setAsk(null)} />}
    </Page>
  );
}

// ---------- Pending approvals ----------
export function Approvals() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/approvals', { status: 'pending' });
  const [rej, setRej] = useState(null), [why, setWhy] = useState(''), [on, setOn] = useState(null);
  const d = L.data, c = d?.counts || {};
  useEffect(() => { if (d && on === null) setOn(d.enabled); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const decide = async (u, action, note) => { try { await api.post(`/api/admin/c/approvals/${u.id}`, { action, note }); toast(action === 'approve' ? `@${u.username} can sell now` : 'Application rejected'); L.reload(); } catch (e) { toast(e.message); } };
  const flip = async (v) => { try { await api.put('/api/admin/c/settings', { seller_approval: v }); setOn(v); toast(v ? 'New sellers now need approval' : 'Anyone can sell again'); } catch (e) { toast(e.message); } };
  return (
    <Page title="Pending Approvals" sub="Review people who applied to become sellers">
      <Card><Toggle on={!!on} onChange={flip} label="Require approval for new sellers" sub="Off: every account can sell straight away. On: new accounts apply when they tap Sell and can’t list, go live or create shows until you approve them. Accounts that already sell are not affected." /></Card>
      <div className="cx-stats"><Stat label="Pending approvals" value={c.pending || 0} sub="Users awaiting seller approval" tone={c.pending ? 'bad' : undefined} /><Stat label="On this page" value={d?.rows?.length || 0} sub="Applications to review" /></div>
      <Card title="Seller applications">
        <Tabs value={L.f.status} onChange={(status) => L.set({ status })} items={[['pending', 'Pending', c.pending || 0], ['rejected', 'Rejected', c.rejected || 0], ['approved', 'Approved', c.approved || 0]]} />
        <div className="cx-bar"><SearchBox placeholder="Search users..." value={L.f.q} onChange={(q) => L.set({ q })} /></div>
        <Table busy={L.busy} rows={d?.rows} empty={<div className="cx-empty"><b>No {L.f.status} applications</b>{L.f.status === 'pending' ? 'All seller applications have been reviewed.' : 'Nothing here.'}</div>} cols={[
          { h: 'User', r: (u) => <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Avatar name={u.username} /><div><b>@{u.username}</b><div className="mut" style={{ fontSize: 12 }}>{u.email}</div></div></span> },
          { h: 'What they plan to sell', r: (u) => <div style={{ maxWidth: 380 }}>{u.note || '—'}</div> }, { h: 'Applied', r: (u) => dd(u.at) },
          { h: 'Actions', stop: true, r: (u) => u.status === 'pending' ? <span style={{ display: 'flex', gap: 6 }}><Btn sm kind="pri" onClick={() => decide(u, 'approve')}>Approve</Btn><Btn sm kind="bad" onClick={() => { setWhy(''); setRej(u); }}>Reject</Btn></span> : <Badge tone={u.status === 'approved' ? 'ok' : 'bad'}>{u.status}</Badge> },
        ]} />
        <Pager data={d} onPage={L.page} noun="applications" />
      </Card>
      {rej && <Modal title={`Reject @${rej.username}?`} onClose={() => setRej(null)} footer={<><Btn onClick={() => setRej(null)}>Cancel</Btn><Btn kind="bad" onClick={async () => { await decide(rej, 'reject', why); setRej(null); }}>Reject application</Btn></>}>
        <Field label="Reason (the applicant sees it)"><Txt area v={why} on={setWhy} maxLength={300} placeholder="Optional" /></Field>
      </Modal>}
    </Page>
  );
}

// ---------- Flagged auctions ----------
export function FlaggedAuctions() {
  const L = useList('/api/admin/c/flagged-auctions');
  const d = L.data;
  return (
    <Page title="Flagged Auctions" sub="Lots that ended with a winning bidder but have no order behind them, so nobody was charged. Usually the winner removed the order from their cart.">
      <Card title="Closed without charging" actions={<Badge tone={d?.total ? 'bad' : 'ok'}>{d?.total || 0} to review</Badge>}>
        <div className="cx-bar"><SearchBox placeholder="Search by lot, seller or winner..." value={L.f.q} onChange={(q) => L.set({ q })} /></div>
        <Table busy={L.busy} rows={d?.rows} empty={<div className="cx-empty"><b>No auctions need review</b>Every won lot has an order.</div>} cols={[
          { h: 'Lot', r: (a) => <div><b>{a.title}</b><div className="mut" style={{ fontSize: 12 }}>#{a.id}</div></div> }, { h: 'Seller', r: (a) => '@' + a.seller }, { h: 'Winner', r: (a) => '@' + a.winner },
          { h: 'Winning bid', r: (a) => <span className="num">{fmt(a.amount)}</span> }, { h: 'Ended', r: (a) => dt(a.endedAt) },
        ]} />
        <Pager data={d} onPage={L.page} noun="lots" />
      </Card>
    </Page>
  );
}

// ---------- Profile ----------
export function Profile({ user }) {
  const { toast } = useCx();
  const [pw, setPw] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setErr('');
    if (pw.next !== pw.again) { setErr('The new passwords don’t match'); return; }
    setBusy(true);
    try { await api.post('/api/me/password', { current: pw.current, next: pw.next }); setPw(null); toast('Password changed'); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Page title="My Profile" sub="Manage your account information and security">
      <Card title="Profile information" sub="Admin access comes from the ADMIN_EMAILS setting on the server.">
        <div style={{ display: 'grid', placeItems: 'center', margin: '4px 0 18px' }}><span className="cx-bigav">{user.username.slice(0, 2).toUpperCase()}</span></div>
        <dl className="cx-kv" style={{ marginBottom: 0 }}><dt>Username</dt><dd>@{user.username}</dd><dt>Email</dt><dd>{user.email}</dd><dt>Role</dt><dd><Badge tone="pink">Admin</Badge></dd></dl>
      </Card>
      <Card title="Change password" sub="Update your account password"><Btn onClick={() => { setErr(''); setPw({ current: '', next: '', again: '' }); }}><Lock size={16} /> Change password</Btn></Card>
      {pw && <Modal title="Change password" onClose={() => setPw(null)} footer={<><Btn onClick={() => setPw(null)}>Cancel</Btn><Btn kind="pri" disabled={busy || !pw.current || pw.next.length < 8} onClick={save}>{busy ? 'Saving...' : 'Save password'}</Btn></>}>
        <Field label="Current password"><Txt type="password" autoComplete="current-password" v={pw.current} on={(v) => setPw({ ...pw, current: v })} /></Field>
        <Field label="New password" hint="8 to 72 characters"><Txt type="password" autoComplete="new-password" v={pw.next} on={(v) => setPw({ ...pw, next: v })} /></Field>
        <Field label="Repeat new password"><Txt type="password" autoComplete="new-password" v={pw.again} on={(v) => setPw({ ...pw, again: v })} /></Field>
        {err && <div className="cx-err">{err}</div>}
      </Modal>}
    </Page>
  );
}
