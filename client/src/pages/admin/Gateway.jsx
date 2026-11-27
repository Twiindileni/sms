import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { PageHead, CardTitle, Stat } from '../../components/ui.jsx';

export default function Gateway() {
  const [tw, setTw] = useState(null);
  const [nums, setNums] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api('/admin/twilio').then(setTw).catch((e) => setErr(e.message));
    api('/admin/numbers').then(setNums).catch(() => {});
  }, []);
  return (
    <>
      <PageHead title="Gateway" sub="Your Twilio account that delivers every customer's messages." />
      {err && <div className="banner">{err}</div>}
      <section className="stats">
        <Stat icon="server" label="Twilio account" value={tw?.account?.type || '…'} badge={tw?.account?.type === 'Trial' ? 'Preset messages only' : null} tone={tw?.account?.type === 'Trial' ? 'bad' : ''} />
        <Stat icon="card" label="Twilio balance" value={tw?.balance ? `${Number(tw.balance.amount).toFixed(2)} ${tw.balance.currency}` : '…'} />
        <Stat icon="send" label="Sent via Twilio" value={tw ? tw.sentTotal : '…'} badge={tw ? `${tw.segmentsTotal} parts` : null} />
      </section>
      <section className="two-col">
        <div className="card">
          <CardTitle icon="phone">Sending number</CardTitle>
          <div className="big num">{tw?.fromNumber || '…'}</div>
          <p className="muted-sm">Set as <code>TWILIO_FROM_NUMBER</code> in <code>.env</code>. Upgrade Twilio to send custom text and reach unverified numbers.</p>
        </div>
        <div className="card">
          <CardTitle icon="check">Verified numbers</CardTitle>
          <p className="muted-sm">While on a trial, messages only reach these.</p>
          <ul className="num-list">
            {nums?.verified.map((n) => <li key={n.number}><div><b>{n.number}</b><span>{n.name}</span></div></li>)}
            {nums && !nums.verified.length && <p className="empty">None</p>}
          </ul>
        </div>
      </section>
    </>
  );
}
