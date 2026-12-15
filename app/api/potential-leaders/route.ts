/**
 * Potential Leaders — who in a circle shows the early signs of a next leader.
 *
 * GET ?leaderId=<n>&window=<3m|6m|12m>
 *
 * ACPD/admin only: this is a read on named members of a circle, for the person
 * coaching that circle's leader. Every read is Supabase (data the existing CCB
 * syncs already brought in) — no live CCB call and no AI call.
 *
 * Attendance comes from `ccb_attendance_facts`, not `circle_meeting_attendees`:
 * the latter is the event summary tracker's cache and has lost real meetings
 * before (see 20260904120000_ccb_attendance_facts.sql). The leader's own
 * submissions are merged in per date, because the CCB round trip can lag a
 * meeting or miss one.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminAccess } from '../../../lib/auth-middleware';
import { createServiceSupabaseClient } from '../../../lib/server-supabase';
import { createCCBClient } from '../../../lib/ccb/ccb-client';
import { fetchAllRows, fetchAllRowsIn } from '../../../lib/fetchAllRows';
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
  type RosterSource,
  type SubmissionRow,
} from '../../../lib/potentialLeadersData';
import { buildPotentialLeadersReport, resolvePotentialLeadersWindow } from '../../../lib/potentialLeaders';

export const dynamic = 'force-dynamic';

type LeaderRow = {
  id: number;
  name: string | null;
  additional_leader_name: string | null;
  ccb_group_id: string | null;
  ccb_event_ids: string[] | null;
  leader_type: string | null;
};

/**
 * Pull the roster from CCB and cache it, for a circle nobody has cached yet.
 *
 * `circle_roster_cache` only fills when the leader opens their Toolkit roster
 * or a job happens to reach the circle, so a leader who has never signed in
 * has none — and the RADIUS Roster tab that would fill it is hidden for
 * circles. Without this the report was a dead end for exactly the leaders an
 * ACPD most needs to coach.
 */
async function fetchRosterFromCcb(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  leaderId: number,
  ccbGroupId: string,
  userId: string | undefined,
): Promise<RosterRow[]> {
  const ccb = createCCBClient({ userId, module: 'Potential Leaders', action: 'Load Roster', direction: 'pull' });
  const participants = (await ccb.getGroupParticipants(ccbGroupId)).filter((p) => p.isActive !== false);
  if (participants.length === 0) return [];

  const now = new Date().toISOString();
  const rows = participants.map((p) => ({
    circle_leader_id: leaderId,
    ccb_group_id: ccbGroupId,
    ccb_individual_id: p.id,
    first_name: p.firstName,
    last_name: p.lastName,
    full_name: p.fullName,
    email: p.email || '',
    phone: p.phone || '',
    mobile_phone: p.mobilePhone || '',
    status: p.status || '',
    status_id: p.statusId || '',
    is_active: true,
    fetched_at: now,
  }));
  const { error } = await supabase
    .from('circle_roster_cache')
    .upsert(rows, { onConflict: 'circle_leader_id,ccb_individual_id' });
  // A failed cache write costs the next visit another CCB pull, nothing more.
  if (error) console.warn('[potential-leaders] roster cache write failed:', error.message);

  return rows.map((row) => ({
    ccb_individual_id: row.ccb_individual_id,
    first_name: row.first_name,
    last_name: row.last_name,
    full_name: row.full_name,
    birthday: null,
    // Just seen for the first time, so the roster says nothing about tenure;
    // attendance history carries it instead.
    added_at: null,
  }));
}

export async function GET(request: NextRequest) {
  const { isAdmin, user, error: authError } = await verifyAdminAccess(request);
  if (!isAdmin) {
    return NextResponse.json({ error: authError || 'Admin access required' }, { status: user ? 403 : 401 });
  }

  const leaderId = Number(request.nextUrl.searchParams.get('leaderId'));
  if (!Number.isFinite(leaderId) || leaderId <= 0) {
    return NextResponse.json({ error: 'leaderId is required' }, { status: 400 });
  }
  const window = resolvePotentialLeadersWindow(request.nextUrl.searchParams.get('window'));

  try {
    const supabase = createServiceSupabaseClient({ noStore: true });

    const { data: leader, error: leaderError } = await supabase
      .from('circle_leaders')
      .select('id, name, additional_leader_name, ccb_group_id, ccb_event_ids, leader_type')
      .eq('id', leaderId)
      .maybeSingle<LeaderRow>();
    if (leaderError) throw new Error(leaderError.message);
    if (!leader) return NextResponse.json({ error: 'Leader not found' }, { status: 404 });

    // The accumulating event → group map is the durable attribution; the
    // leader's own list covers an event the map has not learned yet.
    const eventIds = new Set<string>((leader.ccb_event_ids ?? []).map((id) => String(id)).filter(Boolean));
    if (leader.ccb_group_id) {
      const { data: mapped, error: mapError } = await supabase
        .from('ccb_event_group_map')
        .select('ccb_event_id')
        .eq('ccb_group_id', String(leader.ccb_group_id));
      if (mapError) throw new Error(mapError.message);
      for (const row of mapped ?? []) eventIds.add(String(row.ccb_event_id));
    }

    const [facts, submissions, occurrences, rosterRes] = await Promise.all([
      // All time, not just the window: tenure reads the whole history.
      fetchAllRowsIn<FactRow, string>(Array.from(eventIds), (chunk, from, to) =>
        supabase
          .from('ccb_attendance_facts')
          .select('ccb_event_id, occurrence_date, ccb_individual_id, attendee_name, ccb_status')
          .in('ccb_event_id', chunk)
          .order('occurrence_date')
          .order('ccb_event_id')
          .order('ccb_individual_id')
          .range(from, to)),
      fetchAllRows<SubmissionRow>((from, to) =>
        supabase
          .from('circle_event_summaries')
          .select('occurrence, did_not_meet, topic, notes, prayer_requests, dynamic_responses, attendee_ccb_ids')
          .eq('leader_id', leaderId)
          .order('occurrence')
          .order('id')
          .range(from, to)),
      fetchAllRows<OccurrenceTextRow>((from, to) =>
        supabase
          .from('circle_meeting_occurrences')
          .select('id, meeting_date, status, topic, notes, prayer_requests, raw_payload')
          .eq('leader_id', leaderId)
          .gte('meeting_date', window.windowStart)
          .lte('meeting_date', window.today)
          .order('meeting_date')
          .order('id')
          .range(from, to)),
      supabase
        .from('circle_roster_cache')
        .select('ccb_individual_id, first_name, last_name, full_name, birthday, added_at')
        .eq('circle_leader_id', leaderId)
        .eq('is_active', true),
    ]);
    if (rosterRes.error) throw new Error(rosterRes.error.message);

    const { meetings, summaries } = assembleCircleHistory({ facts, submissions, occurrences });

    let rosterRows = (rosterRes.data ?? []) as RosterRow[];
    let rosterSource: RosterSource = 'cache';
    if (rosterRows.length === 0 && leader.ccb_group_id) {
      try {
        rosterRows = await fetchRosterFromCcb(supabase, leaderId, String(leader.ccb_group_id), user?.id);
        rosterSource = 'ccb';
      } catch (err) {
        console.warn('[potential-leaders] CCB roster pull failed:', err instanceof Error ? err.message : err);
      }
      if (rosterRows.length === 0) {
        rosterRows = rosterFromAttendance(facts, window.windowStart);
        rosterSource = 'attendance';
      }
    }

    // The roster payload often carries no birthday; the profile cache the
    // Toolkit keeps does, and the report needs one to keep minors off the list.
    const missingBirthday = rosterRows.filter((row) => !String(row.birthday ?? '').trim());
    if (missingBirthday.length > 0) {
      const profiles = await fetchAllRowsIn<{ ccb_individual_id: string | number; birthday: string | null }, string>(
        missingBirthday.map((row) => String(row.ccb_individual_id)),
        (chunk, from, to) =>
          supabase
            .from('ccb_individual_profiles')
            .select('ccb_individual_id, birthday')
            .in('ccb_individual_id', chunk)
            .order('ccb_individual_id')
            .range(from, to),
      ).catch((): Array<{ ccb_individual_id: string | number; birthday: string | null }> => []);
      rosterRows = withProfileBirthdays(
        rosterRows,
        new Map(profiles.map((p): [string, string | null] => [String(p.ccb_individual_id), p.birthday])),
      );
    }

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

    const roster = toRosterMembers(rosterRows);

    const report = buildPotentialLeadersReport({
      roster,
      meetings,
      summaries,
      leaderNames: leaderNamesOf(leader),
      existingLeaders,
      windowStart: window.windowStart,
      today: window.today,
    });

    return NextResponse.json({
      window: window.key,
      leader: { id: leader.id, name: leader.name },
      rosterCount: roster.length,
      rosterSource,
      hasCcbGroup: !!leader.ccb_group_id,
      report,
    });
  } catch (err: unknown) {
    console.error('[potential-leaders] failed:', err);
    return NextResponse.json({ error: 'Failed to build the potential leaders report' }, { status: 500 });
  }
}
