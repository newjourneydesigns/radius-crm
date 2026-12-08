import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabaseClient, fakeDb, resetFakeDb, signInAs, apiRequest } from '../helpers/fakeSupabase';

vi.mock('@supabase/supabase-js', () => ({ createClient: () => createFakeSupabaseClient() }));

type Handler = (req: never) => Promise<Response>;
const call = (handler: unknown, req: Request) => (handler as Handler)(req as never);

beforeEach(resetFakeDb);

// Writes that change data for everyone are admin-only. A signed-in viewer must be
// turned away before the route writes anything.
const adminWrites: Array<[string, () => Promise<Record<string, unknown>>, string, string, unknown]> = [
  ['POST /api/circle-leaders', () => import('../../app/api/circle-leaders/route'), 'POST', '/api/circle-leaders', { name: 'New Leader' }],
  ['POST /api/ccb/create-note', () => import('../../app/api/ccb/create-note/route'), 'POST', '/api/ccb/create-note', { leaderId: 1, noteContent: 'hi' }],
  ['POST /api/ccb/sync-custom-field-definitions', () => import('../../app/api/ccb/sync-custom-field-definitions/route'), 'POST', '/api/ccb/sync-custom-field-definitions', {}],
];

describe('admin-only writes', () => {
  it.each(adminWrites)('%s refuses a signed-in viewer', async (_name, load, method, url, body) => {
    const mod = await load();
    const token = signInAs('Viewer');
    const res = await call(mod[method], apiRequest(url, { method, token, body }));
    expect(res.status).toBe(403);
    expect(fakeDb.writes).toEqual([]);
  });

  it.each(adminWrites)('%s refuses a caller with no token', async (_name, load, method, url, body) => {
    const mod = await load();
    const res = await call(mod[method], apiRequest(url, { method, body }));
    expect(res.status).toBe(403);
    expect(fakeDb.writes).toEqual([]);
  });
});

describe('POST /api/circle-leaders as an admin', () => {
  it('gets past the auth check and validates the body', async () => {
    const { POST } = await import('../../app/api/circle-leaders/route');
    const token = signInAs('ACPD');
    const res = await call(POST, apiRequest('/api/circle-leaders', { method: 'POST', token, body: { name: '  ' } }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Name is required' });
  });
});

describe('PATCH /api/circle-leaders (mass update)', () => {
  it('rejects a field outside the allow-list', async () => {
    const { PATCH } = await import('../../app/api/circle-leaders/route');
    const token = signInAs('ACPD');
    const res = await call(
      PATCH,
      apiRequest('/api/circle-leaders', { method: 'PATCH', token, body: { leaderIds: [1], field: 'email', value: 'x@y.z' } }),
    );
    expect(res.status).toBe(400);
    expect(fakeDb.writes).toEqual([]);
  });

  it('rejects an unknown status value', async () => {
    const { PATCH } = await import('../../app/api/circle-leaders/route');
    const token = signInAs('ACPD');
    const res = await call(
      PATCH,
      apiRequest('/api/circle-leaders', { method: 'PATCH', token, body: { leaderIds: [1], field: 'status', value: 'deleted' } }),
    );
    expect(res.status).toBe(400);
    expect(fakeDb.writes).toEqual([]);
  });
});
