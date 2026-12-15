/**
 * POST /api/circle-leader-toolkit/reminders
 *
 * Called by the Netlify scheduled function every 15 minutes. Loads leaders
 * with email reminders enabled, looks at their CCB group calendar, and sends a
 * single reminder ~1 hour after each Circle starts, nudging the leader to
 * submit their summary. One email per leader/event/occurrence — never repeats.
 *
 * Authorization: Bearer ${CRON_SECRET} header.
 */

import { NextResponse } from 'next/server';
import { DateTime } from 'luxon';
import { createServiceSupabaseClient } from '../../../../lib/server-supabase';
import { loadCachedCalendarByGroup } from '../../../../lib/circle-leader-toolkit/reminder-calendar';
import { createSessionToken, RADIUS_LINK_TTL_MS } from '../../../../lib/leader-tokens';
import { sendReminderEmail } from '../../../../lib/circle-leader-toolkit/email';
import { getCircleSummaryBaseUrl } from '../../../../lib/circle-leader-toolkit/links';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const TZ = 'America/Chicago';
// Fire a single reminder ~1 hour after the Circle starts. The window is
// wider than the 15-minute cron cadence so a tick always lands inside it; the
// circle_reminder_sends check below guarantees exactly one email per occurrence.
const POST_MEETING_MIN_MINUTES = 60;
const POST_MEETING_MAX_MINUTES = 80;
const REMINDER_KIND = 'summary_reminder';
const LEGACY_REMINDER_KINDS = ['follow_up', 'pre_meeting'];

function buildMagicLinkUrl(leaderId: number | string, next: string): string {
  const appUrl = getCircleSummaryBaseUrl();
  const token = createSessionToken(leaderId, RADIUS_LINK_TTL_MS);
  const url = new URL('/api/circle-leader-toolkit/auth/link', appUrl);
  url.searchParams.set('t', token);
  url.searchParams.set('next', next);
  return url.toString();
}

function formatMeetingLabel(dt: DateTime): string {
  return dt.setZone(TZ).toFormat('EEEE, LLL d') + ' at ' + dt.setZone(TZ).toFormat('h:mm a');
}

export async function POST(req: Request) {
  // Cron auth
  const auth = req.headers.get('authorization') || '';
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServiceSupabaseClient();
  const now = DateTime.now().setZone(TZ);
  const sent: Array<{ leaderId: number; kind: string; eventId: string; date: string }> = [];
  const skipped: Array<{ leaderId: number; reason: string }> = [];
  const errors: Array<{ leaderId: number; error: string }> = [];

  const { data: leaders } = await supabase
    .from('circle_leaders')
    .select('id, name, email, ccb_group_id')
    .eq('email_reminders_enabled', true)
    .eq('circle_summary_access_enabled', true)
    .not('email', 'is', null)
    .not('ccb_group_id', 'is', null);

  if (!leaders || leaders.length === 0) {
    return NextResponse.json({ ok: true, eligibleLeaders: 0, sent, skipped, errors });
  }

  // We only care about Circles that started within the last ~80 minutes. Read each
  // leader's calendar from the shared ccb_group_events_cache (warmed daily by
  // the prewarm job) instead of calling CCB live per leader — this cron fires
  // every 15 minutes, and per-leader CCB calls here were a top quota burner.
  const calendarByGroup = await loadCachedCalendarByGroup(
    supabase,
    leaders.map((l) => l.ccb_group_id).filter((id): id is number | string => id != null)
  );

  // Pick out the occurrences inside the ~1-hour-after-start window first. Most
  // ticks find none, and then nothing else is read.
  type DueEvent = { leader: (typeof leaders)[number]; eventId: string; startDateTime: string; startDate: string; startDt: DateTime };
  const due: DueEvent[] = [];
  for (const leader of leaders) {
    for (const e of calendarByGroup.get(String(leader.ccb_group_id)) ?? []) {
      const startDt = DateTime.fromFormat(e.startDateTime, 'yyyy-LL-dd HH:mm:ss', { zone: TZ });
      if (!startDt.isValid) continue;
      const minutesSince = now.diff(startDt, 'minutes').minutes;
      if (minutesSince < POST_MEETING_MIN_MINUTES || minutesSince > POST_MEETING_MAX_MINUTES) continue;
      due.push({ leader, eventId: String(e.eventId), startDateTime: e.startDateTime, startDate: e.startDate, startDt });
    }
  }

  if (due.length > 0) {
    // Read what's already submitted and already reminded for these leaders in
    // two queries, instead of two lookups per due event. A failed read stops
    // the run: treating it as "nothing sent yet" would email leaders twice.
    const dueLeaderIds = Array.from(new Set(due.map((d) => d.leader.id)));
    const since = now.minus({ days: 2 });
    const [submittedRes, sendsRes] = await Promise.all([
      supabase
        .from('circle_event_summaries')
        .select('leader_id, ccb_event_id, occurrence')
        .in('leader_id', dueLeaderIds)
        .eq('status', 'submitted')
        .gte('occurrence', since.toUTC().toISO()!),
      supabase
        .from('circle_reminder_sends')
        .select('leader_id, ccb_event_id, occurrence_date')
        .in('leader_id', dueLeaderIds)
        // Include legacy kinds so previously sent rows still dedupe after the
        // reminder was renamed to summary_reminder.
        .in('kind', [REMINDER_KIND, ...LEGACY_REMINDER_KINDS])
        .gte('occurrence_date', since.toISODate()!),
    ]);
    const lookupError = submittedRes.error || sendsRes.error;
    if (lookupError) {
      return NextResponse.json({ error: `Reminder lookup failed: ${lookupError.message}` }, { status: 500 });
    }

    // `occurrence` holds CCB's naive wall-clock string read as UTC (see
    // events-data.ts), which is what the old `.eq('occurrence', startDateTime)`
    // matched, so key both sides that way.
    const naiveAsUtcMs = (value: string) => Date.parse(`${value.replace(' ', 'T')}Z`);
    const submitted = new Set(
      (submittedRes.data ?? []).map((r) => `${r.leader_id}|${r.ccb_event_id}|${new Date(r.occurrence).getTime()}`)
    );
    const alreadySent = new Set(
      (sendsRes.data ?? []).map((r) => `${r.leader_id}|${r.ccb_event_id}|${r.occurrence_date}`)
    );

    for (const d of due) {
      const { leader } = d;
      try {
        // Already submitted? Nothing to nudge.
        if (submitted.has(`${leader.id}|${d.eventId}|${naiveAsUtcMs(d.startDateTime)}`)) continue;
        // Already reminded for this occurrence? One email only — never repeat.
        if (alreadySent.has(`${leader.id}|${d.eventId}|${d.startDate}`)) continue;

        const magicUrl = buildMagicLinkUrl(leader.id, '/circle-leader-toolkit/events');
        const result = await sendReminderEmail({
          to: leader.email!,
          leaderName: leader.name,
          kind: REMINDER_KIND,
          meetingDateLabel: formatMeetingLabel(d.startDt),
          magicLinkUrl: magicUrl,
        });
        if (!result.success) {
          errors.push({ leaderId: leader.id, error: result.error || 'send failed' });
          continue;
        }
        await supabase.from('circle_reminder_sends').insert({
          leader_id: leader.id,
          kind: REMINDER_KIND,
          ccb_event_id: d.eventId,
          occurrence_date: d.startDate,
        });
        alreadySent.add(`${leader.id}|${d.eventId}|${d.startDate}`);
        sent.push({ leaderId: leader.id, kind: REMINDER_KIND, eventId: d.eventId, date: d.startDate });
      } catch (e: unknown) {
        errors.push({ leaderId: leader.id, error: e instanceof Error ? e.message : 'Reminder send failed' });
      }
    }
  }

  return NextResponse.json({
    ok: true,
    eligibleLeaders: leaders.length,
    sentCount: sent.length,
    sent,
    skipped,
    errors,
  });
}
