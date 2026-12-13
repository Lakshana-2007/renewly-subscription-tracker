import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';

export function useSubscriptions(filters) {
  const { q, category, active, sort } = filters;
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({ byCurrency: [], byCategory: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);
  const requestId = useRef(0);
  const mounted = useRef(false);
  const hasLoadedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!mounted.current) return;
    const currentRequestId = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const [list, sum] = await Promise.all([api.list({ q, category, active, sort }), api.summary()]);
      if (currentRequestId !== requestId.current || !mounted.current) return;
      setItems(list);
      setSummary(sum);
      hasLoadedRef.current = true;
      setHasLoaded(true);
    } catch (err) {
      if (currentRequestId !== requestId.current || !mounted.current) return;
      const message = err?.message || 'Unable to refresh subscriptions.';
      setError(hasLoadedRef.current
        ? `Refresh failed. Showing the last successfully loaded data. ${message}`
        : message);
    } finally {
      if (currentRequestId === requestId.current && mounted.current) setLoading(false);
    }
  }, [q, category, active, sort]);
  const refreshRef = useRef(refresh);
  useLayoutEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    refresh();
    return () => {
      mounted.current = false;
      requestId.current += 1;
    };
  }, [refresh]);

  // Each mutation calls the API then refreshes so the list and totals stay consistent.
  const mutate = useCallback(async (fn) => { await fn(); await refreshRef.current(); }, []);

  return {
    items, summary, loading, error, hasLoaded,
    create: (data) => mutate(() => api.create(data)),
    update: (id, data) => mutate(() => api.update(id, data)),
    remove: (id) => mutate(() => api.remove(id)),
    renew: (id) => mutate(() => api.renew(id)),
  };
}
