import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Icon from './Icon.jsx';
import Overview from '../pages/Overview.jsx';
import Send from '../pages/Send.jsx';
import Messages from '../pages/Messages.jsx';
import Keys from '../pages/Keys.jsx';
import Webhooks from '../pages/Webhooks.jsx';
import Docs from '../pages/Docs.jsx';
import Profile from '../pages/Profile.jsx';
import Customers from '../pages/admin/Customers.jsx';
import AllMessages from '../pages/admin/AllMessages.jsx';
import Gateway from '../pages/admin/Gateway.jsx';

const MENU = [
  { section: 'Main menu', items: [
    { id: 'overview', label: 'Overview', icon: 'grid', page: Overview },
    { id: 'send', label: 'Send SMS', icon: 'send', page: Send },
    { id: 'messages', label: 'Messages', icon: 'list', page: Messages },
  ] },
  { section: 'Developers', items: [
    { id: 'keys', label: 'API keys', icon: 'key', page: Keys },
    { id: 'webhooks', label: 'Webhooks', icon: 'link', page: Webhooks },
    { id: 'docs', label: 'Documentation', icon: 'book', page: Docs },
  ] },
  { section: 'Admin', admin: true, items: [
    { id: 'customers', label: 'Customers', icon: 'users', page: Customers },
    { id: 'all-messages', label: 'All messages', icon: 'inbox', page: AllMessages },
    { id: 'gateway', label: 'Gateway', icon: 'server', page: Gateway },
  ] },
  { section: 'Account', items: [
    { id: 'profile', label: 'Profile & credits', icon: 'user', page: Profile },
  ] },
];

export default function Portal({ session, onSignOut }) {
  const [page, setPage] = useState(() => location.hash.slice(1) || 'overview');
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setMe(await api('/me')); setError(''); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const onHash = () => setPage(location.hash.slice(1) || 'overview');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const isAdmin = me?.profile?.role === 'admin';
  const menu = MENU.filter((m) => !m.admin || isAdmin);
  const items = menu.flatMap((m) => m.items);
  const current = items.find((i) => i.id === page) || items[0];
  const Page = current.page;

  const go = (id) => { location.hash = id; setNavOpen(false); };
  const notify = (msg, tone = 'ok') => { setToast({ msg, tone }); setTimeout(() => setToast(null), 3500); };
  const name = me?.profile?.full_name || session.user.email;

  return (
    <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
      <aside className="sidebar">
        <div className="side-brand"><img src="/logo.jpg" alt="" /> Purpose</div>
        <div className="menus">
          {menu.map((m) => (
            <div key={m.section} className="menu">
              <p className="menu-label">{m.section}</p>
              {m.items.map((n) => (
                <button key={n.id} className={current.id === n.id ? 'active' : ''} onClick={() => go(n.id)}>
                  <Icon name={n.icon} /> {n.label}
                </button>
              ))}
              {m.section === 'Account' && <button onClick={onSignOut}><Icon name="logout" /> Sign out</button>}
            </div>
          ))}
        </div>
        {me && (
          <div className="quota-box">
            <p>Credit balance</p>
            <strong>{me.profile.credits.toLocaleString()}<small> credits</small></strong>
            <button className="btn light block sm" onClick={() => go('profile')}>Top up</button>
          </div>
        )}
      </aside>

      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <button className="icon-btn only-mobile" onClick={() => setNavOpen(true)} aria-label="Menu"><Icon name="menu" /></button>
          <span className="crumb">Purpose Technology / <b>{current.label}</b></span>
          <div className="top-right">
            {me?.trial && <span className="pill warn">Gateway in trial mode</span>}
            {isAdmin && <span className="pill">Admin</span>}
            <button className={`icon-btn ${loading ? 'spin' : ''}`} onClick={load} aria-label="Refresh"><Icon name="refresh" /></button>
            <span className="avatar" title={session.user.email}>{(name || '?').trim().charAt(0).toUpperCase()}</span>
          </div>
        </header>

        {error && <div className="banner"><Icon name="alert" /> {error}</div>}
        {me?.profile?.status === 'suspended' && <div className="banner"><Icon name="alert" /> Your account is suspended. Contact Purpose Technology.</div>}

        <div className="page" key={current.id}>
          <Page me={me} reload={load} go={go} notify={notify} session={session} />
        </div>
      </main>

      {toast && <div className={`toast ${toast.tone}`}><Icon name={toast.tone === 'ok' ? 'check' : 'alert'} /> {toast.msg}</div>}
    </div>
  );
}
