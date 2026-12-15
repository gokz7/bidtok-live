import { useCallback, useEffect, useState } from 'react';
import { Skull, Play, Square, RotateCcw, Gift, Tag, CheckCircle2 } from 'lucide-react';
import { api, mediaUrl } from '../api.js';
import { Sheet, Confirm, money, clock, useNow } from '../ui.jsx';

const STATE = {
  queued: ['Up next', 'q'], live: ['Live now', 'live'], sold: ['Sold', 'sold'], unsold: ['Unsold', 'unsold'],
  onsale: ['On sale', 'sale'], soldout: ['Sold out', 'unsold'], giveaway: ['Coming soon', 'q'],
};

// The host's control panel for a running show: run lots one at a time, end a lot early, end the show.
export default function HostConsole({ showId, onClose, onEnded, toast }) {
  const [c, setC] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null); // 'show' | 'lot'
  const now = useNow(500);
  const load = useCallback(() => api.get(`/api/shows/${showId}/console`).then(setC).catch((e) => toast(e.message)), [showId, toast]);
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);

  async function act(path, body, msg) {
    setBusy(true);
    try { const r = await api.post(`/api/shows/${showId}/${path}`, body); if (r.console) setC(r.console); else load(); if (msg) toast(msg); return r; }
    catch (e) { toast(e.message); load(); return null; } finally { setBusy(false); }
  }
  const running = c?.activeAuctionId != null;
  const live = c?.show.status === 'live';
  const nextUp = c?.lots.find((l) => l.state === 'queued' && l.format === 'auction');

  return (
    <>
      <Sheet title={c ? c.show.title : 'Show console'} onClose={onClose}>
        {!c ? <div className="empty">Loading...</div> : (
          <>
            {live && (
              <div className="hc-top">
                <span><i className="dot" /> You're live</span>
                {nextUp && !running && <button className="btn btn-accent btn-sm" disabled={busy} onClick={() => act('start-lot', { listingId: nextUp.listingId })}><Play size={15} /> Start next lot</button>}
              </div>
            )}
            <div className="hc-lots">
              {c.lots.map((l, i) => {
                const [label, cls] = STATE[l.state] || STATE.queued;
                const left = l.endsAt ? l.endsAt - now : 0;
                return (
                  <div key={l.listingId} className={'hc-lot ' + cls}>
                    <span className="wlot-n">#{i + 1}</span>
                    <span className="wlot-img">{l.media && !/\.(mp4|webm|mov)$/i.test(l.media) ? <img src={mediaUrl(l.media)} alt="" /> : null}</span>
                    <div className="grow">
                      <b>{l.title}</b>
                      <em>
                        {l.format === 'auction' ? <>{money(l.startPrice)} · {l.timeLimit}s{l.suddenDeath ? <span className="sdtag"><Skull size={11} /> Sudden Death</span> : null}</>
                          : l.format === 'buy_now' ? <><Tag size={11} /> {money(l.price)} Buy It Now</> : <><Gift size={11} /> Giveaway</>}
                      </em>
                      {l.state === 'live' && <em className="hc-now">{money(l.price)} · {l.bids} bid{l.bids === 1 ? '' : 's'} · {clock(Math.max(0, left))}</em>}
                      {l.state === 'sold' && <em className="hc-won"><CheckCircle2 size={12} /> {money(l.price)} to @{l.winner}</em>}
                    </div>
                    <div className="hc-act">
                      {l.state === 'live' ? <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setAsk('lot')}><Square size={13} /> End lot</button>
                        : (l.state === 'queued' || l.state === 'unsold') && l.format === 'auction' && live ? <button className="btn btn-accent btn-sm" disabled={busy || running} onClick={() => act('start-lot', { listingId: l.listingId })}>{l.state === 'unsold' ? <><RotateCcw size={13} /> Again</> : <><Play size={13} /> Start</>}</button>
                        : <span className={'hc-pill ' + cls}>{label}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
            {live && <button className="btn btn-block hc-end" onClick={() => setAsk('show')}>End show</button>}
          </>
        )}
      </Sheet>
      {ask === 'lot' && <Confirm title="End this lot now?" text="The highest bidder wins it right away. If nobody has bid, it ends unsold." ok="End lot" onNo={() => setAsk(null)} onYes={() => { setAsk(null); act('end-lot', {}, 'Lot ended'); }} />}
      {ask === 'show' && <Confirm title="End the show?" text="The running lot closes, the camera stops, and viewers are told the show is over. Unsold products stay in your inventory." ok="End show" onNo={() => setAsk(null)} onYes={async () => { setAsk(null); const r = await act('end', {}, 'Show ended'); if (r) onEnded?.(); }} />}
    </>
  );
}
