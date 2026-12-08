import { describe, expect, it } from 'vitest';
import { fetchAllRows } from '../lib/campaigns/fetchAllRows';

function pagedSource(total: number, cap = 1000) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: Array<[number, number]> = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    return { data: rows.slice(from, Math.min(to + 1, from + cap)), error: null };
  };
  return { page, calls };
}

describe('fetchAllRows', () => {
  it('reads every row past the 1000-row cap', async () => {
    const { page, calls } = pagedSource(2500);
    const rows = await fetchAllRows(page);
    expect(rows).toHaveLength(2500);
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('stops after one request when the first page is short', async () => {
    const { page, calls } = pagedSource(10);
    expect(await fetchAllRows(page)).toHaveLength(10);
    expect(calls).toHaveLength(1);
  });

  it('makes one extra request when the total is an exact multiple of the page size', async () => {
    const { page, calls } = pagedSource(2000);
    expect(await fetchAllRows(page)).toHaveLength(2000);
    expect(calls).toHaveLength(3);
  });

  it('throws on a query error', async () => {
    await expect(
      fetchAllRows(async () => ({ data: null, error: { message: 'boom' } }))
    ).rejects.toThrow('boom');
  });
});
