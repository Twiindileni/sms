import { apiBase } from '../api.js';
import { PageHead, CardTitle, Code } from '../components/ui.jsx';

export default function Docs({ me, go }) {
  const base = apiBase();
  const trial = me?.trial;
  const sample = trial ? 'sms_order_confirmation' : 'Your code is 4821';
  return (
    <>
      <PageHead title="Documentation" sub="Send SMS from any language with one HTTPS request.">
        <button className="btn primary" onClick={() => go('keys')}>Get an API key</button>
      </PageHead>

      {trial && <div className="banner warn">The gateway is in trial mode: <code>body</code> must be one of the preset template ids below, and messages only reach verified numbers.</div>}

      <section className="card docs">
        <CardTitle icon="key">Authentication</CardTitle>
        <p>Send your API key in the <code>Authorization</code> header on every request. Keys start with <code>pt_live_</code>. Never put a key in a website's front-end code or a mobile app — call the API from your server.</p>
        <Code>{`Authorization: Bearer pt_live_xxxxxxxxxxxxxxxxxxxx`}</Code>
        <p>Base URL: <code>{base}</code></p>
      </section>

      <section className="card docs">
        <CardTitle icon="send">Send a message</CardTitle>
        <p><span className="method post">POST</span> <code>/v1/messages</code></p>
        <table className="params">
          <tbody>
            <tr><td><code>to</code></td><td>required</td><td>Phone number. <code>0811234567</code> or <code>+264811234567</code>.</td></tr>
            <tr><td><code>body</code></td><td>required</td><td>{trial ? <>One of: <code>sms_order_confirmation</code>, <code>sms_appointment_reminders</code>, <code>sms_delivery_updates</code>, <code>sms_customer_support</code>, <code>sms_marketing_promotions</code>, <code>sms_2fa</code></> : 'Message text, up to 1600 characters. Every 160 characters (70 with emoji or special characters) is 1 credit.'}</td></tr>
            <tr><td><code>callback_url</code></td><td>optional</td><td>Webhook for this message only. Overrides your account webhook.</td></tr>
          </tbody>
        </table>
        <p className="muted-sm">cURL</p>
        <Code>{`curl -X POST ${base}/v1/messages \\
  -H "Authorization: Bearer $PT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"to": "+264811234567", "body": "${sample}"}'`}</Code>
        <p className="muted-sm">Node.js</p>
        <Code>{`const res = await fetch('${base}/v1/messages', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.PT_API_KEY}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ to: '+264811234567', body: '${sample}' }),
});
const message = await res.json();`}</Code>
        <p className="muted-sm">PHP</p>
        <Code>{`$ch = curl_init('${base}/v1/messages');
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . getenv('PT_API_KEY'), 'Content-Type: application/json'],
  CURLOPT_POSTFIELDS => json_encode(['to' => '+264811234567', 'body' => '${sample}']),
]);
$message = json_decode(curl_exec($ch), true);`}</Code>
        <p className="muted-sm">Response <code>201 Created</code></p>
        <Code>{`{
  "id": "3f6c2d0e-8a4b-4c1e-9d55-0c9e2b7a1f00",
  "to": "+264811234567",
  "body": "${sample}",
  "status": "queued",
  "segments": 1,
  "credits_charged": 1,
  "credits_remaining": 499,
  "created_at": "2026-11-26T10:00:00.000Z"
}`}</Code>
      </section>

      <section className="card docs">
        <CardTitle icon="list">Other endpoints</CardTitle>
        <table className="params">
          <tbody>
            <tr><td><span className="method">GET</span> <code>/v1/messages/:id</code></td><td colSpan={2}>One message with its latest status.</td></tr>
            <tr><td><span className="method">GET</span> <code>/v1/messages?limit=50</code></td><td colSpan={2}>Your most recent messages (max 200).</td></tr>
            <tr><td><span className="method">GET</span> <code>/v1/balance</code></td><td colSpan={2}>Your remaining credits.</td></tr>
          </tbody>
        </table>
        <p>Statuses move from <code>queued</code> → <code>sent</code> → <code>delivered</code>, or end in <code>failed</code> / <code>undelivered</code>. Credits for <code>failed</code> messages are refunded automatically.</p>
      </section>

      <section className="card docs">
        <CardTitle icon="alert">Errors</CardTitle>
        <Code>{`{ "error": { "code": "insufficient_credits", "message": "Not enough credits (needs 2)…" } }`}</Code>
        <table className="params">
          <tbody>
            <tr><td><code>400</code></td><td><code>invalid_request</code>, <code>invalid_number</code>, <code>trial_template_required</code></td><td>Fix the request.</td></tr>
            <tr><td><code>401</code></td><td><code>unauthorized</code></td><td>Missing, wrong or revoked key.</td></tr>
            <tr><td><code>402</code></td><td><code>insufficient_credits</code></td><td>Top up your balance.</td></tr>
            <tr><td><code>403</code></td><td><code>account_suspended</code></td><td>Contact us.</td></tr>
            <tr><td><code>429</code></td><td><code>rate_limited</code></td><td>Max 60 requests per minute per key.</td></tr>
            <tr><td><code>502</code></td><td><code>provider_error</code></td><td>The carrier rejected it; credits were refunded.</td></tr>
          </tbody>
        </table>
      </section>
    </>
  );
}
