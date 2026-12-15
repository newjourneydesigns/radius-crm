import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Batched writes for `circle_meeting_occurrences` and their attendees.
 *
 * Every CCB attendance sync used to write one meeting at a time: an upsert, a
 * delete of the old attendees, and an insert of the new ones, so three round
 * trips per meeting. These helpers take a whole run's worth of meetings and
 * write them in a few chunked calls.
 */

export type OccurrenceWrite = {
  leader_id: number;
  meeting_date: string; // YYYY-MM-DD
  ccb_event_id: string | null;
  status: 'met' | 'did_not_meet' | 'no_record';
  headcount: number | null;
  regular_count: number | null;
  visitor_count: number | null;
  source: 'ccb' | 'manual' | 'event_summary';
  raw_payload: unknown;
};

export type AttendeeWrite = {
  ccb_individual_id: string;
  name: string;
  attendance_type: string;
};

export type OccurrenceWithAttendees = {
  occurrence: OccurrenceWrite;
  attendees: AttendeeWrite[];
};

export type OccurrenceWriteResult = {
  /** Occurrence rows written. */
  synced: number;
  /** Occurrence rows whose upsert failed. */
  errors: number;
  /** Meetings whose attendee list could not be replaced. */
  attendeeErrors: number;
};

const CHUNK = 500;

const keyOf = (leaderId: number | string, meetingDate: string) => `${leaderId}|${String(meetingDate).slice(0, 10)}`;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Collapse writes that land on the same (leader, date) row. Postgres rejects an
 * upsert that touches one row twice, so keep what the old one-at-a-time writes
 * left behind: the last record's fields, and the last non-empty attendee list.
 */
export function dedupeOccurrenceWrites(writes: readonly OccurrenceWithAttendees[]): OccurrenceWithAttendees[] {
  const byKey = new Map<string, OccurrenceWithAttendees>();
  for (const write of writes) {
    const key = keyOf(write.occurrence.leader_id, write.occurrence.meeting_date);
    const prior = byKey.get(key);
    byKey.set(key, {
      occurrence: write.occurrence,
      attendees: write.attendees.length > 0 ? write.attendees : prior?.attendees ?? [],
    });
  }
  return Array.from(byKey.values());
}

/**
 * Upsert the occurrences, then replace the attendee list of every meeting that
 * reported one. A meeting that reported no attendees keeps the ones it has.
 */
export async function writeOccurrencesWithAttendees(
  supabase: SupabaseClient,
  writes: readonly OccurrenceWithAttendees[],
): Promise<OccurrenceWriteResult> {
  const result: OccurrenceWriteResult = { synced: 0, errors: 0, attendeeErrors: 0 };
  const deduped = dedupeOccurrenceWrites(writes);
  if (deduped.length === 0) return result;

  const syncedAt = new Date().toISOString();
  const idByKey = new Map<string, string>();
  for (const chunk of chunks(deduped)) {
    const { data, error } = await supabase
      .from('circle_meeting_occurrences')
      .upsert(
        chunk.map(({ occurrence }) => ({ ...occurrence, synced_at: syncedAt })),
        { onConflict: 'leader_id,meeting_date' },
      )
      .select('id, leader_id, meeting_date');
    if (error) {
      console.error('[meeting-occurrences] upsert failed:', error.message);
      result.errors += chunk.length;
      continue;
    }
    for (const row of (data ?? []) as Array<{ id: string; leader_id: number; meeting_date: string }>) {
      idByKey.set(keyOf(row.leader_id, row.meeting_date), row.id);
    }
    result.synced += data?.length ?? 0;
  }

  const withAttendees = deduped
    .map(({ occurrence, attendees }) => ({
      occurrenceId: idByKey.get(keyOf(occurrence.leader_id, occurrence.meeting_date)),
      attendees,
    }))
    .filter((w): w is { occurrenceId: string; attendees: AttendeeWrite[] } => !!w.occurrenceId && w.attendees.length > 0);

  // Chunk by meeting so each meeting's delete and insert stay together: if a
  // delete fails, its insert is skipped rather than doubling every attendee.
  for (const chunk of chunks(withAttendees, 100)) {
    const { error: delError } = await supabase
      .from('circle_meeting_attendees')
      .delete()
      .in('occurrence_id', chunk.map((w) => w.occurrenceId));
    if (delError) {
      console.error('[meeting-occurrences] attendee delete failed:', delError.message);
      result.attendeeErrors += chunk.length;
      continue;
    }
    const rows = chunk.flatMap(({ occurrenceId, attendees }) =>
      attendees.map((a) => ({ occurrence_id: occurrenceId, ...a })),
    );
    for (const rowChunk of chunks(rows, 1000)) {
      const { error: insError } = await supabase.from('circle_meeting_attendees').insert(rowChunk);
      if (insError) {
        console.error('[meeting-occurrences] attendee insert failed:', insError.message);
        result.attendeeErrors += chunk.length;
        break;
      }
    }
  }

  return result;
}

/**
 * Insert "CCB had nothing for this date" placeholders without ever overwriting
 * a meeting that is already recorded (ON CONFLICT DO NOTHING). Returns how many
 * placeholders were actually new.
 */
export async function insertNoRecordStubs(
  supabase: SupabaseClient,
  stubs: ReadonlyArray<{ leader_id: number; meeting_date: string }>,
): Promise<{ inserted: number; errors: number }> {
  const out = { inserted: 0, errors: 0 };
  const unique = Array.from(new Map(stubs.map((s) => [keyOf(s.leader_id, s.meeting_date), s])).values());
  const syncedAt = new Date().toISOString();
  for (const chunk of chunks(unique)) {
    const { data, error } = await supabase
      .from('circle_meeting_occurrences')
      .upsert(
        chunk.map((s) => ({
          leader_id: s.leader_id,
          ccb_event_id: null,
          meeting_date: s.meeting_date,
          status: 'no_record',
          headcount: null,
          regular_count: null,
          visitor_count: null,
          source: 'ccb',
          raw_payload: null,
          synced_at: syncedAt,
        })),
        { onConflict: 'leader_id,meeting_date', ignoreDuplicates: true },
      )
      .select('id');
    if (error) {
      console.error('[meeting-occurrences] placeholder upsert failed:', error.message);
      out.errors += 1;
      continue;
    }
    // With ignoreDuplicates the select returns only rows actually inserted.
    out.inserted += data?.length ?? 0;
  }
  return out;
}
