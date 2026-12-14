import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, MessageCircle, Send, Plus, Trash2, Share2 } from 'lucide-react';
import { api, mediaUrl, uploadMedia } from '../api.js';
import { money, ago, shareLot } from '../ui.jsx';
import MediaPicker from '../Media.jsx';

function Composer({ user, toast, onPosted, onClose }) {
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState(null);
  const [lots, setLots] = useState([]);
  const [lot, setLot] = useState('');
  const [busy, setBusy] = useState(false);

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
      <div className="row-between"><b>New post</b><button type="button" className="link" onClick={onClose}>Cancel</button></div>
      <MediaPicker file={file} onChange={setFile} accept="image/*,video/*" label="Add photo or video" />
      <textarea className="input" rows={3} maxLength={300} placeholder="Write a caption..." value={caption} onChange={(e) => setCaption(e.target.value)} style={{ marginTop: 10, resize: 'none' }} />
      {lots.length > 0 && (
        <select className="input" value={lot} onChange={(e) => setLot(e.target.value)} style={{ marginTop: 10 }}>
          <option value="">Link one of your live lots (optional)</option>
          {lots.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      )}
      <button className="btn btn-accent btn-block" style={{ marginTop: 12 }} disabled={busy || (!caption.trim() && !file)}>{busy ? 'Posting...' : 'Post'}</button>
    </form>
  );
}

function PostCard({ post, onChange, onDelete, onOpenRoom, toast }) {
  const [open, setOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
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
        <button onClick={(e) => { e.stopPropagation(); shareLot(post.auction || { title: post.caption || 'BidTok post' }, toast); }} aria-label="Share"><Share2 size={30} /><span>Share</span></button>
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
            {a.status === 'active' ? <span className="go-btn">Bid now</span> : <span className="mini">View</span>}
          </button>
        )}
      </div>
    </article>
    {open && (
      <div className="comments reel-comments">
        {(comments || []).map((c) => <div key={c.id}><b>@{c.username}</b> {c.text}</div>)}
        {comments && comments.length === 0 && <div className="muted">No comments yet.</div>}
        <form className="chat-in" style={{ padding: '8px 0 0' }} onSubmit={send}>
          <input className="input" placeholder="Add a comment..." value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
          <button className="icon-btn" aria-label="Send"><Send size={18} /></button>
        </form>
      </div>
    )}
    </>
  );
}

export default function Feed({ user, onOpenRoom, toast }) {
  const [tab, setTab] = useState('all');
  const [posts, setPosts] = useState(null);
  const [composing, setComposing] = useState(false);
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
      <div className="topbar" style={{ marginBottom: 4 }}>
        <span style={{ width: 44 }} />
        <div className="feed-tabs" style={{ margin: 0 }}>
          <button className={tab === 'following' ? 'on' : ''} onClick={() => setTab('following')}>Following</button>
          <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>For you</button>
        </div>
        <button className="tb-btn" onClick={() => setComposing(true)} aria-label="New post"><Plus size={26} /></button>
      </div>

      {composing && <Composer user={user} toast={toast} onClose={() => setComposing(false)} onPosted={(p) => { setComposing(false); setPosts((l) => [p, ...(l || [])]); }} />}
      {err && <div className="error">{err}</div>}
      {posts && posts.length === 0 && <div className="empty"><b>{tab === 'following' ? 'Nothing from people you follow' : 'No posts yet'}</b><p>{tab === 'following' ? 'Follow sellers to see their posts here.' : 'Be the first to post.'}</p></div>}
      {(posts || []).map((p) => <PostCard key={p.id} post={p} onChange={update} onDelete={(id) => setPosts((l) => l.filter((x) => x.id !== id))} onOpenRoom={onOpenRoom} toast={toast} />)}
    </>
  );
}
