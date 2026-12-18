import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Page, Card, Stat, Badge, Btn, Tabs, SearchBox, Select, Table, Pager, Modal, ConfirmModal, Menu, Thumb, Toggle, OrderBadge, useList, useGet, useCx, fmt, dt, dd, oid } from './kit.jsx';

// ---------- Shows ----------
const SHOW_TONE = { live: 'bad', scheduled: 'info', ended: '', cancelled: 'warn' };
function ShowDetail({ id, onClose }) {
  const { data: s } = useGet(`/api/admin/c/shows/${id}`);
  if (!s) return <Modal title="Show" onClose={onClose}>Loading...</Modal>;
  return (
    <Modal wide title={s.title || 'Untitled show'} onClose={onClose}>
      <dl className="cx-kv"><dt>Host</dt><dd>@{s.host}</dd><dt>Status</dt><dd><Badge tone={SHOW_TONE[s.status]}>{s.status}</Badge></dd><dt>Category</dt><dd>{s.category || '—'}</dd><dt>Scheduled</dt><dd>{dt(s.startsAt)}</dd><dt>Went live</dt><dd>{dt(s.startedAt)}</dd><dt>Ended</dt><dd>{dt(s.endedAt)}</dd>{s.description && <><dt>About</dt><dd>{s.description}</dd></>}</dl>
      <div className="cx-2">
        <div><h4 style={{ margin: '0 0 6px' }}>Lots ({s.lots.length})</h4>{!s.lots.length ? <p className="mut">No lots yet.</p> : <ul className="cx-list">{s.lots.map((l) => <li key={l.id}><div className="grow"><b>{l.title}</b><span>{l.kind === 'fixed' ? 'Buy now' : l.bids + ' bids'} · {fmt(l.price)}</span></div><Badge tone={l.removed ? 'bad' : l.status === 'active' ? 'ok' : ''}>{l.removed ? 'Removed' : l.status}</Badge></li>)}</ul>}</div>
        <div><h4 style={{ margin: '0 0 6px' }}>Orders from this show</h4>{!s.orders.length ? <p className="mut">No orders yet.</p> : <ul className="cx-list">{s.orders.map((o) => <li key={o.id}><div className="grow"><b>{o.title}</b><span>{oid(o.id)} · @{o.buyer}</span></div><OrderBadge s={o.state} /><b className="num">{fmt(o.amount)}</b></li>)}</ul>}</div>
      </div>
    </Modal>
  );
}
export function Shows() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/shows');
  const [view, setView] = useState(null), [ask, setAsk] = useState(null);
  const d = L.data, c = d?.counts || {};
  const down = async (s) => { try { await api.post(`/api/admin/shows/${s.id}/takedown`); toast('Show taken down'); L.reload(); } catch (e) { toast(e.message); throw e; } };
  return (
    <Page title="Live Shows" sub="Manage and monitor all live shopping shows">
      <div className="cx-stats"><Stat label="Total" value={c.all || 0} /><Stat label="Live now" value={c.live || 0} tone={c.live ? 'bad' : undefined} /><Stat label="Upcoming" value={c.scheduled || 0} tone="a" /><Stat label="Ended" value={c.ended || 0} /><Stat label="Taken down" value={c.cancelled || 0} /></div>
      <Card>
        <Tabs value={L.f.status || ''} onChange={(status) => L.set({ status })} items={[['', 'All'], ['live', 'Live'], ['scheduled', 'Scheduled'], ['ended', 'Ended'], ['cancelled', 'Taken down']]} />
        <div className="cx-bar"><SearchBox placeholder="Search by title or host..." value={L.f.q} onChange={(q) => L.set({ q })} /></div>
        {L.err && <div className="cx-err">{L.err}</div>}
        <Table busy={L.busy} rows={d?.rows} onRow={(s) => setView(s.id)} cols={[
          { h: 'Show', r: (s) => <div className="cx-cell"><Thumb url={s.thumbnail} emoji={'\u{1F4FA}'} /><div><div className="t">{s.title || 'Untitled'}</div><div className="s">{s.category || 'No category'}</div></div></div> },
          { h: 'Host', r: (s) => '@' + s.host }, { h: 'Lots', r: (s) => s.items }, { h: 'Sales', r: (s) => s.sales }, { h: 'Revenue', r: (s) => <span className="num">{fmt(s.revenue)}</span> },
          { h: 'Date', r: (s) => dt(s.startedAt || s.startsAt) },
          { h: 'Status', r: (s) => <Badge tone={SHOW_TONE[s.status]}>{s.status === 'cancelled' ? 'taken down' : s.status}</Badge> },
          { h: 'Actions', stop: true, r: (s) => <Menu items={[['View details', () => setView(s.id)], ['live', 'scheduled'].includes(s.status) && ['Take down', () => setAsk(s), true]]} /> },
        ]} />
        <Pager data={d} onPage={L.page} noun="shows" />
      </Card>
      {view && <ShowDetail id={view} onClose={() => setView(null)} />}
      {ask && <ConfirmModal danger title="Take down this show?" ok="Take down" text={`“${ask.title}” by @${ask.host} ends now and its lots are removed. Nobody is charged.`} onYes={() => down(ask)} onClose={() => setAsk(null)} />}
    </Page>
  );
}

// ---------- Categories ----------
export function Categories() {
  const { toast } = useCx();
  const L = useGet('/api/admin/c/categories');
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [edit, setEdit] = useState(null), [ask, setAsk] = useState(null);
  const call = async (fn, ok) => { try { await fn(); toast(ok); L.reload(); } catch (e) { toast(e.message); throw e; } };
  const rows = (L.data?.categories || []).filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Categories" sub="These are the categories sellers pick from and buyers browse. Changes apply to the app straight away.">
      <Card>
        <div className="cx-bar">
          <SearchBox placeholder="Search categories..." value={q} onChange={setQ} />
          <input className="cx-in" placeholder="New category name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && call(() => api.post('/api/admin/c/categories', { name }), 'Category added').then(() => setName('')).catch(() => {})} />
          <Btn kind="pri" disabled={name.trim().length < 2} onClick={() => call(() => api.post('/api/admin/c/categories', { name }), 'Category added').then(() => setName('')).catch(() => {})}>Add category</Btn>
        </div>
        {L.err && <div className="cx-err">{L.err}</div>}
        <Table rows={L.data ? rows : null} cols={[
          { h: 'Name', r: (c) => <b>{c.name}</b> }, { h: 'Live listings', r: (c) => c.live }, { h: 'All-time listings', r: (c) => c.total },
          { h: 'Status', r: (c) => (c.active ? <Badge tone="ok">Shown in app</Badge> : <Badge>Hidden</Badge>) },
          { h: 'Actions', r: (c) => <Menu items={[['Rename', () => setEdit(c)], [c.active ? 'Hide from app' : 'Show in app', () => call(() => api.put(`/api/admin/c/categories/${c.id}`, { active: !c.active }), c.active ? 'Category hidden' : 'Category shown')], ['Delete', () => setAsk(c), true]]} /> },
        ]} />
        <p className="mut" style={{ marginBottom: 0 }}>{rows.length} categories. Hiding keeps existing listings; deleting needs the category to be unused.</p>
      </Card>
      {edit && <RenameModal c={edit} onClose={() => setEdit(null)} onSave={(n) => call(() => api.put(`/api/admin/c/categories/${edit.id}`, { name: n }), 'Category renamed')} />}
      {ask && <ConfirmModal danger title="Delete category?" ok="Delete" text={`“${ask.name}” is removed. ${ask.total ? 'It has listings, so this will be refused. Hide it instead.' : ''}`} onYes={() => call(() => api.del(`/api/admin/c/categories/${ask.id}`), 'Category deleted')} onClose={() => setAsk(null)} />}
    </Page>
  );
}
function RenameModal({ c, onClose, onSave }) {
  const [v, setV] = useState(c.name);
  return <Modal title="Rename category" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="pri" disabled={v.trim().length < 2} onClick={async () => { try { await onSave(v); onClose(); } catch { /* shown as toast */ } }}>Save</Btn></>}>
    <input className="cx-in" style={{ width: '100%' }} value={v} maxLength={40} onChange={(e) => setV(e.target.value)} autoFocus />
    <p className="mut">{c.total} existing listing(s) move to the new name.</p>
  </Modal>;
}

// ---------- Disputes ----------
function Resolve({ title, d, actions, onClose, onDone, endpoint, children }) {
  const { toast } = useCx();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (action) => { setBusy(true); try { await api.post(endpoint, { action, note }); toast('Done'); onDone(); onClose(); } catch (e) { toast(e.message); } finally { setBusy(false); } };
  return (
    <Modal title={title} onClose={onClose} footer={d.status === 'open' ? <>{actions.map(([a, l, k]) => <Btn key={a} kind={k} disabled={busy} onClick={() => go(a)}>{l}</Btn>)}</> : null}>
      {children}
      {d.status === 'open' ? <><h4 style={{ margin: '14px 0 6px' }}>Note (the buyer sees it for disputes)</h4><textarea className="cx-in" rows={3} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></> : <p className="mut">Closed{d.note ? ': ' + d.note : '.'}</p>}
    </Modal>
  );
}
export function Disputes() {
  const L = useList('/api/admin/c/disputes', { status: 'open' });
  const { go } = useCx();
  const [view, setView] = useState(null);
  const d = L.data, c = d?.counts || {};
  return (
    <Page title="Disputes Management" sub="Buyers open these from their orders. Refund the buyer or reject the claim.">
      <Card>
        <Tabs value={L.f.status || ''} onChange={(status) => L.set({ status })} items={[['open', 'Open', c.open || 0], ['refunded', 'Refunded', c.refunded || 0], ['rejected', 'Rejected', c.rejected || 0], ['', 'All', c.all || 0]]} />
        <div className="cx-bar"><SearchBox placeholder="Search by buyer, seller or product..." value={L.f.q} onChange={(q) => L.set({ q })} /></div>
        <Table busy={L.busy} rows={d?.rows} onRow={setView} empty={<div className="cx-empty"><b>No disputes found</b>Buyers can report a problem on any paid order.</div>} cols={[
          { h: 'Dispute', r: (x) => <b>D-{String(x.id).padStart(3, '0')}</b> }, { h: 'Order', r: (x) => <div><div style={{ fontWeight: 600 }}>{x.title}</div><div className="mut" style={{ fontSize: 12 }}>{oid(x.orderId)}</div></div> },
          { h: 'Buyer', r: (x) => '@' + x.buyer }, { h: 'Seller', r: (x) => '@' + x.seller }, { h: 'Reason', r: (x) => x.reason }, { h: 'Amount', r: (x) => <span className="num">{fmt(x.amount)}</span> }, { h: 'Opened', r: (x) => dd(x.at) },
          { h: 'Status', r: (x) => <Badge tone={x.status === 'open' ? 'warn' : x.status === 'refunded' ? 'bad' : ''}>{x.status}</Badge> },
        ]} />
        <Pager data={d} onPage={L.page} noun="disputes" />
      </Card>
      {view && <Resolve title={`Dispute D-${String(view.id).padStart(3, '0')}`} d={view} endpoint={`/api/admin/c/disputes/${view.id}/resolve`} onClose={() => setView(null)} onDone={L.reload}
        actions={[['reject', 'Reject claim'], ['refund', `Refund ${fmt(view.amount)}`, 'pri']]}>
        <dl className="cx-kv"><dt>Order</dt><dd>{oid(view.orderId)} · {view.title} <button className="cx-btn sm" onClick={() => { setView(null); go('orders'); }}>Go to orders</button></dd><dt>Buyer</dt><dd>@{view.buyer}</dd><dt>Seller</dt><dd>@{view.seller}</dd><dt>Amount</dt><dd>{fmt(view.amount)}</dd><dt>Reason</dt><dd>{view.reason}</dd><dt>Details</dt><dd>{view.details || '—'}</dd>{view.evidence && <><dt>Saved text</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{view.evidence}</dd></>}<dt>Opened</dt><dd>{dt(view.at)}</dd></dl>
      </Resolve>}
    </Page>
  );
}

// ---------- Reports ----------
export function Reports() {
  const { toast } = useCx();
  const [tab, setTab] = useState('cases');
  const L = useList('/api/admin/c/reports', { status: 'open' });
  const A = useList('/api/admin/c/flagged-accounts');
  const [view, setView] = useState(null), [who, setWho] = useState(null), [ask, setAsk] = useState(null);
  const d = L.data, c = d?.counts || {};
  const kindLabel = { listing: 'Listing', show: 'Show', user: 'Account', post: 'Post', comment: 'Comment', message: 'Message' };
  const show = (a) => { setWho(a); L.set({ uid: a.userId, status: '' }); setTab('cases'); };
  const clear = () => { setWho(null); L.set({ uid: '', status: 'open' }); };
  const sus = async (a) => { try { await api.post(`/api/admin/users/${a.userId}/suspend`, { on: !a.suspended }); toast(a.suspended ? 'Account reinstated' : 'Account suspended'); A.reload(); } catch (e) { toast(e.message); throw e; } };
  return (
    <Page title="Reported Cases" sub="Reports from users about listings, shows, accounts, posts, comments and messages">
      <Tabs value={tab} onChange={setTab} items={[['cases', 'Cases'], ['accounts', 'Flagged accounts', A.data?.rows?.filter((x) => x.open).length || 0]]} />
      {tab === 'accounts' ? <Card title="Flagged accounts" sub="Accounts that were reported, directly or through their listings and shows. Repeat targets and more distinct reporters come first.">
        <div className="cx-bar"><SearchBox placeholder="Search by username..." value={A.f.q} onChange={(q) => A.set({ q })} /></div>
        <Table busy={A.busy} rows={A.data?.rows} onRow={show} empty={<div className="cx-empty"><b>No flagged accounts</b>Nobody has been reported yet.</div>} cols={[
          { h: 'Account', r: (a) => <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><b>@{a.username}</b>{a.suspended && <Badge tone="bad">Suspended</Badge>}</span> },
          { h: 'Open', r: (a) => (a.open ? <Badge tone="warn">{a.open} open</Badge> : <span className="mut">0</span>) }, { h: 'Total reports', r: (a) => a.total }, { h: 'Different reporters', r: (a) => a.reporters },
          { h: 'Most common reason', r: (a) => a.topReason }, { h: 'Action taken', r: (a) => a.actioned }, { h: 'Last report', r: (a) => dd(a.lastAt) },
          { h: 'Actions', stop: true, r: (a) => <span style={{ display: 'flex', gap: 6 }}><Btn sm onClick={() => show(a)}>View reports</Btn><Btn sm kind={a.suspended ? 'pri' : 'bad'} onClick={() => setAsk(a)}>{a.suspended ? 'Reinstate' : 'Suspend'}</Btn></span> },
        ]} />
        <Pager data={A.data} onPage={A.page} noun="accounts" />
      </Card> : <Card>
        {who && <div className="cx-bar"><Badge tone="pink">Showing reports about @{who.username}</Badge><Btn sm onClick={clear}>Clear</Btn></div>}
        <Tabs value={L.f.status || ''} onChange={(status) => L.set({ status })} items={[['open', 'Open', c.open || 0], ['actioned', 'Action taken', c.actioned || 0], ['dismissed', 'Dismissed', c.dismissed || 0], ['', 'All', c.all || 0]]} />
        <div className="cx-bar"><SearchBox placeholder="Search by reporter or reason..." value={L.f.q} onChange={(q) => L.set({ q })} /><Select label="Type" value={L.f.kind} onChange={(kind) => L.set({ kind })} options={[['', 'All types'], ['listing', 'Listings'], ['show', 'Shows'], ['user', 'Accounts'], ['post', 'Posts'], ['comment', 'Comments'], ['message', 'Messages']]} /></div>
        <Table busy={L.busy} rows={d?.rows} onRow={setView} empty={<div className="cx-empty"><b>No reports</b>Users can report from a room (flag button) or a seller’s page.</div>} cols={[
          { h: 'Report', r: (x) => <b>R-{String(x.id).padStart(3, '0')}</b> }, { h: 'Type', r: (x) => <Badge tone="pink">{kindLabel[x.kind]}</Badge> },
          { h: 'Reported', r: (x) => <div style={{ fontWeight: 600, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.target.label}</div> },
          { h: 'Reason', r: (x) => x.reason }, { h: 'By', r: (x) => '@' + x.reporter }, { h: 'Date', r: (x) => dd(x.at) },
          { h: 'Status', r: (x) => <Badge tone={x.status === 'open' ? 'warn' : x.status === 'actioned' ? 'bad' : ''}>{x.status === 'actioned' ? 'action taken' : x.status}</Badge> },
        ]} />
        <Pager data={d} onPage={L.page} noun="reports" />
      </Card>}
      {ask && <ConfirmModal title={ask.suspended ? 'Reinstate account?' : 'Suspend account?'} text={ask.suspended ? `@${ask.username} can sign in again.` : `@${ask.username} is signed out everywhere and their live lots end.`} ok={ask.suspended ? 'Reinstate' : 'Suspend'} danger={!ask.suspended} onYes={() => sus(ask)} onClose={() => setAsk(null)} />}
      {view && <Resolve title={`Report R-${String(view.id).padStart(3, '0')}`} d={view} endpoint={`/api/admin/c/reports/${view.id}/resolve`} onClose={() => setView(null)} onDone={L.reload}
        actions={[['dismiss', 'Dismiss'], view.kind !== 'user' && view.kind !== 'message' && !view.target.gone && ['takedown', { show: 'Take down show', post: 'Remove post', comment: 'Remove comment' }[view.kind] || 'Take down listing', 'bad'], ['suspend', view.kind === 'user' ? 'Suspend account' : view.kind === 'message' ? 'Suspend the sender' : 'Suspend the owner', 'bad']].filter(Boolean)}>
        <dl className="cx-kv"><dt>Type</dt><dd>{kindLabel[view.kind]}</dd><dt>Reported</dt><dd>{view.target.label}{view.target.gone ? ' (already removed)' : ''}</dd><dt>Reason</dt><dd>{view.reason}</dd><dt>Details</dt><dd>{view.details || '—'}</dd>{view.evidence && <><dt>Saved text</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{view.evidence}</dd></>}<dt>Reported by</dt><dd>@{view.reporter}</dd><dt>Date</dt><dd>{dt(view.at)}</dd></dl>
      </Resolve>}
    </Page>
  );
}

// ---------- Chat flags ----------
export function Flags() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/flags', { status: 'new' });
  const d = L.data, c = d?.counts || {};
  const [s, setS] = useState(null);
  useEffect(() => { if (d?.settings && !s) setS(d.settings); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const review = async (id, status) => { try { await api.post(`/api/admin/c/flags/${id}/review`, { status }); L.reload(); } catch (e) { toast(e.message); } };
  const save = async (patch, ok) => { try { const r = await api.put('/api/admin/c/settings', patch); setS(r); toast(ok); } catch (e) { toast(e.message); } };
  return (
    <Page title="Chat Flags" sub="Live-chat messages that may take buyers off the platform: phone numbers, emails, links, other apps and outside payments. Nobody is banned automatically.">
      <div className="cx-stats"><Stat label="New" value={c.new || 0} tone={c.new ? 'bad' : undefined} /><Stat label="Reviewed" value={c.reviewed || 0} tone="ok" /><Stat label="Dismissed" value={c.dismissed || 0} /></div>
      <Card title="Flagged messages">
        <div className="cx-bar">
          <Select label="Status" value={L.f.status} onChange={(status) => L.set({ status })} options={[['new', 'New'], ['reviewed', 'Reviewed'], ['dismissed', 'Dismissed'], ['', 'All']]} />
          <Select label="Reason" value={L.f.reason} onChange={(reason) => L.set({ reason })} options={[['', 'All reasons'], ['Phone number', 'Phone number'], ['Email address', 'Email address'], ['External link', 'External link'], ['Other app or payment', 'Other app or payment']]} />
          <SearchBox placeholder="Search message or user..." value={L.f.q} onChange={(q) => L.set({ q })} />
        </div>
        <Table busy={L.busy} rows={d?.rows} empty={<div className="cx-empty"><b>No flagged messages</b>Messages that look like they push buyers off the app show up here.</div>} cols={[
          { h: 'Message', r: (f) => <div style={{ maxWidth: 340 }}>{f.text}<div className="mut" style={{ fontSize: 12 }}>{f.lot ? 'In: ' + f.lot : ''}</div></div> },
          { h: 'User', r: (f) => '@' + f.username }, { h: 'Why', r: (f) => f.reasons.split(', ').map((r) => <Badge key={r} tone="warn">{r}</Badge>) },
          { h: 'Score', r: (f) => f.score }, { h: 'In chat', r: (f) => (f.hidden ? <Badge tone="ok">Hidden</Badge> : <Badge tone="bad">Was shown</Badge>) }, { h: 'Date', r: (f) => dt(f.at) },
          { h: 'Status', r: (f) => <Badge tone={f.status === 'new' ? 'warn' : f.status === 'reviewed' ? 'ok' : ''}>{f.status}</Badge> },
          { h: 'Actions', r: (f) => f.status === 'new' ? <span style={{ display: 'flex', gap: 6 }}><Btn sm kind="pri" onClick={() => review(f.id, 'reviewed')}>Reviewed</Btn><Btn sm onClick={() => review(f.id, 'dismissed')}>Dismiss</Btn></span> : <Btn sm onClick={() => review(f.id, 'new')}>Reopen</Btn> },
        ]} />
        <Pager data={d} onPage={L.page} noun="flags" />
      </Card>
      {s && <Card title="Settings" sub="How the filter behaves">
        <Toggle on={s.chat_hide === '1'} onChange={(v) => save({ chat_hide: v }, v ? 'Flagged messages will be held back' : 'Flagged messages will show in chat')} label="Hold back flagged messages" sub="The message is not shown in the chat. It is kept here with its original text, and the sender is told it wasn’t sent." />
        <div className="cx-bar"><label style={{ minWidth: 150 }}>Flag at score of</label><input className="cx-in" type="number" min={10} max={100} style={{ width: 90 }} value={s.chat_threshold} onChange={(e) => setS({ ...s, chat_threshold: e.target.value })} /> <span>/ 100</span><Btn onClick={() => save({ chat_threshold: s.chat_threshold }, 'Saved')}>Save</Btn><span className="mut">Phone/email = 60, link or payment app = 50, “call me” = 30. Lower flags more.</span></div>
        <div className="cx-bar"><label style={{ minWidth: 150 }}>Allowed domains</label><input className="cx-in grow" placeholder="example.com, myshop.in" value={s.chat_domains} onChange={(e) => setS({ ...s, chat_domains: e.target.value })} /><Btn onClick={() => save({ chat_domains: s.chat_domains }, 'Saved')}>Save</Btn></div>
      </Card>}
    </Page>
  );
}

// ---------- Settings & profile ----------
export function Settings({ user }) {
  const { toast, go } = useCx();
  const { data: s, reload } = useGet('/api/admin/c/settings');
  const [fee, setFee] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s && fee === '') setFee(s.fee_pct); }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => { try { await api.put('/api/admin/c/settings', { fee_pct: fee }); toast('Platform fee saved'); reload(); } catch (e) { toast(e.message); } };
  const clear = async () => { setBusy(true); try { const r = await api.post('/api/admin/clear', { confirm: typed }); toast(`Removed ${r.listings} listings and ${r.shows} shows`); setTyped(''); } catch (e) { toast(e.message); } finally { setBusy(false); } };
  return (
    <Page title="Settings" sub="Your account and platform settings">
      <Card title="My profile" sub="Admin access comes from the ADMIN_EMAILS setting on the server.">
        <dl className="cx-kv" style={{ marginBottom: 0 }}><dt>Username</dt><dd>@{user.username}</dd><dt>Email</dt><dd>{user.email}</dd><dt>Role</dt><dd><Badge tone="pink">Admin</Badge></dd></dl>
      </Card>
      <Card title="Platform fee" sub="The share of every paid order ShopOn keeps. Used in Revenue, Transactions and order details.">
        <div className="cx-bar"><input className="cx-in" type="number" min={0} max={50} step="0.5" style={{ width: 110 }} value={fee} onChange={(e) => setFee(e.target.value)} /><span>%</span><Btn kind="pri" disabled={fee === '' || fee === s?.fee_pct} onClick={save}>Save</Btn><span className="mut">Currency: ₹ INR</span></div>
      </Card>
      <Card title="Chat filter"><p style={{ margin: 0 }}>Flag score, hiding and allowed domains are in <a href="#flags" style={{ color: 'var(--a)' }} onClick={(e) => { e.preventDefault(); go('flags'); }}>Chat Flags</a>.</p></Card>
      <Card title="Danger zone" sub="Takes down every active listing and cancels every live or scheduled show. Orders and history stay.">
        <div className="cx-bar"><input className="cx-in" placeholder="Type REMOVE ALL" value={typed} onChange={(e) => setTyped(e.target.value)} style={{ width: 200 }} /><Btn kind="bad" disabled={typed !== 'REMOVE ALL' || busy} onClick={clear}>{busy ? 'Removing...' : 'Remove everything'}</Btn></div>
      </Card>
    </Page>
  );
}
