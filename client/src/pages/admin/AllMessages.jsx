import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { PageHead, MessageTable, useFilter } from '../../components/ui.jsx';

export default function AllMessages() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/admin/messages').then((r) => setRows(r.messages)).catch((e) => setErr(e.message)); }, []);
  const { shown, toolbar } = useFilter(rows, (m) => `${m.customer} ${m.to} ${m.body}`);
  return (
    <>
      <PageHead title="All messages" sub="Every message sent by every customer (latest 500)." />
      <section className="card">
        {toolbar}
        {err && <p className="form-error">{err}</p>}
        {!rows && !err ? <p className="empty">Loading…</p> : <MessageTable rows={shown} showCustomer />}
      </section>
    </>
  );
}
