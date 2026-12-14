import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSubscriptions } from './hooks/useSubscriptions.js';
import Summary from './components/Summary.jsx';
import SubscriptionForm from './components/SubscriptionForm.jsx';
import SubscriptionList from './components/SubscriptionList.jsx';
import Filters from './components/Filters.jsx';
import AuthPage from './components/AuthPage.jsx';
import { useAuth } from './auth/AuthContext.jsx';

export default function App() {
  const auth = useAuth();
  const [path, setPath] = useState(window.location.pathname);
  const navigate = useCallback((nextPath, replace = false) => {
    if (window.location.pathname !== nextPath) {
      if (replace) window.history.replaceState(null, '', nextPath);
      else window.history.pushState(null, '', nextPath);
    }
    setPath(nextPath);
  }, []);

  useEffect(() => {
    const handlePopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (auth.checking) return;
    if (auth.user && path !== '/') navigate('/', true);
    else if (!auth.user && !['/login', '/register'].includes(path)) navigate('/login', true);
  }, [auth.checking, auth.user, navigate, path]);

  if (auth.checking) {
    return <div className="auth-shell"><p role="status">Checking your session…</p></div>;
  }
  if (!auth.user) {
    return (
      <AuthPage
        mode={path === '/register' ? 'register' : 'login'}
        error={auth.error}
        onLogin={auth.login}
        onRegister={auth.register}
        onNavigate={navigate}
      />
    );
  }
  if (path !== '/') {
    return <div className="auth-shell"><p role="status">Opening your dashboard…</p></div>;
  }

  return <Dashboard user={auth.user} notice={auth.notice} onLogout={auth.logout} />;
}

function Dashboard({ user, notice, onLogout }) {
  const [filters, setFilters] = useState({ q: '', category: '', active: '', sort: 'nextRenewal' });
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState('');
  const [logoutError, setLogoutError] = useState('');

  // Memoised so the hook's refresh callback only changes when a filter actually changes.
  const stableFilters = useMemo(() => filters, [filters.q, filters.category, filters.active, filters.sort]); // eslint-disable-line
  const { items, summary, loading, error, create, update, remove, renew } = useSubscriptions(stableFilters);

  const run = async (fn) => {
    setActionError('');
    try { await fn(); } catch (err) { setActionError(err.message); }
  };

  const handleSubmit = async (data) => {
    if (editing) { await update(editing._id, data); setEditing(null); }
    else await create(data);
  };

  const handleLogout = async () => {
    setLogoutError('');
    try {
      await onLogout();
    } catch (err) {
      setLogoutError(err.message);
    }
  };

  return (
    <div className="app">
      <header className="dashboard-header">
        <h1>Renewly</h1>
        <p>See what your subscriptions really cost, and what renews next.</p>
        <div className="account-controls">
          <span>{user.name} · {user.email}</span>
          <button type="button" className="ghost small" onClick={handleLogout}>Log out</button>
        </div>
      </header>

      {(error || actionError) && <p className="banner" role="alert">{error || actionError}</p>}
      {(notice || logoutError) && <p className={logoutError ? 'banner' : 'success-banner'} role={logoutError ? 'alert' : 'status'}>{logoutError || notice}</p>}
      <Summary summary={summary} />

      <main>
        <section className="panel">
          <Filters filters={filters} onChange={setFilters} />
          {loading ? <p className="empty">Loading…</p> : (
            <SubscriptionList
              items={items}
              onEdit={(s) => { setEditing(s); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              onRenew={(s) => run(() => renew(s._id))}
              onToggle={(s) => run(() => update(s._id, { active: !s.active }))}
              onDelete={(s) => window.confirm(`Delete ${s.name}?`) && run(() => remove(s._id))}
            />
          )}
        </section>
        <aside className="panel">
          <SubscriptionForm editing={editing} onSubmit={handleSubmit} onCancel={() => setEditing(null)} />
        </aside>
      </main>
    </div>
  );
}
