import { useEffect, useRef, useState } from 'react';
import { Heart, Play, Film, Flag, Send, Trash2, ShoppingCart, Check } from 'lucide-react';
import { api, mediaUrl } from './api.js';
import { useShop } from './store.jsx';
import AiHostStage, { AvatarFace, AVATARS, guessLang } from './AiHost.jsx';
import { Sheet, Empty, ago, money } from './ui.jsx';
import { ReportSheet } from './Moderation.jsx';


// the comments under a post (and the AI avatar's replies, which arrive a moment after a comment is sent)
function PostComments({ post, toast, onAiReply }) {
  const [list, setList] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState(null);
  const seen = useRef(new Set());
  const load = async (announce) => {
    try {
      const r = await api.get(`/api/posts/${post.id}/comments`);
      if (announce) { const fresh = r.comments.filter((c) => c.ai && !seen.current.has(c.id)); if (fresh.length) onAiReply?.(fresh[fresh.length - 1]); }
      r.comments.forEach((c) => seen.current.add(c.id));
      setList(r.comments);
    } catch { setList((l) => l || []); }
  };
  useEffect(() => { load(false); }, [post.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // While the post is open, new AI answers (to anyone's question) appear and the avatar says them out loud.
  useEffect(() => {
    if (!post.ai) return undefined;
    const t = setInterval(() => { if (!document.hidden) load(true); }, 6000);
    return () => clearInterval(t);
  }, [post.id, post.ai]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (e) => {
    e.preventDefault();
    const t = text.trim(); if (!t) return;
    setBusy(true);
    try {
      await api.post(`/api/posts/${post.id}/comments`, { text: t }); setText(''); await load(false);
      if (post.ai) { setTimeout(() => load(true), 2500); setTimeout(() => load(true), 7000); }
    } catch (e2) { toast?.(e2.message); } finally { setBusy(false); }
  };
  return (
    <div className="pcm">
      <b style={{ fontSize: 14 }}>Comments</b>
      {list && list.length === 0 && <div className="mini" style={{ padding: '6px 0' }}>No comments yet.{post.ai ? (post.isMine ? ' When viewers ask questions, your AI host answers here and in the video.' : ' Ask the AI host a question.') : ''}</div>}
      {(list || []).map((c) => (
        <div key={c.id} className="pcm-row">
          <span style={{ flex: 1 }}><span className="who">@{c.username}</span>{c.ai ? <span className="pcm-ai">AI HOST</span> : null} {c.text}</span>
          {!c.mine && !c.ai && toast && <button type="button" className="icon-btn" style={{ width: 28, height: 28, minWidth: 28 }} aria-label="Report comment" onClick={() => setRep(c.id)}><Flag size={14} /></button>}
        </div>
      ))}
      <form className="pcm-form" onSubmit={send}>
        <input className="input" placeholder={post.ai ? (post.isMine ? 'Write a comment as the seller...' : 'Ask about this product...') : 'Add a comment...'} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} style={{ flex: 1 }} />
        <button className="btn btn-accent" disabled={busy || !text.trim()} aria-label="Send comment"><Send size={16} /></button>
      </form>
      {rep && <ReportSheet kind="comment" id={rep} toast={toast} onClose={() => setRep(null)} />}
    </div>
  );
}

// an AI video post: the avatar plays the seller's script on this phone
function AiPostPlayer({ post, say }) {
  const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { api.get(`/api/posts/${post.id}/ai-script`).then(setAi).catch(() => setAi(false)); }, [post.id]);
  if (ai === false) return null;
  const remake = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api.post(`/api/posts/${post.id}/ai-audio`);
      if (r.ok) { setAi((a) => ({ ...a, audio: r.audio })); setMsg('Recorded voice is ready.'); } else setMsg(r.reason || 'Could not make the voice.');
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const rec = ai && ai.audio && ai.audio.length > 0;
  return (
    <>
      <div className="aipost">{ai ? <AiHostStage ai={ai} say={say} compact /> : <div className="sk" style={{ height: '100%' }} />}</div>
      {ai && (
        <div className="mini" style={{ margin: '6px 0 0', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span>{rec ? 'Voice: recorded (Gemini)' : 'Voice: your phone\u2019s built-in voice'}</span>
          {post.isMine && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={remake}>{busy ? 'Making voice\u2026' : rec ? 'Remake voice' : 'Make recorded voice'}</button>}
        </div>
      )}
      {msg && <div className="mini" style={{ marginTop: 4, color: 'var(--muted)' }}>{msg}</div>}
    </>
  );
}


// The product a post links to: photo, price, short description, Add to cart and Buy. Shown inside the post so people can act without leaving it.
function ProductStrip({ id, mine, onBuy, toast }) {
  const [a, setA] = useState(null);
  const { cart, toggle } = useShop();
  useEffect(() => { api.get(`/api/auctions/${id}`).then((r) => setA(r.auction || r)).catch(() => setA(false)); }, [id]);
  if (!a) return null;
  const live = a.status === 'active', inCart = cart.has(a.id), fixed = a.kind === 'fixed';
  const photo = mediaUrl(a.imageUrl);
  return (
    <div className="pstrip">
      <div className="ps-img">{photo ? <img src={photo} alt="" /> : <span>{a.emoji}</span>}</div>
      <div className="ps-body">
        <b className="ps-title">{a.title}</b>
        {a.subtitle && <span className="ps-sub">{a.subtitle}</span>}
        <span className="ps-meta"><b className="num">{money(a.currentBid)}</b> · {a.category}{fixed && live ? ` · ${a.stock} in stock` : ''}{!live ? ' · Not available' : ''}</span>
        {live && !mine && (
          <div className="ps-act">
            {a.buyNowPrice && <button type="button" className="btn btn-outline btn-sm" onClick={() => toggle('cart', a.id)}>{inCart ? <><Check size={15} /> In cart</> : <><ShoppingCart size={15} /> Add to cart</>}</button>}
            <button type="button" className="btn btn-accent btn-sm" onClick={() => onBuy(a.id)}>{fixed ? 'Buy now' : 'View lot'}</button>
          </div>
        )}
      </div>
    </div>
  );
}

// the full post: avatar or media, like, comments (with the AI host's replies) and report
export function PostViewer({ post, onClose, onOpenLot, toast, onDeleted }) {
  const [say, setSay] = useState(null);
  const [sure, setSure] = useState(false);
  const [rep, setRep] = useState(null);
  const [liked, setLiked] = useState(!!post.liked);
  const [likes, setLikes] = useState(post.likes);
  const like = async () => {
    try { const r = await api.post(`/api/posts/${post.id}/like`); setLiked(r.liked); setLikes(r.count); } catch (e) { toast?.(e.message); }
  };
  const del = async () => {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
    try { await api.del(`/api/posts/${post.id}`); toast?.('Post deleted'); onDeleted?.(post.id); onClose(); } catch (e) { toast?.(e.message); }
  };
  return (
    <>
      <Sheet onClose={onClose} footer={post.auction ? <button className="btn btn-accent" onClick={() => { onClose(); onOpenLot(post.auction.id); }}>{post.auction.kind === 'fixed' ? 'View product' : 'View lot'} · {money(post.auction.currentBid)}</button> : null}>
        {post.ai && <AiPostPlayer post={post} say={say} />}
        {post.mediaUrl && (post.mediaType === 'video'
          ? <video className="pview" src={mediaUrl(post.mediaUrl)} controls autoPlay muted loop playsInline />
          : <img className="pview" src={mediaUrl(post.mediaUrl)} alt="" />)}
        {post.auction && <ProductStrip id={post.auction.id} mine={post.isMine} toast={toast} onBuy={(id) => { onClose(); onOpenLot(id); }} />}
        <p style={{ margin: '12px 0 4px', lineHeight: 1.4 }}>{post.caption}</p>
        <div className="mini" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className={'pv-like' + (liked ? ' on' : '')} onClick={like} aria-pressed={liked} aria-label="Like"><Heart size={16} fill={liked ? 'currentColor' : 'none'} /> {likes}</button>
          <span>{post.comments} comment{post.comments === 1 ? '' : 's'} · {ago(post.at)}</span>
        </div>
        {post.isMine && <button type="button" className="del-btn" style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={del}><Trash2 size={14} /> {sure ? 'Tap again to delete for good' : 'Delete this post'}</button>}
        {!post.isMine && toast && <button type="button" className="del-btn" style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setRep(post.id)}><Flag size={14} /> Report this post</button>}
        <PostComments post={post} toast={toast} onAiReply={(c) => setSay({ text: c.text, lang: guessLang(c.text), n: Date.now() })} />
      </Sheet>
      {rep && <ReportSheet kind="post" id={rep} toast={toast} onClose={() => setRep(null)} />}
    </>
  );
}

// 3-column grid of a user's posts, like a TikTok profile. Tap one to view it.
export default function PostGrid({ posts: all, onOpenLot, toast }) {
  const [open, setOpen] = useState(null);
  const [gone, setGone] = useState([]);
  const posts = all && all.filter((p) => !gone.includes(p.id));
  if (!posts) return <div className="pgrid">{[0, 1, 2].map((i) => <div key={i} className="sk" style={{ aspectRatio: '3 / 4' }} />)}</div>;
  if (posts.length === 0) return <Empty icon={Film} title="No videos yet" text="Posts and videos will show up here." />;
  return (
    <>
      <div className="pgrid">
        {posts.map((p) => {
          const url = mediaUrl(p.mediaUrl);
          return (
            <button key={p.id} className="pcell" onClick={() => setOpen(p)} aria-label="Open post">
              {url && p.mediaType === 'image' && <img src={url} alt="" loading="lazy" />}
              {url && p.mediaType === 'video' && <video src={url + '#t=0.1'} preload="metadata" muted playsInline />}
              {p.ai && <span className="pe ai" style={{ background: `radial-gradient(circle at 50% 30%, ${(AVATARS.find((x) => x.id === p.ai) || AVATARS[0]).bg[0]}, ${(AVATARS.find((x) => x.id === p.ai) || AVATARS[0]).bg[1]})` }}><AvatarFace id={p.ai} size={70} /></span>}
              {p.ai && <span className="ptype"><Play size={12} fill="currentColor" /></span>}
              {!url && !p.ai && <span className="pe">{p.auction?.imageUrl ? <img src={mediaUrl(p.auction.imageUrl)} alt="" /> : (p.auction?.emoji || '\u{1F6CD}')}</span>}
              {p.mediaType === 'video' && <span className="ptype"><Play size={12} fill="currentColor" /></span>}
              <span className="plikes"><Heart size={12} fill="currentColor" strokeWidth={0} /> {p.likes}</span>
            </button>
          );
        })}
      </div>
      {open && <PostViewer post={open} onClose={() => setOpen(null)} onOpenLot={onOpenLot} toast={toast} onDeleted={(id) => setGone((g) => [...g, id])} />}
    </>
  );
}
