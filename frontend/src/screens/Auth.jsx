import { useEffect, useState } from 'react';
import { Logo } from '../ui.jsx';
import { ChevronLeft, Check, Circle, Eye, EyeOff, User, UserPlus } from 'lucide-react';
import { api, getConfig } from '../api.js';

const DEMOS = [['Seller 1', 'seller@demo.com'], ['Seller 2', 'pokepulls@demo.com'], ['Buyer 1', 'shopper@demo.com'], ['Buyer 2', 'shopper2@demo.com']];

function Password({ value, onChange, placeholder = 'Password', auto }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <input className="input" type={show ? 'text' : 'password'} placeholder={placeholder} value={value} onChange={onChange} autoComplete={auto} />
      <button type="button" className="field-eye" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
    </div>
  );
}

export default function Auth({ onLogin, start }) {
  const [view, setView] = useState(start || 'welcome'); // welcome | login | signup | username | forgot | reset
  const [f, setF] = useState({ who: '', username: '', email: '', password: '', code: '', acct: 'buyer' });
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [canReset, setCanReset] = useState(true);
  const [wait, setWait] = useState(0); // resend countdown
  const [avail, setAvail] = useState('idle'); // idle | checking | ok | taken | bad
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const go = (v) => { setErr(''); setInfo(''); setView(v); };

  useEffect(() => { getConfig().then((c) => setCanReset(c?.passwordReset !== false)); }, []);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  useEffect(() => {
    if (view !== 'username') return;
    const name = f.username.trim();
    if (!name) { setAvail('idle'); return; }
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) { setAvail('bad'); return; }
    setAvail('checking');
    let live = true;
    const t = setTimeout(() => api.get(`/api/auth/username?name=${encodeURIComponent(name)}`).then((r) => { if (live) setAvail(r.available ? 'ok' : 'taken'); }).catch(() => { if (live) setAvail('idle'); }), 350);
    return () => { live = false; clearTimeout(t); };
  }, [f.username, view]);

  async function run(fn) {
    setErr(''); setBusy(true);
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  const login = (e) => { e.preventDefault(); run(async () => { const r = await api.post('/api/auth/login', { email: f.who.trim(), password: f.password }); onLogin(r.token, r.user); }); };
  const signup = (e) => { e.preventDefault(); run(async () => { const r = await api.post('/api/auth/register', { username: f.username.trim(), email: f.email.trim(), password: f.password }); try { if (f.acct === 'seller') sessionStorage.setItem('bt_want_seller', '1'); } catch { /* private mode */ } onLogin(r.token, r.user); }); };
  const next = (e) => {
    e.preventDefault();
    if (!f.username) { const base = f.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16); if (base.length >= 3) setF((x) => ({ ...x, username: base })); }
    go('username');
  };
  const sendCode = (e) => {
    e?.preventDefault();
    run(async () => { await api.post('/api/auth/forgot', { email: f.email.trim() }); setWait(45); setInfo(''); setF((x) => ({ ...x, code: '', password: '' })); setView('reset'); });
  };
  const reset = (e) => { e.preventDefault(); run(async () => { const r = await api.post('/api/auth/reset', { email: f.email.trim(), code: f.code.trim(), password: f.password }); onLogin(r.token, r.user); }); };

  const demo = (email) => { setF({ ...f, who: email, password: 'demo1234' }); go('login'); };

  const rules = [
    ['8 to 72 characters', f.password.length >= 8 && f.password.length <= 72],
    ['Letters and numbers recommended', /[a-zA-Z]/.test(f.password) && /\d/.test(f.password)],
  ];
  const userOk = /^[a-zA-Z0-9_]{3,20}$/.test(f.username);
  const mailOk = /^\S+@\S+\.\S+$/.test(f.email);
  const back = view === 'welcome' ? null : view === 'username' ? 'signup' : view === 'reset' ? 'forgot' : view === 'forgot' ? 'login' : 'welcome';

  return (
    <div className="auth-wrap">
      <div className="auth-top">{back && <button className="tb-btn" onClick={() => go(back)} aria-label="Back"><ChevronLeft size={24} /></button>}</div>

      {view === 'welcome' && (
        <>
          <div className="auth-main">
            <div className="auth-hero"><Logo size={84} /></div>
            <h1 className="auth-title">Log in to ShopOn</h1>
            <p className="auth-sub">Shop live, bid in real time and win. Manage your account, orders and favourites.</p>
            <button className="opt-row" onClick={() => go('login')}><User size={20} /><span>Use email or username</span></button>
            <button className="opt-row" onClick={() => go('signup')}><UserPlus size={20} /><span>Create a new account</span></button>
            <div className="demo-line">Just looking? Try a demo:
              {DEMOS.map(([l, em]) => <button key={em} onClick={() => demo(em)}>{l}</button>)}
            </div>
            <p className="terms">By continuing, you agree to ShopOn&apos;s Terms of Service and confirm that you have read our Privacy Policy.</p>
          </div>
          <div className="auth-foot">Don&apos;t have an account? <button className="link" onClick={() => go('signup')}>Sign up</button></div>
        </>
      )}

      {view === 'login' && (
        <>
          <form className="auth-main" onSubmit={login} style={{ justifyContent: 'flex-start', paddingTop: 12 }}>
            <h1 className="auth-form-title">Log in</h1>
            <div className="row-between" style={{ marginTop: 14 }}><b style={{ fontSize: 14 }}>Email or username</b></div>
            <div className="field"><input className="input" placeholder="Email or username" value={f.who} onChange={set('who')} autoCapitalize="none" autoCorrect="off" autoComplete="username" style={{ paddingRight: 14 }} /></div>
            <Password value={f.password} onChange={set('password')} auto="current-password" />
            {canReset && <button type="button" className="link" style={{ marginTop: 14, textAlign: 'left', color: 'var(--muted)', fontWeight: 600 }} onClick={() => { setF({ ...f, email: f.who.includes('@') ? f.who : f.email }); go('forgot'); }}>Forgot password?</button>}
            {err && <div className="error" role="alert">{err}</div>}
            <button className="btn btn-accent btn-block" style={{ marginTop: 20, opacity: !f.who || !f.password ? 0.45 : 1 }} disabled={busy || !f.who || !f.password}>{busy ? 'Logging in...' : 'Log in'}</button>
            <div className="demo-line" style={{ marginTop: 18 }}>Just looking? Try a demo:
              {DEMOS.map(([l, em]) => <button type="button" key={em} onClick={() => demo(em)}>{l}</button>)}
            </div>
          </form>
          <div className="auth-foot">Don&apos;t have an account? <button className="link" onClick={() => go('signup')}>Sign up</button></div>
        </>
      )}

      {view === 'username' && (
        <>
          <form className="auth-main" onSubmit={signup} style={{ justifyContent: 'flex-start', paddingTop: 12 }}>
            <h1 className="auth-form-title">Choose your username</h1>
            <p className="muted" style={{ margin: '0 0 8px', fontSize: 14 }}>Step 2 of 2. This is the name other people see. Pick one you like, because you can&apos;t change it later.</p>
            <div className="field"><input className="input" placeholder="Username" value={f.username} onChange={set('username')} autoFocus autoCapitalize="none" autoCorrect="off" autoComplete="username" maxLength={20} style={{ paddingRight: 14 }} /></div>
            <div className="mini" style={{ marginTop: 8, minHeight: 18, color: avail === 'ok' ? '#1f7a3d' : avail === 'taken' || avail === 'bad' ? '#b4132f' : 'var(--muted)' }}>
              {avail === 'checking' ? 'Checking...' : avail === 'ok' ? `@${f.username.trim()} is available` : avail === 'taken' ? 'That username is taken. Try another.' : avail === 'bad' || (f.username && !userOk) ? '3 to 20 letters, numbers or underscore' : '3 to 20 letters, numbers or underscore'}
            </div>
            {err && <div className="error" role="alert">{err}</div>}
            <button className="btn btn-accent btn-block" style={{ marginTop: 20, opacity: avail === 'ok' ? 1 : 0.45 }} disabled={busy || avail !== 'ok'}>{busy ? 'Creating...' : 'Create account'}</button>
            <p className="terms">By continuing, you agree to ShopOn&apos;s Terms of Service and confirm that you have read our Privacy Policy.</p>
          </form>
          <div className="auth-foot"><button className="link" onClick={() => go('signup')}>Back</button></div>
        </>
      )}

      {view === 'signup' && (
        <>
          <form className="auth-main" onSubmit={next} style={{ justifyContent: 'flex-start', paddingTop: 12 }}>
            <h1 className="auth-form-title">Sign up</h1>
            <p className="muted" style={{ margin: '0 0 8px', fontSize: 14 }}>Step 1 of 2: choose your account type, then your email and password.</p>
            <label className="label" htmlFor="acct">Account type</label>
            <select id="acct" className="input" value={f.acct} onChange={set('acct')}>
              <option value="buyer">Buyer: shop, bid and follow sellers</option>
              <option value="seller">Seller: also sell and go live</option>
            </select>
            <p className="mini" style={{ margin: '6px 0 12px' }}>{f.acct === 'seller' ? 'After sign-up you will add a return address and answer a few questions.' : 'You can become a seller later from your Account page.'}</p>
            <div className="field"><input className="input" type="email" placeholder="Email" value={f.email} onChange={set('email')} autoCapitalize="none" autoComplete="email" style={{ paddingRight: 14 }} /></div>
            <Password value={f.password} onChange={set('password')} auto="new-password" />
            <ul className="rules">{rules.map(([t, ok]) => <li key={t} className={ok ? 'pass' : ''}>{ok ? <Check size={14} /> : <Circle size={14} />}{t}</li>)}</ul>
            {err && <div className="error" role="alert">{err}</div>}
            <button className="btn btn-accent btn-block" style={{ marginTop: 20, opacity: !(mailOk && f.password.length >= 8) ? 0.45 : 1 }} disabled={busy || !(mailOk && f.password.length >= 8)}>Next</button>
            <p className="terms">By continuing, you agree to ShopOn&apos;s Terms of Service and confirm that you have read our Privacy Policy.</p>
          </form>
          <div className="auth-foot">Already have an account? <button className="link" onClick={() => go('login')}>Log in</button></div>
        </>
      )}

      {view === 'forgot' && (
        <form className="auth-main" onSubmit={sendCode} style={{ justifyContent: 'flex-start', paddingTop: 12 }}>
          <h1 className="auth-form-title">Reset password</h1>
          <p className="muted" style={{ margin: '0 0 8px', fontSize: 14 }}>Enter the email linked to your account. We&apos;ll send you a 6-digit code.</p>
          <div className="field"><input className="input" type="email" placeholder="Email" value={f.email} onChange={set('email')} autoCapitalize="none" autoComplete="email" style={{ paddingRight: 14 }} autoFocus /></div>
          {err && <div className="error" role="alert">{err}</div>}
          <button className="btn btn-accent btn-block" style={{ marginTop: 20, opacity: !mailOk ? 0.45 : 1 }} disabled={busy || !mailOk}>{busy ? 'Sending...' : 'Send code'}</button>
        </form>
      )}

      {view === 'reset' && (
        <form className="auth-main" onSubmit={reset} style={{ justifyContent: 'flex-start', paddingTop: 12 }}>
          <h1 className="auth-form-title">Enter the code</h1>
          <p className="muted" style={{ margin: '0 0 12px', fontSize: 14 }}>If <b style={{ color: 'var(--text)' }}>{f.email}</b> has an account, we sent a 6-digit code. It expires in 10 minutes.</p>
          <input className="input code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="------" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} autoFocus />
          <Password value={f.password} onChange={set('password')} placeholder="New password (8+ characters)" auto="new-password" />
          {err && <div className="error" role="alert">{err}</div>}
          {info && <div className="ok">{info}</div>}
          <button className="btn btn-accent btn-block" style={{ marginTop: 20, opacity: f.code.length !== 6 || f.password.length < 8 ? 0.45 : 1 }} disabled={busy || f.code.length !== 6 || f.password.length < 8}>{busy ? 'Saving...' : 'Reset password and log in'}</button>
          <button type="button" className="link" style={{ marginTop: 16, alignSelf: 'center', opacity: wait ? 0.5 : 1 }} disabled={wait > 0 || busy} onClick={() => sendCode()}>{wait ? `Resend code in ${wait}s` : 'Resend code'}</button>
        </form>
      )}
    </div>
  );
}
