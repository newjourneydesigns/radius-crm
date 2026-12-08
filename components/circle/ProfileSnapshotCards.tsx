'use client';

import Link from 'next/link';
import type { LeadershipSnapshot } from '../../lib/supabase';
import { formatRating } from '../../lib/leadershipSnapshot';
import { snapMax } from '../../lib/circleProfileHelpers';

// Health Snapshot + Scorecard summary cards for the profile page. They are
// currently rendered behind a `false &&` guard (hidden until ready for ACPDs).

export type ScorecardSummary = {
  reach: number;
  connect: number;
  disciple: number;
  develop: number;
  average: number;
};

/** Leader Health Snapshot — desktop sidebar. */
export function HealthSnapshotSidebarCard({
  leaderId,
  latestHealth,
}: {
  leaderId: number;
  latestHealth: LeadershipSnapshot | null;
}) {
  const overallPct = latestHealth?.overall_score ?? null;
  const max = latestHealth ? snapMax(latestHealth) : 5;
  const numColor = overallPct == null ? 'text-white'
    : overallPct >= 70 ? 'text-emerald-400'
    : overallPct >= 50 ? 'text-amber-400'
    : 'text-red-400';
  return (
    <div className="hidden lg:flex lg:flex-col bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass overflow-hidden">
      <div className="px-4 py-3 border-b border-zinc-700 flex items-center justify-between">
        <Link href={`/circle/${leaderId}/leadership-snapshot`} className="text-xs font-semibold uppercase tracking-wide text-slate-500 hover:text-emerald-400 transition-colors">Health Snapshot</Link>
        {overallPct != null && (
          <span className={`text-sm font-bold ${numColor}`}>
            {formatRating(overallPct, max)}<span className="text-xs font-normal text-slate-500">/{max}</span>
          </span>
        )}
      </div>
      {latestHealth ? (
        <Link href={`/circle/${leaderId}/leadership-snapshot`} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-700/40 transition-colors">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1">
              <span className={`text-2xl font-bold leading-none ${numColor}`}>{formatRating(overallPct!, max)}</span>
              <span className="text-xs font-normal text-slate-500">/ {max} overall</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Last taken {new Date(latestHealth.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
          </div>
          <svg className="w-4 h-4 text-slate-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      ) : (
        <div className="px-4 py-3">
          <Link href={`/circle/${leaderId}/leadership-snapshot`} className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 transition-colors">
            No snapshot yet — view page
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      )}
    </div>
  );
}

/** Scorecard Summary — desktop sidebar. */
export function ScorecardSidebarCard({
  leaderId,
  scorecardSummary,
}: {
  leaderId: number;
  scorecardSummary: ScorecardSummary | null;
}) {
  const scores = scorecardSummary;
  const dims = [
    { key: 'reach',    label: 'Reach',    value: scores?.reach,    color: 'text-blue-400',   bg: 'bg-blue-500/15',   dot: 'bg-blue-400' },
    { key: 'connect',  label: 'Connect',  value: scores?.connect,  color: 'text-green-400',  bg: 'bg-green-500/15',  dot: 'bg-green-400' },
    { key: 'disciple', label: 'Disciple', value: scores?.disciple, color: 'text-violet-400', bg: 'bg-violet-500/15', dot: 'bg-violet-400' },
    { key: 'develop',  label: 'Develop',  value: scores?.develop,  color: 'text-orange-400', bg: 'bg-orange-500/15', dot: 'bg-orange-400' },
  ];
  return (
    <div className="hidden lg:flex lg:flex-col flex-1 bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass overflow-hidden">
      <div className="px-4 py-3 border-b border-zinc-700 flex items-center justify-between">
        <Link href={`/circle/${leaderId}/scorecard`} className="text-xs font-semibold uppercase tracking-wide text-slate-500 hover:text-blue-400 transition-colors">Scorecard</Link>
        {scores?.average != null && (
          <span className="text-sm font-bold text-white">
            {scores.average}<span className="text-xs font-normal text-slate-500">/5</span>
          </span>
        )}
      </div>
      {scores != null ? (
        <>
          <div className="flex-1 flex flex-col divide-y divide-zinc-700/60">
            {dims.map(d => (
              <Link
                key={d.key}
                href={`/circle/${leaderId}/scorecard?dimension=${d.key}`}
                className={`flex-1 flex items-center justify-between px-4 gap-3 ${d.bg} hover:brightness-110 transition-all cursor-pointer`}
              >
                <span className={`text-sm font-semibold ${d.color} w-16 shrink-0`}>{d.label}</span>
                <div className="flex gap-1.5 flex-1 justify-center">
                  {[1,2,3,4,5].map(i => (
                    <div key={i} className={`w-2.5 h-2.5 rounded-full transition-colors ${i <= (d.value ?? 0) ? d.dot : 'bg-zinc-600/60'}`} />
                  ))}
                </div>
                <span className="text-base font-bold text-white w-8 text-right shrink-0">{d.value}<span className="text-xs font-normal text-slate-500">/5</span></span>
              </Link>
            ))}
          </div>
          <div className="px-4 py-2.5 border-t border-zinc-700">
            <Link
              href={`/circle/${leaderId}/scorecard`}
              className="text-xs text-slate-500 hover:text-blue-400 flex items-center gap-1 transition-colors"
            >
              View full scorecard
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
        </>
      ) : (
        <div className="px-4 py-3">
          <Link
            href={`/circle/${leaderId}/scorecard`}
            className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors"
          >
            View scorecard
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      )}
    </div>
  );
}

/** Leader Health Snapshot — mobile. */
export function HealthSnapshotMobileCard({
  leaderId,
  latestHealth,
}: {
  leaderId: number;
  latestHealth: LeadershipSnapshot | null;
}) {
  const overallPct = latestHealth?.overall_score ?? null;
  const max = latestHealth ? snapMax(latestHealth) : 5;
  const numColor = overallPct == null ? 'text-white'
    : overallPct >= 70 ? 'text-emerald-400'
    : overallPct >= 50 ? 'text-amber-400'
    : 'text-red-400';
  return (
    <div className="lg:hidden max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
      <div className="bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-700 flex items-center justify-between">
          <Link href={`/circle/${leaderId}/leadership-snapshot`} className="text-xs font-semibold uppercase tracking-wide text-slate-500 hover:text-emerald-400 transition-colors">Health Snapshot</Link>
          {overallPct != null && (
            <span className={`text-sm font-bold ${numColor}`}>
              {formatRating(overallPct, max)}<span className="text-xs font-normal text-slate-500">/{max}</span>
            </span>
          )}
        </div>
        {latestHealth ? (
          <Link href={`/circle/${leaderId}/leadership-snapshot`} className="flex items-center justify-between px-4 py-3 hover:bg-zinc-700/40 transition-colors">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1">
                <span className={`text-2xl font-bold leading-none ${numColor}`}>{formatRating(overallPct!, max)}</span>
                <span className="text-xs font-normal text-slate-500">/ {max} overall</span>
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Last taken {new Date(latestHealth.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </div>
            </div>
            <svg className="w-4 h-4 text-slate-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        ) : (
          <Link href={`/circle/${leaderId}/leadership-snapshot`} className="flex items-center justify-between px-4 py-3 hover:bg-zinc-700/50 transition-colors">
            <span className="text-sm text-slate-400">No snapshot yet — tap to view</span>
            <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        )}
      </div>
    </div>
  );
}

/** Scorecard Summary — mobile (bottom of page). */
export function ScorecardMobileCard({
  leaderId,
  scorecardSummary,
}: {
  leaderId: number;
  scorecardSummary: ScorecardSummary | null;
}) {
  const scores = scorecardSummary;
  const dims = [
    { key: 'reach',    label: 'Reach',    value: scores?.reach,    color: 'text-blue-400',   dot: 'bg-blue-400' },
    { key: 'connect',  label: 'Connect',  value: scores?.connect,  color: 'text-green-400',  dot: 'bg-green-400' },
    { key: 'disciple', label: 'Disciple', value: scores?.disciple, color: 'text-violet-400', dot: 'bg-violet-400' },
    { key: 'develop',  label: 'Develop',  value: scores?.develop,  color: 'text-orange-400', dot: 'bg-orange-400' },
  ];
  return (
    <div className="lg:hidden max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 pb-28">
    <div className="bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass overflow-hidden">
      <div className="px-4 py-3 border-b border-zinc-700 flex items-center justify-between">
        <Link href={`/circle/${leaderId}/scorecard`} className="text-xs font-semibold uppercase tracking-wide text-slate-500 hover:text-blue-400 transition-colors">Scorecard</Link>
        {scores?.average != null && (
          <span className="text-sm font-bold text-white">
            {scores.average}<span className="text-xs font-normal text-slate-500">/5</span>
          </span>
        )}
      </div>
      {scores != null ? (
        <div className="divide-y divide-zinc-700/60">
          {dims.map(d => (
            <Link
              key={d.key}
              href={`/circle/${leaderId}/scorecard?dimension=${d.key}`}
              className="flex items-center justify-between px-4 py-2.5 hover:bg-zinc-700/40 transition-colors"
            >
              <span className={`text-sm font-semibold ${d.color} w-16 shrink-0`}>{d.label}</span>
              <div className="flex gap-1.5 flex-1 justify-center">
                {[1,2,3,4,5].map(i => (
                  <div key={i} className={`w-2.5 h-2.5 rounded-full ${i <= (d.value ?? 0) ? d.dot : 'bg-zinc-600/60'}`} />
                ))}
              </div>
              <span className="text-base font-bold text-white w-8 text-right shrink-0">{d.value}<span className="text-xs font-normal text-slate-500">/5</span></span>
            </Link>
          ))}
        </div>
      ) : (
        <Link href={`/circle/${leaderId}/scorecard`} className="flex items-center justify-between px-4 py-3 hover:bg-zinc-700/50 transition-colors">
          <span className="text-sm text-slate-400">No scores yet — tap to add</span>
          <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      )}
    </div>
    </div>
  );
}
