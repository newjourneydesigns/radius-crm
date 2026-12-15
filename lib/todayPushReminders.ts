// Server-side engine for RADIUS user push reminders. Runs from the
// /api/today/push-reminders cron route every 5 minutes and notifies users
// ~10 minutes before each timed item on their Today timeline: board cards
// with a due time and follow-ups with a follow-up time.

import webpush from 'web-push';
import { DateTime } from 'luxon';
import { createServiceSupabaseClient } from './server-supabase';
import { fetchAllRowsIn } from './fetchAllRows';

const TZ = 'America/Chicago';
const LEAD_MINUTES = 10;     // notify this many minutes before the item
const GRACE_MINUTES = 10;    // still notify if a cron run was missed
const PUSH_TTL_SECONDS = 60 * 60; // reminders are stale after an hour
const DELIVERY_LOG_RETENTION_DAYS = 14;

// Morning digest: one push at this hour (Central) with the day's open-item
// count — keeps the app-icon badge fresh from the start of the day even if
// no timed reminders fire. Skipped when the user has nothing open.
const MORNING_DIGEST_HOUR = 7;
const MORNING_DIGEST_GRACE_MINUTES = 90;

type SubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count?: number | null;
};

type ReminderPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon?: string;
  /** App-icon badge — the service worker applies it when the push arrives */
  badgeCount?: number;
};

type TimedItem = {
  itemKey: string;
  dueAt: DateTime;
  payload: ReminderPayload;
};

type DaySummary = {
  cardsDueToday: number;
  cardsOverdue: number;
  followUps: number;
  firstTimed: { title: string; dueAt: DateTime } | null;
};

function buildMorningDigest(badgeCount: number, summary: DaySummary, morningAt: DateTime, today: string): TimedItem {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (summary.cardsDueToday > 0) parts.push(`${plural(summary.cardsDueToday, 'card')} due today`);
  if (summary.cardsOverdue > 0) parts.push(`${plural(summary.cardsOverdue, 'card')} overdue`);
  if (summary.followUps > 0) parts.push(plural(summary.followUps, 'follow-up'));
  let body = parts.join(' · ');
  if (summary.firstTimed) {
    body += `${body ? '. ' : ''}First up: ${summary.firstTimed.title} at ${formatTime(summary.firstTimed.dueAt)}.`;
  }
  return {
    itemKey: `morning:${today}`,
    dueAt: morningAt,
    payload: {
      title: `Good morning — ${badgeCount} on your plate today`,
      body: body || 'Open RADIUS to see your day.',
      url: '/today',
      tag: 'today-morning',
      icon: '/apple-touch-icon.png',
      badgeCount,
    },
  };
}

function configureWebPush(): boolean {
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT || process.env.NEXT_PUBLIC_APP_URL || 'mailto:admin@example.com';
  const publicKey = process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY || process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

function formatTime(dt: DateTime): string {
  return dt.toFormat(dt.minute === 0 ? 'h a' : 'h:mm a');
}

function parseDueAt(date: string, time: string): DateTime | null {
  const normalized = time.length === 5 ? `${time}:00` : time;
  const dt = DateTime.fromISO(`${date}T${normalized}`, { zone: TZ });
  return dt.isValid ? dt : null;
}

async function markSubscriptionFailure(sub: SubscriptionRow, status?: number) {
  const supabase = createServiceSupabaseClient();
  const now = new Date().toISOString();
  const expired = status === 404 || status === 410;
  const failures = Number(sub.failure_count || 0) + 1;
  await supabase
    .from('user_push_subscriptions')
    .update({
      enabled: !(expired || failures >= 5),
      disabled_at: expired || failures >= 5 ? now : null,
      last_failed_delivery_at: now,
      failure_count: failures,
      updated_at: now,
    })
    .eq('id', sub.id);
}

async function markSubscriptionSuccess(sub: SubscriptionRow) {
  const now = new Date().toISOString();
  await createServiceSupabaseClient()
    .from('user_push_subscriptions')
    .update({ last_successful_delivery_at: now, failure_count: 0, updated_at: now })
    .eq('id', sub.id);
}

async function sendToSubscription(sub: SubscriptionRow, payload: ReminderPayload) {
  await webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    JSON.stringify(payload),
    { TTL: PUSH_TTL_SECONDS, urgency: 'high', contentEncoding: 'aes128gcm' }
  );
}

type CardRow = { id: string; title: string; due_date: string; due_time: string | null; board_id: string | null };
type FollowUpRow = { id: number; name: string; acpd?: string | null; campus?: string | null; follow_up_date?: string | null; follow_up_time?: string | null };

/** One user's share of the bulk read in `loadTodayData`. */
export type UserTodayData = {
  /** Active boards the user owns, plus active boards of cards assigned to them. */
  boardMap: Map<string, string>;
  ownedCards: CardRow[];
  assignedCards: CardRow[];
  followUps: FollowUpRow[];
};

/**
 * Read every subscribed user's boards, cards and follow-ups in a handful of
 * queries and split them per user. This ran 2-6 queries per user on every
 * 5-minute tick; it is now the same few queries whatever the user count.
 *
 * Covers everything due today or overdue: timed cards due today feed the
 * reminders; the full set feeds the app-icon badge count, which must match
 * what the Today page computes client-side (cards + follow-ups, due today or
 * overdue).
 */
export async function loadTodayData(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  users: ReadonlyArray<{ id: string; name: string }>,
  today: string
): Promise<Map<string, UserTodayData>> {
  const userIds = users.map(u => u.id);
  const [ownedBoards, assignments] = await Promise.all([
    fetchAllRowsIn(userIds, (chunk, from, to) =>
      supabase.from('project_boards').select('id, title, user_id')
        .in('user_id', chunk).eq('is_archived', false)
        .order('id').range(from, to)),
    fetchAllRowsIn(userIds, (chunk, from, to) =>
      supabase.from('card_assignments').select('card_id, user_id')
        .in('user_id', chunk)
        .order('card_id').order('user_id').range(from, to)),
  ]) as [Array<{ id: string; title: string; user_id: string }>, Array<{ card_id: string; user_id: string }>];

  const cardSelect = 'id, title, due_date, due_time, board_id';
  const [ownedCards, assignedCards] = await Promise.all([
    fetchAllRowsIn(ownedBoards.map(b => b.id), (chunk, from, to) =>
      supabase.from('board_cards').select(cardSelect)
        .in('board_id', chunk).eq('is_archived', false).eq('is_complete', false)
        .not('due_date', 'is', null).lte('due_date', today)
        .order('id').range(from, to)),
    fetchAllRowsIn(assignments.map(a => a.card_id), (chunk, from, to) =>
      supabase.from('board_cards').select(cardSelect)
        .in('id', chunk).eq('is_archived', false).eq('is_complete', false)
        .not('due_date', 'is', null).lte('due_date', today)
        .order('id').range(from, to)),
  ]) as [CardRow[], CardRow[]];

  // Titles for every active board involved: subscribers' own, plus any other
  // board an assigned card sits on.
  const activeBoards = new Map(ownedBoards.map(b => [b.id, b.title]));
  const otherBoardIds = Array.from(new Set(
    assignedCards.map(c => c.board_id).filter((id): id is string => Boolean(id) && !activeBoards.has(id as string))
  ));
  if (otherBoardIds.length > 0) {
    const extraBoards = await fetchAllRowsIn(otherBoardIds, (chunk, from, to) =>
      supabase.from('project_boards').select('id, title')
        .in('id', chunk).eq('is_archived', false)
        .order('id').range(from, to)) as Array<{ id: string; title: string }>;
    for (const b of extraBoards) activeBoards.set(b.id, b.title);
  }

  const names = Array.from(new Set(users.map(u => u.name).filter(Boolean)));
  const followUps = names.length === 0 ? [] : await fetchAllRowsIn(names, (chunk, from, to) =>
    supabase.from('circle_leaders')
      .select('id, name, acpd, campus, follow_up_date, follow_up_time')
      .in('acpd', chunk)
      .eq('follow_up_required', true)
      .or(`follow_up_date.lte.${today},follow_up_date.is.null`)
      .order('id').range(from, to)) as FollowUpRow[];

  return partitionTodayData(users, { ownedBoards, assignments, ownedCards, assignedCards, activeBoards, followUps });
}

/** Split the bulk rows from `loadTodayData` into each user's own view. */
export function partitionTodayData(
  users: ReadonlyArray<{ id: string; name: string }>,
  rows: {
    ownedBoards: Array<{ id: string; title: string; user_id: string }>;
    assignments: Array<{ card_id: string; user_id: string }>;
    ownedCards: CardRow[];
    assignedCards: CardRow[];
    activeBoards: Map<string, string>;
    followUps: FollowUpRow[];
  }
): Map<string, UserTodayData> {
  const out = new Map<string, UserTodayData>();
  for (const user of users) {
    out.set(user.id, { boardMap: new Map(), ownedCards: [], assignedCards: [], followUps: [] });
  }

  const boardOwner = new Map<string, string>();
  for (const b of rows.ownedBoards) {
    boardOwner.set(b.id, b.user_id);
    out.get(b.user_id)?.boardMap.set(b.id, b.title);
  }
  for (const c of rows.ownedCards) {
    const owner = c.board_id ? boardOwner.get(c.board_id) : undefined;
    if (owner) out.get(owner)?.ownedCards.push(c);
  }

  const assignedCardById = new Map(rows.assignedCards.map(c => [c.id, c]));
  for (const a of rows.assignments) {
    const data = out.get(a.user_id);
    const card = assignedCardById.get(a.card_id);
    if (!data || !card) continue;
    data.assignedCards.push(card);
    const title = card.board_id ? rows.activeBoards.get(card.board_id) : undefined;
    if (card.board_id && title !== undefined) data.boardMap.set(card.board_id, title);
  }

  const usersByName = new Map<string, string[]>();
  for (const u of users) usersByName.set(u.name, [...(usersByName.get(u.name) ?? []), u.id]);
  for (const f of rows.followUps) {
    for (const uid of usersByName.get(f.acpd ?? '') ?? []) out.get(uid)?.followUps.push(f);
  }
  return out;
}

/** Collect a user's timed items whose reminder moment falls in the current window. */
export function collectDueItems(
  data: UserTodayData,
  now: DateTime,
  today: string
): { items: TimedItem[]; badgeCount: number; summary: DaySummary } {
  const items: TimedItem[] = [];

  const inWindow = (dueAt: DateTime) => {
    const fireAt = dueAt.minus({ minutes: LEAD_MINUTES });
    return now >= fireAt && now <= dueAt.plus({ minutes: GRACE_MINUTES });
  };

  // Earliest upcoming timed item today — used by the morning digest copy
  let firstTimed: { title: string; dueAt: DateTime } | null = null;
  const considerFirstTimed = (title: string, dueAt: DateTime) => {
    if (dueAt < now) return;
    if (!firstTimed || dueAt < firstTimed.dueAt) firstTimed = { title, dueAt };
  };

  const { boardMap, followUps } = data;
  const activeBoardIds = new Set(boardMap.keys());

  const cardRows = new Map<string, CardRow>();
  for (const c of data.ownedCards) {
    cardRows.set(c.id, c);
  }
  for (const c of data.assignedCards) {
    if (c.board_id && activeBoardIds.has(c.board_id)) cardRows.set(c.id, c);
  }

  for (const card of Array.from(cardRows.values())) {
    if (card.due_date !== today || !card.due_time) continue;
    const dueAt = parseDueAt(card.due_date, card.due_time);
    if (!dueAt) continue;
    considerFirstTimed(card.title, dueAt);
    if (!inWindow(dueAt)) continue;
    items.push({
      itemKey: `card:${card.id}:${today}`,
      dueAt,
      payload: {
        title: card.title,
        body: `Due at ${formatTime(dueAt)}${boardMap.has(card.board_id || '') ? ` · ${boardMap.get(card.board_id || '')}` : ''}`,
        url: '/today',
        tag: `today-card-${card.id}`,
        icon: '/apple-touch-icon.png',
      },
    });
  }

  // ── Follow-ups for this user's leaders (due today or overdue) ──
  for (const f of followUps) {
    if (f.follow_up_date !== today || !f.follow_up_time) continue;
    const dueAt = parseDueAt(f.follow_up_date, f.follow_up_time);
    if (!dueAt) continue;
    considerFirstTimed(`Follow up · ${f.name}`, dueAt);
    if (!inWindow(dueAt)) continue;
    items.push({
      itemKey: `followup:${f.id}:${today}`,
      dueAt,
      payload: {
        title: `Follow up · ${f.name}`,
        body: `At ${formatTime(dueAt)}${f.campus ? ` · ${f.campus}` : ''}`,
        url: '/today',
        tag: `today-fu-${f.id}`,
        icon: '/apple-touch-icon.png',
      },
    });
  }

  const cardsDueToday = Array.from(cardRows.values()).filter(c => c.due_date === today).length;
  return {
    items,
    badgeCount: cardRows.size + followUps.length,
    summary: {
      cardsDueToday,
      cardsOverdue: cardRows.size - cardsDueToday,
      followUps: followUps.length,
      firstTimed,
    },
  };
}

export type ReminderRunResult = {
  usersChecked: number;
  sent: number;
  skipped: number;
  failed: number;
  errors: string[];
};

export async function runUserTimedReminders(): Promise<ReminderRunResult> {
  const result: ReminderRunResult = { usersChecked: 0, sent: 0, skipped: 0, failed: 0, errors: [] };
  if (!configureWebPush()) {
    result.errors.push('Missing Web Push VAPID keys');
    return result;
  }

  const supabase = createServiceSupabaseClient();
  const now = DateTime.now().setZone(TZ);
  const today = now.toISODate() as string;

  // Users with at least one active device subscription
  const { data: subsRaw, error: subsError } = await supabase
    .from('user_push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth, failure_count')
    .eq('enabled', true);
  if (subsError) {
    result.errors.push(subsError.message);
    return result;
  }

  const subs = (subsRaw || []) as SubscriptionRow[];
  if (subs.length === 0) return result;

  const subsByUser = new Map<string, SubscriptionRow[]>();
  for (const sub of subs) {
    const list = subsByUser.get(sub.user_id) || [];
    list.push(sub);
    subsByUser.set(sub.user_id, list);
  }

  const userIds = Array.from(subsByUser.keys());
  const { data: usersRaw } = await supabase
    .from('users')
    .select('id, name')
    .in('id', userIds);
  const users = (usersRaw || []) as { id: string; name: string }[];

  const morningAt = now.set({ hour: MORNING_DIGEST_HOUR, minute: 0, second: 0, millisecond: 0 });
  const inMorningWindow = now >= morningAt && now <= morningAt.plus({ minutes: MORNING_DIGEST_GRACE_MINUTES });

  let todayData: Map<string, UserTodayData>;
  const claimed = new Set<string>();
  try {
    const [loaded, priorDeliveries] = await Promise.all([
      loadTodayData(supabase, users, today),
      // Today's claims, read once. Every item key carries today's date, so a
      // key claimed earlier today is skipped here instead of bouncing off the
      // unique constraint on every 5-minute run.
      fetchAllRowsIn(users.map(u => u.id), (chunk, from, to) =>
        supabase.from('user_reminder_deliveries').select('id, user_id, item_key')
          .in('user_id', chunk)
          .gte('created_at', now.startOf('day').toUTC().toISO()!)
          .order('id').range(from, to)),
    ]);
    todayData = loaded;
    for (const d of priorDeliveries as Array<{ user_id: string; item_key: string }>) {
      claimed.add(`${d.user_id}|${d.item_key}`);
    }
  } catch (e) {
    result.errors.push(`load: ${e instanceof Error ? e.message : 'unknown error'}`);
    return result;
  }

  for (const user of users) {
    result.usersChecked += 1;
    try {
      const data = todayData.get(user.id);
      if (!data) continue;
      const { items, badgeCount, summary } = collectDueItems(data, now, today);
      if (inMorningWindow && badgeCount > 0) {
        // Duplicate sends are prevented by the delivery-log claim below
        items.unshift(buildMorningDigest(badgeCount, summary, morningAt, today));
      }
      for (const item of items) {
        item.payload.badgeCount = badgeCount;
        if (claimed.has(`${user.id}|${item.itemKey}`)) { result.skipped += 1; continue; }
        // Claim the delivery first — the unique (user_id, item_key) constraint
        // makes this run-once even across overlapping cron invocations.
        const { data: delivery, error: claimError } = await supabase
          .from('user_reminder_deliveries')
          .insert({ user_id: user.id, item_key: item.itemKey, delivery_status: 'pending' })
          .select('id')
          .single();
        if (claimError) {
          if (claimError.code === '23505') { result.skipped += 1; continue; }
          throw claimError;
        }

        let sent = 0;
        const sendErrors: string[] = [];
        for (const sub of subsByUser.get(user.id) || []) {
          try {
            await sendToSubscription(sub, item.payload);
            await markSubscriptionSuccess(sub);
            sent += 1;
          } catch (e) {
            const status = (e as { statusCode?: number })?.statusCode;
            sendErrors.push(`${status || 'error'}`);
            await markSubscriptionFailure(sub, status);
          }
        }

        await supabase
          .from('user_reminder_deliveries')
          .update({
            delivery_status: sent > 0 ? 'sent' : 'failed',
            error_message: sendErrors.length ? sendErrors.join('; ').slice(0, 500) : null,
            sent_at: sent > 0 ? new Date().toISOString() : null,
          })
          .eq('id', delivery.id);

        if (sent > 0) result.sent += 1;
        else result.failed += 1;
      }
    } catch (e) {
      result.errors.push(`user ${user.id}: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  }

  // Trim the delivery log so it doesn't grow forever
  await supabase
    .from('user_reminder_deliveries')
    .delete()
    .lt('created_at', now.minus({ days: DELIVERY_LOG_RETENTION_DAYS }).toISO());

  return result;
}
