import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutList, ChevronLeft, ChevronRight, ChevronDown, ChevronsRight, Skull, Star, Eye, Minus, Plus, Send, Video, VideoOff, SwitchCamera, Volume2, Heart, Share2, ShoppingBag, Flag, Bot } from 'lucide-react';
import { api, getSocket, mediaUrl, getConfig } from '../api.js';
import { useLiveStream } from '../Stream.jsx';
import { money, clock, useNow, Confirm, shareLot, Avatar, Sheet } from '../ui.jsx';
import { useShop } from '../store.jsx';
import ProductSheet from './ProductSheet.jsx';
import HostConsole from './HostConsole.jsx';
import { ReportSheet } from '../Moderation.jsx';
import AiHostStage from '../AiHost.jsx';
import AiHostSetup from '../AiHostSetup.jsx';

const seenIntro = new Set(); // entry animation plays once per auction per session

// Stage: real live video when the host is streaming, else the product video/photo/emoji.
// Comments float over the bottom-left like TikTok Live.
function VideoStage({ auction, live, stream, isHost, canStream, chat, isStreaming, rail, onEndStream, ai, say, onAiSettings }) {
  const video = mediaUrl(auction.videoUrl);
  const img = mediaUrl(auction.imageUrl);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat]);
  return (
    <div className="stage">
      {ai?.enabled && !isStreaming && <AiHostStage ai={ai} say={say} isHost={isHost} onSettings={onAiSettings} />}
      {isStreaming ? <video ref={stream.videoRef} className={'stage-media' + (isHost && stream.facing === 'user' ? ' mirror' : '')} autoPlay playsInline muted={isHost} />
        : video ? <video className="stage-media" src={video} poster={img || undefined} autoPlay muted loop playsInline />
        : img ? <img className="stage-media" src={img} alt="" />
        : <div className="big">{auction.emoji}</div>}
      {(auction.kind !== 'fixed' || isStreaming || !live) && <span className={'badge' + (live ? '' : ' off')}>{live && <i className="dot" />}{live ? 'LIVE' : auction.kind === 'fixed' ? 'SOLD OUT' : 'ENDED'}</span>}
      {auction.subtitle && <div className="stage-cap">{auction.subtitle}</div>}

      {isHost && live && canStream && (
        <div className="stage-ctl">
          {stream.hostLive ? (
            <>
              <button className="pillbtn" onClick={stream.flip} aria-label="Flip camera"><SwitchCamera size={16} /></button>
              <button className="pillbtn red" onClick={auction.showId || auction.kind === 'fixed' ? stream.stop : onEndStream}><VideoOff size={16} /> End stream</button>
            </>
          ) : (
            <button className="pillbtn red" disabled={stream.busy} onClick={stream.start}><Video size={16} /> {stream.busy ? 'Starting...' : 'Go live (camera)'}</button>
          )}
        </div>
      )}
      {!isHost && stream.needAudio && <button className="pillbtn unmute" onClick={stream.unmute}><Volume2 size={16} /> Tap for sound</button>}
      {stream.err && <div className="stage-err">{stream.err}</div>}
      {rail}

      <div className="stage-chat">
        {chat.length === 0 && <div className="ph">{isHost ? 'Viewer comments appear here' : 'Be the first to comment'}</div>}
        {chat.slice(-30).map((m) => (<div key={m.id} className="cm"><Avatar name={m.username} /><span><i>{m.username}</i><b>{m.text}</b></span></div>))}
        <div ref={end} />
      </div>
    </div>
  );
}

function Thumb({ a }) {
  return <span className="thumb">{a.imageUrl ? <img src={mediaUrl(a.imageUrl)} alt="" /> : <span>{a.emoji}</span>}</span>;
}

export default function Room({ id, user, onBack, onPay, onCart, onSeller, onChat, onSwitch, toast, autoStart, autoAi }) {
  const [a, setA] = useState(null);
  const [bids, setBids] = useState([]);
  const [chat, setChat] = useState([]);
  const [offset, setOffset] = useState(0);
  const [viewers, setViewers] = useState(0);
  const [mult, setMult] = useState(1);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [intro, setIntro] = useState(() => !seenIntro.has(id));
  const [pulse, setPulse] = useState(0);
  const [shake, setShake] = useState(0);
  const prevTop = useRef(null);
  const [canStream, setCanStream] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [report, setReport] = useState(false);
  const [confirmBuy, setConfirmBuy] = useState(false);
  const [askDel, setAskDel] = useState(false);
  const [qty, setQty] = useState(1);
  const [stockIn, setStockIn] = useState('');
  const [following, setFollowing] = useState(null);
  const [custom, setCustom] = useState(null);
  const [console_, setConsole] = useState(false);
  const showRef = useRef(null);
  const { wish, cart, toggle, refresh } = useShop();
  const [result, setResult] = useState(false);
  const [askEnd, setAskEnd] = useState(false);
  const [ai, setAi] = useState(null); // the AI host for this product, if the seller set one up
  const [say, setSay] = useState(null);
  const [aiSetup, setAiSetup] = useState(false);
  const now = useNow(250);

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/api/auctions/${id}`);
      setA(r.auction); setBids(r.bids); setChat(r.chat);
      setOffset(r.serverNow - Date.now());
      setViewers(r.auction.viewers);
      prevTop.current = r.auction.topBidderId;
    } catch (e) {
      toast(e.message);
    }
  }, [id, toast]);

  useEffect(() => { setAi(null); api.get(`/api/auctions/${id}/ai-host`).then(setAi).catch(() => setAi(null)); }, [id]);

  useEffect(() => {
    load();
    const s = getSocket();
    if (!s) return;
    const join = () => { s.emit('join_auction', id); };
    join();
    const onConnect = () => { join(); load(); }; // after a dropped connection, re-join and resync
    const onBid = ({ auction, bid, serverNow }) => {
      if (auction.id !== id) return;
      setOffset(serverNow - Date.now());
      if (prevTop.current === user.id && auction.topBidderId !== user.id) setShake((n) => n + 1);
      prevTop.current = auction.topBidderId;
      setA(auction);
      setBids((b) => [bid, ...b].slice(0, 20));
      setPulse((n) => n + 1);
    };
    const onLot = ({ auction, serverNow }) => {
      if (auction.id !== id) return;
      setOffset(serverNow - Date.now());
      setA(auction);
    };
    const onEnd = ({ auction, serverNow }) => {
      if (auction.id !== id) return;
      setOffset(serverNow - Date.now());
      setA(auction);
      if (auction.kind !== 'fixed') { setResult(true); refresh(); } // show who won, and pull the new order into the cart
    };
    const onChat = ({ auctionId, msg }) => { if (auctionId === id) setChat((c) => [...c, msg].slice(-80)); };
    const onStream = ({ auctionId, showId, on }) => { if (auctionId === id || (showId && showId === showRef.current)) setA((x) => (x ? { ...x, streaming: on } : x)); };
    const onNextLot = ({ showId, auctionId }) => { if (showId === showRef.current && auctionId !== id) { toast('Next lot is live'); onSwitch?.(auctionId); } };
    const onShowEnd = ({ showId }) => { if (showId === showRef.current) toast('The show has ended'); };
    const onViewers = ({ auctionId, count }) => { if (auctionId === id) setViewers(count); };
    s.on('connect', onConnect);
    s.on('bid_placed', onBid);
    s.on('auction_ended', onEnd);
    s.on('lot_update', onLot);
    s.on('chat', onChat);
    const onSay = (p) => { if (p.auctionId === id) setSay({ ...p, n: Date.now() }); };
    s.on('ai_say', onSay);
    s.on('viewer_count', onViewers);
    s.on('stream_state', onStream);
    s.on('show_lot', onNextLot);
    s.on('show_ended', onShowEnd);
    return () => {
      s.emit('leave_auction', id);
      s.off('connect', onConnect); s.off('bid_placed', onBid); s.off('auction_ended', onEnd); s.off('lot_update', onLot);
      s.off('chat', onChat); s.off('ai_say', onSay); s.off('viewer_count', onViewers); s.off('stream_state', onStream);
      s.off('show_lot', onNextLot); s.off('show_ended', onShowEnd);
    };
  }, [id, load, user.id]);

  const sid = a?.sellerId;
  useEffect(() => { if (sid && sid !== user.id) api.get(`/api/users/${sid}`).then((r) => setFollowing(!!r.following)).catch(() => {}); }, [sid, user.id]);
  async function follow() {
    try { const r = await api.post(`/api/users/${sid}/follow`); setFollowing(!!(r.following ?? !following)); } catch (e) { toast(e.message); }
  }
  useEffect(() => { getConfig().then((c) => setCanStream(!!c?.liveVideo)).catch(() => {}); }, []);
  useEffect(() => {
    if (!intro) return;
    const t = setTimeout(() => { seenIntro.add(id); setIntro(false); }, 1100);
    return () => clearTimeout(t);
  }, [intro, id]);

  const isHostEarly = !!a && a.sellerId === user.id;
  showRef.current = a?.showId || null;
  // arriving on a lot that already ended while its show carries on: jump to the lot running now
  const endedShow = a?.status === 'ended' ? a.showId : null;
  useEffect(() => {
    if (!endedShow || isHostEarly) return;
    api.get(`/api/shows/${endedShow}/live`).then((r) => { if (r.activeAuctionId && r.activeAuctionId !== id) onSwitch?.(r.activeAuctionId); }).catch(() => {});
  }, [endedShow, id, isHostEarly, onSwitch]);
  const stream = useLiveStream({
    auctionId: id, showId: a?.showId || null, title: a?.title || '', isHost: isHostEarly, streaming: !!a?.streaming, ended: a?.status === 'ended', supported: canStream,
  });

  // coming from "Go live with camera" on the listing form: start the stream once, as the room opens
  const autoDone = useRef(false);
  useEffect(() => {
    if (autoStart && !autoDone.current && a && isHostEarly && canStream && a.status === 'active' && !stream.hostLive) {
      autoDone.current = true;
      stream.start();
    }
  }, [autoStart, a, isHostEarly, canStream, stream]);

  const aiAuto = useRef(false);
  useEffect(() => { if (autoAi && !aiAuto.current && a && isHostEarly && a.kind === 'fixed') { aiAuto.current = true; setAiSetup(true); } }, [autoAi, a, isHostEarly]);

  if (!a) return <div className="room"><div className="empty">Loading...</div></div>;

  // The countdown is computed from the SERVER's end time, corrected by the measured clock offset.
  const left = a.endsAt - (now + offset);
  const ended = a.status === 'ended';
  const closing = !ended && left <= 0;
  const live = !ended && !closing;
  const isHost = a.sellerId === user.id;
  const iWin = a.topBidderId === user.id;
  const amount = a.currentBid + mult * a.minIncrement;
  const fixed = a.kind === 'fixed';
  const canBuyNow = a.buyNowPrice && live && !isHost;
  const maxQty = fixed ? Math.min(a.stock || 1, 10) : 1;
  const q = Math.min(qty, maxQty);

  async function bid(amt = amount) {
    setBusy(true);
    try {
      const r = await api.post(`/api/auctions/${id}/bid`, { amount: amt });
      setA(r.auction);
      setOffset(r.serverNow - Date.now());
      prevTop.current = r.auction.topBidderId;
      if (r.extended) toast('Time extended +10s (anti-snipe)');
    } catch (e) {
      toast(e.message);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function buyNow() {
    setConfirmBuy(false);
    setBusy(true);
    try {
      const r = await api.post(`/api/auctions/${id}/buy-now`, fixed ? { qty: q } : {});
      setA(r.auction);
      setSheet(false);
      if (fixed) { toast('Order placed. Pay to complete it.'); onPay(); return; }
      toast('Order placed. Pay for it in Orders.');
    } catch (e) {
      toast(e.message);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function saveStock() {
    setBusy(true);
    try { const r = await api.post(`/api/auctions/${id}/stock`, { stock: Number(stockIn) }); setA(r.auction); setStockIn(''); toast(Number(stockIn) === 0 ? 'Taken off sale' : 'Stock updated'); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  }

  function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    getSocket()?.emit('chat_message', { auctionId: id, text: t }, (ack) => { if (!ack?.ok) toast('Message not sent'); else if (ack.held) toast('Not sent: phone numbers, links and other apps aren’t allowed in chat'); });
    setText('');
  }

  return (
    <div className="room">
      {intro && !fixed && (
        <div className="intro" onClick={() => { seenIntro.add(id); setIntro(false); }}>
          <div className="mini" style={{ letterSpacing: '0.3em' }}>ENTERING AUCTION</div>
          <div className="lotno">LOT {String(a.lot).padStart(2, '0')}</div>
          <div className="it">{a.title}</div>
        </div>
      )}

      <div className="room-head">
        <button className="hostpill" onClick={() => onSeller(a.sellerId)}>
          <Avatar name={a.sellerName} />
          <span className="hp-name">{a.sellerName}{a.sellerRating ? <em><Star size={11} fill="currentColor" strokeWidth={0} />{a.sellerRating.toFixed(1)}</em> : null}</span>
          {!isHost && following !== null && <span className={'followpill' + (following ? ' on' : '')} role="button" onClick={(e) => { e.stopPropagation(); follow(); }}>{following ? 'Following' : 'Follow'}</span>}
        </button>
        <span className="grow" />
        <span className="viewpill">{live && <i className="dot" />}<Eye size={14} />{viewers}</span>
        <button className="xbtn" onClick={onBack} aria-label="Close"><ChevronDown size={22} /></button>
      </div>

      <VideoStage ai={ai} say={say} onAiSettings={() => setAiSetup(true)} onEndStream={() => setAskEnd(true)} auction={a} live={live} stream={stream} isHost={isHost} canStream={canStream} chat={chat} isStreaming={stream.hostLive || (!isHost && !!a.streaming && canStream)}
        rail={(
          <div className="rail">
            {!isHost && <button className={'rail-btn' + (wish.has(a.id) ? ' on' : '')} onClick={() => toggle('wish', a.id)} aria-label="Favourite" aria-pressed={wish.has(a.id)}><span className="ri"><Heart size={22} fill={wish.has(a.id) ? 'currentColor' : 'none'} /></span>Save</button>}
            <button className="rail-btn" onClick={() => shareLot(a, toast)} aria-label="Share"><span className="ri"><Share2 size={21} /></span>Share</button>
            {isHost && a.kind === 'fixed' && <button className="rail-btn" onClick={() => setAiSetup(true)} aria-label="AI host"><span className="ri"><Bot size={21} /></span>AI host</button>}
            {isHost && a.showId && <button className="rail-btn" onClick={() => setConsole(true)} aria-label="Show console"><span className="ri" style={{ background: 'var(--yellow)', color: '#111' }}><LayoutList size={21} /></span>Console</button>}
            {!isHost && <button className="rail-btn" onClick={() => setReport(true)} aria-label="Report"><span className="ri"><Flag size={20} /></span>Report</button>}
            <button className="rail-btn bag" onClick={() => setSheet(true)} aria-label="View product"><span className="ri"><ShoppingBag size={21} /></span>Product</button>
          </div>
        )} />

      <form className="chat-in" onSubmit={send}>
        <input className="input" placeholder={isHost ? 'Reply to your viewers...' : 'Say something...'} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
        {text.trim() ? <button className="icon-btn" aria-label="Send"><Send size={18} /></button>
          : !isHost && <button type="button" className={'heartbtn' + (wish.has(a.id) ? ' on' : '')} aria-label="Favourite" onClick={() => toggle('wish', a.id)}><Heart size={22} fill={wish.has(a.id) ? 'currentColor' : 'none'} /></button>}
      </form>

      {fixed ? (
        <div className="bidcard">
          <div className="bid-top">
            <Thumb a={a} />
            <div className="grow">
              <button className="bid-title" onClick={() => setSheet(true)}>{a.title}</button>
              <button className="bid-link" onClick={() => setSheet(true)}>{[a.condition, a.size].filter(Boolean).join(' · ') || a.category} · View details<ChevronRight size={14} /></button>
            </div>
            {live && <div className={'timer num' + (a.stock <= 5 ? ' hot' : '')} style={{ fontSize: 13 }}>{a.stock} left</div>}
          </div>
          <div className="bid-mid">
            <div><div className="mini">Price</div><div className="bid-amount num">{money(a.currentBid)}</div></div>
            {live && !isHost && (
              <div className="qty" aria-label="Quantity">
                <button onClick={() => setQty(Math.max(1, q - 1))} disabled={q <= 1} aria-label="Less"><Minus size={16} /></button>
                <b className="num">{q}</b>
                <button onClick={() => setQty(Math.min(maxQty, q + 1))} disabled={q >= maxQty} aria-label="More"><Plus size={16} /></button>
              </div>
            )}
          </div>
          {!live ? (
            <div className="ended"><b>SOLD OUT</b>{isHost && <div className="muted" style={{ marginTop: 4 }}>Add stock below to put it back on sale.</div>}</div>
          ) : null}
          {isHost ? (
            <div className="stockrow">
              <span className="mini" style={{ flex: 1 }}>{live ? `${a.stock} in stock` : 'Out of stock'}. Set stock:</span>
              <input className="input" inputMode="numeric" value={stockIn} placeholder={String(a.stock)} onChange={(e) => setStockIn(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-label="New stock" />
              <button className="btn btn-accent btn-sm" disabled={busy || stockIn === ''} onClick={saveStock}>Update</button>
            </div>
          ) : live ? (
            <div className="bid-actions" style={{ gridTemplateColumns: '1fr 1.2fr' }}>
              <button className="btn btn-ghost" onClick={() => toggle('cart', a.id)}>{cart.has(a.id) ? 'In cart' : 'Add to cart'}</button>
              <button className="btn btn-accent" disabled={busy} onClick={() => setConfirmBuy(true)}>Buy now {money(a.buyNowPrice * q)}</button>
            </div>
          ) : null}
        </div>
      ) : (
      <div className="bidcard">
        <div className="bid-top">
          <Thumb a={a} />
          <div className="grow">
            <button className="bid-title" onClick={() => setSheet(true)}>{a.title}</button>
            <button className="bid-link" onClick={() => setSheet(true)}>{[a.condition, a.size].filter(Boolean).join(' · ') || a.category} · View details<ChevronRight size={14} /></button>
          </div>
          <div className={'timer num' + (live && left <= 10000 ? ' hot' : '')}>{live && <Skull size={15} />}{ended ? 'Ended' : closing ? '...' : clock(left)}</div>
        </div>

        <div className="bid-mid">
          <div>
            <div className="mini">{a.bidCount ? 'Current bid' : 'Opening bid'}</div>
            <div key={pulse} className={'bid-amount num' + (pulse ? ' pulse' : '')}>{money(a.currentBid)}</div>
          </div>
          <div style={{ textAlign: 'right' }} key={'s' + shake} className={shake ? 'shake' : ''}>
            {iWin ? <span className="winning">YOU'RE WINNING</span>
              : a.topBidder ? <span className="outbid">{shake ? 'OUTBID by ' : 'Leading: '}@{a.topBidder} {a.topPaddle}</span>
              : <span className="mini">No bids yet</span>}
          </div>
        </div>

        {ended ? (
          <div className="ended">
            <b>{a.topBidder ? 'SOLD' : 'ENDED'}</b>
            <div className="muted" style={{ marginTop: 4 }}>
              {a.topBidder ? (iWin ? `You won this lot for ${money(a.currentBid)}.` : `@${a.topBidder} ${a.topPaddle} won at ${money(a.currentBid)}`) : 'No bids were placed'}
            </div>
            {iWin && <button className="btn btn-accent btn-block" style={{ marginTop: 12 }} onClick={onPay}>Pay now</button>}
            {isHost && a.showId && <button className="btn btn-accent btn-block" style={{ marginTop: 12 }} onClick={() => setConsole(true)}>Open show console</button>}
          </div>
        ) : isHost ? (
          <div>
            <div className="muted" style={{ textAlign: 'center' }}>You're hosting this lot. Bids will appear live.</div>
            {!a.showId && a.kind !== 'fixed' && <button className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => setAskEnd(true)}>End auction now</button>}
            {!a.showId && <button className={'del-btn' + (askDel ? ' arm' : '')} style={{ width: '100%', marginTop: 10, height: 42 }}
              onClick={async () => { if (!askDel) { setAskDel(true); return; } try { await api.del(`/api/auctions/${a.id}`); toast('Listing deleted'); onBack(); } catch (e) { toast(e.message); setAskDel(false); } }}>
              {askDel ? 'Tap again to delete this listing' : 'Delete this listing'}</button>}
          </div>
        ) : (
          <>
            {canBuyNow && <button className="btn btn-ghost btn-block" style={{ marginBottom: 8 }} disabled={busy} onClick={() => setConfirmBuy(true)}>Buy Now {money(a.buyNowPrice)}</button>}
            <div className="bidrow">
              <button className="custombtn" disabled={busy || !live || iWin} onClick={() => setCustom(String(a.currentBid + a.minIncrement))}>Custom</button>
              <button className="bigbid" disabled={busy || !live || iWin} onClick={() => bid()}>
                {iWin ? 'You lead' : <><span>Bid {money(amount)}</span><ChevronsRight size={22} /></>}
              </button>
            </div>
          </>
        )}
      </div>
      )}
      {console_ && a.showId && <HostConsole showId={a.showId} toast={toast} onClose={() => setConsole(false)} onEnded={() => { setConsole(false); onBack(); }} />}
      {custom !== null && (
        <Sheet title="Custom bid" onClose={() => setCustom(null)} footer={<button className="btn btn-accent btn-block" disabled={busy || Number(custom) < a.currentBid + a.minIncrement} onClick={() => { const n = Number(custom); setCustom(null); bid(n); }}>Bid {money(Number(custom) || 0)}</button>}>
          <div className="mini" style={{ marginBottom: 8 }}>Minimum bid {money(a.currentBid + a.minIncrement)}</div>
          <input className="input" inputMode="numeric" autoFocus value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 8))} aria-label="Bid amount" />
        </Sheet>
      )}
      {aiSetup && <AiHostSetup auctionId={a.id} title={a.title} toast={toast} onClose={() => setAiSetup(false)} onSaved={(r) => setAi(r)} />}
      {report && <ReportSheet kind={a.showId ? 'show' : 'listing'} id={a.showId || a.id} toast={toast} onClose={() => setReport(false)} />}
      {sheet && <ProductSheet a={a} user={user} live={live} canBuyNow={!!canBuyNow && !busy} onBuyNow={() => setConfirmBuy(true)} onClose={() => setSheet(false)} toast={toast} onSeller={onSeller} onChat={onChat} onOpenLot={onSwitch} />}
      {askEnd && <Confirm title="End stream and auction?" text={a.topBidder ? `The auction ends now. @${a.topBidder} wins at ${money(a.currentBid)}. Nobody can bid after this.` : 'There are no bids yet. The auction will end with no sale.'} ok="End now"
        onYes={async () => { setAskEnd(false); try { await api.post(`/api/auctions/${a.id}/end`); } catch (e) { toast(e.message); } }} onNo={() => setAskEnd(false)} />}
      {result && ended && (
        <div className="scrim" style={{ alignItems: 'center', padding: 24 }} onClick={() => setResult(false)}>
          <div className="sheet confirm won-card" style={{ borderRadius: 18, maxWidth: 340, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 44 }}>{a.topBidder ? (iWin ? '🎉' : '🔨') : '⏹️'}</div>
            <h3>{!a.topBidder ? 'Auction ended' : iWin ? 'You won the auction!' : isHost ? 'Sold!' : 'Auction ended'}</h3>
            <p>{!a.topBidder ? 'No bids were placed.' : iWin ? `You won ${a.title} for ${money(a.currentBid)}. It has been added to your cart.` : isHost ? `@${a.topBidder} won ${a.title} for ${money(a.currentBid)}.` : `@${a.topBidder} won at ${money(a.currentBid)}.`}</p>
            <div className="row2">
              <button className="btn btn-ghost" onClick={() => setResult(false)}>Close</button>
              {iWin && <button className="btn btn-accent" onClick={onCart}>Go to cart</button>}
            </div>
          </div>
        </div>
      )}
      {confirmBuy && <Confirm title="Buy now?" text={`You will buy ${q > 1 ? q + ' items' : 'this'} for ${money(a.buyNowPrice * q)}. You choose the delivery address and pay on the next screen.`} ok="Buy now" onYes={buyNow} onNo={() => setConfirmBuy(false)} />}
    </div>
  );
}
