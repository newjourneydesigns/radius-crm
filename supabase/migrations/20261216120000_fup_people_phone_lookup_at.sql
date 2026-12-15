-- When enrich-phones last asked CCB for this person's individual profile.
--
-- Reconcile runs enrich-phones for everyone still missing a phone. People whose
-- number CCB hides are never filled, so every Reconcile click used to re-ask
-- CCB about each of them, one call every 300ms, against CCB's rate limit.
-- enrich-phones now skips anyone looked up in the last 7 days.
--
-- No backfill: NULL means "never looked up", so the next Reconcile checks
-- everyone once and stamps them. No RLS change: the table's existing policies
-- cover the new column, and only the service-role route writes it.

ALTER TABLE follow_up_campaign_people
  ADD COLUMN IF NOT EXISTS phone_lookup_at TIMESTAMPTZ;

COMMENT ON COLUMN follow_up_campaign_people.phone_lookup_at IS
  'When enrich-phones last fetched this person''s CCB profile. Rechecked after 7 days. NULL = never.';
