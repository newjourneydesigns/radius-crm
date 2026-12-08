'use client';

import type { Dispatch, SetStateAction } from 'react';
import type { CircleLeader } from '../../lib/supabase';
import { TIME_OPTIONS_15_MIN } from '../../lib/circleProfileHelpers';

/** Set / edit follow-up date, optional time, and note. */
export default function FollowUpDateModal({
  leader,
  followUpDateValue,
  setFollowUpDateValue,
  followUpTimeValue,
  setFollowUpTimeValue,
  followUpNoteValue,
  setFollowUpNoteValue,
  isUpdatingFollowUp,
  setShowFollowUpDateModal,
  handleFollowUpSave,
  handleFollowUpDetailsChange,
}: {
  leader: CircleLeader;
  followUpDateValue: string;
  setFollowUpDateValue: Dispatch<SetStateAction<string>>;
  followUpTimeValue: string;
  setFollowUpTimeValue: Dispatch<SetStateAction<string>>;
  followUpNoteValue: string;
  setFollowUpNoteValue: Dispatch<SetStateAction<string>>;
  isUpdatingFollowUp: boolean;
  setShowFollowUpDateModal: Dispatch<SetStateAction<boolean>>;
  handleFollowUpSave: () => void | Promise<void>;
  handleFollowUpDetailsChange: (newDate: string, newNote: string, newTime?: string) => void | Promise<void>;
}) {
  return (
    <div 
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[99999] flex items-center justify-center p-4"
      onClick={() => setShowFollowUpDateModal(false)}
    >
      <div 
        className="w-full max-w-sm bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200/20 dark:border-gray-700/50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
            {leader?.follow_up_required ? 'Edit Follow-Up' : 'Set Follow-Up'}
          </h3>
          <p className="text-sm text-slate-500 mb-4">
            {leader?.follow_up_required 
              ? `Update the follow-up details for ${leader?.name || 'this leader'}.`
              : `Select a follow-up date for ${leader?.name || 'this leader'}. A todo will be added to your list.`
            }
          </p>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Follow-up Date
            </label>
            <input
              type="date"
              value={followUpDateValue}
              onChange={(e) => setFollowUpDateValue(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-vc-500"
              autoFocus
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Time <span className="text-xs text-slate-400">(optional)</span>
            </label>
            <select
              value={followUpTimeValue}
              onChange={(e) => setFollowUpTimeValue(e.target.value)}
              disabled={!followUpDateValue}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-vc-500 disabled:opacity-50"
            >
              <option value="">No time</option>
              {TIME_OPTIONS_15_MIN.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Follow-up Note
            </label>
            <textarea
              value={followUpNoteValue}
              onChange={(e) => setFollowUpNoteValue(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Add context for this follow-up..."
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-vc-500"
            />
            <div className="mt-1 text-xs text-slate-500">{followUpNoteValue.length}/500</div>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setShowFollowUpDateModal(false)}
              className="flex-1 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-600 hover:bg-gray-200 dark:hover:bg-gray-500 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={leader?.follow_up_required ? () => { handleFollowUpDetailsChange(followUpDateValue, followUpNoteValue, followUpTimeValue || undefined); } : handleFollowUpSave}
              disabled={!followUpDateValue || isUpdatingFollowUp}
              className="btn-success flex-1 px-4 py-2 rounded-lg text-sm"
            >
              {isUpdatingFollowUp ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
