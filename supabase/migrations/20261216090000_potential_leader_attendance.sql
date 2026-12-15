-- Per-person attendance for the all-circles Potential Leaders report.
--
-- The report needs, for every circle at once, who attended and on which dates.
-- Read row by row that is ccb_attendance_facts for a whole year of every
-- circle: tens of thousands of rows fetched a thousand at a time on each page
-- load. This does the grouping in the database and returns one row per person
-- per circle, with the dates they attended.
--
-- Attribution matches the per-circle route: an event belongs to a circle
-- through the accumulating ccb_event_group_map, unioned with the leader's own
-- ccb_event_ids for an event the map has not learned yet.
--
-- Read-only (STABLE). It runs with the caller's rights and only the service
-- role may execute it; the API route that calls it checks the caller is an
-- ACPD or admin first.
CREATE OR REPLACE FUNCTION public.potential_leader_attendance(
  p_leader_ids BIGINT[],
  p_since      DATE
)
RETURNS TABLE (
  leader_id         BIGINT,
  ccb_individual_id TEXT,
  attendee_name     TEXT,
  dates             DATE[]
)
LANGUAGE sql
STABLE
SET search_path = public
AS $fn$
  WITH leader_events AS (
    SELECT l.id AS leader_id, m.ccb_event_id
    FROM circle_leaders l
    JOIN ccb_event_group_map m ON m.ccb_group_id = l.ccb_group_id
    WHERE l.id = ANY (p_leader_ids)
    UNION
    SELECT l.id, e.event_id
    FROM circle_leaders l
    CROSS JOIN LATERAL unnest(l.ccb_event_ids) AS e(event_id)
    WHERE l.id = ANY (p_leader_ids)
  )
  SELECT
    le.leader_id,
    f.ccb_individual_id,
    max(f.attendee_name) AS attendee_name,
    array_agg(DISTINCT f.occurrence_date ORDER BY f.occurrence_date) AS dates
  FROM leader_events le
  JOIN ccb_attendance_facts f ON f.ccb_event_id = le.ccb_event_id
  WHERE f.occurrence_date >= p_since
    -- CCB reports no status today; honour an absence if it ever starts to.
    AND lower(coalesce(f.ccb_status, '')) NOT IN ('absent', 'no')
  GROUP BY le.leader_id, f.ccb_individual_id
  ORDER BY le.leader_id, f.ccb_individual_id;
$fn$;

REVOKE ALL ON FUNCTION public.potential_leader_attendance(BIGINT[], DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.potential_leader_attendance(BIGINT[], DATE) TO service_role;
