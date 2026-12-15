/**
 * Potential Leaders, all circles — the people showing early signs of leading
 * across every circle, for the filtered report page.
 *
 * GET  ?window=<3m|6m|12m>&campus=&acpd=&circleType=
 *   ACPD/admin only. Serves the saved report (lib/potentialLeadersOverview.ts),
 *   narrowed by campus, ACPD and circle type. Builds and saves it first only
 *   when there is no saved copy or it is more than a day and a half old.
 *
 * POST ?window=<3m|6m|12m>&campus=&acpd=&circleType=
 *   Rebuilds and saves the report now. ACPD/admin ("Refresh now"), or the
 *   nightly scheduled function with the CRON_SECRET bearer.
 *
 * Reads only what RADIUS already holds: no AI call and, unlike the per-circle
 * route, no CCB call. A circle with no cached roster is built from the people
 * CCB recorded at its meetings and flagged `rosterSource: 'attendance'`.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminAccess } from '../../../../lib/auth-middleware';
import { createServiceSupabaseClient } from '../../../../lib/server-supabase';
import { readOverviewSnapshot, refreshOverviewSnapshot } from '../../../../lib/potentialLeadersOverview';
import { narrowOverview, resolvePotentialLeadersWindow } from '../../../../lib/potentialLeaders';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function failure(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (/potential_leader_attendance/.test(message)) {
    // The function is missing: the migration has not been run in Supabase.
    return NextResponse.json(
      { error: 'This report needs a database update that has not been applied yet (migration 20261216090000_potential_leader_attendance).' },
      { status: 503 },
    );
  }
  console.error('[potential-leaders/overview] failed:', err);
  return NextResponse.json({ error: 'Failed to build the potential leaders report' }, { status: 500 });
}

function filtersOf(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return {
    campus: (params.get('campus') ?? '').trim(),
    acpd: (params.get('acpd') ?? '').trim(),
    circleType: (params.get('circleType') ?? '').trim(),
  };
}

export async function GET(request: NextRequest) {
  const { isAdmin, user, error: authError } = await verifyAdminAccess(request);
  if (!isAdmin) {
    return NextResponse.json({ error: authError || 'Admin access required' }, { status: user ? 403 : 401 });
  }

  const window = resolvePotentialLeadersWindow(request.nextUrl.searchParams.get('window'));
  try {
    const supabase = createServiceSupabaseClient({ noStore: true });
    const overview = (await readOverviewSnapshot(supabase, window)) ?? (await refreshOverviewSnapshot(supabase, window));
    return NextResponse.json(narrowOverview(overview, filtersOf(request)));
  } catch (err: unknown) {
    return failure(err);
  }
}

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const bearer = request.headers.get('authorization')?.replace('Bearer ', '');
  const isCron = !!cronSecret && bearer === cronSecret;
  if (!isCron) {
    const { isAdmin, user, error: authError } = await verifyAdminAccess(request);
    if (!isAdmin) {
      return NextResponse.json({ error: authError || 'Admin access required' }, { status: user ? 403 : 401 });
    }
  }

  const window = resolvePotentialLeadersWindow(request.nextUrl.searchParams.get('window'));
  try {
    const supabase = createServiceSupabaseClient({ noStore: true });
    const overview = await refreshOverviewSnapshot(supabase, window);
    if (isCron) {
      return NextResponse.json({ window: window.key, circles: overview.circles.length, generatedAt: overview.generatedAt });
    }
    return NextResponse.json(narrowOverview(overview, filtersOf(request)));
  } catch (err: unknown) {
    return failure(err);
  }
}
