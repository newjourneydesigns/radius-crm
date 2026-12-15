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

type FactRow = { ccb_event_id: string; occurrence_date: string; ccb_individual_id: string; ccb_status: string | null };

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
          .select('ccb_event_id, occurrence_date, ccb_individual_id, ccb_status')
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

    const roster: CandidateRosterMember[] = ((rosterRes.data ?? []) as RosterRow[]).map((row) => ({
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
      hasCcbGroup: !!leader.ccb_group_id,
      report,
    });
  } catch (err: unknown) {
    console.error('[potential-leaders] failed:', err);
    return NextResponse.json({ error: 'Failed to build the potential leaders report' }, { status: 500 });
  }
}
