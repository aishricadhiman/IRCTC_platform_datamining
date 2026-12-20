import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

// Filters live in the URL so a filtered view is shareable and survives a refresh.
// `defaults` describes every filter the page understands; a value equal to its
// default is dropped from the query string to keep URLs short.
export function useQueryFilters(defaults) {
  const [params, setParams] = useSearchParams();

  const filters = useMemo(() => {
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      const raw = params.get(key);
      out[key] = raw === null || raw === '' ? fallback : typeof fallback === 'number' ? Number(raw) : raw;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, JSON.stringify(defaults)]);

  const setFilters = useCallback(
    (patch, { replace = false } = {}) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const changes = typeof patch === 'function' ? patch(filters) : patch;
          for (const [key, value] of Object.entries(changes)) {
            const fallback = defaults[key];
            if (value === undefined || value === null || value === '' || value === fallback) next.delete(key);
            else next.set(key, String(value));
          }
          // Any filter change other than the page itself returns to page 1.
          if ('page' in defaults && !('page' in changes) && Object.keys(changes).length) next.delete('page');
          return next;
        },
        { replace },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setParams, filters, JSON.stringify(defaults)],
  );

  const reset = useCallback(() => setParams(new URLSearchParams(), { replace: true }), [setParams]);

  const activeCount = useMemo(
    () => Object.entries(defaults).filter(([key]) => key !== 'page' && params.get(key)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params, JSON.stringify(defaults)],
  );

  return { filters, setFilters, reset, activeCount };
}
