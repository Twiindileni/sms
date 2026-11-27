import { useEffect, useState } from 'react';
import { api, supabase, fmtDate } from '../api.js';
import { PageHead, CardTitle } from '../components/ui.jsx';

// Payment + proof-of-payment contact
const PAY_PHONE_DISPLAY = '081 785 4573';
const PAY_PHONE_INTL = '264817854573'; // WhatsApp format: country code, no + or spaces
const WALLETS = ['eWallet', 'Pay to Cell', 'EasyWallet', 'BlueWallet'];

export default function Profile({ me, reload, notify, session }) {
  const p = me?.profile;
  const [form, setForm] = useState({ full_name: p?.full_name || '', company: p?.company || '', phone: p?.phone || '' });
  const [pw, setPw] = useState('');
  const [ledger, setLedger] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/ledger').then((r) => setLedger(r.ledger)).catch(() => setLedger([])); }, [me?.profile?.credits]);
  useEffect(() => { if (p) setForm({ full_name: p.full_name || '', company: p.company || '', phone: p.phone || '' }); }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { await api('/me', { method: 'PATCH', body: form }); notify('Profile saved'); reload(); }
    catch (err) { notify(err.message, 'bad'); } finally { setBusy(false); }
  }
  async function changePw(e) {
    e.preventDefault();
    if (pw.length < 8) return notify('Use at least 8 characters', 'bad');
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) notify(error.message, 'bad'); else { notify('Password updated'); setPw(''); }
  }

  return (
    <>
      <PageHead title="Profile & credits" sub="Your details, password and credit history." />
      <section className="two-col">
        <div className="card">
          <CardTitle icon="user">Profile</CardTitle>
          <form className="stack" onSubmit={save}>
            <label className="input"><span>Email</span><div className="input-box disabled"><input value={session.user.email} readOnly /></div></label>
            <div className="two">
              <label className="input"><span>Full name</span><div className="input-box"><input value={form.full_name} onChange={set('full_name')} /></div></label>
              <label className="input"><span>Company</span><div className="input-box"><input value={form.company} onChange={set('company')} /></div></label>
            </div>
            <label className="input"><span>Phone</span><div className="input-box"><input value={form.phone} onChange={set('phone')} placeholder="+264 81 …" /></div></label>
            <button className="btn primary" disabled={busy || !p}>Save changes</button>
          </form>
          <form className="stack pw" onSubmit={changePw}>
            <label className="input"><span>New password</span><div className="input-box"><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" /></div></label>
            <button className="btn light" disabled={!pw}>Update password</button>
          </form>
        </div>

        <div className="card">
          <CardTitle icon="card">Credits</CardTitle>
          <div className="big">{(p?.credits ?? 0).toLocaleString()}<span> credits</span></div>
          <div className="topup">
            <b>How to top up</b>
            <ol>
              <li>
                Pay using one of these options. Use your email <b>{session.user.email}</b> as the reference.
                <ul className="pay-options">
                  <li><span>EFT</span>Purpose Technology (Sheka Investment CC)</li>
                  <li className="wallet">
                    <span>eWallet</span>
                    <div>
                      Send to <b>{PAY_PHONE_DISPLAY}</b>
                      <div className="wallets">{WALLETS.map((w) => <em key={w}>{w}</em>)}</div>
                    </div>
                  </li>
                </ul>
              </li>
              <li>Send your proof of payment on WhatsApp.</li>
              <li>We add the credits to this account, usually the same day.</li>
            </ol>
            <a
              className="btn whatsapp block"
              href={`https://wa.me/${PAY_PHONE_INTL}?text=${encodeURIComponent(`Hi Purpose Technology, here is my proof of payment for SMS credits.\nAccount: ${session.user.email}\nAmount paid: N$`)}`}
              target="_blank"
              rel="noreferrer"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z"/></svg>
              Send proof of payment on WhatsApp
            </a>
          </div>
          <p className="menu-label">History</p>
          {!ledger ? <p className="empty">Loading…</p> : !ledger.length ? <p className="empty">No credit activity yet.</p> : (
            <ul className="ledger">
              {ledger.slice(0, 30).map((l) => (
                <li key={l.id}><div><b>{l.reason}</b><span>{fmtDate(l.created_at)}</span></div><strong className={l.delta > 0 ? 'pos' : ''}>{l.delta > 0 ? '+' : ''}{l.delta}</strong></li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
