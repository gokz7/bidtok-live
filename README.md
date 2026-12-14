# BidTok.live

Live-auction + social-feed prototype combining Whatnot-style auctions (timed bidding, anti-snipe, Buy Now)
with a TikTok-Shop/Instagram-style discovery grid and feed. Node + Express + Socket.IO + Postgres backend,
React (Vite) frontend. Prices are in Indian rupees (INR).

## Run it (Windows, macOS, Linux). Needs Node 20 or newer.

```
npm run setup      # installs everything and builds the frontend (1-3 minutes)
npm run seed       # (re)creates the demo data in the LOCAL database. Wipes it. Run it once after updating.
npm start          # app + API on http://localhost:4000
```

With no `DATABASE_URL`, the app uses a built-in local Postgres (PGlite, stored in `backend/pgdata`), so nothing
needs installing. In production set `DATABASE_URL` to a real Postgres (e.g. a free Neon database).

Open http://localhost:4000 in two browser windows (one normal, one private) to see real-time bidding.

Demo accounts (password `demo1234`): `seller@demo.com`, `buyer1@demo.com`, `buyer2@demo.com`.

## What is real
- Accounts (bcrypt + JWT), seller/buyer roles
- Auctions with a **server-side clock**; clients only display it
- Bidding in one database transaction that locks the auction row (`SELECT ... FOR UPDATE`): two simultaneous bids can never both win
- Anti-snipe: a valid bid in the last 10 seconds resets the clock to 10 seconds
- The server sleeps until the next auction is due, then closes it and creates exactly one order for the winner
  (no per-second polling, so an idle database can sleep)
- Real-time bids, chat, viewer counts, lobby updates over Socket.IO
- **Photos and videos**: sellers attach a photo and a product video to a lot (the video loops in the room);
  anyone can post photos/videos to the feed. Uploads are checked by real file header, size and type.
- **Feed**: posts, likes, comments, follow/unfollow, a "Following" tab, posts that link to a live lot with a Bid now button
- **Payments (Razorpay, test mode)**: winning or Buy Now creates an order that is *awaiting payment*.
  "Pay" opens Razorpay Checkout; the server then verifies Razorpay's signature before marking it paid.
  A **webhook** (`POST /api/webhooks/razorpay`, signature-checked, amount-checked, idempotent) also marks the order
  paid if the buyer closes the app right after paying.
- **Hardening**: rate limits (login, register, bids, uploads, posts), security headers, password rules (8 to 72
  characters, bcrypt), change password, author-only delete post.

## What is simulated (say this in your submission)
- **Live video**: not built. The room plays the seller's uploaded product video (or photo/emoji).
  `VideoStage` in `frontend/src/screens/Room.jsx` is the one place to plug in LiveKit/Agora later.
- **Money**: with no Razorpay keys the app is in demo mode (the order is marked "Paid (demo mode)").
  With Razorpay *test* keys the checkout is real but no money moves. Live payments need a registered business and KYC.
- **Shipping/tracking**: not implemented.
- **Scale**: one server instance (live viewer counts and the auction timer live in that process). Scaling out would
  need a Socket.IO adapter (e.g. Redis) and a shared timer.

## Prove it works (server must be running)
```
npm run test:concurrency     # 20 simultaneous bids, expects exactly 1 accepted
npm run test:features        # uploads (incl. malicious files), feed, payments
npm run test:hardening       # rate limits, change password, delete post, webhook (set RAZORPAY_WEBHOOK_SECRET to include webhook checks)
```

## Environment variables (see backend/.env.example)
| Variable | Needed for |
|---|---|
| `DATABASE_URL` | Production database (Postgres connection string, e.g. Neon). Without it the app uses temporary local storage |
| `JWT_SECRET` | Always set a long random value when deployed |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Real Razorpay checkout (test keys) |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook: in the Razorpay dashboard (Test mode) go to Settings > Webhooks, add `https://YOUR-APP/api/webhooks/razorpay`, choose events `payment.captured` and `order.paid`, and set a secret; put the same secret here |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_UPLOAD_PRESET` | Photos/videos that survive redeploys |

## Demo script (4 minutes)
1. Window A: `buyer1@demo.com`. Window B (private window): `seller@demo.com`.
2. Seller: **+** (Go Live) -> add a photo and a short video -> 1 minute auction -> Start.
3. Buyer: open the lot from **Live**, bid; watch the seller's window update instantly. Bid in the last 10 s to show the time extension.
4. When it ends (or tap Buy Now): **Pay now** -> Orders -> pay.
5. **Feed**: post a photo, like, comment, follow a seller, tap **Bid now** on a seller's post.
6. Run `npm run test:concurrency` in a terminal.

## Deploy + APK
1. Create a free Postgres database (Neon) and copy its connection string.
   Deploy to Render as a Node web service from this repo: build `npm run setup`, start `npm start`.
   Set `NODE_VERSION=22`, `DATABASE_URL`, `JWT_SECRET`, plus the Razorpay and Cloudinary variables if you have them.
   Users, bids, orders and posts live in Postgres and survive restarts and redeploys. Photos/videos survive only
   with Cloudinary (Render's free disk is wiped on restart). The free web service sleeps when idle: a free uptime
   monitor pinging `/api/health` every 5 minutes keeps it awake. Check `/api/health`: it should say `"db":"postgres"`.
   The first run creates the tables and the demo data automatically.
   To reset the hosted demo data: `DATABASE_URL=... npm run seed -- --force` (this wipes that database).
2. The launcher icon and splash screen are generated at build time from `frontend/assets/` (gavel + live signal).
   On GitHub add an Actions variable `API_URL` = your https URL, then run the **Build Android APK** workflow.
   Download `app-debug.apk` from the run's artifacts. Android will ask to allow installs from this source.

## Products, messages and the seller dashboard

- **Sell tab:** a seller chooses *Fixed price* (price + stock, no timer, buy any time, optional live camera) or *Live auction* (bidding against a countdown).
- **Fixed-price products** can be bought in quantity, go in the cart, and sell out. The seller changes stock from the product page or the Seller dashboard (0 takes it off sale).
- **Seller page:** tap a seller's name on a product to see their products and videos, follow them or message them.
- **Messages:** Inbox > Messages. Live delivery over the same socket as notifications.
- **Seller dashboard:** Profile > Seller dashboard (revenue, orders to ship, listings and stock).
- Tests: `npm run test:shop`, `test:fixed`, `test:social` (each needs a fresh server), plus `test:features`, `test:hardening`, `test:concurrency`, `test:stream`.
- Existing databases upgrade by themselves on startup. They do not get the demo products: list some from the Sell tab.

## Forgot password email (Brevo)

Render's free plan blocks SMTP ports, so email goes through Brevo's HTTPS API (free, 300 emails a day).
1. Create a free account at https://www.brevo.com and verify the sender address you want to use (Senders, domains and dedicated IPs > Senders).
2. SMTP & API > API keys > create a key.
3. In Render add `BREVO_API_KEY` and `MAIL_FROM` (the verified address). No quotes or spaces. Optional: `MAIL_FROM_NAME`.
4. Open `/api/config`: it should show `"passwordReset":true`. Without these two variables the Forgot password link is hidden.

## Live video streaming (LiveKit)

The seller opens their own lot and taps **Go live (camera)**. Viewers in that room see the video, and comments float over it.

1. Create a free project at https://cloud.livekit.io (no card needed).
2. In Render, add three environment variables: `LIVEKIT_URL` (the `wss://...livekit.cloud` address), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. Never commit these.
3. Redeploy, then rebuild the APK (the workflow adds the camera and microphone permissions).

Without the variables the app falls back to the simulated stage. `npm run test:stream` (server started with fake `LIVEKIT_*` values) checks token permissions and the stream on/off flag. It does not test the media itself.
