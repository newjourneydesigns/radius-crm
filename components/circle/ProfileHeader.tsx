'use client';

import type { Dispatch, SetStateAction } from 'react';
import Link from 'next/link';
import type { CircleLeader } from '../../lib/supabase';
import { formatFrequencyLabel } from '../../lib/frequencyUtils';
import { formatDateOnlyForDisplay } from '../../lib/dateUtils';
import { formatMeetingTimeToAMPM, normalizeCircleTypeValue } from '../../lib/circleProfileHelpers';

export interface LastConnectionSummary {
  date: string;
  type: string | null;
  note: string | null;
}

type Handler = () => void | Promise<void>;

/** Profile header: back/edit/save actions, name + context line, last connection. */
export default function ProfileHeader({
  leader,
  leaderId,
  isEditing,
  isHostTeam,
  editedLeader,
  isSavingLeader,
  isResyncing,
  lastConnection,
  lastConnectionLoaded,
  handleSaveLeader,
  handleCancelLeaderEdit,
  handleResyncCcb,
  handleEditLeader,
  setShowDeleteConfirm,
}: {
  leader: CircleLeader;
  leaderId: number;
  isEditing: boolean;
  isHostTeam: boolean;
  editedLeader: Partial<CircleLeader>;
  isSavingLeader: boolean;
  isResyncing: boolean;
  lastConnection: LastConnectionSummary | null;
  lastConnectionLoaded: boolean;
  handleSaveLeader: Handler;
  handleCancelLeaderEdit: Handler;
  handleResyncCcb: Handler;
  handleEditLeader: Handler;
  setShowDeleteConfirm: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className="mb-6">
      {/* Nav row: back on left, actions on right */}
      <div className="flex items-center justify-between mb-3">
        <button
          onClick={() => window.history.back()}
          className="flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors text-sm"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
          </svg>
          <span>Back</span>
        </button>
        {isEditing ? (
          <div className="flex items-center gap-2">
            <button
              onClick={handleSaveLeader}
              disabled={isSavingLeader || !editedLeader.name?.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-150 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: 'rgba(34,197,94,0.18)', border: '1px solid rgba(34,197,94,0.30)', color: 'rgba(134,239,172,1)' }}
            >
              {isSavingLeader ? (
                <div className="w-3.5 h-3.5 border-2 border-green-300/30 border-t-green-300 rounded-full animate-spin" />
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                </svg>
              )}
              {isSavingLeader ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={handleCancelLeaderEdit}
              disabled={isSavingLeader}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-150 focus:outline-none disabled:opacity-50"
              style={{ background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.7)' }}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
              Cancel
            </button>
            {!isHostTeam && (
              <button
                onClick={handleResyncCcb}
                disabled={isSavingLeader || isResyncing || !(editedLeader.ccb_group_id ?? leader.ccb_group_id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-150 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: 'rgba(59,130,246,0.18)', border: '1px solid rgba(59,130,246,0.30)', color: 'rgba(147,197,253,1)' }}
                title="Pull the latest circle + leader data from CCB"
              >
                {isResyncing ? (
                  <div className="w-3.5 h-3.5 border-2 border-blue-300/30 border-t-blue-300 rounded-full animate-spin" />
                ) : (
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                )}
                {isResyncing ? 'Syncing…' : 'Re-sync from CCB'}
              </button>
            )}
            <button
              onClick={() => setShowDeleteConfirm(true)}
              disabled={isSavingLeader}
              className="inline-flex items-center px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-150 focus:outline-none disabled:opacity-50"
              style={{ background: 'rgba(239,68,68,0.18)', border: '1px solid rgba(239,68,68,0.30)', color: 'rgba(252,165,165,1)' }}
              title="Delete circle leader"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        ) : (
          <button
            onClick={handleEditLeader}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-150 focus:outline-none"
            style={{ background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.7)' }}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Edit
          </button>
        )}
      </div>

      {/* Name + status, with last-connection summary across to the right */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-brand-light leading-snug mt-1">
            {leader.name}
          </h1>
          {(isHostTeam ? leader.team_name : leader.circle_name) && (
            <div className="mt-0.5">
              <span className="text-sm text-slate-400">
                {isHostTeam
                  ? leader.team_name
                  : `${leader.circle_name}${leader.additional_leader_name ? ` · ${leader.additional_leader_name}` : ''}`}
              </span>
            </div>
          )}
          {/* Context line: circle type / meeting schedule (circle only) or team type badge (host team) */}
          {isHostTeam ? (
            <div className="mt-1.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-violet-500/20 text-violet-300 border border-violet-500/30">
                Team
              </span>
            </div>
          ) : (leader.circle_type || leader.day) && (
            <p className="mt-1.5 text-sm text-slate-400">
              {[
                normalizeCircleTypeValue(leader.circle_type),
                (() => {
                  const freq = leader.frequency && leader.frequency !== 'Weekly' ? formatFrequencyLabel(leader.frequency) : null;
                  if (leader.day && leader.time) {
                    return freq ? `${freq} ${leader.day}s at ${formatMeetingTimeToAMPM(leader.time)}` : `${leader.day}s at ${formatMeetingTimeToAMPM(leader.time)}`;
                  }
                  if (leader.day) {
                    return freq ? `${freq} ${leader.day}s` : `${leader.day}s`;
                  }
                  return freq;
                })()
              ].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        {/* Last connection — small but noticeable, links to the Notes timeline */}
        {lastConnectionLoaded && (
          <Link
            href={`/circle/${leaderId}/notes`}
            className="group block shrink-0 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 transition-colors hover:border-vc-500/40 hover:bg-vc-500/[0.06] sm:max-w-[15rem] sm:text-right"
            title="View connection history"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:justify-end">
              <svg className="h-3 w-3 text-vc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
              Last connection
            </div>
            {lastConnection ? (
              <>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 sm:justify-end">
                  <span className="text-sm font-semibold text-slate-100">
                    {formatDateOnlyForDisplay(lastConnection.date)}
                  </span>
                  {lastConnection.type && (
                    <span className="text-xs font-medium text-vc-300">
                      {lastConnection.type}
                    </span>
                  )}
                </div>
                {lastConnection.note && (
                  <p className="mt-0.5 text-xs text-slate-400 line-clamp-1">
                    {lastConnection.note}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-500 group-hover:text-slate-400">
                No connections yet — log one
              </p>
            )}
          </Link>
        )}
      </div>
    </div>
  );
}

/** Editing-mode sticky footer — mobile only, so Save/Cancel are always reachable. */
export function ProfileEditFooter({
  editedLeader,
  isSavingLeader,
  handleSaveLeader,
  handleCancelLeaderEdit,
  setShowDeleteConfirm,
}: {
  editedLeader: Partial<CircleLeader>;
  isSavingLeader: boolean;
  handleSaveLeader: Handler;
  handleCancelLeaderEdit: Handler;
  setShowDeleteConfirm: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className="lg:hidden fixed bottom-0 left-0 right-0 z-[10001] bg-zinc-900/95 backdrop-blur border-t border-zinc-700 px-4 py-3 flex items-center gap-3">
      <button
        onClick={handleSaveLeader}
        disabled={isSavingLeader || !editedLeader.name?.trim()}
        className="flex-1 inline-flex items-center justify-center px-4 py-2.5 bg-btn-primary text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isSavingLeader ? (
          <>
            <div className="w-4 h-4 mr-2 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            Saving…
          </>
        ) : (
          <>
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
            </svg>
            Save Changes
          </>
        )}
      </button>
      <button
        onClick={handleCancelLeaderEdit}
        disabled={isSavingLeader}
        className="inline-flex items-center px-4 py-2.5 bg-zinc-700 hover:bg-zinc-600 text-slate-200 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
      >
        Cancel
      </button>
      <button
        onClick={() => setShowDeleteConfirm(true)}
        disabled={isSavingLeader}
        className="inline-flex items-center px-3 py-2.5 bg-btn-danger text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
        title="Delete"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>
    </div>
  );
}
