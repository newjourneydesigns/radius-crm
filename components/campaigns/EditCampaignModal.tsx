'use client';

import React from 'react';
import Modal from '../ui/Modal';
import { guessCampusFromGroupName } from '../../lib/campaigns/campus';
import { Spinner } from './Spinner';
import { VARIABLES, inputCls } from './campaignHelpers';

export function EditCampaignModal({
  showEdit, setShowEdit, handleSaveEdit, editName, setEditName, editGroupIds, setEditGroupIds, groupNamesById, editCampusMap, setEditCampusMap, eventAttendanceEnabled, editEventIds, setEditEventIds, editEventLabels, setEditEventLabels, editFormId, setEditFormId, editDueDate, setEditDueDate, editTemplate, setEditTemplate, saveError, saving,
}: {
  showEdit: boolean;
  setShowEdit: (open: boolean) => void;
  handleSaveEdit: (e: React.FormEvent) => void;
  editName: string;
  setEditName: (name: string) => void;
  editGroupIds: string[];
  setEditGroupIds: React.Dispatch<React.SetStateAction<string[]>>;
  groupNamesById: Map<string, string>;
  editCampusMap: Record<string, string>;
  setEditCampusMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  eventAttendanceEnabled: boolean;
  editEventIds: string[];
  setEditEventIds: React.Dispatch<React.SetStateAction<string[]>>;
  editEventLabels: string[];
  setEditEventLabels: React.Dispatch<React.SetStateAction<string[]>>;
  editFormId: string;
  setEditFormId: (formId: string) => void;
  editDueDate: string;
  setEditDueDate: (dueDate: string) => void;
  editTemplate: string;
  setEditTemplate: (template: string) => void;
  saveError: string | null;
  saving: boolean;
}) {
  return (
    <Modal
      isOpen={showEdit}
      onClose={() => setShowEdit(false)}
      title="Edit Campaign"
      size="lg"
    >
      <form onSubmit={handleSaveEdit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">Campaign name</label>
          <input
            type="text"
            className={inputCls}
            placeholder="e.g. Fall Kickoff RSVP"
            value={editName}
            onChange={e => setEditName(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">CCB Group IDs <span className="text-slate-600 normal-case">(optional for pasted lists)</span></label>
          <div className="space-y-2">
            {editGroupIds.map((gid, i) => (
              <div key={i} className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  className={inputCls}
                  placeholder={i === 0 ? 'e.g. 1234' : 'e.g. 5678'}
                  value={gid}
                  onChange={e => setEditGroupIds(prev => prev.map((v, idx) => idx === i ? e.target.value : v))}
                />
                {editGroupIds.length > 1 && (
                  <button
                    type="button"
                    className="text-slate-500 hover:text-red-400 transition-colors px-2"
                    onClick={() => setEditGroupIds(prev => prev.filter((_, idx) => idx !== i))}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="text-xs text-slate-600">Found in the CCB group URL</span>
            <button
              type="button"
              className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
              onClick={() => setEditGroupIds(prev => [...prev, ''])}
            >
              + Add another group
            </button>
          </div>
        </div>

        {/* Group → campus mapping. Blank falls back to auto-detection from the
            group name, so most VCC groups need nothing here. */}
        {editGroupIds.some(g => g.trim()) && (
          <div>
            <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">
              Campus per group <span className="text-slate-600 normal-case">(blank = auto-detect from group name)</span>
            </label>
            <div className="space-y-2">
              {editGroupIds.map(g => g.trim()).filter(Boolean).map(gid => {
                const groupName = groupNamesById.get(gid);
                const guess = guessCampusFromGroupName(groupName);
                return (
                  <div key={gid} className="flex items-center gap-2">
                    <span className="flex-1 min-w-0 text-sm text-slate-300 truncate" title={groupName ?? `Group ${gid}`}>
                      {groupName ?? `Group ${gid}`}
                    </span>
                    <input
                      type="text"
                      className="w-40 bg-zinc-700 border border-zinc-600 text-white placeholder-slate-500 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors"
                      placeholder={guess ? `${guess} (auto)` : 'Campus'}
                      value={editCampusMap[gid] ?? ''}
                      onChange={e => setEditCampusMap(prev => ({ ...prev, [gid]: e.target.value }))}
                    />
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-600 mt-1.5">
              Auto-detect knows LVT → Lewisville, GVT → Gainesville, FMT → Flower Mound, DNT → Denton, ONL → Online. Type a campus to override. Run Reconcile after saving to apply.
            </p>
          </div>
        )}

        {eventAttendanceEnabled && (
        <div>
          <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">CCB Event IDs <span className="text-slate-600 normal-case">(optional — tracks day-of check-ins)</span></label>
          <div className="space-y-2">
            {editEventIds.map((eid, i) => (
              <div key={i} className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${inputCls} w-28 flex-shrink-0`}
                  placeholder={i === 0 ? 'ID 9876' : 'ID 5432'}
                  value={eid}
                  onChange={e => setEditEventIds(prev => prev.map((v, idx) => idx === i ? e.target.value : v))}
                />
                <input
                  type="text"
                  className={inputCls}
                  placeholder="Note — e.g. LVT Fuel the Fire 7/12"
                  value={editEventLabels[i] ?? ''}
                  onChange={e => setEditEventLabels(prev => prev.map((v, idx) => idx === i ? e.target.value : v))}
                />
                {editEventIds.length > 1 && (
                  <button
                    type="button"
                    className="text-slate-500 hover:text-red-400 transition-colors px-2"
                    onClick={() => {
                      setEditEventIds(prev => prev.filter((_, idx) => idx !== i));
                      setEditEventLabels(prev => prev.filter((_, idx) => idx !== i));
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="text-xs text-slate-600">Check Attendance pulls who checked in to these events</span>
            <button
              type="button"
              className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
              onClick={() => { setEditEventIds(prev => [...prev, '']); setEditEventLabels(prev => [...prev, '']); }}
            >
              + Add another event
            </button>
          </div>
        </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">CCB Form ID</label>
            <input
              type="text"
              inputMode="numeric"
              className={inputCls}
              placeholder="e.g. 56"
              value={editFormId}
              onChange={e => setEditFormId(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">Due date</label>
            <input
              type="date"
              className={inputCls}
              value={editDueDate}
              onChange={e => setEditDueDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5">Message template</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {VARIABLES.map(tag => (
              <button
                key={tag}
                type="button"
                className="bg-zinc-700 hover:bg-zinc-600 border border-zinc-600 text-slate-300 font-mono text-xs px-2 py-1 rounded transition-colors"
                onClick={() => {
                  const ta = document.getElementById('edit-template-detail') as HTMLTextAreaElement | null;
                  if (!ta) return;
                  const s = ta.selectionStart, e = ta.selectionEnd;
                  setEditTemplate(ta.value.slice(0, s) + tag + ta.value.slice(e));
                }}
              >
                {tag}
              </button>
            ))}
          </div>
          <textarea
            id="edit-template-detail"
            className="w-full bg-zinc-700 border border-zinc-600 text-white placeholder-slate-400 rounded-lg px-3 py-2 text-sm font-mono leading-relaxed h-24 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none"
            value={editTemplate}
            onChange={e => setEditTemplate(e.target.value)}
          />
        </div>

        {saveError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {saveError}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-800">
          <button
            type="button"
            className="text-slate-400 hover:text-white px-3 py-2 rounded-lg text-sm transition-colors hover:bg-zinc-800"
            onClick={() => setShowEdit(false)}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="bg-btn-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
            disabled={saving}
          >
            {saving ? <><Spinner size="sm" /> Saving…</> : 'Save Changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
