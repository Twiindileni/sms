import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { PageHead, MessageTable, useFilter } from '../components/ui.jsx';

export default function Messages() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/messages?limit=500').then((r) => setRows(r.messages)).catch((e) => setErr(e.message)); }, []);
  const { shown, toolbar } = useFilter(rows, (m) => `${m.to} ${m.body}`);
  return (
    <>
      <PageHead title="Messages" sub="Everything you've sent through the portal and the API." />
      <section className="card">
        {toolbar}
        {err && <p className="form-error">{err}</p>}
        {!rows && !err ? <p className="empty">Loading…</p> : <MessageTable rows={shown} />}
      </section>
    </>
  );
}
