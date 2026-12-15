/**
 * Builds the all-circles Potential Leaders report, and keeps the saved copy.
 *
 * Scoring every circle reads a year of attendance and every summary, which is
 * too slow to repeat on each page view when the answer only changes as fast as
 * CCB syncs and leaders submit. So the whole report, for every circle, is built
 * once a night per look-back and stored in `potential_leader_snapshots`
 * (20261216100000); the page reads that row and narrows it by campus, ACPD and
 * circle type in memory.
 *
 * Server only: takes the service-role client.
 */
import { DateTime } from 'luxon';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRows, fetchAllRowsIn } from './fetchAllRows';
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
} from './potentialLeadersData';
import {
  buildPotentialLeadersReport,
  type PotentialLeadersOverview,
  type PotentialLeadersWindow,
} from './potentialLeaders';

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

type ResolvedWindow = { key: PotentialLeadersWindow; windowStart: string; today: string };

/** Every circle, unfiltered. No AI call and no CCB call. */
export async function computePotentialLeadersOverview(
  supabase: SupabaseClient,
  window: ResolvedWindow,
): Promise<PotentialLeadersOverview> {
  // Tenure looks further back than the window, but not forever: it stops
  // counting at nine months, so a year of history is all it can use.
  const yearAgo = DateTime.fromISO(window.today, { zone: ZONE }).minus({ months: 12 }).toISODate()!;
  const since = yearAgo < window.windowStart ? yearAgo : window.windowStart;
  const sinceUtc = DateTime.fromISO(since, { zone: ZONE }).startOf('day').toUTC().toISO()!;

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

  const leaders = allLeaders;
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

  overview.generatedAt = DateTime.utc().toISO()!;
  return overview;
}

/** A saved report older than this is rebuilt on the next view: the nightly run must have failed. */
const STALE_AFTER_HOURS = 36;

type SnapshotRow = { generated_at: string; payload: PotentialLeadersOverview };

/** The saved report for a look-back, or null when there is none, it is stale, or the table is missing. */
export async function readOverviewSnapshot(
  supabase: SupabaseClient,
  window: ResolvedWindow,
): Promise<PotentialLeadersOverview | null> {
  const { data, error } = await supabase
    .from('potential_leader_snapshots')
    .select('generated_at, payload')
    .eq('window_key', window.key)
    .maybeSingle<SnapshotRow>();
  if (error || !data?.payload) return null;
  const age = DateTime.utc().diff(DateTime.fromISO(data.generated_at), 'hours').hours;
  if (!(age < STALE_AFTER_HOURS)) return null;
  return { ...data.payload, generatedAt: data.generated_at };
}

/** Builds the report now and saves it. A failed save is logged, not thrown: the report is still good. */
export async function refreshOverviewSnapshot(
  supabase: SupabaseClient,
  window: ResolvedWindow,
): Promise<PotentialLeadersOverview> {
  const overview = await computePotentialLeadersOverview(supabase, window);
  const { error } = await supabase
    .from('potential_leader_snapshots')
    .upsert({ window_key: window.key, generated_at: overview.generatedAt, payload: overview }, { onConflict: 'window_key' });
  if (error) console.error('[potential-leaders] could not save the report:', error.message);
  return overview;
}
