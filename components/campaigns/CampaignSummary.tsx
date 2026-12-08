'use client';

import React from 'react';
import type { CampaignPerson } from '../../hooks/useCampaigns';
import { summaryRows, type SummaryCell } from './campaignHelpers';

export function CampaignSummary({ people, facets, showAttendance }: {
  people: CampaignPerson[];
  facets: { key: string; label: string }[];
  showAttendance: boolean;
}) {
  const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '—');
  if (facets.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 py-12 text-center">
        <p className="text-slate-400 text-sm">Nothing to summarize yet.</p>
        <p className="text-slate-500 text-xs mt-1">Add columns like Campus or Team to your invite list to see breakdowns.</p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {facets.map(f => {
        const { total, rows } = summaryRows(people, f.key);
        const renderRow = (label: string, s: SummaryCell, head = false) => (
          <tr className={head ? 'font-semibold text-slate-100 bg-zinc-800/40' : 'text-slate-200'}>
            <td className="px-4 py-2 whitespace-nowrap">{label}</td>
            <td className="px-4 py-2 text-right tabular-nums">{s.invited}</td>
            <td className="px-4 py-2 text-right tabular-nums">{s.responded}</td>
            <td className="px-4 py-2 text-right tabular-nums">{pct(s.responded, s.invited)}</td>
            <td className="px-4 py-2 text-right tabular-nums text-green-400/90">{s.yes}</td>
            <td className="px-4 py-2 text-right tabular-nums text-amber-400/90">{s.no}</td>
            <td className="px-4 py-2 text-right tabular-nums text-red-400/80">{s.invited - s.responded}</td>
            {showAttendance && (
              <>
                <td className="px-4 py-2 text-right tabular-nums text-teal-400/90">{s.attended}</td>
                <td className="px-4 py-2 text-right tabular-nums text-teal-400/70">{pct(s.attended, s.invited)}</td>
              </>
            )}
          </tr>
        );
        return (
          <div key={f.key} className="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-800 text-sm font-semibold text-white">By {f.label}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-800 text-left text-xs text-slate-400 uppercase tracking-wide">
                    <th className="px-4 py-2 font-medium">{f.label}</th>
                    <th className="px-4 py-2 font-medium text-right">Invited</th>
                    <th className="px-4 py-2 font-medium text-right">Responded</th>
                    <th className="px-4 py-2 font-medium text-right">Resp %</th>
                    <th className="px-4 py-2 font-medium text-right">RSVP Yes</th>
                    <th className="px-4 py-2 font-medium text-right">RSVP No</th>
                    <th className="px-4 py-2 font-medium text-right">No Response</th>
                    {showAttendance && (
                      <>
                        <th className="px-4 py-2 font-medium text-right">Attended</th>
                        <th className="px-4 py-2 font-medium text-right">Att %</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {renderRow('All VCC', total, true)}
                  {rows.map(r => <React.Fragment key={r.value}>{renderRow(r.value, r)}</React.Fragment>)}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
