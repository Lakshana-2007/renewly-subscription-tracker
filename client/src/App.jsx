import { useCallback, useEffect, useState } from 'react';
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
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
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
  if (path !== '/') return <div className="auth-shell"><p role="status">Opening your dashboard…</p></div>;

  return <Dashboard user={auth.user} onLogout={auth.logout} />;
}

function Dashboard({ user, onLogout }) {
  const [filters, setFilters] = useState({ q: '', category: '', active: '', sort: 'nextRenewal' });
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState('');
  const [logoutError, setLogoutError] = useState('');

  const { items, summary, loading, error, hasLoaded, create, update, remove, renew } = useSubscriptions(filters);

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
          <button className="ghost small" onClick={handleLogout}>Log out</button>
        </div>
      </header>

      {(error || actionError || logoutError) && <p className="banner" role="alert">{error || actionError || logoutError}</p>}
      {hasLoaded
        ? <Summary summary={summary} />
        : loading && <p className="summary empty" role="status">Loading spending summary…</p>}

      <main>
        <section className="panel">
          <Filters filters={filters} onChange={setFilters} />
          {loading ? <p className="empty" role="status">Loading subscriptions…</p> : (
            <SubscriptionList
              items={items}
              hasLoaded={hasLoaded}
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
