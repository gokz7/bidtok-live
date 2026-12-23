import { db, tx } from './db.js';
import { notify } from './notify.js';
import { HttpError, paddle } from './auctions.js';

const SELECT = `
  SELECT p.*, u.username,
    (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,
    (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id AND c.removed = 0) AS comments,
    EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked,
    EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id) AS following,
    s.avatar AS ai_avatar,
    a.status AS a_status, a.kind AS a_kind, a.title AS a_title, a.emoji AS a_emoji, a.current_bid AS a_bid, a.image_url AS a_image
  FROM posts p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN auctions a ON a.id = p.auction_id
  LEFT JOIN ai_scripts s ON s.post_id = p.id`;

function shape(r, me) {
  return {
    id: r.id, userId: r.user_id, username: r.username, paddle: paddle(r.user_id), isMine: r.user_id === me,
    caption: r.caption, ai: r.ai_avatar || null, mediaUrl: r.media_url, mediaType: r.media_type, at: r.created_at,
    likes: r.likes, comments: r.comments, liked: !!r.liked, following: !!r.following,
    auction: r.auction_id
      ? { id: r.auction_id, kind: r.a_kind, status: r.a_status, title: r.a_title, emoji: r.a_emoji, currentBid: r.a_bid, imageUrl: r.a_image }
      : null,
  };
}

export async function feed(me, followingOnly) {
  const where = followingOnly
    ? ' WHERE p.removed = 0 AND (p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?) OR p.user_id = ?)'
    : ' WHERE p.removed = 0';
  const params = followingOnly ? [me, me, me, me] : [me, me];
  const rows = await db.all(SELECT + where + ' ORDER BY p.id DESC LIMIT 40', ...params);
  return rows.map((r) => shape(r, me));
}

export async function userPosts(userId, me) {
  const rows = await db.all(SELECT + ' WHERE p.removed = 0 AND p.user_id = ? ORDER BY p.id DESC LIMIT 60', me, me, userId);
  return rows.map((r) => shape(r, me));
}

export async function getPost(id, me) {
  const r = await db.get(SELECT + ' WHERE p.removed = 0 AND p.id = ?', me, me, id);
  return r ? shape(r, me) : null;
}

export async function createPost(me, { caption, mediaUrl, mediaType, auctionId }) {
  caption = String(caption || '').trim().slice(0, 300);
  if (!caption && !mediaUrl) throw new HttpError(400, 'Add a caption or a photo/video');
  if (mediaUrl && !['image', 'video'].includes(mediaType)) throw new HttpError(400, 'Invalid media type');
  let linked = null;
  if (auctionId) {
    const n = Number(auctionId);
    const a = Number.isSafeInteger(n) && n > 0 && n <= 2_147_483_647 ? await db.get('SELECT seller_id FROM auctions WHERE id = ?', n) : null;
    if (!a || a.seller_id !== me) throw new HttpError(403, 'You can only link your own lots');
    linked = n;
  }
  const id = await db.insert(
    'INSERT INTO posts (user_id, caption, media_url, media_type, auction_id, created_at) VALUES (?,?,?,?,?,?)',
    me, caption, mediaUrl || null, mediaUrl ? mediaType : null, linked, Date.now()
  );
  return getPost(id, me);
}

export async function toggleLike(me, postId) {
  if (!(await db.get('SELECT 1 AS x FROM posts WHERE id = ? AND removed = 0', postId))) throw new HttpError(404, 'Post not found');
  const had = await db.get('SELECT 1 AS x FROM post_likes WHERE post_id = ? AND user_id = ?', postId, me);
  if (had) await db.run('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?', postId, me);
  else await db.run('INSERT INTO post_likes (post_id, user_id) VALUES (?,?) ON CONFLICT DO NOTHING', postId, me);
  const count = (await db.get('SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?', postId)).n;
  return { liked: !had, count };
}

export { getPost as getPostForAi };
export const listComments = (postId, me) =>
  db.all(
    `SELECT c.id, c.text, c.created_at AS "at", c.user_id AS "userId", (c.user_id = ?) AS mine, c.ai, u.username
     FROM post_comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? AND c.removed = 0 ORDER BY c.id ASC LIMIT 100`,
    me, postId
  );

export async function addComment(me, postId, text) {
  text = String(text || '').trim().slice(0, 200);
  if (!text) throw new HttpError(400, 'Write a comment first');
  if (!(await db.get('SELECT 1 AS x FROM posts WHERE id = ? AND removed = 0', postId))) throw new HttpError(404, 'Post not found');
  const at = Date.now();
  const id = await db.insert('INSERT INTO post_comments (post_id, user_id, text, created_at) VALUES (?,?,?,?)', postId, me, text, at);
  const u = await db.get('SELECT username FROM users WHERE id = ?', me);
  const owner = await db.get('SELECT user_id FROM posts WHERE id = ?', postId);
  if (owner && owner.user_id !== me) await notify(db, owner.user_id, 'comment', `@${u.username} commented on your post: ${text.slice(0, 60)}`);
  return { id, text, at, userId: me, username: u.username };
}

export async function toggleFollow(me, targetId) {
  if (me === targetId) throw new HttpError(400, "You can't follow yourself");
  if (!(await db.get('SELECT 1 AS x FROM users WHERE id = ?', targetId))) throw new HttpError(404, 'User not found');
  const had = await db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND following_id = ?', me, targetId);
  if (had) await db.run('DELETE FROM follows WHERE follower_id = ? AND following_id = ?', me, targetId);
  else {
    await db.run('INSERT INTO follows (follower_id, following_id) VALUES (?,?) ON CONFLICT DO NOTHING', me, targetId);
    const u = await db.get('SELECT username FROM users WHERE id = ?', me);
    await notify(db, targetId, 'follow', `@${u.username} started following you.`);
  }
  return { following: !had };
}

export async function profileStats(userId) {
  const n = async (sql) => (await db.get(sql, userId)).n;
  return {
    posts: await n('SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND removed = 0'),
    followers: await n('SELECT COUNT(*) AS n FROM follows WHERE following_id = ?'),
    following: await n('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?'),
  };
}

// Only the author can delete a post. Its likes and comments go with it.
export async function deletePost(me, postId) {
  await tx(async (t) => {
    const p = await t.get('SELECT user_id FROM posts WHERE id = ? FOR UPDATE', postId);
    if (!p) throw new HttpError(404, 'Post not found');
    if (p.user_id !== me) throw new HttpError(403, 'You can only delete your own posts');
    await t.run('DELETE FROM post_likes WHERE post_id = ?', postId);
    await t.run('DELETE FROM post_comments WHERE post_id = ?', postId);
    await t.run('DELETE FROM ai_audio WHERE post_id = ?', postId);
    await t.run('DELETE FROM ai_scripts WHERE post_id = ?', postId);
    await t.run('DELETE FROM posts WHERE id = ?', postId);
  });
  return { ok: true };
}
