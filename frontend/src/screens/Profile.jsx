import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { api } from '../api.js';

export default function Profile({ user, onLogout }) {
  const [wins, setWins] = useState(null);
  const [stats, setStats] = useState(null);
  useEffect(() => {
    api.get('/api/orders').then((r) => setWins(r.orders.length)).catch(() => {});
    api.get(`/api/users/${user.id}`).then((r) => setStats(r.stats)).catch(() => {});
  }, [user.id]);

  const [pw, setPw] = useState(null); // null = closed, otherwise { current, next }
  const [pwMsg, setPwMsg] = useState('');
  async function changePassword(e) {
    e.preventDefault();
    setPwMsg('');
    try {
      await api.post('/api/me/password', { current: pw.current, next: pw.next });
      setPw(null);
      setPwMsg('Password changed.');
    } catch (err) { setPwMsg(err.message); }
  }

  return (
    <>
      <h2 className="page">Profile</h2>
      <div className="list-item">
        <div className="em" style={{ background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 700, fontSize: 22 }}>
          {user.username[0].toUpperCase()}
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>@{user.username}</div>
          <div className="mini">{user.email}</div>
          <div className="tag" style={{ marginTop: 4 }}>{user.role}</div>
        </div>
      </div>
      <div className="row3" style={{ marginTop: 12 }}>
        <div className="stat"><b className="num">{stats?.posts ?? '-'}</b><span className="mini">Posts</span></div>
        <div className="stat"><b className="num">{stats?.followers ?? '-'}</b><span className="mini">Followers</span></div>
        <div className="stat"><b className="num">{stats?.following ?? '-'}</b><span className="mini">Following</span></div>
      </div>
      <div className="row2" style={{ marginTop: 10 }}>
        <div className="stat"><b className="num">{wins ?? '-'}</b><span className="mini">Orders</span></div>
        <div className="stat"><b className="num">{user.paddle}</b><span className="mini">Paddle number</span></div>
      </div>
      {pw ? (
        <form style={{ marginTop: 16, display: 'grid', gap: 10, padding: 14, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16 }} onSubmit={changePassword}>
          <input className="input" type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <input className="input" type="password" placeholder="New password (8+ characters)" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <div className="row2">
            <button type="button" className="btn btn-ghost" onClick={() => { setPw(null); setPwMsg(''); }}>Cancel</button>
            <button className="btn btn-accent">Save</button>
          </div>
        </form>
      ) : (
        <button className="btn btn-ghost btn-block" style={{ marginTop: 16 }} onClick={() => { setPwMsg(''); setPw({ current: '', next: '' }); }}>Change password</button>
      )}
      {pwMsg && <div className={pwMsg === 'Password changed.' ? 'mini' : 'error'} style={{ marginTop: 8 }}>{pwMsg}</div>}
      <button className="btn btn-ghost btn-block" style={{ marginTop: 12 }} onClick={onLogout}><LogOut size={18} /> Log out</button>
    </>
  );
}
