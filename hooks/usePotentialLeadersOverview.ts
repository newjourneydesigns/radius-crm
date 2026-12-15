import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import type { PotentialLeadersOverview, PotentialLeadersWindow } from '../lib/potentialLeaders';

export interface OverviewQuery {
  window: PotentialLeadersWindow;
  campus: string;
  acpd: string;
  circleType: string;
}

/** The all-circles Potential Leaders report for one set of server-side filters. */
export function usePotentialLeadersOverview(query: OverviewQuery) {
  const { window, campus, acpd, circleType } = query;
  const [data, setData] = useState<PotentialLeadersOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ window });
      if (campus) params.set('campus', campus);
      if (acpd) params.set('acpd', acpd);
      if (circleType) params.set('circleType', circleType);
      const res = await apiFetch(`/api/potential-leaders/overview/?${params}`, { cache: 'no-store', signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'The report could not be loaded');
      setData(body as PotentialLeadersOverview);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'The report could not be loaded');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [window, campus, acpd, circleType]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return { data, loading, error, reload: () => load() };
}
