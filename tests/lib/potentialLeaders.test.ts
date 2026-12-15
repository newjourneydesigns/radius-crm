import { describe, expect, it } from 'vitest';
import {
  ageFromBirthday,
  buildPotentialLeadersReport,
  filterOverviewByTier,
  narrowOverview,
  overviewToCsv,
  resolvePotentialLeadersWindow,
  type OverviewCircle,
  type CandidateRosterMember,
  type HeldMeeting,
  type PotentialLeadersInput,
  type SummaryText,
} from '../../lib/potentialLeaders';
import { assembleCircleHistory, existingLeadersOf, rosterFromAttendance } from '../../lib/potentialLeadersData';
import { DateTime } from 'luxon';

const TODAY = '2026-12-15';
const WINDOW_START = '2026-06-15';

function member(ccbId: string, firstName: string, lastName: string, extra: Partial<CandidateRosterMember> = {}): CandidateRosterMember {
  return {
    ccbId,
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`,
    birthday: '1990-04-02',
    addedAt: '2026-01-10T00:00:00Z',
    ...extra,
  };
}

/** Twelve weekly meetings ending 2026-12-08. */
const DATES = Array.from({ length: 12 }, (_, i) =>
  DateTime.fromISO('2026-12-08').minus({ weeks: 11 - i }).toISODate()!);

function meetings(attendance: Record<string, number[]>): HeldMeeting[] {
  return DATES.map((date, index) => ({
    date,
    attendeeIds: Object.entries(attendance)
      .filter(([, indexes]) => indexes.includes(index))
      .map(([id]) => id),
  }));
}

const ALL = DATES.map((_, i) => i);

function report(overrides: Partial<PotentialLeadersInput>) {
  return buildPotentialLeadersReport({
    roster: [],
    meetings: [],
    summaries: [],
    leaderNames: ['Dana Whitfield'],
    windowStart: WINDOW_START,
    today: TODAY,
    ...overrides,
  });
}

function summary(index: number, narrative: string, prayerRequests = ''): SummaryText {
  return { date: DATES[index], narrative, prayerRequests };
}

describe('buildPotentialLeadersReport', () => {
  it('puts a steady, long-standing member named for leading in the strong tier', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes'), member('2', 'Tom', 'Okafor')],
      meetings: meetings({ '1': ALL, '2': [0, 3, 6] }),
      summaries: [summary(10, 'Ana led the discussion tonight and it went well.')],
    });

    const ana = result.candidates[0];
    expect(ana.name).toBe('Ana Reyes');
    expect(ana.tier).toBe('strong');
    expect(ana.attendance).toMatchObject({ attended: 12, eligible: 12, recentOfLastThree: 3 });
    expect(ana.mentions.leadership).toBe(1);
    expect(ana.mentions.evidence[0]).toMatchObject({ kind: 'leadership', date: DATES[10] });
    expect(ana.reasons[0]).toBe('Named for leading, hosting or serving in 1 summary');

    const tom = result.candidates.find((c) => c.ccbId === '2')!;
    expect(tom.tier).toBe('none');
  });

  it('never lists the leader or co-leader', () => {
    const result = report({
      roster: [member('1', 'Dana', 'Whitfield'), member('2', 'Sam', 'Rivera'), member('3', 'Jo', 'Rivera'), member('4', 'Ana', 'Reyes')],
      meetings: meetings({ '1': ALL, '2': ALL, '3': ALL, '4': ALL }),
      leaderNames: ['Dana Whitfield', 'Sam & Jo Rivera'],
    });

    expect(result.candidates.map((c) => c.name)).toEqual(['Ana Reyes']);
    expect(result.excluded.leaders).toBe(3);
  });

  it('leaves minors out and flags a missing birthday rather than guessing', () => {
    const result = report({
      roster: [
        member('1', 'Eli', 'Stone', { birthday: '2012-03-01' }),
        member('2', 'Ana', 'Reyes', { birthday: '' }),
      ],
      meetings: meetings({ '1': ALL, '2': ALL }),
    });

    expect(result.excluded.minors).toBe(1);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].ageUnknown).toBe(true);
  });

  it('does not count absences from before someone joined', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes', { addedAt: `${DATES[8]}T00:00:00Z` })],
      meetings: meetings({ '1': [8, 9, 10, 11], '2': ALL }),
    });

    expect(result.candidates[0].attendance).toMatchObject({ attended: 4, eligible: 4, rate: 1 });
  });

  it('counts a prayer request as care, not as a leadership signal', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes'), member('2', 'Tom', 'Okafor')],
      meetings: meetings({ '1': ALL, '2': ALL }),
      summaries: [
        summary(9, 'Good night overall.', 'Ana is leading a hard conversation at work this week.'),
        summary(10, 'Please pray for Tom, he hosted his in-laws and it was rough.'),
        summary(11, 'Tom is recovering from surgery.'),
      ],
    });

    for (const candidate of result.candidates) {
      expect(candidate.mentions.leadership).toBe(0);
      expect(candidate.mentions.evidence).toEqual([]);
    }
    expect(result.candidates.find((c) => c.ccbId === '1')!.mentions.prayer).toBe(1);
    expect(result.candidates.find((c) => c.ccbId === '2')!.mentions.prayer).toBe(2);
  });

  it('credits the cue only to the person in the same clause', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes'), member('2', 'Tom', 'Okafor')],
      meetings: meetings({ '1': ALL, '2': ALL }),
      summaries: [summary(11, 'Tom was out of town so Ana facilitated.')],
    });

    expect(result.candidates.find((c) => c.ccbId === '1')!.mentions.leadership).toBe(1);
    expect(result.candidates.find((c) => c.ccbId === '2')!.mentions.leadership).toBe(0);
  });

  it('needs a last name or initial when two members share a first name', () => {
    const roster = [member('1', 'Chris', 'Hale'), member('2', 'Chris', 'Mbeki')];
    const ambiguous = report({
      roster,
      meetings: meetings({ '1': ALL, '2': ALL }),
      summaries: [summary(11, 'Chris hosted us this week.')],
    });
    expect(ambiguous.candidates.every((c) => c.mentions.leadership === 0)).toBe(true);

    const specific = report({
      roster,
      meetings: meetings({ '1': ALL, '2': ALL }),
      summaries: [summary(11, 'Chris M. hosted us this week.')],
    });
    expect(specific.candidates.find((c) => c.ccbId === '2')!.mentions.leadership).toBe(1);
    expect(specific.candidates.find((c) => c.ccbId === '1')!.mentions.leadership).toBe(0);
  });

  it('does not credit a member with the leader\'s first name', () => {
    const result = report({
      roster: [member('1', 'Dana', 'Brooks')],
      meetings: meetings({ '1': ALL }),
      leaderNames: ['Dana Whitfield'],
      summaries: [summary(11, 'Dana led and it was a great night.')],
    });
    expect(result.candidates[0].mentions.leadership).toBe(0);
  });

  it('ignores a first name that is really a Bible reference or figure', () => {
    const result = report({
      roster: [member('1', 'John', 'Avery'), member('2', 'David', 'Lim'), member('3', 'Grace', 'Park')],
      meetings: meetings({ '1': ALL, '2': ALL, '3': ALL }),
      summaries: [
        summary(9, 'We read John 15 and talked about abiding.'),
        summary(10, 'We studied how David led Israel through hard seasons.'),
        summary(11, 'Topic was Grace. Everyone shared.'),
      ],
    });

    for (const candidate of result.candidates) {
      expect(candidate.mentions).toMatchObject({ leadership: 0, general: 0 });
    }
    expect(result.summariesNamingMembers).toBe(0);
  });

  it('still credits a Bible-named member outside a Scripture sentence', () => {
    const result = report({
      roster: [member('1', 'David', 'Lim')],
      meetings: meetings({ '1': ALL }),
      summaries: [summary(11, 'David brought dinner and stayed late to clean up.')],
    });
    expect(result.candidates[0].mentions.leadership).toBe(1);
  });

  it('matches a common nickname', () => {
    const result = report({
      roster: [member('1', 'Michael', 'Tran')],
      meetings: meetings({ '1': ALL }),
      summaries: [summary(11, 'Mike opened us in prayer.')],
    });
    expect(result.candidates[0].mentions.leadership).toBe(1);
  });

  it('counts a person once per meeting however often they are named', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes')],
      meetings: meetings({ '1': ALL }),
      summaries: [summary(11, 'Ana hosted. Ana also led the study. Thanks Ana for organizing!')],
    });
    expect(result.candidates[0].mentions.leadership).toBe(1);
  });

  it('declines to rank when the window holds too few meetings', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes')],
      meetings: [{ date: DATES[10], attendeeIds: ['1'] }, { date: DATES[11], attendeeIds: ['1'] }],
      summaries: [summary(11, 'Ana led.')],
    });

    expect(result.enoughData).toBe(false);
    expect(result.candidates[0].tier).toBe('none');
    expect(result.candidates[0].attendance.attended).toBe(2);
  });

  it('does not treat someone who stopped coming as a candidate', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes')],
      meetings: meetings({ '1': [0, 1, 2, 3, 4, 5, 6, 7], '2': ALL }),
      summaries: [summary(2, 'Ana led.'), summary(3, 'Ana hosted.')],
    });
    expect(result.candidates[0].attendance.recentOfLastThree).toBe(0);
    expect(result.candidates[0].tier).toBe('none');
  });

  it('does not list a newcomer on perfect attendance alone', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes', { addedAt: `${DATES[7]}T00:00:00Z` })],
      meetings: meetings({ '1': [7, 8, 9, 10, 11], '2': ALL }),
    });
    expect(result.candidates[0].attendance.rate).toBe(1);
    expect(result.candidates[0].tenure.months).toBe(1);
    expect(result.candidates[0].tier).toBe('none');
  });

  it('marks tenure as a floor when it runs to the edge of the records', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes', { addedAt: '1970-01-01T00:00:00Z' })],
      meetings: meetings({ '1': ALL }),
    });
    expect(result.candidates[0].tenure).toMatchObject({ firstSeen: '2026-06-14', atLeast: true, months: 6 });
  });

  it('merges two events on one date into a single meeting', () => {
    const result = report({
      roster: [member('1', 'Ana', 'Reyes')],
      meetings: [...meetings({ '1': ALL }), { date: DATES[11], attendeeIds: ['1', '9'] }],
    });
    expect(result.meetingsInWindow).toBe(12);
    expect(result.candidates[0].attendance.attended).toBe(12);
  });
});

describe('ageFromBirthday', () => {
  it('reads ISO and US dates', () => {
    expect(ageFromBirthday('2008-12-16', TODAY)).toBe(17);
    expect(ageFromBirthday('12/15/2008', TODAY)).toBe(18);
  });

  it('returns null when there is no usable year', () => {
    expect(ageFromBirthday('', TODAY)).toBeNull();
    expect(ageFromBirthday('1804-05-05', TODAY)).toBeNull();
    expect(ageFromBirthday('not a date', TODAY)).toBeNull();
  });
});

describe('resolvePotentialLeadersWindow', () => {
  it('defaults to six months', () => {
    const now = DateTime.fromISO('2026-12-15T10:00:00', { zone: 'America/Chicago' });
    expect(resolvePotentialLeadersWindow(null, now)).toEqual({ key: '6m', windowStart: '2026-06-15', today: '2026-12-15' });
    expect(resolvePotentialLeadersWindow('12m', now).windowStart).toBe('2025-12-15');
  });
});

describe('all-circles overview helpers', () => {
  const person = (name: string, tier: 'strong' | 'watch') => {
    const built = buildPotentialLeadersReport({
      roster: [member('1', name.split(' ')[0], name.split(' ')[1])],
      meetings: meetings({ '1': ALL }),
      summaries: [],
      leaderNames: [],
      windowStart: WINDOW_START,
      today: TODAY,
    }).candidates[0];
    return { ...built, tier };
  };
  const circle = (leaderId: number, leaderName: string, campus: string, people: ReturnType<typeof person>[]): OverviewCircle => ({
    leaderId, leaderName, campus, acpd: 'Pat Lowe', circleType: "Men's", status: 'active',
    rosterSource: 'cache', rosterCount: 8, meetingsInWindow: 12, summariesInWindow: 6,
    summariesNamingMembers: 2, enoughData: true, people,
  });

  it('narrows the saved report by campus without losing the filter menus', () => {
    const saved = {
      window: '6m' as const, windowStart: WINDOW_START, today: TODAY,
      options: { campuses: ['Denton', 'Flower Mound'], acpds: ['Pat Lowe'], circleTypes: ["Men's"] },
      circles: [circle(1, 'Zed Young', 'Flower Mound', []), circle(3, 'Lee Park', 'Denton', [])],
      generatedAt: '2026-12-15T11:40:00.000Z',
    };
    const narrowed = narrowOverview(saved, { campus: 'Denton', acpd: '', circleType: '' });
    expect(narrowed.circles.map((c) => c.leaderName)).toEqual(['Lee Park']);
    expect(narrowed.options.campuses).toEqual(['Denton', 'Flower Mound']);
    expect(narrowed.generatedAt).toBe(saved.generatedAt);
    expect(narrowOverview(saved, {}).circles).toHaveLength(2);
    expect(narrowOverview(saved, { acpd: 'Someone Else' }).circles).toHaveLength(0);
  });

  it('orders circles by campus then leader, not by who scores highest', () => {
    const circles = [
      circle(1, 'Zed Young', 'Flower Mound', [person('Ana Reyes', 'strong')]),
      circle(2, 'Amy Bell', 'Flower Mound', [person('Tom Okafor', 'watch')]),
      circle(3, 'Lee Park', 'Denton', []),
    ];
    expect(filterOverviewByTier(circles, 'all').map((c) => c.leaderName)).toEqual(['Lee Park', 'Amy Bell', 'Zed Young']);
  });

  it('keeps a circle but empties it when nobody is in the chosen tier', () => {
    const circles = [circle(1, 'Zed Young', 'Denton', [person('Ana Reyes', 'strong'), person('Tom Okafor', 'watch')])];
    const strong = filterOverviewByTier(circles, 'strong');
    expect(strong[0].people.map((p) => p.name)).toEqual(['Ana Reyes']);
    expect(filterOverviewByTier([circle(2, 'Amy Bell', 'Denton', [person('Tom Okafor', 'watch')])], 'strong')[0].people).toEqual([]);
  });

  it('exports one quoted, formula-safe row per person', () => {
    const csv = overviewToCsv([
      circle(1, 'Young, Zed', 'Denton', [person('Ana Reyes', 'strong')]),
      { ...circle(2, '=cmd()', 'Denton', [person('Tom Okafor', 'watch')]), rosterSource: 'attendance' },
    ]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0].startsWith('Name,Signal,Circle leader')).toBe(true);
    expect(lines[1]).toContain('Ana Reyes,Strong signals,"Young, Zed",Denton');
    expect(lines[1].endsWith(',Yes')).toBe(true);
    expect(lines[2]).toContain("Tom Okafor,Worth watching,'=cmd()");
    expect(lines[2].endsWith(',No')).toBe(true);
  });
});

describe('assembleCircleHistory', () => {
  const fact = (date: string, id: string, status: string | null = null) =>
    ({ ccb_event_id: 'e1', occurrence_date: date, ccb_individual_id: id, attendee_name: `Person ${id}`, ccb_status: status });

  it('merges CCB attendance with the leader\'s own submission and skips absences', () => {
    const { meetings: held, summaries } = assembleCircleHistory({
      facts: [fact('2026-12-01', '1'), fact('2026-12-01', '2', 'Absent')],
      submissions: [{
        occurrence: '2026-12-08T19:00:00-06:00', did_not_meet: false, topic: 'Rest', notes: 'Ana led.',
        prayer_requests: 'Pray for Tom.', dynamic_responses: null, attendee_ccb_ids: ['1', '3'],
      }, {
        occurrence: '2026-11-24T19:00:00-06:00', did_not_meet: true, topic: null, notes: 'Thanksgiving',
        prayer_requests: null, dynamic_responses: null, attendee_ccb_ids: [],
      }],
      occurrences: [],
    });
    expect(held).toEqual([
      { date: '2026-12-01', attendeeIds: ['1'] },
      { date: '2026-12-08', attendeeIds: ['1', '3'] },
    ]);
    expect(summaries).toEqual([{ date: '2026-12-08', narrative: 'Rest\nAna led.', prayerRequests: 'Pray for Tom.' }]);
  });

  it('reads a summary filed straight in CCB, and prefers the submission when both exist', () => {
    const occurrence = (date: string, notes: string) => ({
      id: date, meeting_date: date, status: 'met', topic: null, notes: null, prayer_requests: null,
      raw_payload: { notes, prayerRequests: 'Health' },
    });
    const { summaries } = assembleCircleHistory({
      facts: [],
      submissions: [{
        occurrence: '2026-12-08T19:00:00-06:00', did_not_meet: false, topic: null, notes: 'From the app.',
        prayer_requests: null, dynamic_responses: null, attendee_ccb_ids: [],
      }],
      occurrences: [occurrence('2026-12-08', 'Round-tripped copy.'), occurrence('2026-12-01', 'Filed in CCB.')],
    });
    expect(summaries).toEqual([
      { date: '2026-12-08', narrative: 'From the app.', prayerRequests: '' },
      { date: '2026-12-01', narrative: 'Filed in CCB.', prayerRequests: 'Health' },
    ]);
  });

  it('builds a stand-in roster from attendance inside the window only', () => {
    const rows = rosterFromAttendance([fact('2026-05-01', '9'), fact('2026-12-01', '1')], WINDOW_START);
    expect(rows.map((r) => r.full_name)).toEqual(['Person 1']);
  });
});

describe('people who already lead another circle', () => {
  const roster = [member('1', 'Dana', 'Whitfield'), member('2', 'Marcus', 'Ortega'), member('3', 'Priya', 'Nair')];
  const held = meetings({ '1': ALL, '2': ALL, '3': ALL });

  it('leaves them off the list, by CCB id or by name', () => {
    const result = report({
      roster,
      meetings: held,
      leaderNames: ['Someone Else'],
      existingLeaders: { ccbIds: ['1'], names: ['Marcus Ortega'] },
    });
    expect(result.candidates.map((c) => c.name)).toEqual(['Priya Nair']);
    expect(result.excluded.otherLeaders).toBe(2);
  });

  it('reads the id from a profile link and keeps the name only when there is no link', () => {
    const existing = existingLeadersOf([
      {
        name: 'Dana Whitfield',
        additional_leader_name: 'Sam Whitfield',
        leader_ccb_profile_link: 'https://example.ccbchurch.com/goto/individuals/1',
        additional_leader_ccb_profile_link: null,
      },
    ]);
    expect(existing).toEqual({ ccbIds: ['1'], names: ['Sam Whitfield'] });
  });

  it('does not hide a member who only shares a linked leader\'s name', () => {
    const existing = existingLeadersOf([
      {
        name: 'Priya Nair',
        additional_leader_name: null,
        leader_ccb_profile_link: 'https://example.ccbchurch.com/goto/individuals/999',
        additional_leader_ccb_profile_link: null,
      },
    ]);
    const result = report({ roster, meetings: held, leaderNames: ['Someone Else'], existingLeaders: existing });
    expect(result.candidates.map((c) => c.name)).toContain('Priya Nair');
  });
});
