import { describe, it, expect } from 'vitest';
import {
  EMPTY_GROUP_FILTER,
  groupFilterOptions,
  hasGroupFilter,
  matchLeaders,
  type GroupFilterLeader,
} from '../../lib/leaderGroupFilter';

const leaders: GroupFilterLeader[] = [
  { id: 1, name: 'Ann', campus: 'Lewisville', acpd: 'Jane Doe', status: 'active', circle_type: "Women's", day: 'Tuesday' },
  { id: 2, name: 'Bob', campus: 'Lewisville', acpd: 'jane doe ', status: 'paused', circle_type: "Men's", day: 'Monday' },
  { id: 3, name: 'Cal', campus: 'Denton', acpd: 'Sam Roe', status: 'active', circle_type: "Men's", day: 'Tuesday' },
  { id: 4, name: 'Dee', campus: 'Lewisville', acpd: 'Jane Doe', status: 'archived', circle_type: "Women's", day: 'Sunday' },
  { id: 5, name: 'Eve', campus: null, acpd: null, status: null, circle_type: null, day: null },
];

const ids = (list: GroupFilterLeader[]) => list.map(l => l.id);

describe('matchLeaders', () => {
  it('matches nobody until a filter is set', () => {
    expect(hasGroupFilter(EMPTY_GROUP_FILTER)).toBe(false);
    expect(matchLeaders(leaders, EMPTY_GROUP_FILTER)).toEqual([]);
  });

  it('ANDs every set field', () => {
    expect(ids(matchLeaders(leaders, { ...EMPTY_GROUP_FILTER, campus: 'Lewisville', day: 'Tuesday' }))).toEqual([1]);
  });

  it('ignores case and stray whitespace, like the dashboard ACPD filter', () => {
    expect(ids(matchLeaders(leaders, { ...EMPTY_GROUP_FILTER, acpd: 'Jane Doe' }))).toEqual([1, 2]);
  });

  it('leaves archived leaders out unless the status filter asks for them', () => {
    expect(ids(matchLeaders(leaders, { ...EMPTY_GROUP_FILTER, campus: 'Lewisville' }))).toEqual([1, 2]);
    expect(ids(matchLeaders(leaders, { ...EMPTY_GROUP_FILTER, status: 'archived' }))).toEqual([4]);
  });
});

describe('groupFilterOptions', () => {
  it('lists distinct values once, skipping blanks', () => {
    expect(groupFilterOptions(leaders, 'acpd').map(o => o.value)).toEqual(['Jane Doe', 'Sam Roe']);
  });

  it('orders meeting days by the week, not the alphabet', () => {
    expect(groupFilterOptions(leaders, 'day').map(o => o.value)).toEqual(['Sunday', 'Monday', 'Tuesday']);
  });

  it('labels statuses the way the rest of the app does', () => {
    expect(groupFilterOptions(leaders, 'status').map(o => o.label)).toEqual(['Active', 'Archived', 'Paused']);
  });
});
