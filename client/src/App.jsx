import { useEffect, useState } from 'react';
import { init, supabase, appConfig } from './api.js';
import Auth from './components/Auth.jsx';
import Portal from './components/Portal.jsx';

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);

  useEffect(() => {
    let sub;
    init()
      .then(async () => {
        const { data } = await supabase.auth.getSession();
        setSession(data.session);
        sub = supabase.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription;
        setReady(true);
      })
      .catch((e) => setError(e.message));
    return () => sub?.unsubscribe();
  }, []);

  // Sign out instantly: show the login screen now, tell Supabase in the background
  const signOut = async () => {
    setSession(null); // login screen appears immediately
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    try { localStorage.removeItem(supabase.auth.storageKey); } catch { /* ignore */ }
    supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    if (token) {
      // end the session on Supabase's side too, without making the user wait
      fetch(`${appConfig.supabaseUrl}/auth/v1/logout?scope=global`, {
        method: 'POST',
        keepalive: true,
        headers: { apikey: appConfig.supabasePublishableKey, Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  if (error) return <div className="center-msg"><b>Can't start</b><p>{error}</p></div>;
  if (!ready) return <div className="center-msg"><p>Loading…</p></div>;
  return session ? <Portal key={session.user.id} session={session} onSignOut={signOut} /> : <Auth />;
}
