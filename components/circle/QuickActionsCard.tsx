'use client';

import type { Dispatch, SetStateAction } from 'react';
import Link from 'next/link';
import type { CircleLeader } from '../../lib/supabase';
import { getFollowUpStatus } from '../../lib/circleProfileHelpers';

type Handler = () => void | Promise<void>;

/** Quick Actions card (mobile stack, or the desktop sidebar when `desktop`). */
export default function QuickActionsCard({
  desktop = false,
  leader,
  leaderId,
  isHostTeam,
  isUpdatingFollowUp,
  rosterCount,
  handleFollowUpClick,
  setFollowUpDateValue,
  setFollowUpTimeValue,
  setFollowUpNoteValue,
  setShowFollowUpDateModal,
  setShowLogConnectionModal,
  setShowConnectPersonModal,
  setShowInvitePersonModal,
}: {
  desktop?: boolean;
  leader: CircleLeader;
  leaderId: number;
  isHostTeam: boolean;
  isUpdatingFollowUp: boolean;
  rosterCount: number | null;
  handleFollowUpClick: Handler;
  setFollowUpDateValue: Dispatch<SetStateAction<string>>;
  setFollowUpTimeValue: Dispatch<SetStateAction<string>>;
  setFollowUpNoteValue: Dispatch<SetStateAction<string>>;
  setShowFollowUpDateModal: Dispatch<SetStateAction<boolean>>;
  setShowLogConnectionModal: Dispatch<SetStateAction<boolean>>;
  setShowConnectPersonModal: Dispatch<SetStateAction<boolean>>;
  setShowInvitePersonModal: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className={`${desktop ? 'hidden lg:block ' : ''}bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass overflow-hidden`}>
      <div className="px-4 py-3 border-b border-zinc-700">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Quick Actions</span>
      </div>
      <div className="divide-y divide-zinc-700/50">

      {/* Follow Up */}
      <div>
        <div className="w-full flex items-center justify-between px-4 py-3 text-slate-200 text-sm">
          <div className="flex items-center gap-2.5">
            <svg className={`w-4 h-4 ${leader.follow_up_required ? 'text-orange-500' : 'text-slate-400'}`} fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d={leader.follow_up_required ?
                "M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" :
                "M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
              } clipRule="evenodd" />
            </svg>
            {isUpdatingFollowUp ? 'Updating...' : 'Follow-Up'}
          </div>
          <button
            onClick={handleFollowUpClick}
            disabled={isUpdatingFollowUp}
            className="text-xs text-orange-300 hover:text-orange-200 bg-orange-900/30 hover:bg-orange-900/45 border border-orange-800/40 px-3 py-1.5 rounded-md transition-colors disabled:opacity-50"
          >
            {leader.follow_up_required ? 'Turn Off' : 'Turn On'}
          </button>
        </div>

        {leader.follow_up_required && (leader.follow_up_date || leader.follow_up_note?.trim()) && (
          <div className="px-4 py-3 bg-zinc-700/20 border-t border-zinc-700/50 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                {leader.follow_up_date && (
                  <>
                    <div className="text-xs text-slate-300">
                      {new Date(leader.follow_up_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </div>
                    <div className={`text-xs ${
                      getFollowUpStatus(leader.follow_up_date).isOverdue
                        ? 'text-red-400'
                        : 'text-green-400'
                    }`}>
                      {getFollowUpStatus(leader.follow_up_date).isOverdue && 'Overdue'}
                      {!getFollowUpStatus(leader.follow_up_date).isOverdue && 'Scheduled'}
                    </div>
                  </>
                )}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setFollowUpDateValue(leader.follow_up_date || '');
                  // The desktop card has never prefilled the time; kept as-is.
                  if (!desktop) setFollowUpTimeValue(leader.follow_up_time || '');
                  setFollowUpNoteValue(leader.follow_up_note || '');
                  setShowFollowUpDateModal(true);
                }}
                className="btn-ghost px-3 py-1.5 rounded-lg text-xs"
              >
                Edit
              </button>
            </div>
            <div>
              {leader.follow_up_note?.trim() && (
                <div className="rounded-md border border-zinc-700/70 bg-brand-dark/60 px-2.5 py-2">
                  <div className="text-[11px] uppercase tracking-wide text-slate-500">Follow-Up Note</div>
                  <div className="mt-1 text-xs text-slate-200 whitespace-pre-wrap break-words">{leader.follow_up_note}</div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <button
        onClick={() => setShowLogConnectionModal(true)}
        className="w-full flex items-center px-4 py-3 text-slate-200 hover:bg-zinc-700/50 text-sm transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Log Connection
        </div>
      </button>

      {!isHostTeam && (
        <button
          onClick={() => setShowConnectPersonModal(true)}
          className="w-full flex items-center px-4 py-3 text-slate-200 hover:bg-zinc-700/50 text-sm transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
            Connect New Person
          </div>
        </button>
      )}

      {!isHostTeam && (
        <button
          onClick={() => setShowInvitePersonModal(true)}
          className="w-full flex items-center px-4 py-3 text-slate-200 hover:bg-zinc-700/50 text-sm transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
            </svg>
            Invite a Person
          </div>
        </button>
      )}

      {/* Message Link */}
      <Link
        href={`/circle/${leaderId}/messaging`}
        className="w-full flex items-center justify-between px-4 py-3 text-slate-200 hover:bg-zinc-700/50 text-sm transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4-.83L3 20l1.17-3.5A7.96 7.96 0 013 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
          Message
        </div>
        <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
        </svg>
      </Link>

      {/* View Roster Link */}
      {leader?.ccb_group_id && (
        <Link
          href={`/circle/${leaderId}/roster`}
          className="w-full flex items-center justify-between px-4 py-3 text-slate-200 hover:bg-zinc-700/50 text-sm transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            View Roster
          </div>
          <div className="flex items-center gap-2">
            {rosterCount !== null && rosterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-xs font-semibold bg-zinc-600 text-white rounded-full">{rosterCount}</span>
            )}
            <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </Link>
      )}
      </div>
    </div>
  );
}
