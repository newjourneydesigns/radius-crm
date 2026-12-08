import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabaseClient, fakeDb, resetFakeDb, signInAs, apiRequest } from '../helpers/fakeSupabase';

vi.mock('@supabase/supabase-js', () => ({ createClient: () => createFakeSupabaseClient() }));

const { verifyAdminAccess } = await import('../../lib/auth-middleware');
const { getUserFromAuthHeader } = await import('../../lib/server-supabase');

// The helpers only read headers, so a plain Request stands in for NextRequest.
const asNext = (r: Request) => r as unknown as Parameters<typeof verifyAdminAccess>[0];

beforeEach(resetFakeDb);

describe('verifyAdminAccess', () => {
  it('rejects a request with no token', async () => {
    const result = await verifyAdminAccess(asNext(apiRequest('/api/x')));
    expect(result).toMatchObject({ isAdmin: false, user: null });
  });

  it('rejects a token Supabase does not recognise', async () => {
    const result = await verifyAdminAccess(asNext(apiRequest('/api/x', { token: 'forged' })));
    expect(result).toMatchObject({ isAdmin: false, user: null, error: 'Invalid or expired token' });
  });

  it.each(['ACPD', 'admin'])('accepts the %s role', async (role) => {
    const token = signInAs(role);
    const result = await verifyAdminAccess(asNext(apiRequest('/api/x', { token })));
    expect(result.isAdmin).toBe(true);
    expect(result.user).toMatchObject({ id: `user-${role.toLowerCase()}` });
  });

  it.each(['Viewer', 'viewer', 'acpd', ''])('refuses the %j role', async (role) => {
    const token = signInAs(role, 'someone');
    const result = await verifyAdminAccess(asNext(apiRequest('/api/x', { token })));
    expect(result).toMatchObject({ isAdmin: false, error: 'Admin access required' });
  });

  it('refuses a signed-in user with no profile row', async () => {
    fakeDb.tokens.set('orphan', { id: 'orphan' });
    const result = await verifyAdminAccess(asNext(apiRequest('/api/x', { token: 'orphan' })));
    expect(result).toMatchObject({ isAdmin: false, error: 'Unable to verify user permissions' });
  });
});

describe('getUserFromAuthHeader', () => {
  it('returns null without a bearer token', async () => {
    expect(await getUserFromAuthHeader(apiRequest('/api/x'))).toBeNull();
  });

  it('returns null for an invalid token', async () => {
    expect(await getUserFromAuthHeader(apiRequest('/api/x', { token: 'forged' }))).toBeNull();
  });

  it('returns the user for a valid token, case-insensitive scheme', async () => {
    const token = signInAs('Viewer', 'v1');
    const req = new Request('http://localhost/api/x', { headers: { authorization: `bearer ${token}` } });
    expect(await getUserFromAuthHeader(req)).toMatchObject({ id: 'v1' });
  });
});
