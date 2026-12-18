import { useState } from 'react';
import { Heart, Play, Film, Flag } from 'lucide-react';
import { mediaUrl } from './api.js';
import { Sheet, Empty, ago, money } from './ui.jsx';
import { ReportSheet } from './Moderation.jsx';

// 3-column grid of a user's posts, like a TikTok profile. Tap one to view it.
export default function PostGrid({ posts, onOpenLot, toast }) {
  const [open, setOpen] = useState(null);
  const [rep, setRep] = useState(null);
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
              {!url && <span className="pe">{p.auction?.imageUrl ? <img src={mediaUrl(p.auction.imageUrl)} alt="" /> : (p.auction?.emoji || '\u{1F6CD}')}</span>}
              {p.mediaType === 'video' && <span className="ptype"><Play size={12} fill="currentColor" /></span>}
              <span className="plikes"><Heart size={12} fill="currentColor" strokeWidth={0} /> {p.likes}</span>
            </button>
          );
        })}
      </div>
      {open && (
        <Sheet onClose={() => setOpen(null)} footer={open.auction ? <button className="btn btn-accent" onClick={() => { setOpen(null); onOpenLot(open.auction.id); }}>{open.auction.kind === 'fixed' ? 'View product' : 'View lot'} · {money(open.auction.currentBid)}</button> : null}>
          {open.mediaUrl && (open.mediaType === 'video'
            ? <video className="pview" src={mediaUrl(open.mediaUrl)} controls autoPlay muted loop playsInline />
            : <img className="pview" src={mediaUrl(open.mediaUrl)} alt="" />)}
          <p style={{ margin: '12px 0 4px', lineHeight: 1.4 }}>{open.caption}</p>
          <div className="mini">{open.likes} like{open.likes === 1 ? '' : 's'} · {open.comments} comment{open.comments === 1 ? '' : 's'} · {ago(open.at)}</div>
          {!open.isMine && toast && <button type="button" className="del-btn" style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setRep(open.id)}><Flag size={14} /> Report this post</button>}
        </Sheet>
      )}
      {rep && <ReportSheet kind="post" id={rep} toast={toast} onClose={() => setRep(null)} />}
    </>
  );
}
