import { useCallback, useEffect, useState } from 'react';
import { Heart, MessageCircle, Send, Plus } from 'lucide-react';
import { api, mediaUrl, uploadMedia } from '../api.js';
import { money } from '../ui.jsx';
import MediaPicker from '../Media.jsx';

function ago(ms) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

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
    <article className="post">
      <div className="post-head">
        <span className="avatar">{post.username[0].toUpperCase()}</span>
        <div className="grow"><b>@{post.username}</b><div className="mini">{ago(post.at)}</div></div>
        {!post.isMine && <button className={'chip small' + (post.following ? '' : ' on')} onClick={follow}>{post.following ? 'Following' : 'Follow'}</button>}
        {post.isMine && <button className="chip small" onClick={remove} aria-label="Delete post">{confirmDel ? 'Tap again to delete' : 'Delete'}</button>}
      </div>

      {url && post.mediaType === 'image' && <img className="post-media" src={url} alt="" loading="lazy" />}
      {url && post.mediaType === 'video' && <video className="post-media" src={url} controls playsInline preload="metadata" />}

      <div className="post-actions">
        <button onClick={like} aria-label="Like" className={post.liked ? 'liked' : ''}><Heart size={22} fill={post.liked ? 'currentColor' : 'none'} /> <span className="num">{post.likes}</span></button>
        <button onClick={toggleComments} aria-label="Comments"><MessageCircle size={22} /> <span className="num">{post.comments}</span></button>
      </div>
      {post.caption && <div className="post-caption"><b>@{post.username}</b> {post.caption}</div>}

      {a && (
        <div className="lotlink">
          <span className="em">{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" /> : a.emoji}</span>
          <div className="grow"><div className="t">{a.title}</div><div className="price num" style={{ fontSize: 15 }}>{money(a.currentBid)}</div></div>
          {a.status === 'active'
            ? <button className="btn btn-accent small" onClick={() => onOpenRoom(a.id)}>Bid now</button>
            : <span className="mini">Ended</span>}
        </div>
      )}

      {open && (
        <div className="comments">
          {(comments || []).map((c) => <div key={c.id}><b>@{c.username}</b> {c.text}</div>)}
          {comments && comments.length === 0 && <div className="muted">No comments yet.</div>}
          <form className="chat-in" style={{ padding: '8px 0 0' }} onSubmit={send}>
            <input className="input" placeholder="Add a comment..." value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
            <button className="icon-btn" aria-label="Send"><Send size={18} /></button>
          </form>
        </div>
      )}
    </article>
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
      <div className="row-between" style={{ marginBottom: 10 }}>
        <div className="seg" style={{ flex: 1, marginRight: 10 }}>
          <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>For you</button>
          <button className={tab === 'following' ? 'on' : ''} onClick={() => setTab('following')}>Following</button>
        </div>
        <button className="icon-btn" style={{ background: 'var(--accent)', color: 'var(--on-accent)' }} onClick={() => setComposing(true)} aria-label="New post"><Plus size={20} /></button>
      </div>

      {composing && <Composer user={user} toast={toast} onClose={() => setComposing(false)} onPosted={(p) => { setComposing(false); setPosts((l) => [p, ...(l || [])]); }} />}
      {err && <div className="error">{err}</div>}
      {posts && posts.length === 0 && <div className="empty">{tab === 'following' ? 'Follow sellers to see their posts here.' : 'No posts yet. Be the first!'}</div>}
      {(posts || []).map((p) => <PostCard key={p.id} post={p} onChange={update} onDelete={(id) => setPosts((l) => l.filter((x) => x.id !== id))} onOpenRoom={onOpenRoom} toast={toast} />)}
    </>
  );
}
