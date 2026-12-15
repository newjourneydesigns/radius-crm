import { describe, expect, it } from 'vitest';
import { mapWithConcurrency } from '../../lib/mapWithConcurrency';

describe('mapWithConcurrency', () => {
  it('never runs more than the limit at once and keeps input order', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapWithConcurrency(Array.from({ length: 25 }, (_, i) => i), 4, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 1));
      inFlight--;
      return n * 2;
    });
    expect(peak).toBe(4);
    expect(out).toEqual(Array.from({ length: 25 }, (_, i) => i * 2));
  });

  it('handles an empty list', async () => {
    expect(await mapWithConcurrency([], 10, async (n) => n)).toEqual([]);
  });
});
