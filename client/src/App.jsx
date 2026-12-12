import { useMemo, useState } from 'react';
import { useSubscriptions } from './hooks/useSubscriptions.js';
import Summary from './components/Summary.jsx';
import SubscriptionForm from './components/SubscriptionForm.jsx';
import SubscriptionList from './components/SubscriptionList.jsx';
import Filters from './components/Filters.jsx';

export default function App() {
  const [filters, setFilters] = useState({ q: '', category: '', active: '', sort: 'nextRenewal' });
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState('');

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

  return (
    <div className="app">
      <header>
        <h1>Renewly</h1>
        <p>See what your subscriptions really cost, and what renews next.</p>
      </header>

      {(error || actionError) && <p className="banner" role="alert">{error || actionError}</p>}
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
