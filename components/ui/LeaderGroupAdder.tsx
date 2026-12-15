'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Users } from 'lucide-react';
import {
  EMPTY_GROUP_FILTER,
  groupFilterOptions,
  hasGroupFilter,
  matchLeaders,
  type GroupFilter,
  type GroupFilterField,
  type GroupFilterLeader,
} from '../../lib/leaderGroupFilter';

interface LeaderGroupAdderProps {
  leaders: GroupFilterLeader[];
  /** Leaders already picked; they are counted but not added twice. */
  selectedIds: number[];
  onAdd: (leaderIds: number[]) => void;
  disabled?: boolean;
}

const FIELDS: Array<{ field: GroupFilterField; label: string; any: string }> = [
  { field: 'campus', label: 'Campus', any: 'Any campus' },
  { field: 'acpd', label: 'ACPD', any: 'Any ACPD' },
  { field: 'status', label: 'Status', any: 'Any status' },
  { field: 'circle_type', label: 'Circle type', any: 'Any type' },
  { field: 'day', label: 'Meeting day', any: 'Any day' },
];

/**
 * Collapsible "add everyone matching these filters" control for the
 * multi-leader picker. Added leaders land in the picker as ordinary chips, so
 * anyone who shouldn't be included is removed the same way as a single pick.
 */
export default function LeaderGroupAdder({ leaders, selectedIds, onAdd, disabled = false }: LeaderGroupAdderProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<GroupFilter>(EMPTY_GROUP_FILTER);

  const options = useMemo(
    () => Object.fromEntries(FIELDS.map(({ field }) => [field, groupFilterOptions(leaders, field)])) as Record<
      GroupFilterField,
      ReturnType<typeof groupFilterOptions>
    >,
    [leaders]
  );

  const matches = useMemo(() => matchLeaders(leaders, filter), [leaders, filter]);
  const toAdd = useMemo(() => {
    const picked = new Set(selectedIds);
    return matches.filter(l => !picked.has(l.id)).map(l => l.id);
  }, [matches, selectedIds]);
  const alreadyAdded = matches.length - toAdd.length;

  const add = () => {
    if (toAdd.length === 0) return;
    onAdd(toAdd);
    setFilter(EMPTY_GROUP_FILTER);
    // Collapse so the chips, and the rest of the form, are back in view.
    setOpen(false);
  };

  let summary = 'Pick at least one filter.';
  if (matches.length === 0 && hasGroupFilter(filter)) {
    summary = 'No leaders match these filters.';
  } else if (matches.length > 0) {
    summary = `${matches.length} ${matches.length === 1 ? 'leader matches' : 'leaders match'}`;
    if (alreadyAdded > 0) summary += `, ${alreadyAdded} already added`;
    summary += '.';
  }

  const selectClass =
    'w-full px-2.5 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-vc-500';

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        disabled={disabled}
        aria-expanded={open}
        aria-controls="leader-group-adder"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-vc-600 dark:text-vc-400 hover:text-vc-700 dark:hover:text-vc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-500 rounded disabled:opacity-60"
      >
        <Users className="w-4 h-4" aria-hidden="true" />
        Add a group by filter
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div
          id="leader-group-adder"
          className="mt-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-800/60 p-3"
        >
          <div className="grid grid-cols-2 gap-2.5">
            {FIELDS.map(({ field, label, any }) => (
              <label key={field} className="block">
                <span className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{label}</span>
                <select
                  value={filter[field]}
                  onChange={e => setFilter(f => ({ ...f, [field]: e.target.value }))}
                  disabled={disabled}
                  className={selectClass}
                >
                  <option value="">{any}</option>
                  {options[field].map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-gray-600 dark:text-gray-400" aria-live="polite">{summary}</p>
            <button
              type="button"
              onClick={add}
              disabled={disabled || toAdd.length === 0}
              className="inline-flex items-center rounded-md bg-vc-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-vc-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {toAdd.length > 0 ? `Add ${toAdd.length} ${toAdd.length === 1 ? 'leader' : 'leaders'}` : 'Add leaders'}
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            Archived leaders are left out unless you pick that status. Remove anyone you don&apos;t want from the list above.
          </p>
        </div>
      )}
    </div>
  );
}
