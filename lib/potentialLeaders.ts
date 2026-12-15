/**
 * Potential Leaders — who in a circle shows the early signs of a next leader.
 *
 * Pure and side-effect free so the API route stays thin and the judgement is
 * testable. The inputs are things RADIUS already holds: the roster, per-person
 * attendance (CCB facts merged with the leader's own submissions), and the text
 * of the circle's event summaries.
 *
 * What this is NOT: a verdict. Showing up is necessary for leading and nowhere
 * near sufficient, and a leader who never names anyone in a write-up gives the
 * mention signal nothing to read. So the output is a short list with the
 * evidence spelled out, for an ACPD to raise in a coaching conversation — the
 * leader knows things about these people that no attendance record does.
 *
 * No AI. Mentions are found by matching roster names in the summary text, which
 * has two honest limits: a nickname outside NICKNAMES is missed, and a first
 * name shared by two members only counts when the last name or initial follows.
 */
import { DateTime } from 'luxon';

const ZONE = 'America/Chicago';

// ───────────────────────────────────────────────────────────────────────────
// Inputs
// ───────────────────────────────────────────────────────────────────────────

export interface CandidateRosterMember {
  ccbId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  birthday?: string | null;
  /** First time RADIUS saw them on the roster; epoch for pre-migration rows. */
  addedAt?: string | null;
}

/** One meeting the circle actually held, and who was there. */
export interface HeldMeeting {
  date: string; // YYYY-MM-DD
  attendeeIds: string[];
}

/** What the leader wrote about one meeting. */
export interface SummaryText {
  date: string; // YYYY-MM-DD
  /** Topic and the leader's narrative. */
  narrative: string;
  /** The prayer-requests field, kept apart: being prayed for is not leading. */
  prayerRequests: string;
}

export interface PotentialLeadersInput {
  roster: CandidateRosterMember[];
  /** Every held meeting on record, any age — tenure reads the whole history. */
  meetings: HeldMeeting[];
  summaries: SummaryText[];
  /** The circle's current leader and co-leader, who are never candidates. */
  leaderNames: string[];
  /**
   * People who already lead a circle somewhere else. Someone who leads their
   * own circle and attends this one faithfully is not a next leader to find.
   * Matched by CCB id; `names` covers leaders whose record carries no id.
   */
  existingLeaders?: { ccbIds: string[]; names: string[] };
  windowStart: string; // YYYY-MM-DD inclusive
  today: string; // YYYY-MM-DD
}

// ───────────────────────────────────────────────────────────────────────────
// Output
// ───────────────────────────────────────────────────────────────────────────

export type CandidateTier = 'strong' | 'watch' | 'none';

export interface MentionEvidence {
  date: string;
  /** The sentence the name appeared in, trimmed. Never from a prayer request. */
  snippet: string;
  kind: 'leadership' | 'general';
}

export interface PotentialLeaderCandidate {
  ccbId: string;
  name: string;
  tier: CandidateTier;
  /** 0–100, used to order people inside a tier. Not a grade of the person. */
  score: number;
  attendance: {
    attended: number;
    /** Meetings held since this person's first one (or the window start). */
    eligible: number;
    rate: number | null; // 0–1
    lastAttended: string | null;
    /** How many of the circle's three most recent meetings they were at. */
    recentOfLastThree: number;
    /**
     * One entry per meeting in the window, oldest first: there, missed, or
     * held before this person had ever come.
     */
    pattern: Array<'present' | 'absent' | 'before'>;
  };
  tenure: {
    firstSeen: string | null;
    months: number | null;
    /** True when they predate our records, so the real tenure is longer. */
    atLeast: boolean;
  };
  mentions: {
    leadership: number;
    general: number;
    prayer: number;
    evidence: MentionEvidence[];
  };
  /** Plain-language reasons, strongest first. */
  reasons: string[];
  ageUnknown: boolean;
}

export interface PotentialLeadersReport {
  windowStart: string;
  today: string;
  meetingsInWindow: number;
  summariesInWindow: number;
  /** Summaries in the window that named at least one roster member. */
  summariesNamingMembers: number;
  /** False when the window holds too few meetings to say anything. */
  enoughData: boolean;
  candidates: PotentialLeaderCandidate[];
  excluded: { leaders: number; otherLeaders: number; minors: number };
}

// ───────────────────────────────────────────────────────────────────────────
// Tunables
// ───────────────────────────────────────────────────────────────────────────

/** Below this many held meetings in the window the report declines to rank. */
export const MIN_MEETINGS_FOR_REPORT = 4;

const WEIGHTS = { consistency: 40, recency: 10, tenure: 15, mentions: 35 };
/** Months in the circle at which tenure stops adding to the score. */
const TENURE_FULL_MONTHS = 9;
const MAX_EVIDENCE = 4;
const SNIPPET_MAX = 180;

// Rows with added_at at the Unix epoch predate the added_at migration
// (2026-06-14): the member was already on the roster then, joined unknown.
const ADDED_AT_RELIABLE_FLOOR = '1971-01-01';
const ADDED_AT_MIGRATION_DATE = '2026-06-14';

// First names that are also ordinary words. Alone they match too much
// ("God's grace", "we will"), so they only count with a last name or initial.
const WORD_NAMES = new Set([
  'grace', 'hope', 'faith', 'joy', 'will', 'chase', 'hunter', 'art', 'rose', 'summer',
  'autumn', 'christian', 'angel', 'destiny', 'pat', 'may', 'april', 'june', 'dawn',
  'sunny', 'chance', 'trinity', 'charity', 'mercy', 'page', 'rich', 'miles', 'lane',
  'guy', 'skip', 'bud', 'ivy', 'holly', 'king', 'prince', 'love', 'blessing', 'precious',
  'genesis', 'eden', 'heaven', 'journey', 'justice', 'honor', 'victory', 'serenity',
]);

// First names a circle also meets in the Bible. A summary that says "we studied
// how David trusted God" is not about the member named David, so a bare first
// name from this list is ignored whenever the sentence reads like Scripture.
const BIBLE_NAMES = new Set([
  'mark', 'john', 'james', 'luke', 'matthew', 'peter', 'paul', 'timothy', 'titus', 'ruth',
  'esther', 'daniel', 'joshua', 'samuel', 'job', 'jude', 'micah', 'joel', 'amos', 'jonah',
  'david', 'mary', 'martha', 'joseph', 'abraham', 'moses', 'noah', 'jacob', 'isaac', 'sarah',
  'rachel', 'hannah', 'elizabeth', 'stephen', 'philip', 'andrew', 'thomas', 'adam', 'eve',
  'elijah', 'isaiah', 'jeremiah', 'ezra', 'nathan', 'solomon', 'gideon', 'caleb', 'aaron',
  'miriam', 'deborah', 'rebekah', 'rebecca', 'leah', 'naomi', 'lydia', 'priscilla', 'silas',
  'barnabas', 'simon', 'matt', 'tim', 'dan', 'sam', 'josh', 'jon', 'abby', 'jake', 'steve',
]);

const SCRIPTURE_CONTEXT = /\b(?:book of|gospel|chapters?|verses?|scripture|passage|story of|psalms?|proverbs|parable|testament|epistle|apostle|prophet|disciples?|pharisees?|israel|jesus|christ|god|lord|bible|king|studied|studying|study of|read(?:ing)? (?:through|in|from))\b/i;

// Words that mark a sentence as being about a need, not a contribution.
const CARE_CUE = /\b(?:surgery|hospital|sick|illness|diagnos\w+|cancer|passed away|funeral|grie[fv]\w*|lost (?:his|her|their) (?:job|mom|dad|mother|father|husband|wife)|struggl\w+|healing|recover\w+|health|treatment|chemo\w*|injur\w+|miscarr\w+|divorce|laid off|unemploy\w+|prayers?|praying)\b/i;


// Formal name → the short forms a leader is likely to write. Kept short on
// purpose: every pair here is a chance to match the wrong person.
const NICKNAMES: Record<string, string[]> = {
  michael: ['mike'], christopher: ['chris'], christina: ['chris', 'tina'], christine: ['chris'],
  matthew: ['matt'], nicholas: ['nick'], joseph: ['joe', 'joey'], joshua: ['josh'],
  daniel: ['dan', 'danny'], benjamin: ['ben'], samuel: ['sam'], samantha: ['sam'],
  alexander: ['alex'], alexandra: ['alex'], andrew: ['andy'], anthony: ['tony'],
  william: ['liam', 'billy'], robert: ['bobby', 'robbie'], richard: ['rick'], james: ['jim', 'jimmy'],
  thomas: ['tom', 'tommy'], timothy: ['tim'], jonathan: ['jon'], zachary: ['zach', 'zack'],
  jacob: ['jake'], nathaniel: ['nate'], nathan: ['nate'], steven: ['steve'], stephen: ['steve'],
  gregory: ['greg'], jeffrey: ['jeff'], kenneth: ['ken', 'kenny'], ronald: ['ron'],
  david: ['dave'], edward: ['ed', 'eddie'], patrick: ['paddy'], phillip: ['phil'], philip: ['phil'],
  elizabeth: ['liz', 'beth', 'lizzie', 'eliza'], katherine: ['kate', 'katie', 'kathy'],
  kathryn: ['kate', 'katie', 'kathy'], catherine: ['cate', 'cathy', 'katie'],
  jennifer: ['jen', 'jenn', 'jenny'], jessica: ['jess'], rebecca: ['becca', 'becky'],
  stephanie: ['steph'], victoria: ['vicky', 'tori'], margaret: ['maggie', 'meg'],
  kimberly: ['kim'], deborah: ['deb', 'debbie'], cynthia: ['cindy'], patricia: ['patty', 'trish'],
  susan: ['susie'], abigail: ['abby'], madison: ['maddie'], natalie: ['nat'], amanda: ['mandy'],
  pamela: ['pam'], melissa: ['mel'], melanie: ['mel'], allison: ['ali', 'allie'],
  gabriel: ['gabe'], gabriella: ['gabby'], isabella: ['bella', 'izzy'], olivia: ['liv'],
};

// Things a person does that a future leader tends to do. Matched in the same
// sentence as the name.
const LEADERSHIP_CUE = new RegExp(
  '\\b(' +
    [
      'led', 'lead', 'leads', 'leading', 'co-?led', 'co-?lead\\w*',
      'facilitat\\w+', 'taught', 'teach(?:es|ing)?',
      'host(?:ed|ing|s)?', 'organi[sz]\\w+', 'coordinat\\w+', 'planned',
      'stepped up', 'stepping up', 'volunteer\\w*', 'filled in', 'filling in', 'covered for',
      'took charge', 'ran (?:the|our)', 'in charge of',
      'opened (?:us |the group |the night )?(?:up )?in prayer', 'closed (?:us |the group |the night )?(?:out )?in prayer',
      'prayed over', 'prayed for (?:us|the group|everyone|each)',
      'shared (?:his|her|their) (?:testimony|story)', 'gave (?:his|her|their) testimony',
      'brought (?:the |a |some )?(?:food|snacks?|dinner|dessert|meal|breakfast|lunch|coffee)',
      'provided (?:the |a |some )?(?:food|snacks?|dinner|dessert|meal)',
      'welcom(?:ed|ing)', 'invited', 'followed up', 'reached out', 'checked in on',
      'mentor\\w*', 'discipl\\w+', 'apprentic\\w*', 'encourag(?:ed|ing) (?:the group|everyone|us)',
      'set up', 'cleaned up',
    ].join('|') +
    ')\\b',
  'i',
);

// ───────────────────────────────────────────────────────────────────────────
// Names
// ───────────────────────────────────────────────────────────────────────────

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeName(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .replace(/[^a-z' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A co-leader field can hold "Sam & Jo Rivera" or "Sam Rivera, Jo Rivera". */
function splitLeaderNames(raw: string): string[] {
  return raw
    .split(/\s*(?:&|,|\/|\band\b)\s*/i)
    .map((part) => normalizeName(part))
    .filter(Boolean);
}

function isLeader(member: CandidateRosterMember, leaderNames: string[]): boolean {
  const full = normalizeName(member.fullName || `${member.firstName} ${member.lastName}`);
  const first = normalizeName(member.firstName);
  const last = normalizeName(member.lastName);
  for (const raw of leaderNames) {
    const whole = normalizeName(raw);
    if (!whole) continue;
    if (whole === full) return true;
    const parts = splitLeaderNames(raw);
    // "Sam & Jo Rivera": the surname rides on the last part only.
    const sharedLast = parts.length > 1 ? parts[parts.length - 1].split(' ').slice(1).join(' ') : '';
    for (const part of parts) {
      if (part === full) return true;
      const words = part.split(' ');
      const partFirst = words[0];
      const partLast = words.slice(1).join(' ') || sharedLast;
      if (partFirst === first && partLast && partLast === last) return true;
    }
  }
  return false;
}

interface NameMatcher {
  ccbId: string;
  pattern: RegExp;
}

/**
 * One regex per member, matching the forms a leader actually writes:
 * "Sarah Johnson", "Sarah J." and — only when nobody else on the roster shares
 * it and it is not an everyday word — plain "Sarah". Case-sensitive on the
 * first letter so "will" the verb is never "Will" the member's surname form.
 */
function buildMatchers(everyone: CandidateRosterMember[], leaderNames: string[] = []): NameMatcher[] {
  const firstNameCounts = new Map<string, number>();
  const formsFor = (member: CandidateRosterMember): string[] => {
    const first = normalizeName(member.firstName).split(' ')[0] || '';
    return first ? [first, ...(NICKNAMES[first] ?? [])] : [];
  };
  for (const member of everyone) {
    for (const form of new Set(formsFor(member))) {
      firstNameCounts.set(form, (firstNameCounts.get(form) ?? 0) + 1);
    }
  }
  // A leader who is not on the cached roster still owns their first name:
  // "Sam led" must not be credited to a member who is also a Sam.
  for (const raw of leaderNames) {
    for (const part of splitLeaderNames(raw)) {
      const first = part.split(' ')[0];
      if (!first) continue;
      const onRoster = everyone.some((member) => isLeader(member, [raw]) && formsFor(member).includes(first));
      if (onRoster) continue;
      for (const form of new Set([first, ...(NICKNAMES[first] ?? [])])) {
        firstNameCounts.set(form, (firstNameCounts.get(form) ?? 0) + 1);
      }
    }
  }

  const titleCase = (word: string) =>
    word.replace(/(^|[ '-])([a-z])/g, (_m, lead: string, ch: string) => lead + ch.toUpperCase());

  const matchers: NameMatcher[] = [];
  for (const member of everyone) {
    const forms = formsFor(member);
    const last = normalizeName(member.lastName);
    if (forms.length === 0) continue;

    const alternatives: string[] = [];
    for (const form of forms) {
      const first = escapeRegex(titleCase(form));
      if (last) {
        const lastWord = escapeRegex(titleCase(last));
        alternatives.push(`${first}\\s+${lastWord}`);
        alternatives.push(`${first}\\s+${lastWord.charAt(0)}\\b\\.?`);
      }
      const unique = (firstNameCounts.get(form) ?? 0) === 1;
      if (unique && form.length >= 3 && !WORD_NAMES.has(form)) alternatives.push(first);
    }
    if (alternatives.length === 0) continue;

    // Longest first so "Sarah Johnson" is consumed whole, not as "Sarah".
    alternatives.sort((a, b) => b.length - a.length);
    matchers.push({
      ccbId: member.ccbId,
      pattern: new RegExp(`(?<![A-Za-z])(?:${alternatives.join('|')})(?:['’]s)?(?![A-Za-z])`, 'g'),
    });
  }
  return matchers;
}

// ───────────────────────────────────────────────────────────────────────────
// Mentions
// ───────────────────────────────────────────────────────────────────────────

function splitSentences(text: string): string[] {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\\n/g, '\n')
    // "Sarah J. led" must not end a sentence at the initial.
    .replace(/\b([A-Z])\.(?=\s+[a-z])/g, '$1')
    .split(/(?<=[.!?])\s+|\n+|\s*[;•]\s*/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function splitClauses(sentence: string): string[] {
  return sentence
    .split(/,?\s+(?:so|but|while|because|since|although|though)\s+/i)
    .map((clause) => clause.trim())
    .filter(Boolean);
}

/** "pray for Sarah", "prayers for Sarah's mom" — the name is who is prayed FOR. */
function isPrayedFor(sentence: string, matchIndex: number): boolean {
  const before = sentence.slice(Math.max(0, matchIndex - 40), matchIndex).toLowerCase();
  return /\bpray(?:er|ers|ing|ed|s)?\b(?:\s+\w+){0,3}?\s+(?:for|over|with)\s+(?:\w+\s+){0,2}$/.test(before)
    || /\b(?:lift(?:ing)? up|keep|continue to pray)\s+(?:\w+\s+){0,2}$/.test(before);
}

type MentionKind = 'leadership' | 'general' | 'prayer';

interface PersonMentions {
  /** kind → the dates that kind was seen on (one per meeting, not per sentence). */
  dates: Record<MentionKind, Set<string>>;
  evidence: MentionEvidence[];
}

function trimSnippet(sentence: string): string {
  const clean = sentence.replace(/\s+/g, ' ').trim();
  return clean.length > SNIPPET_MAX ? `${clean.slice(0, SNIPPET_MAX - 1).trimEnd()}…` : clean;
}

function collectMentions(
  summaries: SummaryText[],
  matchers: NameMatcher[],
): { byPerson: Map<string, PersonMentions>; summariesNamingMembers: number } {
  const byPerson = new Map<string, PersonMentions>();
  const entryFor = (ccbId: string): PersonMentions => {
    let entry = byPerson.get(ccbId);
    if (!entry) {
      entry = { dates: { leadership: new Set(), general: new Set(), prayer: new Set() }, evidence: [] };
      byPerson.set(ccbId, entry);
    }
    return entry;
  };

  let summariesNamingMembers = 0;
  const ordered = [...summaries].sort((a, b) => b.date.localeCompare(a.date));

  for (const summary of ordered) {
    let named = false;
    const seenSnippets = new Set<string>();

    const scan = (text: string, isPrayerField: boolean) => {
      for (const sentence of splitSentences(text)) {
        // The cue has to sit in the same clause as the name: in "Tom was sick
        // so Ana led", only Ana led.
        for (const clause of splitClauses(sentence)) {
          for (const matcher of matchers) {
            matcher.pattern.lastIndex = 0;
            const match = matcher.pattern.exec(clause);
            if (!match) continue;

            const after = clause.slice(match.index + match[0].length);
            const bare = match[0].replace(/['\u2019]s$/, '');
            const bareFirstName = !/\s/.test(bare);
            // "John 3", "Mark 4:1" — a reference, whoever is on the roster.
            if (bareFirstName && /^\s+\d/.test(after)) continue;
            if (bareFirstName && BIBLE_NAMES.has(bare.toLowerCase()) && SCRIPTURE_CONTEXT.test(sentence)) continue;

            named = true;
            const entry = entryFor(matcher.ccbId);

            let kind: MentionKind;
            if (isPrayerField || isPrayedFor(clause, match.index)) kind = 'prayer';
            else if (LEADERSHIP_CUE.test(clause)) kind = 'leadership';
            else if (CARE_CUE.test(clause)) kind = 'prayer';
            else kind = 'general';

            entry.dates[kind].add(summary.date);
            if (kind === 'prayer') continue;

            const snippet = trimSnippet(sentence);
            const key = `${matcher.ccbId}|${snippet}`;
            if (seenSnippets.has(key)) continue;
            seenSnippets.add(key);
            entry.evidence.push({ date: summary.date, snippet, kind });
          }
        }
      }
    };

    scan(summary.narrative, false);
    scan(summary.prayerRequests, true);
    if (named) summariesNamingMembers += 1;
  }

  return { byPerson, summariesNamingMembers };
}

// ───────────────────────────────────────────────────────────────────────────
// Age
// ───────────────────────────────────────────────────────────────────────────

/** Age in whole years, or null when the birthday is missing or carries no year. */
export function ageFromBirthday(raw: string | null | undefined, today: string): number | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;

  let parsed = DateTime.fromISO(value.slice(0, 10), { zone: ZONE });
  if (!parsed.isValid) parsed = DateTime.fromFormat(value, 'M/d/yyyy', { zone: ZONE });
  if (!parsed.isValid) return null;
  // CCB hides the birth year for some profiles and reports a placeholder.
  if (parsed.year < 1900) return null;

  const now = DateTime.fromISO(today, { zone: ZONE });
  const age = Math.floor(now.diff(parsed, 'years').years);
  return age >= 0 && age < 120 ? age : null;
}

// ───────────────────────────────────────────────────────────────────────────
// The report
// ───────────────────────────────────────────────────────────────────────────

function monthsBetween(from: string, to: string): number {
  const start = DateTime.fromISO(from, { zone: ZONE });
  const end = DateTime.fromISO(to, { zone: ZONE });
  if (!start.isValid || !end.isValid) return 0;
  return Math.max(0, Math.floor(end.diff(start, 'months').months));
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function buildPotentialLeadersReport(input: PotentialLeadersInput): PotentialLeadersReport {
  const { roster, leaderNames, windowStart, today } = input;

  // One entry per date: a circle with two CCB events on a day held one meeting.
  const meetingByDate = new Map<string, Set<string>>();
  for (const meeting of input.meetings) {
    if (!meeting.date || meeting.date > today) continue;
    const ids = meetingByDate.get(meeting.date) ?? new Set<string>();
    for (const id of meeting.attendeeIds) ids.add(String(id));
    meetingByDate.set(meeting.date, ids);
  }
  const allDates = Array.from(meetingByDate.entries())
    .filter(([, ids]) => ids.size > 0)
    .map(([date]) => date)
    .sort();
  const windowDates = allDates.filter((date) => date >= windowStart);
  const lastThree = windowDates.slice(-3);
  const earliestRecord = allDates[0] ?? null;

  const windowSummaries = input.summaries.filter((s) => s.date >= windowStart && s.date <= today);
  // Leaders are matched too, so "Sam led" is not credited to a member also
  // named Sam — their shared first name stops being unique.
  const matchers = buildMatchers(roster, leaderNames);
  const { byPerson, summariesNamingMembers } = collectMentions(windowSummaries, matchers);

  const excluded = { leaders: 0, otherLeaders: 0, minors: 0 };
  const otherLeaderIds = new Set((input.existingLeaders?.ccbIds ?? []).map(String));
  const otherLeaderNames = input.existingLeaders?.names ?? [];
  const candidates: PotentialLeaderCandidate[] = [];

  for (const member of roster) {
    if (isLeader(member, leaderNames)) {
      excluded.leaders += 1;
      continue;
    }
    if (otherLeaderIds.has(member.ccbId) || isLeader(member, otherLeaderNames)) {
      excluded.otherLeaders += 1;
      continue;
    }
    const age = ageFromBirthday(member.birthday, today);
    if (age !== null && age < 18) {
      excluded.minors += 1;
      continue;
    }

    const attendedDates = allDates.filter((date) => meetingByDate.get(date)!.has(member.ccbId));
    const firstAttended = attendedDates[0] ?? null;
    const lastAttended = attendedDates[attendedDates.length - 1] ?? null;

    // Someone who joined in October is not marked absent for September.
    const eligibleDates = firstAttended
      ? windowDates.filter((date) => date >= firstAttended)
      : windowDates;
    const attended = eligibleDates.filter((date) => meetingByDate.get(date)!.has(member.ccbId)).length;
    const eligible = eligibleDates.length;
    const rate = eligible > 0 ? attended / eligible : null;
    const pattern = windowDates.map((date) =>
      meetingByDate.get(date)!.has(member.ccbId)
        ? 'present' as const
        : firstAttended && date < firstAttended ? 'before' as const : 'absent' as const);
    const recentOfLastThree = lastThree.filter((date) => meetingByDate.get(date)!.has(member.ccbId)).length;

    // Tenure: the earlier of first attendance and first roster sighting. Either
    // can hit the edge of our records, in which case it is a floor, not a fact.
    const addedDate = member.addedAt ? String(member.addedAt).slice(0, 10) : null;
    const addedReliable = !!addedDate && addedDate >= ADDED_AT_RELIABLE_FLOOR;
    const rosterSeen = addedDate ? (addedReliable ? addedDate : ADDED_AT_MIGRATION_DATE) : null;
    const firstSeen = [firstAttended, rosterSeen].filter((d): d is string => !!d).sort()[0] ?? null;
    const atLeast = !!firstSeen && (
      (rosterSeen === firstSeen && !addedReliable) ||
      (firstAttended === firstSeen && firstAttended === earliestRecord)
    );
    const months = firstSeen ? monthsBetween(firstSeen, today) : null;

    const mention = byPerson.get(member.ccbId);
    const leadership = mention?.dates.leadership.size ?? 0;
    const general = mention?.dates.general.size ?? 0;
    const prayer = mention?.dates.prayer.size ?? 0;
    const evidence = (mention?.evidence ?? [])
      .sort((a, b) => (a.kind === b.kind ? b.date.localeCompare(a.date) : a.kind === 'leadership' ? -1 : 1))
      .slice(0, MAX_EVIDENCE);

    // A thin record should not score like a full one: 2 of 2 is not 12 of 12.
    const confidence = Math.min(1, eligible / MIN_MEETINGS_FOR_REPORT);
    const consistencyPts = (rate ?? 0) * confidence * WEIGHTS.consistency;
    const recencyPts = (recentOfLastThree / 3) * WEIGHTS.recency;
    const tenurePts = Math.min(1, (months ?? 0) / TENURE_FULL_MONTHS) * WEIGHTS.tenure;
    const mentionPts = Math.min(WEIGHTS.mentions, leadership * 12 + Math.min(general, 3) * 3);
    const score = Math.round(consistencyPts + recencyPts + tenurePts + mentionPts);

    const steady = rate !== null && eligible >= MIN_MEETINGS_FOR_REPORT;
    const present = recentOfLastThree >= 2;
    let tier: CandidateTier = 'none';
    if (steady && present && rate! >= 0.7 && (months ?? 0) >= 3 && (leadership >= 1 || rate! >= 0.85)) {
      tier = 'strong';
    } else if (
      // Two months in before attendance alone earns a place: five weeks of
      // perfect attendance is a newcomer, not yet a pattern.
      (steady && rate! >= 0.6 && recentOfLastThree >= 1 && (months ?? 0) >= 2) ||
      (leadership >= 2 && recentOfLastThree >= 1)
    ) {
      tier = 'watch';
    }

    const reasons: string[] = [];
    if (leadership > 0) {
      reasons.push(`Named for leading, hosting or serving in ${plural(leadership, 'summary', 'summaries')}`);
    }
    if (eligible > 0) {
      reasons.push(`Attended ${attended} of ${plural(eligible, 'meeting')}${rate !== null ? ` (${Math.round(rate * 100)}%)` : ''}`);
    }
    if (months !== null && months >= 1) {
      reasons.push(`In the circle ${atLeast ? 'at least ' : ''}${plural(months, 'month')}`);
    }
    if (general > 0) {
      reasons.push(`Mentioned in ${plural(general, 'other summary', 'other summaries')}`);
    }

    candidates.push({
      ccbId: member.ccbId,
      name: member.fullName || `${member.firstName} ${member.lastName}`.trim() || 'Unknown',
      tier,
      score,
      attendance: { attended, eligible, rate, lastAttended, recentOfLastThree, pattern },
      tenure: { firstSeen, months, atLeast },
      mentions: { leadership, general, prayer, evidence },
      reasons,
      ageUnknown: age === null,
    });
  }

  const tierOrder: Record<CandidateTier, number> = { strong: 0, watch: 1, none: 2 };
  candidates.sort((a, b) =>
    tierOrder[a.tier] - tierOrder[b.tier] || b.score - a.score || a.name.localeCompare(b.name));

  const enoughData = windowDates.length >= MIN_MEETINGS_FOR_REPORT;
  if (!enoughData) {
    // Too little to rank on: keep the numbers, drop the labels.
    for (const candidate of candidates) candidate.tier = 'none';
  }

  return {
    windowStart,
    today,
    meetingsInWindow: windowDates.length,
    summariesInWindow: windowSummaries.length,
    summariesNamingMembers,
    enoughData,
    candidates,
    excluded,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Window
// ───────────────────────────────────────────────────────────────────────────

export type PotentialLeadersWindow = '3m' | '6m' | '12m';

export const POTENTIAL_LEADERS_WINDOWS: Array<{ key: PotentialLeadersWindow; label: string; months: number }> = [
  { key: '3m', label: '3 months', months: 3 },
  { key: '6m', label: '6 months', months: 6 },
  { key: '12m', label: '12 months', months: 12 },
];

export function resolvePotentialLeadersWindow(
  key: string | null | undefined,
  now: DateTime = DateTime.now().setZone(ZONE),
): { key: PotentialLeadersWindow; windowStart: string; today: string } {
  const chosen = POTENTIAL_LEADERS_WINDOWS.find((w) => w.key === key) ?? POTENTIAL_LEADERS_WINDOWS[1];
  const today = now.setZone(ZONE).startOf('day');
  return {
    key: chosen.key,
    windowStart: today.minus({ months: chosen.months }).toISODate()!,
    today: today.toISODate()!,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// All circles
// ───────────────────────────────────────────────────────────────────────────

export interface OverviewCircle {
  leaderId: number;
  leaderName: string;
  campus: string;
  acpd: string;
  circleType: string;
  status: string;
  /**
   * 'attendance' means nobody has loaded this circle's roster, so its people
   * are whoever CCB recorded at a meeting: no ages, possibly a visitor.
   */
  rosterSource: 'cache' | 'ccb' | 'attendance';
  rosterCount: number;
  meetingsInWindow: number;
  summariesInWindow: number;
  summariesNamingMembers: number;
  enoughData: boolean;
  /** Strong and worth-watching people only, strongest first. */
  people: PotentialLeaderCandidate[];
}

export interface PotentialLeadersOverview {
  window: PotentialLeadersWindow;
  windowStart: string;
  today: string;
  /** Every value the filters can offer, regardless of what is selected. */
  options: { campuses: string[]; acpds: string[]; circleTypes: string[] };
  circles: OverviewCircle[];
  /** When this report was built. It is saved and reused, not rebuilt per view. */
  generatedAt?: string;
}

/**
 * The saved report holds every circle; campus, ACPD and circle type are
 * applied when it is read. The filter menus keep every value.
 */
export function narrowOverview(
  overview: PotentialLeadersOverview,
  filters: { campus?: string; acpd?: string; circleType?: string },
): PotentialLeadersOverview {
  const { campus, acpd, circleType } = filters;
  if (!campus && !acpd && !circleType) return overview;
  return {
    ...overview,
    circles: overview.circles.filter((circle) =>
      (!campus || circle.campus === campus) &&
      (!acpd || circle.acpd === acpd) &&
      (!circleType || circle.circleType === circleType)),
  };
}

export type OverviewTier = 'all' | 'strong' | 'watch';

/**
 * Circles with only the people in the chosen tier. Ordered by campus then
 * leader, never by score: the score orders people inside one circle and means
 * nothing between two leaders who write summaries differently.
 */
export function filterOverviewByTier(circles: OverviewCircle[], tier: OverviewTier): OverviewCircle[] {
  return circles
    .map((circle) => ({
      ...circle,
      people: tier === 'all' ? circle.people : circle.people.filter((person) => person.tier === tier),
    }))
    .sort((a, b) => a.campus.localeCompare(b.campus) || a.leaderName.localeCompare(b.leaderName));
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  // A leading =, +, - or @ would run as a formula when the file opens in Excel.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One row per listed person, for the report's Export button. */
export function overviewToCsv(circles: OverviewCircle[]): string {
  const header = [
    'Name', 'Signal', 'Circle leader', 'Campus', 'ACPD', 'Circle type',
    'Meetings attended', 'Meetings held', 'Attendance %', 'Last attended',
    'Months in circle', 'Named for stepping in', 'Other mentions', 'Roster loaded',
  ];
  const rows = circles.flatMap((circle) =>
    circle.people.map((person) => [
      person.name,
      person.tier === 'strong' ? 'Strong signals' : 'Worth watching',
      circle.leaderName,
      circle.campus,
      circle.acpd,
      circle.circleType,
      person.attendance.attended,
      person.attendance.eligible,
      person.attendance.rate === null ? null : Math.round(person.attendance.rate * 100),
      person.attendance.lastAttended,
      person.tenure.months === null ? null : `${person.tenure.atLeast ? '>=' : ''}${person.tenure.months}`,
      person.mentions.leadership,
      person.mentions.general,
      circle.rosterSource === 'attendance' ? 'No' : 'Yes',
    ]));
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
