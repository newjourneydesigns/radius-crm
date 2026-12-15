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
import { DateTime } from 'luxon';
import { verifyAdminAccess } from '../../../lib/auth-middleware';
import { createServiceSupabaseClient } from '../../../lib/server-supabase';
import { createCCBClient } from '../../../lib/ccb/ccb-client';
import { fetchAllRows, fetchAllRowsIn } from '../../../lib/fetchAllRows';
import { composeSubmittedNotes } from '../../../lib/circleNotes';
import {
  occurrenceNotes,
  occurrencePrayerRequests,
  occurrenceTopic,
  type OccurrenceRawPayload,
} from '../../../lib/circleOccurrences';
import { splitLegacyRosterAdditions } from '../../../lib/circle-leader-toolkit/notes-formatter';
import {
  buildPotentialLeadersReport,
  resolvePotentialLeadersWindow,
  type CandidateRosterMember,
  type HeldMeeting,
  type SummaryText,
} from '../../../lib/potentialLeaders';

export const dynamic = 'force-dynamic';

const ZONE = 'America/Chicago';

type LeaderRow = {
  id: number;
  name: string | null;
  additional_leader_name: string | null;
  ccb_group_id: string | null;
  ccb_event_ids: string[] | null;
  leader_type: string | null;
};

type FactRow = {
  ccb_event_id: string;
  occurrence_date: string;
  ccb_individual_id: string;
  attendee_name: string | null;
  ccb_status: string | null;
};

type RosterSource = 'cache' | 'ccb' | 'attendance';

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

/**
 * Last resort when CCB cannot be reached: the people CCB's attendance record
 * names for this window. No birthdays, and it can include a visitor or someone
 * who has since left the group — the page says so.
 */
function rosterFromAttendance(facts: FactRow[], windowStart: string): RosterRow[] {
  const byId = new Map<string, RosterRow>();
  for (const fact of facts) {
    const id = String(fact.ccb_individual_id ?? '').trim();
    const name = String(fact.attendee_name ?? '').trim();
    if (!id || !name || String(fact.occurrence_date).slice(0, 10) < windowStart) continue;
    const [first = '', ...rest] = name.split(/\s+/);
    byId.set(id, { ccb_individual_id: id, first_name: first, last_name: rest.join(' '), full_name: name, birthday: null, added_at: null });
  }
  return Array.from(byId.values());
}

type SubmissionRow = {
  occurrence: string;
  did_not_meet: boolean | null;
  topic: string | null;
  notes: string | null;
  prayer_requests: string | null;
  dynamic_responses: unknown;
  attendee_ccb_ids: unknown;
};

type OccurrenceRow = {
  id: string;
  meeting_date: string;
  status: string | null;
  topic: string | null;
  notes: string | null;
  prayer_requests: string | null;
  raw_payload: OccurrenceRawPayload;
};

type RosterRow = {
  ccb_individual_id: string | number;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  birthday: string | null;
  added_at: string | null;
};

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
      fetchAllRows<OccurrenceRow>((from, to) =>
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

    const meetings: HeldMeeting[] = [];
    const factsByDate = new Map<string, string[]>();
    for (const fact of facts) {
      // CCB reports no status today; honour an absence if it ever starts to.
      const status = String(fact.ccb_status ?? '').toLowerCase();
      if (status === 'absent' || status === 'no') continue;
      const date = String(fact.occurrence_date ?? '').slice(0, 10);
      const id = String(fact.ccb_individual_id ?? '').trim();
      if (!date || !id) continue;
      const list = factsByDate.get(date);
      if (list) list.push(id);
      else factsByDate.set(date, [id]);
    }
    for (const [date, attendeeIds] of factsByDate) meetings.push({ date, attendeeIds });

    const summaryByDate = new Map<string, SummaryText>();
    for (const row of submissions) {
      if (row.did_not_meet) continue;
      const date = DateTime.fromISO(row.occurrence, { zone: ZONE }).toISODate();
      if (!date) continue;

      const ids = Array.isArray(row.attendee_ccb_ids) ? row.attendee_ccb_ids : [];
      const attendeeIds = ids.map((raw) => String(raw ?? '').trim()).filter(Boolean);
      if (attendeeIds.length > 0) meetings.push({ date, attendeeIds });

      const narrative = [row.topic, composeSubmittedNotes(row.notes, row.dynamic_responses)]
        .map((part) => String(part ?? '').trim())
        .filter(Boolean)
        .join('\n');
      const prayerRequests = String(row.prayer_requests ?? '').trim();
      if (!narrative && !prayerRequests) continue;

      const existing = summaryByDate.get(date);
      summaryByDate.set(date, existing
        ? {
            date,
            narrative: [existing.narrative, narrative].filter(Boolean).join('\n'),
            prayerRequests: [existing.prayerRequests, prayerRequests].filter(Boolean).join('\n'),
          }
        : { date, narrative, prayerRequests });
    }

    // A summary filed straight in CCB (the Lead app) never made a submission
    // row; its text only exists on the synced occurrence. Where both exist the
    // submission wins — the occurrence is the same write-up after a round trip.
    for (const occurrence of occurrences) {
      if (occurrence.status === 'did_not_meet' || summaryByDate.has(occurrence.meeting_date)) continue;
      const notes = splitLegacyRosterAdditions(occurrenceNotes(occurrence)).notes;
      const narrative = [occurrenceTopic(occurrence), notes]
        .map((part) => String(part ?? '').trim())
        .filter(Boolean)
        .join('\n');
      const prayerRequests = occurrencePrayerRequests(occurrence) ?? '';
      if (!narrative && !prayerRequests) continue;
      summaryByDate.set(occurrence.meeting_date, { date: occurrence.meeting_date, narrative, prayerRequests });
    }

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
      const birthdayById = new Map<string, string | null>(
        profiles.map((p) => [String(p.ccb_individual_id), p.birthday]));
      rosterRows = rosterRows.map((row) =>
        String(row.birthday ?? '').trim() ? row : { ...row, birthday: birthdayById.get(String(row.ccb_individual_id)) ?? null });
    }

    const roster: CandidateRosterMember[] = rosterRows.map((row) => ({
      ccbId: String(row.ccb_individual_id),
      firstName: row.first_name || '',
      lastName: row.last_name || '',
      fullName: row.full_name || `${row.first_name || ''} ${row.last_name || ''}`.trim(),
      birthday: row.birthday,
      addedAt: row.added_at,
    }));

    const report = buildPotentialLeadersReport({
      roster,
      meetings,
      summaries: Array.from(summaryByDate.values()),
      leaderNames: [leader.name, leader.additional_leader_name].filter((n): n is string => !!n && !!n.trim()),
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
