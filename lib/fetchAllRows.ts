// PostgREST caps every response at `max-rows` (1000 on this project) no matter
// what `.limit()` asks for, and it does so silently: a 2,400-row read comes
// back as 1,000 rows with no error. Any read that can grow past that must page.
//
// Pages are only stable when the query has a deterministic order, so always end
// the chain with a unique tiebreaker (usually `.order('id')`) before `.range()`.
// Without one, Postgres may return rows in a different order per request and
// pages can overlap or skip rows.
//
//   const rows = await fetchAllRows((from, to) =>
//     supabase.from('notes').select('*').eq('circle_leader_id', id)
//       .order('created_at').order('id').range(from, to));

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export const SUPABASE_MAX_ROWS = 1000;

export interface FetchAllRowsOptions {
  /** Rows to request per page. Must not exceed the server's max-rows. */
  pageSize?: number;
  /** Stop after this many rows (a safety ceiling for unbounded logs). */
  maxRows?: number;
}

export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  options: number | FetchAllRowsOptions = {},
): Promise<T[]> {
  const { pageSize = SUPABASE_MAX_ROWS, maxRows = Infinity } =
    typeof options === 'number' ? { pageSize: options } : options;
  const all: T[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const to = Math.min(from + pageSize, maxRows) - 1;
    const { data, error } = await page(from, to);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < to - from + 1) break;
  }
  return all;
}

/**
 * Read every row matching `.in(column, ids)` for a long id list.
 *
 * Long `.in()` lists are split into chunks so the request URL stays well under
 * proxy limits, and each chunk is paged with `fetchAllRows` because one chunk
 * can still match more than max-rows (e.g. 200 meetings x 10 attendees).
 *
 *   const rows = await fetchAllRowsIn(cardIds, (chunk, from, to) =>
 *     supabase.from('card_checklists').select('*').in('card_id', chunk)
 *       .order('id').range(from, to));
 */
export async function fetchAllRowsIn<T, K extends string | number>(
  ids: readonly K[],
  page: (chunk: K[], from: number, to: number) => PromiseLike<PageResult<T>>,
  { chunkSize = 200, pageSize = SUPABASE_MAX_ROWS }: { chunkSize?: number; pageSize?: number } = {},
): Promise<T[]> {
  const unique = Array.from(new Set(ids));
  const out: T[] = [];
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    out.push(...(await fetchAllRows<T>((from, to) => page(chunk, from, to), { pageSize })));
  }
  return out;
}
