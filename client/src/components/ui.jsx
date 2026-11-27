import { useState } from 'react';
import { fmtDate, copy } from '../api.js';
import Icon from './Icon.jsx';

export const STATUS_TONE = {
  delivered: 'ok', received: 'ok', read: 'ok', active: 'ok',
  queued: 'wait', accepted: 'wait', sending: 'wait', sent: 'wait', scheduled: 'wait',
  failed: 'bad', undelivered: 'bad', canceled: 'bad', suspended: 'bad', revoked: 'bad',
};

export const Status = ({ s }) => <span className={`status ${STATUS_TONE[s] || 'wait'}`}>{s}</span>;

export const PageHead = ({ title, sub, children }) => (
  <div className="page-head">
    <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
    {children && <div className="head-actions">{children}</div>}
  </div>
);

export const CardTitle = ({ icon, children }) => (
  <div className="card-title"><span className="ico"><Icon name={icon} size={16} /></span> {children}</div>
);

export function Stat({ icon, label, value, badge, tone = '' }) {
  return (
    <div className="card stat">
      <CardTitle icon={icon}>{label}</CardTitle>
      <div className="stat-val">{value}</div>
      {badge && <span className={`badge ${tone}`}>{badge}</span>}
    </div>
  );
}

export function ActivityChart({ days }) {
  const max = Math.max(4, ...days.map((d) => d.sent + d.failed));
  const peak = days.reduce((b, d, i) => (d.sent + d.failed > days[b].sent + days[b].failed ? i : b), 0);
  const [hover, setHover] = useState(null);
  const active = hover ?? peak;
  return (
    <div className="chart">
      <div className="y-axis">{[max, Math.round(max / 2), 0].map((t, i) => <span key={i}>{t}</span>)}</div>
      <div className="bars">
        {days.map((d, i) => {
          const total = d.sent + d.failed;
          return (
            <div key={d.date} className={`col ${i === active ? 'on' : ''}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              {i === active && total > 0 && (
                <div className="tip">
                  <span>{new Date(d.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                  <b>{d.sent} sent{d.failed ? ` · ${d.failed} failed` : ''}</b>
                </div>
              )}
              <div className="bar-v" style={{ height: `${Math.max(total ? 6 : 2, (total / max) * 100)}%` }} />
              <span className="x">{new Date(d.date).getDate()}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MessageTable({ rows, showCustomer = false }) {
  if (!rows.length) return <p className="empty">No messages yet.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {showCustomer && <th>Customer</th>}
            <th>To</th><th>Message</th><th>Via</th><th>Date</th><th>Credits</th><th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              {showCustomer && <td className="nowrap strong">{m.customer}</td>}
              <td className="nowrap strong">{m.to}</td>
              <td className="msg" title={m.body}>{m.body}{m.error_message ? <em> — {m.error_message}</em> : null}</td>
              <td><span className="tag">{m.source === 'api' ? 'API' : 'Portal'}</span></td>
              <td className="nowrap">{fmtDate(m.created_at)}</td>
              <td>{m.credits_charged}</td>
              <td><Status s={m.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function useFilter(rows, getText) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const shown = (rows || []).filter((m) => {
    if (filter !== 'all' && (STATUS_TONE[m.status] || 'wait') !== filter) return false;
    return !q || getText(m).toLowerCase().includes(q.toLowerCase());
  });
  const toolbar = (
    <div className="toolbar">
      <label className="search"><Icon name="search" size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" /></label>
      <div className="seg">
        {[['all', 'All'], ['ok', 'Delivered'], ['wait', 'Pending'], ['bad', 'Failed']].map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
    </div>
  );
  return { shown, toolbar };
}

export function CopyField({ value, mono = true, secret = false }) {
  const [done, setDone] = useState(false);
  const [reveal, setReveal] = useState(!secret);
  return (
    <div className="copy-field">
      <code className={mono ? '' : 'plain'}>{reveal ? value : '•'.repeat(Math.min(32, value.length))}</code>
      {secret && <button type="button" className="icon-btn sm" onClick={() => setReveal((r) => !r)} aria-label="Show"><Icon name={reveal ? 'eye-off' : 'eye'} size={15} /></button>}
      <button type="button" className="icon-btn sm" onClick={async () => { if (await copy(value)) { setDone(true); setTimeout(() => setDone(false), 1500); } }} aria-label="Copy">
        <Icon name={done ? 'check' : 'copy'} size={15} />
      </button>
    </div>
  );
}

export function Modal({ title, children, onClose }) {
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal card" role="dialog" aria-label={title}>
        <div className="card-head"><h3>{title}</h3>{onClose && <button className="icon-btn sm" onClick={onClose} aria-label="Close"><Icon name="x" size={15} /></button>}</div>
        {children}
      </div>
    </div>
  );
}

export function Code({ children }) {
  return (
    <div className="code">
      <button className="icon-btn sm" onClick={() => copy(children)} aria-label="Copy code"><Icon name="copy" size={14} /></button>
      <pre>{children}</pre>
    </div>
  );
}
