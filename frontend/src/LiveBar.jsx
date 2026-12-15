import { useState } from 'react';
import { useHostSession, stopHostStream } from './Stream.jsx';
import { Confirm } from './ui.jsx';

// Shown while the seller's camera is on but they are somewhere else in the app.
export default function LiveBar({ roomOpen, onReturn }) {
  const hs = useHostSession();
  const [ask, setAsk] = useState(false);
  if (!hs.live || roomOpen) return null;
  return (
    <>
      <div className="livebar" role="status">
        <i className="dot" />
        <div className="grow"><b>You're live</b>{hs.title || 'Your camera is on'}</div>
        <button onClick={() => onReturn(hs.auctionId)}>Return</button>
        <button className="lb-end" onClick={() => setAsk(true)}>Stop</button>
      </div>
      {ask && <Confirm title="Stop your camera?" text="Viewers will stop seeing you. A running show stays open, and you can go live again from its room." ok="Stop camera" onNo={() => setAsk(false)} onYes={() => { setAsk(false); stopHostStream(); }} />}
    </>
  );
}
