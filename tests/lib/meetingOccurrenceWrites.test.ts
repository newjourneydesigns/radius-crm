import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  dedupeOccurrenceWrites,
  writeOccurrencesWithAttendees,
  type OccurrenceWithAttendees,
} from '../../lib/meetingOccurrenceWrites';

const occ = (leader_id: number, meeting_date: string, headcount: number | null = null) => ({
  leader_id,
  meeting_date,
  ccb_event_id: null,
  status: 'met' as const,
  headcount,
  regular_count: null,
  visitor_count: null,
  source: 'ccb' as const,
  raw_payload: null,
});
const person = (id: string) => ({ ccb_individual_id: id, name: id, attendance_type: 'regular' });

/** Records every call; upserts hand back an id per row, like PostgREST. */
function recordingClient(opts: { failDelete?: boolean } = {}) {
  const calls: Array<{ table: string; op: string; payload: unknown }> = [];
  let nextId = 1;
  const client = {
    from(table: string) {
      return {
        upsert(rows: Array<Record<string, unknown>>) {
          calls.push({ table, op: 'upsert', payload: rows });
          const data = rows.map((r) => ({ id: `occ-${nextId++}`, leader_id: r.leader_id, meeting_date: r.meeting_date }));
          return { select: async () => ({ data, error: null }) };
        },
        delete() {
          return {
            in: async (_col: string, ids: unknown[]) => {
              calls.push({ table, op: 'delete', payload: ids });
              return { error: opts.failDelete ? { message: 'boom' } : null };
            },
          };
        },
        async insert(rows: unknown[]) {
          calls.push({ table, op: 'insert', payload: rows });
          return { error: null };
        },
      };
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('dedupeOccurrenceWrites', () => {
  it('keeps the last record per leader/date and the last non-empty attendee list', () => {
    const writes: OccurrenceWithAttendees[] = [
      { occurrence: occ(1, '2026-12-01', 5), attendees: [person('a')] },
      { occurrence: occ(1, '2026-12-01', 7), attendees: [] },
      { occurrence: occ(2, '2026-12-01', 3), attendees: [person('b')] },
    ];
    const out = dedupeOccurrenceWrites(writes);
    expect(out).toHaveLength(2);
    expect(out[0].occurrence.headcount).toBe(7);
    expect(out[0].attendees).toEqual([person('a')]);
  });
});

describe('writeOccurrencesWithAttendees', () => {
  it('writes many meetings in one upsert, one delete and one insert', async () => {
    const { client, calls } = recordingClient();
    const writes: OccurrenceWithAttendees[] = Array.from({ length: 40 }, (_, i) => ({
      occurrence: occ(i, '2026-12-01'),
      attendees: i % 2 === 0 ? [person(`p${i}`), person(`q${i}`)] : [],
    }));

    const result = await writeOccurrencesWithAttendees(client, writes);

    expect(result).toEqual({ synced: 40, errors: 0, attendeeErrors: 0 });
    expect(calls.map((c) => c.op)).toEqual(['upsert', 'delete', 'insert']);
    // Only meetings that reported attendees have theirs replaced.
    expect(calls[1].payload).toHaveLength(20);
    expect(calls[2].payload).toHaveLength(40);
  });

  it('skips the insert when the delete fails, so attendees are never doubled', async () => {
    const { client, calls } = recordingClient({ failDelete: true });
    const result = await writeOccurrencesWithAttendees(client, [
      { occurrence: occ(1, '2026-12-01'), attendees: [person('a')] },
    ]);
    expect(result.attendeeErrors).toBe(1);
    expect(calls.some((c) => c.op === 'insert')).toBe(false);
  });
});
