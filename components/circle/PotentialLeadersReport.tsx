'use client';

/**
 * Potential Leaders — the people in one circle showing early signs of leading.
 *
 * Presentational: the numbers and the tiers are worked out in
 * lib/potentialLeaders.ts. This shows the evidence beside every name, because
 * the list is a prompt for a coaching conversation and an ACPD has to be able
 * to see why someone is on it before raising their name.
 */
import { DateTime } from 'luxon';
import {
  MIN_MEETINGS_FOR_REPORT,
  POTENTIAL_LEADERS_WINDOWS,
  type PotentialLeaderCandidate,
  type PotentialLeadersWindow,
} from '../../lib/potentialLeaders';
import type { PotentialLeadersResponse } from '../../hooks/usePotentialLeaders';

const fmtDate = (iso: string) => DateTime.fromISO(iso).toFormat('MMM d');

function firstName(name: string | null | undefined): string {
  return String(name ?? '').trim().split(/\s+/)[0] || 'the leader';
}

/** One square per meeting, oldest on the left. */
function AttendanceStrip({ candidate }: { candidate: PotentialLeaderCandidate }) {
  const { pattern, attended, eligible } = candidate.attendance;
  if (pattern.length === 0) return null;
  return (
    <div
      className="flex flex-wrap gap-[3px]"
      role="img"
      aria-label={`Attended ${attended} of ${eligible} meetings`}
    >
      {pattern.map((state, index) => (
        <span
          key={index}
          className={
            state === 'present'
              ? 'h-3 w-3 rounded-[3px] bg-vc-500'
              : state === 'absent'
                ? 'h-3 w-3 rounded-[3px] border border-zinc-600'
                : 'h-3 w-3 rounded-[3px] bg-zinc-800'
          }
        />
      ))}
    </div>
  );
}

function CandidateRow({ candidate }: { candidate: PotentialLeaderCandidate }) {
  const { mentions } = candidate;
  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-base font-semibold text-white">{candidate.name}</h3>
        <AttendanceStrip candidate={candidate} />
      </div>

      <ul className="mt-2 space-y-0.5 text-sm text-slate-300">
        {candidate.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>

      {mentions.evidence.length > 0 && (
        <div className="mt-3 space-y-2">
          {mentions.evidence.map((item) => (
            <blockquote
              key={`${item.date}-${item.snippet}`}
              className={`border-l-2 pl-3 text-sm ${
                item.kind === 'leadership' ? 'border-vc-500 text-slate-200' : 'border-zinc-600 text-slate-400'
              }`}
            >
              <span>“{item.snippet}”</span>
              <span className="ml-2 whitespace-nowrap text-xs text-slate-500">{fmtDate(item.date)}</span>
            </blockquote>
          ))}
        </div>
      )}

      {(candidate.ageUnknown || mentions.prayer > 0) && (
        <p className="mt-2 text-xs text-slate-500">
          {[
            mentions.prayer > 0
              ? `Also named in ${mentions.prayer} prayer request${mentions.prayer === 1 ? '' : 's'}, which doesn't count toward this list`
              : null,
            candidate.ageUnknown ? 'No birthday on file, so check they are an adult' : null,
          ].filter(Boolean).join('. ')}
          .
        </p>
      )}
    </li>
  );
}

function Tier({ title, blurb, people }: { title: string; blurb: string; people: PotentialLeaderCandidate[] }) {
  if (people.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-white">
        {title} <span className="font-normal text-slate-500">({people.length})</span>
      </h2>
      <p className="mt-0.5 text-xs text-slate-500">{blurb}</p>
      <ul className="mt-4 divide-y divide-zinc-800 rounded-xl border border-zinc-700 bg-zinc-800/40 px-4 py-5 sm:px-5">
        {people.map((candidate) => (
          <CandidateRow key={candidate.ccbId} candidate={candidate} />
        ))}
      </ul>
    </section>
  );
}

export default function PotentialLeadersReport({
  data,
  loading,
  error,
  window,
  onWindowChange,
  onRetry,
}: {
  data: PotentialLeadersResponse | null;
  loading: boolean;
  error: string | null;
  window: PotentialLeadersWindow;
  onWindowChange: (next: PotentialLeadersWindow) => void;
  onRetry: () => void;
}) {
  const report = data?.report ?? null;
  const leaderFirst = firstName(data?.leader.name);
  const strong = report?.candidates.filter((c) => c.tier === 'strong') ?? [];
  const watch = report?.candidates.filter((c) => c.tier === 'watch') ?? [];
  const rest = report?.candidates.filter((c) => c.tier === 'none') ?? [];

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
        People in this circle who keep showing up and get named for stepping in. It is a place to start a
        conversation with {leaderFirst}, who knows these people far better than attendance does.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">Looking back</span>
        <div className="flex gap-1.5" role="group" aria-label="How far back to look">
          {POTENTIAL_LEADERS_WINDOWS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={window === option.key}
              onClick={() => onWindowChange(option.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400 ${
                window === option.key
                  ? 'bg-vc-500 text-white'
                  : 'border border-zinc-700 text-slate-300 hover:border-zinc-500 hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {loading && !report && (
        <div className="mt-8 space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl border border-zinc-700 bg-zinc-800/40" />
          ))}
        </div>
      )}

      {error && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <span>{error}</span>
          <button type="button" onClick={onRetry} className="rounded-lg border border-red-400/40 px-3 py-1 text-xs font-medium text-red-200 hover:bg-red-500/10">
            Try again
          </button>
        </div>
      )}

      {report && !error && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <p className="mt-4 text-xs text-slate-500">
            {report.meetingsInWindow} meeting{report.meetingsInWindow === 1 ? '' : 's'} with attendance and{' '}
            {report.summariesInWindow} written summar{report.summariesInWindow === 1 ? 'y' : 'ies'} since{' '}
            {DateTime.fromISO(report.windowStart).toFormat('MMM d, yyyy')}.
          </p>

          {!data?.hasCcbGroup ? (
            <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-800/40 px-5 py-8 text-center">
              <p className="text-sm text-slate-200">This circle has no CCB group linked</p>
              <p className="mt-1 text-xs text-slate-500">Add the CCB Group ID on the profile so attendance can be read.</p>
            </div>
          ) : data.rosterCount === 0 ? (
            <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-800/40 px-5 py-8 text-center">
              <p className="text-sm text-slate-200">CCB returned no members for this circle</p>
              <p className="mt-1 text-xs text-slate-500">
                Check that the CCB Group ID on the profile is right and that the group has members in CCB.
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-4 rounded-lg border border-vc-500/60 px-3 py-1.5 text-xs font-medium text-vc-300 hover:bg-vc-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400"
              >
                Try again
              </button>
            </div>
          ) : !report.enoughData ? (
            <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-800/40 px-5 py-8 text-center">
              <p className="text-sm text-slate-200">Not enough meetings to go on yet</p>
              <p className="mt-1 text-xs text-slate-500">
                This needs at least {MIN_MEETINGS_FOR_REPORT} meetings with attendance. Try a longer look back.
              </p>
            </div>
          ) : (
            <>
              {data.rosterSource === 'attendance' && (
                <p className="mt-4 rounded-lg border border-amber-400/30 bg-amber-400/5 px-4 py-3 text-sm text-amber-200">
                  The roster could not be loaded from CCB, so this is everyone CCB recorded at a meeting. It may
                  include a visitor or someone who has left, and ages could not be checked.
                </p>
              )}

              {report.summariesInWindow > 0 && report.summariesNamingMembers === 0 && (
                <p className="mt-4 rounded-lg border border-amber-400/30 bg-amber-400/5 px-4 py-3 text-sm text-amber-200">
                  None of {leaderFirst}&rsquo;s summaries in this stretch name a member, so everything below rests on
                  attendance alone. Asking {leaderFirst} to mention who led, hosted or prayed would sharpen it.
                </p>
              )}

              {strong.length === 0 && watch.length === 0 && (
                <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-800/40 px-5 py-8 text-center">
                  <p className="text-sm text-slate-200">Nobody stands out on these signals yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    That says the records are quiet, not that the circle has no future leader. Ask {leaderFirst} who they see.
                  </p>
                </div>
              )}

              <Tier
                title="Strong signals"
                blurb="Steady for months, still coming, and either named for stepping in or almost never absent."
                people={strong}
              />
              <Tier
                title="Worth watching"
                blurb="Coming most weeks for at least two months, or named more than once for stepping in."
                people={watch}
              />

              {rest.length > 0 && (
                <details className="mt-8">
                  <summary className="cursor-pointer rounded text-sm font-semibold text-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400">
                    Everyone else <span className="font-normal text-slate-500">({rest.length})</span>
                  </summary>
                  <ul className="mt-3 divide-y divide-zinc-800 rounded-xl border border-zinc-700 bg-zinc-800/40 px-4 sm:px-5">
                    {rest.map((candidate) => (
                      <li key={candidate.ccbId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-slate-200">{candidate.name}</p>
                          <p className="text-xs text-slate-500">
                            {candidate.attendance.eligible > 0
                              ? `${candidate.attendance.attended} of ${candidate.attendance.eligible} meetings`
                              : 'No meetings on record'}
                            {candidate.mentions.leadership > 0 ? `, named for stepping in ${candidate.mentions.leadership}×` : ''}
                          </p>
                        </div>
                        <AttendanceStrip candidate={candidate} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}

          <details className="mt-8 border-t border-zinc-800 pt-4 text-sm text-slate-400">
            <summary className="cursor-pointer text-xs font-medium text-slate-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-vc-400 rounded">
              How this is worked out, and where it can be wrong
            </summary>
            <div className="mt-3 max-w-2xl space-y-2 text-xs leading-relaxed text-slate-400">
              <p>
                Each square is one meeting, oldest on the left: filled means they were there, outlined means they
                missed it, dim means it was before their first meeting. Attendance is CCB&rsquo;s record plus what the
                leader ticked when submitting a summary.
              </p>
              <p>
                Mentions come from matching roster names in the summary text and checking the same sentence for
                words like led, hosted, facilitated, organized or opened in prayer. Prayer requests are counted
                apart and never raise anyone on the list.
              </p>
              <p>
                It will miss nicknames it does not know, and it skips a first name two members share unless a last
                name or initial follows. It cannot see character, calling or willingness. The leader, the co-leader,
                anyone who already leads another circle{report.excluded.otherLeaders > 0 ? ` (${report.excluded.otherLeaders} here)` : ''} and
                anyone under 18{report.excluded.minors > 0 ? ` (${report.excluded.minors} here)` : ''} are left out.
              </p>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
