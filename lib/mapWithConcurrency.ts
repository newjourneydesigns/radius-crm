/**
 * Run `fn` over `items` with at most `limit` calls in flight, preserving input
 * order in the result. Use it instead of `Promise.all(items.map(...))` when each
 * call hits the database or an outside service, so a 300-item list doesn't open
 * 300 connections at once.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}
