import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client.js';

export function useSubscriptions(filters) {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({ byCurrency: [], byCategory: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([api.list(filters), api.summary()]);
      setItems(list);
      setSummary(sum);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { refresh(); }, [refresh]);

  // Each mutation calls the API then refreshes so the list and totals stay consistent.
  const mutate = useCallback(async (fn) => { await fn(); await refresh(); }, [refresh]);

  return {
    items, summary, loading, error,
    create: (data) => mutate(() => api.create(data)),
    update: (id, data) => mutate(() => api.update(id, data)),
    remove: (id) => mutate(() => api.remove(id)),
    renew: (id) => mutate(() => api.renew(id)),
  };
}
