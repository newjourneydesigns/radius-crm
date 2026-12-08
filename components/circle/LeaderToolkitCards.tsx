'use client';

import type { ReactNode } from 'react';
import type { CircleLeader } from '../../lib/supabase';

type Handler = () => void | Promise<void>;

/** Leader Access toggle shared by the Circle Leader and Teams toolkit cards. */
export function LeaderAccessControl({
  circleSummaryEnabled,
  circleSummaryMigrationRequired,
  circleSummaryBlockedByStatus,
  circleSummaryActiveSessions,
  circleSummaryLastSeen,
  isLoadingCircleSummaryAccess,
  isUpdatingCircleSummaryAccess,
  handleToggleCircleSummaryAccess,
}: {
  circleSummaryEnabled: boolean;
  circleSummaryMigrationRequired: boolean;
  circleSummaryBlockedByStatus: boolean;
  circleSummaryActiveSessions: number;
  circleSummaryLastSeen: string | null;
  isLoadingCircleSummaryAccess: boolean;
  isUpdatingCircleSummaryAccess: boolean;
  handleToggleCircleSummaryAccess: Handler;
}) {
  return (
    <div className="mt-3 rounded-lg border border-zinc-700 bg-zinc-900/30 px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                circleSummaryEnabled ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            <span className="text-xs font-semibold text-slate-200">Leader Access</span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-400">
            {isLoadingCircleSummaryAccess
              ? 'Loading session status...'
              : circleSummaryEnabled
                ? `${circleSummaryActiveSessions} active session${circleSummaryActiveSessions === 1 ? '' : 's'}${circleSummaryLastSeen ? `, last seen ${circleSummaryLastSeen}` : ''}`
                : circleSummaryMigrationRequired
                  ? 'Migration needed before this can be managed.'
                  : circleSummaryBlockedByStatus
                    ? 'Archived leaders cannot use Circle Summary.'
                    : 'Disabled. Leader cannot sign in.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggleCircleSummaryAccess}
          disabled={isUpdatingCircleSummaryAccess || isLoadingCircleSummaryAccess || circleSummaryBlockedByStatus || circleSummaryMigrationRequired}
          className={`shrink-0 min-w-[72px] text-xs px-2.5 py-1.5 rounded-md border transition-colors disabled:opacity-50 ${
            circleSummaryEnabled
              ? 'text-emerald-300 hover:text-emerald-200 bg-emerald-900/30 hover:bg-emerald-900/45 border-emerald-800/40'
              : 'text-slate-300 hover:text-white bg-zinc-700/30 hover:bg-zinc-700/60 border-zinc-700'
          }`}
        >
          {isUpdatingCircleSummaryAccess ? 'Saving...' : circleSummaryMigrationRequired ? 'Migration' : circleSummaryEnabled ? 'Enabled' : 'Disabled'}
        </button>
      </div>
    </div>
  );
}

/** "Restart onboarding" row for the Circle Leader Toolkit card. */
export function CircleToolkitOnboardingTrigger({
  circleSummaryEnabled,
  circleSummaryMigrationRequired,
  isRestartingCircleToolkitOnboarding,
  handleRestartCircleToolkitOnboarding,
}: {
  circleSummaryEnabled: boolean;
  circleSummaryMigrationRequired: boolean;
  isRestartingCircleToolkitOnboarding: boolean;
  handleRestartCircleToolkitOnboarding: Handler;
}) {
  return (
    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-zinc-700 bg-zinc-900/20 px-3 py-2">
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-300">Onboarding</div>
        <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
          Show setup again on their next Toolkit launch.
        </div>
      </div>
      <button
        type="button"
        onClick={handleRestartCircleToolkitOnboarding}
        disabled={
          isRestartingCircleToolkitOnboarding ||
          !circleSummaryEnabled ||
          circleSummaryMigrationRequired
        }
        className="shrink-0 text-[11px] px-2.5 py-1.5 rounded-md border border-zinc-700 bg-zinc-800/70 text-slate-300 hover:bg-zinc-700 hover:text-white transition-colors disabled:opacity-50"
        title="Restart this leader's Circles Toolkit onboarding"
      >
        {isRestartingCircleToolkitOnboarding ? 'Resetting...' : 'Restart'}
      </button>
    </div>
  );
}

/**
 * Teams Toolkit admin card — shown for host-team leaders in place of the
 * Circle Leader Toolkit card. Reuses the same Leader Access control (both
 * toolkits gate on circle_summary_access_enabled).
 */
export function TeamsToolkitAdminCard({
  desktop = false,
  leader,
  circleSummaryEnabled,
  isSendingMagicLink,
  isOpeningCircleSummary,
  handleSendTeamsToolkitLink,
  handleOpenTeamsToolkit,
  handleToggleEmailReminders,
  accessControl,
}: {
  desktop?: boolean;
  leader: CircleLeader | null;
  circleSummaryEnabled: boolean;
  isSendingMagicLink: boolean;
  isOpeningCircleSummary: boolean;
  handleSendTeamsToolkitLink: Handler;
  handleOpenTeamsToolkit: Handler;
  handleToggleEmailReminders: Handler;
  accessControl: ReactNode;
}) {
  return (
    <div
      className={`${desktop ? 'hidden lg:block ' : ''}bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass overflow-hidden`}
    >
      <div className="px-4 py-3 border-b border-zinc-700 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Teams Toolkit</span>
      </div>
      <div className="p-4">
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleSendTeamsToolkitLink}
            disabled={isSendingMagicLink || !circleSummaryEnabled}
            className="w-full h-9 flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-sm font-medium hover:bg-emerald-500/20 hover:text-emerald-200 transition-colors disabled:opacity-50"
            title="Open your texting app with a pre-filled Teams Toolkit sign-in link"
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
              <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
              <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
            </svg>
            {isSendingMagicLink ? 'Generating link…' : 'Text Teams Toolkit link'}
          </button>

          {leader?.ccb_category_id && (
            <button
              type="button"
              onClick={handleOpenTeamsToolkit}
              disabled={isOpeningCircleSummary || !circleSummaryEnabled}
              className="w-full h-9 flex items-center justify-center gap-2 rounded-lg border border-zinc-600 bg-zinc-700 text-slate-100 text-sm font-medium shadow-sm hover:bg-zinc-600 hover:border-zinc-500 transition-colors disabled:opacity-50"
              title="Open the leader's Teams Toolkit in a new tab (auto sign-in)"
            >
              {isOpeningCircleSummary ? 'Opening…' : 'Open Teams Toolkit'}
            </button>
          )}

          {accessControl}

          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-zinc-700 bg-zinc-900/30 px-3 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <svg className={`w-4 h-4 shrink-0 ${leader?.email_reminders_enabled ? 'text-emerald-400' : 'text-slate-400'}`} fill="currentColor" viewBox="0 0 20 20">
                <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
                <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
              </svg>
              <span className="text-xs font-medium text-slate-300 whitespace-nowrap">Email Reminders</span>
            </div>
            <button
              type="button"
              onClick={handleToggleEmailReminders}
              className={`shrink-0 min-w-[72px] text-xs px-2.5 py-1.5 rounded-md border transition-colors ${
                leader?.email_reminders_enabled
                  ? 'text-emerald-300 hover:text-emerald-200 bg-emerald-900/30 hover:bg-emerald-900/45 border-emerald-800/40'
                  : 'text-slate-300 hover:text-white bg-zinc-700/30 hover:bg-zinc-700/60 border-zinc-700'
              }`}
            >
              {leader?.email_reminders_enabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Circle Leader Toolkit card (mobile stack, or the desktop sidebar when `desktop`). */
export function CircleLeaderToolkitCard({
  desktop = false,
  leader,
  circleSummaryEnabled,
  isSendingMagicLink,
  isOpeningCircleSummary,
  handleSendMagicLink,
  handleOpenCircleSummaryPage,
  handleToggleEmailReminders,
  accessControl,
  onboardingTrigger,
}: {
  desktop?: boolean;
  leader: CircleLeader;
  circleSummaryEnabled: boolean;
  isSendingMagicLink: boolean;
  isOpeningCircleSummary: boolean;
  handleSendMagicLink: Handler;
  handleOpenCircleSummaryPage: Handler;
  handleToggleEmailReminders: Handler;
  accessControl: ReactNode;
  onboardingTrigger: ReactNode;
}) {
  return (
    <div className={`${desktop ? 'hidden lg:block ' : ''}bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass overflow-hidden`}>
      <div className="px-4 py-3 border-b border-zinc-700 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Circle Leader Toolkit</span>
      </div>
      <div className="p-4">

        {(() => {
          return (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleSendMagicLink}
                disabled={isSendingMagicLink || !circleSummaryEnabled}
                className="w-full h-9 flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-sm font-medium hover:bg-emerald-500/20 hover:text-emerald-200 transition-colors disabled:opacity-50"
                title="Open your texting app with a pre-filled Circle Summary sign-in link"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
                  <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
                </svg>
                {isSendingMagicLink ? 'Generating link…' : 'Text Circle Toolkit link'}
              </button>

              {leader.ccb_group_id && (
                <button
                  type="button"
                  onClick={handleOpenCircleSummaryPage}
                  disabled={isOpeningCircleSummary || !circleSummaryEnabled}
                  className={desktop
                    ? 'w-full h-9 flex items-center justify-center gap-2 rounded-lg border border-zinc-500 bg-zinc-700 text-slate-100 text-sm font-medium shadow-sm hover:bg-zinc-600 hover:border-zinc-400 transition-colors disabled:opacity-50'
                    : 'w-full h-9 flex items-center justify-center gap-2 rounded-lg border border-zinc-600 bg-zinc-700 text-slate-100 text-sm font-medium shadow-sm hover:bg-zinc-600 hover:border-zinc-500 transition-colors disabled:opacity-50'}
                  title="Open the leader's Circle Summary page in a new tab (auto sign-in)"
                >
                  <img src="/Circles Logo V2-White.png" alt="" className="w-4 h-4 shrink-0 object-contain" />
                  {isOpeningCircleSummary ? 'Opening…' : 'Open Toolkit'}
                </button>
              )}

              {accessControl}
              {onboardingTrigger}

              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-zinc-700 bg-zinc-900/30 px-3 py-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <svg className={`w-4 h-4 shrink-0 ${leader.email_reminders_enabled ? 'text-emerald-400' : 'text-slate-400'}`} fill="currentColor" viewBox="0 0 20 20">
                    <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
                    <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
                  </svg>
                  <span className="text-xs font-medium text-slate-300 whitespace-nowrap">Email Reminders</span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleEmailReminders}
                  className={`shrink-0 min-w-[72px] text-xs px-2.5 py-1.5 rounded-md border transition-colors ${
                    leader.email_reminders_enabled
                      ? 'text-emerald-300 hover:text-emerald-200 bg-emerald-900/30 hover:bg-emerald-900/45 border-emerald-800/40'
                      : 'text-slate-300 hover:text-white bg-zinc-700/30 hover:bg-zinc-700/60 border-zinc-700'
                  }`}
                >
                  {leader.email_reminders_enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
