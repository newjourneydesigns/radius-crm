import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import type { PotentialLeadersReport, PotentialLeadersWindow } from '../lib/potentialLeaders';

export interface PotentialLeadersResponse {
  window: PotentialLeadersWindow;
  leader: { id: number; name: string | null };
  rosterCount: number;
  /** 'attendance' means CCB could not be reached and the list is who attended. */
  rosterSource: 'cache' | 'ccb' | 'attendance';
  hasCcbGroup: boolean;
  report: PotentialLeadersReport;
}

export function usePotentialLeaders(leaderId: number, window: PotentialLeadersWindow) {
  const [data, setData] = useState<PotentialLeadersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!leaderId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/potential-leaders/?leaderId=${leaderId}&window=${window}`, {
        cache: 'no-store',
        signal,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'The report could not be loaded');
      setData(body as PotentialLeadersResponse);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'The report could not be loaded');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [leaderId, window]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return { data, loading, error, reload: () => load() };
}
