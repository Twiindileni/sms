import Icon from '../components/Icon.jsx';
import { PageHead, CardTitle, Stat, ActivityChart, MessageTable } from '../components/ui.jsx';

export default function Overview({ me, go }) {
  const today = new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  const first = (me?.profile?.full_name || '').split(' ')[0];
  const head = (
    <PageHead title={`Welcome back${first ? `, ${first}` : ''}`} sub="Here's what's happening with your messages.">
      <span className="date-chip"><Icon name="clock" size={15} /> {today}</span>
      <button className="btn dark" onClick={() => go('send')}><Icon name="send" size={15} /> Send SMS</button>
    </PageHead>
  );
  if (!me) return <>{head}<div className="grid-skel">{[0, 1, 2].map((i) => <div key={i} className="card skel" />)}</div></>;

  const s = me.stats;
  const rate = s.total ? Math.round((s.delivered / s.total) * 100) : 0;
  const p = me.profile;

  return (
    <>
      {head}
      <section className="ov-grid">
        <div className="card balance">
          <CardTitle icon="card">Credit balance</CardTitle>
          <div className="big">{p.credits.toLocaleString()}<span> credits</span></div>
          <p className="meta">1 credit = 1 SMS part (160 characters)</p>
          <div className="btn-row">
            <button className="btn primary" onClick={() => go('send')}><Icon name="send" size={15} /> Send SMS</button>
            <button className="btn light" onClick={() => go('profile')}><Icon name="plus" size={15} /> Top up</button>
          </div>
          <div className="kv">
            <div><span>Credits used</span><b>{s.credits_used.toLocaleString()}</b></div>
            <div><span>Active API keys</span><b>{me.activeKeys}</b></div>
            <div><span>Webhook</span><b>{p.webhook_url ? 'Configured' : 'Not set'}</b></div>
          </div>
        </div>

        <div className="ov-right">
          <div className="stats">
            <Stat icon="send" label="Messages sent" value={s.total} />
            <Stat icon="check" label="Delivered" value={s.delivered} badge={`${rate}% rate`} tone="ok" />
            <Stat icon="alert" label="Failed" value={s.failed} badge={s.pending ? `${s.pending} pending` : null} tone={s.failed ? 'bad' : ''} />
          </div>
          <div className="card">
            <div className="card-head"><CardTitle icon="signal">Activity</CardTitle><span className="muted-sm">Last 14 days</span></div>
            <ActivityChart days={me.activity} />
          </div>
        </div>
      </section>

      {me.activeKeys === 0 && (
        <section className="card callout">
          <div>
            <b>Start sending from your app</b>
            <p className="muted-sm">Create an API key, then call <code>POST /v1/messages</code>. It takes two minutes.</p>
          </div>
          <div className="head-actions">
            <button className="btn light" onClick={() => go('docs')}><Icon name="book" size={15} /> Read the docs</button>
            <button className="btn primary" onClick={() => go('keys')}><Icon name="key" size={15} /> Create API key</button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <CardTitle icon="inbox">Recent messages</CardTitle>
          <button className="btn light sm" onClick={() => go('messages')}>View all</button>
        </div>
        <MessageTable rows={me.recent} />
      </section>
    </>
  );
}
