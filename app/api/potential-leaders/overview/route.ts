/**
 * Potential Leaders, all circles — the people showing early signs of leading
 * across every circle, for the filtered report page.
 *
 * GET ?window=<3m|6m|12m>
 *
 * ACPD/admin only. Reads only what RADIUS already holds: no AI call and, unlike
 * the per-circle route, no CCB call either — pulling a hundred rosters on a
 * page load would be slow and hard on CCB. A circle with no cached roster is
 * built from the people CCB recorded at its meetings and flagged
 * `rosterSource: 'attendance'`; opening that circle's own tab loads the roster.
 *
 * Filtering happens in the browser. Everything is loaded in a handful of
 * batched reads rather than a query per circle.
 */
import { NextRequest, NextResponse } from 'next/server';
import { DateTime } from 'luxon';
import { verifyAdminAccess } from '../../../../lib/auth-middleware';
import { createServiceSupabaseClient } from '../../../../lib/server-supabase';
import { fetchAllRows, fetchAllRowsIn } from '../../../../lib/fetchAllRows';
import { mapWithConcurrency } from '../../../../lib/mapWithConcurrency';
import {
  assembleCircleHistory,
  leaderNamesOf,
  rosterFromAttendance,
  toRosterMembers,
  withProfileBirthdays,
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

    const leaders = (await fetchAllRows<LeaderRow>((from, to) =>
      supabase
        .from('circle_leaders')
        .select('id, name, campus, acpd, circle_type, status, additional_leader_name, ccb_group_id, ccb_event_ids, leader_type')
        .in('status', INCLUDED_STATUSES)
        .not('ccb_group_id', 'is', null)
        .order('id')
        .range(from, to)))
      .filter((leader) => leader.leader_type !== 'host_team' && String(leader.ccb_group_id ?? '').trim());
    const leaderIds = leaders.map((leader) => leader.id);

    const groupIds = Array.from(new Set(leaders.map((leader) => String(leader.ccb_group_id))));
    const mapped = await fetchAllRowsIn<{ ccb_event_id: string; ccb_group_id: string }, string>(groupIds, (chunk, from, to) =>
      supabase
        .from('ccb_event_group_map')
        .select('ccb_event_id, ccb_group_id')
        .in('ccb_group_id', chunk)
        .order('ccb_event_id')
        .range(from, to));
    const eventsByGroup = groupBy(mapped, (row) => String(row.ccb_group_id));

    const eventIdsByLeader = new Map<number, Set<string>>();
    const allEventIds = new Set<string>();
    for (const leader of leaders) {
      const ids = new Set<string>((leader.ccb_event_ids ?? []).map((id) => String(id)).filter(Boolean));
      for (const row of eventsByGroup.get(String(leader.ccb_group_id)) ?? []) ids.add(String(row.ccb_event_id));
      eventIdsByLeader.set(leader.id, ids);
      for (const id of ids) allEventIds.add(id);
    }

    // The attendance read is by far the largest, so its chunks run side by side.
    const eventChunks: string[][] = [];
    const eventList = Array.from(allEventIds);
    for (let i = 0; i < eventList.length; i += 150) eventChunks.push(eventList.slice(i, i + 150));

    const [factChunks, submissions, occurrences, rosterRows] = await Promise.all([
      mapWithConcurrency(eventChunks, 6, (chunk) =>
        fetchAllRows<FactRow>((from, to) =>
          supabase
            .from('ccb_attendance_facts')
            .select('ccb_event_id, occurrence_date, ccb_individual_id, attendee_name, ccb_status')
            .in('ccb_event_id', chunk)
            .gte('occurrence_date', since)
            .order('occurrence_date')
            .order('ccb_event_id')
            .order('ccb_individual_id')
            .range(from, to))),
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

    const factsByEvent = groupBy(factChunks.flat(), (row) => String(row.ccb_event_id));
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

    const overview: PotentialLeadersOverview = { window: window.key, windowStart: window.windowStart, today: window.today, circles: [] };

    for (const leader of leaders) {
      const facts = Array.from(eventIdsByLeader.get(leader.id) ?? []).flatMap((id) => factsByEvent.get(id) ?? []);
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
    console.error('[potential-leaders/overview] failed:', err);
    return NextResponse.json({ error: 'Failed to build the potential leaders report' }, { status: 500 });
  }
}
