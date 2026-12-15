import { circleLeaderStatusLabel } from './statuses';

/** The leader fields the "add a group" picker filters on. */
export interface GroupFilterLeader {
  id: number;
  name: string;
  campus?: string | null;
  acpd?: string | null;
  status?: string | null;
  circle_type?: string | null;
  day?: string | null;
}

export type GroupFilterField = 'campus' | 'acpd' | 'status' | 'circle_type' | 'day';

/** One value per field; an empty string means "any". */
export type GroupFilter = Record<GroupFilterField, string>;

export const EMPTY_GROUP_FILTER: GroupFilter = { campus: '', acpd: '', status: '', circle_type: '', day: '' };

const DAY_ORDER = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();

export function hasGroupFilter(filter: GroupFilter): boolean {
  return Object.values(filter).some(v => v !== '');
}

/**
 * Leaders matching every set field (case- and whitespace-insensitive, like the
 * dashboard's ACPD filter). Archived leaders only match when the status filter
 * asks for them, so "everyone at a campus" means everyone still leading.
 */
export function matchLeaders<T extends GroupFilterLeader>(leaders: T[], filter: GroupFilter): T[] {
  if (!hasGroupFilter(filter)) return [];
  const fields = (Object.keys(filter) as GroupFilterField[]).filter(f => filter[f] !== '');
  return leaders.filter(leader => {
    if (!filter.status && norm(leader.status) === 'archived') return false;
    return fields.every(f => norm(leader[f]) === norm(filter[f]));
  });
}

export interface GroupFilterOption { value: string; label: string; }

/** Distinct values present on the leaders for one field, in a sensible order. */
export function groupFilterOptions(leaders: GroupFilterLeader[], field: GroupFilterField): GroupFilterOption[] {
  const seen = new Map<string, string>();
  for (const leader of leaders) {
    const raw = (leader[field] ?? '').trim();
    if (raw && !seen.has(norm(raw))) seen.set(norm(raw), raw);
  }
  const values = [...seen.values()];
  if (field === 'day') {
    const rank = (d: string) => {
      const i = DAY_ORDER.findIndex(x => x.toLowerCase() === d.toLowerCase());
      return i === -1 ? DAY_ORDER.length : i;
    };
    values.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  } else {
    values.sort((a, b) => a.localeCompare(b));
  }
  return values.map(value => ({
    value,
    label: field === 'status' ? circleLeaderStatusLabel(value) : value,
  }));
}
