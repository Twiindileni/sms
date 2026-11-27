import { useState } from 'react';
import { supabase } from '../api.js';
import Icon from './Icon.jsx';
import AetherBackground from './AetherBackground.jsx';

export default function Auth() {
  const [mode, setMode] = useState('signin'); // signin | signup | reset
  const [form, setForm] = useState({ email: '', password: '', full_name: '', company: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [show, setShow] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: form.email, password: form.password });
        if (error) throw error;
      } else if (mode === 'signup') {
        if (form.password.length < 8) throw new Error('Use at least 8 characters for your password');
        const { data, error } = await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: { data: { full_name: form.full_name, company: form.company }, emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) { setNotice('Check your email and click the link to confirm your account, then sign in.'); setMode('signin'); }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(form.email, { redirectTo: window.location.origin });
        if (error) throw error;
        setNotice('If that email has an account, a reset link is on its way. After opening it, set a new password under Profile.');
        setMode('signin');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const title = { signin: 'Welcome back', signup: 'Create your account', reset: 'Reset password' }[mode];
  const sub = {
    signin: 'Sign in to send SMS and manage your API keys.',
    signup: 'Get API access to send SMS from your apps and websites.',
    reset: "We'll email you a link to reset your password.",
  }[mode];

  return (
    <div className="login-wrap">
      <AetherBackground />
      <div className="login-card">
        <section className="login-side">
          <div className="brand"><img src="/logo.jpg" alt="" /> Purpose</div>
          <div>
            <h1>SMS for your apps, built in Namibia.</h1>
            <p>One API to send order updates, one-time codes and reminders. Pay for what you send, track every delivery.</p>
            <ul className="ticks">
              <li><Icon name="check" size={15} /> Simple REST API with API keys</li>
              <li><Icon name="check" size={15} /> Delivery webhooks</li>
              <li><Icon name="check" size={15} /> Prepaid credits, no contracts</li>
            </ul>
          </div>
          <span className="side-foot-text">Purpose Technology · Sheka Investment CC</span>
        </section>

        <section className="login-form">
          <h2>{title}</h2>
          <p className="sub">{sub}</p>
          {notice && <p className="notice">{notice}</p>}
          <form onSubmit={submit} className="stack">
            {mode === 'signup' && (
              <div className="two">
                <label className="input"><span>Full name</span><div className="input-box"><input required value={form.full_name} onChange={set('full_name')} placeholder="Jane Shikongo" /></div></label>
                <label className="input"><span>Company</span><div className="input-box"><input value={form.company} onChange={set('company')} placeholder="Optional" /></div></label>
              </div>
            )}
            <label className="input">
              <span>Email</span>
              <div className="input-box"><Icon name="mail" /><input type="email" required value={form.email} onChange={set('email')} placeholder="you@company.na" autoFocus /></div>
            </label>
            {mode !== 'reset' && (
              <label className="input">
                <span>Password</span>
                <div className="input-box">
                  <Icon name="lock" />
                  <input type={show ? 'text' : 'password'} required value={form.password} onChange={set('password')} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'} />
                  <button type="button" className="eye" onClick={() => setShow((s) => !s)} aria-label="Show password"><Icon name={show ? 'eye-off' : 'eye'} /></button>
                </div>
              </label>
            )}
            {error && <p className="form-error">{error}</p>}
            <button className="btn primary block" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'} <Icon name="arrow" size={16} />
            </button>
          </form>
          <div className="auth-links">
            {mode === 'signin' && <>
              <button className="link" onClick={() => { setMode('reset'); setError(''); }}>Forgot password?</button>
              <span>New here? <button className="link" onClick={() => { setMode('signup'); setError(''); }}>Create an account</button></span>
            </>}
            {mode !== 'signin' && <span>Already have an account? <button className="link" onClick={() => { setMode('signin'); setError(''); }}>Sign in</button></span>}
          </div>
        </section>
      </div>
    </div>
  );
}
