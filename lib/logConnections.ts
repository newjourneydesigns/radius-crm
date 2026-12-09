import type { SupabaseClient } from '@supabase/supabase-js';
import { formatDateOnlyForDisplay } from './dateUtils';

/**
 * The browser-side "Log Connection" write, shared by the leader profile modal
 * and the global quick action. One call handles one leader or many: every
 * selected leader gets the same date, type and note, and each table is written
 * in a single batched request rather than one round-trip per leader.
 *
 * Per leader this saves, in order:
 *   1. a `connections` row (counts toward the Touchpoint Tracker)
 *   2. the matching line on the leader's notes timeline
 *   3. `last_check_in_date` (and `last_connection`, where that column exists),
 *      moved forward only, so a back-dated entry never makes a leader look less
 *      recently contacted. Same rule as the assistant's `mcp_log_connection`.
 */

export interface LogConnectionsInput {
  leaderIds: number[];
  /** YYYY-MM-DD, the day the connection happened (church time). */
  date: string;
  connectionTypeId: number;
  connectionTypeName: string;
  note?: string;
  /** Who logged it, shown on the notes timeline. */
  userId: string | null;
}

export class LogConnectionsError extends Error {
  constructor(message: string, readonly connectionsSaved: boolean) {
    super(message);
    this.name = 'LogConnectionsError';
  }
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function buildConnectionNote(date: string, connectionTypeName: string, note?: string): string {
  const detail = note?.trim();
  return `Connection on ${formatDateOnlyForDisplay(date)} via ${connectionTypeName}${detail ? `: ${detail}` : ''}`;
}

/** Positive integer ids, de-duplicated, in the order given. */
export function uniqueLeaderIds(ids: number[]): number[] {
  return Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)));
}

export async function logConnections(client: SupabaseClient, input: LogConnectionsInput): Promise<{ count: number }> {
  const leaderIds = uniqueLeaderIds(input.leaderIds);
  if (leaderIds.length === 0) throw new LogConnectionsError('Pick at least one leader.', false);
  if (!DATE_ONLY.test(input.date)) throw new LogConnectionsError('Pick a valid date.', false);

  const note = input.note?.trim() || null;

  const { error: connectionError } = await client.from('connections').insert(
    leaderIds.map((id) => ({
      circle_leader_id: id,
      date_of_connection: input.date,
      connection_type_id: input.connectionTypeId,
      note,
    })),
  );
  if (connectionError) {
    throw new LogConnectionsError('Failed to save the connection. Nothing was saved, so it is safe to try again.', false);
  }

  const noteContent = buildConnectionNote(input.date, input.connectionTypeName, note ?? undefined);
  const { error: noteError } = await client.from('notes').insert(
    leaderIds.map((id) => ({ circle_leader_id: id, content: noteContent, user_id: input.userId })),
  );
  if (noteError) {
    // The connections already exist, so retrying would double-count them.
    throw new LogConnectionsError(
      'The connection was saved, but its note could not be added to the timeline. Do not save again.',
      true,
    );
  }

  // Best effort, as before: the connection itself is already recorded. Updated
  // separately so a missing `last_connection` column can't block the other.
  for (const column of ['last_check_in_date', 'last_connection'] as const) {
    await client
      .from('circle_leaders')
      .update({ [column]: input.date })
      .in('id', leaderIds)
      .or(`${column}.is.null,${column}.lt.${input.date}`);
  }

  return { count: leaderIds.length };
}
