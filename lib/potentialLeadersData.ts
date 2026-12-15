/**
 * Turns the rows RADIUS holds about a circle into the input the Potential
 * Leaders report scores. Pure, and shared by the per-circle route and the
 * all-circles overview so both read attendance and summaries the same way.
 */
import { DateTime } from 'luxon';
import { composeSubmittedNotes } from './circleNotes';
import {
  occurrenceNotes,
  occurrencePrayerRequests,
  occurrenceTopic,
  type OccurrenceRawPayload,
} from './circleOccurrences';
import { splitLegacyRosterAdditions } from './circle-leader-toolkit/notes-formatter';
import type { CandidateRosterMember, HeldMeeting, SummaryText } from './potentialLeaders';

const ZONE = 'America/Chicago';

export type FactRow = {
  ccb_event_id: string;
  occurrence_date: string;
  ccb_individual_id: string;
  attendee_name: string | null;
  ccb_status: string | null;
};

export type SubmissionRow = {
  leader_id?: number;
  occurrence: string;
  did_not_meet: boolean | null;
  topic: string | null;
  notes: string | null;
  prayer_requests: string | null;
  dynamic_responses: unknown;
  attendee_ccb_ids: unknown;
};

export type OccurrenceTextRow = {
  id: string;
  leader_id?: number;
  meeting_date: string;
  status: string | null;
  topic: string | null;
  notes: string | null;
  prayer_requests: string | null;
  raw_payload: OccurrenceRawPayload;
};

export type RosterRow = {
  circle_leader_id?: number;
  ccb_individual_id: string | number;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  birthday: string | null;
  added_at: string | null;
};

/** Where a circle's list of people came from. */
export type RosterSource = 'cache' | 'ccb' | 'attendance';

/**
 * Held meetings and summary text for one circle, merged from CCB's attendance
 * record, the leader's own submissions, and the synced occurrences.
 */
export function assembleCircleHistory(args: {
  facts: FactRow[];
  submissions: SubmissionRow[];
  occurrences: OccurrenceTextRow[];
}): { meetings: HeldMeeting[]; summaries: SummaryText[] } {
  const meetings: HeldMeeting[] = [];
  const factsByDate = new Map<string, string[]>();
  for (const fact of args.facts) {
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
  for (const row of args.submissions) {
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
  for (const occurrence of args.occurrences) {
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

  return { meetings, summaries: Array.from(summaryByDate.values()) };
}

/**
 * The people CCB's attendance record names in the window, for a circle with no
 * roster to hand. No birthdays, and it can include a visitor or someone who
 * has since left the group — whoever shows this must say so.
 */
export function rosterFromAttendance(facts: FactRow[], windowStart: string): RosterRow[] {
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

/** Fill a missing roster birthday from the cached CCB profiles. */
export function withProfileBirthdays(rows: RosterRow[], birthdayById: Map<string, string | null>): RosterRow[] {
  return rows.map((row) =>
    String(row.birthday ?? '').trim() ? row : { ...row, birthday: birthdayById.get(String(row.ccb_individual_id)) ?? null });
}

export function toRosterMembers(rows: RosterRow[]): CandidateRosterMember[] {
  return rows.map((row) => ({
    ccbId: String(row.ccb_individual_id),
    firstName: row.first_name || '',
    lastName: row.last_name || '',
    fullName: row.full_name || `${row.first_name || ''} ${row.last_name || ''}`.trim(),
    birthday: row.birthday,
    addedAt: row.added_at,
  }));
}

export function leaderNamesOf(leader: { name: string | null; additional_leader_name: string | null }): string[] {
  return [leader.name, leader.additional_leader_name].filter((n): n is string => !!n && !!n.trim());
}

/** Statuses that mean someone is leading, or about to: not people to go and find. */
export const LEADING_STATUSES = ['invited', 'on-boarding', 'active', 'paused', 'off-boarding'];

export type ExistingLeaderRow = {
  name: string | null;
  additional_leader_name: string | null;
  leader_ccb_profile_link: string | null;
  additional_leader_ccb_profile_link: string | null;
};

/** CCB profile links end in the person's id: .../goto/individuals/12345 */
function ccbIdFromProfileLink(link: string | null): string | null {
  const match = String(link ?? '').match(/individuals\/(\d+)/i);
  return match ? match[1] : null;
}

/**
 * Everyone who already leads a circle, to keep them off other circles' lists.
 * A leader with a CCB profile link is matched by id alone, so a member who
 * only shares that leader's name is still shown; the name is the fallback for
 * records with no link.
 */
export function existingLeadersOf(rows: ExistingLeaderRow[]): { ccbIds: string[]; names: string[] } {
  const ccbIds = new Set<string>();
  const names = new Set<string>();
  const add = (name: string | null, link: string | null) => {
    const id = ccbIdFromProfileLink(link);
    if (id) ccbIds.add(id);
    else if (name && name.trim()) names.add(name.trim());
  };
  for (const row of rows) {
    add(row.name, row.leader_ccb_profile_link);
    add(row.additional_leader_name, row.additional_leader_ccb_profile_link);
  }
  return { ccbIds: Array.from(ccbIds), names: Array.from(names) };
}
