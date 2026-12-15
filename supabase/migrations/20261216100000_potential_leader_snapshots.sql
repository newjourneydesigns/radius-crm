-- The saved all-circles Potential Leaders report.
--
-- Scoring every circle reads a year of attendance and every summary. The
-- answer only changes as fast as CCB syncs and leaders submit, so it is built
-- once a night per look-back (netlify/functions/refresh-potential-leaders.ts)
-- and the page reads the saved copy. One row per look-back: 3m, 6m, 12m.
--
-- Written and read only by service-role API routes that check the caller is an
-- ACPD/admin first. RLS is on with no policies, so no browser key can reach it.

CREATE TABLE IF NOT EXISTS public.potential_leader_snapshots (
  window_key   TEXT PRIMARY KEY,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload      JSONB NOT NULL
);

ALTER TABLE public.potential_leader_snapshots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.potential_leader_snapshots FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.potential_leader_snapshots TO service_role;
