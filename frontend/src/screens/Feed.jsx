import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, MessageCircle, Send, Trash2, Share2, Search, ShoppingCart, Flag } from 'lucide-react';
import { api, mediaUrl, uploadMedia } from '../api.js';
import { money, ago, shareLot, Sheet } from '../ui.jsx';
import MediaPicker from '../Media.jsx';
import AiPostForm from '../AiPostForm.jsx';
import { ReportSheet } from '../Moderation.jsx';

export function Composer({ user, toast, onPosted, onClose, aiOnly, lot0 }) {
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState(null);
  const [lots, setLots] = useState([]);
  const [lot, setLot] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(aiOnly ? 'ai' : 'media'); // media | ai

  useEffect(() => {
    if (user.role !== 'seller') return;
    api.get('/api/auctions').then((r) => setLots(r.auctions.filter((a) => a.sellerId === user.id && a.status === 'active'))).catch(() => {});
  }, [user]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      let media = {};
      if (file) { const up = await uploadMedia(file); media = { mediaUrl: up.url, mediaType: up.type }; }
      const r = await api.post('/api/posts', { caption, ...media, auctionId: lot || undefined });
      onPosted(r.post);
    } catch (e2) {
      toast(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="composer" onSubmit={submit}>
      <div className="row-between"><b>{aiOnly ? 'Sell with an AI avatar' : 'New post'}</b><button type="button" className="link" onClick={onClose}>Cancel</button></div>
      {!aiOnly && <div className="seg" style={{ marginTop: 10 }}>
        <button type="button" className={mode === 'media' ? 'on' : ''} onClick={() => setMode('media')}>Photo / video</button>
        <button type="button" className={mode === 'ai' ? 'on' : ''} onClick={() => setMode('ai')}>AI avatar video</button>
      </div>}
      {mode === 'ai' ? <AiPostForm lots={lots} lot0={lot0} toast={toast} onPosted={onPosted} /> : <>
      <MediaPicker file={file} onChange={setFile} accept="image/*,video/*" label="Add photo or video" />
      <textarea className="input" rows={3} maxLength={300} placeholder="Write a caption..." value={caption} onChange={(e) => setCaption(e.target.value)} style={{ marginTop: 10, resize: 'none' }} />
      {lots.length > 0 && (
        <select className="input" value={lot} onChange={(e) => setLot(e.target.value)} style={{ marginTop: 10 }}>
          <option value="">Link a product or live lot (optional)</option>
          {lots.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      )}
      <button className="btn btn-accent btn-block" style={{ marginTop: 12 }} disabled={busy || (!caption.trim() && !file)}>{busy ? 'Posting...' : 'Post'}</button>
      </>}
    </form>
  );
}

function PostCard({ post, onChange, onDelete, onOpenRoom, toast }) {
  const [open, setOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [rep, setRep] = useState(null); // { kind, id } being reported
  const [comments, setComments] = useState(null);
  const [text, setText] = useState('');
  const [burst, setBurst] = useState(0);
  const last = useRef(0);

  // double-tap anywhere on the post to like it, like TikTok
  function tap() {
    const t = Date.now();
    if (t - last.current < 320) { last.current = 0; setBurst((n) => n + 1); if (!post.liked) like(); } else last.current = t;
  }

  async function like() {
    const was = post.liked;
    onChange({ ...post, liked: !was, likes: post.likes + (was ? -1 : 1) }); // optimistic
    try {
      const r = await api.post(`/api/posts/${post.id}/like`);
      onChange({ ...post, liked: r.liked, likes: r.count });
    } catch (e) { onChange(post); toast(e.message); }
  }
  async function follow() {
    try {
      const r = await api.post(`/api/users/${post.userId}/follow`);
      onChange({ ...post, following: r.following }, true);
    } catch (e) { toast(e.message); }
  }
  async function remove() {
    if (!confirmDel) {
      setConfirmDel(true);
      setTimeout(() => setConfirmDel(false), 3000); // second tap within 3s confirms
      return;
    }
    try { await api.del(`/api/posts/${post.id}`); onDelete(post.id); } catch (e) { toast(e.message); setConfirmDel(false); }
  }
  async function toggleComments() {
    const next = !open;
    setOpen(next);
    if (next && comments === null) {
      try { setComments((await api.get(`/api/posts/${post.id}/comments`)).comments); } catch (e) { toast(e.message); }
    }
  }
  async function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    try {
      const r = await api.post(`/api/posts/${post.id}/comments`, { text: t });
      setComments((c) => [...(c || []), r.comment]);
      onChange({ ...post, comments: post.comments + 1 });
      setText('');
    } catch (e2) { toast(e2.message); }
  }

  const url = mediaUrl(post.mediaUrl);
  const a = post.auction;
  return (
    <>
    <article className="reel" onClick={tap}>
      {burst > 0 && <Heart key={burst} className="heart-burst" size={92} fill="currentColor" strokeWidth={0} />}
      {url && post.mediaType === 'image' && <img className="reel-media" src={url} alt="" loading="lazy" />}
      {url && post.mediaType === 'video' && <video className="reel-media" src={url} autoPlay muted loop playsInline preload="metadata" onClick={(e) => (e.target.paused ? e.target.play() : e.target.pause())} />}
      {!url && <div className="reel-emoji">{a ? (a.imageUrl ? <img className="reel-media" src={mediaUrl(a.imageUrl)} alt="" /> : a.emoji) : '\u{1F6CD}'}</div>}

      <div className="reel-rail">
        <div className="reel-av">
          <span className="avatar">{post.username[0].toUpperCase()}</span>
          {!post.isMine && <button className={'plus' + (post.following ? ' on' : '')} onClick={(e) => { e.stopPropagation(); follow(); }} aria-label={post.following ? 'Following' : 'Follow'}>{post.following ? '\u2713' : '+'}</button>}
        </div>
        <button onClick={(e) => { e.stopPropagation(); like(); }} aria-label="Like" className={post.liked ? 'liked' : ''}><Heart size={32} fill={post.liked ? 'currentColor' : 'none'} /><span className="num">{post.likes}</span></button>
        <button onClick={(e) => { e.stopPropagation(); toggleComments(); }} aria-label="Comments"><MessageCircle size={32} /><span className="num">{post.comments}</span></button>
        <button onClick={(e) => { e.stopPropagation(); shareLot(post.auction || { title: post.caption || 'ShopOn post' }, toast); }} aria-label="Share"><Share2 size={30} /><span>Share</span></button>
        {!post.isMine && <button onClick={(e) => { e.stopPropagation(); setRep({ kind: 'post', id: post.id }); }} aria-label="Report post"><Flag size={26} /><span>Report</span></button>}
        {post.isMine && <button onClick={(e) => { e.stopPropagation(); remove(); }} aria-label="Delete post"><Trash2 size={28} /><span>{confirmDel ? 'Tap again' : 'Delete'}</span></button>}
      </div>

      <div className="reel-info">
        <div className="u">@{post.username}</div>
        {post.caption && <div className="cap">{post.caption}</div>}
        <div className="when">{ago(post.at)}</div>
        {a && (
          <button className="reel-prod" onClick={(e) => { e.stopPropagation(); onOpenRoom(a.id); }}>
            <span className="em">{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" /> : a.emoji}</span>
            <span className="grow"><div className="t">{a.title}</div><div className="price num" style={{ fontSize: 15 }}>{money(a.currentBid)}</div></span>
            {a.status === 'active' ? <span className="go-btn">{a.kind === 'fixed' ? 'Buy now' : 'Bid now'}</span> : <span className="mini">View</span>}
          </button>
        )}
      </div>
    </article>
    {open && (
      <Sheet title={`${post.comments} comment${post.comments === 1 ? '' : 's'}`} onClose={() => setOpen(false)}
        footer={<form className="chat-in" style={{ padding: 0, width: '100%' }} onSubmit={send}>
          <input className="input" placeholder="Add comment..." value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
          <button className="icon-btn" aria-label="Send"><Send size={18} /></button>
        </form>}>
        <div style={{ display: 'grid', gap: 10, fontSize: 14 }}>
          {!comments && <div className="muted">Loading...</div>}
          {(comments || []).map((c) => <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><span style={{ flex: 1 }}><b>@{c.username}</b> {c.text}</span>{!c.mine && <button className="icon-btn" style={{ width: 28, height: 28, minWidth: 28 }} aria-label="Report comment" onClick={() => setRep({ kind: 'comment', id: c.id })}><Flag size={14} /></button>}</div>)}
          {comments && comments.length === 0 && <div className="muted">No comments yet. Start the conversation.</div>}
        </div>
      </Sheet>
    )}
    {rep && <ReportSheet kind={rep.kind} id={rep.id} toast={toast} onClose={() => setRep(null)} />}
    </>
  );
}

export default function Feed({ user, onOpenRoom, onNav, onSearch, toast }) {
  const [tab, setTab] = useState('all');
  const [posts, setPosts] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      setPosts((await api.get('/api/feed' + (tab === 'following' ? '?tab=following' : ''))).posts);
      setErr('');
    } catch (e) { setErr(e.message); }
  }, [tab]);
  useEffect(() => { setPosts(null); load(); }, [load]);

  // `all` = also update the follow state of every post by the same author
  const update = (p, all) =>
    setPosts((list) => list.map((x) => (x.id === p.id ? p : all && x.userId === p.userId ? { ...x, following: p.following } : x)));

  return (
    <>
      <div className="xp-head">
        <span className="xp-side" />
        <div className="feed-tabs">
          <button className={tab === 'following' ? 'on' : ''} onClick={() => setTab('following')}>Following</button>
          <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>For You</button>
        </div>
        <div className="xp-side">
          <button onClick={() => onNav('cart')} aria-label="Cart"><ShoppingCart size={24} /></button>
          <button onClick={onSearch} aria-label="Search"><Search size={24} /></button>
        </div>
      </div>

      <div className="xp">
      {err && <div className="xp-empty">{err}</div>}
      {posts === null && !err && <div className="xp-empty">Loading...</div>}
      {posts && posts.length === 0 && <div className="xp-empty"><b>{tab === 'following' ? 'Nothing from people you follow' : 'No posts yet'}</b><p>{tab === 'following' ? 'Follow sellers to see their posts here.' : 'Create the first post from your profile.'}</p></div>}
      {(posts || []).map((p) => <PostCard key={p.id} post={p} onChange={update} onDelete={(id) => setPosts((l) => l.filter((x) => x.id !== id))} onOpenRoom={onOpenRoom} toast={toast} />)}
      </div>
    </>
  );
}
