import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  sendPersonalDigestEmail,
  PersonalDigestData,
  CardDigestItem,
  ChecklistDigestItem,
  VisitItem,
  EncouragementItem,
  FollowUpItem,
  NoteItem,
  CircleMeetingItem,
  BirthdayItem,
  PrayerRequestItem,
} from '../../../lib/emailService';

function getSupabaseServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) throw new Error('Missing Supabase credentials');
  return createClient(supabaseUrl, supabaseServiceKey);
}

function getTodayDate(): string {
  // Use CST (America/Chicago) so birthday matching and due-date logic
  // align with the church's timezone rather than UTC.
  const now = new Date();
  const cst = new Date(now.toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  const y = cst.getFullYear();
  const m = String(cst.getMonth() + 1).padStart(2, '0');
  const d = String(cst.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDateOffset(baseDate: string, days: number): string {
  const d = new Date(baseDate + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

/** Get the weekday name for a date string (YYYY-MM-DD) */
function getDayName(dateStr: string): string {
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return dayNames[new Date(dateStr + 'T00:00:00').getDay()];
}

/** Which Nth occurrence of that weekday is this in its month? (1–5) */
function getWeekOfMonth(dateStr: string): number {
  const d = new Date(dateStr + 'T00:00:00');
  return Math.ceil(d.getDate() / 7);
}

/**
 * Determines whether a circle actually meets on a given date based on its
 * frequency pattern (Weekly, Bi-weekly, 1st & 3rd, etc.)
 */
function doesCircleMeetOnDate(
  dateStr: string,
  leaderDay: string,
  frequency: string | null,
  meetingStartDate: string | null,
): boolean {
  // Day name must match
  if (getDayName(dateStr).toLowerCase() !== leaderDay.trim().toLowerCase()) return false;

  const freq = (frequency ?? '').trim().toLowerCase();

  // Week-of-month ordinal patterns ("1st, 3rd", "2nd & 4th", etc.)
  const has1st = /\b(1st|first)\b/.test(freq);
  const has2nd = /\b(2nd|second)\b/.test(freq);
  const has3rd = /\b(3rd|third)\b/.test(freq);
  const has4th = /\b(4th|fourth)\b/.test(freq);
  const has5th = /\b(5th|fifth)\b/.test(freq);
  const hasOrdinal = has1st || has2nd || has3rd || has4th || has5th;
  const mentionsWeekly = freq.includes('weekly') || freq.includes('every week');
  const isBiWeekly = freq.includes('bi-week') || freq.includes('biweekly') || freq.includes('every other') || freq.includes('2-week') || freq.includes('2 week');

  if (hasOrdinal && !mentionsWeekly && !isBiWeekly) {
    const weekNum = getWeekOfMonth(dateStr);
    const allowed: number[] = [];
    if (has1st) allowed.push(1);
    if (has2nd) allowed.push(2);
    if (has3rd) allowed.push(3);
    if (has4th) allowed.push(4);
    if (has5th) allowed.push(5);
    return allowed.includes(weekNum);
  }

  if (isBiWeekly) {
    if (!meetingStartDate) return true; // No anchor — include anyway
    const target = new Date(dateStr + 'T00:00:00').getTime();
    const anchor = new Date(meetingStartDate + 'T00:00:00').getTime();
    const diffWeeks = Math.round((target - anchor) / (7 * 86400000));
    return diffWeeks % 2 === 0;
  }

  // Monthly / quarterly — first occurrence of that weekday in the month
  if (freq.includes('quarter')) return false; // too infrequent
  if (freq.includes('month')) return getWeekOfMonth(dateStr) === 1;

  // Default: weekly
  return true;
}

/**
 * Build PersonalDigestData for a single user
 */
async function buildDigestForUser(
  supabase: ReturnType<typeof getSupabaseServiceClient>,
  user: { id: string; name: string; email: string },
  today: string
): Promise<PersonalDigestData> {
  const weekEnd = getDateOffset(today, 7);
  const tomorrow = getDateOffset(today, 1);

  // Fetch user's email section preferences
  const { data: userPrefs } = await supabase
    .from('users')
    .select('include_follow_ups, include_overdue_tasks, include_planned_encouragements, include_upcoming_meetings, include_birthdays, include_board_cards_owned, include_board_cards_assigned, include_checklist_items')
    .eq('id', user.id)
    .single();

  const sectionPrefs = {
    include_follow_ups: userPrefs?.include_follow_ups ?? true,
    include_overdue_tasks: userPrefs?.include_overdue_tasks ?? true,
    include_planned_encouragements: userPrefs?.include_planned_encouragements ?? true,
    include_upcoming_meetings: userPrefs?.include_upcoming_meetings ?? false,
    include_birthdays: userPrefs?.include_birthdays ?? true,
    include_board_cards_owned: userPrefs?.include_board_cards_owned ?? true,
    include_board_cards_assigned: userPrefs?.include_board_cards_assigned ?? true,
    include_checklist_items: userPrefs?.include_checklist_items ?? true,
  };

  // 1. Circle visits for this user
  const { data: visitsRaw } = await supabase
    .from('circle_visits')
    .select(`
      id,
      visit_date,
      leader_id,
      previsit_note,
      circle_leaders!inner(name, campus)
    `)
    .eq('scheduled_by', user.id)
    .eq('status', 'scheduled')
    .gte('visit_date', today)
    .lte('visit_date', weekEnd)
    .order('visit_date', { ascending: true });

  const toVisit = (v: any): VisitItem => ({
    id: v.id,
    visit_date: v.visit_date,
    leader_id: v.leader_id,
    leader_name: v.circle_leaders?.name ?? 'Unknown',
    leader_campus: v.circle_leaders?.campus,
    previsit_note: v.previsit_note,
  });

  const visitsToday: VisitItem[] = (visitsRaw || []).filter(v => v.visit_date === today).map(toVisit);
  const visitsThisWeek: VisitItem[] = (visitsRaw || []).filter(v => v.visit_date >= tomorrow && v.visit_date <= weekEnd).map(toVisit);

  // 3. Encouragements for this user (planned, due today or overdue)
  const { data: encsRaw } = await supabase
    .from('acpd_encouragements')
    .select(`
      id,
      circle_leader_id,
      encourage_method,
      message_date,
      note,
      circle_leaders!inner(name, campus)
    `)
    .eq('user_id', user.id)
    .eq('message_type', 'planned')
    .lte('message_date', today)
    .order('message_date', { ascending: true });

  const toEnc = (e: any): EncouragementItem => ({
    id: e.id,
    circle_leader_id: e.circle_leader_id,
    leader_name: e.circle_leaders?.name ?? 'Unknown',
    leader_campus: e.circle_leaders?.campus,
    encourage_method: e.encourage_method,
    message_date: e.message_date,
    note: e.note,
  });

  const encsDueToday: EncouragementItem[] = (encsRaw || []).filter(e => e.message_date === today).map(toEnc);
  const encsOverdue: EncouragementItem[] = (encsRaw || []).filter(e => e.message_date < today).map(toEnc);

  // 4. Follow-ups on this user's own leaders (due today or overdue)
  const { data: followUpsRaw } = await supabase
    .from('circle_leaders')
    .select('id, name, campus, follow_up_date')
    .eq('acpd', user.name)
    .eq('follow_up_required', true)
    .or(`follow_up_date.lte.${today},follow_up_date.is.null`)
    .order('follow_up_date', { ascending: true });

  const toFU = (f: any): FollowUpItem => ({
    id: f.id,
    name: f.name,
    campus: f.campus,
    follow_up_date: f.follow_up_date,
  });

  const fuDueToday: FollowUpItem[] = (followUpsRaw || []).filter(f => f.follow_up_date === today).map(toFU);
  const fuOverdue: FollowUpItem[] = (followUpsRaw || []).filter(f => !f.follow_up_date || f.follow_up_date < today).map(toFU);

  // 5. Upcoming scheduled circle visits (beyond this week, next 30 days)
  const monthEnd = getDateOffset(today, 30);
  const afterWeek = getDateOffset(today, 8); // day after weekEnd
  const { data: upcomingVisitsRaw } = await supabase
    .from('circle_visits')
    .select(`
      id,
      visit_date,
      leader_id,
      previsit_note,
      circle_leaders!inner(name, campus)
    `)
    .eq('scheduled_by', user.id)
    .eq('status', 'scheduled')
    .gte('visit_date', afterWeek)
    .lte('visit_date', monthEnd)
    .order('visit_date', { ascending: true })
    .limit(10);

  const upcomingVisits: VisitItem[] = (upcomingVisitsRaw || []).map(toVisit);

  // 6. Last 5 notes created by this user for circle leaders
  const { data: notesRaw } = await supabase
    .from('notes')
    .select(`
      id,
      circle_leader_id,
      content,
      created_at,
      circle_leaders!inner(name, campus)
    `)
    .eq('created_by', user.id)
    .order('created_at', { ascending: false })
    .limit(5);

  const recentNotes: NoteItem[] = (notesRaw || []).map((n: any) => ({
    id: n.id,
    circle_leader_id: n.circle_leader_id,
    leader_name: n.circle_leaders?.name ?? 'Unknown',
    leader_campus: n.circle_leaders?.campus,
    content: n.content,
    created_at: n.created_at,
  }));

  // 7. Upcoming circles (meetings today & tomorrow based on recurring schedule)
  const todayDayName = getDayName(today);
  const tomorrowDayName = getDayName(tomorrow);
  const dayNames = [todayDayName, tomorrowDayName];
  // Query leaders whose day field matches today or tomorrow, filtered to user's ACPD purview
  const { data: circleLeadersRaw } = await supabase
    .from('circle_leaders')
    .select('id, name, circle_type, day, time, frequency, campus, meeting_start_date')
    .eq('acpd', user.name)
    .in('day', dayNames)
    .not('status', 'in', '("Inactive","Removed")')
    .order('time', { ascending: true });

  const toCircleMeeting = (l: any): CircleMeetingItem => ({
    leader_id: l.id,
    leader_name: l.name,
    circle_type: l.circle_type ?? undefined,
    day: l.day,
    time: l.time ?? 'TBD',
    frequency: l.frequency ?? 'Weekly',
    campus: l.campus ?? undefined,
  });

  const circlesToday: CircleMeetingItem[] = (circleLeadersRaw || [])
    .filter(l => doesCircleMeetOnDate(today, l.day, l.frequency, l.meeting_start_date))
    .map(toCircleMeeting);
  const circlesTomorrow: CircleMeetingItem[] = (circleLeadersRaw || [])
    .filter(l => doesCircleMeetOnDate(tomorrow, l.day, l.frequency, l.meeting_start_date))
    .map(toCircleMeeting);

  // 8. Birthdays today — this user's leaders with a birthday, filtered by today's month/day
  const { data: birthdayLeaders } = await supabase
    .from('circle_leaders')
    .select('id, name, campus, birthday, phone')
    .eq('acpd', user.name)
    .not('birthday', 'is', null)
    .neq('birthday', '')
    .not('status', 'in', '("Inactive","Removed")');

  const todayDate = new Date(today + 'T00:00:00');
  const todayMonth = todayDate.getMonth() + 1;
  const todayDay = todayDate.getDate();

  const birthdays: BirthdayItem[] = (birthdayLeaders || []).filter(l => {
    if (!l.birthday) return false;
    const raw = (l.birthday as string).trim();
    let month: number, day: number;
    if (raw.includes('/')) {
      // M/D/YYYY format
      const parts = raw.split('/');
      month = parseInt(parts[0], 10);
      day = parseInt(parts[1], 10);
    } else if (raw.includes('-')) {
      // YYYY-MM-DD format
      const parts = raw.split('-');
      month = parseInt(parts[1], 10);
      day = parseInt(parts[2], 10);
    } else {
      return false;
    }
    return month === todayMonth && day === todayDay;
  }).map(l => ({ id: l.id, name: l.name, campus: l.campus ?? undefined, birthday: l.birthday, phone: l.phone || undefined }));

  // 9. Board cards due today or overdue (owned boards + assigned cards)
  // Use a two-step approach: first get board/column IDs, then query cards by column
  let allCards: CardDigestItem[] = [];
  const colMap = new Map<string, { title: string; board_id: string }>();
  const boardMap = new Map<string, string>();
  const isCardOnActiveBoard = (c: any) => {
    const col = colMap.get(c.column_id);
    return Boolean(col && boardMap.has(col.board_id));
  };
  if (sectionPrefs.include_board_cards_owned || sectionPrefs.include_board_cards_assigned) {
    // Step 1: Get user's boards and their columns
    const { data: userBoards } = await supabase
      .from('project_boards')
      .select('id, title')
      .eq('user_id', user.id)
      .eq('is_archived', false);
    (userBoards || []).forEach(b => boardMap.set(b.id, b.title));
    const boardIds = Array.from(boardMap.keys());

    if (boardIds.length > 0) {
      const { data: cols } = await supabase
        .from('board_columns')
        .select('id, title, board_id')
        .in('board_id', boardIds);
      (cols || []).forEach(c => colMap.set(c.id, { title: c.title, board_id: c.board_id }));
    }
    const colIds = Array.from(colMap.keys());

    // Step 2: Get cards on owned boards
    let ownedCards: any[] = [];
    if (sectionPrefs.include_board_cards_owned && colIds.length > 0) {
      const { data } = await supabase
        .from('board_cards')
        .select('id, title, due_date, is_complete, column_id')
        .in('column_id', colIds)
        .eq('is_archived', false)
        .not('due_date', 'is', null)
        .lte('due_date', today)
        .eq('is_complete', false);
      ownedCards = data || [];
    }

    // Step 3: Get cards assigned to the user
    let assignedCards: any[] = [];
    if (sectionPrefs.include_board_cards_assigned) {
      const { data: assignmentRows } = await supabase
        .from('card_assignments')
        .select('card_id')
        .eq('user_id', user.id);
      const assignedCardIds = (assignmentRows || []).map(a => a.card_id);
      if (assignedCardIds.length > 0) {
        const { data } = await supabase
          .from('board_cards')
          .select('id, title, due_date, is_complete, column_id')
          .in('id', assignedCardIds)
          .eq('is_archived', false)
          .not('due_date', 'is', null)
          .lte('due_date', today)
          .eq('is_complete', false);
        assignedCards = data || [];

        // For assigned cards, we may need columns/boards not already in our maps
        const missingColIds = (assignedCards || [])
          .filter(c => !colMap.has(c.column_id))
          .map(c => c.column_id);
        if (missingColIds.length > 0) {
          const { data: extraCols } = await supabase
            .from('board_columns')
            .select('id, title, board_id')
            .in('id', missingColIds);
          const extraBoardIds = new Set<string>();
          (extraCols || []).forEach(c => {
            colMap.set(c.id, { title: c.title, board_id: c.board_id });
            if (!boardMap.has(c.board_id)) extraBoardIds.add(c.board_id);
          });
          if (extraBoardIds.size > 0) {
            const { data: extraBoards } = await supabase
              .from('project_boards')
              .select('id, title')
              .in('id', Array.from(extraBoardIds))
              .eq('is_archived', false);
            (extraBoards || []).forEach(b => boardMap.set(b.id, b.title));
          }
        }
      }
    }

    // Merge and deduplicate by card id
    const cardDedupe = new Map<string, any>();
    [...ownedCards, ...assignedCards.filter(isCardOnActiveBoard)].forEach(c => { if (!cardDedupe.has(c.id)) cardDedupe.set(c.id, c); });

    // Fetch assignee names for all cards
    const cardIds = Array.from(cardDedupe.keys());
    const assigneeMap: Record<string, string[]> = {};
    if (cardIds.length > 0) {
      const { data: assignments } = await supabase
        .from('card_assignments')
        .select('card_id, users!inner(name)')
        .in('card_id', cardIds);
      (assignments || []).forEach((a: any) => {
        if (!assigneeMap[a.card_id]) assigneeMap[a.card_id] = [];
        if (a.users?.name) assigneeMap[a.card_id].push(a.users.name);
      });
    }

    allCards = Array.from(cardDedupe.values()).map((c: any): CardDigestItem => {
      const col = colMap.get(c.column_id);
      return {
        id: c.id,
        title: c.title,
        due_date: c.due_date,
        board_name: col ? (boardMap.get(col.board_id) || 'Unknown Board') : 'Unknown Board',
        board_id: col?.board_id || '',
        column_name: col?.title || '',
        assignees: assigneeMap[c.id] || [],
      };
    });
  }

  const cardsDueToday = allCards.filter(c => c.due_date === today);
  const cardsOverdue = allCards.filter(c => c.due_date !== null && c.due_date! < today);

  // 10. Checklist items with due dates (on user's cards)
  let allChecklist: ChecklistDigestItem[] = [];
  if (sectionPrefs.include_checklist_items) {
    // Gather all card IDs from the user's boards + assigned cards
    const userCardIds = new Set<string>(allCards.map(c => c.id));

    // Also include all cards from owned boards (not just due ones)
    if (colMap.size > 0) {
      const { data: allBoardCards } = await supabase
        .from('board_cards')
        .select('id')
        .in('column_id', Array.from(colMap.keys()))
        .eq('is_archived', false);
      (allBoardCards || []).forEach(c => userCardIds.add(c.id));
    }

    const { data: assignedRows } = await supabase
      .from('card_assignments')
      .select('card_id')
      .eq('user_id', user.id);
    const checklistAssignedCardIds = (assignedRows || []).map(a => a.card_id);
    if (checklistAssignedCardIds.length > 0) {
      const { data: checklistAssignedCards } = await supabase
        .from('board_cards')
        .select('id, column_id')
        .in('id', checklistAssignedCardIds)
        .eq('is_archived', false);
      const missingAssignedChecklistCols = (checklistAssignedCards || [])
        .filter(c => !colMap.has(c.column_id))
        .map(c => c.column_id);
      if (missingAssignedChecklistCols.length > 0) {
        const { data: extraCols } = await supabase
          .from('board_columns')
          .select('id, title, board_id')
          .in('id', missingAssignedChecklistCols);
        const extraBoardIds = new Set<string>();
        (extraCols || []).forEach(c => {
          colMap.set(c.id, { title: c.title, board_id: c.board_id });
          if (!boardMap.has(c.board_id)) extraBoardIds.add(c.board_id);
        });
        if (extraBoardIds.size > 0) {
          const { data: extraBoards } = await supabase
            .from('project_boards')
            .select('id, title')
            .in('id', Array.from(extraBoardIds))
            .eq('is_archived', false);
          (extraBoards || []).forEach(b => boardMap.set(b.id, b.title));
        }
      }
      (checklistAssignedCards || []).filter(isCardOnActiveBoard).forEach(c => userCardIds.add(c.id));
    }

    if (userCardIds.size > 0) {
      // Get checklists with their parent card info
      const { data: checklists } = await supabase
        .from('card_checklists')
        .select('id, title, due_date, is_completed, card_id')
        .eq('is_completed', false)
        .not('due_date', 'is', null)
        .lte('due_date', today)
        .in('card_id', Array.from(userCardIds));

      // Fetch card info for these checklists
      const clCardIds = Array.from(new Set((checklists || []).map(cl => cl.card_id)));
      const cardInfoMap = new Map<string, { title: string; column_id: string }>();
      if (clCardIds.length > 0) {
        const { data: cardInfos } = await supabase
          .from('board_cards')
          .select('id, title, column_id')
          .in('id', clCardIds)
          .eq('is_archived', false);
        (cardInfos || []).forEach(ci => cardInfoMap.set(ci.id, { title: ci.title, column_id: ci.column_id }));

        // Ensure we have column/board info for these cards too
        const missingCols = (cardInfos || []).filter(ci => !colMap.has(ci.column_id)).map(ci => ci.column_id);
        if (missingCols.length > 0) {
          const { data: extraCols } = await supabase
            .from('board_columns')
            .select('id, title, board_id')
            .in('id', missingCols);
          const extraBoardIds = new Set<string>();
          (extraCols || []).forEach(c => {
            colMap.set(c.id, { title: c.title, board_id: c.board_id });
            if (!boardMap.has(c.board_id)) extraBoardIds.add(c.board_id);
          });
          if (extraBoardIds.size > 0) {
            const { data: extraBoards } = await supabase
              .from('project_boards')
              .select('id, title')
              .in('id', Array.from(extraBoardIds))
              .eq('is_archived', false);
            (extraBoards || []).forEach(b => boardMap.set(b.id, b.title));
          }
        }
      }

      allChecklist = (checklists || []).map((cl: any): ChecklistDigestItem => {
        const cardInfo = cardInfoMap.get(cl.card_id);
        const col = cardInfo ? colMap.get(cardInfo.column_id) : undefined;
        return {
          id: cl.id,
          text: cl.title,
          due_date: cl.due_date,
          card_title: cardInfo?.title || 'Unknown Card',
          card_id: cl.card_id,
          board_name: col ? (boardMap.get(col.board_id) || 'Unknown Board') : 'Unknown Board',
          board_id: col?.board_id || '',
        };
      });
    }
  }

  const checklistDueToday = allChecklist.filter(c => c.due_date === today);
  const checklistOverdue = allChecklist.filter(c => c.due_date !== null && c.due_date! < today);

  // Prayer requests due today or overdue
  const { data: leaderPrayersRaw } = await supabase
    .from('acpd_prayer_points')
    .select('id, content, pray_date, circle_leader_id, circle_leaders!inner(name, campus)')
    .eq('user_id', user.id)
    .eq('is_answered', false)
    .not('pray_date', 'is', null)
    .lte('pray_date', today)
    .order('pray_date', { ascending: true });

  const { data: generalPrayersRaw } = await supabase
    .from('general_prayer_points')
    .select('id, content, pray_date')
    .eq('user_id', user.id)
    .eq('is_answered', false)
    .not('pray_date', 'is', null)
    .lte('pray_date', today)
    .order('pray_date', { ascending: true });

  const allPrayers: PrayerRequestItem[] = [
    ...(leaderPrayersRaw || []).map((p: any): PrayerRequestItem => ({
      id: p.id, content: p.content, pray_date: p.pray_date,
      circle_leader_id: p.circle_leader_id,
      leader_name: p.circle_leaders?.name ?? undefined,
      leader_campus: p.circle_leaders?.campus ?? undefined,
      is_general: false,
    })),
    ...(generalPrayersRaw || []).map((p: any): PrayerRequestItem => ({
      id: p.id, content: p.content, pray_date: p.pray_date,
      is_general: true,
    })),
  ];

  // Apply email section preferences — zero out disabled sections
  return {
    user,
    date: today,
    birthdays: sectionPrefs.include_birthdays ? birthdays : [],
    cards: {
      dueToday: cardsDueToday,
      overdue: cardsOverdue,
    },
    checklistItems: {
      dueToday: checklistDueToday,
      overdue: checklistOverdue,
    },
    circleVisits: { today: visitsToday, thisWeek: visitsThisWeek },
    upcomingVisits,
    recentNotes,
    upcomingCircles: sectionPrefs.include_upcoming_meetings
      ? { today: circlesToday, tomorrow: circlesTomorrow }
      : { today: [], tomorrow: [] },
    encouragements: sectionPrefs.include_planned_encouragements
      ? { dueToday: encsDueToday, overdue: encsOverdue }
      : { dueToday: [], overdue: [] },
    followUps: sectionPrefs.include_follow_ups
      ? { dueToday: fuDueToday, overdue: fuOverdue }
      : { dueToday: [], overdue: [] },
    prayerRequests: {
      dueToday: allPrayers.filter(p => p.pray_date === today),
      overdue:  allPrayers.filter(p => p.pray_date < today),
    },
  };
}

/**
 * Build a demo digest with fake data (for testing when real DB has nothing due)
 */
function buildDemoDigest(user: { id: string; name: string; email: string }, today: string): PersonalDigestData {
  const yesterday = getDateOffset(today, -1);
  const threeDaysAgo = getDateOffset(today, -3);
  const tomorrow = getDateOffset(today, 1);

  return {
    user,
    date: today,
    birthdays: [
      { id: 101, name: 'Sarah Johnson', campus: 'Main Campus', birthday: today, phone: '5551234567' },
      { id: 102, name: 'David Kim', campus: 'North Campus', birthday: today },
    ],
    cards: {
      dueToday: [
        { id: 'demo-card-1', title: 'Update welcome packet design', due_date: today, board_name: 'Onboarding Project', board_id: 'demo-board-1', column_name: 'In Progress', assignees: ['Sarah Johnson', 'Mike Chen'] },
        { id: 'demo-card-2', title: 'Review volunteer training materials', due_date: today, board_name: 'Training Board', board_id: 'demo-board-2', column_name: 'To Do', assignees: ['Test User'] },
      ],
      overdue: [
        { id: 'demo-card-3', title: 'Finalize event budget spreadsheet', due_date: threeDaysAgo, board_name: 'Events Planning', board_id: 'demo-board-3', column_name: 'Blocked', assignees: [] },
      ],
    },
    checklistItems: {
      dueToday: [
        { id: 'demo-cl-1', text: 'Send invitations to new members', due_date: today, card_title: 'Update welcome packet design', card_id: 'demo-card-1', board_name: 'Onboarding Project', board_id: 'demo-board-1' },
      ],
      overdue: [
        { id: 'demo-cl-2', text: 'Book venue for leadership retreat', due_date: yesterday, card_title: 'Plan Q4 retreat', card_id: 'demo-card-4', board_name: 'Events Planning', board_id: 'demo-board-3' },
      ],
    },
    circleVisits: {
      today: [
        { id: 'demo-1', visit_date: today, leader_id: 42, leader_name: 'Sarah Johnson', leader_campus: 'Main Campus', previsit_note: 'Discuss vision for fall semester' },
      ],
      thisWeek: [
        { id: 'demo-2', visit_date: tomorrow, leader_id: 67, leader_name: 'Mike Chen', leader_campus: 'North Campus', previsit_note: null },
      ],
    },
    encouragements: {
      dueToday: [
        { id: 1, circle_leader_id: 42, leader_name: 'Sarah Johnson', leader_campus: 'Main Campus', encourage_method: 'text', message_date: today, note: 'Great job with last week\'s group!' },
      ],
      overdue: [
        { id: 2, circle_leader_id: 67, leader_name: 'Mike Chen', leader_campus: 'North Campus', encourage_method: 'email', message_date: yesterday, note: null },
      ],
    },
    followUps: {
      dueToday: [
        { id: 89, name: 'James Rivera', campus: 'South Campus', follow_up_date: today },
      ],
      overdue: [
        { id: 94, name: 'Lisa Park', campus: 'East Campus', follow_up_date: threeDaysAgo },
      ],
    },
    upcomingVisits: [
      { id: 'demo-3', visit_date: getDateOffset(today, 10), leader_id: 42, leader_name: 'Sarah Johnson', leader_campus: 'Main Campus', previsit_note: 'Follow up on fall plans' },
      { id: 'demo-4', visit_date: getDateOffset(today, 14), leader_id: 67, leader_name: 'Mike Chen', leader_campus: 'North Campus', previsit_note: null },
    ],
    recentNotes: [
      { id: 1, circle_leader_id: 42, leader_name: 'Sarah Johnson', leader_campus: 'Main Campus', content: 'Discussed fall semester plans and leadership development goals for the team.', created_at: yesterday },
      { id: 2, circle_leader_id: 67, leader_name: 'Mike Chen', leader_campus: 'North Campus', content: 'Checked in about new member integration process.', created_at: threeDaysAgo },
    ],
    upcomingCircles: {
      today: [
        { leader_id: 42, leader_name: 'Sarah Johnson', circle_type: 'Women', day: getDayName(today), time: '7:00 PM', frequency: 'Weekly', campus: 'Main Campus' },
        { leader_id: 89, leader_name: 'James Rivera', circle_type: 'Men', day: getDayName(today), time: '6:30 PM', frequency: '1st, 3rd', campus: 'South Campus' },
      ],
      tomorrow: [
        { leader_id: 67, leader_name: 'Mike Chen', circle_type: 'Mixed', day: getDayName(tomorrow), time: '6:00 PM', frequency: 'Weekly', campus: 'North Campus' },
      ],
    },
    prayerRequests: { dueToday: [], overdue: [] },
  };
}

/** Verify request is from the cron job or an admin */
function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  // Fail closed: a missing CRON_SECRET must never authorize the caller.
  if (!cronSecret) return false;
  return authHeader === `Bearer ${cronSecret}`;
}

/**
 * Get the current hour in CST (America/Chicago).
 * Returns 0-23.
 */
function getCurrentCSTHour(): number {
  const now = new Date();
  // Use Intl to get the current hour in CST
  const cstHourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    hour12: false,
  }).format(now);
  return parseInt(cstHourStr, 10);
}

/**
 * Check if a user should receive a digest right now based on their frequency setting.
 * Emails are sent every N hours starting at 4am CST.
 * e.g. frequency=8 → send at hours 4, 12, 20 CST
 *      frequency=12 → send at hours 4, 16 CST
 *      frequency=24 → send at hour 4 CST
 */
function shouldSendDigest(frequencyHours: number, currentCSTHour: number): boolean {
  const freq = frequencyHours || 24;
  // Offset so 4am CST is the starting point (hour 0 of the cycle)
  const offsetHour = (currentCSTHour - 4 + 24) % 24;
  return offsetHour % freq === 0;
}

/**
 * POST /api/daily-summary
 * Sends personal digest emails to subscribed users whose frequency interval matches
 * the current CST hour. The Netlify cron calls this every hour.
 * Accepts { force: true, testEmail: "..." } to send a demo to a specific address.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const force: boolean = body.force === true;
    const testEmail: string | undefined = body.testEmail;

    const today = getTodayDate();

    // Test mode: send demo digest to a specified address
    if (force && testEmail) {
      const demoData = buildDemoDigest({ id: 'test', name: 'Test User', email: testEmail }, today);
      const result = await sendPersonalDigestEmail(demoData);
      return NextResponse.json({
        success: result.success,
        message: result.success ? `Demo digest sent to ${testEmail}` : result.error,
        mode: 'demo',
      });
    }

    const supabase = getSupabaseServiceClient();
    const currentCSTHour = getCurrentCSTHour();

    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id, name, email, daily_email_frequency_hours, last_digest_sent_at')
      .eq('daily_email_subscribed', true)
      .not('email', 'is', null);

    if (usersError) {
      console.error('Error fetching subscribed users:', usersError);
      return NextResponse.json({ error: usersError.message }, { status: 500 });
    }

    if (!users || users.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No users are subscribed to daily digests.',
        sent: 0,
        skipped: 0,
        currentCSTHour,
      });
    }

    let sent = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const user of users) {
      const frequencyHours = user.daily_email_frequency_hours || 24;

      // Check if this user's frequency matches the current CST hour
      if (!force && !shouldSendDigest(frequencyHours, currentCSTHour)) {
        skipped++;
        continue;
      }

      // Guard against double-sends: skip if we sent within the last (frequency - 1) hours
      if (!force && user.last_digest_sent_at) {
        const lastSent = new Date(user.last_digest_sent_at);
        const hoursSinceLastSend = (Date.now() - lastSent.getTime()) / (1000 * 60 * 60);
        if (hoursSinceLastSend < frequencyHours - 0.5) {
          skipped++;
          continue;
        }
      }

      try {
        const digestData = await buildDigestForUser(supabase, user, today);

        const hasContent =
          (digestData.cards?.dueToday?.length || 0) > 0 ||
          (digestData.cards?.overdue?.length || 0) > 0 ||
          (digestData.checklistItems?.dueToday?.length || 0) > 0 ||
          (digestData.checklistItems?.overdue?.length || 0) > 0 ||
          digestData.circleVisits.today.length > 0 ||
          digestData.circleVisits.thisWeek.length > 0 ||
          digestData.encouragements.dueToday.length > 0 ||
          digestData.encouragements.overdue.length > 0 ||
          digestData.followUps.dueToday.length > 0 ||
          digestData.followUps.overdue.length > 0;

        // Always send even if no content (the email will show the "all clear" message)
        const result = await sendPersonalDigestEmail(digestData);
        if (result.success) {
          sent++;
          console.log(`Digest sent to ${user.email} (freq=${frequencyHours}h, ${hasContent ? 'with items' : 'all clear'})`);

          // Update last_digest_sent_at
          await supabase
            .from('users')
            .update({ last_digest_sent_at: new Date().toISOString() })
            .eq('id', user.id);
        } else {
          errors.push(`${user.email}: ${result.error}`);
        }
      } catch (err: any) {
        console.error(`Error building digest for ${user.email}:`, err);
        errors.push(`${user.email}: ${err.message}`);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Daily digests processed`,
      sent,
      skipped,
      errors: errors.length > 0 ? errors : undefined,
      total: users.length,
      currentCSTHour,
    });
  } catch (error: any) {
    console.error('Error in daily summary POST:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/daily-summary
 * Preview the digest data for the current user (or all users if admin).
 * Requires Authorization: Bearer {CRON_SECRET}
 */
export async function GET(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const today = getTodayDate();
    const supabase = getSupabaseServiceClient();

    const { data: users, error } = await supabase
      .from('users')
      .select('id, name, email, daily_email_subscribed')
      .not('email', 'is', null);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({
      success: true,
      today,
      subscribedCount: (users || []).filter(u => u.daily_email_subscribed).length,
      totalUsers: (users || []).length,
      users: (users || []).map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        subscribed: u.daily_email_subscribed,
      })),
    });
  } catch (error: any) {
    console.error('Error in daily summary GET:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
