// In-app notifications (the Inbox). notify() writes a row; the optional ping tells the user's open
// app to refresh. The ping is slightly delayed so the surrounding transaction has committed.
let ping = () => {};
export const setPing = (fn) => { ping = fn; };

export async function notify(t, userId, type, text, refs = {}) {
  await t.run(
    'INSERT INTO notifications (user_id, type, text, auction_id, order_id, created_at) VALUES (?,?,?,?,?,?)',
    userId, type, text, refs.auctionId ?? null, refs.orderId ?? null, Date.now()
  );
  setTimeout(() => ping(userId), 250);
}

export const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
