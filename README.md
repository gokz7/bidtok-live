# BidTok.live

Live-auction + social-feed prototype combining Whatnot-style auctions (timed bidding, anti-snipe, Buy Now)
with a TikTok-Shop/Instagram-style discovery grid and feed. Node + Express + Socket.IO + SQLite backend,
React (Vite) frontend. Prices are in Indian rupees (INR).

## Run it (Windows, macOS, Linux). Needs Node 22.5 or newer.

```
npm run setup      # installs everything and builds the frontend (1-3 minutes)
npm run seed       # (re)creates the demo data. Wipes the database. Run it once after updating.
npm start          # app + API on http://localhost:4000
```

Open http://localhost:4000 in two browser windows (one normal, one private) to see real-time bidding.

Demo accounts (password `demo1234`): `seller@demo.com`, `buyer1@demo.com`, `buyer2@demo.com`.

## What is real
- Accounts (bcrypt + JWT), seller/buyer roles
- Auctions with a **server-side clock**; clients only display it
- Bidding in one write transaction: two simultaneous bids can never both win
- Anti-snipe: a valid bid in the last 10 seconds resets the clock to 10 seconds
- A server job closes expired auctions every second and creates exactly one order for the winner
- Real-time bids, chat, viewer counts, lobby updates over Socket.IO
- **Photos and videos**: sellers attach a photo and a product video to a lot (the video loops in the room);
  anyone can post photos/videos to the feed. Uploads are checked by real file header, size and type.
- **Feed**: posts, likes, comments, follow/unfollow, a "Following" tab, posts that link to a live lot with a Bid now button
- **Payments (Razorpay, test mode)**: winning or Buy Now creates an order that is *awaiting payment*.
  "Pay" opens Razorpay Checkout; the server then verifies Razorpay's signature before marking it paid.

## What is simulated (say this in your submission)
- **Live video**: not built. The room plays the seller's uploaded product video (or photo/emoji).
  `VideoStage` in `frontend/src/screens/Room.jsx` is the one place to plug in LiveKit/Agora later.
- **Money**: with no Razorpay keys the app is in demo mode (the order is marked "Paid (demo mode)").
  With Razorpay *test* keys the checkout is real but no money moves. Live payments need a registered business and KYC.
- **Payment confirmation** relies on the browser callback + server signature check. A production app would also
  add a Razorpay webhook so a payment is never lost if the user closes the app mid-payment.
- **Shipping/tracking**: not implemented.
- **Database**: SQLite (`backend/bidtok.db`) via Node's built-in `node:sqlite`. Fine for one server instance;
  production would use Postgres.

## Prove it works (server must be running)
```
npm run test:concurrency     # 20 simultaneous bids, expects exactly 1 accepted
npm run test:features        # uploads (incl. malicious files), feed, payments
```

## Environment variables (see backend/.env.example)
| Variable | Needed for |
|---|---|
| `JWT_SECRET` | Always set a long random value when deployed |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Real Razorpay checkout (test keys) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_UPLOAD_PRESET` | Photos/videos that survive redeploys |

## Demo script (4 minutes)
1. Window A: `buyer1@demo.com`. Window B (private window): `seller@demo.com`.
2. Seller: **+** (Go Live) -> add a photo and a short video -> 1 minute auction -> Start.
3. Buyer: open the lot from **Live**, bid; watch the seller's window update instantly. Bid in the last 10 s to show the time extension.
4. When it ends (or tap Buy Now): **Pay now** -> Orders -> pay.
5. **Feed**: post a photo, like, comment, follow a seller, tap **Bid now** on a seller's post.
6. Run `npm run test:concurrency` in a terminal.

## Deploy + APK
1. Deploy to Render/Railway as a Node web service from this repo: build `npm run setup`, start `npm start`.
   Set `JWT_SECRET`, plus the Razorpay and Cloudinary variables if you have them.
   Free tiers sleep when idle: open the URL a few minutes before a demo. Without Cloudinary, uploads and the
   database can be wiped on redeploy.
2. On GitHub add an Actions variable `API_URL` = your https URL, then run the **Build Android APK** workflow.
   Download `app-debug.apk` from the run's artifacts. Android will ask to allow installs from this source.
