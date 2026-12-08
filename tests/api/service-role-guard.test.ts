import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard rail: every API route that uses the Supabase service role key (which
 * bypasses row-level security) must check who is calling. This is a static
 * scan, so it can't prove a check is correct; it catches a new route that
 * forgot one entirely.
 */

const ROOT = join(__dirname, '..', '..');
const API_DIR = join(ROOT, 'app', 'api');

const USES_SERVICE_ROLE = /SUPABASE_SERVICE_ROLE_KEY|createServiceSupabaseClient/;

// Anything that identifies or authorises the caller.
const AUTH_MARKERS = [
  /getUserFromAuthHeader/,
  /getRequestUserClient/,
  /verifyAdminAccess/,
  /getSessionLeader/,
  /CRON_SECRET/,
  /auth\.getUser\(/,
  /require[A-Z]\w*\(/,
  /getSession[A-Z]\w*\(/,
  /verify[A-Z]\w*(Token|Session|Auth|Access)\w*\(/,
  /NODE_ENV/, // development-only routes 404 in production
];

// Routes that are meant to be reachable without a Radius sign-in. Each one
// authorises the caller some other way; say how when you add to this list.
const INTENTIONALLY_PUBLIC: Record<string, string> = {
  'boards/calendar/ics/route.ts': 'calendar feed authorised by its secret per-user token in the URL',
  'forms/public/[slug]/route.ts': 'reads a published public form by slug',
  'forms/submit/route.ts': 'public form submission, rate-limited per IP',
  'forms/upload-screenshot/route.ts': 'public form screenshot upload, rate-limited per IP',
  'circle-leader-toolkit/auth/request-code/route.ts': 'leader sign-in: sends a one-time code',
  'circle-leader-toolkit/auth/verify-code/route.ts': 'leader sign-in: checks a one-time code',
  'teams-toolkit/auth/request-code/route.ts': 'team leader sign-in: sends a one-time code',
  'teams-toolkit/auth/verify-code/route.ts': 'team leader sign-in: checks a one-time code',
  'student-toolkit/auth/request-code/route.ts': 'student leader sign-in: sends a one-time code',
  'student-toolkit/auth/verify-code/route.ts': 'student leader sign-in: checks a one-time code',
};

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return routeFiles(path);
    return name === 'route.ts' ? [path] : [];
  });
}

const serviceRoleRoutes = routeFiles(API_DIR)
  .filter((file) => USES_SERVICE_ROLE.test(readFileSync(file, 'utf8')))
  .map((file) => relative(API_DIR, file).split('\\').join('/'));

describe('service-role API routes', () => {
  it('finds routes to check', () => {
    expect(serviceRoleRoutes.length).toBeGreaterThan(50);
  });

  it('each checks the caller or is listed as intentionally public', () => {
    const unguarded = serviceRoleRoutes.filter((route) => {
      if (route in INTENTIONALLY_PUBLIC) return false;
      const source = readFileSync(join(API_DIR, route), 'utf8');
      return !AUTH_MARKERS.some((marker) => marker.test(source));
    });
    expect(unguarded, 'service-role route with no auth check; add one or list it in INTENTIONALLY_PUBLIC').toEqual([]);
  });

  it('has no stale entries in the public list', () => {
    const stale = Object.keys(INTENTIONALLY_PUBLIC).filter((route) => !serviceRoleRoutes.includes(route));
    expect(stale).toEqual([]);
  });
});
