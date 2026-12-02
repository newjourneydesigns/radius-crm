import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { DateTime } from 'luxon';
import { APP_TIME_ZONE } from '../../../lib/dateUtils';
import { getUserFromAuthHeader } from '../../../lib/server-supabase';
import { categorizeDidNotMeetReason } from '../../../lib/circle-leader-toolkit/did-not-meet-reasons';
import { submittedAttendanceCount, weekAttendanceCount } from '../../../lib/circleAttendance';
import { skipReason, weekSkipKey } from '../../../lib/eventSummarySkips';
import {
  occurrenceNotes,
  occurrencePrayerRequests,
  occurrenceTopic,
  pickWeekOccurrence,
  type OccurrenceRawPayload,
} from '../../../lib/circleOccurrences';
import { composeSubmittedNotes } from '../../../lib/circleNotes';
import { fetchAllRows } from '../../../lib/campaigns/fetchAllRows';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type EventStatus = 'met' | 'did_not_meet' | 'no_summary';

type LeaderRow = {
  id: number;
  name: string;
  circle_name: string | null;
  ccb_group_name: string | null;
  campus: string | null;
  circle_type: string | null;
  acpd: string | null;
  day: string | null;
  time: string | null;
  frequency: string | null;
  meeting_start_date: string | null;
  status: string | null;
  leader_type: string | null;
};

type OccurrenceRow = {
  id: number;
  leader_id: number;
  meeting_date: string;
  status: string | null;
  headcount: number | null;
  has_notes: boolean | null;
  topic: string | null;
  notes: string | null;
  prayer_requests: string | null;
  raw_payload: OccurrenceRawPayload;
  source: string | null;
};

type SubmissionRow = {
  id: string;
  leader_id: number;
  occurrence: string;
  did_not_meet: boolean | null;
  did_not_meet_reason: string | null;
  topic: string | null;
  notes: string | null;
  prayer_requests: string | null;
  info: string | null;
  dynamic_responses: unknown;
  attendee_ccb_ids: string[] | null;
  manual_attendees: unknown;
  status: string | null;
  reviewed_at: string | null;
};

type SnapshotRow = {
  circle_leader_id: number;
  week_start_date: string;
  event_summary_state: string | null;
  ccb_event_scheduled: boolean | null;
  ccb_report_available: boolean | null;
  leader_status: string | null;
  campus: string | null;
  circle_type: string | null;
  acpd: string | null;
  meeting_day: string | null;
  meeting_frequency: string | null;
  meeting_time: string | null;
  meeting_start_date: string | null;
};

type ExpectedEvent = {
  leader: LeaderRow;
  week_start_date: string;
  expected_date: string;
};

type WeeklyEvent = {
  week_start_date: string;
  leader_id: number;
  leader_name: string;
  circle_name: string;
  leader_status: string;
  campus: string;
  circle_type: string;
  acpd: string;
  scheduled_date: string;
  scheduled_time: string;
  frequency: string;
  status: EventStatus;
  status_label: string;
  attendance_count: number | null;
  notes_submitted: boolean;
  did_not_meet_reason: string | null;
  source: 'radius' | 'ccb' | 'snapshot' | 'none';
};

const ACTIVE_STATUSES = new Set(['active']);
const DAY_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function getDB() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

// PostgREST caps every response at 1000 rows on this project, whatever .limit()
// asks for, so a whole-semester range silently lost most of its occurrences.
// Page through instead, keeping the { data, error } shape the callers expect.
async function allRows<T>(page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<PageResult<T>> {
  try {
    return { data: await fetchAllRows(page), error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : String(err) } };
  }
}

function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(value: string, days: number): string {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return toISODate(date);
}

function startOfWeekSunday(value: string): string {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return toISODate(date);
}

function todayCentralISO(): string {
  const centralNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  return centralNow.toISOString().slice(0, 10);
}

function weekStartsBetween(startDate: string, endDate: string): string[] {
  const weeks: string[] = [];
  let cursor = startOfWeekSunday(startDate);
  const endWeek = startOfWeekSunday(endDate);
  while (cursor <= endWeek) {
    weeks.push(cursor);
    cursor = addDays(cursor, 7);
  }
  return weeks;
}

function dayIndex(day: string | null): number | null {
  const key = (day ?? '').trim().toLowerCase();
  return DAY_INDEX[key] ?? null;
}

// Merge a week's captured cadence over the leader's current values so the
// schedule projection reconstructs that week from the cadence as it was then,
// not as it is today. Falls back to current values when no snapshot recorded
// them (weeks before point-in-time capture began).
function applySnapshotCadence(leader: LeaderRow, snapshot?: SnapshotRow): LeaderRow {
  if (!snapshot) return leader;
  return {
    ...leader,
    day: snapshot.meeting_day || leader.day,
    frequency: snapshot.meeting_frequency || leader.frequency,
    time: snapshot.meeting_time || leader.time,
    meeting_start_date: snapshot.meeting_start_date || leader.meeting_start_date,
  };
}

function expectedDateForWeek(weekStart: string, leader: LeaderRow): string {
  const idx = dayIndex(leader.day);
  return addDays(weekStart, idx ?? 0);
}

function normalizeFrequency(value: string | null): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/\band\b/g, ',')
    .replace(/&/g, ',')
    .replace(/\s+/g, '')
    .replace(/,+/g, ',')
    .replace(/^,|,$/g, '');
}

function ordinalNumbers(normFrequency: string): number[] {
  const matches = normFrequency.match(/\d+(?:st|nd|rd|th)?/g) ?? [];
  return matches
    .map((part) => parseInt(part, 10))
    .filter((num) => num >= 1 && num <= 5);
}

function weekdayOccurrenceInMonth(dateISO: string): number {
  return Math.floor((parseDate(dateISO).getUTCDate() - 1) / 7) + 1;
}

function monthIndex(dateISO: string): number {
  return parseDate(dateISO).getUTCMonth();
}

function weeksBetween(a: string, b: string): number {
  return Math.floor((parseDate(b).getTime() - parseDate(a).getTime()) / (7 * 24 * 60 * 60 * 1000));
}

function isExpectedThisWeek(leader: LeaderRow, weekStart: string, statusOverride?: string | null): boolean {
  // Use the leader's point-in-time status for the week when we captured it, so a
  // leader who is paused today but was active that week is still expected (and
  // vice versa). Fall back to current status when no snapshot recorded it.
  const effectiveStatus = statusOverride && statusOverride.trim() ? statusOverride : leader.status;
  if (!ACTIVE_STATUSES.has((effectiveStatus ?? '').toLowerCase())) return false;
  if ((leader.leader_type ?? 'circle') !== 'circle') return false;

  const expectedDate = expectedDateForWeek(weekStart, leader);
  if (leader.meeting_start_date && expectedDate < leader.meeting_start_date) return false;

  const norm = normalizeFrequency(leader.frequency);
  if (!norm || norm === 'weekly') return true;

  if (norm.includes('bi-weekly') || norm.includes('biweekly') || norm.includes('everyother')) {
    if (!leader.meeting_start_date) return true;
    return Math.abs(weeksBetween(startOfWeekSunday(leader.meeting_start_date), weekStart)) % 2 === 0;
  }

  const ordinals = ordinalNumbers(norm);
  if (ordinals.length > 0) {
    return ordinals.includes(weekdayOccurrenceInMonth(expectedDate));
  }

  if (norm === 'monthly') {
    return weekdayOccurrenceInMonth(expectedDate) === 1;
  }

  if (norm === 'quarterly') {
    return [0, 3, 6, 9].includes(monthIndex(expectedDate)) && weekdayOccurrenceInMonth(expectedDate) === 1;
  }

  return true;
}

function dateFromTimestamp(value: string): string {
  return value.slice(0, 10);
}

function hasText(value: string | null | undefined): boolean {
  return !!value && value.trim().length > 0;
}

function notesSubmitted(submission?: SubmissionRow, occurrence?: OccurrenceRow): boolean {
  return Boolean(
    hasText(submission?.topic) ||
    hasText(submission?.notes) ||
    hasText(submission?.prayer_requests) ||
    hasText(submission?.info) ||
    hasText(composeSubmittedNotes(null, submission?.dynamic_responses)) ||
    hasText(occurrenceTopic(occurrence)) ||
    hasText(occurrenceNotes(occurrence)) ||
    hasText(occurrencePrayerRequests(occurrence)) ||
    occurrence?.has_notes
  );
}

const reasonCategory = categorizeDidNotMeetReason;

function percent(numerator: number, denominator: number): number {
  return denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : 0;
}

function labelForStatus(status: EventStatus): string {
  if (status === 'met') return 'Met';
  if (status === 'did_not_meet') return 'Did Not Meet';
  return 'No Summary';
}

function buildIndexes(
  submissions: SubmissionRow[],
  occurrences: OccurrenceRow[],
  snapshots: SnapshotRow[]
) {
  const submissionsByLeaderWeek = new Map<string, SubmissionRow>();
  for (const row of submissions) {
    if (row.status && row.status !== 'submitted') continue;
    const key = `${row.leader_id}|${startOfWeekSunday(dateFromTimestamp(row.occurrence))}`;
    const existing = submissionsByLeaderWeek.get(key);
    if (!existing || row.occurrence > existing.occurrence) submissionsByLeaderWeek.set(key, row);
  }

  const occurrencesByLeaderWeek = new Map<string, OccurrenceRow>();
  const occurrenceRowsByLeaderWeek = new Map<string, OccurrenceRow[]>();
  for (const row of occurrences) {
    const key = `${row.leader_id}|${startOfWeekSunday(row.meeting_date)}`;
    const existing = occurrencesByLeaderWeek.get(key);
    if (!existing || row.meeting_date > existing.meeting_date) occurrencesByLeaderWeek.set(key, row);
    const rows = occurrenceRowsByLeaderWeek.get(key);
    if (rows) rows.push(row);
    else occurrenceRowsByLeaderWeek.set(key, [row]);
  }

  // Status and attendance keep reading the latest row so dashboard totals don't
  // shift. Note text comes from the week's fullest report instead: a circle can
  // have an attendance-only row and the write-up on another day of the same
  // week, and the latest one is often the empty one (see lib/circleOccurrences).
  const reportOccurrenceByLeaderWeek = new Map<string, OccurrenceRow>();
  occurrenceRowsByLeaderWeek.forEach((rows, key) => {
    const best = pickWeekOccurrence(rows);
    if (best) reportOccurrenceByLeaderWeek.set(key, best);
  });

  const snapshotsByLeaderWeek = new Map<string, SnapshotRow>();
  for (const row of snapshots) {
    snapshotsByLeaderWeek.set(`${row.circle_leader_id}|${row.week_start_date}`, row);
  }

  return { submissionsByLeaderWeek, occurrencesByLeaderWeek, reportOccurrenceByLeaderWeek, snapshotsByLeaderWeek };
}

// Hours a leader gets after their circle's start time before a summary counts
// as late. Matches the Event Summary Tracker's overdue rule so the two agree.
const REPORTING_GRACE_HOURS = 24;

type Timeliness = 'on_time' | 'late' | 'never' | 'unknown';

// Minutes past midnight for a stored meeting time ("6:30 PM", "19:00"), or null
// when it isn't parseable — those fall back to end of day, the most lenient read.
function meetingTimeMinutes(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const value = String(raw).trim();
  const twelveHour = value.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (twelveHour) {
    let hour = Number(twelveHour[1]) % 12;
    if (twelveHour[3].toLowerCase() === 'pm') hour += 12;
    return hour * 60 + (twelveHour[2] ? Number(twelveHour[2]) : 0);
  }
  const twentyFourHour = value.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (twentyFourHour) return Number(twentyFourHour[1]) * 60 + Number(twentyFourHour[2]);
  return null;
}

function scheduledStart(date: string, time: string): DateTime | null {
  const day = DateTime.fromISO(date, { zone: APP_TIME_ZONE });
  if (!day.isValid) return null;
  const minutes = meetingTimeMinutes(time);
  return minutes === null ? day.endOf('day') : day.plus({ minutes });
}

function buildWeeklyEvent(
  expected: ExpectedEvent,
  indexes: ReturnType<typeof buildIndexes>
): WeeklyEvent {
  const key = `${expected.leader.id}|${expected.week_start_date}`;
  const submission = indexes.submissionsByLeaderWeek.get(key);
  const occurrence = indexes.occurrencesByLeaderWeek.get(key);
  const snapshot = indexes.snapshotsByLeaderWeek.get(key);

  const submittedAttendance = submittedAttendanceCount(submission);
  const attendance = weekAttendanceCount(submission, occurrence?.headcount);

  let status: EventStatus = 'no_summary';
  let source: WeeklyEvent['source'] = 'none';

  if (submission?.did_not_meet) {
    status = 'did_not_meet';
    source = 'radius';
  } else if (submission && submittedAttendance > 0) {
    status = 'met';
    source = 'radius';
  } else if (occurrence?.status === 'did_not_meet') {
    status = 'did_not_meet';
    source = 'ccb';
  } else if (occurrence?.status === 'met' && (occurrence.headcount ?? 0) > 0) {
    status = 'met';
    source = 'ccb';
  } else if (snapshot?.event_summary_state === 'did_not_meet' || snapshot?.event_summary_state === 'skipped') {
    // 'skipped' is the snapshot equivalent of "did not meet" (see the
    // event_summary_status enum history), so it counts as a reported miss
    // rather than a missing summary.
    status = 'did_not_meet';
    source = 'snapshot';
  } else if (snapshot?.event_summary_state === 'received') {
    status = 'met';
    source = 'snapshot';
  }

  return {
    week_start_date: expected.week_start_date,
    leader_id: expected.leader.id,
    leader_name: expected.leader.name,
    circle_name: expected.leader.circle_name || expected.leader.ccb_group_name || expected.leader.name,
    // Prefer the leader's point-in-time attributes captured on the snapshot for
    // that week; fall back to the leader's current values when no snapshot
    // recorded them (e.g. weeks before point-in-time capture began).
    leader_status: snapshot?.leader_status || expected.leader.status || 'Unknown',
    campus: snapshot?.campus || expected.leader.campus || 'Unknown',
    circle_type: snapshot?.circle_type || expected.leader.circle_type || 'Unknown',
    acpd: snapshot?.acpd || expected.leader.acpd || 'Unassigned',
    scheduled_date: expected.expected_date,
    scheduled_time: snapshot?.meeting_time || expected.leader.time || '',
    frequency: snapshot?.meeting_frequency || expected.leader.frequency || 'Weekly',
    status,
    status_label: labelForStatus(status),
    attendance_count: status === 'met' ? attendance ?? null : null,
    notes_submitted: notesSubmitted(submission, indexes.reportOccurrenceByLeaderWeek.get(key)),
    // A structured reason only exists when the leader marked "did not meet" in
    // Radius. CCB- and snapshot-derived misses carry no reason field, so we
    // leave it null rather than guessing — reporting labels those "Not specified".
    did_not_meet_reason: submission?.did_not_meet ? submission.did_not_meet_reason || null : null,
    source,
  };
}

function aggregateEvents(events: WeeklyEvent[]) {
  const expected = events.length;
  const met = events.filter((event) => event.status === 'met').length;
  const didNotMeet = events.filter((event) => event.status === 'did_not_meet').length;
  const noSummary = events.filter((event) => event.status === 'no_summary').length;
  const totalAttendance = events.reduce((sum, event) => sum + (event.attendance_count ?? 0), 0);
  const metWithAttendance = events.filter((event) => event.status === 'met' && (event.attendance_count ?? 0) > 0).length;

  return {
    expected,
    met,
    didNotMeet,
    noSummary,
    compliancePct: percent(met + didNotMeet, expected),
    totalAttendance,
    averageCircleSize: metWithAttendance > 0 ? Math.round((totalAttendance / metWithAttendance) * 10) / 10 : 0,
  };
}

function groupedBreakdown(events: WeeklyEvent[], key: 'campus' | 'circle_type' | 'acpd') {
  const groups = new Map<string, WeeklyEvent[]>();
  for (const event of events) {
    const value = event[key] || 'Unknown';
    groups.set(value, [...(groups.get(value) ?? []), event]);
  }
  return Array.from(groups.entries())
    .map(([name, rows]) => ({ name, ...aggregateEvents(rows) }))
    .sort((a, b) => b.expected - a.expected || a.name.localeCompare(b.name));
}

const NOT_SPECIFIED_LABEL = 'Not specified';

function reasonInsights(events: WeeklyEvent[]) {
  const didNotMeetRows = events.filter((event) => event.status === 'did_not_meet');
  const counts = new Map<string, { reason: string; count: number; category: 'valid' | 'coaching' | 'other' }>();
  // Reason-less misses are tracked separately and broken down by where they came
  // from, so "Not specified" reads as an attribution gap (mostly CCB/snapshot
  // syncs, which carry no reason field) rather than being merged into "Other".
  const notSpecifiedBySource = { radius: 0, ccb: 0, snapshot: 0 };
  for (const event of didNotMeetRows) {
    const rawReason = event.did_not_meet_reason?.trim();
    const reason = rawReason || NOT_SPECIFIED_LABEL;
    if (!rawReason && event.source !== 'none') {
      notSpecifiedBySource[event.source] += 1;
    }
    const key = reason.toLowerCase();
    const existing = counts.get(key) ?? { reason, count: 0, category: rawReason ? reasonCategory(reason) : 'other' };
    existing.count += 1;
    counts.set(key, existing);
  }

  const byReason = Array.from(counts.values()).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
  const byCategory = byReason.reduce(
    (acc, row) => {
      acc[row.category] += row.count;
      return acc;
    },
    { valid: 0, coaching: 0, other: 0 }
  );
  const notSpecified = counts.get(NOT_SPECIFIED_LABEL.toLowerCase())?.count ?? 0;

  return {
    total: didNotMeetRows.length,
    // Top cards highlight actionable, leader-supplied reasons; the unattributed
    // "Not specified" bucket is surfaced separately in its own callout.
    topReasons: byReason.filter((row) => row.reason !== NOT_SPECIFIED_LABEL).slice(0, 3),
    byReason,
    byCategory,
    notSpecified,
    notSpecifiedBySource,
  };
}

function serializeCSVRows(events: WeeklyEvent[]) {
  return events.map((event) => ({
    Week: event.week_start_date,
    Leader: event.leader_name,
    Circle: event.circle_name,
    Status: event.leader_status,
    Campus: event.campus,
    'Circle Type': event.circle_type,
    'Scheduled Date': event.scheduled_date,
    Time: event.scheduled_time,
    Frequency: event.frequency,
    'Reporting Status': event.status_label,
    Attendance: event.attendance_count ?? '',
    'Notes Submitted': event.notes_submitted ? 'Yes' : 'No',
    'Did Not Meet Reason': event.did_not_meet_reason ?? '',
    Source: event.source,
  }));
}

// Collapses runs of spaces but keeps line breaks, so a multi-paragraph write-up
// (and each custom-question answer) stays readable in a spreadsheet cell.
function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Full-content record for the AI export. Unlike WeeklyEvent (which strips the
// summary text down to a boolean), this carries the actual topic / notes /
// prayer requests so the export is useful for downstream analysis.
function buildExportRecord(expected: ExpectedEvent, indexes: ReturnType<typeof buildIndexes>) {
  const key = `${expected.leader.id}|${expected.week_start_date}`;
  const submission = indexes.submissionsByLeaderWeek.get(key);
  const occurrence = indexes.reportOccurrenceByLeaderWeek.get(key);
  const event = buildWeeklyEvent(expected, indexes);
  const reason = submission?.did_not_meet_reason || null;

  return {
    week_start_date: expected.week_start_date,
    scheduled_date: expected.expected_date,
    scheduled_time: event.scheduled_time,
    frequency: event.frequency,
    leader_id: expected.leader.id,
    leader_name: expected.leader.name,
    circle_name: event.circle_name,
    campus: event.campus,
    circle_type: event.circle_type,
    acpd: event.acpd || '',
    leader_status: event.leader_status,
    reporting_status: event.status_label,
    attendance: event.attendance_count,
    topic: cleanText(submission?.topic || occurrenceTopic(occurrence)),
    // A toolkit write-up lives mostly in the custom-question answers, not the
    // base notes column, so fold them in the same way the leader's week view does.
    notes: cleanText(
      (submission ? composeSubmittedNotes(submission.notes, submission.dynamic_responses) : null) ||
        occurrenceNotes(occurrence)
    ),
    prayer_requests: cleanText(submission?.prayer_requests || occurrencePrayerRequests(occurrence)),
    info: cleanText(submission?.info),
    did_not_meet_reason: reason || '',
    did_not_meet_category: event.status === 'did_not_meet' ? reasonCategory(reason) : '',
    source: event.source,
  };
}

export async function GET(request: Request) {
  try {
    // Requires a signed-in staff session — reads leader attendance/reporting
    // data via the service-role client (RLS bypassed).
    const user = await getUserFromAuthHeader(request);
    if (!user) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }

    const db = getDB();
    const { searchParams } = new URL(request.url);

    const today = todayCentralISO();
    const currentWeek = startOfWeekSunday(today);
    const selectedWeek = searchParams.get('week_start_date') || currentWeek;
    const rangePreset = searchParams.get('range') || 'semester_to_date';
    const customStart = searchParams.get('start_date');
    const customEnd = searchParams.get('end_date');
    const campusFilter = searchParams.getAll('campus').filter(Boolean);
    const acpdFilter = searchParams.getAll('acpd').filter(Boolean);
    const circleTypeFilter = searchParams.getAll('circle_type').filter(Boolean);
    const statusFilter = searchParams.getAll('status').filter((value) => value && value !== 'all');
    const exportMode = searchParams.get('export') === '1';
    const notesOnly = searchParams.get('notes_only') === '1';
    const complianceDetailMode = searchParams.get('view') === 'compliance_detail';

    let startDate = customStart || addDays(currentWeek, -84);
    let endDate = customEnd || addDays(currentWeek, 6);

    if (!customStart && !customEnd) {
      if (rangePreset === 'current_week') {
        startDate = selectedWeek;
        endDate = addDays(selectedWeek, 6);
      } else if (rangePreset === 'previous_week') {
        startDate = addDays(selectedWeek, -7);
        endDate = addDays(selectedWeek, -1);
      } else if (rangePreset === 'year_to_date') {
        startDate = `${today.slice(0, 4)}-01-01`;
        endDate = today;
      } else if (rangePreset === 'semester_to_date') {
        const month = monthIndex(today);
        const year = today.slice(0, 4);
        const semesterStart = month <= 4 ? `${year}-01-01` : month <= 7 ? `${year}-05-01` : `${year}-08-01`;
        startDate = semesterStart;
        endDate = today;
      }
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return NextResponse.json({ error: 'Dates must be YYYY-MM-DD' }, { status: 400 });
    }

    // Reporting is limited to completed weeks (Sunday–Saturday). Snap the range
    // to whole weeks and never include the in-progress current week. This keeps
    // the KPI totals (filtered by exact date) reconciled with the weekly-trend
    // buckets (grouped by week), which only line up when the edges are aligned.
    const lastCompletedSaturday = addDays(currentWeek, -1);
    startDate = startOfWeekSunday(startDate);
    let alignedEnd = addDays(startOfWeekSunday(endDate), 6);
    if (alignedEnd > lastCompletedSaturday) alignedEnd = lastCompletedSaturday;
    if (alignedEnd < startDate) startDate = startOfWeekSunday(alignedEnd);
    endDate = alignedEnd;

    const { data: leaders, error: leadersError } = await allRows<LeaderRow>((from, to) => {
      let leadersQuery = db
        .from('circle_leaders')
        .select('id, name, circle_name, ccb_group_name, campus, circle_type, acpd, day, time, frequency, meeting_start_date, status, leader_type')
        .order('name')
        .order('id');

      if (campusFilter.length > 0) leadersQuery = leadersQuery.in('campus', campusFilter);
      if (acpdFilter.length > 0) leadersQuery = leadersQuery.in('acpd', acpdFilter);
      if (circleTypeFilter.length > 0) leadersQuery = leadersQuery.in('circle_type', circleTypeFilter);
      if (statusFilter.length > 0) leadersQuery = leadersQuery.in('status', statusFilter);

      return leadersQuery.range(from, to);
    });
    if (leadersError) throw leadersError;

    const leaderRows = (leaders ?? []) as LeaderRow[];
    const leaderIds = leaderRows.map((leader) => leader.id);

    if (leaderIds.length === 0) {
      return NextResponse.json({
        filters: { rangePreset, startDate, endDate, selectedWeek, previousWeek: addDays(selectedWeek, -7), campuses: [], acpds: [], circleTypes: [], statuses: [] },
        selectedWeekSummary: aggregateEvents([]),
        summary: aggregateEvents([]),
        wowTrend: { complianceDelta: 0, attendanceDelta: 0, expectedDelta: 0 },
        weeklyEvents: [],
        weeklyTrend: [],
        campusBreakdown: [],
        circleTypeBreakdown: [],
        acpdBreakdown: [],
        didNotMeetInsights: reasonInsights([]),
        csvRows: [],
      });
    }

    const queryStart = startOfWeekSunday(startDate);
    const queryEnd = addDays(startOfWeekSunday(endDate), 6);
    const selectedWeekEnd = addDays(selectedWeek, 6);

    const [occurrencesRes, submissionsRes, snapshotsRes] = await Promise.all([
      allRows<OccurrenceRow>((from, to) => db
        .from('circle_meeting_occurrences')
        .select('id, leader_id, meeting_date, status, headcount, has_notes, topic, notes, prayer_requests, raw_payload, source')
        .in('leader_id', leaderIds)
        .gte('meeting_date', queryStart)
        .lte('meeting_date', queryEnd)
        .order('id')
        .range(from, to)),
      allRows<SubmissionRow>((from, to) => db
        .from('circle_event_summaries')
        .select('id, leader_id, occurrence, did_not_meet, did_not_meet_reason, topic, notes, prayer_requests, info, dynamic_responses, attendee_ccb_ids, manual_attendees, status, reviewed_at')
        .in('leader_id', leaderIds)
        .gte('occurrence', `${queryStart}T00:00:00.000Z`)
        .lt('occurrence', `${addDays(queryEnd, 1)}T00:00:00.000Z`)
        .order('id')
        .range(from, to)),
      allRows<SnapshotRow>((from, to) => db
        .from('event_summary_snapshots')
        .select('circle_leader_id, week_start_date, event_summary_state, ccb_event_scheduled, ccb_report_available, leader_status, campus, circle_type, acpd, meeting_day, meeting_frequency, meeting_time, meeting_start_date')
        .in('circle_leader_id', leaderIds)
        .gte('week_start_date', queryStart)
        .lte('week_start_date', startOfWeekSunday(queryEnd))
        .order('week_start_date')
        .order('circle_leader_id')
        .range(from, to)),
    ]);

    if (occurrencesRes.error) throw occurrencesRes.error;
    if (submissionsRes.error) throw submissionsRes.error;

    let snapshotRows = (snapshotsRes.data ?? []) as SnapshotRow[];
    // Older databases may be missing the CCB columns and/or the point-in-time
    // leader-attribute columns. Fall back to the minimal set and default the
    // rest, so reporting still works before those migrations have run.
    if (snapshotsRes.error && /ccb_event_scheduled|ccb_report_available|leader_status|circle_type|acpd|campus|meeting_day|meeting_frequency|meeting_time|meeting_start_date/.test(snapshotsRes.error.message)) {
      const fallback = await allRows<Pick<SnapshotRow, 'circle_leader_id' | 'week_start_date' | 'event_summary_state'>>((from, to) => db
        .from('event_summary_snapshots')
        .select('circle_leader_id, week_start_date, event_summary_state')
        .in('circle_leader_id', leaderIds)
        .gte('week_start_date', queryStart)
        .lte('week_start_date', startOfWeekSunday(queryEnd))
        .order('week_start_date')
        .order('circle_leader_id')
        .range(from, to));
      if (fallback.error) throw fallback.error;
      snapshotRows = (fallback.data ?? []).map((row: any) => ({
        ...row,
        // null, not false: "no CCB event this week" drops the week from what a
        // circle owed, and a hard false on a schema without the column would
        // excuse every circle for every week.
        ccb_event_scheduled: null,
        ccb_report_available: false,
        leader_status: null,
        campus: null,
        circle_type: null,
        acpd: null,
        meeting_day: null,
        meeting_frequency: null,
        meeting_time: null,
        meeting_start_date: null,
      }));
    } else if (snapshotsRes.error) {
      throw snapshotsRes.error;
    }

    const indexes = buildIndexes(
      (submissionsRes.data ?? []) as SubmissionRow[],
      (occurrencesRes.data ?? []) as OccurrenceRow[],
      snapshotRows
    );

    // Weeks an ACPD cleared. Read after the main queries because it's a small
    // table and a failure here must not take the whole report down — an empty
    // set just means nothing is excluded.
    const manualSkipKeys = new Set<string>();
    const skipsRes = await allRows<{ leader_id: number; week_start_date: string }>((from, to) => db
      .from('event_summary_week_skips')
      .select('leader_id, week_start_date')
      .in('leader_id', leaderIds)
      .gte('week_start_date', queryStart)
      .lte('week_start_date', startOfWeekSunday(queryEnd))
      .order('week_start_date')
      .order('leader_id')
      .range(from, to));
    if (skipsRes.error) {
      console.warn('[circle-reporting] week skips read failed:', skipsRes.error.message);
    } else {
      for (const row of skipsRes.data ?? []) {
        manualSkipKeys.add(weekSkipKey(row.leader_id, row.week_start_date));
      }
    }

    const allExpectedByKey = new Map<string, ExpectedEvent>();
    const leadersById = new Map(leaderRows.map((leader) => [leader.id, leader]));

    const addExpected = (leaderId: number, weekStart: string, expectedDate: string) => {
      const leader = leadersById.get(leaderId);
      if (!leader) return;
      if (expectedDate < queryStart || expectedDate > queryEnd) return;
      const key = `${leaderId}|${weekStart}`;
      if (!allExpectedByKey.has(key)) {
        allExpectedByKey.set(key, { leader, week_start_date: weekStart, expected_date: expectedDate });
        return;
      }

      const existing = allExpectedByKey.get(key)!;
      if (expectedDate < existing.expected_date) {
        allExpectedByKey.set(key, { leader, week_start_date: weekStart, expected_date: expectedDate });
      }
    };

    for (const week of weekStartsBetween(queryStart, queryEnd)) {
      for (const leader of leaderRows) {
        const snap = indexes.snapshotsByLeaderWeek.get(`${leader.id}|${week}`);
        const effLeader = applySnapshotCadence(leader, snap);
        if (!isExpectedThisWeek(effLeader, week, snap?.leader_status)) continue;
        // A week an ACPD cleared is a week the circle owed nothing — it never
        // enters the expected set, so it can't read as a missing summary or
        // drag compliance down. A week that was actually reported still gets
        // added by the loops below, which key off real submissions and
        // occurrences, so a skip can never erase a report.
        if (skipReason({ manuallySkipped: manualSkipKeys.has(weekSkipKey(leader.id, week)) })) continue;
        const expectedDate = expectedDateForWeek(week, effLeader);
        addExpected(leader.id, week, expectedDate);
      }
    }

    // Historical correction: current status is not a reliable proxy for a
    // past week. If a circle reported in Supabase for a week, include it in
    // that week's reporting set even if it is now paused/off-boarding/etc.
    for (const row of (submissionsRes.data ?? []) as SubmissionRow[]) {
      if (row.status && row.status !== 'submitted') continue;
      const reportDate = dateFromTimestamp(row.occurrence);
      addExpected(row.leader_id, startOfWeekSunday(reportDate), reportDate);
    }

    for (const row of (occurrencesRes.data ?? []) as OccurrenceRow[]) {
      if (!row.status || (row.status !== 'met' && row.status !== 'did_not_meet')) continue;
      addExpected(row.leader_id, startOfWeekSunday(row.meeting_date), row.meeting_date);
    }

    for (const row of snapshotRows) {
      const hasReport =
        row.ccb_report_available ||
        row.event_summary_state === 'received' ||
        row.event_summary_state === 'did_not_meet' ||
        row.event_summary_state === 'skipped';
      if (!hasReport) continue;
      const leader = leadersById.get(row.circle_leader_id);
      if (!leader) continue;
      const effLeader = applySnapshotCadence(leader, row);
      addExpected(row.circle_leader_id, row.week_start_date, expectedDateForWeek(row.week_start_date, effLeader));
    }

    const allExpected = Array.from(allExpectedByKey.values());
    const allEvents = allExpected.map((event) => buildWeeklyEvent(event, indexes));
    const rangedEvents = allEvents.filter((event) => event.scheduled_date >= startDate && event.scheduled_date <= endDate);

    // Export mode: return full summary content for every expected event in the
    // range so it can be downloaded as JSON/CSV and handed to AI for analysis.
    if (exportMode) {
      const records = allExpected
        .filter((event) => event.expected_date >= startDate && event.expected_date <= endDate)
        .map((event) => buildExportRecord(event, indexes))
        .filter((record) => !notesOnly || Boolean(record.topic || record.notes || record.prayer_requests || record.info))
        .sort(
          (a, b) =>
            a.scheduled_date.localeCompare(b.scheduled_date) ||
            a.campus.localeCompare(b.campus) ||
            a.leader_name.localeCompare(b.leader_name)
        );

      return NextResponse.json(
        {
          generatedAt: new Date().toISOString(),
          filters: {
            startDate,
            endDate,
            campuses: campusFilter,
            acpds: acpdFilter,
            circleTypes: circleTypeFilter,
            statuses: statusFilter,
            notesOnly,
          },
          summary: aggregateEvents(rangedEvents),
          totalRecords: records.length,
          events: records,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Compliance drill-down: per-leader, per-week reporting timeliness across the
    // range. Loaded on demand when someone opens the Compliance KPI, so the main
    // dashboard payload is unaffected.
    if (complianceDetailMode) {
      const auditRes = await allRows<{ leader_id: number; week_start_date: string; to_state: string; source: string; changed_at: string }>((from, to) => db
        .from('event_summary_state_audit')
        .select('leader_id, week_start_date, to_state, source, changed_at')
        .in('leader_id', leaderIds)
        .in('to_state', ['received', 'did_not_meet', 'skipped'])
        .gte('week_start_date', queryStart)
        .lte('week_start_date', startOfWeekSunday(queryEnd))
        .order('changed_at', { ascending: true })
        .order('leader_id')
        .order('week_start_date')
        .order('to_state')
        .range(from, to));
      if (auditRes.error) throw auditRes.error;

      // The earliest transition into a reported state is when that week's summary
      // first reached RADIUS. Rows arrive oldest-first, so the first write wins.
      // 'skipped' counts alongside 'did_not_meet' — buildWeeklyEvent reads it as a
      // reported miss, so it has to read as a report here too.
      const reportedByKey = new Map<string, { at: string; source: string }>();
      for (const row of auditRes.data ?? []) {
        const key = `${row.leader_id}|${row.week_start_date}`;
        if (!reportedByKey.has(key)) reportedByKey.set(key, { at: row.changed_at, source: row.source });
      }

      type DetailLeader = {
        leader_id: number;
        leader_name: string;
        circle_name: string;
        campus: string;
        acpd: string;
        expected: number;
        on_time: number;
        late: number;
        never: number;
        unknown: number;
        total_hours_late: number;
        avg_hours_late: number | null;
        worst_hours_late: number | null;
        weeks: Array<{
          week_start_date: string;
          scheduled_date: string;
          scheduled_time: string;
          status: EventStatus;
          status_label: string;
          source: WeeklyEvent['source'];
          timeliness: Timeliness;
          scheduled_at: string | null;
          deadline_at: string | null;
          reported_at: string | null;
          reported_source: string | null;
          hours_late: number | null;
        }>;
      };

      const detailByLeader = new Map<number, DetailLeader>();

      for (const event of rangedEvents) {
        const start = scheduledStart(event.scheduled_date, event.scheduled_time);
        const deadline = start ? start.plus({ hours: REPORTING_GRACE_HOURS }) : null;
        const reported = reportedByKey.get(`${event.leader_id}|${event.week_start_date}`) ?? null;

        let timeliness: Timeliness;
        let hoursLate: number | null = null;
        if (event.status === 'no_summary') {
          timeliness = 'never';
        } else if (!reported || !deadline) {
          // Reported, but with nothing to date it by — weeks that predate the
          // audit table, or a state written outside the audited paths.
          timeliness = 'unknown';
        } else {
          const hoursPastDeadline = DateTime.fromISO(reported.at, { zone: APP_TIME_ZONE })
            .diff(deadline, 'hours').hours;
          if (hoursPastDeadline > 0) {
            timeliness = 'late';
            // Sub-hour overruns still read as at least an hour late; CCB-sourced
            // timestamps are only accurate to the sync interval anyway.
            hoursLate = Math.max(1, Math.round(hoursPastDeadline));
          } else {
            timeliness = 'on_time';
          }
        }

        let entry = detailByLeader.get(event.leader_id);
        if (!entry) {
          entry = {
            leader_id: event.leader_id,
            leader_name: event.leader_name,
            circle_name: event.circle_name,
            campus: event.campus,
            acpd: event.acpd,
            expected: 0,
            on_time: 0,
            late: 0,
            never: 0,
            unknown: 0,
            total_hours_late: 0,
            avg_hours_late: null,
            worst_hours_late: null,
            weeks: [],
          };
          detailByLeader.set(event.leader_id, entry);
        }

        entry.expected += 1;
        entry[timeliness] += 1;
        if (hoursLate !== null) {
          entry.total_hours_late += hoursLate;
          entry.worst_hours_late = Math.max(entry.worst_hours_late ?? 0, hoursLate);
        }
        entry.weeks.push({
          week_start_date: event.week_start_date,
          scheduled_date: event.scheduled_date,
          scheduled_time: event.scheduled_time,
          status: event.status,
          status_label: event.status_label,
          source: event.source,
          timeliness,
          scheduled_at: start ? start.toISO() : null,
          deadline_at: deadline ? deadline.toISO() : null,
          reported_at: reported?.at ?? null,
          reported_source: reported?.source ?? null,
          hours_late: hoursLate,
        });
      }

      const detailLeaders = Array.from(detailByLeader.values()).map((entry) => ({
        ...entry,
        avg_hours_late: entry.late > 0 ? Math.round((entry.total_hours_late / entry.late) * 10) / 10 : null,
        weeks: entry.weeks.sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date)),
      }));

      // Worst offenders first — the reason someone opens this panel.
      detailLeaders.sort(
        (a, b) =>
          b.never + b.late - (a.never + a.late) ||
          b.late - a.late ||
          a.leader_name.localeCompare(b.leader_name)
      );

      const totals = detailLeaders.reduce(
        (acc, leader) => ({
          expected: acc.expected + leader.expected,
          on_time: acc.on_time + leader.on_time,
          late: acc.late + leader.late,
          never: acc.never + leader.never,
          unknown: acc.unknown + leader.unknown,
        }),
        { expected: 0, on_time: 0, late: 0, never: 0, unknown: 0 }
      );

      return NextResponse.json(
        {
          filters: {
            startDate,
            endDate,
            campuses: campusFilter,
            acpds: acpdFilter,
            circleTypes: circleTypeFilter,
            statuses: statusFilter,
          },
          graceHours: REPORTING_GRACE_HOURS,
          timeZone: APP_TIME_ZONE,
          totals,
          leaders: detailLeaders,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const selectedWeekEvents = allEvents
      .filter((event) => event.week_start_date === selectedWeek && event.scheduled_date <= selectedWeekEnd)
      .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || a.scheduled_time.localeCompare(b.scheduled_time) || a.leader_name.localeCompare(b.leader_name));

    const summary = aggregateEvents(rangedEvents);
    const previousWeek = addDays(selectedWeek, -7);
    const selectedSummary = aggregateEvents(allEvents.filter((event) => event.week_start_date === selectedWeek));
    const previousSummary = aggregateEvents(allEvents.filter((event) => event.week_start_date === previousWeek));

    const weeklyTrend = weekStartsBetween(startOfWeekSunday(startDate), startOfWeekSunday(endDate)).map((week) => {
      const rows = allEvents.filter((event) => event.week_start_date === week);
      return {
        week_start_date: week,
        label: new Date(`${week}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        ...aggregateEvents(rows),
      };
    });

    const reasonTrend = weeklyTrend.map((week) => {
      const rows = allEvents.filter((event) => event.week_start_date === week.week_start_date);
      const categories = reasonInsights(rows).byCategory;
      return { week_start_date: week.week_start_date, ...categories };
    });

    const campuses = Array.from(new Set(leaderRows.map((leader) => leader.campus).filter(Boolean) as string[])).sort();
    const acpds = Array.from(new Set(leaderRows.map((leader) => leader.acpd).filter(Boolean) as string[])).sort();
    const circleTypes = Array.from(new Set(leaderRows.map((leader) => leader.circle_type).filter(Boolean) as string[])).sort();
    const statuses = Array.from(new Set(leaderRows.map((leader) => leader.status).filter(Boolean) as string[])).sort();

    return NextResponse.json(
      {
        filters: {
          rangePreset,
          startDate,
          endDate,
          selectedWeek,
          previousWeek,
          campuses,
          acpds,
          circleTypes,
          statuses,
        },
        summary,
        selectedWeekSummary: selectedSummary,
        wowTrend: {
          complianceDelta: Math.round((selectedSummary.compliancePct - previousSummary.compliancePct) * 10) / 10,
          attendanceDelta: selectedSummary.totalAttendance - previousSummary.totalAttendance,
          expectedDelta: selectedSummary.expected - previousSummary.expected,
        },
        weeklyEvents: selectedWeekEvents,
        weeklyTrend,
        reasonTrend,
        campusBreakdown: groupedBreakdown(rangedEvents, 'campus'),
        circleTypeBreakdown: groupedBreakdown(rangedEvents, 'circle_type'),
        acpdBreakdown: groupedBreakdown(rangedEvents, 'acpd'),
        didNotMeetInsights: reasonInsights(rangedEvents),
        csvRows: serializeCSVRows(selectedWeekEvents),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('[circle-reporting GET]', err);
    return NextResponse.json({ error: err.message || 'Failed to load circle reporting data' }, { status: 500 });
  }
}
