'use client';

import Modal from '../ui/Modal';
import { Spinner } from './Spinner';
import { inputCls } from './campaignHelpers';

export function MarkInvitedModal({
  showMarkInvited, setShowMarkInvited, selectedCount, sourceGroupOptions, markInvitedGroup, setMarkInvitedGroup, markingInvited, handleMarkInvited,
}: {
  showMarkInvited: boolean;
  setShowMarkInvited: (open: boolean) => void;
  selectedCount: number;
  sourceGroupOptions: string[];
  markInvitedGroup: string;
  setMarkInvitedGroup: (group: string) => void;
  markingInvited: boolean;
  handleMarkInvited: () => void;
}) {
  return (
    <Modal
      isOpen={showMarkInvited}
      onClose={() => setShowMarkInvited(false)}
      title={`Count as invited — ${selectedCount} ${selectedCount === 1 ? 'person' : 'people'}`}
      size="sm"
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-300">
          Moves them to <span className="text-white font-medium">Submitted</span> and adds them to the
          invited count — for people who were invited but later removed from the CCB group, or edge
          cases you want counted. Reconcile keeps this decision.
        </p>
        {sourceGroupOptions.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">
              Source group <span className="text-slate-600 normal-case">(optional — for filters and the summary)</span>
            </label>
            <select
              className={inputCls}
              value={markInvitedGroup}
              onChange={e => setMarkInvitedGroup(e.target.value)}
            >
              <option value="">No group</option>
              {sourceGroupOptions.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-800">
          <button
            className="text-slate-400 hover:text-white px-3 py-2 rounded-lg text-sm transition-colors hover:bg-zinc-800"
            onClick={() => setShowMarkInvited(false)}
            disabled={markingInvited}
          >
            Cancel
          </button>
          <button
            className="bg-btn-success text-white px-4 py-2 rounded-lg text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
            onClick={handleMarkInvited}
            disabled={markingInvited}
          >
            {markingInvited ? <><Spinner size="sm" /> Saving…</> : 'Count as invited'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
