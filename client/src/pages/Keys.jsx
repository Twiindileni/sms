import { useEffect, useState } from 'react';
import { api, fmtDay, fmtDate } from '../api.js';
import Icon from '../components/Icon.jsx';
import { PageHead, CardTitle, CopyField, Modal, Status } from '../components/ui.jsx';

export default function Keys({ notify, reload }) {
  const [keys, setKeys] = useState(null);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const load = () => api('/keys').then((r) => setKeys(r.keys)).catch((e) => notify(e.message, 'bad'));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function create(e) {
    e.preventDefault();
    setCreating(true);
    try {
      const r = await api('/keys', { method: 'POST', body: { name } });
      setSecret(r.secret); setName(''); load(); reload();
    } catch (err) { notify(err.message, 'bad'); }
    finally { setCreating(false); }
  }

  async function revoke(k) {
    try { await api(`/keys/${k.id}`, { method: 'DELETE' }); notify('Key revoked'); setConfirm(null); load(); reload(); }
    catch (err) { notify(err.message, 'bad'); }
  }

  return (
    <>
      <PageHead title="API keys" sub="Use a key to send SMS from your own apps and websites. Keep keys secret — treat them like passwords." />
      <section className="card">
        <form className="inline-form" onSubmit={create}>
          <div className="input-box grow"><Icon name="key" /><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name, e.g. Website production" maxLength={60} /></div>
          <button className="btn primary" disabled={creating}><Icon name="plus" size={15} /> Create key</button>
        </form>
      </section>

      <section className="card">
        <div className="card-head"><CardTitle icon="key">Your keys</CardTitle></div>
        {!keys ? <p className="empty">Loading…</p> : !keys.length ? <p className="empty">No keys yet. Create one above.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Key</th><th>Created</th><th>Last used</th><th>Status</th><th /></tr></thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id}>
                    <td className="strong">{k.name}</td>
                    <td><code>{k.prefix}…</code></td>
                    <td className="nowrap">{fmtDay(k.created_at)}</td>
                    <td className="nowrap">{k.last_used_at ? fmtDate(k.last_used_at) : 'Never'}</td>
                    <td><Status s={k.revoked_at ? 'revoked' : 'active'} /></td>
                    <td className="right">{!k.revoked_at && <button className="btn light sm danger" onClick={() => setConfirm(k)}><Icon name="trash" size={14} /> Revoke</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {secret && (
        <Modal title="Your new API key" onClose={() => setSecret(null)}>
          <p className="muted-sm">Copy it now and store it somewhere safe (for example your server's environment variables). <b>You won't be able to see it again.</b></p>
          <CopyField value={secret} />
          <button className="btn primary block" onClick={() => setSecret(null)}>I've copied it</button>
        </Modal>
      )}
      {confirm && (
        <Modal title="Revoke this key?" onClose={() => setConfirm(null)}>
          <p className="muted-sm">Apps using <b>{confirm.name}</b> ({confirm.prefix}…) will stop working immediately. This can't be undone.</p>
          <div className="btn-row">
            <button className="btn light" onClick={() => setConfirm(null)}>Cancel</button>
            <button className="btn danger-solid" onClick={() => revoke(confirm)}>Revoke key</button>
          </div>
        </Modal>
      )}
    </>
  );
}
