import { useCallback, useEffect, useState } from 'react';
import { Heart, MessageCircle, Play, Film, Bot } from 'lucide-react';
import { api, mediaUrl } from './api.js';
import { Avatar, Empty, ago } from './ui.jsx';
import { AvatarFace, AVATARS } from './AiHost.jsx';
import { PostViewer } from './PostGrid.jsx';

// Home > Videos: the newest posts from everyone (or only people you follow), photo, video or AI avatar.
export default function VideoFeed({ onOpenLot, toast }) {
  const [tab, setTab] = useState('all'); // all | following
  const [posts, setPosts] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    try { setPosts((await api.get(tab === 'following' ? '/api/feed?tab=following' : '/api/feed')).posts); } catch (e) { toast?.(e.message); setPosts((p) => p || []); }
  }, [tab, toast]);
  useEffect(() => { setPosts(null); load(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  const like = async (p) => {
    try { const r = await api.post(`/api/posts/${p.id}/like`); setPosts((l) => l.map((x) => (x.id === p.id ? { ...x, liked: r.liked, likes: r.count } : x))); } catch (e) { toast?.(e.message); }
  };
  return (
    <div className="vfeed">
      <div className="seg" style={{ margin: '4px 0 12px' }}>
        <button type="button" className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>For you</button>
        <button type="button" className={tab === 'following' ? 'on' : ''} onClick={() => setTab('following')}>Following</button>
      </div>
      {!posts && [0, 1].map((i) => <div key={i} className="sk" style={{ height: 320, borderRadius: 14, marginBottom: 12 }} />)}
      {posts && posts.length === 0 && <Empty icon={Film} title={tab === 'following' ? 'Nothing from people you follow yet' : 'No videos yet'} text={tab === 'following' ? 'Follow sellers to see their posts here.' : 'Be the first: Sell, then Create a Post.'} />}
      {(posts || []).map((p) => {
        const av = p.ai && (AVATARS.find((x) => x.id === p.ai) || AVATARS[0]);
        return (
          <article key={p.id} className="vcard">
            <div className="vc-head"><Avatar name={p.username} /><b>@{p.username}</b><span className="mini">{ago(p.at)}</span></div>
            <button type="button" className="vc-media" onClick={() => setOpen(p)} aria-label="Open post">
              {p.ai && <span className="vc-ai" style={{ background: `radial-gradient(circle at 50% 30%, ${av.bg[0]}, ${av.bg[1]})` }}><AvatarFace id={p.ai} size={150} /><span className="badge vc-tag"><Bot size={12} /> AI HOST</span></span>}
              {!p.ai && p.mediaUrl && p.mediaType === 'image' && <img src={mediaUrl(p.mediaUrl)} alt="" loading="lazy" />}
              {!p.ai && p.mediaUrl && p.mediaType === 'video' && <video src={mediaUrl(p.mediaUrl) + '#t=0.1'} preload="metadata" muted playsInline />}
              {!p.ai && !p.mediaUrl && <span className="vc-ai plain">{p.auction?.emoji || '\u{1F6CD}'}</span>}
              {(p.ai || p.mediaType === 'video') && <span className="vc-play"><Play size={22} fill="currentColor" /></span>}
            </button>
            {p.caption && <p className="vc-cap">{p.caption}</p>}
            <div className="vc-act">
              <button type="button" className={'pv-like' + (p.liked ? ' on' : '')} onClick={() => like(p)} aria-pressed={p.liked} aria-label="Like"><Heart size={18} fill={p.liked ? 'currentColor' : 'none'} /> {p.likes}</button>
              <button type="button" className="pv-like" onClick={() => setOpen(p)} aria-label="Comments"><MessageCircle size={18} /> {p.comments}</button>
              {p.auction && <button type="button" className="btn btn-accent btn-sm" style={{ marginLeft: 'auto' }} onClick={() => onOpenLot(p.auction.id)}>{p.auction.kind === 'fixed' ? 'View product' : 'View lot'}</button>}
            </div>
          </article>
        );
      })}
      {open && <PostViewer post={open} onClose={() => { setOpen(null); load(); }} onOpenLot={onOpenLot} toast={toast} onDeleted={(id) => setPosts((l) => (l || []).filter((x) => x.id !== id))} />}
    </div>
  );
}
