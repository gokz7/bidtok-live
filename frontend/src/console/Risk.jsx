// Risk Review: listings scored by plain rules, plus an AI reading of the text. Every flag lists its reasons. Admins decide; nothing is removed automatically.
import { useState } from 'react';
import { api } from '../api.js';
import { Page, Card, Stat, Badge, Btn, Tabs, SearchBox, Select, Table, Pager, ConfirmModal, Thumb, useList, useGet, useCx, fmt, dd } from './kit.jsx';

const TONE = { high: 'bad', medium: 'warn', low: '' };

export function Risk() {
  const { toast } = useCx();
  const L = useList('/api/admin/c/risk', { status: 'open' });
  const S = useGet('/api/admin/c/risk/summary');
  const [ask, setAsk] = useState(null), [busy, setBusy] = useState('');
  const s = S.data || {};
  const refresh = () => { L.reload(); S.reload(); };
  async function act(x, action) {
    try { await api.post(`/api/admin/c/risk/${x.id}/review`, { action }); toast(action === 'clear' ? 'Marked as safe' : 'Listing taken down'); setAsk(null); refresh(); } catch (e) { toast(e.message); setAsk(null); }
  }
  async function recheck(x) {
    setBusy('r' + x.id);
    try { const r = await api.post(`/api/admin/c/risk/${x.id}/recheck`); toast(`Re-checked: score ${r.score}`); refresh(); } catch (e) { toast(e.message); } finally { setBusy(''); }
  }
  async function scan() {
    setBusy('scan');
    try { const r = await api.post('/api/admin/c/risk/scan'); toast(`Scored ${r.scanned} older listing${r.scanned === 1 ? '' : 's'}`); refresh(); } catch (e) { toast(e.message); } finally { setBusy(''); }
  }
  const d = L.data;
  return (
    <Page title="Risk Review" sub="Every new listing is scored by clear rules: price far below similar items, the same photo used by another seller, a new seller with an expensive item, contact details or outside payment in the text, and open reports. The AI reads the text for scam wording and writes the summary. You decide: nothing is removed automatically."
      actions={s.unscored > 0 ? <Btn sm onClick={scan} disabled={busy === 'scan'}>{busy === 'scan' ? 'Scoring...' : `Score ${s.unscored} older listing${s.unscored === 1 ? '' : 's'}`}</Btn> : null}>
      <div className="cx-stats">
        <Stat label="High risk, open" value={s.openHigh ?? '-'} tone={s.openHigh ? 'bad' : ''} />
        <Stat label="Medium risk, open" value={s.openMedium ?? '-'} tone={s.openMedium ? 'warn' : ''} />
        <Stat label="Cleared as safe" value={s.cleared ?? '-'} />
        <Stat label="Taken down" value={s.removed ?? '-'} />
      </div>
      <Card>
        <Tabs value={L.f.status} onChange={(status) => L.set({ status })} items={[['open', 'Needs review', (s.openHigh || 0) + (s.openMedium || 0)], ['cleared', 'Cleared', s.cleared || 0], ['removed', 'Taken down', s.removed || 0], ['all', 'All scored', s.scored || 0]]} />
        <div className="cx-bar">
          <SearchBox placeholder="Search by item or seller..." value={L.f.q} onChange={(q) => L.set({ q })} />
          <Select label="Risk" value={L.f.level} onChange={(level) => L.set({ level })} options={[['', 'All levels'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]} />
        </div>
        <Table busy={L.busy} rows={d?.rows} empty={<div className="cx-empty"><b>Nothing to review</b>New listings that look risky will appear here with the reasons.</div>} cols={[
          { h: 'Item', r: (x) => <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Thumb url={x.imageUrl} emoji={x.emoji} /><span><b>{x.title}</b><div className="mut" style={{ fontSize: 12 }}>#{x.id} · {x.category}{x.removed ? ' · removed' : ''}</div></span></span> },
          { h: 'Seller', r: (x) => <span><b>@{x.seller.username}</b><div className="mut" style={{ fontSize: 12 }}>{x.seller.ageDays === 0 ? 'joined today' : `${x.seller.ageDays} day${x.seller.ageDays === 1 ? '' : 's'} old`}</div></span> },
          { h: 'Price', r: (x) => <span className="num">{fmt(x.price)}</span> },
          { h: 'Risk', r: (x) => <Badge tone={TONE[x.level]}>{x.level} · {x.score}</Badge> },
          { h: 'Why', r: (x) => (
            <div style={{ maxWidth: 380, fontSize: 13, lineHeight: 1.45 }}>
              {x.reasons.length ? <ul style={{ margin: 0, paddingLeft: 16 }}>{x.reasons.map((r, i) => <li key={i}>{r.text} <span className="mut">(+{r.points})</span></li>)}</ul> : <span className="mut">No rule matched.</span>}
              {x.note && <div className="mut" style={{ marginTop: 6 }}>{x.note}</div>}
            </div>
          ) },
          { h: 'Scored', r: (x) => dd(x.at) },
          { h: 'Actions', stop: true, r: (x) => (x.status === 'open'
            ? <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><Btn sm kind="pri" onClick={() => act(x, 'clear')}>Safe</Btn><Btn sm kind="bad" onClick={() => setAsk(x)} disabled={x.removed}>Take down</Btn><Btn sm onClick={() => recheck(x)} disabled={busy === 'r' + x.id}>{busy === 'r' + x.id ? '...' : 'Re-check'}</Btn></span>
            : <Badge tone={x.status === 'removed' ? 'bad' : 'ok'}>{x.status === 'removed' ? 'taken down' : 'cleared'}</Badge>) },
        ]} />
        <Pager data={d} onPage={L.page} noun="listings" />
      </Card>
      {ask && <ConfirmModal title="Take this listing down?" text={`"${ask.title}" is removed from sale straight away. Orders already placed are not affected.`} ok="Take down" danger onYes={() => act(ask, 'takedown')} onClose={() => setAsk(null)} />}
    </Page>
  );
}
