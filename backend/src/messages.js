// Direct messages (buyer <-> seller, or anyone <-> anyone).
import { db } from './db.js';
import { HttpError } from './auctions.js';

export async function conversations(me) {
  const rows = await db.all(
    `SELECT m.id, m.from_id AS "fromId", m.to_id AS "toId", m.text, m.created_at AS "at",
            u.id AS "peerId", u.username AS "peer",
            (SELECT COUNT(*) FROM messages x WHERE x.from_id = u.id AND x.to_id = ? AND x.read_at IS NULL) AS unread
     FROM messages m
     JOIN users u ON u.id = CASE WHEN m.from_id = ? THEN m.to_id ELSE m.from_id END
     WHERE m.id IN (
       SELECT MAX(id) FROM messages WHERE from_id = ? OR to_id = ?
       GROUP BY CASE WHEN from_id = ? THEN to_id ELSE from_id END
     )
     ORDER BY m.id DESC LIMIT 50`,
    me, me, me, me, me
  );
  return rows.map((r) => ({ ...r, unread: Number(r.unread), mine: r.fromId === me }));
}

export async function thread(me, peerId) {
  const peer = await db.get('SELECT id, username FROM users WHERE id = ?', peerId);
  if (!peer) throw new HttpError(404, 'User not found');
  await db.run('UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL', Date.now(), peerId, me);
  const rows = await db.all(
    `SELECT id, from_id AS "fromId", text, created_at AS "at" FROM messages
     WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ORDER BY id DESC LIMIT 100`,
    me, peerId, peerId, me
  );
  return { peer, messages: rows.reverse() };
}

export async function send(me, peerId, text) {
  const body = String(text ?? '').trim();
  if (!body) throw new HttpError(400, 'Write a message first');
  if (body.length > 500) throw new HttpError(400, 'Messages are limited to 500 characters');
  if (peerId === me) throw new HttpError(400, "You can't message yourself");
  const peer = await db.get('SELECT id FROM users WHERE id = ?', peerId);
  if (!peer) throw new HttpError(404, 'User not found');
  const at = Date.now();
  const id = await db.insert('INSERT INTO messages (from_id, to_id, text, created_at) VALUES (?,?,?,?)', me, peerId, body, at);
  return { id, fromId: me, text: body, at };
}

export const dmUnread = async (me) => Number((await db.get('SELECT COUNT(*) AS n FROM messages WHERE to_id = ? AND read_at IS NULL', me)).n);

// Find another account by name so anyone can start a chat (not only from a shop page).
export async function findUsers(me, q) {
  const term = String(q || '').trim().toLowerCase().replace(/^@/, '').slice(0, 30);
  if (term.length < 1) return [];
  const rows = await db.all(
    "SELECT id, username FROM users WHERE id <> ? AND suspended = 0 AND lower(username) LIKE ? ORDER BY (lower(username) = ?) DESC, username LIMIT 10",
    me, `%${term.replace(/[%_]/g, '')}%`, term
  );
  return rows.map((r) => ({ id: r.id, username: r.username }));
}
