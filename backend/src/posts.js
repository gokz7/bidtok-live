import { db } from './db.js';
import { HttpError, paddle } from './auctions.js';

const SELECT = `
  SELECT p.*, u.username,
    (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,
    (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id) AS comments,
    EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked,
    EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id) AS following,
    a.status AS a_status, a.title AS a_title, a.emoji AS a_emoji, a.current_bid AS a_bid, a.image_url AS a_image
  FROM posts p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN auctions a ON a.id = p.auction_id`;

function shape(r, me) {
  return {
    id: r.id, userId: r.user_id, username: r.username, paddle: paddle(r.user_id), isMine: r.user_id === me,
    caption: r.caption, mediaUrl: r.media_url, mediaType: r.media_type, at: r.created_at,
    likes: r.likes, comments: r.comments, liked: !!r.liked, following: !!r.following,
    auction: r.auction_id
      ? { id: r.auction_id, status: r.a_status, title: r.a_title, emoji: r.a_emoji, currentBid: r.a_bid, imageUrl: r.a_image }
      : null,
  };
}

export function feed(me, followingOnly) {
  const where = followingOnly
    ? ' WHERE p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?) OR p.user_id = ?'
    : '';
  const params = followingOnly ? [me, me, me, me] : [me, me];
  return db.prepare(SELECT + where + ' ORDER BY p.id DESC LIMIT 40').all(...params).map((r) => shape(r, me));
}

export function getPost(id, me) {
  const r = db.prepare(SELECT + ' WHERE p.id = ?').get(me, me, id);
  return r ? shape(r, me) : null;
}

export function createPost(me, { caption, mediaUrl, mediaType, auctionId }) {
  caption = String(caption || '').trim().slice(0, 300);
  if (!caption && !mediaUrl) throw new HttpError(400, 'Add a caption or a photo/video');
  if (mediaUrl && !['image', 'video'].includes(mediaType)) throw new HttpError(400, 'Invalid media type');
  if (auctionId) {
    const a = db.prepare('SELECT seller_id FROM auctions WHERE id = ?').get(Number(auctionId));
    if (!a || a.seller_id !== me) throw new HttpError(403, 'You can only link your own lots');
  }
  const r = db
    .prepare('INSERT INTO posts (user_id, caption, media_url, media_type, auction_id, created_at) VALUES (?,?,?,?,?,?)')
    .run(me, caption, mediaUrl || null, mediaUrl ? mediaType : null, auctionId ? Number(auctionId) : null, Date.now());
  return getPost(Number(r.lastInsertRowid), me);
}

export function toggleLike(me, postId) {
  if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId)) throw new HttpError(404, 'Post not found');
  const had = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, me);
  if (had) db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(postId, me);
  else db.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id) VALUES (?,?)').run(postId, me);
  const count = db.prepare('SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?').get(postId).n;
  return { liked: !had, count };
}

export function listComments(postId) {
  return db
    .prepare(
      `SELECT c.id, c.text, c.created_at AS at, c.user_id AS userId, u.username
       FROM post_comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? ORDER BY c.id ASC LIMIT 100`
    )
    .all(postId);
}

export function addComment(me, postId, text) {
  text = String(text || '').trim().slice(0, 200);
  if (!text) throw new HttpError(400, 'Write a comment first');
  if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId)) throw new HttpError(404, 'Post not found');
  const at = Date.now();
  const r = db.prepare('INSERT INTO post_comments (post_id, user_id, text, created_at) VALUES (?,?,?,?)').run(postId, me, text, at);
  const u = db.prepare('SELECT username FROM users WHERE id = ?').get(me);
  return { id: Number(r.lastInsertRowid), text, at, userId: me, username: u.username };
}

export function toggleFollow(me, targetId) {
  if (me === targetId) throw new HttpError(400, "You can't follow yourself");
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(targetId)) throw new HttpError(404, 'User not found');
  const had = db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(me, targetId);
  if (had) db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(me, targetId);
  else db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?,?)').run(me, targetId);
  return { following: !had };
}

export function profileStats(userId) {
  const n = (sql) => db.prepare(sql).get(userId).n;
  return {
    posts: n('SELECT COUNT(*) AS n FROM posts WHERE user_id = ?'),
    followers: n('SELECT COUNT(*) AS n FROM follows WHERE following_id = ?'),
    following: n('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?'),
  };
}
