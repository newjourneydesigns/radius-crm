'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

// Multi-select dropdown for one filter column. Checked values OR together
// within the column; different columns still AND together.
export function FacetMultiSelect({ values, selected, onChange }: {
  values: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function toggle(v: string) {
    onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);
  }

  const summary =
    selected.length === 0 ? 'All'
    : selected.length === 1 ? selected[0]
    : `${selected.length} selected`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-1.5 bg-zinc-800 border rounded-lg px-2.5 py-1.5 text-xs text-left focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-colors ${
          selected.length > 0 ? 'border-indigo-500/50 text-indigo-200' : 'border-zinc-700 text-slate-300'
        }`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className={`w-3.5 h-3.5 flex-shrink-0 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} strokeWidth={2} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 min-w-[11rem] bg-zinc-900 border border-zinc-700 rounded-lg shadow-xl z-30 overflow-hidden">
          <button
            type="button"
            className="w-full text-left px-3 py-1.5 text-xs text-slate-400 hover:text-white hover:bg-zinc-800 transition-colors border-b border-zinc-800 disabled:opacity-40"
            onClick={() => onChange([])}
            disabled={selected.length === 0}
          >
            All (clear selection)
          </button>
          <div className="max-h-52 overflow-y-auto py-1">
            {values.map(v => (
              <label
                key={v}
                className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-200 hover:bg-zinc-800 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  className="w-3.5 h-3.5 rounded border-zinc-600 bg-zinc-800 accent-indigo-500 cursor-pointer flex-shrink-0"
                  checked={selected.includes(v)}
                  onChange={() => toggle(v)}
                />
                <span className="truncate">{v}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
