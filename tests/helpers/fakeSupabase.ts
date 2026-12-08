/**
 * A tiny in-memory stand-in for the Supabase JS client, enough to drive the
 * auth checks in API routes: `auth.getUser(token)` and simple
 * `from(table).select().eq().single()` style reads, plus recorded writes.
 *
 * Use with:
 *   vi.mock('@supabase/supabase-js', () => ({ createClient: () => createFakeSupabaseClient() }));
 */

type Row = Record<string, unknown>;

export const fakeDb = {
  /** access token → user returned by auth.getUser */
  tokens: new Map<string, { id: string; email?: string }>(),
  /** table name → rows returned by reads */
  tables: {} as Record<string, Row[]>,
  /** every insert/update/delete/upsert a route attempted */
  writes: [] as Array<{ table: string; op: string; payload: unknown }>,
};

export function resetFakeDb() {
  fakeDb.tokens.clear();
  fakeDb.tables = {};
  fakeDb.writes = [];
}

/** Register a signed-in user whose `users.role` is `role`. Returns their token. */
export function signInAs(role: string, id = `user-${role.toLowerCase()}`): string {
  const token = `token-${id}`;
  fakeDb.tokens.set(token, { id, email: `${id}@example.com` });
  fakeDb.tables.users = [...(fakeDb.tables.users || []).filter((u) => u.id !== id), { id, role }];
  return token;
}

type Filter = (row: Row) => boolean;

class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private filters: Filter[] = [];
  private mode: 'many' | 'single' | 'maybeSingle' = 'many';

  constructor(private table: string) {}

  select() { return this; }
  order() { return this; }
  limit() { return this; }
  range() { return this; }
  not() { return this; }
  gte() { return this; }
  lte() { return this; }
  ilike() { return this; }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }

  insert(payload: unknown) { return this.write('insert', payload); }
  update(payload: unknown) { return this.write('update', payload); }
  upsert(payload: unknown) { return this.write('upsert', payload); }
  delete() { return this.write('delete', null); }

  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybeSingle'; return this; }

  private write(op: string, payload: unknown) {
    fakeDb.writes.push({ table: this.table, op, payload });
    return this;
  }

  private result() {
    const rows = (fakeDb.tables[this.table] || []).filter((row) => this.filters.every((f) => f(row)));
    if (this.mode === 'many') return { data: rows, error: null };
    if (rows.length === 0) {
      return this.mode === 'single'
        ? { data: null, error: { message: 'No rows found', code: 'PGRST116' } }
        : { data: null, error: null };
    }
    return { data: rows[0], error: null };
  }

  then<T1 = { data: unknown; error: unknown }, T2 = never>(
    onfulfilled?: ((value: { data: unknown; error: unknown }) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve(this.result()).then(onfulfilled, onrejected);
  }
}

export function createFakeSupabaseClient() {
  return {
    auth: {
      async getUser(token?: string) {
        const user = token ? fakeDb.tokens.get(token) : undefined;
        return user
          ? { data: { user }, error: null }
          : { data: { user: null }, error: { message: 'Invalid JWT' } };
      },
      async getSession() {
        return { data: { session: null }, error: null };
      },
    },
    from(table: string) {
      return new FakeQuery(table);
    },
  };
}

/** Build a request the way the browser sends it to an API route. */
export function apiRequest(
  url: string,
  { method = 'GET', token, body }: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  // NextRequest is a subclass of Request; routes only use the Request surface here.
  return new Request(`http://localhost${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
