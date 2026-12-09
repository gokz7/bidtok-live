import { useState } from 'react';
import { Zap } from 'lucide-react';
import { api } from '../api.js';

export default function Auth({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ username: '', email: '', password: '', role: 'buyer' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const body = mode === 'login' ? { email: f.email, password: f.password } : f;
      const r = await api.post(mode === 'login' ? '/api/auth/login' : '/api/auth/register', body);
      onLogin(r.token, r.user);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }
  const demo = (email) => { setMode('login'); setF({ ...f, email, password: 'demo1234' }); };

  return (
    <div className="app auth">
      <div className="brand">
        <span className="logo"><Zap size={20} /></span>
        <span>BidTok<em>.live</em></span>
      </div>
      <h1>Bid live.<br />Win in seconds.</h1>
      <p className="muted" style={{ marginTop: 0 }}>Real-time auctions with a server-side clock.</p>

      <div className="seg" style={{ margin: '20px 0 4px' }}>
        <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')} type="button">Log in</button>
        <button className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')} type="button">Sign up</button>
      </div>

      <form onSubmit={submit}>
        {mode === 'register' && (
          <>
            <label className="label">Username</label>
            <input className="input" value={f.username} onChange={set('username')} autoCapitalize="none" autoComplete="username" />
            <label className="label">I want to</label>
            <div className="seg">
              <button type="button" className={f.role === 'buyer' ? 'on' : ''} onClick={() => setF({ ...f, role: 'buyer' })}>Buy &amp; bid</button>
              <button type="button" className={f.role === 'seller' ? 'on' : ''} onClick={() => setF({ ...f, role: 'seller' })}>Sell live</button>
            </div>
          </>
        )}
        <label className="label">Email</label>
        <input className="input" type="email" value={f.email} onChange={set('email')} autoCapitalize="none" autoComplete="email" />
        <label className="label">Password</label>
        <input className="input" type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        {err && <div className="error">{err}</div>}
        <button className="btn btn-accent btn-block" style={{ marginTop: 18 }} disabled={busy}>
          {busy ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Create account'}
        </button>
      </form>

      <div className="demo-row">
        <span className="mini" style={{ width: '100%' }}>Demo accounts (password demo1234)</span>
        <button className="pill" onClick={() => demo('seller@demo.com')}>Seller</button>
        <button className="pill" onClick={() => demo('buyer1@demo.com')}>Buyer 1</button>
        <button className="pill" onClick={() => demo('buyer2@demo.com')}>Buyer 2</button>
      </div>
    </div>
  );
}
