'use client';

import React from 'react';

export function SortTh({ col, label, sortCol, sortDir, onSort, className = '' }: {
  col: string; label: React.ReactNode; sortCol: string | null; sortDir: 'asc' | 'desc';
  onSort: (col: string) => void; className?: string;
}) {
  const active = sortCol === col;
  return (
    <th
      className={`text-left text-xs font-medium uppercase tracking-wide px-4 py-3 cursor-pointer select-none group ${className}`}
      onClick={() => onSort(col)}
    >
      <span className={`inline-flex items-center gap-1 transition-colors ${active ? 'text-indigo-300' : 'text-slate-400 group-hover:text-slate-200'}`}>
        {label}
        <span className={`transition-opacity ${active ? 'opacity-100' : 'opacity-0 group-hover:opacity-50'}`}>
          {active && sortDir === 'asc' ? '↑' : '↓'}
        </span>
      </span>
    </th>
  );
}
