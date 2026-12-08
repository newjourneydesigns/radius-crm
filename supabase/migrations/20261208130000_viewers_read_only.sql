-- Viewers are read-only on shared CRM data.
--
-- Radius has two kinds of signed-in staff: admins (users.role 'ACPD' or
-- 'admin') and everyone else, who are viewers. Until now RLS let any signed-in
-- user write shared leader data. This migration adds RESTRICTIVE write policies
-- on shared tables: Postgres ANDs a restrictive policy with whatever permissive
-- policies already exist, so this narrows writes to admins without needing to
-- know (or drop) the live permissive policies by name.
--
-- Not touched:
--   * SELECT: viewers keep read access exactly as today.
--   * Personal data (boards, notebook, today, todos, notifications, push
--     subscriptions, calendar feeds, ACPD messaging, user_notes, personal prayer
--     points): every user still edits their own.
--   * The service role (server routes, cron, CCB sync, leader toolkits)
--     bypasses RLS, so background jobs are unaffected. Server routes that write
--     shared data with the service role check the role in code
--     (requireRadiusAdmin in lib/auth-middleware.ts).
--   * Tables that don't exist or don't have RLS enabled are skipped; a
--     restrictive policy only takes effect where RLS is on.
--
-- Also closes a privilege escalation: "Users can update their own data" let
-- any user change their own users.role (e.g. to 'ACPD') through the public API.
-- A trigger now rejects role changes unless made by an admin or the service role.

CREATE OR REPLACE FUNCTION public.is_radius_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role::text IN ('ACPD', 'admin')
  );
$fn$;

REVOKE ALL ON FUNCTION public.is_radius_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_radius_admin() TO authenticated, anon, service_role;

DO $do$
DECLARE
  t text;
  shared_tables text[] := ARRAY[
    -- Circle leaders and what staff record about them
    'circle_leaders', 'notes', 'connections', 'circle_visits', 'circle_roster_cache',
    'acpd_coaching_notes', 'acpd_encouragements', 'acpd_prayer_points',
    'development_prospects', 'touchpoints', 'touchpoint_settings',
    -- Scorecards and evaluations
    'circle_leader_scores', 'scorecard_questions', 'scorecard_score_history',
    'leader_category_answers', 'leader_category_evaluations',
    -- Event summaries
    'event_summary_followups', 'event_summary_snapshots', 'event_summary_week_skips',
    'event_summary_conflict_dismissals',
    -- Reference data
    'acpd_list', 'directors_list', 'campuses', 'statuses', 'circle_types', 'frequencies',
    -- Campaigns, leadership snapshots, leader-facing content
    'follow_up_campaigns', 'follow_up_campaign_people',
    'leadership_snapshots', 'leadership_snapshot_revisions',
    'leadership_snapshot_templates', 'leadership_snapshot_settings',
    'circle_leader_message_templates', 'leader_pro_tips', 'dynamic_questions',
    'circle_leader_resource_pages', 'circle_summary_inbox_messages',
    'coaching_automation_templates', 'coaching_automation_settings',
    'host_team_positions', 'student_leaders', 'student_ministry_groups',
    'blog_articles'
  ];
BEGIN
  FOREACH t IN ARRAY shared_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      RAISE NOTICE 'viewers_read_only: skipping missing table %', t;
      CONTINUE;
    END IF;

    EXECUTE format('DROP POLICY IF EXISTS "admins_only_insert" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "admins_only_update" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "admins_only_delete" ON public.%I', t);

    EXECUTE format(
      'CREATE POLICY "admins_only_insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated, anon WITH CHECK (public.is_radius_admin())', t);
    EXECUTE format(
      'CREATE POLICY "admins_only_update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated, anon USING (public.is_radius_admin()) WITH CHECK (public.is_radius_admin())', t);
    EXECUTE format(
      'CREATE POLICY "admins_only_delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated, anon USING (public.is_radius_admin())', t);
  END LOOP;
END
$do$;

-- users.role can only be changed by an admin or by the service role.
CREATE OR REPLACE FUNCTION public.prevent_self_role_change()
RETURNS trigger
LANGUAGE plpgsql
-- SECURITY INVOKER on purpose: current_user must be the caller's role
-- ('authenticated' over the API, 'postgres' in the SQL editor), which a
-- SECURITY DEFINER function would replace with its owner.
SET search_path = public
AS $fn$
BEGIN
  IF NEW.role IS NOT DISTINCT FROM OLD.role THEN
    RETURN NEW;
  END IF;
  -- Server routes (service role) and the SQL editor may always set roles.
  IF auth.role() = 'service_role' OR current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;
  IF public.is_radius_admin() THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Only an admin can change a user''s role'
    USING ERRCODE = '42501';
END;
$fn$;

DROP TRIGGER IF EXISTS users_prevent_self_role_change ON public.users;
CREATE TRIGGER users_prevent_self_role_change
  BEFORE UPDATE OF role ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_role_change();
