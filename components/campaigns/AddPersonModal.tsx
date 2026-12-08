'use client';

import Modal from '../ui/Modal';
import { Spinner } from './Spinner';

export type CcbSearchResult = {
  id: string; firstName: string; lastName: string; fullName: string;
  email: string; phone: string; mobilePhone: string;
};

export function AddPersonModal({
  showAddPerson, setShowAddPerson, searchQuery, handleSearchChange, searchError, searching, searchResults, addedIds, addingId, handleAddPerson,
}: {
  showAddPerson: boolean;
  setShowAddPerson: (open: boolean) => void;
  searchQuery: string;
  handleSearchChange: (q: string) => void;
  searchError: string | null;
  searching: boolean;
  searchResults: CcbSearchResult[];
  addedIds: Set<string>;
  addingId: string | null;
  handleAddPerson: (individual: CcbSearchResult) => void;
}) {
  return (
    <Modal
      isOpen={showAddPerson}
      onClose={() => setShowAddPerson(false)}
      title="Add Person from CCB"
      size="md"
    >
      <div className="space-y-4">
        <input
          type="text"
          className="w-full bg-zinc-700 border border-zinc-600 text-white placeholder-slate-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          placeholder="Search by name or phone…"
          value={searchQuery}
          onChange={e => handleSearchChange(e.target.value)}
          autoFocus
        />

        {searchError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {searchError}
          </div>
        )}

        <div className="overflow-y-auto max-h-72 -mx-1 px-1">
          {searching && (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          )}

          {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
            <p className="text-center text-slate-500 text-sm py-8">No results found.</p>
          )}

          {!searching && searchQuery.trim().length < 2 && (
            <p className="text-center text-slate-500 text-sm py-8">Type at least 2 characters to search.</p>
          )}

          {searchResults.length > 0 && (
            <div className="divide-y divide-zinc-800/70 rounded-lg border border-zinc-700 overflow-hidden">
              {searchResults.map(ind => {
                const isAdded = addedIds.has(ind.id);
                const isAdding = addingId === ind.id;
                const phone = ind.mobilePhone || ind.phone;
                return (
                  <div key={ind.id} className="flex items-center gap-3 px-3 py-2.5 bg-zinc-800/60">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm text-slate-200">{ind.fullName}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {[ind.email, phone].filter(Boolean).join(' · ') || 'No contact info'}
                      </p>
                    </div>
                    <button
                      className={`flex-shrink-0 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                        isAdded
                          ? 'bg-green-500/20 text-green-400 border border-green-500/30 cursor-default'
                          : 'bg-slate-700 hover:bg-slate-600 text-slate-200 border border-zinc-600'
                      }`}
                      disabled={isAdded || isAdding}
                      onClick={() => !isAdded && handleAddPerson(ind)}
                    >
                      {isAdding ? <Spinner size="sm" /> : isAdded ? 'Added' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-zinc-800 flex items-center justify-between gap-4">
          <p className="text-xs text-slate-600 flex-1">
            People added here appear in the Missing tab. Run Reconcile to check their form status.
          </p>
          <button
            className="text-slate-400 hover:text-white px-3 py-1.5 rounded-lg text-sm transition-colors hover:bg-zinc-800"
            onClick={() => setShowAddPerson(false)}
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
