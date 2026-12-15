'use client';

import { useMemo, useRef, useState } from 'react';
import Fuse from 'fuse.js';
import { Search, X } from 'lucide-react';

interface Leader { id: number; name: string; }

interface MultiLeaderPickerProps {
  leaders: Leader[];
  value: number[];
  onChange: (leaderIds: number[]) => void;
  disabled?: boolean;
  isLoading?: boolean;
}

/**
 * Search-and-add picker for several leaders. Picked leaders show as removable
 * chips above the search box; the search stays open after each pick so adding
 * the next leader is one more search away.
 */
export default function MultiLeaderPicker({
  leaders,
  value,
  onChange,
  disabled = false,
  isLoading = false,
}: MultiLeaderPickerProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => {
    const byId = new Map(leaders.map(l => [l.id, l]));
    return value.map(id => byId.get(id)).filter((l): l is Leader => Boolean(l));
  }, [leaders, value]);

  const available = useMemo(() => leaders.filter(l => !value.includes(l.id)), [leaders, value]);
  const fuse = useMemo(
    () => new Fuse(available, { keys: ['name'], threshold: 0.4, ignoreLocation: true }),
    [available]
  );
  const matches = useMemo(() => {
    const q = query.trim();
    return q ? fuse.search(q).map(r => r.item).slice(0, 30) : [];
  }, [query, fuse]);

  const add = (leader: Leader) => {
    onChange([...value, leader.id]);
    setQuery('');
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const remove = (id: number) => onChange(value.filter(v => v !== id));

  // Same touch fix as LeaderCombobox: commit on pointer-up, before the keyboard
  // dismissal reflows the list out from under the finger.
  const tapStart = useRef<{ x: number; y: number; id: number } | null>(null);
  const beginTap = (e: React.PointerEvent) => {
    tapStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const endTap = (action: () => void) => (e: React.PointerEvent) => {
    const start = tapStart.current;
    tapStart.current = null;
    if (!start || start.id !== e.pointerId) return;
    if (Math.abs(e.clientX - start.x) > 10 || Math.abs(e.clientY - start.y) > 10) return;
    e.preventDefault();
    action();
  };

  if (isLoading) {
    return (
      <div className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-400 text-sm">
        Loading leaders...
      </div>
    );
  }

  return (
    <div>
      {selected.length > 1 && (
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs text-gray-600 dark:text-gray-400">{selected.length} leaders added</span>
          {!disabled && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-xs font-medium text-vc-600 dark:text-vc-400 hover:text-vc-700 dark:hover:text-vc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-500 rounded"
            >
              Clear all
            </button>
          )}
        </div>
      )}
      {selected.length > 0 && (
        // A whole campus can be dozens of chips; scroll them rather than push
        // the rest of the form off screen.
        <ul className="flex flex-wrap gap-1.5 mb-2 max-h-40 overflow-y-auto" aria-label="Selected leaders">
          {selected.map(leader => (
            <li key={leader.id}>
              {/* The whole chip removes the leader, so it stays a comfortable
                  touch target inside dialogs (which force 44px buttons). */}
              <button
                type="button"
                onClick={() => remove(leader.id)}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 rounded-full border border-vc-500/40 bg-vc-500/10 pl-3 pr-2 py-1 text-sm text-gray-900 dark:text-gray-100 hover:border-vc-500 focus:outline-none focus:ring-2 focus:ring-vc-500 disabled:opacity-60"
                aria-label={`Remove ${leader.name}`}
              >
                <span>{leader.name}</span>
                {!disabled && <X className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        <Search
          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && matches[0]) {
              e.preventDefault();
              add(matches[0]);
            }
          }}
          placeholder={selected.length ? 'Add another leader...' : 'Search leaders...'}
          className="w-full pl-8 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-vc-500 transition-colors"
          disabled={disabled}
          autoComplete="off"
          aria-label="Search leaders to add"
        />
      </div>

      {query.trim() && (
        <div className="mt-1 max-h-40 overflow-y-auto rounded-md border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 divide-y divide-gray-100 dark:divide-gray-600/50">
          {matches.length === 0 ? (
            <div className="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">No leaders found</div>
          ) : (
            matches.map(leader => (
              <button
                key={leader.id}
                type="button"
                onPointerDown={beginTap}
                onPointerUp={endTap(() => add(leader))}
                onClick={() => add(leader)}
                disabled={disabled}
                className="w-full text-left px-3 py-2 text-sm text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-600/60 active:bg-gray-100 dark:active:bg-gray-600 transition-colors"
              >
                {leader.name}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
