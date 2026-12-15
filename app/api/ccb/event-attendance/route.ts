import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createCCBClient } from '../../../../lib/ccb/ccb-client';
import { getCCBRequestContext } from '../../../../lib/ccb/ccb-api-gateway';
import { getUserFromAuthHeader } from '../../../../lib/server-supabase';
import { writeOccurrencesWithAttendees, type OccurrenceWithAttendees } from '../../../../lib/meetingOccurrenceWrites';

export const dynamic = 'force-dynamic';

// Simple in-memory rate limiter
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 30; // 30 requests per minute per user

// Response cache to minimize CCB API calls
// `writtenThrough` tracks whether this payload has already been persisted, so a
// replay for a later caller (see the cache hit below) runs at most once.
const responseCache = new Map<string, { data: any; expiresAt: number; writtenThrough: boolean }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Comfortably above the largest ACPD's caseload; stops a body from turning the
// per-event match into an unbounded loop.
const MAX_GROUP_NAMES = 500;

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const userLimit = rateLimitMap.get(userId);

  if (!userLimit || now > userLimit.resetAt) {
    // Reset window
    rateLimitMap.set(userId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
    return true;
  }

  if (userLimit.count >= RATE_LIMIT_MAX) {
    return false;
  }

  userLimit.count++;
  return true;
}

function getCachedResponse(cacheKey: string): any | null {
  const cached = responseCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }
  responseCache.delete(cacheKey);
  return null;
}

function setCachedResponse(cacheKey: string, data: any, writtenThrough: boolean): void {
  responseCache.set(cacheKey, {
    data,
    expiresAt: Date.now() + CACHE_TTL,
    writtenThrough,
  });
}

/**
 * Claims the one write-through owed on a cached payload, if it is still owed.
 * Returns true at most once per cache entry, so a caller that wanted the
 * persistence gets it without every later cache hit rewriting the same rows.
 */
function claimWriteThrough(cacheKey: string): boolean {
  const cached = responseCache.get(cacheKey);
  if (!cached || cached.writtenThrough) return false;
  cached.writtenThrough = true;
  return true;
}

export async function POST(request: Request) {
  try {
    const user = await getUserFromAuthHeader(request);
    if (!user) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }

    // Parse request body
    const body = await request.json();
    const { date, endDate } = body;
    const groupName = typeof body?.groupName === 'string' ? body.groupName.trim() : '';
    // The CCB Event Explorer's ACPD filter sends every leader under the chosen
    // ACPDs; an event matching any of them is returned. A groupName sent
    // alongside narrows those results further rather than widening them.
    const groupNames: string[] = Array.isArray(body?.groupNames)
      ? Array.from(new Set<string>(
          body.groupNames
            .filter((n: unknown): n is string => typeof n === 'string')
            .map((n: string) => n.trim())
            .filter(Boolean)
        )).sort()
      : [];
    // Read-only callers (the Event Summary Tracker's attendee list) opt out of
    // the write-through below: a lookup done purely to render names should not
    // rewrite the attendance rows the same screen is reading.
    const writeThrough = body?.writeThrough !== false;

    // Validate required fields
    if (!date || (!groupName && groupNames.length === 0)) {
      return NextResponse.json(
        { error: 'Missing required fields: date and a groupName or groupNames are required' },
        { status: 400 }
      );
    }

    if (groupNames.length > MAX_GROUP_NAMES) {
      return NextResponse.json(
        { error: `Too many group names (max ${MAX_GROUP_NAMES})` },
        { status: 400 }
      );
    }

    const effectiveEndDate = endDate || date;

    // Simple authentication check - in production, verify user session
    // For now, we'll use IP or a simple identifier
    const userId = request.headers.get('x-forwarded-for') || 'anonymous';

    // Check rate limit
    if (!checkRateLimit(userId)) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please try again in a minute.' },
        { status: 429 }
      );
    }

    // Check cache
    const cacheKey = groupNames.length > 0
      ? JSON.stringify([groupName, groupNames, date, effectiveEndDate])
      : `${groupName}:${date}:${effectiveEndDate}`;
    const cached = getCachedResponse(cacheKey);
    if (cached) {
      console.log(`📦 Returning cached response for ${cacheKey}`);
      // The cache key covers the group and date range, not the mode, so a
      // read-only tracker lookup primes the same entry a writing caller would
      // hit. Without this that caller silently loses the persistence it asked
      // for until the entry expires. Replaying from the cached payload keeps
      // the write-through while still saving the CCB round trip.
      if (writeThrough && cached.data?.length > 0 && claimWriteThrough(cacheKey)) {
        recordAttendance(cached.data).catch((err) => {
          console.warn('⚠️ Attendance write-through failed (non-blocking):', err);
        });
      }
      return NextResponse.json({ ...cached, cached: true });
    }

    // Create CCB client (credentials are server-side only)
    const ccbClient = createCCBClient(await getCCBRequestContext(request, {
      module: 'Profile Page',
      action: 'Fetch Attendance',
      direction: 'pull',
    }));

    if (process.env.NODE_ENV === 'development') {
      console.log(`🔍 Fetching CCB events for group "${groupName}" (+${groupNames.length} names) from ${date} to ${effectiveEndDate}`);
    } else {
      console.log(`🔍 Fetching CCB events from ${date} to ${effectiveEndDate}`);
    }

    // OPTIMIZED: Use fast search method (10-20x faster!)
    let events = await ccbClient.searchEventsByDateAndName(
      groupNames.length > 0 ? groupNames : groupName,
      date,
      effectiveEndDate,
      {
        includeAttendees: true,
      }
    );

    if (groupNames.length > 0 && groupName) {
      const narrowTo = groupName.toLowerCase();
      events = events.filter((event) => event.title.toLowerCase().includes(narrowTo));
    }

    console.log(`✅ Found ${events.length} events`);

    // Format the response
    const formattedEvents = events.map((event) => {
      const attendance = event.attendance;
      
      return {
        eventId: event.eventId,
        title: event.title,
        date: event.occurDate,
        link: event.link,
        notes: attendance?.notes || null,
        prayerRequests: attendance?.prayerRequests || null,
        topic: attendance?.topic || null,
        headCount: attendance?.headCount || null,
        didNotMeet: attendance?.didNotMeet || false,
        attendees: attendance?.attendees?.map(a => ({
          id: a.id,
          name: a.name,
          status: a.status,
        })) || [],
      };
    });

    // ── Write-through: upsert attendance into circle_meeting_occurrences ──
    if (writeThrough && formattedEvents.length > 0) {
      recordAttendance(formattedEvents).catch((err) => {
        console.warn('⚠️ Attendance write-through failed (non-blocking):', err);
      });
    }

    const response = {
      success: true,
      data: formattedEvents,
      count: formattedEvents.length,
    };

    // Cache the response
    // The fresh path above already ran the write-through when asked, so the
    // entry starts already-settled for a writer and still owed for a reader.
    setCachedResponse(cacheKey, response, writeThrough && formattedEvents.length > 0);

    return NextResponse.json(response);

  } catch (error: any) {
    const message = (error?.message || '').toString();
    const requestId = Math.random().toString(36).slice(2, 10);

    const upstreamStatusFromError = (() => {
      // AxiosError often includes response.status
      const status = error?.response?.status;
      if (typeof status === 'number' && Number.isFinite(status)) return status;

      // Our own errors often look like: "HTTP 403: ..."
      let match = message.match(/HTTP\s+(\d{3})/i);
      if (match) return Number(match[1]);

      // Axios default message: "Request failed with status code 403"
      match = message.match(/status\s+code\s+(\d{3})/i);
      if (match) return Number(match[1]);

      // Some proxies/layers: "Status 403" / "HTTP status 403"
      match = message.match(/\bstatus\s+(\d{3})\b/i);
      if (match) return Number(match[1]);

      return undefined;
    })();

    console.error(`❌ CCB Event Attendance API Error (${requestId}):`, message);

    // Common misconfig: missing server env vars on the hosting platform
    if (/Missing CCB env vars/i.test(message)) {
      return NextResponse.json(
        {
          error: 'CCB is not configured on the server',
          code: 'CCB_MISSING_ENV',
          hint: 'Set CCB_SUBDOMAIN, CCB_API_USERNAME, and CCB_API_PASSWORD in your production environment variables (Netlify).',
          requestId,
        },
        { status: 503 }
      );
    }

    // Auth failures (bad credentials)
    if (
      upstreamStatusFromError === 401 ||
      upstreamStatusFromError === 403 ||
      /HTTP\s+401/i.test(message) ||
      /HTTP\s+403/i.test(message)
    ) {
      return NextResponse.json(
        {
          error: 'CCB authentication failed',
          code: 'CCB_AUTH_FAILED',
          hint: 'Verify CCB_API_USERNAME / CCB_API_PASSWORD are correct for the configured subdomain. If credentials are correct, CCB may be blocking Netlify outbound IPs.',
          requestId,
        },
        { status: 502 }
      );
    }

    // Rate limiting
    if (/Rate limited \(429\)/i.test(message) || /HTTP\s+429/i.test(message)) {
      return NextResponse.json(
        {
          error: 'CCB rate limit hit',
          code: 'CCB_RATE_LIMITED',
          hint: 'CCB is rate-limiting requests. Wait a minute and try again, or reduce request volume.',
          requestId,
        },
        { status: 429 }
      );
    }

    // Network / timeout issues
    if (/timeout|ECONNABORTED/i.test(message)) {
      return NextResponse.json(
        {
          error: 'CCB request timed out',
          code: 'CCB_TIMEOUT',
          hint: 'CCB did not respond in time. This can happen if CCB is slow or blocking serverless traffic. Try again, and check Netlify function logs for requestId.',
          requestId,
        },
        { status: 504 }
      );
    }

    if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(message)) {
      return NextResponse.json(
        {
          error: 'CCB DNS lookup failed',
          code: 'CCB_DNS_FAILED',
          hint: 'The server could not resolve the CCB hostname. Double-check CCB_SUBDOMAIN and try redeploying. If correct, this may be a transient Netlify/DNS issue.',
          requestId,
        },
        { status: 502 }
      );
    }

    if (/ECONNREFUSED|socket hang up|ETIMEDOUT/i.test(message)) {
      return NextResponse.json(
        {
          error: 'Could not connect to CCB',
          code: 'CCB_CONNECTION_FAILED',
          hint: 'The server could not reach CCB. If CCB is up, it may be blocking Netlify outbound traffic or requiring IP allowlisting.',
          requestId,
        },
        { status: 502 }
      );
    }

    // Upstream returned a 4xx/5xx (bad request, forbidden, etc.)
    if (typeof upstreamStatusFromError === 'number') {
      const upstreamStatus = upstreamStatusFromError;
      console.error(`❌ CCB Upstream Error (${requestId}): HTTP ${upstreamStatus}`);

      const hint =
        upstreamStatus === 404
          ? 'CCB API endpoint not found (404). Most commonly: CCB_SUBDOMAIN is incorrect, or your church uses a custom CCB domain. Set CCB_BASE_URL to your CCB site (e.g. https://yourchurch.ccbchurch.com or your custom domain).'
          : 'CCB rejected the request. If this persists, verify CCB credentials, subdomain, and that the attendance APIs are enabled for this account.';

      return NextResponse.json(
        {
          error: 'CCB returned an error response',
          code: 'CCB_UPSTREAM_ERROR',
          upstreamStatus,
          hint,
          requestId,
        },
        { status: 502 }
      );
    }

    // Default
    return NextResponse.json(
      {
        error: 'Failed to fetch CCB event data',
        code: 'CCB_FETCH_FAILED',
        requestId,
      },
      { status: 500 }
    );
  }
}

// ── Attendance write-through helper ────────────────────────────────

interface FormattedEvent {
  eventId: string;
  title: string;
  date: string;
  headCount: number | null;
  didNotMeet: boolean;
  attendees: Array<{ id?: string; name?: string; status?: string }>;
  notes: string | null;
  topic: string | null;
  prayerRequests: string | null;
}

/** Did a leader actually fill this occurrence in, or is it an empty CCB stub? */
function hasReportedContent(event: FormattedEvent): boolean {
  return (
    event.didNotMeet ||
    event.attendees.length > 0 ||
    (event.headCount ?? 0) > 0 ||
    !!event.topic ||
    !!event.notes ||
    !!event.prayerRequests
  );
}

async function recordAttendance(
  events: FormattedEvent[]
): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return;

  const supabase = createClient(supabaseUrl, serviceKey);

  // Pre-load all circle leaders once so we can match per-event.
  const { data: allLeaders } = await supabase
    .from('circle_leaders')
    .select('id, name, circle_name');

  if (!allLeaders || allLeaders.length === 0) return;

  // One row per (leader, date) — that's the upsert key, so without collapsing
  // first the last event in the list wins. CCB pre-creates an empty attendance
  // record ahead of a meeting, and an empty record arriving after the real one
  // would blank out a headcount the leader had already reported.
  const bestPerOccurrence = new Map<string, { leaderId: number; event: FormattedEvent }>();
  for (const event of events) {
    // Match leader from the CCB event title, e.g. "LVT | S1 | Trip Ochenski".
    // Circle leaders in the DB are stored as just "Trip Ochenski".
    const leaderId = findLeaderForEvent(event.title, allLeaders);

    if (!leaderId) {
      console.log(`ℹ️ No circle leader matched for event "${event.title}" — skipping`);
      continue;
    }
    if (!event.date) continue;

    const key = `${leaderId}|${event.date}`;
    const current = bestPerOccurrence.get(key);
    if (!current || (!hasReportedContent(current.event) && hasReportedContent(event))) {
      bestPerOccurrence.set(key, { leaderId, event });
    }
  }

  // Keep circle_name in sync with the CCB event title (e.g. "FMT | S3 | Casey
  // and Ashley Bates"). Only leaders whose name actually changed are written,
  // instead of one update per event every time.
  const circleNameById = new Map(allLeaders.map((l: { id: number; circle_name?: string | null }) => [l.id, l.circle_name ?? null]));
  const renames = new Map<number, string>();
  for (const { leaderId, event } of Array.from(bestPerOccurrence.values())) {
    if (event.title && circleNameById.get(leaderId) !== event.title) renames.set(leaderId, event.title);
  }
  for (const [leaderId, circleName] of Array.from(renames)) {
    await supabase.from('circle_leaders').update({ circle_name: circleName }).eq('id', leaderId);
  }

  const writes: OccurrenceWithAttendees[] = Array.from(bestPerOccurrence.values()).map(({ leaderId, event }) => {
    // Total = tracked attendees + additional headcount (visitors/kids not individually tracked)
    const attendeeCount = event.attendees.length || 0;
    const extraHeadCount = event.headCount || 0;
    const totalCount = (attendeeCount + extraHeadCount) || null;
    return {
      occurrence: {
        leader_id: leaderId,
        ccb_event_id: event.eventId || null,
        meeting_date: event.date,
        status: event.didNotMeet ? 'did_not_meet' : 'met',
        headcount: totalCount,
        regular_count: null,
        visitor_count: null,
        source: 'event_summary',
        raw_payload: {
          eventId: event.eventId,
          title: event.title,
          headCount: event.headCount,
          didNotMeet: event.didNotMeet,
          topic: event.topic,
          notes: event.notes,
          prayerRequests: event.prayerRequests,
          attendeeCount: event.attendees.length,
        },
      },
      attendees: event.attendees.map((a) => ({
        ccb_individual_id: a.id || '',
        name: a.name || 'Unknown',
        attendance_type: a.status?.toLowerCase().includes('visit') ? 'visitor' : 'regular',
      })),
    };
  });

  const written = await writeOccurrencesWithAttendees(supabase, writes);
  if (written.errors || written.attendeeErrors) {
    console.warn(`⚠️ Attendance write-through: ${written.errors} occurrence and ${written.attendeeErrors} attendee write(s) failed`);
  }

  console.log(
    `✅ Attendance write-through complete: ${bestPerOccurrence.size} occurrence(s) from ${events.length} event(s)`
  );
}

/**
 * Extract leader name from CCB event title and match to a circle leader.
 * CCB titles: "LVT | S1 | Trip Ochenski"
 * DB leaders:  "Trip Ochenski"
 *
 * Only the EVENT TITLE may establish the match. Earlier fallbacks matched on
 * the caller's search string instead — which ties the leader to the search,
 * not to the event — so a search that also surfaced a similarly-named circle's
 * events filed that circle's attendance (and stamped its event title onto
 * circle_name, a CCB match key used by the weekly summary syncs) under the
 * wrong leader. An event whose title names no known leader is skipped.
 */
function findLeaderForEvent(
  eventTitle: string,
  leaders: { id: number; name: string }[]
): number | null {
  // Strategy 1: Extract name after the last pipe in the event title
  if (eventTitle.includes('|')) {
    const namePart = eventTitle.split('|').pop()!.trim().toLowerCase();
    if (namePart) {
      const match = leaders.find(
        (l) => l.name.toLowerCase() === namePart ||
               namePart.includes(l.name.toLowerCase()) ||
               l.name.toLowerCase().includes(namePart)
      );
      if (match) return match.id;
    }
  }

  // Strategy 2: Full event title contains a leader name
  const titleLower = eventTitle.toLowerCase();
  const titleMatch = leaders.find((l) => titleLower.includes(l.name.toLowerCase()));
  if (titleMatch) return titleMatch.id;

  return null;
}

// Optional: GET endpoint to test API connection
export async function GET(request: Request) {
  try {
    const user = await getUserFromAuthHeader(request);
    if (!user) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }

    const ccbClient = createCCBClient(await getCCBRequestContext(request, {
      module: 'Profile Page',
      action: 'Test Attendance Connection',
      direction: 'pull',
    }));
    const isConnected = await ccbClient.testConnection();

    return NextResponse.json({
      connected: isConnected,
      message: isConnected
        ? 'CCB API connection successful'
        : 'CCB API connection failed',
    });
  } catch (error: any) {
    const message = (error?.message || '').toString();

    if (/Missing CCB env vars/i.test(message)) {
      return NextResponse.json(
        {
          connected: false,
          error: 'CCB is not configured on the server',
          code: 'CCB_MISSING_ENV',
          hint: 'Set CCB_SUBDOMAIN, CCB_API_USERNAME, and CCB_API_PASSWORD in your production environment variables (Netlify).',
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        connected: false,
        error: 'CCB connection failed',
        code: 'CCB_CONNECTION_FAILED',
      },
      { status: 500 }
    );
  }
}
