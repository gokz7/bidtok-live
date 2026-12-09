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
      <button className="btn btn-ghost btn-block" style={{ marginTop: 20 }} onClick={onLogout}><LogOut size={18} /> Log out</button>
    </>
  );
}
