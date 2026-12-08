/**
 * Shared data loaders for the Circle Summary roster tab.
 *
 * Both the API routes (used for client-side revalidation and mutations) and the
 * server-rendered roster page call these, so the cache logic lives in one place.
 *
 *   - loadLeaderRoster: CCB group participants merged with cached profile data.
 *   - loadLeaderAttendance: per-person "last attended" map for the group.
 *
 * loadLeaderAttendance answers "when did each person last attend?" from
 * `ccb_attendance_facts` — CCB's own record, keyed on CCB's identifiers, kept
 * indefinitely and never deleted for a date a sync failed to see. See
 * supabase/migrations/20260904120000_ccb_attendance_facts.sql.
 *
 * Everything below the facts read is the older cache path, kept as a fallback
 * until the facts table has covered a full sync cycle for every group: a
 * precomputed `last_attended` map on the cache row, then the global attendance
 * XML, then live CCB. `computeLastAttended` is exported so the prewarm job can
 * populate that column proactively.
 *
 * What it deliberately does NOT read is `circle_meeting_attendees`, even
 * though that table is refreshed hourly. That is the event summary tracker's
 * cache, not an attendance record: eleven jobs upsert it on (leader_id,
 * meeting_date), and a `no_record` placeholder could overwrite a real meeting
 * while leaving its attendee rows orphaned under it. Wiring "last attended" to
 * it on 2026-09-02 put wrong dates on 355 leaders' rosters and, by 09-04, had
 * erased 404 meetings.
 */

import { DateTime } from 'luxon';
import type { SessionLeader } from './session';
import { createCCBClient } from '../ccb/ccb-client';
import { createServiceSupabaseClient } from '../server-supabase';
import { fetchAllRowsIn } from '../fetchAllRows';
import { createTimer } from './timing';
import { isDidNotMeetEvent } from './did-not-meet-reasons';
import { loadLastAttendedFromFacts } from './attendance-facts-read';
import { rememberGroupCalendarEvents } from '../ccb/attendance-facts';

// ---------------------------------------------------------------------------
// Roster
// ---------------------------------------------------------------------------

const PROFILE_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const ROSTER_TTL_MS = 15 * 60 * 1000; // 15m

export type RosterParticipant = {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  birthday: string;
  detailsLoaded: boolean;
  status?: string;
  statusId?: string;
  isActive?: boolean;
};

export type LoadRosterResult = {
  participants: RosterParticipant[];
  staleIds: string[];
  source: 'cache' | 'ccb';
  needsRosterRefresh: boolean;
  error?: string;
};

type ProfileCacheEntry = {
  phone: string;
  email: string;
  birthday: string;
  syncedAt: string;
  status?: string;
  statusId?: string;
  isActive?: boolean | null;
};

type ProfileCacheRow = {
  ccb_individual_id: string | number;
  phone?: string | null;
  email?: string | null;
  birthday?: string | null;
  synced_at: string;
  status?: string | null;
  status_id?: string | null;
  is_active?: boolean | null;
};

type RosterCacheRow = {
  ccb_individual_id: string | number;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile_phone?: string | null;
  birthday?: string | null;
  fetched_at?: string | null;
  status?: string | null;
  status_id?: string | null;
  is_active?: boolean | null;
};

type CcbParticipant = {
  id: string | number;
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  mobilePhone?: string | null;
  status?: string | null;
  statusId?: string | null;
  isActive?: boolean | null;
};

function rowToParticipant(row: RosterCacheRow): RosterParticipant {
  return {
    id: String(row.ccb_individual_id),
    firstName: row.first_name || '',
    lastName: row.last_name || '',
    fullName: row.full_name || `${row.first_name || ''} ${row.last_name || ''}`.trim(),
    email: row.email || '',
    phone: row.phone || row.mobile_phone || '',
    birthday: row.birthday || '',
    detailsLoaded: !!(row.email || row.phone || row.mobile_phone || row.birthday),
    status: row.status || '',
    statusId: row.status_id || '',
    isActive: row.is_active ?? undefined,
  };
}

async function loadActiveCachedRows(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  leader: SessionLeader
): Promise<RosterCacheRow[]> {
  const withStatus = await supabase
    .from('circle_roster_cache')
    .select('ccb_individual_id, first_name, last_name, full_name, email, phone, mobile_phone, birthday, fetched_at, status, status_id, is_active')
    .eq('circle_leader_id', leader.id)
    .eq('ccb_group_id', String(leader.ccb_group_id))
    .eq('is_active', true)
    .order('full_name', { ascending: true });

  if (!withStatus.error) return (withStatus.data || []) as RosterCacheRow[];

  const legacy = await supabase
    .from('circle_roster_cache')
    .select('ccb_individual_id, first_name, last_name, full_name, email, phone, mobile_phone, birthday, fetched_at')
    .eq('circle_leader_id', leader.id)
    .eq('ccb_group_id', String(leader.ccb_group_id))
    .order('full_name', { ascending: true });

  return (legacy.data || []) as RosterCacheRow[];
}

async function upsertRosterRows(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  rows: Array<Record<string, unknown>>
) {
  if (rows.length === 0) return;

  const { error } = await supabase
    .from('circle_roster_cache')
    .upsert(rows, { onConflict: 'circle_leader_id,ccb_individual_id' });

  if (!error) return;

  const fallbackRows = rows.map((row) => {
    const copy = { ...row };
    delete copy.status;
    delete copy.status_id;
    delete copy.is_active;
    return copy;
  });
  await supabase
    .from('circle_roster_cache')
    .upsert(fallbackRows, { onConflict: 'circle_leader_id,ccb_individual_id' });
}

function mergeProfileCache(participants: CcbParticipant[], cacheByID: Map<string, ProfileCacheEntry>) {
  const now = Date.now();
  const staleIds: string[] = [];

  const activeParticipants = participants.filter((p) => {
    if (p.isActive === false) return false;
    const cached = cacheByID.get(String(p.id));
    return cached?.isActive !== false;
  });

  const merged = activeParticipants.map((p) => {
    const id = String(p.id);
    const cached = cacheByID.get(id);
    const rosterPhone = p.phone || p.mobilePhone || '';
    const rosterEmail = p.email || '';

    let phone = rosterPhone;
    let email = rosterEmail;
    let birthday = '';
    let detailsLoaded = false;

    if (cached) {
      // The roster payload is the fresher source — a member who changes their
      // number in CCB shows up here first. The profile snapshot only fills
      // gaps (v1 roster XML often omits phones), never overrides.
      phone = rosterPhone || cached.phone;
      email = rosterEmail || cached.email;
      birthday = cached.birthday || '';
      const ageMs = now - new Date(cached.syncedAt).getTime();
      detailsLoaded = true;
      if (ageMs > PROFILE_TTL_MS) staleIds.push(id);
    } else {
      staleIds.push(id);
    }

    return {
      id,
      firstName: p.firstName || '',
      lastName: p.lastName || '',
      fullName: p.fullName || '',
      email,
      phone,
      birthday,
      detailsLoaded,
      status: p.status || cached?.status || '',
      statusId: p.statusId || cached?.statusId || '',
      isActive: p.isActive ?? cached?.isActive ?? true,
    };
  });

  return { merged, staleIds };
}

export async function loadLeaderRoster(
  leader: SessionLeader,
  opts: { forceRefresh?: boolean } = {}
): Promise<LoadRosterResult> {
  if (!leader.ccb_group_id) {
    return { participants: [], staleIds: [], source: 'cache', needsRosterRefresh: false };
  }

  const forceRefresh = !!opts.forceRefresh;
  const supabase = createServiceSupabaseClient();
  const timer = createTimer('loadLeaderRoster');

  if (!forceRefresh) {
    const cachedRows = await loadActiveCachedRows(supabase, leader);
    timer.mark('cacheRead');

    if (cachedRows && cachedRows.length > 0) {
      const rows = cachedRows as RosterCacheRow[];
      const oldestFetchedAt = rows.reduce((oldest: number, row) => {
        const fetchedAt = row.fetched_at ? new Date(row.fetched_at).getTime() : 0;
        return oldest === 0 ? fetchedAt : Math.min(oldest, fetchedAt);
      }, 0);
      const needsRosterRefresh = !oldestFetchedAt || Date.now() - oldestFetchedAt > ROSTER_TTL_MS;

      timer.end({ source: 'cache', count: rows.length, needsRosterRefresh });
      return {
        participants: rows.map(rowToParticipant),
        staleIds: rows
          .filter((row) => !row.email && !row.phone && !row.mobile_phone && !row.birthday)
          .map((row) => String(row.ccb_individual_id)),
        source: 'cache',
        needsRosterRefresh,
      };
    }
  }

  const ccb = createCCBClient({ module: 'circle-summary', action: 'group_roster' });

  try {
    const participants = (await ccb.getGroupParticipants(leader.ccb_group_id)) as CcbParticipant[];
    timer.mark('ccbParticipants');
    const ids = participants.map((p) => String(p.id));

    const cacheByID = new Map<string, ProfileCacheEntry>();
    if (ids.length > 0) {
      const primary = await supabase
        .from('ccb_individual_profiles')
        .select('ccb_individual_id, phone, email, birthday, synced_at, status, status_id, is_active')
        .in('ccb_individual_id', ids);
      let data = (primary.data || null) as ProfileCacheRow[] | null;

      if (primary.error) {
        const fallback = await supabase
          .from('ccb_individual_profiles')
          .select('ccb_individual_id, phone, email, birthday, synced_at')
          .in('ccb_individual_id', ids);
        data = (fallback.data || null) as ProfileCacheRow[] | null;
      }

      for (const row of data || []) {
        cacheByID.set(String(row.ccb_individual_id), {
          phone: row.phone || '',
          email: row.email || '',
          birthday: row.birthday || '',
          syncedAt: row.synced_at,
          status: row.status || '',
          statusId: row.status_id || '',
          isActive: row.is_active ?? null,
        });
      }
    }

    const { merged, staleIds } = mergeProfileCache(participants, cacheByID);
    const nowIso = new Date().toISOString();

    const staleCacheDelete = supabase
      .from('circle_roster_cache')
      .delete()
      .eq('circle_leader_id', leader.id)
      .eq('ccb_group_id', String(leader.ccb_group_id));

    if (merged.length > 0) {
      await staleCacheDelete.not('ccb_individual_id', 'in', `(${merged.map((p) => `"${p.id}"`).join(',')})`);

      await upsertRosterRows(
        supabase,
        merged.map((p) => ({
          circle_leader_id: leader.id,
          ccb_group_id: String(leader.ccb_group_id),
          ccb_individual_id: p.id,
          first_name: p.firstName,
          last_name: p.lastName,
          full_name: p.fullName,
          email: p.email,
          phone: p.phone,
          mobile_phone: p.phone,
          birthday: p.birthday,
          status: p.status || '',
          status_id: p.statusId || '',
          is_active: p.isActive !== false,
          fetched_at: nowIso,
        }))
      );
    } else {
      await staleCacheDelete;
    }

    timer.end({ source: 'ccb', count: merged.length });
    return { participants: merged, staleIds, source: 'ccb', needsRosterRefresh: false };
  } catch (e: unknown) {
    return {
      participants: [],
      staleIds: [],
      source: 'ccb',
      needsRosterRefresh: false,
      error: e instanceof Error ? e.message : 'Failed to load roster.',
    };
  }
}

// ---------------------------------------------------------------------------
// Attendance ("last attended" per person)
// ---------------------------------------------------------------------------

const LOOKBACK_WEEKS = 12;
// A cache row newer than this is trusted; older rows fall through to live CCB so
// we don't show stale "last attended" dates.
const SHARED_CACHE_FRESH_MS = 24 * 60 * 60_000;

export type LoadAttendanceResult = {
  lastAttended: Record<string, string>;
  source: 'facts' | 'cache' | 'cache-derived' | 'ccb';
  error?: string;
};

function textVal(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  const rec = v as Record<string, unknown>;
  return String(rec?.['#text'] ?? '');
}

type CalendarEvent = { eventId?: string | number | null; startDate?: string | null };
type SummaryAttendanceRow = { occurrence?: string | null; attendee_ccb_ids?: string[] | null };

function occurrenceDate(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  return (
    DateTime.fromISO(value, { zone: 'America/Chicago' }).toISODate() ??
    DateTime.fromSQL(value, { zone: 'America/Chicago' }).toISODate() ??
    value.slice(0, 10)
  );
}

function calendarEventKeySet(calendarEvents: unknown): Set<string> {
  const rows = Array.isArray(calendarEvents) ? (calendarEvents as CalendarEvent[]) : [];
  const keys = new Set<string>();
  for (const event of rows) {
    const eventId = String(event?.eventId ?? '').trim();
    const startDate = occurrenceDate(event?.startDate);
    if (eventId && startDate) keys.add(`${eventId}|${startDate}`);
  }
  return keys;
}

function eventBelongsToGroup(ev: Record<string, unknown>, groupId: string, calendarKeys: Set<string>): boolean {
  const eventId = String(ev?.['@_id'] ?? ev?.id ?? '').trim();
  const occurDate = occurrenceDate(ev?.['@_occurrence'] ?? ev?.occurrence);

  if (eventId && occurDate && calendarKeys.has(`${eventId}|${occurDate}`)) return true;
  if (calendarKeys.size > 0) return false;

  // Fallback for any older CCB payload shape that includes group metadata.
  const evGroup = ev?.group as Record<string, unknown> | undefined;
  const evGroupId = String(
    evGroup?.['@_id'] ?? evGroup?.id ?? ev?.group_id ?? ev?.['@_group_id'] ?? ''
  ).trim();
  return evGroupId === groupId;
}

/**
 * Pure parse: given a bulk `attendance_profiles` XML payload, the group id, and
 * that group's calendar events, return { ccb_individual_id → last attended
 * YYYY-MM-DD }. Exported so the prewarm job can precompute and store it.
 */
export function computeLastAttended(
  xml: unknown,
  groupId: string,
  calendarEvents: unknown
): Record<string, string> {
  const root = (xml as Record<string, Record<string, Record<string, unknown>>>)?.ccb_api?.response
    ?.events as { event?: unknown } | undefined;
  const rawEvents: Array<Record<string, unknown>> = Array.isArray(root?.event)
    ? (root!.event as Array<Record<string, unknown>>)
    : root?.event
    ? [root.event as Record<string, unknown>]
    : [];

  const calendarKeys = calendarEventKeySet(calendarEvents);
  const lastAttended: Record<string, string> = {};

  for (const ev of rawEvents) {
    if (!eventBelongsToGroup(ev, groupId, calendarKeys)) continue;

    const occurDate = occurrenceDate(ev?.['@_occurrence'] ?? ev?.occurrence);
    if (!occurDate) continue;

    // Skip did-not-meet weeks — matches the events list's detection (explicit
    // flag OR the notes-prefix marker) so a did-not-meet meeting is never
    // counted as attendance here but not there.
    if (isDidNotMeetEvent({ didNotMeet: ev?.did_not_meet, notes: textVal(ev?.notes) })) continue;

    const attRoot = (ev?.attendees ?? ev?.attendee) as Record<string, unknown> | undefined;
    const list: Array<Record<string, unknown>> = Array.isArray(attRoot?.attendee)
      ? (attRoot!.attendee as Array<Record<string, unknown>>)
      : attRoot?.attendee
      ? [attRoot.attendee as Record<string, unknown>]
      : Array.isArray(attRoot)
      ? (attRoot as unknown as Array<Record<string, unknown>>)
      : [];

    for (const a of list) {
      const id = String(a?.['@_id'] ?? a?.id ?? '').trim();
      if (!id) continue;
      const status = textVal(a?.status).toLowerCase();
      if (status === 'absent' || status === 'no') continue;
      const existing = lastAttended[id];
      if (!existing || occurDate > existing) lastAttended[id] = occurDate;
    }
  }

  return lastAttended;
}

async function mergeSubmittedSummaryAttendance(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  leaderId: string | number,
  groupId: string,
  startStr: string,
  endStr: string,
  baseLastAttended: Record<string, string>
): Promise<Record<string, string>> {
  const merged = { ...baseLastAttended };
  const startIso = DateTime.fromISO(startStr, { zone: 'America/Chicago' }).startOf('day').toISO();
  const endIso = DateTime.fromISO(endStr, { zone: 'America/Chicago' }).endOf('day').toISO();
  if (!startIso || !endIso) return merged;

  const { data, error } = await supabase
    .from('circle_event_summaries')
    .select('occurrence, attendee_ccb_ids')
    .eq('leader_id', leaderId)
    .eq('ccb_group_id', groupId)
    .eq('status', 'submitted')
    .eq('did_not_meet', false)
    .gte('occurrence', startIso)
    .lte('occurrence', endIso);

  if (error) {
    console.warn('[roster/attendance] submitted-summary read failed:', error.message);
    return merged;
  }

  for (const row of (data || []) as SummaryAttendanceRow[]) {
    const attendedDate = occurrenceDate(row.occurrence);
    if (!attendedDate || !Array.isArray(row.attendee_ccb_ids)) continue;
    for (const rawId of row.attendee_ccb_ids) {
      const id = String(rawId ?? '').trim();
      if (!id) continue;
      const existing = merged[id];
      if (!existing || attendedDate > existing) merged[id] = attendedDate;
    }
  }

  return merged;
}

type EventsCacheRow = {
  calendar_events?: unknown;
  attendance_xml?: unknown;
  last_attended?: Record<string, string> | null;
  synced_at?: string | null;
};

// Read selected columns of the cache row for this group + window.
//
// `attendance_xml` holds CCB's GLOBAL attendance payload (every group, 12
// weeks), copied onto every group's row — so it is by far the largest thing in
// this table. Callers pick their columns deliberately: asking for it when the
// small precomputed `last_attended` map would do drags megabytes out of
// Postgres and across the wire on every page load, which is exactly what the
// `last_attended` migration set out to avoid (it removed the re-parse, but the
// read still named the column, so the transfer stayed).
async function readEventsCacheRow(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  groupId: string,
  startStr: string,
  endStr: string,
  columns: string
): Promise<EventsCacheRow | null> {
  const { data, error } = await supabase
    .from('ccb_group_events_cache')
    .select(columns)
    .eq('group_id', groupId)
    .eq('start_date', startStr)
    .eq('end_date', endStr)
    .maybeSingle();

  if (error) {
    // Most likely `last_attended` doesn't exist yet (deploy ordered ahead of
    // the migration). Callers handle null by falling through to their next
    // tier, so a warning is enough.
    console.warn('[roster/attendance] cache read failed:', error.message);
    return null;
  }
  return (data as unknown as EventsCacheRow) ?? null;
}

// Best-effort write of just the derived map onto an existing row. Never throws;
// never touches synced_at / attendance_xml so it can't make stale data look
// fresh. Tolerates the `last_attended` column not existing yet (pre-migration),
// so callers can prime the cache without risking their core write.
export function storeDerivedLastAttended(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  groupId: string,
  startStr: string,
  endStr: string,
  lastAttended: Record<string, string>
): void {
  void (async () => {
    try {
      const { error } = await supabase
        .from('ccb_group_events_cache')
        .update({ last_attended: lastAttended })
        .eq('group_id', groupId)
        .eq('start_date', startStr)
        .eq('end_date', endStr);
      if (error && !/last_attended|column/i.test(error.message)) {
        console.warn('[roster/attendance] last_attended write-back failed:', error.message);
      }
    } catch {
      // Non-fatal cache priming.
    }
  })();
}

export async function loadLeaderAttendance(leader: SessionLeader): Promise<LoadAttendanceResult> {
  if (!leader.ccb_group_id) return { lastAttended: {}, source: 'cache' };

  const groupId = String(leader.ccb_group_id);
  const end = DateTime.now().setZone('America/Chicago');
  const start = end.minus({ weeks: LOOKBACK_WEEKS });
  const startStr = start.toFormat('yyyy-LL-dd');
  const endStr = end.toFormat('yyyy-LL-dd');

  const supabase = createServiceSupabaseClient();
  const timer = createTimer('loadLeaderAttendance');

  // Facts first: CCB's own record, keyed on CCB's ids, kept indefinitely. Two
  // small indexed reads, no blob, no XML, no CCB call — and no 12-week
  // horizon, so a member who has been away five months gets a date instead of
  // nothing. Everything below is the pre-facts path, kept as a fallback until
  // the table has covered a full sync cycle for every group.
  try {
    const fromFacts = await loadLastAttendedFromFacts(supabase, groupId);
    timer.mark('factsRead');
    if (fromFacts) {
      const merged = await mergeSubmittedSummaryAttendance(
        supabase, leader.id, groupId, startStr, endStr, fromFacts
      );
      timer.end({ source: 'facts', groupId });
      return { lastAttended: merged, source: 'facts' };
    }
  } catch (e) {
    console.warn('[roster/attendance] facts path failed:', e);
  }

  // Shared cache first. Most hits are served entirely from Supabase, and the
  // common one — a warm row with a precomputed map — reads only two small
  // columns. The heavy `attendance_xml` blob is fetched in a second query, and
  // only when we actually have to parse it.
  try {
    const meta = await readEventsCacheRow(
      supabase, groupId, startStr, endStr, 'last_attended, synced_at'
    );
    timer.mark('cacheRead');

    if (!meta) {
      // The `last_attended` column may not exist yet (deploy ordered ahead of
      // the migration). Fall back to the pre-Tier-3 read so a warm cache row is
      // still used instead of paying for a live CCB call.
      const legacy = await readEventsCacheRow(
        supabase, groupId, startStr, endStr, 'calendar_events, attendance_xml, synced_at'
      );
      if (
        legacy?.synced_at &&
        Date.now() - new Date(legacy.synced_at).getTime() < SHARED_CACHE_FRESH_MS &&
        legacy.attendance_xml
      ) {
        const base = computeLastAttended(legacy.attendance_xml, groupId, legacy.calendar_events);
        const merged = await mergeSubmittedSummaryAttendance(
          supabase, leader.id, groupId, startStr, endStr, base
        );
        timer.end({ source: 'cache', groupId, legacyRead: true });
        return { lastAttended: merged, source: 'cache' };
      }
    }

    if (meta?.synced_at && Date.now() - new Date(meta.synced_at).getTime() < SHARED_CACHE_FRESH_MS) {
      // Tier 3: the precomputed per-group map — no blob read, no XML parse.
      if (meta.last_attended && typeof meta.last_attended === 'object') {
        const merged = await mergeSubmittedSummaryAttendance(
          supabase, leader.id, groupId, startStr, endStr, meta.last_attended
        );
        timer.end({ source: 'cache-derived', groupId });
        return { lastAttended: merged, source: 'cache-derived' };
      }

      // No derived map yet — now it's worth paying for the blob.
      const heavy = await readEventsCacheRow(
        supabase, groupId, startStr, endStr, 'calendar_events, attendance_xml'
      );
      timer.mark('blobRead');
      if (heavy?.attendance_xml) {
        const base = computeLastAttended(heavy.attendance_xml, groupId, heavy.calendar_events);
        // Self-heal: store the derived map so the next read skips both.
        storeDerivedLastAttended(supabase, groupId, startStr, endStr, base);
        const merged = await mergeSubmittedSummaryAttendance(
          supabase, leader.id, groupId, startStr, endStr, base
        );
        timer.end({ source: 'cache', groupId });
        return { lastAttended: merged, source: 'cache' };
      }
    }
  } catch (e) {
    console.warn('[roster/attendance] cache path failed:', e);
  }

  // Cache miss or stale — go to CCB.
  const ccb = createCCBClient({ module: 'circle-summary', action: 'roster_attendance' });
  try {
    const [calendarEvents, xml] = await Promise.all([
      ccb.getGroupCalendarEvents(groupId, startStr, endStr),
      (ccb as unknown as { getXml: (p: Record<string, string>) => Promise<unknown> }).getXml({
        srv: 'attendance_profiles',
        start_date: startStr,
        end_date: endStr,
      }),
    ]);
    timer.mark('ccbFetch');

    rememberGroupCalendarEvents(supabase, groupId, calendarEvents);

    const base = computeLastAttended(xml, groupId, calendarEvents);
    storeDerivedLastAttended(supabase, groupId, startStr, endStr, base);
    const merged = await mergeSubmittedSummaryAttendance(
      supabase, leader.id, groupId, startStr, endStr, base
    );
    timer.end({ source: 'ccb', groupId });
    return { lastAttended: merged, source: 'ccb' };
  } catch (e: unknown) {
    return {
      lastAttended: {},
      source: 'ccb',
      error: e instanceof Error ? e.message : 'Failed to load attendance.',
    };
  }
}

/**
 * Batch attendance loader for the daily coaching job. Reads every relevant
 * `ccb_group_events_cache` row and every leader's submitted summaries in two
 * queries (instead of per leader) and returns leaderId → { ccb_individual_id →
 * last attended YYYY-MM-DD }. Cache-only by design: it never calls CCB live, so
 * it relies on the daily prewarm having warmed the cache earlier in the day.
 */
export async function loadLeaderAttendanceBatch(
  leaders: Array<{ id: number | string; ccb_group_id: string | number | null }>
): Promise<Map<string, Record<string, string>>> {
  const result = new Map<string, Record<string, string>>();
  const supabase = createServiceSupabaseClient();
  const end = DateTime.now().setZone('America/Chicago');
  const start = end.minus({ weeks: LOOKBACK_WEEKS });
  const startStr = start.toFormat('yyyy-LL-dd');
  const endStr = end.toFormat('yyyy-LL-dd');

  const groupIds = Array.from(
    new Set(leaders.map((l) => l.ccb_group_id).filter(Boolean).map((g) => String(g)))
  );
  if (groupIds.length === 0) return result;

  // 1. Precomputed (or XML-derived) attendance per group, from the warm cache.
  //
  // Two-step on purpose. `attendance_xml` is the same global blob copied onto
  // every group's row, so selecting it across N groups would pull N copies of
  // it in one query. Read the small derived maps first and go back for the blob
  // only for the groups still missing one (normally none — the prewarm job
  // writes `last_attended` for every group it warms).
  const baseByGroup = new Map<string, Record<string, string>>();
  const { data: derivedRows } = await supabase
    .from('ccb_group_events_cache')
    .select('group_id, last_attended')
    .in('group_id', groupIds)
    .eq('start_date', startStr)
    .eq('end_date', endStr);

  const needsBlob: string[] = [];
  for (const row of (derivedRows || []) as Array<Record<string, unknown>>) {
    const gid = String(row.group_id);
    if (row.last_attended && typeof row.last_attended === 'object') {
      baseByGroup.set(gid, row.last_attended as Record<string, string>);
    } else {
      needsBlob.push(gid);
    }
  }

  if (needsBlob.length > 0) {
    // One row is enough: every group's copy of `attendance_xml` is the same
    // global payload, so fetch it once and parse it per group.
    const { data: blobRow } = await supabase
      .from('ccb_group_events_cache')
      .select('attendance_xml')
      .in('group_id', needsBlob)
      .eq('start_date', startStr)
      .eq('end_date', endStr)
      .not('attendance_xml', 'is', null)
      .limit(1)
      .maybeSingle();

    const { data: calRows } = await supabase
      .from('ccb_group_events_cache')
      .select('group_id, calendar_events')
      .in('group_id', needsBlob)
      .eq('start_date', startStr)
      .eq('end_date', endStr);
    const calByGroup = new Map(
      ((calRows || []) as Array<Record<string, unknown>>).map((r) => [String(r.group_id), r.calendar_events])
    );

    for (const gid of needsBlob) {
      baseByGroup.set(
        gid,
        blobRow?.attendance_xml
          ? computeLastAttended(blobRow.attendance_xml, gid, calByGroup.get(gid) ?? [])
          : {}
      );
    }
  }

  // 2. Leader-submitted attendance, merged on top of the CCB-derived map.
  const submittedByLeader = new Map<string, Record<string, string>>();
  const startIso = start.startOf('day').toISO();
  const endIso = end.endOf('day').toISO();
  if (startIso && endIso) {
    // Twelve weeks of summaries across every circle runs past the 1000-row cap.
    const sums = await fetchAllRowsIn(leaders.map((l) => l.id), (chunk, from, to) =>
      supabase
        .from('circle_event_summaries')
        .select('leader_id, occurrence, attendee_ccb_ids')
        .in('leader_id', chunk)
        .eq('status', 'submitted')
        .eq('did_not_meet', false)
        .gte('occurrence', startIso)
        .lte('occurrence', endIso)
        .order('id')
        .range(from, to));
    for (const row of sums as Array<Record<string, unknown>>) {
      const lid = String(row.leader_id);
      const occ = String(row.occurrence ?? '');
      const attendedDate =
        DateTime.fromISO(occ, { zone: 'America/Chicago' }).toISODate() || occ.slice(0, 10);
      const ids = Array.isArray(row.attendee_ccb_ids) ? (row.attendee_ccb_ids as unknown[]) : [];
      if (!attendedDate || ids.length === 0) continue;
      const map = submittedByLeader.get(lid) || {};
      ids.forEach((raw) => {
        const idv = String(raw ?? '').trim();
        if (!idv) return;
        if (!map[idv] || attendedDate > map[idv]) map[idv] = attendedDate;
      });
      submittedByLeader.set(lid, map);
    }
  }

  // 3. Merge per leader.
  for (const l of leaders) {
    const gid = l.ccb_group_id ? String(l.ccb_group_id) : '';
    const merged: Record<string, string> = { ...((gid && baseByGroup.get(gid)) || {}) };
    const sub = submittedByLeader.get(String(l.id));
    if (sub) {
      Object.keys(sub).forEach((k) => {
        if (!merged[k] || sub[k] > merged[k]) merged[k] = sub[k];
      });
    }
    result.set(String(l.id), merged);
  }

  return result;
}
