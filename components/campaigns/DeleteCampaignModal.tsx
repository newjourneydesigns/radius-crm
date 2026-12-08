'use client';

import Modal from '../ui/Modal';
import { Spinner } from './Spinner';

export function DeleteCampaignModal({
  showDelete, setShowDelete, campaignName, peopleCount, deleting, handleDelete,
}: {
  showDelete: boolean;
  setShowDelete: (open: boolean) => void;
  campaignName: string;
  peopleCount: number;
  deleting: boolean;
  handleDelete: () => void;
}) {
  return (
    <Modal
      isOpen={showDelete}
      onClose={() => setShowDelete(false)}
      title="Delete campaign?"
      size="sm"
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-300">
          This permanently deletes <span className="font-medium text-white">{campaignName}</span> and all{' '}
          {peopleCount} {peopleCount === 1 ? 'person' : 'people'} in it, including their notes and contact
          history. This can&apos;t be undone.
        </p>
        <p className="text-xs text-slate-500">
          To keep the data but hide the campaign, use Archive from the Campaigns list instead.
        </p>
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-800">
          <button
            className="text-slate-400 hover:text-white px-3 py-2 rounded-lg text-sm transition-colors hover:bg-zinc-800"
            onClick={() => setShowDelete(false)}
            disabled={deleting}
          >
            Cancel
          </button>
          <button
            className="bg-btn-danger text-white px-4 py-2 rounded-lg text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
            onClick={handleDelete}
            disabled={deleting}
          >
            {deleting ? <><Spinner size="sm" /> Deleting…</> : 'Delete campaign'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
