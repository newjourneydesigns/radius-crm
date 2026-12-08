import { beforeEach, describe, expect, it, vi } from 'vitest';

// Every Supabase client the routes build is a stub: auth.getUser() accepts only
// VALID_TOKEN, and any table query fails the test, so a route that touches the
// database before checking the caller is caught.
const VALID_TOKEN = 'valid-token';
const queried: string[] = [];

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async (token?: string) =>
        token === VALID_TOKEN
          ? { data: { user: { id: 'user-1' } }, error: null }
          : { data: { user: null }, error: { message: 'invalid' } },
    },
    from: (table: string) => {
      queried.push(table);
      throw new Error(`unexpected query on ${table}`);
    },
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';

function req(method: string, url: string, token?: string, body?: unknown) {
  const { NextRequest } = require('next/server');
  return new NextRequest(`https://radius.test${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

type Handler = (r: any, ctx?: any) => Promise<Response>;

const signedInRoutes: Array<[string, string, () => Promise<unknown>, string, unknown?]> = [
  ['PATCH', '/api/circle-leaders', () => import('../app/api/circle-leaders/route'), 'PATCH', { leaderIds: [1], field: 'status', value: 'active' }],
  ['GET', '/api/circle-leaders', () => import('../app/api/circle-leaders/route'), 'GET'],
  ['PATCH', '/api/circle-leaders/1', () => import('../app/api/circle-leaders/[id]/route'), 'PATCH', { day: 'Monday' }],
  ['POST', '/api/ccb/pull-week-summaries', () => import('../app/api/ccb/pull-week-summaries/route'), 'POST', {}],
  ['POST', '/api/ccb/auto-update-summaries', () => import('../app/api/ccb/auto-update-summaries/route'), 'POST', {}],
  ['GET', '/api/scorecard', () => import('../app/api/scorecard/route'), 'GET'],
  ['POST', '/api/scorecard', () => import('../app/api/scorecard/route'), 'POST', {}],
  ['GET', '/api/acpd-tracking', () => import('../app/api/acpd-tracking/route'), 'GET'],
  ['PATCH', '/api/acpd-tracking?type=encourage&id=1', () => import('../app/api/acpd-tracking/route'), 'PATCH', {}],
  ['GET', '/api/evaluations', () => import('../app/api/evaluations/route'), 'GET'],
  ['GET', '/api/scorecard-questions', () => import('../app/api/scorecard-questions/route'), 'GET'],
  ['DELETE', '/api/scorecard-questions?id=1', () => import('../app/api/scorecard-questions/route'), 'DELETE'],
];

const adminRoutes: Array<[string, string, () => Promise<unknown>, string]> = [
  ['POST', '/api/ccb/sync-custom-field-definitions', () => import('../app/api/ccb/sync-custom-field-definitions/route'), 'POST'],
  ['GET', '/api/ccb/discover-events', () => import('../app/api/ccb/discover-events/route'), 'GET'],
];

beforeEach(() => {
  queried.length = 0;
});

describe('routes that require a signed-in user', () => {
  it.each(signedInRoutes)('%s %s rejects a caller with no token', async (method, url, load, exportName, body) => {
    const mod = (await load()) as Record<string, Handler>;
    const res = await mod[exportName](req(method, url, undefined, body), { params: { id: '1' } });
    expect(res.status).toBe(401);
    expect(queried).toEqual([]);
  });

  it.each(signedInRoutes)('%s %s rejects an invalid token', async (method, url, load, exportName, body) => {
    const mod = (await load()) as Record<string, Handler>;
    const res = await mod[exportName](req(method, url, 'forged', body), { params: { id: '1' } });
    expect(res.status).toBe(401);
    expect(queried).toEqual([]);
  });
});

describe('routes that require an admin', () => {
  it.each(adminRoutes)('%s %s rejects a caller with no token', async (method, url, load, exportName) => {
    const mod = (await load()) as Record<string, Handler>;
    const res = await mod[exportName](req(method, url));
    expect(res.status).toBe(403);
    expect(queried).toEqual([]);
  });
});

describe('development-only CCB test route', () => {
  it('404s outside development', async () => {
    const mod = await import('../app/api/ccb/test-event-summary/route');
    const res = await mod.GET(new Request('https://radius.test/api/ccb/test-event-summary'));
    expect(res.status).toBe(404);
  });
});
