import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildConnectionNote, logConnections, LogConnectionsError, uniqueLeaderIds } from '../../lib/logConnections';

type Call = { table: string; op: string; payload: unknown; filters: string[] };

/** Records each chained call; `failOn` makes that table's insert return an error. */
function recordingClient(failOn?: string) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, op: '', payload: null, filters: [] };
      calls.push(call);
      const chain = {
        insert(payload: unknown) { call.op = 'insert'; call.payload = payload; return chain; },
        update(payload: unknown) { call.op = 'update'; call.payload = payload; return chain; },
        in(col: string, vals: unknown[]) { call.filters.push(`${col} in ${JSON.stringify(vals)}`); return chain; },
        or(expr: string) { call.filters.push(`or ${expr}`); return chain; },
        then(resolve: (v: { error: unknown }) => unknown) {
          return Promise.resolve({ error: failOn === table && call.op === 'insert' ? { message: 'boom' } : null }).then(resolve);
        },
      };
      return chain;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const base = { date: '2026-12-09', connectionTypeId: 3, connectionTypeName: 'Text', note: '  Prayed together ', userId: 'u1' };

describe('logConnections', () => {
  it('writes one batched insert per table for several leaders', async () => {
    const { client, calls } = recordingClient();
    const { count } = await logConnections(client, { ...base, leaderIds: [5, 7, 5] });

    expect(count).toBe(2);
    const [connections, notes] = calls;
    expect(connections).toMatchObject({ table: 'connections', op: 'insert' });
    expect(connections.payload).toEqual([
      { circle_leader_id: 5, date_of_connection: '2026-12-09', connection_type_id: 3, note: 'Prayed together' },
      { circle_leader_id: 7, date_of_connection: '2026-12-09', connection_type_id: 3, note: 'Prayed together' },
    ]);
    expect(notes).toMatchObject({ table: 'notes', op: 'insert' });
    expect((notes.payload as unknown[]).length).toBe(2);
  });

  it('only moves last check-in dates forward', async () => {
    const { client, calls } = recordingClient();
    await logConnections(client, { ...base, leaderIds: [5, 7] });

    const updates = calls.filter(c => c.op === 'update');
    expect(updates.map(u => u.payload)).toEqual([{ last_check_in_date: '2026-12-09' }, { last_connection: '2026-12-09' }]);
    expect(updates[0].filters).toEqual(['id in [5,7]', 'or last_check_in_date.is.null,last_check_in_date.lt.2026-12-09']);
  });

  it('stops before notes when the connections insert fails', async () => {
    const { client, calls } = recordingClient('connections');
    const err = await logConnections(client, { ...base, leaderIds: [5] }).catch(e => e);

    expect(err).toBeInstanceOf(LogConnectionsError);
    expect(err.connectionsSaved).toBe(false);
    expect(calls.map(c => c.table)).toEqual(['connections']);
  });

  it('flags that connections were saved when the notes insert fails', async () => {
    const { client } = recordingClient('notes');
    const err = await logConnections(client, { ...base, leaderIds: [5] }).catch(e => e);
    expect(err.connectionsSaved).toBe(true);
  });

  it('rejects an empty selection or a bad date without writing', async () => {
    const { client, calls } = recordingClient();
    await expect(logConnections(client, { ...base, leaderIds: [] })).rejects.toThrow(LogConnectionsError);
    await expect(logConnections(client, { ...base, date: '12/09/2026', leaderIds: [1] })).rejects.toThrow(LogConnectionsError);
    expect(calls).toHaveLength(0);
  });
});

describe('helpers', () => {
  it('builds the timeline note the same way as before', () => {
    expect(buildConnectionNote('2026-12-09', 'Text', ' hi ')).toMatch(/^Connection on .+ via Text: hi$/);
    expect(buildConnectionNote('2026-12-09', 'Text')).toMatch(/via Text$/);
  });

  it('drops duplicates and invalid ids', () => {
    expect(uniqueLeaderIds([3, 3, 0, -1, 4, NaN])).toEqual([3, 4]);
  });
});
