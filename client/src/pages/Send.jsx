import { useMemo, useState } from 'react';
import { api, segmentInfo } from '../api.js';
import Icon from '../components/Icon.jsx';
import { PageHead } from '../components/ui.jsx';

const TEMPLATES = [
  { name: 'Order confirmed', body: 'Thank you! Order #{order} is confirmed. We will message you when it ships.' },
  { name: 'Appointment reminder', body: 'Hi {name}, this is a reminder of your appointment on {date} at {time}. Reply if you need to reschedule.' },
  { name: 'Payment received', body: 'Hi {name}, we have received your payment of N${amount}. Thank you!' },
  { name: 'Verification code', body: 'Your verification code is {code}. It expires in 10 minutes.' },
];
const TRIAL_NAMES = {
  sms_order_confirmation: 'Order confirmation', sms_appointment_reminders: 'Appointment reminder',
  sms_delivery_updates: 'Delivery update', sms_customer_support: 'Customer support',
  sms_marketing_promotions: 'Promotion', sms_2fa: 'Verification code',
};

export default function Send({ me, reload, notify }) {
  const trial = me?.trial;
  const [to, setTo] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const msg = trial && !TRIAL_NAMES[body] ? 'sms_order_confirmation' : body;
  const info = segmentInfo(msg);
  const recipients = useMemo(() => to.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean), [to]);
  const cost = (trial ? 1 : info.segments) * recipients.length;
  const credits = me?.profile?.credits ?? 0;

  async function send(e) {
    e.preventDefault();
    setBusy(true); setResults(null);
    try {
      const r = await api('/send', { method: 'POST', body: { to: recipients, body: msg } });
      setResults(r);
      if (r.sent) notify(`${r.sent} message${r.sent > 1 ? 's' : ''} sent`);
      else notify(r.results[0]?.error || 'Not sent', 'bad');
      reload();
    } catch (err) {
      notify(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead title="Send SMS" sub="Send a message to one or many people straight from the portal." />
      <section className="compose">
        <form className="card form" onSubmit={send}>
          <label className="input">
            <span>Recipients</span>
            <textarea rows={2} value={to} onChange={(e) => setTo(e.target.value)} placeholder="081 234 5678, +264 81 …  (comma or new line between numbers)" />
            <small>{recipients.length} recipient{recipients.length === 1 ? '' : 's'} · numbers starting with 0 are sent as +264</small>
          </label>

          {trial ? (
            <div className="input">
              <span>Message template</span>
              <div className="chips">
                {Object.entries(TRIAL_NAMES).map(([id, name]) => (
                  <button type="button" key={id} className={`chip ${msg === id ? 'on' : ''}`} onClick={() => setBody(id)}>{name}</button>
                ))}
              </div>
              <small>The gateway is in trial mode: only these preset messages can be sent, to verified numbers.</small>
            </div>
          ) : (
            <>
              <div className="chips">{TEMPLATES.map((t) => <button type="button" key={t.name} className="chip" onClick={() => setBody(t.body)}>{t.name}</button>)}</div>
              <label className="input">
                <span>Message</span>
                <textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Type your message…" maxLength={1600} />
                <div className="counter"><span>{info.len} characters · {info.encoding}</span><span className={info.segments > 1 ? 'warn' : ''}>{info.segments} credit{info.segments === 1 ? '' : 's'} per recipient</span></div>
              </label>
            </>
          )}

          <div className="form-foot">
            <span className="muted-sm">Cost <b>{cost} credit{cost === 1 ? '' : 's'}</b> · balance {credits}</span>
            <button className="btn primary" disabled={busy || !msg.trim() || !recipients.length || cost > credits}>
              <Icon name="send" size={15} /> {busy ? 'Sending…' : cost > credits ? 'Not enough credits' : `Send${recipients.length > 1 ? ` to ${recipients.length}` : ''}`}
            </button>
          </div>

          {results && (
            <ul className="results">
              {results.results.map((r, i) => (
                <li key={i} className={r.ok ? 'ok' : 'bad'}><Icon name={r.ok ? 'check' : 'alert'} size={15} /> <b>{r.to}</b><span>{r.ok ? 'Queued for delivery' : r.error}</span></li>
              ))}
            </ul>
          )}
        </form>

        <div className="card preview">
          <p className="menu-label">Preview</p>
          <div className="phone">
            <div className="phone-head"><span className="avatar lg">{(me?.profile?.company || 'P').charAt(0)}</span><b>{me?.profile?.company || 'Your business'}</b></div>
            <div className="phone-body">
              {trial ? <div className="sms">Twilio preset: {TRIAL_NAMES[msg]}</div>
                : body ? <div className="sms">{body}</div> : <div className="sms ghost">Your message appears here</div>}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
