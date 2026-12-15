/**
 * Potential Leaders, all circles — the people showing early signs of leading
 * across every circle, for the filtered report page.
 *
 * GET ?window=<3m|6m|12m>&campus=&acpd=&circleType=
 *
 * ACPD/admin only. Reads only what RADIUS already holds: no AI call and, unlike
 * the per-circle route, no CCB call either — pulling a hundred rosters on a
 * page load would be slow and hard on CCB. A circle with no cached roster is
 * built from the people CCB recorded at its meetings and flagged
 * `rosterSource: 'attendance'`; opening that circle's own tab loads the roster.
 *
 * Attendance is grouped in the database by `potential_leader_attendance`
 * (20261216090000): one row per person per circle instead of one per person
 * per meeting, which for a year of every circle is the difference between a
 * few reads and a hundred. Campus, ACPD and circle type narrow the circles
 * before anything heavy is read; tier and name search stay in the browser.
 */
import { NextRequest, NextResponse } from 'next/server';
import { DateTime } from 'luxon';
import { verifyAdminAccess } from '../../../../lib/auth-middleware';
import { createServiceSupabaseClient } from '../../../../lib/server-supabase';
import { fetchAllRows, fetchAllRowsIn } from '../../../../lib/fetchAllRows';
import {
  assembleCircleHistory,
  existingLeadersOf,
  LEADING_STATUSES,
  leaderNamesOf,
  rosterFromAttendance,
  toRosterMembers,
  withProfileBirthdays,
  type ExistingLeaderRow,
  type FactRow,
  type OccurrenceTextRow,
  type RosterRow,
  type SubmissionRow,
} from '../../../../lib/potentialLeadersData';
import {
  buildPotentialLeadersReport,
  resolvePotentialLeadersWindow,
  type PotentialLeadersOverview,
} from '../../../../lib/potentialLeaders';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ZONE = 'America/Chicago';

// A circle that is not meeting has no next leader to find. Off-boarding stays
// in: a leader stepping down is exactly when a successor matters.
const INCLUDED_STATUSES = ['active', 'on-boarding', 'paused', 'off-boarding'];

type LeaderRow = {
  id: number;
  name: string | null;
  campus: string | null;
  acpd: string | null;
  circle_type: string | null;
  status: string | null;
  additional_leader_name: string | null;
  ccb_group_id: string | null;
  ccb_event_ids: string[] | null;
  leader_type: string | null;
};

type AttendanceRow = { leader_id: number; ccb_individual_id: string; attendee_name: string | null; dates: string[] | null };

const distinctSorted = (values: Array<string | null>) =>
  Array.from(new Set(values.map((v) => String(v ?? '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));

function groupBy<T, K>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = out.get(k);
    if (list) list.push(row);
    else out.set(k, [row]);
  }
  return out;
}

export async function GET(request: NextRequest) {
  const { isAdmin, user, error: authError } = await verifyAdminAccess(request);
  if (!isAdmin) {
    return NextResponse.json({ error: authError || 'Admin access required' }, { status: user ? 403 : 401 });
  }

  const window = resolvePotentialLeadersWindow(request.nextUrl.searchParams.get('window'));
  // Tenure looks further back than the window, but not forever: it stops
  // counting at nine months, so a year of history is all it can use.
  const yearAgo = DateTime.fromISO(window.today, { zone: ZONE }).minus({ months: 12 }).toISODate()!;
  const since = yearAgo < window.windowStart ? yearAgo : window.windowStart;
  const sinceUtc = DateTime.fromISO(since, { zone: ZONE }).startOf('day').toUTC().toISO()!;

  try {
    const supabase = createServiceSupabaseClient({ noStore: true });

    const allLeaders = (await fetchAllRows<LeaderRow>((from, to) =>
      supabase
        .from('circle_leaders')
        .select('id, name, campus, acpd, circle_type, status, additional_leader_name, ccb_group_id, ccb_event_ids, leader_type')
        .in('status', INCLUDED_STATUSES)
        .not('ccb_group_id', 'is', null)
        .order('id')
        .range(from, to)))
      .filter((leader) => leader.leader_type !== 'host_team' && String(leader.ccb_group_id ?? '').trim());

    // Anyone already leading a circle of their own is left off every list.
    const existingLeaders = existingLeadersOf(
      (await fetchAllRows<ExistingLeaderRow & { leader_type: string | null }>((from, to) =>
        supabase
          .from('circle_leaders')
          .select('id, name, additional_leader_name, leader_ccb_profile_link, additional_leader_ccb_profile_link, leader_type')
          .in('status', LEADING_STATUSES)
          .order('id')
          .range(from, to)))
        .filter((row) => row.leader_type !== 'host_team'));

    // The filter menus list every value, whatever is selected right now.
    const options = {
      campuses: distinctSorted(allLeaders.map((leader) => leader.campus)),
      acpds: distinctSorted(allLeaders.map((leader) => leader.acpd)),
      circleTypes: distinctSorted(allLeaders.map((leader) => leader.circle_type)),
    };

    const params = request.nextUrl.searchParams;
    const campus = (params.get('campus') ?? '').trim();
    const acpd = (params.get('acpd') ?? '').trim();
    const circleType = (params.get('circleType') ?? '').trim();
    const leaders = allLeaders.filter((leader) =>
      (!campus || leader.campus === campus) &&
      (!acpd || leader.acpd === acpd) &&
      (!circleType || leader.circle_type === circleType));
    const leaderIds = leaders.map((leader) => leader.id);

    const [attendance, submissions, occurrences, rosterRows] = await Promise.all([
      fetchAllRows<AttendanceRow>((from, to) =>
        supabase
          .rpc('potential_leader_attendance', { p_leader_ids: leaderIds, p_since: since })
          .range(from, to)),
      fetchAllRowsIn<SubmissionRow, number>(leaderIds, (chunk, from, to) =>
        supabase
          .from('circle_event_summaries')
          .select('leader_id, occurrence, did_not_meet, topic, notes, prayer_requests, dynamic_responses, attendee_ccb_ids')
          .in('leader_id', chunk)
          .gte('occurrence', sinceUtc)
          .order('occurrence')
          .order('id')
          .range(from, to)),
      fetchAllRowsIn<OccurrenceTextRow, number>(leaderIds, (chunk, from, to) =>
        supabase
          .from('circle_meeting_occurrences')
          .select('id, leader_id, meeting_date, status, topic, notes, prayer_requests, raw_payload')
          .in('leader_id', chunk)
          .gte('meeting_date', window.windowStart)
          .lte('meeting_date', window.today)
          .order('meeting_date')
          .order('id')
          .range(from, to)),
      fetchAllRowsIn<RosterRow, number>(leaderIds, (chunk, from, to) =>
        supabase
          .from('circle_roster_cache')
          .select('circle_leader_id, ccb_individual_id, first_name, last_name, full_name, birthday, added_at')
          .in('circle_leader_id', chunk)
          .eq('is_active', true)
          .order('circle_leader_id')
          .order('ccb_individual_id')
          .range(from, to)),
    ]);

    // Back to one fact per person per date, the shape the shared assembly
    // reads. The grouping already merged a circle's events, so the event id is
    // no longer needed.
    const factsByLeader = new Map<number, FactRow[]>();
    for (const row of attendance) {
      const list = factsByLeader.get(Number(row.leader_id)) ?? [];
      for (const date of row.dates ?? []) {
        list.push({
          ccb_event_id: '',
          occurrence_date: String(date).slice(0, 10),
          ccb_individual_id: String(row.ccb_individual_id),
          attendee_name: row.attendee_name,
          ccb_status: null,
        });
      }
      factsByLeader.set(Number(row.leader_id), list);
    }

    const submissionsByLeader = groupBy(submissions, (row) => Number(row.leader_id));
    const occurrencesByLeader = groupBy(occurrences, (row) => Number(row.leader_id));
    const rosterByLeader = groupBy(rosterRows, (row) => Number(row.circle_leader_id));

    const missingBirthdayIds = rosterRows
      .filter((row) => !String(row.birthday ?? '').trim())
      .map((row) => String(row.ccb_individual_id));
    const profiles = await fetchAllRowsIn<{ ccb_individual_id: string | number; birthday: string | null }, string>(
      missingBirthdayIds,
      (chunk, from, to) =>
        supabase
          .from('ccb_individual_profiles')
          .select('ccb_individual_id, birthday')
          .in('ccb_individual_id', chunk)
          .order('ccb_individual_id')
          .range(from, to),
    ).catch((): Array<{ ccb_individual_id: string | number; birthday: string | null }> => []);
    const birthdayById = new Map(profiles.map((p): [string, string | null] => [String(p.ccb_individual_id), p.birthday]));

    const overview: PotentialLeadersOverview = {
      window: window.key,
      windowStart: window.windowStart,
      today: window.today,
      options,
      circles: [],
    };

    for (const leader of leaders) {
      const facts = factsByLeader.get(leader.id) ?? [];
      const { meetings, summaries } = assembleCircleHistory({
        facts,
        submissions: submissionsByLeader.get(leader.id) ?? [],
        occurrences: occurrencesByLeader.get(leader.id) ?? [],
      });

      const cached = rosterByLeader.get(leader.id) ?? [];
      const rosterSource = cached.length > 0 ? 'cache' as const : 'attendance' as const;
      const roster = toRosterMembers(
        cached.length > 0 ? withProfileBirthdays(cached, birthdayById) : rosterFromAttendance(facts, window.windowStart));

      const report = buildPotentialLeadersReport({
        roster,
        meetings,
        summaries,
        leaderNames: leaderNamesOf(leader),
        existingLeaders,
        windowStart: window.windowStart,
        today: window.today,
      });

      overview.circles.push({
        leaderId: leader.id,
        leaderName: leader.name || 'Unnamed circle',
        campus: leader.campus || '',
        acpd: leader.acpd || '',
        circleType: leader.circle_type || '',
        status: leader.status || '',
        rosterSource,
        rosterCount: roster.length,
        meetingsInWindow: report.meetingsInWindow,
        summariesInWindow: report.summariesInWindow,
        summariesNamingMembers: report.summariesNamingMembers,
        enoughData: report.enoughData,
        people: report.candidates.filter((candidate) => candidate.tier !== 'none'),
      });
    }

    return NextResponse.json(overview);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (/potential_leader_attendance/.test(message)) {
      // The function is missing: the migration has not been run in Supabase.
      return NextResponse.json(
        { error: 'This report needs a database update that has not been applied yet (migration 20261216090000_potential_leader_attendance).' },
        { status: 503 },
      );
    }
    console.error('[potential-leaders/overview] failed:', err);
    return NextResponse.json({ error: 'Failed to build the potential leaders report' }, { status: 500 });
  }
}
