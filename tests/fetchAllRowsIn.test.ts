import { describe, expect, it } from 'vitest';
import { fetchAllRows, fetchAllRowsIn } from '../lib/fetchAllRows';

const CAP = 1000;
const capped = <T>(rows: T[], from: number, to: number) => ({
  data: rows.slice(from, Math.min(to + 1, from + CAP)),
  error: null,
});

describe('fetchAllRows maxRows', () => {
  it('stops at the ceiling and never asks past it', async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({ id: i }));
    const calls: Array<[number, number]> = [];
    const out = await fetchAllRows(async (from, to) => {
      calls.push([from, to]);
      return capped(rows, from, to);
    }, { maxRows: 1500 });
    expect(out).toHaveLength(1500);
    expect(calls).toEqual([[0, 999], [1000, 1499]]);
  });
});

describe('fetchAllRowsIn', () => {
  // 450 parents x ~5 children = 2,345 rows, so a single chunk of 200 parents
  // already matches more than the cap.
  const children = Array.from({ length: 2345 }, (_, i) => ({ id: i, parent: i % 450 }));

  it('chunks the id list and pages every chunk', async () => {
    const chunks: number[][] = [];
    const out = await fetchAllRowsIn(
      Array.from({ length: 450 }, (_, i) => i),
      async (chunk, from, to) => {
        if (from === 0) chunks.push(chunk);
        const set = new Set(chunk);
        return capped(children.filter((c) => set.has(c.parent)), from, to);
      }
    );
    expect(out).toHaveLength(2345);
    expect(new Set(out.map((r) => r.id)).size).toBe(2345);
    expect(chunks.map((c) => c.length)).toEqual([200, 200, 50]);
  });

  it('dedupes ids and makes no request for an empty list', async () => {
    let calls = 0;
    const page = async (chunk: number[]) => {
      calls++;
      return { data: chunk.map((id) => ({ id })), error: null };
    };
    expect(await fetchAllRowsIn([], page)).toEqual([]);
    expect(calls).toBe(0);
    expect(await fetchAllRowsIn([1, 1, 2], page)).toEqual([{ id: 1 }, { id: 2 }]);
  });
});
