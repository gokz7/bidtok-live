import { useCallback, useEffect, useState } from 'react';
import { Radio, Globe, Plus, CalendarPlus, Package, LayoutDashboard, Search, Trash2, Pencil, Ban, Bot } from 'lucide-react';
import { api, mediaUrl } from '../../api.js';
import { PageHead, Empty, Confirm, money } from '../../ui.jsx';
import { Seg, isVideo, GoodFor } from './kit.jsx';
import { Sheet } from '../../ui.jsx';

const FMT = { auction: 'Auction', buy_now: 'Buy It Now', giveaway: 'Giveaway' };
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'No date yet');
const Thumb = ({ u }) => <span className="wlot-img big">{u && !isVideo(u) ? <img src={mediaUrl(u)} alt="" /> : null}</span>;

// Seller Hub: My inventory and My shows in one place.
export default function SellerHub({ onBack, nav, onOpen, onStartShow, onOpenShow, toast, startTab = 'shows' }) {
  const [tab, setTab] = useState(startTab);
  return (
    <div className="app flush">
      <PageHead title="Seller Hub" onBack={onBack} />
      <div className="hub-quick">
        <button onClick={() => nav('sales')}><Package size={20} />Sales to ship</button>
        <button onClick={() => nav('dashboard')}><LayoutDashboard size={20} />Dashboard</button>
      </div>
      <div style={{ padding: '0 16px 4px' }}><button className="btn btn-ghost btn-block" onClick={() => nav('import')}><Globe size={18} />Import products from my website</button></div>
      <div style={{ padding: '4px 16px 12px' }}><Seg value={tab} onChange={setTab} options={[['shows', 'My shows'], ['inventory', 'Inventory']]} /></div>
      {tab === 'shows' ? <Shows nav={nav} toast={toast} onStartShow={onStartShow} onOpenShow={onOpenShow} /> : <Inventory nav={nav} onOpen={onOpen} toast={toast} />}
    </div>
  );
}

function Shows({ nav, toast, onStartShow, onOpenShow }) {
  const [tab, setTab] = useState('upcoming');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [ask, setAsk] = useState(null);
  const load = useCallback(() => api.get(`/api/shows?tab=${tab}&q=${encodeURIComponent(q)}`).then(setData).catch((e) => toast(e.message)), [tab, q, toast]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]); // shows start and end while you're away
  const TABS = [['upcoming', 'Upcoming'], ['drafts', 'Drafts'], ['live', 'Live'], ['past', 'Past']];
  async function cancel(s) {
    try { await api.post(`/api/shows/${s.id}/cancel`); toast(s.status === 'draft' ? 'Draft deleted' : 'Show cancelled'); setAsk(null); load(); } catch (e) { toast(e.message); }
  }
  return (
    <div className="hub-body">
      <button className="btn btn-accent btn-block" onClick={() => nav('showwiz')}><CalendarPlus size={18} />Schedule a show</button>
      <div className="hub-search"><Search size={18} /><input placeholder="Search shows by title or category" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="hub-tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{data ? ` (${data.counts[k]})` : ''}</button>)}</div>
      {!data ? <div className="empty">Loading...</div> : data.shows.length === 0 ? (
        <Empty icon={CalendarPlus} title={q ? 'No shows match' : tab === 'upcoming' ? 'No upcoming shows' : tab === 'drafts' ? 'No drafts' : tab === 'live' ? 'Nothing live right now' : 'No past shows'} text={tab === 'upcoming' && !q ? 'Schedule a show so buyers know when to join.' : undefined} />
      ) : data.shows.map((s) => (
        <div key={s.id} className="hcard">
          <Thumb u={s.thumbnail} />
          <div className="grow">
            <b>{s.title || 'Untitled show'}</b>
            <em>{when(s.startsAt)}</em>
            <em>{s.itemCount} product{s.itemCount === 1 ? '' : 's'}{s.category ? ` · ${s.category}` : ''}{s.status === 'cancelled' ? ' · Cancelled' : ''}</em>
            {s.status === 'scheduled' && <div className="hcard-act"><button className="go" onClick={() => onStartShow(s)}><Radio size={14} />Start show</button></div>}
            {s.status === 'live' && <div className="hcard-act"><button className="go" onClick={() => onOpenShow(s)}><Radio size={14} />Open live show</button></div>}
            {(s.status === 'draft' || s.status === 'scheduled') && (
              <div className="hcard-act">
                <button onClick={() => nav('showwiz', { id: s.id })}><Pencil size={14} />{s.status === 'draft' ? 'Continue' : 'Edit'}</button>
                <button className="dng" onClick={() => setAsk(s)}>{s.status === 'draft' ? <Trash2 size={14} /> : <Ban size={14} />}{s.status === 'draft' ? 'Delete' : 'Cancel show'}</button>
              </div>
            )}
          </div>
        </div>
      ))}
      {ask && <Confirm title={ask.status === 'draft' ? 'Delete this draft?' : 'Cancel this show?'} text={ask.status === 'draft' ? 'The draft will be removed. Your products stay in your inventory.' : 'The show will move to Past as cancelled. Your products stay in your inventory.'} ok={ask.status === 'draft' ? 'Delete' : 'Cancel show'} onYes={() => cancel(ask)} onNo={() => setAsk(null)} />}
    </div>
  );
}

function Inventory({ nav, onOpen, toast }) {
  const [f, setF] = useState('all');
  const [items, setItems] = useState(null);
  const [ask, setAsk] = useState(null);
  const [tagFor, setTagFor] = useState(null); // the listing whose Good for tags are being edited
  const [tags, setTags] = useState([]);
  async function saveTags() { try { await api.put(`/api/listings/${tagFor.id}/tags`, { goodFor: tags }); toast('Tags saved'); setTagFor(null); load(); } catch (e) { toast(e.message); } }
  const load = useCallback(() => api.get('/api/listings').then((r) => setItems(r.listings)).catch((e) => toast(e.message)), [toast]);
  useEffect(() => { load(); }, [load]);
  const shown = (items || []).filter((l) => f === 'all' || l.status === f);
  async function del(l) { try { await api.del(`/api/listings/${l.id}`); toast('Deleted'); setAsk(null); load(); } catch (e) { toast(e.message); setAsk(null); } }
  return (
    <div className="hub-body">
      <button className="btn btn-accent btn-block" onClick={() => nav('listing')}><Plus size={18} />List an item</button>
      <div className="hub-tabs">{[['all', 'All'], ['draft', 'Drafts'], ['published', 'Published']].map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}{items ? ` (${k === 'all' ? items.length : items.filter((x) => x.status === k).length})` : ''}</button>)}</div>
      {!items ? <div className="empty">Loading...</div> : shown.length === 0 ? <Empty icon={Package} title="Nothing here yet" text="List an item to build your inventory." /> : shown.map((l) => (
        <div key={l.id} className="hcard">
          <Thumb u={l.media[0]} />
          <div className="grow">
            <b>{l.title || 'Untitled listing'}</b>
            <em>{FMT[l.format]}{l.price ? ` · ${money(l.price)}` : ''} · Qty {l.quantity}</em>
            <em>{l.status === 'draft' ? 'Draft' : l.auctionId ? 'On sale now' : l.shows ? `In ${l.shows} show${l.shows > 1 ? 's' : ''}` : 'Reserved for live shows'}</em>
            <div className="hcard-act">
              {l.status === 'draft' && <button onClick={() => nav('listing', { id: l.id })}><Pencil size={14} />Continue</button>}
              {l.auctionId && <button onClick={() => onOpen(l.auctionId)}>View</button>}
              {l.auctionId && l.format === 'buy_now' && <button onClick={() => nav('post', { lot: l.auctionId })}><Bot size={14} />AI avatar video</button>}
              {l.auctionId && l.format === 'buy_now' && <button onClick={() => { setTagFor(l); setTags(l.goodFor || []); }}>Good for{l.goodFor?.length ? ` (${l.goodFor.length})` : ''}</button>}
              <button className="dng" onClick={() => setAsk(l)}><Trash2 size={14} />Delete</button>
            </div>
          </div>
        </div>
      ))}
      {tagFor && (
        <Sheet title="Good for" onClose={() => setTagFor(null)} footer={<button className="btn btn-accent btn-block" onClick={saveTags}>Save tags</button>}>
          <p className="mini" style={{ margin: '0 0 8px' }}>{tagFor.title}. Tag only what is true for this item.</p>
          <GoodFor value={tags} onChange={setTags} suggestFrom={() => ({ title: tagFor.title, description: tagFor.description, category: tagFor.category })} />
        </Sheet>
      )}
      {ask && <Confirm title="Delete this listing?" text={ask.auctionId ? 'It will be taken off sale right away. Orders already placed are not affected.' : 'It will also be removed from any shows that use it.'} ok="Delete" onYes={() => del(ask)} onNo={() => setAsk(null)} />}
    </div>
  );
}
