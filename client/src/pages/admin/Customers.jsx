import { useEffect, useState } from 'react';
import { api, fmtDay, fmtDate } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { PageHead, Status, Modal, Stat } from '../../components/ui.jsx';

export default function Customers({ notify, reload }) {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [topup, setTopup] = useState(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api('/admin/customers').then((r) => setRows(r.customers)).catch((e) => notify(e.message, 'bad'));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function addCredits(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api(`/admin/customers/${topup.id}/credits`, { method: 'POST', body: { amount: Number(amount), reason } });
      notify(`Balance is now ${r.credits} credits`); setTopup(null); setAmount(''); setReason(''); load(); reload();
    } catch (err) { notify(err.message, 'bad'); } finally { setBusy(false); }
  }
  async function setStatus(c, status) {
    try { await api(`/admin/customers/${c.id}`, { method: 'PATCH', body: { status } }); notify(`${c.email} is now ${status}`); load(); }
    catch (err) { notify(err.message, 'bad'); }
  }

  const shown = (rows || []).filter((c) => !q || `${c.email} ${c.full_name} ${c.company}`.toLowerCase().includes(q.toLowerCase()));
  const totals = (rows || []).reduce((a, c) => ({ credits: a.credits + c.credits, used: a.used + c.usage.credits_used }), { credits: 0, used: 0 });

  return (
    <>
      <PageHead title="Customers" sub="Everyone who signed up, their balance and usage." />
      <section className="stats">
        <Stat icon="users" label="Customers" value={rows ? rows.length : '…'} />
        <Stat icon="card" label="Credits held by customers" value={totals.credits.toLocaleString()} />
        <Stat icon="send" label="Credits used (all time)" value={totals.used.toLocaleString()} />
      </section>
      <section className="card">
        <div className="toolbar">
          <label className="search"><Icon name="search" size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company or email" /></label>
        </div>
        {!rows ? <p className="empty">Loading…</p> : !shown.length ? <p className="empty">No customers yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Customer</th><th>Joined</th><th>Credits</th><th>Sent</th><th>Last sent</th><th>Status</th><th /></tr></thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="who"><span className="avatar">{(c.full_name || c.email).charAt(0).toUpperCase()}</span>
                        <div><b>{c.company || c.full_name || '—'}{c.role === 'admin' && <span className="tag">admin</span>}</b><span>{c.email}</span></div></div>
                    </td>
                    <td className="nowrap">{fmtDay(c.created_at)}</td>
                    <td className="strong">{c.credits.toLocaleString()}</td>
                    <td>{c.usage.sent}</td>
                    <td className="nowrap">{c.usage.last_sent_at ? fmtDate(c.usage.last_sent_at) : '—'}</td>
                    <td><Status s={c.status} /></td>
                    <td className="right nowrap">
                      <button className="btn primary sm" onClick={() => setTopup(c)}><Icon name="plus" size={14} /> Credits</button>{' '}
                      {c.status === 'active'
                        ? c.role !== 'admin' && <button className="btn light sm" onClick={() => setStatus(c, 'suspended')}>Suspend</button>
                        : <button className="btn light sm" onClick={() => setStatus(c, 'active')}>Activate</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {topup && (
        <Modal title={`Credits for ${topup.company || topup.full_name || topup.email}`} onClose={() => setTopup(null)}>
          <p className="muted-sm">Current balance: <b>{topup.credits}</b>. Use a negative number to remove credits.</p>
          <form className="stack" onSubmit={addCredits}>
            <div className="chips">{[50, 100, 500, 1000].map((n) => <button type="button" key={n} className={`chip ${Number(amount) === n ? 'on' : ''}`} onClick={() => setAmount(String(n))}>+{n}</button>)}</div>
            <label className="input"><span>Credits</span><div className="input-box"><input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 500" required /></div></label>
            <label className="input"><span>Note</span><div className="input-box"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. EFT N$250 – ref INV-014" /></div></label>
            <button className="btn primary block" disabled={busy || !Number(amount)}>{Number(amount) < 0 ? 'Remove credits' : 'Add credits'}</button>
          </form>
        </Modal>
      )}
    </>
  );
}
