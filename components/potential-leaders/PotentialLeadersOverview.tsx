'use client';

/**
 * Potential Leaders across every circle — the filtered report.
 *
 * People are grouped under their circle and circles are ordered by campus,
 * never ranked against each other: a leader who writes detailed summaries
 * would lift their own members over everyone else's. Each row is a pointer;
 * the sentence-level evidence lives on the circle's own tab.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import Fuse from 'fuse.js';
import { DateTime } from 'luxon';
import {
  POTENTIAL_LEADERS_WINDOWS,
  filterOverviewByTier,
  overviewToCsv,
  type OverviewCircle,
  type OverviewTier,
  type PotentialLeaderCandidate,
  type PotentialLeadersOverview as OverviewData,
  type PotentialLeadersWindow,
} from '../../lib/potentialLeaders';
import type { OverviewQuery } from '../../hooks/usePotentialLeadersOverview';

const TIERS: Array<{ key: OverviewTier; label: string }> = [
  { key: 'all', label: 'Both' },
  { key: 'strong', label: 'Strong signals' },
  { key: 'watch', label: 'Worth watching' },
];

const selectClass =
  'w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-slate-200 focus:border-vc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400';

function FilterSelect({
  label, value, options, onChange,
}: { label: string; value: string; options: string[]; onChange: (next: string) => void }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs text-slate-500">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        <option value="">All</option>
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function PersonRow({ person }: { person: PotentialLeaderCandidate }) {
  const { attended, eligible, rate, pattern } = person.attendance;
  const facts = [
    eligible > 0 ? `${attended} of ${eligible} meetings${rate !== null ? ` (${Math.round(rate * 100)}%)` : ''}` : null,
    person.tenure.months !== null && person.tenure.months >= 1
      ? `${person.tenure.atLeast ? 'at least ' : ''}${person.tenure.months} mo in the circle`
      : null,
    person.mentions.leadership > 0 ? `named for stepping in ${person.mentions.leadership}×` : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-white">
          <span>{person.name}</span>
          <span
            className={`rounded-full border px-2 py-px text-[11px] font-medium ${
              person.tier === 'strong' ? 'border-vc-500/60 text-vc-300' : 'border-zinc-600 text-slate-400'
            }`}
          >
            {person.tier === 'strong' ? 'Strong signals' : 'Worth watching'}
          </span>
        </p>
        <p className="mt-0.5 text-xs text-slate-400">{facts.join(', ')}</p>
      </div>
      <div className="flex flex-wrap gap-[3px]" role="img" aria-label={`Attended ${attended} of ${eligible} meetings`}>
        {pattern.map((state, index) => (
          <span
            key={index}
            className={
              state === 'present'
                ? 'h-2.5 w-2.5 rounded-[2px] bg-vc-500'
                : state === 'absent'
                  ? 'h-2.5 w-2.5 rounded-[2px] border border-zinc-600'
                  : 'h-2.5 w-2.5 rounded-[2px] bg-zinc-800'
            }
          />
        ))}
      </div>
    </li>
  );
}

function CircleBlock({ circle }: { circle: OverviewCircle }) {
  return (
    <section className="rounded-xl border border-zinc-700 bg-zinc-800/40 px-4 pb-2 pt-4 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold text-white">{circle.leaderName}</h3>
        <Link
          href={`/circle/${circle.leaderId}/potential-leaders`}
          className="text-xs font-medium underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400 rounded"
        >
          See the evidence
        </Link>
      </div>
      <p className="mt-0.5 text-xs text-slate-500">
        {[circle.campus, circle.circleType, circle.acpd ? `ACPD ${circle.acpd}` : ''].filter(Boolean).join(', ')}
      </p>
      {circle.rosterSource === 'attendance' && (
        <p className="mt-2 text-xs text-amber-300/90">
          Roster not loaded, so this is from who CCB recorded at meetings and ages are unchecked. Open the circle to load it.
        </p>
      )}
      <ul className="mt-2 divide-y divide-zinc-800">
        {circle.people.map((person) => (
          <PersonRow key={person.ccbId} person={person} />
        ))}
      </ul>
    </section>
  );
}

function downloadCsv(csv: string, today: string) {
  // The BOM makes Excel read names with accents as UTF-8.
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `potential-leaders-${today}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** ", built today at 5:41 AM" — or nothing when the time is missing. */
function savedLabel(generatedAt: string | undefined): string {
  const at = generatedAt ? DateTime.fromISO(generatedAt).setZone('America/Chicago') : null;
  if (!at || !at.isValid) return '';
  const now = DateTime.now().setZone('America/Chicago');
  const day = at.hasSame(now, 'day')
    ? 'today'
    : at.hasSame(now.minus({ days: 1 }), 'day') ? 'yesterday' : `on ${at.toFormat('MMM d')}`;
  return `, built ${day} at ${at.toFormat('h:mm a')}`;
}

/** The shape of the page while it loads: circle header, then a few name rows. */
function ReportSkeleton() {
  return (
    <div className="mt-6" role="status" aria-busy="true">
      <p className="text-xs text-slate-500">Loading the report…</p>
      <div className="mt-4 animate-pulse space-y-6">
        {[3, 2, 4].map((rows, block) => (
          <div key={block} className="rounded-xl border border-zinc-700/70 bg-zinc-800/30 p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="h-4 w-40 rounded bg-zinc-700/70" />
                <div className="h-3 w-56 max-w-full rounded bg-zinc-700/40" />
              </div>
              <div className="h-3 w-24 rounded bg-zinc-700/40" />
            </div>
            <div className="mt-4 space-y-3">
              {Array.from({ length: rows }, (_, row) => (
                <div key={row} className="flex items-center gap-3">
                  <div className="h-3.5 w-32 rounded bg-zinc-700/60" />
                  <div className="h-5 w-20 rounded-full bg-zinc-700/40" />
                  <div className="hidden h-3 flex-1 rounded bg-zinc-700/30 sm:block" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PotentialLeadersOverview({
  data, loading, refreshing, error, query, onQueryChange, onRetry, onRefresh,
}: {
  data: OverviewData | null;
  loading: boolean;
  error: string | null;
  query: OverviewQuery;
  onQueryChange: (next: OverviewQuery) => void;
  onRetry: () => void;
  /** True while the server rebuilds the saved report. */
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [tier, setTier] = useState<OverviewTier>('all');
  const [search, setSearch] = useState('');

  const circles = useMemo(() => {
    const byTier = filterOverviewByTier(data?.circles ?? [], tier);
    const term = search.trim();
    if (!term) return byTier;
    // Search finds a person by name, or a whole circle by its leader's name.
    return byTier
      .map((circle) => {
        if (new Fuse([circle], { keys: ['leaderName'], threshold: 0.3 }).search(term).length > 0) return circle;
        const people = new Fuse(circle.people, { keys: ['name'], threshold: 0.3 }).search(term).map((r) => r.item);
        return { ...circle, people };
      });
  }, [data, tier, search]);

  const listed = circles.filter((circle) => circle.people.length > 0);
  const empty = circles.filter((circle) => circle.people.length === 0);
  const peopleCount = listed.reduce((sum, circle) => sum + circle.people.length, 0);
  const options = data?.options ?? { campuses: [], acpds: [], circleTypes: [] };
  const set = (patch: Partial<OverviewQuery>) => onQueryChange({ ...query, ...patch });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-xl font-semibold tracking-tight text-white">Potential Leaders</h1>
        <span
          className="rounded-full border border-amber-400/50 px-2.5 py-0.5 text-xs font-medium text-amber-300"
          title="This report is new. Treat what it shows as a prompt, and tell us where it gets someone wrong."
        >
          Experiment
        </span>
      </div>
      <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
        Members across every circle who keep showing up and get named for stepping in. Each name is a reason to
        ask that circle&rsquo;s leader a question, not a decision about the person.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <FilterSelect label="Campus" value={query.campus} options={options.campuses} onChange={(campus) => set({ campus })} />
        <FilterSelect label="ACPD" value={query.acpd} options={options.acpds} onChange={(acpd) => set({ acpd })} />
        <FilterSelect label="Circle type" value={query.circleType} options={options.circleTypes} onChange={(circleType) => set({ circleType })} />
        <label className="block min-w-0">
          <span className="mb-1 block text-xs text-slate-500">Looking back</span>
          <select
            value={query.window}
            onChange={(e) => set({ window: e.target.value as PotentialLeadersWindow })}
            className={selectClass}
          >
            {POTENTIAL_LEADERS_WINDOWS.map((option) => (
              <option key={option.key} value={option.key}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5" role="group" aria-label="Which signal to show">
          {TIERS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={tier === option.key}
              onClick={() => setTier(option.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400 ${
                tier === option.key
                  ? 'bg-vc-500 text-white'
                  : 'border border-zinc-700 text-slate-300 hover:border-zinc-500 hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search a person or leader"
          aria-label="Search a person or leader"
          className="min-w-[12rem] flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-slate-200 placeholder:text-slate-500 focus:border-vc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400"
        />
        <button
          type="button"
          disabled={peopleCount === 0}
          onClick={() => data && downloadCsv(overviewToCsv(listed), data.today)}
          className="rounded-lg border border-vc-500/60 px-3 py-1.5 text-xs font-medium text-vc-300 hover:bg-vc-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Export CSV
        </button>
      </div>

      {loading && !data && <ReportSkeleton />}

      {error && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <span>{error}</span>
          <button type="button" onClick={onRetry} className="rounded-lg border border-red-400/40 px-3 py-1 text-xs font-medium text-red-200 hover:bg-red-500/10">
            Try again
          </button>
        </div>
      )}

      {data && !error && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <p className="mt-5 text-xs text-slate-500">
            {peopleCount} {peopleCount === 1 ? 'person' : 'people'} in {listed.length} of {circles.length} circle
            {circles.length === 1 ? '' : 's'}, since {DateTime.fromISO(data.windowStart).toFormat('MMM d, yyyy')}.
            Grouped by circle and ordered by campus; circles are not ranked against each other.
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span>
              {refreshing
                ? 'Scoring every circle again. This can take a little while.'
                : `Saved report${savedLabel(data.generatedAt)}. It is rebuilt every morning.`}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="font-medium text-vc-300 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {refreshing ? 'Refreshing…' : 'Refresh now'}
            </button>
          </p>

          {circles.length === 0 ? (
            <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-800/40 px-5 py-8 text-center">
              <p className="text-sm text-slate-200">No circles match these filters</p>
              <p className="mt-1 text-xs text-slate-500">Set a filter back to All to widen the list.</p>
            </div>
          ) : listed.length === 0 ? (
            <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-800/40 px-5 py-8 text-center">
              <p className="text-sm text-slate-200">Nobody stands out in these circles yet</p>
              <p className="mt-1 text-xs text-slate-500">Try a longer look back, or clear the search.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {listed.map((circle) => (
                <CircleBlock key={circle.leaderId} circle={circle} />
              ))}
            </div>
          )}

          {empty.length > 0 && !search.trim() && (
            <details className="mt-8">
              <summary className="cursor-pointer rounded text-sm font-semibold text-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400">
                Circles with nobody listed <span className="font-normal text-slate-500">({empty.length})</span>
              </summary>
              <p className="mt-1 text-xs text-slate-500">
                Worth a conversation too: these leaders may have someone in mind the records don&rsquo;t show.
              </p>
              <ul className="mt-3 divide-y divide-zinc-800 rounded-xl border border-zinc-700 bg-zinc-800/40 px-4 sm:px-5">
                {empty.map((circle) => (
                  <li key={circle.leaderId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-200">{circle.leaderName}</p>
                      <p className="text-xs text-slate-500">
                        {[circle.campus, circle.circleType].filter(Boolean).join(', ')}
                        {circle.campus || circle.circleType ? '. ' : ''}
                        {!circle.enoughData
                          ? `Only ${circle.meetingsInWindow} meeting${circle.meetingsInWindow === 1 ? '' : 's'} with attendance, too few to go on`
                          : circle.summariesInWindow > 0 && circle.summariesNamingMembers === 0
                            ? 'Summaries name no members, and nobody clears the bar on attendance alone'
                            : 'Nobody clears the bar yet'}
                      </p>
                    </div>
                    <Link
                      href={`/circle/${circle.leaderId}/potential-leaders`}
                      className="text-xs font-medium underline-offset-2 hover:underline"
                    >
                      Open circle
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
