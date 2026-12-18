// v27.1: reporting feed posts, post comments and direct messages. FRESH server, ADMIN_EMAILS=timepieces@demo.com
const BASE = process.env.BASE_URL || 'http://localhost:4000';
let failed = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) failed++; };
async function call(method, url, token, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const L = async (e) => { const r = await call('POST', '/api/auth/login', null, { email: e, password: 'demo1234' }); return { t: r.data.token, id: r.data.user.id }; };
const AD = await L('timepieces@demo.com'), S = await L('seller@demo.com'), B1 = await L('buyer1@demo.com'), B2 = await L('buyer2@demo.com');
const A = '/api/admin/c';
let r;

// ---- post ----
r = await call('POST', '/api/posts', S.t, { caption: 'Message me on whatsapp for cheaper price' }); const post = r.data.post || r.data; check('seller makes a post', r.status < 300 && post.id, JSON.stringify(r.data).slice(0, 80));
r = await call('POST', '/api/reports', S.t, { kind: 'post', id: post.id, reason: 'Scam or fraud' }); check('cannot report your own post', r.status === 400);
r = await call('POST', '/api/reports', B1.t, { kind: 'post', id: post.id, reason: 'Nope' }); check('bad reason rejected', r.status === 400);
r = await call('POST', '/api/reports', B1.t, { kind: 'post', id: 999999, reason: 'Scam or fraud' }); check('missing post 404', r.status === 404);
r = await call('POST', '/api/reports', B1.t, { kind: 'post', id: post.id, reason: 'Scam or fraud', details: 'asks for off-app payment' }); check('buyer reports the post', r.status === 200 || r.status === 201, r.status);
const pr = r.data.id;
r = await call('POST', '/api/reports', B1.t, { kind: 'post', id: post.id, reason: 'Scam or fraud' }); check('duplicate open report is 409', r.status === 409);

// ---- comment ----
r = await call('POST', `/api/posts/${post.id}/comments`, B2.t, { text: 'rude abusive words here' }); const cm = r.data.comment; check('comment added', !!cm?.id);
r = await call('GET', `/api/posts/${post.id}/comments`, B2.t); check('comment list marks own comment', r.data.comments[0].mine === true);
r = await call('GET', `/api/posts/${post.id}/comments`, B1.t); check('and not for others', r.data.comments[0].mine === false);
r = await call('POST', '/api/reports', B2.t, { kind: 'comment', id: cm.id, reason: 'Harassment or abuse' }); check('cannot report own comment', r.status === 400);
r = await call('POST', '/api/reports', B1.t, { kind: 'comment', id: cm.id, reason: 'Harassment or abuse' }); check('reports the comment', r.status === 200 || r.status === 201);
const cr = r.data.id;

// ---- message ----
r = await call('POST', `/api/dm/${B1.id}`, B2.t, { text: 'send money to my upi 9876543210' }); const msg = r.data.message; check('DM sent', !!msg?.id);
r = await call('POST', '/api/reports', S.t, { kind: 'message', id: msg.id, reason: 'Scam or fraud' }); check('a stranger cannot report someone else’s DM', r.status === 404);
r = await call('POST', '/api/reports', B2.t, { kind: 'message', id: msg.id, reason: 'Scam or fraud' }); check('sender cannot report own message', r.status === 404);
r = await call('POST', '/api/reports', B1.t, { kind: 'message', id: msg.id, reason: 'Scam or fraud', details: 'asked me to pay outside' }); check('recipient reports the message', r.status === 200 || r.status === 201);
const mr = r.data.id;

// ---- admin ----
r = await call('GET', `${A}/reports?kind=message`, AD.t); const mrow = r.data.rows?.find((x) => x.id === mr) || r.data.items?.find((x) => x.id === mr);
check('admin sees message report with saved text', !!mrow && mrow.evidence.includes('upi') && mrow.target.label.includes('upi'), JSON.stringify(Object.keys(r.data)));
r = await call('GET', `${A}/reports?kind=post`, AD.t); const list = r.data.rows || r.data.items || []; check('kind filter works', list.length === 1 && list[0].kind === 'post');
r = await call('GET', `${A}/reports?kind=comment`, AD.t); check('comment filter works', (r.data.rows || r.data.items || []).length === 1);
r = await call('GET', `${A}/reports`, B1.t); check('non-admin blocked', r.status === 403);

r = await call('GET', `${A}/flagged-accounts`, AD.t); const fl = r.data.rows || r.data.items || [];
check('flagged accounts count owners of posts/comments/messages', fl.some((x) => x.userId === S.id) && fl.some((x) => x.userId === B2.id), fl.map((x) => x.username).join(','));
r = await call('GET', `${A}/reports?uid=${B2.id}`, AD.t); check('View reports for an account lists its comment and message', (r.data.rows || r.data.items || []).length === 2);

r = await call('POST', `${A}/reports/${mr}/resolve`, AD.t, { action: 'takedown' }); check('messages cannot be taken down', r.status === 400);
r = await call('POST', `${A}/reports/${pr}/resolve`, AD.t, { action: 'takedown', note: 'off-app payment' }); check('admin removes the post', r.status === 200, r.status);
r = await call('GET', '/api/feed', B1.t); check('removed post leaves the feed', !r.data.posts.some((x) => x.id === post.id));
r = await call('GET', `/api/users/${S.id}/posts`, B1.t); check('and the profile grid', !r.data.posts.some((x) => x.id === post.id));
r = await call('POST', `/api/posts/${post.id}/comments`, B1.t, { text: 'hi' }); check('cannot comment on a removed post', r.status === 404);
r = await call('GET', `${A}/reports?kind=post`, AD.t); const done = (r.data.rows || r.data.items)[0]; check('report closed as actioned with the text kept', done.status === 'actioned' && done.evidence.includes('whatsapp'));
r = await call('GET', '/api/notifications', S.t); check('author is told', JSON.stringify(r.data).includes('was removed'), r.status);

r = await call('POST', `${A}/reports/${cr}/resolve`, AD.t, { action: 'takedown' }); check('admin removes the comment', r.status === 200);
r = await call('POST', '/api/posts', S.t, { caption: 'second' }); const p2 = r.data.post || r.data;
r = await call('POST', `/api/posts/${p2.id}/comments`, B2.t, { text: 'visible' }); const c2 = r.data.comment;
r = await call('POST', `/api/posts/${p2.id}/comments`, B2.t, { text: 'will vanish' }); const c3 = r.data.comment;
r = await call('POST', '/api/reports', B1.t, { kind: 'comment', id: c3.id, reason: 'Other' }); const cr3 = r.data.id;
r = await call('POST', `${A}/reports/${cr3}/resolve`, AD.t, { action: 'takedown' });
r = await call('GET', `/api/posts/${p2.id}/comments`, B1.t); check('removed comment hidden, other stays', r.data.comments.length === 1 && r.data.comments[0].id === c2.id);
r = await call('GET', '/api/feed', B1.t); check('comment count excludes removed', r.data.posts.find((x) => x.id === p2.id).comments === 1);

r = await call('POST', `${A}/reports/${mr}/resolve`, AD.t, { action: 'suspend' }); check('suspending the DM sender works', r.status === 200);
r = await call('GET', '/api/feed', B2.t); check('suspended sender is signed out', r.status === 401 || r.status === 403, r.status);
await call('POST', `${A}/../users/${B2.id}/suspend`, AD.t, { on: false });
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
