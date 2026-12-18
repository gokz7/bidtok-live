import { useEffect, useState } from 'react';
import { MessageCircle, Star, Store } from 'lucide-react';
import { api } from '../api.js';
import { Avatar, PageHead, Empty, useNow, Stars } from '../ui.jsx';
import { ReportSheet } from '../Moderation.jsx';
import { ProductCard, CardSkeletons } from '../Card.jsx';
import PostGrid from '../PostGrid.jsx';

// A seller's page, like a TikTok Shop storefront: their products and their videos.
export default function SellerPage({ me, sellerId, onBack, onOpen, onChat, toast }) {
  const [u, setU] = useState(null);
  const [rev, setRev] = useState(null);
  const [lots, setLots] = useState(null);
  const [askDel, setAskDel] = useState(null);
  const [posts, setPosts] = useState(null);
  const [following, setFollowing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [tab, setTab] = useState('shop');
  const now = useNow(1000);

  useEffect(() => {
    api.get(`/api/users/${sellerId}`).then((r) => { setU(r); setFollowing(!!r.following); }).catch((e) => toast(e.message));
    api.get(`/api/users/${sellerId}/reviews`).then(setRev).catch(() => {});
    api.get(`/api/auctions?seller=${sellerId}`).then((r) => setLots(r.auctions)).catch(() => setLots([]));
    api.get(`/api/users/${sellerId}/posts`).then((r) => setPosts(r.posts)).catch(() => setPosts([]));
  }, [sellerId, toast]);

  async function follow() {
    try { const r = await api.post(`/api/users/${sellerId}/follow`); setFollowing(r.following); setU((x) => ({ ...x, stats: { ...x.stats, followers: x.stats.followers + (r.following ? 1 : -1) } })); }
    catch (e) { toast(e.message); }
  }
  const mine = sellerId === me;
  const active = (lots || []).filter((a) => a.status === 'active');

  return (
    <div className="app flush">
      <PageHead title={u ? '@' + u.user.username : ''} onBack={onBack} />
      <div className="phead" style={{ paddingTop: 16 }}>
        <Avatar name={u?.user.username || '?'} red />
        <h2>{u ? '@' + u.user.username : <span className="sk" style={{ display: 'inline-block', width: 120, height: 20 }} />}</h2>
        {rev?.count > 0 && <div className="mini" style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center' }}><Stars value={rev.average} /> <b style={{ color: 'var(--text)' }}>{rev.average.toFixed(1)}</b> ({rev.count} reviews)</div>}
      </div>
      <div className="pstats">
        <div><b className="num">{u?.stats.following ?? '-'}</b><span className="mini">Following</span></div>
        <div><b className="num">{u?.stats.followers ?? '-'}</b><span className="mini">Followers</span></div>
        <div><b className="num">{active.length || (lots ? 0 : '-')}</b><span className="mini">Products</span></div>
      </div>
      {!mine && u && (
        <div className="pbtns" style={{ marginTop: 0, marginBottom: 6 }}>
          <button className={'btn ' + (following ? 'btn-ghost' : 'btn-accent')} onClick={follow}>{following ? 'Following' : 'Follow'}</button>
          <button className="btn btn-outline" onClick={() => onChat(sellerId, u.user.username)}><MessageCircle size={18} /> Message</button>
        </div>
      )}
      {!mine && u && <button className="btn btn-ghost btn-sm" style={{ margin: '0 auto 6px', display: 'flex' }} onClick={() => setReporting(true)}>Report this account</button>}
      {reporting && <ReportSheet kind="user" id={sellerId} toast={toast} onClose={() => setReporting(false)} />}
      <div className="tabs" style={{ top: 48, marginTop: 8 }}>
        <button className={'tab' + (tab === 'shop' ? ' on' : '')} onClick={() => setTab('shop')}>Shop</button>
        <button className={'tab' + (tab === 'videos' ? ' on' : '')} onClick={() => setTab('videos')}>Videos</button>
      </div>
      {tab === 'shop' && (!lots ? <CardSkeletons n={4} /> : active.length === 0
        ? <Empty icon={Store} title="Nothing for sale right now" text="Follow this seller to hear when they list something new." />
        : <div className="grid">{active.map((a, i) => (
          <div key={a.id}>
            <ProductCard a={a} delay={i} left={a.endsAt - now} onOpen={onOpen} />
            {mine && <button className={'del-btn' + (askDel === a.id ? ' arm' : '')} style={{ width: '100%', marginTop: 6 }}
              onClick={async () => { if (askDel !== a.id) { setAskDel(a.id); return; } setAskDel(null); try { await api.del(`/api/auctions/${a.id}`); toast('Deleted'); setLots((l) => l.filter((x) => x.id !== a.id)); } catch (e) { toast(e.message); } }}>
              {askDel === a.id ? 'Tap again to delete' : 'Delete'}</button>}
          </div>))}</div>)}
      {tab === 'videos' && <PostGrid posts={posts} onOpenLot={onOpen} toast={toast} />}
    </div>
  );
}
