import { useState } from 'react';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { PageHead, CardTitle, CopyField, Code } from '../components/ui.jsx';

export default function Webhooks({ me, reload, notify }) {
  const p = me?.profile;
  const [url, setUrl] = useState(p?.webhook_url || '');
  const [busy, setBusy] = useState('');
  if (!p) return <PageHead title="Webhooks" />;

  async function run(kind, fn) {
    setBusy(kind);
    try { await fn(); } catch (e) { notify(e.message, 'bad'); } finally { setBusy(''); }
  }
  const save = (e) => { e.preventDefault(); run('save', async () => { await api('/me', { method: 'PATCH', body: { webhook_url: url } }); notify('Webhook saved'); reload(); }); };
  const test = () => run('test', async () => {
    const r = await api('/me/webhook-test', { method: 'POST' });
    notify(r.ok ? `Test delivered (HTTP ${r.status})` : `Your endpoint answered ${r.status || r.error || 'nothing'}`, r.ok ? 'ok' : 'bad');
  });
  const rotate = () => run('rotate', async () => { await api('/me/webhook-secret', { method: 'POST' }); notify('New signing secret created'); reload(); });

  return (
    <>
      <PageHead title="Webhooks" sub="We POST to your URL whenever a message's status changes (sent, delivered, failed)." />
      <section className="two-col">
        <div className="card">
          <CardTitle icon="link">Endpoint</CardTitle>
          <form className="stack" onSubmit={save}>
            <label className="input">
              <span>Webhook URL</span>
              <div className="input-box"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yourapp.com/webhooks/sms" /></div>
              <small>Must be a public https address. You can also pass <code>callback_url</code> per message.</small>
            </label>
            <div className="btn-row">
              <button className="btn primary" disabled={busy === 'save'}>Save</button>
              <button type="button" className="btn light" onClick={test} disabled={!p.webhook_url || busy === 'test'}><Icon name="bolt" size={15} /> Send test event</button>
            </div>
          </form>
        </div>
        <div className="card">
          <CardTitle icon="shield">Signing secret</CardTitle>
          <p className="muted-sm">Each request has an <code>X-PT-Signature</code> header. Check it with this secret so you know the request came from us.</p>
          <CopyField value={p.webhook_secret} secret />
          <button className="btn light" onClick={rotate} disabled={busy === 'rotate'}><Icon name="refresh" size={15} /> Generate new secret</button>
        </div>
      </section>

      <section className="card">
        <CardTitle icon="book">What you'll receive</CardTitle>
        <Code>{`POST https://yourapp.com/webhooks/sms
Content-Type: application/json
X-PT-Timestamp: 1764151200
X-PT-Signature: sha256=5c1f…

{
  "event": "message.status_updated",
  "created_at": "2026-11-26T10:00:05.000Z",
  "data": {
    "id": "3f6c2d0e-…",
    "to": "+264811234567",
    "status": "delivered",
    "segments": 1,
    "credits_charged": 1,
    "error_code": null,
    "error_message": null
  }
}`}</Code>
        <p className="muted-sm">Verify (Node.js):</p>
        <Code>{`const crypto = require('crypto');

function isFromPurpose(req, secret) {
  const ts = req.headers['x-pt-timestamp'];
  const expected = 'sha256=' + crypto.createHmac('sha256', secret)
    .update(ts + '.' + req.rawBody).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers['x-pt-signature']));
}`}</Code>
        <p className="muted-sm">Reply with any 2xx status. Failed deliveries are retried after 5 seconds and again after 30 seconds.</p>
      </section>
    </>
  );
}
