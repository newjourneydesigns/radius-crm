import { NextRequest, NextResponse } from 'next/server';
import { DateTime } from 'luxon';
import { requireRadiusAdmin } from '../../../../../lib/auth-middleware';
import { createServiceSupabaseClient, getUserFromAuthHeader } from '../../../../../lib/server-supabase';
import { createCCBClient } from '../../../../../lib/ccb/ccb-client';
import { getCCBRequestContext } from '../../../../../lib/ccb/ccb-api-gateway';
import { normalizePhone } from '../../../../../lib/phoneUtils';
import { fetchAllRowsIn } from '../../../../../lib/fetchAllRows';

export const dynamic = 'force-dynamic';

const LOOKUP_RECHECK_DAYS = 7;

// POST /api/campaigns/[id]/enrich-phones
// For campaign people still missing a phone number, first reuses any number
// RADIUS already has for them, then fetches the rest's individual profile from
// CCB one-by-one with throttling (300ms between calls) to stay
// well under the 40 req/60s circuit breaker cap. Called by the client after
// reconcile completes — runs serially so it doesn't burst the CCB rate limit.
//
// The profile also carries a birthday, so we store that in the same write. It
// costs nothing extra here and feeds the under-18 gate on the campaign's send
// paths.
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await requireRadiusAdmin(req);
  if (denied) return denied;

  const user = await getUserFromAuthHeader(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createServiceSupabaseClient();

  // Confirm campaign exists and user has access
  const { data: campaign } = await supabase
    .from('follow_up_campaigns')
    .select('id')
    .eq('id', params.id)
    .single();

  if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });

  // Find people in this campaign who are missing both phone fields
  const { data: missing } = await supabase
    .from('follow_up_campaign_people')
    .select('id, ccb_individual_id, first_name, last_name, birthdate')
    .eq('campaign_id', params.id)
    .is('phone', null)
    .is('mobile_phone', null)
    .not('ccb_individual_id', 'is', null);

  if (!missing || missing.length === 0) {
    return NextResponse.json({ enriched: 0 });
  }

  let enriched = 0;

  // Fill what we can from numbers RADIUS already holds before spending CCB
  // calls: the same person in another campaign, or on a cached circle roster.
  // Reconcile has already tried CCB v2's per-group roster, so anyone still
  // missing here is someone that call couldn't fill; the only CCB source
  // left is their individual profile, one call each, which is slow (300ms
  // apart) and counts against CCB's rate limit on every Reconcile click.
  const ids = Array.from(new Set(missing.map((p) => String(p.ccb_individual_id))));
  type KnownRow = { ccb_individual_id: string | number | null; phone: string | null; mobile_phone: string | null; birthdate?: string | null };
  const known = new Map<string, { phone: string | null; mobile_phone: string | null }>();
  const knownBirthdate = new Map<string, string>();
  const remember = (rows: KnownRow[]) => {
    for (const row of rows) {
      if (row.ccb_individual_id == null) continue;
      const key = String(row.ccb_individual_id);
      if (row.birthdate && !knownBirthdate.has(key)) knownBirthdate.set(key, row.birthdate);
      const phone = normalizePhone(row.phone || '') || null;
      const mobile = normalizePhone(row.mobile_phone || '') || null;
      if ((!phone && !mobile) || known.has(key)) continue;
      known.set(key, { phone, mobile_phone: mobile });
    }
  };
  try {
    const [otherCampaigns, rosters] = await Promise.all([
      fetchAllRowsIn(ids, (chunk, from, to) =>
        supabase
          .from('follow_up_campaign_people')
          .select('id, ccb_individual_id, phone, mobile_phone, birthdate')
          .in('ccb_individual_id', chunk)
          .or('phone.not.is.null,mobile_phone.not.is.null')
          .order('id')
          .range(from, to)),
      fetchAllRowsIn(ids, (chunk, from, to) =>
        supabase
          .from('circle_roster_cache')
          .select('id, ccb_individual_id, phone, mobile_phone')
          .in('ccb_individual_id', chunk)
          .or('phone.not.is.null,mobile_phone.not.is.null')
          .order('id')
          .range(from, to)),
    ]);
    remember(otherCampaigns as KnownRow[]);
    remember(rosters as KnownRow[]);
  } catch (err) {
    // Only a shortcut: on failure everyone falls through to CCB as before.
    console.warn('[enrich-phones] local phone lookup failed:', err instanceof Error ? err.message : err);
  }

  // The CCB profile also supplies the birthday behind the under-18 send gate,
  // so a person whose phone was found here still goes to CCB if we have no
  // birthday for them from any source.
  const needCcb: typeof missing = [];
  const filledLocally = new Set<string>();
  for (const person of missing) {
    const key = String(person.ccb_individual_id);
    const local = known.get(key);
    const birthdate = person.birthdate || knownBirthdate.get(key) || null;
    if (local) {
      const update: Record<string, string | null> = { ...local };
      if (birthdate && !person.birthdate) update.birthdate = birthdate;
      const { error } = await supabase
        .from('follow_up_campaign_people')
        .update(update)
        .eq('id', person.id);
      if (!error) {
        enriched++;
        filledLocally.add(person.id);
      }
    }
    if (!local || !birthdate) needCcb.push(person);
  }
  const fromRadius = enriched;

  // Skip anyone CCB was already asked about recently: if their profile had no
  // phone then, it almost certainly still doesn't. Read separately so the route
  // keeps working, without the skip, until the phone_lookup_at migration runs.
  let canStamp = true;
  const recentlyChecked = new Set<string>();
  if (needCcb.length > 0) {
    const since = DateTime.now().minus({ days: LOOKUP_RECHECK_DAYS }).toUTC().toISO()!;
    try {
      const checked = await fetchAllRowsIn(needCcb.map((p) => String(p.id)), (chunk, from, to) =>
        supabase
          .from('follow_up_campaign_people')
          .select('id')
          .in('id', chunk)
          .gte('phone_lookup_at', since)
          .order('id')
          .range(from, to));
      for (const row of checked as Array<{ id: string | number }>) recentlyChecked.add(String(row.id));
    } catch (err) {
      canStamp = false;
      console.warn('[enrich-phones] phone_lookup_at unavailable, checking everyone:', err instanceof Error ? err.message : err);
    }
  }
  const toFetch = needCcb.filter((p) => !recentlyChecked.has(String(p.id)));

  if (toFetch.length === 0) {
    return NextResponse.json({ enriched, total: missing.length, fromRadius, fromCcb: 0, skippedRecent: recentlyChecked.size });
  }

  const ctx = await getCCBRequestContext(req, {
    module: 'Follow-Up Campaigns',
    action: 'Enrich Phones',
    direction: 'pull',
  });
  const ccb = createCCBClient(ctx);

  for (const person of toFetch) {
    if (!person.ccb_individual_id) continue;

    try {
      const profile = await ccb.getIndividualProfile(person.ccb_individual_id);
      const phone = normalizePhone(profile?.phone || '') || null;
      const mobilePhone = normalizePhone(profile?.mobilePhone || '') || null;
      const birthdate = profile?.birthday?.trim() || null;

      // A phone already filled from RADIUS above is kept; CCB adds the birthday.
      // A profile CCB returned is stamped even when it had no phone, which is
      // the point. No profile (an error or rate limit; the client returns
      // null for both) isn't stamped, so it's retried next time.
      const keepPhones = filledLocally.has(person.id);
      const stamp = canStamp && profile != null;
      if ((!keepPhones && (phone || mobilePhone)) || birthdate || stamp) {
        const update: Record<string, string | null> = {};
        if (stamp) update.phone_lookup_at = new Date().toISOString();
        if (!keepPhones && (phone || mobilePhone)) {
          update.phone = phone;
          update.mobile_phone = mobilePhone;
        }
        // Only ever set a birthdate, never clear one we already have.
        if (birthdate) update.birthdate = birthdate;

        await supabase
          .from('follow_up_campaign_people')
          .update(update)
          .eq('id', person.id);
        if (!keepPhones && (phone || mobilePhone)) enriched++;
      }
    } catch {
      // CCB unavailable for this individual — skip
    }

    // 300ms between calls → ~3 req/sec, well under the 40/60s cap
    await new Promise(r => setTimeout(r, 300));
  }

  return NextResponse.json({ enriched, total: missing.length, fromRadius, fromCcb: enriched - fromRadius, skippedRecent: recentlyChecked.size });
}
