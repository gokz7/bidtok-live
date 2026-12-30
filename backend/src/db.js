// Postgres, in two modes with the SAME SQL:
//   - DATABASE_URL set  -> real Postgres (Neon, Render Postgres, local). Use this in production.
//   - DATABASE_URL unset -> PGlite: Postgres compiled to WebAssembly, stored in ./pgdata.
//     Zero install for local development. Not for production: Render's free disk is wiped on restart.
// Money is whole rupees (integers). Times are epoch milliseconds (BIGINT, server clock).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

pg.types.setTypeParser(20, (v) => Number(v)); // int8 (BIGINT, COUNT(*)) -> JS number

const dir = path.dirname(fileURLToPath(import.meta.url));
const URL = process.env.DATABASE_URL || '';

let pool = null;
let lite = null;
if (URL) {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL) || /host=\/|%2F/.test(URL);
  pool = new pg.Pool({
    connectionString: URL,
    max: 10,
    connectionTimeoutMillis: 20000, // Neon may need a moment to wake from idle
    idleTimeoutMillis: 30000,
    ssl: local ? false : { rejectUnauthorized: true },
  });
  pool.on('error', (e) => console.error('[db] idle client error:', e.message));
} else {
  const { PGlite } = await import('@electric-sql/pglite');
  lite = new PGlite(process.env.PGLITE_DIR || path.join(dir, '..', 'pgdata'));
  await lite.waitReady;
  if (process.env.RENDER || process.env.NODE_ENV === 'production') {
    console.warn('[warn] DATABASE_URL is not set: using a temporary local database that is LOST on restart.');
  }
}
export const dbMode = pool ? 'postgres' : 'pglite';

// "?" placeholders -> $1, $2 ... so the SQL stays easy to read.
const toPg = (sql) => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};
const norm = (row) => {
  for (const k of Object.keys(row)) if (typeof row[k] === 'bigint') row[k] = Number(row[k]);
  return row;
};

// query(sql, params) -> { rows, rowCount }. Builds the small API the rest of the app uses.
function makeApi(query) {
  const all = async (sql, ...p) => (await query(toPg(sql), p)).rows.map(norm);
  return {
    all,
    get: async (sql, ...p) => (await all(sql, ...p))[0],
    run: async (sql, ...p) => {
      const r = await query(toPg(sql), p);
      return { changes: r.rowCount ?? r.affectedRows ?? 0 };
    },
    // INSERT ... -> new row id
    insert: async (sql, ...p) => (await all(sql + ' RETURNING id', ...p))[0].id,
  };
}

export const db = pool
  ? makeApi((s, p) => pool.query(s, p))
  : makeApi((s, p) => lite.query(s, p));

// Run fn inside ONE transaction. Inside it, lock rows with "SELECT ... FOR UPDATE": a second
// transaction touching the same row waits, then re-reads the fresh values. That is what makes
// simultaneous bids safe. fn receives a transaction-bound copy of the db API.
export async function tx(fn) {
  if (pool) {
    const c = await pool.connect();
    let broken = false;
    try {
      await c.query('BEGIN');
      const out = await fn(makeApi((s, p) => c.query(s, p)));
      await c.query('COMMIT');
      return out;
    } catch (e) {
      try { await c.query('ROLLBACK'); } catch { broken = true; }
      throw e;
    } finally {
      c.release(broken);
    }
  }
  return lite.transaction((t) => fn(makeApi((s, p) => t.query(s, p))));
}

export async function closeDb() {
  if (pool) await pool.end();
  else await lite.close();
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('buyer','seller')),
  created_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_ci ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_ci ON users (lower(email));

CREATE TABLE IF NOT EXISTS auctions (
  id SERIAL PRIMARY KEY,
  seller_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  subtitle TEXT,
  emoji TEXT NOT NULL,
  category TEXT NOT NULL,
  item_condition TEXT,
  size TEXT,
  start_price INTEGER NOT NULL,
  buy_now_price INTEGER,
  min_increment INTEGER NOT NULL DEFAULT 5,
  current_bid INTEGER NOT NULL,
  highest_bidder_id INTEGER REFERENCES users(id),
  ends_at BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
  created_at BIGINT NOT NULL,
  image_url TEXT,
  video_url TEXT
);
CREATE INDEX IF NOT EXISTS idx_auctions_active ON auctions(status, ends_at);

CREATE TABLE IF NOT EXISTS bids (
  id SERIAL PRIMARY KEY,
  auction_id INTEGER NOT NULL REFERENCES auctions(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bids_auction ON bids(auction_id, id DESC);

-- UNIQUE(auction_id): one auction can only ever produce one order, even if the closer runs twice.
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  auction_id INTEGER NOT NULL UNIQUE REFERENCES auctions(id),
  title TEXT NOT NULL,
  emoji TEXT NOT NULL,
  image_url TEXT,
  seller_name TEXT NOT NULL,
  price INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  paid_at BIGINT,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, id DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  auction_id INTEGER NOT NULL REFERENCES auctions(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_auction ON chat_messages(auction_id, id DESC);

CREATE TABLE IF NOT EXISTS posts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  caption TEXT NOT NULL DEFAULT '',
  media_url TEXT,
  media_type TEXT CHECK (media_type IN ('image','video')),
  auction_id INTEGER REFERENCES auctions(id),
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id, id DESC);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS post_comments (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON post_comments(post_id, id);

CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id),
  following_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (follower_id, following_id)
);

-- one row per (user, lot, kind): kind 'wish' = favourites heart, 'cart' = shopping cart
CREATE TABLE IF NOT EXISTS saves (
  user_id INTEGER NOT NULL REFERENCES users(id),
  auction_id INTEGER NOT NULL REFERENCES auctions(id),
  kind TEXT NOT NULL CHECK (kind IN ('wish','cart')),
  created_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, auction_id, kind)
);

-- UNIQUE(order_id): one review per order, and only the buyer of that order can write it.
CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  auction_id INTEGER NOT NULL REFERENCES auctions(id),
  seller_id INTEGER NOT NULL REFERENCES users(id),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_seller ON reviews(seller_id, id DESC);

CREATE TABLE IF NOT EXISTS review_helpful (
  review_id INTEGER NOT NULL REFERENCES reviews(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (review_id, user_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  text TEXT NOT NULL,
  auction_id INTEGER,
  order_id INTEGER,
  created_at BIGINT NOT NULL,
  read_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, id DESC);

-- Password reset: only a hash of the 6-digit code is stored; it expires and allows a few tries.
CREATE TABLE IF NOT EXISTS password_resets (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

-- order tracking (works on databases created before this version too)
ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_profile TEXT;

CREATE TABLE IF NOT EXISTS shipping_profiles (
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL,
  weight_g INTEGER NOT NULL, price INTEGER NOT NULL, created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS listings (
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'draft',
  title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', category TEXT, subcategory TEXT, item_condition TEXT,
  brand TEXT, model TEXT, sku TEXT, size TEXT, color TEXT, quantity INTEGER NOT NULL DEFAULT 1, cost INTEGER,
  format TEXT NOT NULL DEFAULT 'auction', price INTEGER, buy_now_price INTEGER, time_limit INTEGER NOT NULL DEFAULT 30,
  sudden_death BOOLEAN NOT NULL DEFAULT FALSE, prebids BOOLEAN NOT NULL DEFAULT FALSE, sequential BOOLEAN NOT NULL DEFAULT TRUE,
  shipping_id INTEGER REFERENCES shipping_profiles(id), hazmat TEXT NOT NULL DEFAULT 'none', media TEXT NOT NULL DEFAULT '[]',
  auction_id INTEGER REFERENCES auctions(id), updated_at BIGINT NOT NULL, created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listings_user ON listings(user_id, status);
CREATE TABLE IF NOT EXISTS shows (
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'draft',
  title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', category TEXT, thumbnail TEXT, tags TEXT NOT NULL DEFAULT '[]',
  starts_at BIGINT, repeat_mode TEXT NOT NULL DEFAULT 'none', duration_min INTEGER NOT NULL DEFAULT 60,
  shipping_id INTEGER REFERENCES shipping_profiles(id), combined BOOLEAN NOT NULL DEFAULT FALSE, notes TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public', series_id TEXT, updated_at BIGINT NOT NULL, created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shows_user ON shows(user_id, status, starts_at);
CREATE TABLE IF NOT EXISTS show_items (
  show_id INTEGER NOT NULL REFERENCES shows(id), listing_id INTEGER NOT NULL REFERENCES listings(id), position INTEGER NOT NULL,
  PRIMARY KEY (show_id, listing_id)
);

-- Genie alerts: a buyer saves a search and gets a notification when a new match is listed or goes live.
CREATE TABLE IF NOT EXISTS saved_searches (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  filters TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_saved_searches_user ON saved_searches(user_id);
CREATE TABLE IF NOT EXISTS import_sites (
  user_id INTEGER NOT NULL REFERENCES users(id),
  host TEXT NOT NULL,
  token TEXT NOT NULL,
  verified_at BIGINT,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, host)
);
CREATE TABLE IF NOT EXISTS import_jobs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  host TEXT NOT NULL,
  platform TEXT,
  currency TEXT,
  status TEXT NOT NULL DEFAULT 'preview',
  condition TEXT,
  shipping_id INTEGER,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_import_jobs_user ON import_jobs(user_id, status);
CREATE TABLE IF NOT EXISTS import_items (
  id SERIAL PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES import_jobs(id),
  item_key TEXT,
  data TEXT NOT NULL,
  edits TEXT,
  sel INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  reason TEXT,
  auction_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_import_items_job ON import_items(job_id);
CREATE INDEX IF NOT EXISTS idx_import_items_key ON import_items(item_key);
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS ai_avatar TEXT;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS ai_langs TEXT;
ALTER TABLE import_items ADD COLUMN IF NOT EXISTS pitch_by TEXT;
CREATE TABLE IF NOT EXISTS saved_search_hits (
  search_id INTEGER NOT NULL REFERENCES saved_searches(id) ON DELETE CASCADE,
  auction_id INTEGER NOT NULL,
  event TEXT NOT NULL,
  PRIMARY KEY (search_id, auction_id, event)
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipped_at BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at BIGINT;

-- direct messages between two users
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  from_id INTEGER NOT NULL REFERENCES users(id),
  to_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  read_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_msg_pair ON messages(from_id, to_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_msg_to ON messages(to_id, read_at);

-- delivery addresses
CREATE TABLE IF NOT EXISTS addresses (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  line1 TEXT NOT NULL,
  line2 TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_addr_user ON addresses(user_id);

-- fixed-price products: kind 'fixed' has a stock count and no end time; several orders per product are allowed
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'auction';
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS stock INTEGER;
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS color TEXT;
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS good_for TEXT;
CREATE TABLE IF NOT EXISTS listing_risk (
  auction_id INTEGER PRIMARY KEY, score INTEGER NOT NULL DEFAULT 0, level TEXT NOT NULL DEFAULT 'low', reasons TEXT NOT NULL DEFAULT '[]',
  ai_note TEXT, status TEXT NOT NULL DEFAULT 'open', reviewed_by INTEGER, reviewed_at BIGINT, scored_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_risk_queue ON listing_risk(status, score DESC);
CREATE TABLE IF NOT EXISTS media_hashes (hash TEXT NOT NULL, auction_id INTEGER NOT NULL, seller_id INTEGER NOT NULL, PRIMARY KEY (hash, auction_id));
CREATE INDEX IF NOT EXISTS idx_media_hash ON media_hashes(hash);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS good_for TEXT;
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS keywords TEXT;
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS embedding TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_to TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended INTEGER NOT NULL DEFAULT 0;
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS removed INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS admin_log (id SERIAL PRIMARY KEY, admin_id INTEGER NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, at BIGINT NOT NULL);
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS show_id INTEGER;
ALTER TABLE auctions ADD COLUMN IF NOT EXISTS sudden_death INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shows ADD COLUMN IF NOT EXISTS started_at BIGINT;
ALTER TABLE shows ADD COLUMN IF NOT EXISTS ended_at BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'auction';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS qty INTEGER NOT NULL DEFAULT 1;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_auction_id_key;
-- an AUCTION can still only ever produce one order (even if the closer runs twice)
CREATE UNIQUE INDEX IF NOT EXISTS orders_one_per_auction ON orders (auction_id) WHERE kind = 'auction';
-- admin console: categories, settings, disputes, reports, chat flags, refunds
CREATE TABLE IF NOT EXISTS categories (id SERIAL PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS categories_name_ci ON categories (lower(name));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS disputes (id SERIAL PRIMARY KEY, order_id INTEGER NOT NULL, buyer_id INTEGER NOT NULL, reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', resolution TEXT, note TEXT, created_at BIGINT NOT NULL, resolved_at BIGINT);
CREATE INDEX IF NOT EXISTS idx_disputes_status ON disputes(status, id DESC);
CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, reporter_id INTEGER NOT NULL, kind TEXT NOT NULL, target_id INTEGER NOT NULL, reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', note TEXT, created_at BIGINT NOT NULL, resolved_at BIGINT);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, id DESC);
CREATE TABLE IF NOT EXISTS chat_flags (id SERIAL PRIMARY KEY, auction_id INTEGER, user_id INTEGER NOT NULL, text TEXT NOT NULL, reasons TEXT NOT NULL, score INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new', hidden INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_flags_status ON chat_flags(status, id DESC);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_at BIGINT;
CREATE TABLE IF NOT EXISTS pages (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS help_articles (id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, topic TEXT NOT NULL DEFAULT 'General', published INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS contact_messages (id SERIAL PRIMARY KEY, user_id INTEGER, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at BIGINT NOT NULL);
ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_note TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_applied_at BIGINT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS evidence TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS owner_id INTEGER;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS removed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS removed INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS ai_hosts (
  auction_id INTEGER PRIMARY KEY REFERENCES auctions(id), user_id INTEGER NOT NULL REFERENCES users(id),
  avatar TEXT NOT NULL, primary_lang TEXT NOT NULL DEFAULT 'en', pitch TEXT NOT NULL DEFAULT '{}', faq TEXT NOT NULL DEFAULT '[]',
  enabled INTEGER NOT NULL DEFAULT 1, updated_at BIGINT NOT NULL
);
ALTER TABLE ai_hosts ADD COLUMN IF NOT EXISTS info TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS ai_audio (post_id INTEGER NOT NULL, lang TEXT NOT NULL, wav BYTEA NOT NULL, created_at BIGINT NOT NULL, PRIMARY KEY (post_id, lang));
CREATE TABLE IF NOT EXISTS ai_scripts (
  post_id INTEGER PRIMARY KEY REFERENCES posts(id), avatar TEXT NOT NULL, primary_lang TEXT NOT NULL DEFAULT 'en',
  script TEXT NOT NULL DEFAULT '{}', info TEXT NOT NULL DEFAULT '', faq TEXT NOT NULL DEFAULT '[]'
);
ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS ai INTEGER NOT NULL DEFAULT 0;
`;

// Create tables on startup (safe to run every time).
if (pool) await pool.query(SCHEMA);
else await lite.exec(SCHEMA);
